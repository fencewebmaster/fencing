<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

use Fc\Admin\Helpers\FileHelper;
use Fc\Admin\Models\GalleryModel;
use Fc\Admin\Models\StoreProductModel;
use Fc\Admin\Models\SystemProductModel;
use Fc\Admin\Presenters\GroupPermissionsPresenter;
use Fc\Admin\Settings\BrandingSettings;
use Fc\Admin\Settings\CatalogSettings;
use Fc\Admin\Settings\ConsoleSettings;
use Fc\Admin\Settings\FenceColorSettings;
use Fc\Admin\Settings\IntegrationsSettings;
use Fc\Admin\Settings\MinifySettings;
use Fc\Admin\Settings\PlannerOptionSettings;
use Fc\Admin\Settings\SeoSettings;
use Fc\Admin\Settings\SystemSettings;
use Fc\Admin\Settings\ThemeSettings;

/**
 * Settings → Import / Export: the parts of this site an admin ticks, as one .json file. Every part
 * is read and saved by the code that owns it, so a value its own page refuses is refused here too.
 * CSRF checks stay in the Controller.
 *
 * A whole site's file is far over a host's upload limit (the addresses alone are ~23 MB), so the tab
 * reads it and sends it on in small files of the same shape, and the addresses in chunks to
 * AddressBookService, as their own tab does.
 */
final class SettingsTransferService
{
    private const FILE_TYPE = 'fc-admin-settings-export';

    /** The most one import request takes, as for the product CSVs; see uploadLimit(). */
    private const MAX_BYTES = 50 * 1024 * 1024;

    private const JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR;

    /**
     * Part id => its name, the `section` of the file it sits in and its keys there, in the order an
     * import saves them. A `settings` part has its tab's id and name. `data` holds lists kept on a
     * page of their own, with that page's permissions: any of `export` lets a role take one, it needs
     * all of `import` to bring one in. `noun` is what a list is counted in. An FC older than `data`
     * reads the settings and leaves the rest.
     */
    private const PARTS = [
        'theme'        => ['label' => 'Theme', 'section' => 'settings', 'keys' => ['theme']],
        'branding'     => ['label' => 'Branding', 'section' => 'settings', 'keys' => ['branding']],
        'fence-colors' => ['label' => 'Fence colors', 'section' => 'settings', 'keys' => ['fenceColors']],
        'catalog'      => ['label' => 'Catalog', 'section' => 'settings', 'keys' => ['catalog']],
        'project-plan' => ['label' => 'Project Plan', 'section' => 'settings', 'keys' => ['projectPlan', 'projectPlanStock']],
        'system'       => ['label' => 'System', 'section' => 'settings', 'keys' => ['system']],
        'integration'  => ['label' => 'Integration', 'section' => 'settings', 'keys' => ['integrations']],
        'seo'          => ['label' => 'SEO', 'section' => 'settings', 'keys' => ['seo']],
        'console'      => ['label' => 'Console', 'section' => 'settings', 'keys' => ['console']],
        'minify'       => ['label' => 'Minify CSS & JS', 'section' => 'settings', 'keys' => ['minify']],
        // Imported by the Super Admin alone, as on the Addresses tab.
        'addresses' => [
            'label'   => 'Addresses',
            'section' => 'data',
            'keys'    => ['addresses'],
            'noun'    => 'street',
        ],
        'fence-styles' => [
            'label'   => 'Fence Styles',
            'section' => 'data',
            'keys'    => ['fenceStyles'],
            'noun'    => 'style',
            'export'  => ['products.fence_styles.view_list', 'products.fence_styles.view', 'products.fence_styles.edit'],
            'import'  => ['products.fence_styles.edit'],
        ],
        'system-products' => [
            'label'   => 'System Products',
            'section' => 'data',
            'keys'    => ['systemProducts'],
            'noun'    => 'product',
            'export'  => ['products.system_products.edit'],
            'import'  => ['products.system_products.edit'],
        ],
        'store-products' => [
            'label'   => 'Store Products',
            'section' => 'data',
            'keys'    => ['storeProducts'],
            'noun'    => 'product',
            'export'  => ['products.store_products.download'],
            'import'  => ['products.store_products.download'],
        ],
        // What the page's Scan found; the SKUs themselves are in System Products.
        'product-skus' => [
            'label'   => 'Product SKUs',
            'section' => 'data',
            'keys'    => ['productSkus'],
            'noun'    => 'scan result',
            'export'  => ['products.system_products.view'],
            'import'  => ['products.system_products.edit'],
        ],
        // A picture of the same name is replaced, which takes both on its own page: a delete, then an upload.
        'media-library' => [
            'label'   => 'Media Library',
            'section' => 'data',
            'keys'    => ['mediaLibrary'],
            'noun'    => 'picture',
            'export'  => ['media_library.view_list'],
            'import'  => ['media_library.upload', 'media_library.delete'],
        ],
        'planner-entries' => [
            'label'   => 'Planner Entries',
            'section' => 'data',
            'keys'    => ['plannerEntries'],
            'noun'    => 'entry',
            'export'  => ['planner_entries.import_export'],
            'import'  => ['planner_entries.import_export'],
        ],
        'group-permissions' => [
            'label'   => 'Group Permissions',
            'section' => 'data',
            'keys'    => ['groupPermissions'],
            'noun'    => 'role',
            'export'  => ['users.group_permissions'],
            'import'  => ['users.group_permissions'],
        ],
    ];

    /**
     * Every part, and whether the signed-in admin may export or import it. The settings parts need
     * no more than settings.settings, which the API asks for already.
     *
     * @return list<array{id:string,label:string,section:string,keys:list<string>,noun:string,can_export:bool,can_import:bool}>
     */
    public static function parts(): array
    {
        $parts = [];
        foreach (self::PARTS as $id => $part) {
            $missing = array_filter($part['import'] ?? [], static fn (string $key): bool => !PermissionService::can($key));
            $parts[] = [
                'id' => $id,
                'label' => $part['label'],
                'section' => $part['section'],
                'keys' => $part['keys'],
                'noun' => $part['noun'] ?? '',
                'can_export' => PermissionService::canAny($part['export'] ?? []),
                'can_import' => $missing === [] && ($id !== 'addresses' || PermissionService::isSuperAdmin()),
            ];
        }

        return $parts;
    }

    /** How many of its `noun` this site has for a part; 0 as well for one that is not counted, the entries among them. */
    public static function count(string $id): int
    {
        return match ($id) {
            'addresses' => (int) (AddressLookupService::meta()['streets'] ?? 0),
            // None when a fence file cannot be loaded: the Settings page counts them on every visit, and must still open.
            'fence-styles' => count(FenceStyleMaintenanceService::exportEntries()),
            // System Products is the Store model's file: inverted on purpose.
            'system-products' => (int) (StoreProductModel::count()['total'] ?? 0),
            'product-skus' => count(MissingSkuScanService::proposals()),
            'media-library' => GalleryModel::countUploadedFiles(),
            default => 0,
        };
    }

    /** The largest file one import request can take, in bytes: MAX_BYTES, or PHP's own upload limit when that is lower. */
    public static function uploadLimit(): int
    {
        $php = FileHelper::phpUploadCap();

        return $php > 0 ? min($php, self::MAX_BYTES) : self::MAX_BYTES;
    }

    /**
     * The export file for the parts named; null stands for every settings part.
     *
     * @param list<string>|null $ids
     * @return array{ok:bool,file?:resource,size?:int,filename?:string,error?:string,status?:int}
     */
    public static function export(?array $ids): array
    {
        $chosen = self::chosen($ids, 'can_export', 'export');
        if (!$chosen['ok']) {
            return $chosen;
        }

        $result = self::file($chosen['parts']);
        if (!$result['ok']) {
            return $result;
        }
        if ($result['at'] === []) {
            return ['ok' => false, 'error' => 'This site has nothing to export for what you ticked.', 'status' => 404];
        }

        return [
            'ok' => true,
            'file' => $result['file'],
            'size' => (int) ftell($result['file']),
            'filename' => AdminSiteRegistry::currentSiteFilenameSlug() . '-export-' . date('Y-m-d') . '.json',
        ];
    }

    /**
     * Writes the parts to an open temporary file, ending in "\n}": the addresses, pictures and entries are
     * read and written a piece at a time, as together they can be larger than the memory PHP gets. `at` says
     * of each value where in the file it starts, its length, its sha1 and how many items it holds; a value
     * this site has nothing for is in neither.
     *
     * @param list<array{section:string,keys:list<string>}> $parts parts() the role may use, in saving order
     * @return array{ok:bool,file?:resource,at?:array<string, array{int,int,string,int}>,error?:string,status?:int}
     */
    public static function file(array $parts): array
    {
        // Once the permissions are read, as those open it again: the rest of the admin must not wait for a large file.
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }
        if (function_exists('set_time_limit')) {
            @set_time_limit(0);
        }
        $out = fopen('php://temp', 'w+b');
        $write = static function (string $text) use ($out): void {
            if (fwrite($out, $text) !== strlen($text)) {
                throw new \RuntimeException('PHP could not write its temporary file');
            }
        };

        $at = [];
        try {
            $head = json_encode([
                'ok' => true,
                'type' => self::FILE_TYPE,
                'version' => 1,
                'exportedAt' => date('c'),
                'site' => (string) (AdminSiteRegistry::currentSite()['domain'] ?? ''),
            ], JSON_PRETTY_PRINT | self::JSON_FLAGS);
            // Without its closing "\n}": the two sections go in before that.
            $write(substr($head, 0, -2));
            foreach (['settings', 'data'] as $section) {
                $open = ",\n    \"" . $section . '": {';
                $before = $open;
                foreach ($parts as $part) {
                    foreach ($part['section'] === $section ? $part['keys'] : [] as $key) {
                        $value = self::read($key);
                        if ($value === null || $value === []) {
                            continue;
                        }
                        $write($before . "\n        \"" . $key . '": ');
                        $before = ',';
                        $start = (int) ftell($out);
                        $hash = hash_init('sha1');
                        $inPieces = $value instanceof \Generator;
                        // A list in pieces has one for each item and one for its end.
                        $items = $inPieces ? -1 : (is_array($value) ? count($value) : 0);
                        if (!$inPieces) {
                            $value = [str_replace("\n", "\n        ", json_encode($value, JSON_PRETTY_PRINT | self::JSON_FLAGS))];
                        }
                        foreach ($value as $piece) {
                            $write($piece);
                            hash_update($hash, $piece);
                            $items += $inPieces ? 1 : 0;
                        }
                        $at[$key] = [$start, (int) ftell($out) - $start, hash_final($hash), $items];
                    }
                }
                // Settings are there even when empty, so every file has the same shape.
                $write($before === ',' ? "\n    }" : ($section === 'settings' ? $open . '}' : ''));
            }
            $write("\n}");
        } catch (\JsonException | \RuntimeException $e) {
            return ['ok' => false, 'error' => 'The file could not be written: ' . rtrim($e->getMessage(), '.') . '.', 'status' => 500];
        }

        return ['ok' => true, 'file' => $out, 'at' => $at];
    }

    /**
     * Saves the parts named from an export file; null stands for every settings part it holds. Each
     * part is saved on its own, so one that is refused does not stop the rest. `results` says how each
     * went: `saved` when it changed this site, `count` how much of a list went in.
     *
     * @param list<string>|null $ids
     * @return array{ok:bool,results?:array<string,array{ok:bool,saved:bool,count:int,error:?string}>,error?:string,status?:int}
     */
    public static function import(string $json, ?array $ids): array
    {
        $chosen = self::chosen($ids, 'can_import', 'import');
        if (!$chosen['ok']) {
            return $chosen;
        }

        // A text editor can put a byte order mark in front, which PHP's JSON parser refuses.
        $file = json_decode(preg_replace('/^\xEF\xBB\xBF/', '', $json) ?? $json, true);
        if (!is_array($file)) {
            return ['ok' => false, 'error' => 'That file is not valid JSON.', 'status' => 400];
        }
        $held = [
            // A file of bare settings, with no `settings` around them, has always been taken too.
            'settings' => is_array($file['settings'] ?? null) ? $file['settings'] : $file,
            'data' => is_array($file['data'] ?? null) ? $file['data'] : [],
        ];

        $results = [];
        foreach ($chosen['parts'] as $part) {
            $found = false;
            $saved = false;
            $count = 0;
            $errors = [];
            foreach ($part['keys'] as $key) {
                $value = $held[$part['section']][$key] ?? null;
                // An export leaves out what it has nothing for, and saving [] would put a settings group back to its defaults.
                if ($value === null || $value === [] || $value === '') {
                    continue;
                }
                $found = true;
                $result = self::save($key, $value);
                $count += $result['count'] ?? 0;
                $saved = $saved || $result['ok'] || $count > 0;
                if (!$result['ok']) {
                    $errors[] = rtrim((string) ($result['error'] ?? 'It could not be saved'), '.') . '.';
                }
            }
            if ($found) {
                $results[$part['id']] = ['ok' => $errors === [], 'saved' => $saved, 'count' => $count, 'error' => $errors === [] ? null : implode(' ', $errors)];
            }
        }

        if ($results === []) {
            return ['ok' => false, 'error' => 'That file holds none of the parts you ticked.', 'status' => 400];
        }
        $ok = !in_array(false, array_column($results, 'ok'), true);

        return ['ok' => $ok, 'results' => $results, 'status' => $ok ? 200 : 400];
    }

    /**
     * The parts named, in saving order. Refused whole when one is unknown or the role may not use
     * it, so a request never half runs.
     *
     * @param list<string>|null $ids
     * @param 'can_export'|'can_import' $permission
     * @return array{ok:bool,parts?:list<array{id:string,label:string,section:string,keys:list<string>,noun:string}>,error?:string,status?:int}
     */
    public static function chosen(?array $ids, string $permission, string $verb): array
    {
        if ($ids === []) {
            return ['ok' => false, 'error' => 'Tick at least one thing to ' . $verb . '.', 'status' => 400];
        }

        $parts = [];
        foreach (self::parts() as $part) {
            if ($ids === null ? $part['section'] !== 'settings' : !in_array($part['id'], $ids, true)) {
                continue;
            }
            if (!$part[$permission]) {
                return ['ok' => false, 'error' => 'You do not have permission to ' . $verb . ' ' . $part['label'] . '.', 'status' => 403];
            }
            $parts[] = $part;
        }
        if ($ids !== null && count($parts) !== count(array_unique($ids))) {
            return ['ok' => false, 'error' => 'That is not something this page can ' . $verb . '.', 'status' => 400];
        }

        return ['ok' => true, 'parts' => $parts];
    }

    /**
     * One key's value for the file; null or [] when this site has nothing for it. A generator is the
     * value's own JSON in pieces, for one that can be too big to hold whole.
     */
    private static function read(string $key): mixed
    {
        return match ($key) {
            'theme' => ThemeSettings::get(),
            'branding' => BrandingSettings::get(),
            'fenceColors' => FenceColorSettings::get(),
            'catalog' => CatalogSettings::get(),
            'projectPlan' => PlannerOptionSettings::extraItems(),
            'projectPlanStock' => PlannerOptionSettings::stock(),
            'system' => SystemSettings::get(),
            'integrations' => IntegrationsSettings::get(),
            'seo' => SeoSettings::get(),
            'console' => ConsoleSettings::get(),
            'minify' => MinifySettings::get(),
            'addresses' => self::addresses(),
            'fenceStyles' => FenceStyleMaintenanceService::exportEntries(),
            // System Products is products.csv, whose classes are the Store ones: inverted on purpose, like everywhere else.
            'systemProducts' => self::readCsv(StoreProductModel::csvPath()),
            'storeProducts' => array_filter([
                'GO' => self::readCsv(SystemProductModel::csvPath('GO')),
                'JG' => self::readCsv(SystemProductModel::csvPath('JG')),
            ]),
            'productSkus' => self::readCsv(MissingSkuScanService::csvPath()),
            'mediaLibrary' => self::inPieces(self::pictures(), true),
            'plannerEntries' => self::inPieces(PlannerEntryMaintenanceService::exportAll(), false),
            'groupPermissions' => GroupPermissionsPresenter::exportAll()['roles'],
            default => null,
        };
    }

    /**
     * Saves one key's value. `count` is how much of a list went in, also when the rest was refused.
     *
     * @return array{ok:bool,count?:int,error?:string}
     */
    private static function save(string $key, mixed $value): array
    {
        if ($key === 'systemProducts') {
            return self::importCsv($value, static fn (string $path): array => StoreProductMaintenanceService::importCsv($path));
        }
        if ($key === 'productSkus') {
            return self::importCsv($value, static fn (string $path): array => MissingSkuScanService::importCsv($path));
        }
        if (!is_array($value)) {
            return ['ok' => false, 'error' => 'The file has it in a form this page cannot read.'];
        }

        return match ($key) {
            'theme' => ThemeSettings::save($value),
            'branding' => BrandingSettings::save($value),
            'fenceColors' => FenceColorSettings::save($value),
            'catalog' => CatalogSettings::save($value),
            'projectPlan' => PlannerOptionSettings::saveExtraItems($value),
            'projectPlanStock' => PlannerOptionSettings::saveStock($value),
            'system' => SystemSettings::save($value),
            'integrations' => IntegrationsSettings::save($value),
            'seo' => SeoSettings::save($value),
            'console' => ConsoleSettings::save($value),
            'minify' => MinifySettings::save($value),
            'addresses' => ['ok' => false, 'error' => 'The address book is imported in chunks, through address-book-import.'],
            'fenceStyles' => self::saveFenceStyles($value),
            'storeProducts' => self::saveStoreProducts($value),
            'mediaLibrary' => self::savePictures($value),
            'plannerEntries' => self::savePlannerEntries($value),
            'groupPermissions' => self::saveGroupPermissions($value),
            default => ['ok' => false, 'error' => 'Unknown section.'],
        };
    }

    /**
     * @param array<mixed> $styles
     * @return array{ok:bool,count:int,error:string}
     */
    private static function saveFenceStyles(array $styles): array
    {
        $result = FenceStyleMaintenanceService::importStyles($styles);
        $refused = array_map(static fn (string $slug): string => $slug === '' ? 'one with no slug' : $slug, $result['failed']);

        return [
            'ok' => $refused === [],
            'count' => $result['updated'] + $result['created'],
            'error' => 'These styles could not be saved: ' . implode(', ', $refused),
        ];
    }

    /**
     * Each store's catalogue on its own: a file can hold one of them or both.
     *
     * @param array<mixed> $catalogues
     * @return array{ok:bool,count:int,error:string}
     */
    private static function saveStoreProducts(array $catalogues): array
    {
        $count = 0;
        $errors = [];
        foreach ($catalogues as $name => $csv) {
            $source = SystemProductMaintenanceService::source((string) $name);
            $result = $source === ''
                ? ['ok' => false, 'error' => 'This site has no such catalogue.']
                : self::importCsv($csv, static fn (string $path): array => SystemProductMaintenanceService::importCsv($source, $path));
            $count += $result['count'] ?? 0;
            if (!$result['ok']) {
                $errors[] = $name . ': ' . ($result['error'] ?? 'It could not be saved.');
            }
        }

        return ['ok' => $errors === [], 'count' => $count, 'error' => implode(' ', $errors)];
    }

    /**
     * @param array<mixed> $pictures name => the picture in base64
     * @return array{ok:bool,count:int,error:string}
     */
    private static function savePictures(array $pictures): array
    {
        $count = 0;
        $errors = [];
        foreach ($pictures as $name => $picture) {
            $data = is_string($picture) ? base64_decode($picture, true) : false;
            $result = $data === false
                ? ['ok' => false, 'error' => 'Invalid image file.']
                : GalleryMaintenanceService::importPicture((string) $name, $data);
            if ($result['ok']) {
                $count++;
            } else {
                $errors[] = $name . ': ' . ($result['error'] ?? 'It could not be saved.');
            }
        }

        return ['ok' => $errors === [], 'count' => $count, 'error' => implode(' ', $errors)];
    }

    /**
     * An entry this site has under the same planner ID is overwritten; its others stay.
     *
     * @param array<mixed> $entries
     * @return array{ok:bool,count?:int,error:string}
     */
    private static function savePlannerEntries(array $entries): array
    {
        $result = PlannerEntryMaintenanceService::importEntries(array_values($entries));
        if (!$result['ok']) {
            return ['ok' => false, 'error' => (string) ($result['error'] ?? '')];
        }

        return [
            'ok' => $result['skipped'] === 0,
            'count' => $result['imported'],
            'error' => 'Some entries could not be saved.',
        ];
    }

    /**
     * @param array<mixed> $roles
     * @return array{ok:bool,count:int,error:string}
     */
    private static function saveGroupPermissions(array $roles): array
    {
        $result = GroupPermissionsService::importPayload(['roles' => $roles]);

        return [
            'ok' => !empty($result['ok']),
            'count' => count($result['imported'] ?? []),
            'error' => (string) ($result['error'] ?? ''),
        ];
    }

    /**
     * The address book as the file carries it, its gzip in base64; null when there is none.
     *
     * @return \Generator<int, string>|null
     */
    private static function addresses(): ?\Generator
    {
        $gzip = AddressBookService::gzip();
        if ($gzip === null) {
            return null;
        }

        return (static function () use ($gzip): \Generator {
            $meta = AddressLookupService::meta() ?? [];
            yield '{"built": ' . json_encode((string) ($meta['built'] ?? ''), self::JSON_FLAGS)
                . ', "streets": ' . (int) ($meta['streets'] ?? 0) . ', "gzip": "';
            // Base64 is cut at whole groups of 3 bytes, so what is over waits for the next piece.
            $over = '';
            foreach ($gzip as $piece) {
                $over .= $piece;
                $whole = strlen($over) - strlen($over) % 3;
                yield base64_encode(substr($over, 0, $whole));
                $over = substr($over, $whole);
            }
            yield base64_encode($over) . '"}';
        })();
    }

    /** @return \Generator<string, string> every picture in the Media Library by name, in base64 */
    private static function pictures(): \Generator
    {
        foreach (GalleryModel::uploadedFiles() as $name) {
            yield $name => base64_encode((string) file_get_contents(GalleryModel::uploadDir() . DIRECTORY_SEPARATOR . $name));
        }
    }

    /**
     * A list as JSON, an item to a line, or an object when its items are `$named`; null when it has none.
     *
     * @param \Generator<int|string, mixed> $items
     * @return \Generator<int, string>|null
     */
    private static function inPieces(\Generator $items, bool $named): ?\Generator
    {
        if (!$items->valid()) {
            return null;
        }

        return (static function () use ($items, $named): \Generator {
            // A file name is not always UTF-8; with a stand-in letter the export still goes through and the import names it.
            $flags = self::JSON_FLAGS | JSON_INVALID_UTF8_SUBSTITUTE;
            $before = $named ? '{' : '[';
            foreach ($items as $name => $item) {
                yield $before . "\n" . ($named ? json_encode((string) $name, $flags) . ': ' : '') . json_encode($item, $flags);
                $before = ',';
            }
            yield "\n" . ($named ? '}' : ']');
        })();
    }

    /** A CSV's own bytes, out of the form readCsv() gives it; '' when it is in neither. */
    public static function csvText(mixed $csv): string
    {
        $csv = is_array($csv) ? base64_decode((string) ($csv['base64'] ?? ''), true) : $csv;

        return is_string($csv) ? $csv : '';
    }

    /** A CSV as the file carries it: its text, or base64 when it is not UTF-8, which JSON cannot hold. Null when missing. */
    private static function readCsv(string $path): string|array|null
    {
        $csv = is_readable($path) ? (string) file_get_contents($path) : '';
        if ($csv === '') {
            return null;
        }

        return preg_match('//u', $csv) === 1 ? $csv : ['base64' => base64_encode($csv)];
    }

    /**
     * Hands a CSV out of the file to its page's own import, which reads one from disk.
     *
     * @param callable(string): array{ok:bool,total?:int,error?:string} $import
     * @return array{ok:bool,count?:int,error?:string}
     */
    private static function importCsv(mixed $csv, callable $import): array
    {
        $csv = self::csvText($csv);
        if ($csv === '') {
            return ['ok' => false, 'error' => 'The file has it in a form this page cannot read.'];
        }

        // Named as the imports name their own temp files, which .gitignore covers.
        $path = FC_ROOT . DIRECTORY_SEPARATOR . 'writable' . DIRECTORY_SEPARATOR
            . '.products-import-settings-' . getmypid() . '-' . bin2hex(random_bytes(4)) . '.csv';
        if (@file_put_contents($path, $csv) !== strlen($csv)) {
            @unlink($path);

            return ['ok' => false, 'error' => 'writable/ directory is not writable.'];
        }

        try {
            $result = $import($path);
        } finally {
            @unlink($path);
        }

        return $result['ok']
            ? ['ok' => true, 'count' => (int) ($result['total'] ?? 0)]
            : ['ok' => false, 'error' => (string) ($result['error'] ?? 'It could not be saved.')];
    }
}
