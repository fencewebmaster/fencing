<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

use Fc\Admin\Models\SystemProductModel;

/**
 * Backups of the store catalogues (writable/wc-products-{GO,JG}.csv) for the Store Products page
 * (route products/store-products). The class name follows SystemProductModel / SystemProductPresenter,
 * inverted relative to the route on purpose; do not rename either side to "match".
 */
final class SystemProductMaintenanceService
{
    /** Backups sit in writable/backups/store-products: the page's name, not the classes'. */
    public const BACKUP_BUCKET = 'store-products';

    /** A catalogue is over a megabyte, so far fewer automatic copies of each are kept than BackupService's own limit. */
    private const BACKUP_KEEP = 20;

    private const SOURCES = ['GO', 'JG'];

    /** GO or JG as the files spell it; '' for anything else. */
    public static function source(string $source): string
    {
        $source = strtoupper(trim($source));

        return in_array($source, self::SOURCES, true) ? $source : '';
    }

    /** A catalogue's file name (wc-products-GO.csv), which its backups carry. */
    public static function fileName(string $source): string
    {
        return basename(SystemProductModel::csvPath($source));
    }

    /**
     * Copies one catalogue into the backups folder; every writer calls it before replacing the file.
     * $reason names the change: import, download, or BackupService::REASON_MANUAL.
     *
     * @return array{ok:bool,created:bool,file:string,error?:string}
     */
    public static function backup(string $source, string $reason): array
    {
        $result = BackupService::snapshot(
            self::BACKUP_BUCKET,
            SystemProductModel::csvPath($source),
            $reason,
            [],
            self::BACKUP_KEEP
        );
        if (!$result['ok']) {
            // An import or a download never fails for want of a backup; the miss is logged and the Backups dialog shows it.
            error_log('FC ' . self::fileName($source) . ' backup failed: ' . ($result['error'] ?? 'unknown error'));
        }

        return $result;
    }

    /**
     * After the write backup() was called for: its copy goes again when the catalogue came out the same.
     *
     * @param array{ok:bool,created:bool,file:string,error?:string} $snapshot
     */
    public static function discardUnchangedBackup(string $source, array $snapshot): void
    {
        BackupService::discardIfUnchanged(self::BACKUP_BUCKET, $snapshot, SystemProductModel::csvPath($source));
    }

    /**
     * Puts one backup back as $source's catalogue; see BackupService::restoreTo(). Takes the copy's
     * name, never a path, and only a copy of that catalogue.
     *
     * @return array{ok:bool,restored:bool,file:string,error?:string,status?:int}
     */
    public static function restoreBackup(string $source, string $name): array
    {
        $fail = static fn (string $error, int $status): array => [
            'ok' => false,
            'restored' => false,
            'file' => '',
            'error' => $error,
            'status' => $status,
        ];

        $file = self::fileName($source);
        $copy = BackupService::path(self::BACKUP_BUCKET, $name);
        if ($copy === '' || BackupService::sourceName($name) !== $file) {
            return $fail('That backup is no longer in the folder.', 404);
        }

        // A file dropped into the folder under a backup's name must not become the catalogue: Import CSV's own test.
        $handle = @fopen($copy, 'rb');
        $header = $handle === false ? false : fgetcsv($handle, null, ',', '"', '');
        if ($handle !== false) {
            fclose($handle);
        }
        $columns = is_array($header) ? array_map(static fn ($column): string => trim((string) $column), $header) : [];
        if ($columns !== []) {
            $columns[0] = preg_replace('/^\xEF\xBB\xBF/', '', $columns[0]) ?? $columns[0];
        }
        if (array_diff(['ID', 'SKU', 'Name', 'Images'], $columns) !== []) {
            return $fail('That copy lacks the ID, SKU, Name and Images columns, so it is not a store catalogue. Nothing was changed.', 400);
        }

        $result = BackupService::restoreTo(self::BACKUP_BUCKET, $name, SystemProductModel::csvPath($source), $file);
        if ($result['restored']) {
            SystemProductModel::invalidateCache($source);
            WcProductSkuIndex::invalidate($source);
        }

        return $result;
    }

    /**
     * Removes one of $source's backups for good. Takes the copy's name, never a path.
     *
     * @return array{ok:bool,deleted:bool,file:string,error?:string,status?:int}
     */
    public static function deleteBackup(string $source, string $name): array
    {
        // Another catalogue's copy is not this dialog's to delete: it answers as a copy that is not there.
        $name = BackupService::sourceName($name) === self::fileName($source) ? $name : '';

        return BackupService::remove(self::BACKUP_BUCKET, $name);
    }
}
