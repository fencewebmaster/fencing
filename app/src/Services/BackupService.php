<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

/**
 * Dated copies of data files under writable/backups/{bucket}/, taken before a file is changed.
 * The folder is each site's own (gitignored) and is created on first use. A copy is named
 * {file}-{UTC stamp}-{reason}.{ext}, so the name alone says which file it holds, and when and why
 * it was made. A bucket may hold several files' copies (both store catalogues): newest copy,
 * shared copy and limit are then each file's own. Fence Styles saves every style as one copy,
 * fence-styles.json (snapshotContents()).
 */
final class BackupService
{
    /** A copy asked for by hand; it is never pruned. */
    public const REASON_MANUAL = 'manual';

    /** Automatic copies kept per file, unless the caller keeps fewer. */
    public const KEEP_AUTOMATIC = 100;

    /** Small edits this close together share the copy taken before the first of them. */
    private const BURST_SECONDS = 600;

    /** A file name a copy's own name can carry. Case is kept: fence files are upper case, and Linux tells them apart. */
    private const SOURCE_PATTERN = '/^[A-Za-z0-9][A-Za-z0-9_-]*\.(csv|php|json)$/';

    private const NAME_PATTERN = '/^([A-Za-z0-9][A-Za-z0-9_-]*?)-(\d{8})T(\d{6})Z-([a-z]+)(?:-(\d+))?\.(csv|php|json)$/';

    /**
     * Absolute path to writable/backups/{bucket}, created when missing.
     */
    public static function dir(string $bucket): string
    {
        $dir = FC_ROOT . DIRECTORY_SEPARATOR . 'writable' . DIRECTORY_SEPARATOR . 'backups'
            . DIRECTORY_SEPARATOR . self::bucketName($bucket);
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }

        return $dir;
    }

    /** The folder as shown to an admin, relative to the app root. */
    public static function label(string $bucket): string
    {
        return 'writable/backups/' . self::bucketName($bucket);
    }

    public static function isWritable(string $bucket): bool
    {
        $dir = self::dir($bucket);

        return is_dir($dir) && is_writable($dir);
    }

    /**
     * Copies $source into the bucket. Skipped (ok, created false) when there is no file yet, when
     * its newest copy already holds these bytes, or when $reason and that copy's reason are both in
     * $burstReasons and it was made moments ago. $keep is how many automatic copies of this file stay.
     *
     * @param list<string> $burstReasons
     * @return array{ok:bool,created:bool,file:string,error?:string}
     */
    public static function snapshot(
        string $bucket,
        string $source,
        string $reason,
        array $burstReasons = [],
        int $keep = self::KEEP_AUTOMATIC
    ): array {
        if (!is_file($source) || !is_readable($source)) {
            return ['ok' => true, 'created' => false, 'file' => ''];
        }

        return self::store(
            $bucket,
            basename($source),
            $reason,
            $burstReasons,
            $keep,
            static fn (string $copy): bool => self::sameBytes($copy, $source),
            static fn (string $tmp): bool => @copy($source, $tmp)
        );
    }

    /**
     * snapshot() of bytes that are no one file on disk, saved as a copy of $of: Fence Styles' one
     * copy of every style. Skipped (ok, created false) when its newest copy already holds them.
     *
     * @return array{ok:bool,created:bool,file:string,error?:string}
     */
    public static function snapshotContents(
        string $bucket,
        string $of,
        string $contents,
        string $reason,
        int $keep = self::KEEP_AUTOMATIC
    ): array {
        return self::store(
            $bucket,
            $of,
            $reason,
            [],
            $keep,
            static fn (string $copy): bool => self::holdsBytes($copy, $contents),
            static fn (string $tmp): bool => @file_put_contents($tmp, $contents) === strlen($contents)
        );
    }

    /**
     * snapshot() of a file still open, for one too large to hold: a whole site's Settings → Import / Export
     * backup. $same says whether a copy on disk already holds it. Only PHP itself may read such a copy, as
     * with config.php: it can carry API keys and customers' details.
     *
     * @param resource $stream
     * @param callable(string): bool $same
     * @return array{ok:bool,created:bool,file:string,error?:string}
     */
    public static function snapshotStream(
        string $bucket,
        string $of,
        $stream,
        callable $same,
        string $reason,
        int $keep = self::KEEP_AUTOMATIC
    ): array {
        return self::store($bucket, $of, $reason, [], $keep, $same, static function (string $tmp) use ($stream): bool {
            $out = @fopen($tmp, 'wb');
            if ($out === false) {
                return false;
            }
            @chmod($tmp, 0600);
            fseek($stream, 0, SEEK_END);
            $size = ftell($stream);
            rewind($stream);
            $copied = @stream_copy_to_stream($stream, $out);

            return fclose($out) && $copied === $size;
        });
    }

    /**
     * The copy every snapshot makes. $same says whether a copy on disk already holds what is being
     * saved; $write puts that at the path it is given.
     *
     * @param list<string> $burstReasons
     * @param callable(string): bool $same
     * @param callable(string): bool $write
     * @return array{ok:bool,created:bool,file:string,error?:string}
     */
    private static function store(
        string $bucket,
        string $of,
        string $reason,
        array $burstReasons,
        int $keep,
        callable $same,
        callable $write
    ): array {
        // Restore reads the file to put back from the copy's name, so the name must carry it unchanged.
        if (preg_match(self::SOURCE_PATTERN, $of) !== 1) {
            return ['ok' => false, 'created' => false, 'file' => '', 'error' => $of . ' has a name a backup cannot carry.'];
        }

        $reason = preg_replace('/[^a-z]+/', '', strtolower($reason)) ?: 'auto';
        $dir = self::dir($bucket);
        if (!is_dir($dir) || !is_writable($dir)) {
            return ['ok' => false, 'created' => false, 'file' => '', 'error' => self::label($bucket) . ' is not writable.'];
        }

        $files = self::files($bucket, $of);
        $newest = $files[0] ?? null;
        if ($newest !== null) {
            if ($same($dir . DIRECTORY_SEPARATOR . $newest['name'])) {
                return ['ok' => true, 'created' => false, 'file' => $newest['name']];
            }
            if (
                in_array($reason, $burstReasons, true)
                && in_array($newest['reason'], $burstReasons, true)
                && time() - $newest['time'] < self::BURST_SECONDS
            ) {
                return ['ok' => true, 'created' => false, 'file' => $newest['name']];
            }
        }

        // Copies made in the same second are numbered -2, -3 in the order made, whatever their reason.
        $now = time();
        $seq = 1;
        foreach ($files as $file) {
            if ($file['time'] === $now) {
                $seq = max($seq, $file['seq'] + 1);
            }
        }
        $stem = pathinfo($of, PATHINFO_FILENAME) . '-' . gmdate('Ymd\THis\Z', $now) . '-' . $reason;
        $ext = '.' . pathinfo($of, PATHINFO_EXTENSION);
        do {
            $name = $stem . ($seq > 1 ? '-' . $seq : '') . $ext;
            $seq++;
        } while (is_file($dir . DIRECTORY_SEPARATOR . $name));

        // Written under a temp name first, so a copy cut short is never listed as a backup.
        $target = $dir . DIRECTORY_SEPARATOR . $name;
        $tmp = $target . '.tmp.' . getmypid();
        if (!$write($tmp) || !@rename($tmp, $target)) {
            @unlink($tmp);

            return ['ok' => false, 'created' => false, 'file' => '', 'error' => 'Could not write to ' . self::label($bucket) . '.'];
        }

        self::prune($bucket, $of, $keep);

        return ['ok' => true, 'created' => true, 'file' => $name];
    }

    /**
     * Takes back the copy snapshot() just made when the change it was made for left $source as it
     * was (a save of the same values, a write that failed): such a copy holds nothing a restore needs.
     *
     * @param array{ok:bool,created:bool,file:string,error?:string} $snapshot
     */
    public static function discardIfUnchanged(string $bucket, array $snapshot, string $source): void
    {
        if (empty($snapshot['created']) || $snapshot['file'] === '') {
            return;
        }
        clearstatcache();
        if (self::sameBytes(self::path($bucket, $snapshot['file']), $source)) {
            self::delete($bucket, $snapshot['file']);
        }
    }

    /**
     * Every copy in the bucket, newest first; with $of (a file name such as products.csv), that
     * file's copies only. `source` is the file a copy holds. `time` is read from the name (UTC), so
     * it survives a folder moved between servers, which resets file dates.
     *
     * @return list<array{name:string,source:string,reason:string,time:int,seq:int,size:int}>
     */
    public static function files(string $bucket, ?string $of = null): array
    {
        $dir = self::dir($bucket);
        $names = is_dir($dir) ? @scandir($dir) : false;
        if (!is_array($names)) {
            return [];
        }

        $files = [];
        foreach ($names as $name) {
            $path = $dir . DIRECTORY_SEPARATOR . $name;
            if (preg_match(self::NAME_PATTERN, $name, $m) !== 1 || !is_file($path)) {
                continue;
            }
            $source = $m[1] . '.' . $m[6];
            if ($of !== null && $source !== $of) {
                continue;
            }
            $time = gmmktime(
                (int) substr($m[3], 0, 2),
                (int) substr($m[3], 2, 2),
                (int) substr($m[3], 4, 2),
                (int) substr($m[2], 4, 2),
                (int) substr($m[2], 6, 2),
                (int) substr($m[2], 0, 4)
            );
            $files[] = [
                'name'   => $name,
                'source' => $source,
                'reason' => $m[4],
                'time'   => $time === false ? (int) @filemtime($path) : $time,
                'seq'    => max(1, (int) ($m[5] ?? 1)),
                'size'   => (int) @filesize($path),
            ];
        }

        usort($files, static fn(array $a, array $b): int => [$b['time'], $b['seq']] <=> [$a['time'], $a['seq']]);

        return $files;
    }

    /** The file a copy holds (products.csv, 4-SLAT.php), read from the copy's name; '' when $name is no backup's name. */
    public static function sourceName(string $name): string
    {
        return preg_match(self::NAME_PATTERN, $name, $m) === 1 ? $m[1] . '.' . $m[6] : '';
    }

    /**
     * Absolute path of one copy, '' unless $name is a backup this bucket holds. Takes a file name,
     * never a path.
     */
    public static function path(string $bucket, string $name): string
    {
        if ($name !== basename($name) || preg_match(self::NAME_PATTERN, $name) !== 1) {
            return '';
        }
        $path = self::dir($bucket) . DIRECTORY_SEPARATOR . $name;

        return is_file($path) && is_readable($path) ? $path : '';
    }

    /** Removes one copy for good; false when the bucket holds no such copy. Takes a file name, never a path. */
    public static function delete(string $bucket, string $name): bool
    {
        $path = self::path($bucket, $name);

        return $path !== '' && @unlink($path);
    }

    /**
     * delete() with the answer the Backups dialog shows.
     *
     * @return array{ok:bool,deleted:bool,file:string,error?:string,status?:int}
     */
    public static function remove(string $bucket, string $name): array
    {
        if (self::path($bucket, $name) === '') {
            return ['ok' => false, 'deleted' => false, 'file' => '', 'error' => 'That backup is no longer in the folder.', 'status' => 404];
        }
        if (!self::delete($bucket, $name)) {
            return ['ok' => false, 'deleted' => false, 'file' => '', 'error' => 'Could not delete that backup.', 'status' => 500];
        }

        return ['ok' => true, 'deleted' => true, 'file' => $name];
    }

    /**
     * Puts one copy back as $target, which $label names in the messages. No copy of the file it
     * replaces is saved (asked for Dec 2026: the "Before a restore" copy each one left in the list
     * was confusing); the dialog says so. The caller checks first that the copy is a file of
     * $target's kind, and drops its own caches after.
     *
     * @return array{ok:bool,restored:bool,file:string,error?:string,status?:int}
     */
    public static function restoreTo(string $bucket, string $name, string $target, string $label): array
    {
        $fail = static fn (string $error, int $status): array => [
            'ok' => false,
            'restored' => false,
            'file' => '',
            'error' => $error,
            'status' => $status,
        ];

        $source = self::path($bucket, $name);
        if ($source === '') {
            return $fail('That backup is no longer in the folder.', 404);
        }
        if (self::sameBytes($source, $target)) {
            return ['ok' => true, 'restored' => false, 'file' => $name];
        }
        $error = self::putInPlace($bucket, $target, $label, static fn (string $tmp): bool => @copy($source, $tmp));

        return $error === '' ? ['ok' => true, 'restored' => true, 'file' => $name] : $fail($error, 500);
    }

    /**
     * Replaces $target, which $label names in the messages, with what $write puts at the path it is given.
     *
     * @param callable(string): bool $write
     * @return string why it could not be replaced, '' when it was
     */
    public static function putInPlace(string $bucket, string $target, string $label, callable $write): string
    {
        if (!is_writable(dirname($target)) || (file_exists($target) && !is_writable($target))) {
            return $label . ' is not writable.';
        }

        // Written in the backups folder first: a copy cut short never becomes the file, nor sits beside it.
        $tmp = self::tmpPath($bucket);
        if (!$write($tmp)) {
            @unlink($tmp);

            return 'Unable to create temporary file.';
        }
        if (!@rename($tmp, $target)) {
            @unlink($tmp);

            return 'Unable to save ' . $label . '.';
        }
        clearstatcache();

        return '';
    }

    /** A path in the bucket for a file on its way somewhere else; files() never lists it. */
    public static function tmpPath(string $bucket): string
    {
        return self::dir($bucket) . DIRECTORY_SEPARATOR . '.tmp.' . getmypid() . '.' . bin2hex(random_bytes(6));
    }

    /** True when both files exist and hold the same bytes. */
    public static function sameBytes(string $a, string $b): bool
    {
        if (!is_file($a) || !is_file($b) || @filesize($a) !== @filesize($b)) {
            return false;
        }
        $hash = @sha1_file($a);

        return $hash !== false && $hash === @sha1_file($b);
    }

    /** True when the file exists and holds exactly these bytes. */
    public static function holdsBytes(string $path, string $contents): bool
    {
        return is_file($path) && @filesize($path) === strlen($contents) && @sha1_file($path) === sha1($contents);
    }

    /** Drops one file's oldest automatic copies past the limit; manual ones are left alone. */
    private static function prune(string $bucket, string $of, int $keep): void
    {
        $dir = self::dir($bucket);
        $kept = 0;
        foreach (self::files($bucket, $of) as $file) {
            if ($file['reason'] === self::REASON_MANUAL || ++$kept <= max(1, $keep)) {
                continue;
            }
            @unlink($dir . DIRECTORY_SEPARATOR . $file['name']);
        }
    }

    private static function bucketName(string $bucket): string
    {
        $bucket = trim((string) preg_replace('/[^a-z0-9_-]+/', '-', strtolower($bucket)), '-');

        return $bucket === '' ? 'files' : $bucket;
    }
}
