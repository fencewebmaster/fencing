<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

/**
 * Which planner entries, pictures and fence style files the imports and restores since the oldest Settings →
 * Import / Export backup have written. Restoring a backup reads it to take out what an import added, which the
 * backup cannot know of, and to leave alone what a customer or an admin has added or changed since. Dates
 * cannot tell them apart: MySQL's clock and PHP's are hours apart on some servers.
 *
 * One JSON line a note, in the backups' own folder. While the site has no such backup nothing is noted.
 */
final class ImportJournalService
{
    private const FILE = 'written.jsonl';

    /**
     * Notes what is being written as id => the state it is left in, which a restore compares with what it
     * finds. `$added` is what was not there before.
     *
     * @param array<string, string> $added
     * @param array<string, string> $changed
     */
    public static function note(string $part, array $added, array $changed = []): void
    {
        if (($added === [] && $changed === []) || BackupService::files(SettingsBackupService::BUCKET) === []) {
            return;
        }

        $path = self::path();
        $new = !is_file($path);
        // Objects, as ids that are numbers would be written as a list without them.
        $line = json_encode(
            ['time' => time(), 'part' => $part, 'added' => (object) $added, 'changed' => (object) $changed],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE
        );
        if (@file_put_contents($path, $line . "\n", FILE_APPEND | LOCK_EX) === false) {
            // The write goes on: a restore then keeps what it finds, which is the safe way to be wrong.
            error_log('FC import journal: could not write to ' . BackupService::label(SettingsBackupService::BUCKET) . '.');
        } elseif ($new) {
            @chmod($path, 0600);
        }
    }

    /**
     * What has been written for one part since $time: whether it was new then, and the state it was last left in.
     *
     * @return array<array-key, array{added:bool,state:string}> by id; PHP turns an id that is a number into one
     */
    public static function since(string $part, int $time): array
    {
        $file = @fopen(self::path(), 'rb');
        if ($file === false) {
            return [];
        }

        $written = [];
        while (($line = fgets($file)) !== false) {
            $note = json_decode($line, true);
            if (!is_array($note) || ($note['part'] ?? '') !== $part || (int) ($note['time'] ?? 0) < $time) {
                continue;
            }
            foreach (['added', 'changed'] as $kind) {
                foreach (is_array($note[$kind] ?? null) ? $note[$kind] : [] as $id => $state) {
                    $written[$id] = ['added' => $written[$id]['added'] ?? $kind === 'added', 'state' => (string) $state];
                }
            }
        }
        fclose($file);

        return $written;
    }

    /** Forgets what was written before the oldest backup there is, as no restore asks for it. */
    public static function trim(): void
    {
        $times = array_column(BackupService::files(SettingsBackupService::BUCKET), 'time');
        $file = is_file(self::path()) ? @fopen(self::path(), 'r+b') : false;
        if ($file === false) {
            return;
        }

        flock($file, LOCK_EX);
        $kept = '';
        $all = 0;
        while (($line = fgets($file)) !== false) {
            $all += strlen($line);
            $note = $times === [] ? null : json_decode($line, true);
            if (is_array($note) && (int) ($note['time'] ?? 0) >= min($times)) {
                $kept .= $line;
            }
        }
        if (strlen($kept) !== $all) {
            rewind($file);
            ftruncate($file, 0);
            fwrite($file, $kept);
        }
        fclose($file);
    }

    private static function path(): string
    {
        return BackupService::dir(SettingsBackupService::BUCKET) . DIRECTORY_SEPARATOR . self::FILE;
    }
}
