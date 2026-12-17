<?php
/**
 * FC Admin — settings API (the settings groups, settings import/export and its backups, the address book,
 * Cloudflare verify and purge, the dev console, and the Site Health checks).
 */

declare(strict_types=1);

namespace Fc\Admin\Controllers\Api;

use Fc\Admin\Helpers\FormatHelper;
use Fc\Admin\Services\AddressBookService;
use Fc\Admin\Services\AuthService;
use Fc\Admin\Settings\BrandingSettings;
use Fc\Admin\Settings\CatalogSettings;
use Fc\Admin\Services\CloudflareService;
use Fc\Admin\Settings\ConsoleSettings;
use Fc\Admin\Services\DevConsoleService;
use Fc\Admin\Settings\FenceColorSettings;
use Fc\Admin\Services\GalleryMaintenanceService;
use Fc\Admin\Settings\IntegrationsSettings;
use Fc\Admin\Services\MinifyService;
use Fc\Admin\Settings\MinifySettings;
use Fc\Admin\Services\PermissionService;
use Fc\Admin\Settings\PlannerOptionSettings;
use Fc\Admin\Presenters\SettingsPresenter;
use Fc\Admin\Settings\SeoSettings;
use Fc\Admin\Services\SettingsBackupService;
use Fc\Admin\Services\SettingsTransferService;
use Fc\Admin\Services\SiteHealthService;
use Fc\Admin\Settings\SystemSettings;
use Fc\Admin\Settings\ThemeSettings;

final class SettingsController extends BaseApiController
{
    public function handle(): void
    {
        $this->sendJsonHeaders();

        $method = $this->request->method();
        $action = (string) $this->request->query('action', '');

        if ($action === 'theme') {
            $this->handleTheme($method);
            return;
        }

        if ($action === 'branding') {
            $this->handleBranding($method);
            return;
        }

        if ($action === 'fence-colors') {
            $this->handleFenceColors($method);
            return;
        }

        if ($action === 'catalog') {
            $this->handleCatalog($method);
            return;
        }

        if ($action === 'system') {
            $this->handleSystem($method);
            return;
        }

        if ($action === 'address-book') {
            $this->handleAddressBook($method);
            return;
        }

        if ($action === 'address-book-export') {
            $this->handleAddressBookExport($method);
            return;
        }

        if ($action === 'address-book-import') {
            $this->handleAddressBookImport($method);
            return;
        }

        if ($action === 'integrations') {
            $this->handleIntegrations($method);
            return;
        }

        if ($action === 'seo') {
            $this->handleSeo($method);
            return;
        }

        if ($action === 'site-health') {
            $this->handleSiteHealth($method);
            return;
        }

        if ($action === 'site-health-fix') {
            $this->handleSiteHealthFix($method);
            return;
        }

        if ($action === 'site-health-log') {
            $this->handleSiteHealthLog($method);
            return;
        }

        if ($action === 'site-health-log-clear') {
            $this->handleSiteHealthLogClear($method);
            return;
        }

        if ($action === 'phpinfo') {
            $this->handlePhpInfo($method);
            return;
        }

        if ($action === 'cloudflare-verify') {
            $this->handleCloudflareVerify($method);
            return;
        }

        if ($action === 'cloudflare-purge') {
            $this->handleCloudflarePurge($method);
            return;
        }

        if ($action === 'project-plan') {
            $this->handleProjectPlan($method);
            return;
        }

        if ($action === 'git-pull') {
            $this->handleGitPull($method);
            return;
        }

        if ($action === 'console') {
            $this->handleConsole($method);
            return;
        }

        if ($action === 'export') {
            $this->handleExport($method);
            return;
        }

        if ($action === 'import') {
            $this->handleImport($method);
            return;
        }

        if (in_array($action, ['backup-create', 'backup-restore', 'backup-delete'], true)) {
            $this->handleBackup($method, $action);
            return;
        }

        if ($action === 'backup-download') {
            $this->handleBackupDownload($method);
            return;
        }

        if ($action === 'dev-console') {
            $this->handleDevConsole($method);
            return;
        }

        if ($action === 'minify') {
            $this->handleMinify($method);
            return;
        }

        if ($action === 'minify-build') {
            $this->handleMinifyBuild($method);
            return;
        }

        http_response_code($action === '' ? 400 : 405);
        echo json_encode([
            'ok' => false,
            'error' => $action === '' ? 'Unknown action.' : 'Method not allowed.',
        ], JSON_UNESCAPED_UNICODE);
    }

    private function handleTheme(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(ThemeSettings::apiPayload(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['colors']) || !is_array($payload['colors'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "colors": { "--fc-princeton-orange": "#f67925" } }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $result = ThemeSettings::save($payload['colors']);
            if (!$result['ok']) {
                http_response_code(500);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            $response = ThemeSettings::apiPayload();
            $response['message'] = 'Theme saved.';
            echo json_encode($response, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    private function handleBranding(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(BrandingSettings::apiPayload(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['branding']) || !is_array($payload['branding'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "branding": { "appName": "Fencing Calculator" } }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $result = BrandingSettings::save($payload['branding']);
            if (!$result['ok']) {
                http_response_code(500);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            $response = BrandingSettings::apiPayload();
            $response['message'] = 'Branding saved.';
            echo json_encode($response, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    private function handleFenceColors(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(FenceColorSettings::apiPayload(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['fenceColors']) || !is_array($payload['fenceColors'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "fenceColors": [ { "slug": "black", "label": "Black · Satin", "color": "#404040", "image": "" } ] }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $result = FenceColorSettings::save($payload['fenceColors']);
            if (!$result['ok']) {
                http_response_code(500);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            $response = FenceColorSettings::apiPayload();
            $response['message'] = 'Fence colors saved.';
            echo json_encode($response, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    private function handleProjectPlan(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(PlannerOptionSettings::apiPayload(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['items']) || !is_array($payload['items'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "items": [ { "slug": "pump-enclosure", "label": "Pump Enclosure", "image": "" } ] }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $result = PlannerOptionSettings::saveExtraItems($payload['items']);
            if (empty($result['ok'])) {
                http_response_code(400);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            // Stock & Delivery rides along with the item list: one tab, one Save button. Optional
            // so an older client (or the import path) posting only `items` keeps working.
            if (isset($payload['stock']) && is_array($payload['stock'])) {
                $stockResult = PlannerOptionSettings::saveStock($payload['stock']);
                if (empty($stockResult['ok'])) {
                    http_response_code(400);
                    echo json_encode($stockResult, JSON_UNESCAPED_UNICODE);
                    return;
                }
                $result['stock'] = $stockResult['stock'];
            }

            $result['message'] = 'Project Plan settings saved.';
            echo json_encode($result, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    private function handleCatalog(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(CatalogSettings::apiPayload(true), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['catalog']) || !is_array($payload['catalog'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "catalog": { ... } }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $result = CatalogSettings::save($payload['catalog']);
            if (!$result['ok']) {
                http_response_code(400);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            $response = CatalogSettings::apiPayload(true);
            $response['message'] = 'Catalog settings saved.';
            echo json_encode($response, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    private function handleSystem(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(SystemSettings::apiPayload(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['system']) || !is_array($payload['system'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "system": { ... } }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $result = SystemSettings::save($payload['system']);
            if (!$result['ok']) {
                http_response_code(400);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            $response = SystemSettings::apiPayload();
            $response['message'] = 'System settings saved.';
            echo json_encode($response, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    /** System → Address Book card: the address file's name, size, dates, release and counts. */
    private function handleAddressBook(string $method): void
    {
        if ($method !== 'GET') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        echo json_encode(['ok' => true, 'addressBook' => AddressBookService::details()], JSON_UNESCAPED_UNICODE);
    }

    /** Downloads the address file as .jsonl.gz, for importing into another site. */
    private function handleAddressBookExport(string $method): void
    {
        if ($method !== 'GET') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!AddressBookService::sendExport()) {
            http_response_code(404);
            echo json_encode(['ok' => false, 'error' => 'This site has no address book to export.'], JSON_UNESCAPED_UNICODE);
        }
    }

    /**
     * One chunk of an address book import (multipart: csrf, upload, index, total, offset, size, chunk). Super
     * Admin only: the file feeds every customer's Address suggestions, so it is replaced as rarely as the code.
     */
    private function handleAddressBookImport(string $method): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!AuthService::verifyCsrf((string) $this->request->post('csrf', ''))) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!PermissionService::isSuperAdmin()) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Only the Super Admin can import the address book.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $chunk = $_FILES['chunk'] ?? null;
        $tmp = is_array($chunk) ? (string) ($chunk['tmp_name'] ?? '') : '';
        if (!is_array($chunk) || (int) ($chunk['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || $tmp === '' || !is_uploaded_file($tmp)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'A chunk of the upload didn\'t arrive. Try the import again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $result = AddressBookService::importChunk(
            (string) $this->request->post('upload', ''),
            (int) $this->request->post('index', -1),
            (int) $this->request->post('total', 0),
            (int) $this->request->post('offset', -1),
            (int) $this->request->post('size', 0),
            $tmp
        );
        if (empty($result['ok'])) {
            http_response_code((int) ($result['status'] ?? 400));
        }
        unset($result['status']);
        if (!empty($result['done'])) {
            $result['message'] = 'Address book imported.';
        }
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
    }

    private function handleIntegrations(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(IntegrationsSettings::apiPayload(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['integrations']) || !is_array($payload['integrations'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "integrations": { ... } }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $result = IntegrationsSettings::save(
                $payload['integrations'],
                isset($payload['revision']) ? (string) $payload['revision'] : ''
            );
            if (empty($result['ok'])) {
                http_response_code(!empty($result['conflict']) ? 409 : 400);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            $result['message'] = 'Integration settings saved.';
            echo json_encode($result, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    private function handleSeo(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(SeoSettings::apiPayload(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['seo']) || !is_array($payload['seo'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "seo": { "searchEngineVisible": true } }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $result = SeoSettings::save($payload['seo']);
            if (!$result['ok']) {
                http_response_code(400);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            $response = SeoSettings::apiPayload();
            $response['message'] = 'SEO settings saved.';
            echo json_encode($response, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    /**
     * One Site Health card's checks (?group=server|database|security). Read-only, so a GET with
     * no CSRF token; the Super Admin check is here because the report maps the server's weak spots
     * and settings.settings alone would open it to every role that can edit settings.
     */
    private function handleSiteHealth(string $method): void
    {
        if ($method !== 'GET') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!PermissionService::isSuperAdmin()) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Only the Super Admin can run Site Health.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $group = (string) $this->request->query('group', '');
        if (!array_key_exists($group, SiteHealthService::GROUPS)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'Unknown check group.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        try {
            $checks = SiteHealthService::run($group);
        } catch (\Throwable $e) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'The checks stopped: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
            return;
        }

        // Error-log lines can carry invalid UTF-8, which would otherwise blank the whole response.
        echo json_encode([
            'ok' => true,
            'group' => $group,
            'checks' => $checks,
        ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    }

    /**
     * A Site Health row's one-click fix ({fix: id}). The checks stay read-only; each fix is named
     * here, and it is Super Admin only for the same reason as the report.
     */
    private function handleSiteHealthFix(string $method): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $payload = $this->request->jsonBody();
        if (!is_array($payload)) {
            $payload = [];
        }

        if (!self::csrfOk($payload)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!PermissionService::isSuperAdmin()) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Only the Super Admin can run Site Health fixes.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $fix = (string) ($payload['fix'] ?? '');
        if ($fix !== 'config-permissions') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'Unknown fix.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $result = ConsoleSettings::restrictPermissions();
        if (empty($result['ok'])) {
            http_response_code(500);
        } else {
            $result['message'] = 'config.php is now ' . ($result['mode'] ?? '600') . '.';
        }
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
    }

    /**
     * Streams one PHP error log for the "PHP error log" row's download links (GET ?file=admin|planner|shared).
     * Only a file SiteHealthService::errorLogFiles() names can be served, never a path from the request,
     * and it is Super Admin only, like the report.
     */
    private function handleSiteHealthLog(string $method): void
    {
        if ($method !== 'GET') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!PermissionService::isSuperAdmin()) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Only the Super Admin can download the error log.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $key = (string) $this->request->query('file', '');
        $path = SiteHealthService::errorLogFiles()[$key] ?? '';
        $handle = $path !== '' && is_file($path) && is_readable($path) ? @fopen($path, 'rb') : false;
        if ($handle === false) {
            http_response_code(404);
            echo json_encode(['ok' => false, 'error' => 'That error log doesn\'t exist.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $host = trim((string) preg_replace('/[^a-z0-9.]+/i', '-', (string) ($_SERVER['HTTP_HOST'] ?? '')), '-');
        $size = @filesize($path);
        header('Content-Type: text/plain; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . ($host !== '' ? $host . '-' : '') . $key . '-error_log-' . date('Ymd-His') . '.txt"');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: no-store');
        if (is_int($size)) {
            header('Content-Length: ' . $size);
        }

        fpassthru($handle);
        fclose($handle);
        exit;
    }

    /**
     * Empties one of FC's own PHP error logs ({file: admin|planner}) from the "PHP error log" row. The file
     * is truncated rather than deleted, so its owner and permissions stay; a shared log holds WordPress's
     * errors too, so it is never cleared from here. CSRF + Super Admin only, like the fixes.
     */
    private function handleSiteHealthLogClear(string $method): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $payload = $this->request->jsonBody();
        if (!is_array($payload)) {
            $payload = [];
        }

        if (!self::csrfOk($payload)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!PermissionService::isSuperAdmin()) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Only the Super Admin can clear the error log.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $key = (string) ($payload['file'] ?? '');
        $path = $key !== 'shared' ? (SiteHealthService::errorLogFiles()[$key] ?? '') : '';
        if ($path === '' || !is_file($path)) {
            http_response_code(404);
            echo json_encode(['ok' => false, 'error' => 'That error log doesn\'t exist.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (@file_put_contents($path, '', LOCK_EX) === false) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'PHP can\'t write to the ' . $key . ' log, so it wasn\'t cleared.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        echo json_encode(['ok' => true, 'message' => 'The ' . $key . ' error log is cleared.'], JSON_UNESCAPED_UNICODE);
    }

    /**
     * Site Health's "PHP info" card: PHP's own report, filtered by SiteHealthService::phpInfoHtml(). It maps
     * the server in detail, so it is Super Admin only, like the report.
     */
    private function handlePhpInfo(string $method): void
    {
        if ($method !== 'GET') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!PermissionService::isSuperAdmin()) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Only the Super Admin can view PHP info.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $html = SiteHealthService::phpInfoHtml();
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: no-store');
        // phpinfo()'s page is inline styles and a data: logo, no scripts: nothing else may load or run.
        header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:");
        echo $html;
        exit;
    }

    private function handleCloudflareVerify(string $method): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $payload = $this->request->jsonBody();
        if (!is_array($payload)) {
            $payload = [];
        }

        if (!self::csrfOk($payload)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $token = trim((string) ($payload['cloudflareApiToken'] ?? ''));
        if ($token === '') {
            $saved = IntegrationsSettings::get();
            $token = trim((string) ($saved['cloudflareApiToken'] ?? ''));
        }

        $zoneId = trim((string) ($payload['cloudflareZoneId'] ?? ''));
        $siteKey = trim((string) ($payload['siteKey'] ?? ''));

        $result = CloudflareService::verifyZone($token, $zoneId);
        if (empty($result['ok'])) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => (string) ($result['error'] ?? 'Cloudflare zone check failed.'),
                'siteKey' => $siteKey,
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        $mismatch = CloudflareService::zoneMismatch($siteKey, (string) ($result['zoneName'] ?? ''));
        if ($mismatch !== '') {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => $mismatch,
                'zoneName' => (string) ($result['zoneName'] ?? ''),
                'siteKey' => $siteKey,
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        echo json_encode([
            'ok' => true,
            'zoneName' => (string) ($result['zoneName'] ?? ''),
            'status' => (string) ($result['status'] ?? ''),
            'siteKey' => $siteKey,
        ], JSON_UNESCAPED_UNICODE);
    }

    /**
     * The Integration tab's per-site purge. Reads the Zone ID and token as typed, like
     * cloudflare-verify; settings.cache is checked here because the module only asks for
     * settings.settings, and the topbar's purge already needs settings.cache.
     */
    private function handleCloudflarePurge(string $method): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!PermissionService::can('settings.cache')) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'You do not have permission to purge caches.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $payload = $this->request->jsonBody();
        if (!is_array($payload)) {
            $payload = [];
        }

        if (!self::csrfOk($payload)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $token = trim((string) ($payload['cloudflareApiToken'] ?? ''));
        if ($token === '') {
            $saved = IntegrationsSettings::get();
            $token = trim((string) ($saved['cloudflareApiToken'] ?? ''));
        }

        $zoneId = trim((string) ($payload['cloudflareZoneId'] ?? ''));
        $siteKey = trim((string) ($payload['siteKey'] ?? ''));

        $result = CloudflareService::purgeZone($token, $zoneId, $siteKey);
        if (empty($result['ok'])) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => (string) ($result['error'] ?? 'Cloudflare purge failed.'),
                'siteKey' => $siteKey,
            ], JSON_UNESCAPED_UNICODE);
            return;
        }

        echo json_encode([
            'ok' => true,
            'message' => 'Purged the Cloudflare cache for ' . (string) ($result['zoneName'] ?? '') . '.',
            'zoneName' => (string) ($result['zoneName'] ?? ''),
            'siteKey' => $siteKey,
        ], JSON_UNESCAPED_UNICODE);
    }

    private function handleConsole(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(ConsoleSettings::apiPayload(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['console']) || !is_array($payload['console'])) {
                http_response_code(400);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid JSON. Expected { "console": { "debugMode": false } }.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode([
                    'ok' => false,
                    'error' => 'Invalid security token. Refresh and try again.',
                ], JSON_UNESCAPED_UNICODE);
                return;
            }

            // The action saves the whole console section (Debug Mode + Debugbar fields);
            // only a debugMode flip keeps the toggle's dedicated wording.
            $current = ConsoleSettings::get();
            $debugModeBefore = !empty($current['debugMode']);

            // Merge onto what is on disk so a client may post ONLY the keys it changed.
            // The page's console snapshot is taken once at load and never refreshed, so a
            // whole-object save let a stale tab re-arm (or clear) Debug Mode site-wide for
            // everyone else just by ticking an unrelated Debugbar checkbox.
            $result = ConsoleSettings::save(array_merge($current, $payload['console']));
            if (!$result['ok']) {
                http_response_code(400);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }

            $response = ConsoleSettings::apiPayload();
            $response['message'] = $debugModeBefore !== !empty($response['console']['debugMode'])
                ? (!empty($response['console']['debugMode']) ? 'Debug Mode turned on.' : 'Debug Mode turned off.')
                : 'Console settings saved.';
            echo json_encode($response, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    /** Import / Export → Export: the file for `parts`, the ids ticked; with no `parts`, every settings group. */
    private function handleExport(string $method): void
    {
        if ($method !== 'GET') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $result = SettingsTransferService::export(self::transferParts($this->request->query('parts', null)));
        if (!$result['ok']) {
            http_response_code($result['status'] ?? 400);
            echo json_encode(['ok' => false, 'error' => $result['error'] ?? 'Could not export.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        self::sendFile($result['file'], $result['filename'], $result['size']);
    }

    /** @param resource $file */
    private static function sendFile($file, string $name, int $size): void
    {
        while (ob_get_level() > 0) {
            ob_end_clean();
        }
        header('Content-Type: application/json; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $name . '"');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: no-store, no-cache, must-revalidate');
        // Not Content-Length, which is wrong on a server that compresses what PHP sends. The tab checks the file by it.
        header('X-FC-Export-Size: ' . $size);
        rewind($file);
        fpassthru($file);
    }

    /**
     * Import / Export → Import: saves `parts` out of the uploaded file; with no `parts`, every settings group it
     * holds. The tab sends a site's file as many of these, with the addresses going to handleAddressBookImport().
     */
    private function handleImport(string $method): void
    {
        header('Content-Type: application/json; charset=utf-8');

        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $limit = SettingsTransferService::uploadLimit();
        $tooLarge = 'The file is larger than this server accepts (' . FormatHelper::bytes($limit) . ').';
        // Over post_max_size the request arrives without its token, which would read as "Invalid security token".
        if (GalleryMaintenanceService::requestTooLarge()) {
            http_response_code(413);
            echo json_encode(['ok' => false, 'error' => $tooLarge], JSON_UNESCAPED_UNICODE);
            return;
        }

        $csrf = (string) $this->request->post('csrf', '');
        if (!AuthService::verifyCsrf($csrf)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $file = is_array($_FILES['file'] ?? null) ? $_FILES['file'] : [];
        $tmp = (string) ($file['tmp_name'] ?? '');
        $size = (int) ($file['size'] ?? 0);
        $code = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
        $error = match (true) {
            $code === UPLOAD_ERR_NO_FILE => 'Choose a settings .json file to import.',
            $code === UPLOAD_ERR_INI_SIZE, $size > $limit => $tooLarge,
            $code !== UPLOAD_ERR_OK => 'Upload failed. Please try again.',
            $tmp === '' || !is_uploaded_file($tmp) || !is_readable($tmp) => 'Uploaded file is not readable.',
            $size <= 0 => 'That file is empty.',
            strtolower((string) pathinfo((string) ($file['name'] ?? ''), PATHINFO_EXTENSION)) !== 'json' => 'Only .json files can be imported.',
            default => '',
        };
        if ($error !== '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE);
            return;
        }

        $result = SettingsTransferService::import(
            (string) file_get_contents($tmp),
            self::transferParts($this->request->post('parts'))
        );
        http_response_code($result['status'] ?? 200);
        unset($result['status']);
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
    }

    /**
     * Import / Export → Backups: saves a copy of everything the role may export, or of the `parts` an import is
     * about to write; puts one `part` of the copy `file` back, from byte `from` of a long list; or deletes it.
     */
    private function handleBackup(string $method, string $action): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $payload = $this->request->jsonBody();
        $payload = is_array($payload) ? $payload : [];
        if (!self::csrfOk($payload)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        // A copy's name, never a path.
        $file = is_string($payload['file'] ?? null) ? $payload['file'] : '';
        $result = match ($action) {
            'backup-create' => SettingsBackupService::create(self::transferParts($payload['parts'] ?? null)),
            'backup-delete' => SettingsBackupService::delete($file),
            default => SettingsBackupService::restore(
                $file,
                is_string($payload['part'] ?? null) ? $payload['part'] : '',
                max(0, (int) ($payload['from'] ?? 0))
            ),
        };
        if (!$result['ok']) {
            http_response_code($result['status'] ?? 500);
        }
        unset($result['status']);
        // A restore asks part after part and changes no copy; one refused may be of a copy that is gone.
        if ($action !== 'backup-restore' || !$result['ok']) {
            $result['backups'] = SettingsBackupService::all();
        }
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
    }

    private function handleBackupDownload(string $method): void
    {
        if ($method !== 'GET') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $name = $this->request->query('file', '');
        $result = SettingsBackupService::download(is_string($name) ? $name : '');
        $file = $result['ok'] ? @fopen($result['path'], 'rb') : false;
        if ($file === false) {
            http_response_code($result['status'] ?? 500);
            echo json_encode(['ok' => false, 'error' => $result['error'] ?? 'That backup cannot be read.'], JSON_UNESCAPED_UNICODE);
            return;
        }
        // The rest of the admin must not wait for a large file.
        session_write_close();
        self::sendFile($file, $result['filename'], (int) filesize($result['path']));
    }

    /** @return list<string>|null the part ids in a request's comma-separated `parts`; null when it has none */
    private static function transferParts(mixed $value): ?array
    {
        return is_string($value) ? array_values(array_filter(array_map('trim', explode(',', $value)))) : null;
    }

    private function handleGitPull(string $method): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $payload = $this->request->jsonBody();
        if (!is_array($payload)) {
            $payload = [];
        }

        if (!self::csrfOk($payload)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (trim((string) ($payload['confirm'] ?? '')) !== 'CONFIRM') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'Type CONFIRM to pull updates.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $root = defined('FC_ROOT') ? (string) FC_ROOT : '';
        if ($root === '' || !is_dir($root)) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'Project root is not available.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        if (!is_dir($root . DIRECTORY_SEPARATOR . '.git')) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'This install is not a git repository.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $result = DevConsoleService::pull($root);
        if (empty($result['ok'])) {
            http_response_code(500);
        }
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
    }

    private function handleDevConsole(string $method): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $payload = $this->request->jsonBody();
        if (!is_array($payload)) {
            $payload = [];
        }

        if (!self::csrfOk($payload)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $command = trim((string) ($payload['command'] ?? ''));
        if ($command === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'Enter a command.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $root = defined('FC_ROOT') ? (string) FC_ROOT : '';
        if ($root === '' || !is_dir($root)) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'Project root is not available.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $result = DevConsoleService::runCommand($command, $root, $payload);
        if (empty($result['ok'])) {
            http_response_code(!empty($result['forbidden']) ? 403 : 400);
        }
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
    }

    /**
     * GET: the four switches, the build tool and every frontend and admin CSS/JS file's state. POST
     * saves the switches. A switch only chooses what is served; rebuilding is minify-build's job, so
     * the two never surprise each other.
     */
    private function handleMinify(string $method): void
    {
        if ($method === 'GET') {
            echo json_encode(['ok' => true] + SettingsPresenter::minifyStatus(), JSON_UNESCAPED_UNICODE);
            return;
        }

        if ($method === 'POST') {
            $payload = $this->request->jsonBody();
            if (!is_array($payload) || !isset($payload['minify']) || !is_array($payload['minify'])) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'Invalid JSON. Expected { "minify": { "css": true } }.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            if (!self::csrfOk($payload)) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            // Merge onto what is on disk so a client may post only the switch it flipped.
            $before = MinifySettings::get();
            $result = MinifySettings::save(array_merge($before, $payload['minify']));
            if (!$result['ok']) {
                http_response_code(400);
                echo json_encode($result, JSON_UNESCAPED_UNICODE);
                return;
            }
            $after = $result['minify'];

            $status = SettingsPresenter::minifyStatus();
            $messages = [];
            foreach ($status['areas'] as $area) {
                foreach ($area['groups'] as $group) {
                    if ($before[$group['key']] !== $after[$group['key']]) {
                        $messages[] = self::minifyToggleMessage($group);
                    }
                }
            }

            echo json_encode([
                'ok' => true,
                'message' => $messages === [] ? 'Minify settings saved.' : implode(' ', $messages),
            ] + $status, JSON_UNESCAPED_UNICODE);
            return;
        }

        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
    }

    /** POST: rebuild the minified copies of the given groups (default all four); the response carries the new state. */
    private function handleMinifyBuild(string $method): void
    {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['ok' => false, 'error' => 'Method not allowed.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        $payload = $this->request->jsonBody();
        if (!is_array($payload)) {
            $payload = [];
        }

        if (!self::csrfOk($payload)) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Invalid security token. Refresh and try again.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        // The view hides the build controls without this key; the API filter checks it too (keysForApi).
        if (!PermissionService::can('settings.dev_console')) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Rebuilding needs the Console permission.'], JSON_UNESCAPED_UNICODE);
            return;
        }

        // "types" names MinifyService::GROUPS keys ('css', 'js', 'adminCss', 'adminJs').
        $groups = is_array($payload['types'] ?? null) ? array_map('strval', $payload['types']) : array_keys(MinifyService::GROUPS);
        $groups = array_values(array_intersect(array_keys(MinifyService::GROUPS), $groups));

        try {
            $build = MinifyService::build($groups);
        } catch (\Throwable $e) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'The build could not run: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
            return;
        }

        if (!$build['ok']) {
            http_response_code(!empty($build['locked']) ? 409 : 400);
        }
        $status = SettingsPresenter::minifyStatus();
        $message = '';
        if ($build['ok']) {
            $built = [];
            foreach ($status['areas'] as $area) {
                foreach ($area['groups'] as $group) {
                    if (in_array($group['key'], $groups, true)) {
                        $built[] = $group;
                    }
                }
            }
            $what = count($built) === 1 ? (string) $built[0]['noun'] : 'files';
            $bytes = $build['bytes'];
            $message = 'Minified ' . $build['built'] . ' ' . ($build['built'] === 1 ? rtrim($what, 's') : $what) . ' in ' . $build['seconds'] . 's ('
                . FormatHelper::bytes($bytes['source']) . ' → ' . FormatHelper::bytes($bytes['copy']) . ').';
            $off = array_column(array_filter($built, static fn (array $group): bool => !$group['enabled']), 'full_label');
            if ($off !== []) {
                $message .= ' Turn on ' . implode(' and ', $off) . ' to serve them.';
            }
        }
        echo json_encode([
            'ok' => $build['ok'],
            'error' => $build['ok'] ? null : (string) ($build['error'] ?? 'The build could not run.'),
            'message' => $message,
            'build' => $build,
        ] + $status, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    }

    /**
     * What a flipped switch means for what is served, with the counts the page can't know yet.
     *
     * @param array<string, mixed> $group one of SettingsPresenter::minifyStatus()['areas'][n]['groups']
     */
    private static function minifyToggleMessage(array $group): string
    {
        $label = (string) $group['full_label'];
        $count = (int) $group['count'];
        $served = (int) $group['served'];
        if (!$group['enabled']) {
            return $label . ' is off — the original ' . $group['noun'] . ' are served.';
        }
        if ($count === 0) {
            return $label . ' is on, but there are no ' . $group['noun'] . ' to minify.';
        }
        if ($served === 0) {
            return $label . ' is on, but no copy is up to date yet — the originals are served until they are rebuilt.';
        }
        if ($served === $count) {
            return $label . ' is on — ' . ($count === 1 ? 'the 1 file is' : 'all ' . $count . ' files are') . ' served minified.';
        }
        $rest = $count - $served;

        return $label . ' is on — ' . $served . ' of ' . $count . ' files are served minified; '
            . ($rest === 1 ? '1 is served as the original until it is rebuilt.' : $rest . ' are served as originals until they are rebuilt.');
    }
}
