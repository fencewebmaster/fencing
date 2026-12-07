<?php
/**
 * FC Admin — products API (writable/products.csv and writable/wc-products-{GO,JG}.csv).
 */

declare(strict_types=1);

namespace Fc\Admin\Controllers\Api;

use Fc\Admin\Models\StoreProductModel;
use Fc\Admin\Models\SystemProductModel;
use Fc\Admin\Presenters\StoreProductPresenter;
use Fc\Admin\Presenters\SystemProductPresenter;
use Fc\Admin\Services\AdminSiteRegistry;
use Fc\Admin\Services\AuthService;
use Fc\Admin\Services\BackupService;
use Fc\Admin\Services\MissingSkuDeepScan;
use Fc\Admin\Services\MissingSkuScanService;
use Fc\Admin\Services\ProductLookupQueryService;
use Fc\Admin\Services\ProductLookupService;
use Fc\Admin\Services\ProductSyncService;
use Fc\Admin\Services\StoreProductMaintenanceService;
use Fc\Admin\Services\SystemProductMaintenanceService;
use Fc\Admin\Services\WcProductSkuIndex;
use Fc\Admin\Services\WooCommerceProductExportService;

final class ProductsController extends BaseApiController
{
    public function handle(): void
    {
        $this->sendJsonHeaders();

        $method = $this->request->method();
        $action = (string) $this->request->query('action', '');

        if ($method === 'POST') {
            if ($action === 'import-products-csv') {
                $this->importProductsCsv();
                return;
            }
            if ($action === 'import-store-products-csv') {
                $this->importStoreProductsCsv();
                return;
            }
            if ($action === 'merge-store-products-csv') {
                $this->mergeStoreProductsCsv();
                return;
            }

            $payload = $this->request->jsonBody();

            if (!is_array($payload)) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON body.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (in_array($action, [
                'download-products-start',
                'download-products-step',
                'download-products-cancel',
            ], true)) {
                if (
                    !self::csrfOk($payload)
                ) {
                    http_response_code(403);
                    echo json_encode([
                        'ok' => false,
                        'error' => 'Invalid security token. Refresh and try again.',
                    ], JSON_UNESCAPED_UNICODE);
                    return;
                }

                $source = isset($payload['source']) ? (string) $payload['source'] : '';
                if (session_status() === PHP_SESSION_ACTIVE) {
                    session_write_close();
                }
                $jobId = isset($payload['jobId']) ? (string) $payload['jobId'] : '';
                $result = match ($action) {
                    'download-products-start' => WooCommerceProductExportService::start($source),
                    'download-products-cancel' => WooCommerceProductExportService::cancel($source, $jobId),
                    default => WooCommerceProductExportService::step($source, $jobId),
                };
                if (empty($result['ok'])) {
                    http_response_code(500);
                } elseif (($result['job']['status'] ?? '') === 'running') {
                    http_response_code(202);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                return;
            }

            if ($action === 'reorder-store-products'
                || $action === 'update-store-product'
                || $action === 'scan-missing-skus'
                || $action === 'deep-scan-missing-skus'
                || $action === 'clear-missing-skus'
                || $action === 'preview-descriptions'
                || $action === 'apply-descriptions'
                || $action === 'create-store-products-backup'
                || $action === 'restore-store-products-backup'
                || $action === 'delete-store-products-backup'
                || $action === 'create-system-products-backup'
                || $action === 'restore-system-products-backup'
                || $action === 'delete-system-products-backup'
            ) {
                if (
                    !self::csrfOk($payload)
                ) {
                    http_response_code(403);
                    echo json_encode([
                        'ok' => false,
                        'error' => 'Invalid security token. Refresh and try again.',
                    ], JSON_UNESCAPED_UNICODE);
                    return;
                }
            }

            if ($action === 'scan-missing-skus') {
                $result = MissingSkuScanService::scan();
                if (!$result['ok']) {
                    http_response_code(500);
                    echo json_encode($result, JSON_UNESCAPED_UNICODE);
                    return;
                }

                // The page's proposals are stamped into the markup, so hand back the fresh set.
                $result['proposals'] = MissingSkuScanService::proposals();
                // Clear Scan is only meaningful while a saved scan exists, and this run made one.
                $result['hasScan'] = MissingSkuScanService::isAvailable();
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            // One slice per call, so the modal's progress tracks real work rather than a guess.
            if ($action === 'preview-descriptions') {
                $result = ProductSyncService::preview(
                    (int) ($payload['offset'] ?? 0),
                    (int) ($payload['limit'] ?? 50)
                );
                if (!$result['ok']) {
                    http_response_code(500);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            // Derives the file again server-side; a preview is something to read, not a payload.
            if ($action === 'apply-descriptions') {
                $result = ProductSyncService::apply();
                if (!$result['ok']) {
                    http_response_code(500);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            // Back up now: the answer carries the fresh list, so the dialog redraws from one reply.
            if ($action === 'create-store-products-backup') {
                $result = StoreProductMaintenanceService::backup(BackupService::REASON_MANUAL);
                if (!$result['ok']) {
                    http_response_code(500);
                }
                echo json_encode($result + StoreProductPresenter::backupsPayload(), JSON_UNESCAPED_UNICODE);
                return;
            }

            // Restore and Delete take the copy's name, never a path. The list comes back with it either way.
            if ($action === 'restore-store-products-backup' || $action === 'delete-store-products-backup') {
                $file = $payload['file'] ?? '';
                $file = is_string($file) ? $file : '';
                $result = $action === 'delete-store-products-backup'
                    ? StoreProductMaintenanceService::deleteBackup($file)
                    : StoreProductMaintenanceService::restoreBackup($file);
                if (!$result['ok']) {
                    http_response_code((int) ($result['status'] ?? 500));
                }
                unset($result['status']);
                echo json_encode($result + StoreProductPresenter::backupsPayload(), JSON_UNESCAPED_UNICODE);
                return;
            }

            // The same three for the Store Products page, where `source` says which catalogue: GO or JG.
            if ($action === 'create-system-products-backup'
                || $action === 'restore-system-products-backup'
                || $action === 'delete-system-products-backup'
            ) {
                $source = $payload['source'] ?? '';
                $source = SystemProductMaintenanceService::source(is_string($source) ? $source : '');
                if ($source === '') {
                    http_response_code(400);
                    echo json_encode(['ok' => false, 'error' => 'Invalid source. Use GO or JG.'], JSON_UNESCAPED_UNICODE);
                    return;
                }
                $file = $payload['file'] ?? '';
                $file = is_string($file) ? $file : '';
                $result = match ($action) {
                    'create-system-products-backup' => SystemProductMaintenanceService::backup($source, BackupService::REASON_MANUAL),
                    'delete-system-products-backup' => SystemProductMaintenanceService::deleteBackup($source, $file),
                    default => SystemProductMaintenanceService::restoreBackup($source, $file),
                };
                if (!$result['ok']) {
                    http_response_code((int) ($result['status'] ?? 500));
                }
                unset($result['status']);
                echo json_encode($result + SystemProductPresenter::backupsPayload($source), JSON_UNESCAPED_UNICODE);
                return;
            }

            if ($action === 'clear-missing-skus') {
                $result = MissingSkuScanService::clear();
                if (!$result['ok']) {
                    http_response_code(500);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            // The ranked list stays advisory — it is what the per-field popover offers. The top
            // pick for each gap is also recorded as a proposal so Fill can apply the run in bulk,
            // the way a catalogue scan's matches already do.
            if ($action === 'deep-scan-missing-skus') {
                $result = MissingSkuDeepScan::scan();
                if (!$result['ok']) {
                    http_response_code(500);
                    echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    return;
                }

                $picks = [];
                foreach ($result['suggestions'] as $key => $hits) {
                    $top = is_array($hits) ? ($hits[0] ?? null) : null;
                    if (!is_array($top) || trim((string) ($top['sku'] ?? '')) === '') {
                        continue;
                    }
                    $picks[$key] = [
                        'sku'  => (string) $top['sku'],
                        'name' => (string) ($top['name'] ?? ''),
                        'note' => 'Deep Scan — covers ' . (int) ($top['percent'] ?? 0) . '% of the title.',
                    ];
                }
                $result['recorded'] = MissingSkuScanService::addProposals($picks);
                // The page restamps its fields from this, exactly as it does after a scan.
                $result['proposals'] = MissingSkuScanService::proposals();
                // A run that recorded nothing leaves no file behind, so ask rather than assume.
                $result['hasScan'] = MissingSkuScanService::isAvailable();

                echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                return;
            }

            if ($action === 'reorder-store-products') {
                if (!isset($payload['order']) || !is_array($payload['order'])) {
                    http_response_code(400);
                    echo json_encode([
                        'ok' => false,
                        'error' => 'Invalid JSON. Expected { "order": [0, 2, 1, ...] }.',
                    ], JSON_UNESCAPED_UNICODE);
                    return;
                }

                $result = StoreProductMaintenanceService::reorder($payload['order']);
                if (!$result['ok']) {
                    http_response_code(500);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            if ($action === 'update-store-product') {
                if (!isset($payload['rowIndex']) || !isset($payload['fields']) || !is_array($payload['fields'])) {
                    http_response_code(400);
                    echo json_encode([
                        'ok' => false,
                        'error' => 'Invalid JSON. Expected { "rowIndex": 0, "fields": { ... } }.',
                    ], JSON_UNESCAPED_UNICODE);
                    return;
                }

                $result = StoreProductMaintenanceService::update((int) $payload['rowIndex'], $payload['fields']);
                if (!$result['ok']) {
                    http_response_code(500);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Unknown POST action.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method !== 'GET') {
            http_response_code(405);
            echo json_encode([
                'ok' => false,
                'error' => 'Method not allowed.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        switch ($action) {
            case 'store-products':
                echo json_encode(StoreProductModel::all(), JSON_UNESCAPED_UNICODE);
                break;
            case 'system-products':
                $source = (string) $this->request->query('source', '');
                $result = SystemProductModel::all($source);
                if (!$result['ok']) {
                    http_response_code($source === '' ? 400 : 404);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                break;
            case 'download-products-status':
                $source = (string) $this->request->query('source', '');
                $result = WooCommerceProductExportService::status($source);
                if (empty($result['ok'])) {
                    http_response_code(400);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                break;
            case 'download-products-csv':
                self::downloadProductsCsv(
                    (string) $this->request->query('source', '')
                );
                break;
            case 'download-store-products-csv':
                self::downloadStoreProductsCsv();
                break;
            case 'store-products-backups':
                echo json_encode(StoreProductPresenter::backupsPayload(), JSON_UNESCAPED_UNICODE);
                break;
            case 'download-store-products-backup':
                self::downloadStoreProductsBackup((string) $this->request->query('file', ''));
                break;
            case 'system-products-backups':
                $source = SystemProductMaintenanceService::source((string) $this->request->query('source', ''));
                if ($source === '') {
                    http_response_code(400);
                    echo json_encode(['ok' => false, 'error' => 'Invalid source. Use GO or JG.'], JSON_UNESCAPED_UNICODE);
                    break;
                }
                echo json_encode(SystemProductPresenter::backupsPayload($source), JSON_UNESCAPED_UNICODE);
                break;
            case 'download-system-products-backup':
                self::downloadSystemProductsBackup((string) $this->request->query('file', ''));
                break;
            case 'download-product-skus-csv':
                self::downloadProductSkusCsv($this->request->allQuery());
                break;
            case 'wc-sku-index':
                // productBase + a catalogue slug is the store page the SKU quick view's "View product" opens.
                echo json_encode(
                    WcProductSkuIndex::indexPayload() + ['productBase' => ProductLookupQueryService::siteUrl()],
                    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
                );
                break;
            case 'sku-quick-view':
                $result = ProductLookupService::skuQuickView((string) $this->request->query('sku', ''));
                if (empty($result['ok'])) {
                    http_response_code((int) ($result['status'] ?? 404));
                    unset($result['status']);
                }
                echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                break;
            default:
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Unknown action.',
                ], JSON_UNESCAPED_UNICODE);
        }
    }

    /**
     * Stream a CSV file as an attachment — shared by the two (inverted) download handlers.
     * $label names the file in the 404/500 JSON errors; $downloadFilename is the browser save-as
     * name (for the store download that is deliberately '{site}-system-products.csv' — the inversion).
     */
    private static function streamCsvAttachment(string $path, string $downloadFilename, string $label): void
    {
        if (!is_readable($path) || !is_file($path)) {
            http_response_code(404);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'ok' => false,
                'error' => $label . ' not found or not readable.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $size = @filesize($path);
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $downloadFilename . '"');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: no-store, no-cache, must-revalidate');
        if (is_int($size) && $size >= 0) {
            header('Content-Length: ' . $size);
        }

        $handle = fopen($path, 'rb');
        if ($handle === false) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to open ' . $label . '.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        fpassthru($handle);
        fclose($handle);
        exit;
    }

    private static function downloadStoreProductsCsv(): void
    {
        $downloadFilename = AdminSiteRegistry::currentSiteFilenameSlug() . '-system-products.csv';
        self::streamCsvAttachment(StoreProductModel::csvPath(), $downloadFilename, 'products.csv');
    }

    /** One copy from System Products -> Actions -> Backups. Takes the copy's name, never a path. */
    private static function downloadStoreProductsBackup(string $name): void
    {
        $path = BackupService::path(StoreProductMaintenanceService::BACKUP_BUCKET, $name);
        self::streamCsvAttachment($path, StoreProductPresenter::backupDownloadName($name), 'Backup');
    }

    /** One copy from Store Products -> Download -> Backups, under its own name. Takes the copy's name, never a path. */
    private static function downloadSystemProductsBackup(string $name): void
    {
        $path = BackupService::path(SystemProductMaintenanceService::BACKUP_BUCKET, $name);
        self::streamCsvAttachment($path, $name, 'Backup');
    }

    /**
     * Product SKUs → Actions → Download CSV: the page's SKUs under its filters, each once, built in
     * memory rather than streamed from a file like the two downloads above.
     *
     * @param array<string, mixed> $query
     */
    private static function downloadProductSkusCsv(array $query): void
    {
        $result = StoreProductPresenter::productSkusCsv($query);
        if (empty($result['ok'])) {
            http_response_code((int) ($result['status'] ?? 500));
            echo json_encode([
                'ok' => false,
                'error' => (string) ($result['error'] ?? 'Could not build the CSV.'),
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . StoreProductPresenter::productSkusCsvFilename() . '"');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: no-store, no-cache, must-revalidate');

        $out = fopen('php://output', 'wb');
        // A BOM, as WooCommerce's own export writes, so Excel reads the descriptions as UTF-8.
        fwrite($out, "\xEF\xBB\xBF");
        // No escape character: PHP's default backslash one corrupts \" inside the HTML descriptions.
        fputcsv($out, $result['header'], ',', '"', '');
        foreach ($result['rows'] as $row) {
            fputcsv($out, $row, ',', '"', '');
        }
        fclose($out);
        exit;
    }

    private function importStoreProductsCsv(): void
    {
        header('Content-Type: application/json; charset=utf-8');

        $csrf = (string) $this->request->post('csrf', '');
        if (!AuthService::verifyCsrf($csrf)) {
            http_response_code(403);
            echo json_encode([
                'ok' => false,
                'error' => 'Invalid security token. Refresh and try again.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (empty($_FILES['file']) || !is_array($_FILES['file'])) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Choose a CSV file to import.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $file = $_FILES['file'];
        $error = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($error !== UPLOAD_ERR_OK) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Upload failed. Please try again.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $tmp = (string) ($file['tmp_name'] ?? '');
        $originalName = (string) ($file['name'] ?? 'upload.csv');
        $size = (int) ($file['size'] ?? 0);
        if ($tmp === '' || !is_uploaded_file($tmp) || !is_readable($tmp)) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Uploaded file is not readable.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }
        if ($size <= 0 || $size > 50 * 1024 * 1024) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'CSV must be between 1 byte and 50MB.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $extension = strtolower((string) pathinfo($originalName, PATHINFO_EXTENSION));
        if ($extension !== 'csv') {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Only .csv files can be imported.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $handle = fopen($tmp, 'rb');
        if ($handle === false) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to read the uploaded CSV.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $header = fgetcsv($handle);
        $rowCount = 0;
        $hasSlug = false;
        if (is_array($header)) {
            while (($row = fgetcsv($handle)) !== false) {
                if (!is_array($row) || $row === [null]) {
                    continue;
                }
                $slug = trim((string) ($row[0] ?? ''));
                if ($slug === '') {
                    continue;
                }
                $rowCount++;
                $hasSlug = true;
            }
        }
        fclose($handle);

        $normalizedHeader = is_array($header)
            ? array_map(static fn($col): string => trim((string) $col), $header)
            : [];
        if ($normalizedHeader !== [] && isset($normalizedHeader[0])) {
            $normalizedHeader[0] = preg_replace('/^\xEF\xBB\xBF/', '', $normalizedHeader[0]) ?? $normalizedHeader[0];
        }

        $required = ['SLUG', 'PRODUCT', 'DESCRIPTION', 'SUPPLIER', 'STYLE'];
        $missing = [];
        foreach ($required as $column) {
            if (!in_array($column, $normalizedHeader, true)) {
                $missing[] = $column;
            }
        }
        if ($missing !== []) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'CSV header must include: ' . implode(', ', $required) . '.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }
        if ($rowCount < 1 || !$hasSlug) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'CSV must contain at least one product row with a SLUG.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $filename = 'products.csv';
        $dataDir = FC_ROOT . DIRECTORY_SEPARATOR . 'writable';
        if (!is_dir($dataDir) && !@mkdir($dataDir, 0755, true) && !is_dir($dataDir)) {
            http_response_code(500);
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to access the data directory.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $final = StoreProductModel::csvPath();
        $tmpDest = $dataDir . DIRECTORY_SEPARATOR . '.products-import-' . getmypid() . '-' . bin2hex(random_bytes(4)) . '.csv';
        if (!@move_uploaded_file($tmp, $tmpDest)) {
            if (!@copy($tmp, $tmpDest)) {
                http_response_code(500);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Unable to store the uploaded CSV.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }
            @unlink($tmp);
        }

        // An import replaces every row, so the file it replaces goes to the backups folder first.
        StoreProductMaintenanceService::backup('import');

        $backup = $final . '.backup';
        @unlink($backup);
        $hadFinal = is_file($final);
        if ($hadFinal && !@rename($final, $backup)) {
            @unlink($tmpDest);
            http_response_code(500);
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to prepare the existing products.csv for replacement.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }
        if (!@rename($tmpDest, $final)) {
            if ($hadFinal && is_file($backup)) {
                @rename($backup, $final);
            }
            @unlink($tmpDest);
            http_response_code(500);
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to replace products.csv.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }
        @unlink($backup);

        StoreProductMaintenanceService::invalidateCache();

        echo json_encode([
            'ok' => true,
            'message' => 'Imported ' . number_format($rowCount) . ' products into ' . $filename . '.',
            'file' => $filename,
            'total' => $rowCount,
        ], JSON_UNESCAPED_UNICODE);
    }

    /**
     * System Products "Add / Update Rows": the same upload runs twice, once as `mode=preview` for
     * the dialog's counts and list, then as `mode=apply` from the same File object — so nothing
     * is parked on the server between the two, and the apply plans against the file as it is then.
     */
    private function mergeStoreProductsCsv(): void
    {
        header('Content-Type: application/json; charset=utf-8');

        // Past post_max_size PHP drops $_POST and $_FILES, so the request would fail the CSRF check
        // and the user would be told to refresh instead of being told the file is too big.
        $postMax = ini_parse_quantity((string) ini_get('post_max_size'));
        if ($postMax > 0 && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $postMax) {
            http_response_code(413);
            echo json_encode([
                'ok' => false,
                'error' => 'The file is larger than this server accepts (' . round($postMax / 1048576) . ' MB).',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $csrf = (string) $this->request->post('csrf', '');
        if (!AuthService::verifyCsrf($csrf)) {
            http_response_code(403);
            echo json_encode([
                'ok' => false,
                'error' => 'Invalid security token. Refresh and try again.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $file = is_array($_FILES['file'] ?? null) ? $_FILES['file'] : [];
        $tmp = (string) ($file['tmp_name'] ?? '');
        $size = (int) ($file['size'] ?? 0);
        $extension = strtolower((string) pathinfo((string) ($file['name'] ?? ''), PATHINFO_EXTENSION));
        $error = match (true) {
            $file === [] => 'Choose a CSV file to add or update rows from.',
            (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK => 'Upload failed. Please try again.',
            $tmp === '' || !is_uploaded_file($tmp) || !is_readable($tmp) => 'Uploaded file is not readable.',
            $size <= 0 || $size > 50 * 1024 * 1024 => 'CSV must be between 1 byte and 50MB.',
            $extension !== 'csv' => 'Only .csv files can be added.',
            default => '',
        };
        if ($error !== '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE);
            return;
        }

        $apply = (string) $this->request->post('mode', 'preview') === 'apply';
        $result = StoreProductMaintenanceService::mergeCsv($tmp, $apply);
        if (!$result['ok']) {
            // A bad sheet is the caller's to fix; an unreadable or unwritable products.csv is the server's.
            http_response_code(!empty($result['serverError']) ? 500 : 400);
        }
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
    }

    private static function downloadProductsCsv(string $source): void
    {
        $source = strtoupper(trim($source));
        if (!in_array($source, ['GO', 'JG'], true)) {
            http_response_code(400);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'ok' => false,
                'error' => 'Invalid source. Use GO or JG.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $filename = 'wc-products-' . $source . '.csv';
        self::streamCsvAttachment(SystemProductModel::csvPath($source), $filename, $filename);
    }

    private function importProductsCsv(): void
    {
        header('Content-Type: application/json; charset=utf-8');

        $csrf = (string) $this->request->post('csrf', '');
        if (!AuthService::verifyCsrf($csrf)) {
            http_response_code(403);
            echo json_encode([
                'ok' => false,
                'error' => 'Invalid security token. Refresh and try again.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $source = strtoupper(trim((string) $this->request->post('source', '')));
        if (!in_array($source, ['GO', 'JG'], true)) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Invalid source. Use GO or JG.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (empty($_FILES['file']) || !is_array($_FILES['file'])) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Choose a CSV file to import.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $file = $_FILES['file'];
        $error = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($error !== UPLOAD_ERR_OK) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Upload failed. Please try again.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $tmp = (string) ($file['tmp_name'] ?? '');
        $originalName = (string) ($file['name'] ?? 'upload.csv');
        $size = (int) ($file['size'] ?? 0);
        if ($tmp === '' || !is_uploaded_file($tmp) || !is_readable($tmp)) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Uploaded file is not readable.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }
        if ($size <= 0 || $size > 50 * 1024 * 1024) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'CSV must be between 1 byte and 50MB.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $extension = strtolower((string) pathinfo($originalName, PATHINFO_EXTENSION));
        if ($extension !== 'csv') {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Only .csv files can be imported.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $handle = fopen($tmp, 'rb');
        if ($handle === false) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to read the uploaded CSV.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $header = fgetcsv($handle);
        $rowCount = 0;
        $hasValidId = false;
        if (is_array($header)) {
            while (($row = fgetcsv($handle)) !== false) {
                if (!is_array($row) || $row === [null]) {
                    continue;
                }
                $first = trim((string) ($row[0] ?? ''));
                if ($first === '') {
                    continue;
                }
                $rowCount++;
                if (ctype_digit($first)) {
                    $hasValidId = true;
                }
            }
        }
        fclose($handle);

        $normalizedHeader = is_array($header)
            ? array_map(static fn($col): string => trim((string) $col), $header)
            : [];
        // Strip UTF-8 BOM from first column when present.
        if ($normalizedHeader !== [] && isset($normalizedHeader[0])) {
            $normalizedHeader[0] = preg_replace('/^\xEF\xBB\xBF/', '', $normalizedHeader[0]) ?? $normalizedHeader[0];
        }

        $required = ['ID', 'SKU', 'Name', 'Images'];
        $missing = [];
        foreach ($required as $column) {
            if (!in_array($column, $normalizedHeader, true)) {
                $missing[] = $column;
            }
        }
        if ($missing !== []) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'CSV header must include: ' . implode(', ', $required) . '.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }
        if ($rowCount < 1 || !$hasValidId) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'CSV must contain at least one product row with a numeric ID.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $filename = 'wc-products-' . $source . '.csv';
        $dataDir = FC_ROOT . DIRECTORY_SEPARATOR . 'writable';
        if (!is_dir($dataDir) && !@mkdir($dataDir, 0755, true) && !is_dir($dataDir)) {
            http_response_code(500);
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to access the data directory.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $final = SystemProductModel::csvPath($source);
        $tmpDest = $dataDir . DIRECTORY_SEPARATOR . '.wc-products-' . $source . '-import-' . getmypid() . '-' . bin2hex(random_bytes(4)) . '.csv';
        if (!@move_uploaded_file($tmp, $tmpDest)) {
            // Fallback for environments where move_uploaded_file is restricted after validation reads.
            if (!@copy($tmp, $tmpDest)) {
                http_response_code(500);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Unable to store the uploaded CSV.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }
            @unlink($tmp);
        }

        // Kept in Download -> Backups; the `.backup` beside the file below only lives for the swap.
        $copy = SystemProductMaintenanceService::backup($source, 'import');

        $backup = $final . '.backup';
        @unlink($backup);
        $hadFinal = is_file($final);
        if ($hadFinal && !@rename($final, $backup)) {
            @unlink($tmpDest);
            SystemProductMaintenanceService::discardUnchangedBackup($source, $copy);
            http_response_code(500);
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to prepare the existing products CSV for replacement.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }
        if (!@rename($tmpDest, $final)) {
            if ($hadFinal && is_file($backup)) {
                @rename($backup, $final);
            }
            @unlink($tmpDest);
            SystemProductMaintenanceService::discardUnchangedBackup($source, $copy);
            http_response_code(500);
            echo json_encode([
                'ok' => false,
                'error' => 'Unable to replace the products CSV file.',
            ], JSON_UNESCAPED_UNICODE);
            return;
        }
        @unlink($backup);
        SystemProductMaintenanceService::discardUnchangedBackup($source, $copy);

        SystemProductModel::invalidateCache($source);
        WcProductSkuIndex::invalidate($source);

        echo json_encode([
            'ok' => true,
            'message' => 'Imported ' . number_format($rowCount) . ' products into ' . $filename . '.',
            'source' => $source,
            'file' => $filename,
            'total' => $rowCount,
        ], JSON_UNESCAPED_UNICODE);
    }
}
