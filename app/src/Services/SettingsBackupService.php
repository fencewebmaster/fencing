<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

use Fc\Admin\Models\StoreProductModel;
use Fc\Admin\Models\SystemProductModel;

/**
 * Settings → Import / Export → Backups: dated copies of this site's settings and data, made by hand or
 * before an import, so an import that failed or brought in the wrong thing can be undone. CSRF checks stay
 * in the Controller.
 *
 * A copy is the file Export makes, so the Import card takes a downloaded one too, with two more keys at its
 * end: `styleFiles`, the fence style files as they are, where an export has only their values, and `backup`,
 * what the copy covers and where in it each value sits. A whole site's copy is larger than the memory PHP
 * gets, so a part is read on its own, and a long list a line at a time.
 */
final class SettingsBackupService
{
    /** Copies sit in writable/backups/import-export, which the web server never serves. */
    public const BUCKET = 'import-export';

    /** Every copy is named after it: backup-{UTC stamp}-{reason}.json. */
    private const FILE = 'backup.json';

    /** Copies made before an import that stay; one made by hand stays until it is deleted. */
    private const KEEP_AUTOMATIC = 10;

    /**
     * An import adds to these instead of replacing them. A copy covers them even when they are empty, as a
     * restore then takes out what an import has added (ImportJournalService).
     */
    private const ADDED_TO = ['fence-styles', 'media-library', 'planner-entries'];

    /** How a copy's last key starts, on a line of its own, and more bytes than that line and the closing one take. */
    private const LAST_KEY = "\n    \"backup\": ";
    private const LAST_BYTES = 16384;

    /** A restore request goes on for about this long and leaves the rest to the next: many hosts stop one after 30 seconds. */
    private const SECONDS = 8;

    /** How much of a list is put back at a time. */
    private const BATCH_ITEMS = 200;
    private const BATCH_BYTES = 2 * 1024 * 1024;

    private const JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR;

    private const GONE = 'That backup is no longer in the folder.';
    private const DAMAGED = 'That backup is damaged, or was changed outside this page, so it cannot be restored.';

    /**
     * Saves a copy of what an import is about to write (`$before`, part ids), or of everything the role may
     * export. `file` is the copy made, or the newest one when it already holds the same; '' when this site
     * has nothing to copy.
     *
     * @param list<string>|null $before
     * @return array{ok:bool,created?:bool,file?:string,error?:string,status?:int}
     */
    public static function create(?array $before = null): array
    {
        $all = SettingsTransferService::parts();
        $parts = array_values(array_filter($all, static fn (array $part): bool => $part['can_export']));
        if ($before !== null) {
            $chosen = SettingsTransferService::chosen($before, 'can_import', 'import');
            if (!$chosen['ok']) {
                return $chosen;
            }
            $parts = $chosen['parts'];
        }

        $result = SettingsTransferService::file($parts);
        if (!$result['ok']) {
            return $result;
        }
        ['file' => $file, 'at' => $at] = $result;

        $held = [];
        foreach ($parts as $part) {
            $values = array_intersect_key($at, array_flip($part['keys']));
            if ($values !== [] || in_array($part['id'], self::ADDED_TO, true)) {
                $held[$part['id']] = in_array($part['id'], ['planner-entries', 'group-permissions'], true)
                    ? array_sum(array_column($values, 3))
                    : SettingsTransferService::count($part['id']);
            }
        }
        if ($held === []) {
            return ['ok' => true, 'created' => false, 'file' => ''];
        }

        try {
            $write = static function (string $text) use ($file): void {
                if (fwrite($file, $text) !== strlen($text)) {
                    throw new \RuntimeException('PHP could not write its temporary file.');
                }
            };
            // Over the closing "\n}", which goes back at the end.
            fseek($file, -2, SEEK_END);
            if (isset($held['fence-styles'])) {
                $styles = json_encode((object) FenceStyleMaintenanceService::filesForBackup(), self::JSON_FLAGS);
                $write(",\n    \"styleFiles\": ");
                $at['styleFiles'] = [(int) ftell($file), strlen($styles), sha1($styles)];
                $write($styles);
            }
            // The same in two copies that hold the same, whenever they were made.
            $mark = sha1(json_encode([array_keys($held), array_column($at, 2)], self::JSON_FLAGS));
            $write(',' . self::LAST_KEY . json_encode([
                'mark' => $mark,
                'whole' => count($parts) === count($all),
                'parts' => $held,
                'at' => $at,
            ], self::JSON_FLAGS) . "\n}");
        } catch (\JsonException | \RuntimeException $e) {
            return ['ok' => false, 'error' => $e->getMessage(), 'status' => 500];
        }

        self::sweep();
        $copy = BackupService::snapshotStream(
            self::BUCKET,
            self::FILE,
            $file,
            static fn (string $path): bool => (self::contents($path)['mark'] ?? '') === $mark,
            $before === null ? BackupService::REASON_MANUAL : 'import',
            self::KEEP_AUTOMATIC
        );
        if (!$copy['ok']) {
            return ['ok' => false, 'error' => $copy['error'] ?? '', 'status' => 500];
        }
        ImportJournalService::trim();

        return ['ok' => true, 'created' => $copy['created'], 'file' => $copy['file']];
    }

    /**
     * Every copy, newest first. `parts` is how many of its things each part holds, by part id (0 for one that
     * is not counted), or null when the copy cannot be read; `whole` says that it was made of everything.
     *
     * @return list<array{file:string,time:int,size:int,before_import:bool,whole:bool,parts:array<string,int>|null}>
     */
    public static function all(): array
    {
        return array_map(static function (array $copy): array {
            $held = self::contents(BackupService::path(self::BUCKET, $copy['name']));

            return [
                'file' => $copy['name'],
                'time' => $copy['time'],
                'size' => $copy['size'],
                'before_import' => $copy['reason'] !== BackupService::REASON_MANUAL,
                'whole' => (bool) ($held['whole'] ?? false),
                'parts' => $held['parts'] ?? null,
            ];
        }, BackupService::files(self::BUCKET, self::FILE));
    }

    /**
     * Where a copy is, for the Download: it takes the role's permission to export every part it holds.
     *
     * @return array{ok:bool,path?:string,filename?:string,error?:string,status?:int}
     */
    public static function download(string $name): array
    {
        $path = BackupService::path(self::BUCKET, $name);
        $held = self::contents($path);
        if ($held === null) {
            return ['ok' => false, 'error' => $path === '' ? self::GONE : self::DAMAGED, 'status' => 404];
        }
        $chosen = SettingsTransferService::chosen(array_keys($held['parts']), 'can_export', 'export');
        if (!$chosen['ok']) {
            return $chosen;
        }

        return ['ok' => true, 'path' => $path, 'filename' => AdminSiteRegistry::currentSiteFilenameSlug() . '-' . $name];
    }

    /**
     * Removes one copy for good. Takes its name, never a path, and a role that can export or import every
     * part in it.
     *
     * @return array{ok:bool,deleted?:bool,file?:string,error?:string,status?:int}
     */
    public static function delete(string $name): array
    {
        $held = self::contents(BackupService::path(self::BUCKET, $name));
        foreach (SettingsTransferService::parts() as $part) {
            if (isset($held['parts'][$part['id']]) && !$part['can_export'] && !$part['can_import']) {
                return ['ok' => false, 'error' => 'You do not have permission to delete a backup of ' . $part['label'] . '.', 'status' => 403];
            }
        }

        $result = BackupService::remove(self::BUCKET, $name);
        if ($result['ok']) {
            ImportJournalService::trim();
        }

        return $result;
    }

    /**
     * Puts one part of a copy back; the tab asks for them one after another. A long list goes on from $from,
     * the `next` of the answer before, until that is null. No copy of what it replaces is saved (asked for
     * Dec 2026); the tab says so.
     *
     * `count` is how many items were put back, `removed` how many that an import had added were taken out,
     * and `kept` how many entries stayed as they are because a customer or an admin has changed them since.
     *
     * @return array{ok:bool,count?:int,removed?:int,kept?:int,next?:int|null,error?:string,status?:int}
     */
    public static function restore(string $name, string $id, int $from = 0): array
    {
        $time = array_column(BackupService::files(self::BUCKET, self::FILE), 'time', 'name')[$name] ?? null;
        if ($time === null) {
            return ['ok' => false, 'error' => self::GONE, 'status' => 404];
        }
        $chosen = SettingsTransferService::chosen([$id], 'can_import', 'restore');
        if (!$chosen['ok']) {
            return $chosen;
        }
        $part = $chosen['parts'][0];
        $path = BackupService::path(self::BUCKET, $name);
        $held = self::contents($path);
        if (!isset($held['parts'][$id])) {
            return ['ok' => false, 'error' => $held === null ? self::DAMAGED : 'This backup does not hold ' . $part['label'] . '.', 'status' => 400];
        }

        // Once the permissions are read, as those open it again: the rest of the admin must not wait for this.
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }
        // Some hosts turn these two off. A page closed meanwhile must not leave a part half put back.
        if (function_exists('set_time_limit')) {
            @set_time_limit(0);
        }
        if (function_exists('ignore_user_abort')) {
            ignore_user_abort(true);
        }

        // The values of this part alone; the fence styles go back as files.
        $at = array_intersect_key($held['at'], array_flip($id === 'fence-styles' ? ['styleFiles'] : $part['keys']));
        $written = in_array($id, self::ADDED_TO, true) ? ImportJournalService::since($id, $time) : [];
        try {
            // Before anything is changed, so a damaged copy never goes back in part.
            foreach ($from === 0 ? $at : [] as $value) {
                self::check($path, $value);
            }
            $result = match ($id) {
                'addresses' => self::restoreAddresses($path, $at['addresses']),
                'system-products', 'store-products', 'product-skus' => self::restoreProducts($path, $at, $part),
                'fence-styles' => FenceStyleMaintenanceService::restoreFiles(self::value($path, $at['styleFiles']), $written),
                'media-library' => self::restorePictures($path, $at['mediaLibrary'] ?? null, $written, $from),
                'planner-entries' => self::restoreEntries($path, $at['plannerEntries'] ?? null, $written, $from),
                default => self::restoreByImport($path, $at, $part),
            };
        } catch (\JsonException) {
            $result = ['ok' => false, 'error' => self::DAMAGED];
        } catch (\RuntimeException $e) {
            $result = ['ok' => false, 'error' => $e->getMessage()];
        }

        return $result['ok'] ? $result : $result + ['status' => 500];
    }

    /**
     * A settings group or the group permissions: saved as an import of that part alone would be.
     *
     * @param array<string, array<int, int|string>> $at
     * @param array{id:string,section:string} $part
     * @return array{ok:bool,count?:int,error?:string}
     */
    private static function restoreByImport(string $path, array $at, array $part): array
    {
        $values = [];
        foreach ($at as $key => $value) {
            $values[] = '"' . $key . '": ' . self::json($path, $value);
        }
        $result = SettingsTransferService::import('{"' . $part['section'] . '": {' . implode(', ', $values) . '}}', [$part['id']]);

        return [
            'ok' => $result['ok'],
            'count' => $result['results'][$part['id']]['count'] ?? 0,
            'error' => $result['results'][$part['id']]['error'] ?? $result['error'] ?? '',
        ];
    }

    /**
     * The product files, byte for byte. Not through their pages' own imports: each adds a copy to its page's
     * Backups, and a restore saves none.
     *
     * @param array<string, array<int, int|string>> $at
     * @param array{id:string,keys:list<string>} $part
     * @return array{ok:bool,error?:string}
     */
    private static function restoreProducts(string $path, array $at, array $part): array
    {
        $value = self::value($path, $at[$part['keys'][0]]);
        // System Products is the Store model's file and Store Products the System model's: inverted on purpose.
        if ($part['id'] === 'system-products') {
            self::putCsv(StoreProductModel::csvPath(), $value);
            StoreProductMaintenanceService::invalidateCache();
        } elseif ($part['id'] === 'product-skus') {
            self::putCsv(MissingSkuScanService::csvPath(), $value);
        } else {
            foreach ($value as $name => $csv) {
                $source = SystemProductMaintenanceService::source((string) $name);
                if ($source !== '') {
                    self::putCsv(SystemProductModel::csvPath($source), $csv);
                    SystemProductModel::invalidateCache($source);
                    WcProductSkuIndex::invalidate($source);
                }
            }
        }

        return ['ok' => true];
    }

    /** @throws \RuntimeException when the file cannot be replaced */
    private static function putCsv(string $target, mixed $csv): void
    {
        $csv = SettingsTransferService::csvText($csv);
        $error = BackupService::putInPlace(
            self::BUCKET,
            $target,
            basename($target),
            static fn (string $tmp): bool => @file_put_contents($tmp, $csv) === strlen($csv)
        );
        if ($error !== '') {
            throw new \RuntimeException($error);
        }
    }

    /**
     * The address book, unless the one here is the same: it takes a check of every line to replace it.
     *
     * @param array{int,int,string} $at
     * @return array{ok:bool,error?:string}
     */
    private static function restoreAddresses(string $path, array $at): array
    {
        $before = '"gzip": "';
        $start = strpos((string) file_get_contents($path, false, null, $at[0], 200), $before);
        if ($start === false) {
            throw new \RuntimeException(self::DAMAGED);
        }
        $start += strlen($before);

        $gzip = BackupService::tmpPath(self::BUCKET);
        $in = fopen($path, 'rb');
        $out = @fopen($gzip, 'wb');
        if ($in === false || $out === false) {
            throw new \RuntimeException(BackupService::label(self::BUCKET) . ' is not writable.');
        }
        try {
            stream_filter_append($out, 'convert.base64-decode', STREAM_FILTER_WRITE);
            // As far as the value's closing `"}`.
            stream_copy_to_stream($in, $out, $at[1] - $start - 2, $at[0] + $start);
            fclose($in);
            fclose($out);
            $live = @sha1_file(AddressLookupService::dataPath());
            if ($live !== false && $live === @hash_file('sha1', 'compress.zlib://' . $gzip)) {
                return ['ok' => true];
            }
            $result = AddressBookService::importChunk(bin2hex(random_bytes(8)), 0, 1, 0, (int) filesize($gzip), $gzip);

            return ['ok' => $result['ok'], 'error' => (string) ($result['error'] ?? '')];
        } finally {
            @unlink($gzip);
        }
    }

    /**
     * @param array{int,int,string}|null $at null when the Media Library was empty
     * @param array<array-key, array{added:bool,state:string}> $written
     * @return array{ok:bool,count?:int,removed?:int,next?:int|null,error?:string}
     */
    private static function restorePictures(string $path, ?array $at, array $written, int $from): array
    {
        $added = self::addedSince($written);
        if ($from === 0 && $added !== [] && $at !== null) {
            foreach (self::items($path, $at, 0, true) as $picture) {
                unset($added[array_key_first($picture)]);
            }
        }
        $removed = $from === 0 ? GalleryMaintenanceService::removeAdded($added) : 0;

        return ['removed' => $removed] + self::restoreList($path, $at, $from, true, static function (array $pictures): array {
            foreach ($pictures as $picture) {
                $name = (string) array_key_first($picture);
                $result = GalleryMaintenanceService::importPicture($name, (string) base64_decode((string) reset($picture)));
                if (!$result['ok']) {
                    return ['ok' => false, 'error' => $name . ': ' . ($result['error'] ?? '')];
                }
            }

            return ['ok' => true, 'count' => count($pictures)];
        });
    }

    /**
     * @param array{int,int,string}|null $at null when there were no entries
     * @param array<array-key, array{added:bool,state:string}> $written
     * @return array{ok:bool,count?:int,removed?:int,kept?:int,next?:int|null,error?:string}
     */
    private static function restoreEntries(string $path, ?array $at, array $written, int $from): array
    {
        $added = $from === 0 ? self::addedSince($written) : [];
        if ($added !== [] && $at !== null) {
            foreach (self::items($path, $at, 0, false) as $entry) {
                unset($added[PlannerEntryMaintenanceService::plannerKey($entry['planner_id'] ?? '')]);
            }
        }
        $gone = PlannerEntryMaintenanceService::removeAdded($added);
        if (!$gone['ok']) {
            return $gone;
        }
        $result = self::restoreList(
            $path,
            $at,
            $from,
            false,
            static fn (array $entries): array => PlannerEntryMaintenanceService::restoreEntries($entries, $written)
        );

        return ['removed' => $gone['count'], 'kept' => $gone['kept'] + ($result['kept'] ?? 0)] + $result;
    }

    /**
     * What an import has added since a copy was made, by the state it was left in.
     *
     * @param array<array-key, array{added:bool,state:string}> $written
     * @return array<array-key, string>
     */
    private static function addedSince(array $written): array
    {
        $added = [];
        foreach ($written as $id => $item) {
            if ($item['added']) {
                $added[$id] = $item['state'];
            }
        }

        return $added;
    }

    /**
     * Puts a list back with $put, a batch at a time, until it is done or the request has had its time.
     *
     * @param array{int,int,string}|null $at
     * @param callable(list<mixed>): array{ok:bool,count?:int,kept?:int,error?:string} $put
     * @return array{ok:bool,count?:int,kept?:int,next?:int|null,error?:string}
     */
    private static function restoreList(string $path, ?array $at, int $from, bool $named, callable $put): array
    {
        $done = ['ok' => true, 'count' => 0, 'kept' => 0, 'next' => null];
        if ($at === null) {
            return $done;
        }

        $until = microtime(true) + self::SECONDS;
        $batch = [];
        $start = $from;
        foreach (self::items($path, $at, $from, $named) as $next => $item) {
            $batch[] = $item;
            $last = $next >= $at[1] - 1;
            if (!$last && count($batch) < self::BATCH_ITEMS && $next - $start < self::BATCH_BYTES) {
                continue;
            }
            $result = $put($batch);
            if (!$result['ok']) {
                return $result + $done;
            }
            $done['count'] += $result['count'] ?? 0;
            $done['kept'] += $result['kept'] ?? 0;
            if (!$last && microtime(true) > $until) {
                return ['next' => $next] + $done;
            }
            $batch = [];
            $start = $next;
        }

        return $done;
    }

    /**
     * A list's items, which an export writes one to a line, from byte $from of it on.
     *
     * @param array{int,int,string} $at
     * @return \Generator<int, array<mixed>> each by where the one after it starts; a `$named` one as name => value
     * @throws \JsonException when the copy does not hold what it says
     */
    private static function items(string $path, array $at, int $from, bool $named): \Generator
    {
        $file = fopen($path, 'rb');
        fseek($file, $at[0] + $from);
        // The last byte is the list's closing bracket.
        while ($from < $at[1] - 1 && ($line = fgets($file)) !== false) {
            $from += strlen($line);
            $line = rtrim($line, ",\n");
            if ($line !== '[' && $line !== '{') {
                yield $from => json_decode($named ? '{' . $line . '}' : $line, true, 512, JSON_THROW_ON_ERROR);
            }
        }
        fclose($file);
    }

    /**
     * What a copy says of itself in its last key; null when there is no such copy, or it was cut short.
     *
     * @return array{mark:string,whole:bool,parts:array<string,int>,at:array<string, array<int, int|string>>}|null
     */
    private static function contents(string $path): ?array
    {
        if ($path === '') {
            return null;
        }
        $end = (string) @file_get_contents($path, false, null, max(0, (int) @filesize($path) - self::LAST_BYTES));
        $start = strrpos($end, self::LAST_KEY);
        if ($start === false || !str_ends_with($end, "}\n}")) {
            return null;
        }
        $held = json_decode(substr($end, $start + strlen(self::LAST_KEY), -2), true);

        return is_array($held) && is_array($held['parts'] ?? null) && is_array($held['at'] ?? null) ? $held : null;
    }

    /** One value's JSON out of a copy. @param array{int,int,string} $at */
    private static function json(string $path, array $at): string
    {
        return (string) @file_get_contents($path, false, null, $at[0], $at[1]);
    }

    /** @param array{int,int,string} $at */
    private static function value(string $path, array $at): mixed
    {
        return json_decode(self::json($path, $at), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * Refuses a copy whose value is not what was saved, read a piece at a time.
     *
     * @param array{int,int,string} $at
     * @throws \RuntimeException
     */
    private static function check(string $path, array $at): void
    {
        $file = fopen($path, 'rb');
        fseek($file, $at[0]);
        $hash = hash_init('sha1');
        hash_update_stream($hash, $file, $at[1]);
        fclose($file);
        if (hash_final($hash) !== $at[2]) {
            throw new \RuntimeException(self::DAMAGED);
        }
    }

    /** Drops what requests cut short have left behind: pieces of copies, as large as a copy. */
    private static function sweep(): void
    {
        $dir = BackupService::dir(self::BUCKET) . DIRECTORY_SEPARATOR;
        foreach (@scandir($dir) ?: [] as $name) {
            if (str_contains($name, '.tmp.') && (int) @filemtime($dir . $name) < time() - 900) {
                @unlink($dir . $name);
            }
        }
    }
}
