<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

use Fc\Admin\Models\FenceStyleModel;

/**
 * Fence style definitions (writable/fences/*.php) mutation operations. CSRF verification stays
 * in the controller/dispatch layer — this method takes clean, already-validated values.
 */
final class FenceStyleMaintenanceService
{
    /** Backups sit in writable/backups/fence-styles, never beside the fence files: the planner loads every .php there. */
    public const BACKUP_BUCKET = 'fence-styles';

    /** One backup holds every style (asked for Dec 2026: a copy a style file read as six backups); its copies carry this name. */
    public const BACKUP_FILE = 'fence-styles.json';

    /** Marks a copy's JSON as a fence styles backup. */
    private const BACKUP_TYPE = 'fc-fence-styles-backup';

    /** A style file's name as a backup carries it: a plain name, so a restore never writes outside writable/fences. */
    private const STYLE_FILE_PATTERN = '/^[A-Za-z0-9][A-Za-z0-9 ._-]*\.php$/';

    /**
     * The copy taken before this request's first change.
     *
     * @var array{ok:bool,created:bool,file:string,error?:string}|null
     */
    private static ?array $requestCopy = null;

    /**
     * @param array<string, mixed> $config
     * @param string $reason What is changing the file, for the backup taken first: edit, status or import.
     * @return array{ok:bool,message?:string,fileType?:string,error?:string}
     */
    public static function save(string $filePath, string $slug, array $config, string $reason = 'edit'): array
    {
        self::backup($reason);
        $result = FenceFileService::writeConfig($filePath, $slug, $config);
        // A save of the same values, or one that failed, leaves no copy behind.
        self::discardCopyIfUnchanged();
        if (empty($result['ok'])) {
            return [
                'ok' => false,
                'error' => $result['error'] ?? 'Could not save fence configuration.',
            ];
        }

        return [
            'ok' => true,
            'message' => 'Fence style saved.',
            'fileType' => $result['fileType'] ?? '',
        ];
    }

    /** writable/fences, where every style's file lives. */
    public static function fencesDir(): string
    {
        return FC_ROOT . DIRECTORY_SEPARATOR . 'writable' . DIRECTORY_SEPARATOR . 'fences';
    }

    /**
     * Copies every style's file into the backups folder as one backup; save() calls it before a
     * file is rewritten, Back up now with BackupService::REASON_MANUAL. One copy a request: a bulk
     * Live / Draft or an import rewrites several files, and the copy before the first holds them all.
     * `file` is the copy made or, with none made, the one that already holds the styles ('' when
     * there is no style file to copy).
     *
     * @return array{ok:bool,created:bool,file:string,error?:string}
     */
    public static function backup(string $reason): array
    {
        if (self::$requestCopy !== null) {
            return self::$requestCopy;
        }

        $files = self::styleFiles();
        if ($files === []) {
            return ['ok' => true, 'created' => false, 'file' => ''];
        }

        $result = BackupService::snapshotContents(self::BACKUP_BUCKET, self::BACKUP_FILE, self::bundle($files), $reason);
        if (!$result['ok']) {
            // A save never fails for want of a backup; the miss is logged and the Backups dialog shows it.
            error_log('FC fence styles backup failed: ' . ($result['error'] ?? 'unknown error'));
        }

        return self::$requestCopy = $result;
    }

    /**
     * Says whether a backup is what writable/fences holds now: every file in it matches its style
     * file, so a restore would change nothing. The style files are read once for the whole list.
     *
     * @return callable(string): bool takes a copy's path
     */
    public static function backupMatcher(): callable
    {
        $live = self::styleFiles();

        return static function (string $path) use ($live): bool {
            $files = self::unbundle((string) @file_get_contents($path));

            return $files !== null && array_diff_assoc($files, $live) === [];
        };
    }

    /**
     * Puts every style file a backup holds back as it was. A style added since the backup was made
     * is left alone: a restore never removes a file. No copy of what it replaces is saved (see
     * BackupService::restoreTo()). Takes the copy's name, never a path.
     *
     * @return array{ok:bool,restored:bool,file:string,error?:string,status?:int}
     */
    public static function restoreBackup(string $name): array
    {
        $fail = static fn (string $error, int $status): array => [
            'ok' => false,
            'restored' => false,
            'file' => '',
            'error' => $error,
            'status' => $status,
        ];

        $copy = BackupService::path(self::BACKUP_BUCKET, $name);
        if ($copy === '' || BackupService::sourceName($name) !== self::BACKUP_FILE) {
            return $fail('That backup is no longer in the folder.', 404);
        }

        // The planner loads every fence file, so a copy cut short or a stray file would stop it: each one must parse.
        $files = self::unbundle((string) @file_get_contents($copy));
        foreach ($files ?? [] as $code) {
            if (!self::parses($code)) {
                $files = null;
                break;
            }
        }
        if ($files === null) {
            return $fail('That copy does not hold fence style files PHP can read. Nothing was changed.', 400);
        }

        $changed = array_diff_assoc($files, self::styleFiles());
        if ($changed === []) {
            return ['ok' => true, 'restored' => false, 'file' => $name];
        }

        // Every file is written beside the backup first: a restore cut short changes no style, and leaves no stray .php among them.
        $dir = self::fencesDir();
        $staged = [];
        $failed = '';
        foreach ($changed as $file => $code) {
            $target = $dir . DIRECTORY_SEPARATOR . $file;
            $tmp = $copy . '.tmp.' . getmypid() . '.' . bin2hex(random_bytes(4));
            $staged[$target] = $tmp;
            if (
                !is_writable($dir)
                || (file_exists($target) && !is_writable($target))
                || @file_put_contents($tmp, $code) !== strlen($code)
            ) {
                $failed = $file . ' is not writable. Nothing was changed.';
                break;
            }
        }
        foreach ($failed === '' ? $staged : [] as $target => $tmp) {
            if (!@rename($tmp, $target)) {
                $failed = 'Unable to save ' . basename($target) . '. Restore this backup again.';
                break;
            }
            // As after FenceFileService::writeConfig(): a server with opcache would keep serving the file replaced.
            if (function_exists('opcache_invalidate')) {
                opcache_invalidate($target, true);
            }
        }
        foreach ($staged as $tmp) {
            @unlink($tmp);
        }
        clearstatcache();

        return $failed === '' ? ['ok' => true, 'restored' => true, 'file' => $name] : $fail($failed, 500);
    }

    /**
     * Removes one backup from the folder for good. Takes the copy's name, never a path.
     *
     * @return array{ok:bool,deleted:bool,file:string,error?:string,status?:int}
     */
    public static function deleteBackup(string $name): array
    {
        return BackupService::remove(self::BACKUP_BUCKET, $name);
    }

    /**
     * Every style file's source, name => bytes, in the catalogue's own order. A file whose name a
     * backup cannot carry is left out.
     *
     * @return array<string, string>
     */
    private static function styleFiles(): array
    {
        $paths = glob(self::fencesDir() . DIRECTORY_SEPARATOR . '*.php') ?: [];
        sort($paths, SORT_NATURAL);

        $files = [];
        foreach ($paths as $path) {
            $code = preg_match(self::STYLE_FILE_PATTERN, basename($path)) === 1 ? @file_get_contents($path) : false;
            if ($code !== false) {
                $files[basename($path)] = $code;
            }
        }

        return $files;
    }

    /**
     * What a backup holds, as one JSON document: `files`, every style file name => source, which
     * Restore puts back byte for byte, and `styles`, the same styles as Export Fence Styles writes
     * them, so Import Fence Styles reads a downloaded backup (a copy with files only was refused,
     * Dec 2026). It carries no date, so unchanged styles always give the same bytes and are not
     * copied twice.
     *
     * @param array<string, string> $files
     */
    private static function bundle(array $files): string
    {
        // JSON takes UTF-8 only: a file that is not is carried as base64, to come back byte for byte.
        $files = array_map(
            static fn (string $code): string|array => preg_match('//u', $code) === 1 ? $code : ['base64' => base64_encode($code)],
            $files
        );

        // A value JSON cannot carry costs that value in `styles`, never the copy: `files` is what Restore needs.
        return (string) json_encode(
            ['type' => self::BACKUP_TYPE, 'version' => 1, 'styles' => self::exportEntries(), 'files' => $files],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR
        );
    }

    /**
     * Every style in the shape of FenceStylesController::bulkExportStyles(): edit in pairs, Import
     * Fence Styles reads both.
     *
     * @return list<array{slug:string,title:string,config:array<string,mixed>}>
     */
    private static function exportEntries(): array
    {
        try {
            $fences = FenceStyleModel::catalog()['fences'];
        } catch (\Throwable $e) {
            // A fence file PHP cannot load still gets its backup; that copy restores but does not import.
            return [];
        }

        $styles = [];
        foreach ($fences as $slug => $config) {
            if (is_array($config)) {
                $styles[] = ['slug' => (string) $slug, 'title' => (string) ($config['title'] ?? $slug), 'config' => $config];
            }
        }

        return $styles;
    }

    /**
     * The style files a backup holds, name => bytes; null when $json is not a fence styles backup,
     * or names a file that could not sit in writable/fences.
     *
     * @return array<string, string>|null
     */
    private static function unbundle(string $json): ?array
    {
        $data = json_decode($json, true);
        $held = is_array($data) && ($data['type'] ?? '') === self::BACKUP_TYPE ? ($data['files'] ?? null) : null;
        if (!is_array($held) || $held === []) {
            return null;
        }

        $files = [];
        foreach ($held as $name => $code) {
            if (is_array($code)) {
                $code = is_string($code['base64'] ?? null) ? base64_decode($code['base64'], true) : false;
            }
            if (!is_string($code) || preg_match(self::STYLE_FILE_PATTERN, (string) $name) !== 1) {
                return null;
            }
            $files[(string) $name] = $code;
        }

        return $files;
    }

    /** True when $code is a fence file PHP can load. */
    private static function parses(string $code): bool
    {
        if (!str_starts_with(ltrim($code), '<?php') || !str_contains($code, '$fences[')) {
            return false;
        }
        if (function_exists('token_get_all')) {
            try {
                token_get_all($code, TOKEN_PARSE);
            } catch (\ParseError $e) {
                return false;
            }
        }

        return true;
    }

    /** Takes back this request's copy when the write it was made for left every style as it was. */
    private static function discardCopyIfUnchanged(): void
    {
        $copy = self::$requestCopy;
        if ($copy === null || empty($copy['created'])) {
            return;
        }
        clearstatcache();
        if (BackupService::holdsBytes(BackupService::path(self::BACKUP_BUCKET, $copy['file']), self::bundle(self::styleFiles()))) {
            BackupService::delete(self::BACKUP_BUCKET, $copy['file']);
            self::$requestCopy = null;
        }
    }
}
