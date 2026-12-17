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

    private const NOT_STYLES = 'That copy does not hold fence style files PHP can read. Nothing was changed.';

    /** Fence files are PHP, with a style's slug and setting names written in as they are: an import takes plain ones only. */
    private const IMPORT_NAME_PATTERN = '/^[A-Za-z0-9_-]+\z/';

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

    /**
     * Saves the styles an import file holds, in exportEntries()' shape, each with one backup of
     * them all taken first. A style this site has is rewritten, one it lacks gets a file of its
     * own, and a style the file does not name is left as it is.
     *
     * @param array<mixed> $styles
     * @return array{updated:int,created:int,failed:list<string>} `failed` holds the slugs that were not saved
     */
    public static function importStyles(array $styles): array
    {
        $catalog = FenceStyleModel::catalog();
        $updated = 0;
        $created = 0;
        $failed = [];

        foreach ($styles as $entry) {
            if (!is_array($entry)) {
                $failed[] = '';
                continue;
            }

            $slug = trim((string) ($entry['slug'] ?? ''));
            $config = isset($entry['config']) && is_array($entry['config']) ? $entry['config'] : null;

            if (
                $slug === '' || $config === null || trim((string) ($config['title'] ?? '')) === ''
                || preg_grep(self::IMPORT_NAME_PATTERN, [$slug, ...array_map('strval', array_keys($config))], PREG_GREP_INVERT) !== []
            ) {
                $failed[] = $slug;
                continue;
            }

            $filePath = $catalog['fileSlugMap'][$slug] ?? '';

            if ($filePath !== '') {
                $result = self::save($filePath, $slug, $config, 'import');
                if (!empty($result['ok'])) {
                    $updated++;
                    ImportJournalService::note('fence-styles', [], [basename($filePath) => (string) sha1_file($filePath)]);
                } else {
                    $failed[] = $slug;
                }
                continue;
            }

            // Slug has no writable/fences/*.php file yet — create one instead of failing,
            // so importing a backup/export into an empty or partial catalog can bootstrap it.
            $result = FenceFileService::createFile($slug, $config);
            if (!empty($result['ok'])) {
                $created++;
                $catalog['fileSlugMap'][$slug] = (string) $result['filePath'];
                ImportJournalService::note('fence-styles', [basename($result['filePath']) => (string) sha1_file($result['filePath'])]);
            } else {
                $failed[] = $slug;
            }
        }

        return ['updated' => $updated, 'created' => $created, 'failed' => $failed];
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

        $files = self::unbundle((string) @file_get_contents($copy));
        if ($files === null || !self::allParse($files)) {
            return $fail(self::NOT_STYLES, 400);
        }

        $changed = array_diff_assoc($files, self::styleFiles());
        if ($changed === []) {
            return ['ok' => true, 'restored' => false, 'file' => $name];
        }
        $failed = self::putInPlace($changed, self::BACKUP_BUCKET);

        return $failed === '' ? ['ok' => true, 'restored' => true, 'file' => $name] : $fail($failed, 500);
    }

    /**
     * restoreBackup() for Settings → Import / Export, whose backups carry the same files among much else. It
     * also takes out the style files an import has added since, as nobody could from the page: those still as
     * the import left them.
     *
     * @param array<mixed> $held filesForBackup()'s answer when the backup was made
     * @param array<array-key, array{added:bool,state:string}> $written ImportJournalService::since()
     * @return array{ok:bool,count?:int,removed?:int,error?:string}
     */
    public static function restoreFiles(array $held, array $written): array
    {
        $files = self::heldFiles($held);
        if ($files === null || !self::allParse($files)) {
            return ['ok' => false, 'error' => self::NOT_STYLES];
        }

        $live = self::styleFiles();
        $changed = array_diff_assoc($files, $live);
        $failed = self::putInPlace($changed, SettingsBackupService::BUCKET);
        if ($failed !== '') {
            return ['ok' => false, 'error' => $failed];
        }
        $states = array_map('sha1', $changed);
        ImportJournalService::note('fence-styles', array_diff_key($states, $live), array_intersect_key($states, $live));

        $removed = 0;
        foreach (array_diff_key($live, $files) as $file => $code) {
            $path = self::fencesDir() . DIRECTORY_SEPARATOR . $file;
            if (($written[$file]['added'] ?? false) && $written[$file]['state'] === sha1($code) && @unlink($path)) {
                $removed++;
                if (function_exists('opcache_invalidate')) {
                    opcache_invalidate($path, true);
                }
            }
        }

        return ['ok' => true, 'count' => count($files), 'removed' => $removed];
    }

    /**
     * True when every one is a fence file PHP can load. The planner loads them all, so a copy cut short or a
     * stray file would stop it.
     *
     * @param array<string, string> $files
     */
    private static function allParse(array $files): bool
    {
        foreach ($files as $code) {
            if (!self::parses($code)) {
                return false;
            }
        }

        return true;
    }

    /**
     * Writes style files over the ones there. Each is written in the backups folder first: a restore cut
     * short changes no style, and leaves no stray .php among them.
     *
     * @param array<string, string> $files name => source
     * @return string why they could not be, '' when they were
     */
    private static function putInPlace(array $files, string $bucket): string
    {
        $dir = self::fencesDir();
        $staged = [];
        $failed = '';
        foreach ($files as $file => $code) {
            $target = $dir . DIRECTORY_SEPARATOR . $file;
            $tmp = BackupService::tmpPath($bucket);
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

        return $failed;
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
        // A value JSON cannot carry costs that value in `styles`, never the copy: `files` is what Restore needs.
        return (string) json_encode(
            ['type' => self::BACKUP_TYPE, 'version' => 1, 'styles' => self::exportEntries(), 'files' => self::filesForBackup($files)],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR
        );
    }

    /**
     * Every style file as a backup's JSON carries it. JSON takes UTF-8 only: a file that is not goes as
     * base64, to come back byte for byte.
     *
     * @param array<string, string>|null $files styleFiles(), when the caller has read them already
     * @return array<string, string|array{base64:string}>
     */
    public static function filesForBackup(?array $files = null): array
    {
        return array_map(
            static fn (string $code): string|array => preg_match('//u', $code) === 1 ? $code : ['base64' => base64_encode($code)],
            $files ?? self::styleFiles()
        );
    }

    /**
     * Every style in the shape of FenceStylesController::bulkExportStyles(): edit in pairs, Import
     * Fence Styles reads both. A settings export carries them in this shape too.
     *
     * @return list<array{slug:string,title:string,config:array<string,mixed>}>
     */
    public static function exportEntries(): array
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

        return is_array($held) && $held !== [] ? self::heldFiles($held) : null;
    }

    /**
     * filesForBackup() back to name => bytes; null when one could not sit in writable/fences.
     *
     * @param array<mixed> $held
     * @return array<string, string>|null
     */
    private static function heldFiles(array $held): ?array
    {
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
