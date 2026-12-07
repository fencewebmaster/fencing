<?php

declare(strict_types=1);

namespace Fc\Admin\Presenters;

use Fc\Admin\Helpers\ViewHelper;
use Fc\Admin\Models\FenceStyleModel;
use Fc\Admin\Services\AuthService;
use Fc\Admin\Services\FenceAccessoryService;
use Fc\Admin\Services\FenceStyleMaintenanceService;
use Fc\Admin\Services\PermissionService;
use Fc\Admin\Services\SlatHeightListService;
use Fc\Admin\Settings\FenceColorSettings;

/**
 * Fence style row shaping — formatting/view-model helpers plus the page-level
 * payload builders, which read catalog data through FenceStyleModel.
 */
final class FenceStylePresenter
{
    /** What the reason in a backup's file name reads as in the Backups dialog; a manual copy shows none. */
    private const BACKUP_REASON_LABELS = [
        'manual' => '',
        'edit'   => 'Before an edit',
        'status' => 'Before Live / Draft',
        'import' => 'Before Import Fence Styles',
    ];

    /**
     * Fence Styles -> Actions -> Backups: every backup in the folder, newest first, in the shape
     * BackupPresenter::payload() describes. One backup holds every style's file.
     *
     * @return array{ok:bool,folder:string,writable:bool,files:list<array<string,mixed>>}
     */
    public static function backupsPayload(): array
    {
        return BackupPresenter::payload(
            FenceStyleMaintenanceService::BACKUP_BUCKET,
            self::BACKUP_REASON_LABELS,
            FenceStyleMaintenanceService::backupMatcher(),
            static fn (string $name): string => $name,
            FenceStyleMaintenanceService::BACKUP_FILE
        );
    }

    /**
     * @param array<string, mixed> $info
     * @return array<string, mixed>
     */
    public static function stylePayload(string $slug, array $info, string $sourceFile, string $appBase): array
    {
        $imagePath = isset($info['image']) ? ltrim((string) $info['image'], '/') : '';
        $sortOrder = 0;
        if ($sourceFile !== '' && preg_match('/^(\d+)-/', $sourceFile, $m)) {
            $sortOrder = (int) $m[1];
        }

        return [
            'slug' => (string) ($info['slug'] ?? $slug),
            'title' => (string) ($info['title'] ?? $slug),
            'name' => (string) ($info['name'] ?? ''),
            'image' => $imagePath,
            'imageUrl' => $imagePath !== '' ? $appBase . '/' . $imagePath : '',
            'live' => !empty($info['live']),
            'file' => $sourceFile,
            'sortOrder' => $sortOrder,
            'panel_group' => isset($info['panel_group']) ? (string) $info['panel_group'] : '',
            'panel_count' => isset($info['panel_count']) ? (string) $info['panel_count'] : '',
            'color' => isset($info['color']) && is_array($info['color']) ? array_values($info['color']) : [],
            'default_color' => isset($info['default_color']) ? (string) $info['default_color'] : '',
        ];
    }

    /**
     * The style's colours as list-card swatches: label, CSS background and the default flag,
     * in the style's own swatch order. Unknown slugs keep a neutral chip so the count stays honest.
     *
     * @param list<string> $colors
     * @param array<string, array{slug:string,label:string,subLabel:string,color:string,image:string}> $catalogBySlug
     * @return list<array{slug:string,label:string,css:string,is_default:bool}>
     */
    private static function cardSwatches(array $colors, string $defaultColor, array $catalogBySlug, string $appBase): array
    {
        $swatches = [];
        foreach ($colors as $colorSlug) {
            $colorSlug = (string) $colorSlug;
            if ($colorSlug === '') {
                continue;
            }
            $item = $catalogBySlug[$colorSlug] ?? null;
            $label = $colorSlug;
            $css = '#e2e8f0';
            if ($item !== null) {
                $label = trim($item['label'] . ($item['subLabel'] !== '' ? ' · ' . $item['subLabel'] : ''));
                if ($item['image'] !== '') {
                    // Bare upload paths become url(); the swatch may also already be a gradient or url().
                    $image = $item['image'];
                    $css = preg_match('/^url\(/i', $image) === 1
                        ? $image
                        : 'url(' . $appBase . '/' . ltrim($image, '/') . ') center / cover';
                } elseif ($item['color'] !== '') {
                    $css = rtrim(trim($item['color']), ';');
                }
            }
            $swatches[] = [
                'slug' => $colorSlug,
                'label' => $label,
                'css' => $css,
                'is_default' => $defaultColor !== '' && $colorSlug === $defaultColor,
            ];
        }

        return $swatches;
    }

    /** @return array{ok:bool,styles:list<array<string,mixed>>,total:int,canEdit:bool,canView:bool} */
    public static function listPayload(string $appBase): array
    {
        $catalog = FenceStyleModel::catalog();
        $styles = [];

        // Settings → Fence colors, keyed by slug, so each card can show its palette.
        $colorCatalogBySlug = [];
        foreach (FenceColorSettings::get() as $row) {
            $colorCatalogBySlug[$row['slug']] = $row;
        }

        foreach ($catalog['fences'] as $slug => $info) {
            if (!is_array($info)) {
                continue;
            }
            $sourceFile = isset($catalog['fileSlugMap'][$slug]) ? basename($catalog['fileSlugMap'][$slug]) : '';
            $style = self::stylePayload($slug, $info, $sourceFile, $appBase);
            $style['swatches'] = self::cardSwatches($style['color'], $style['default_color'], $colorCatalogBySlug, $appBase);
            $styles[] = $style;
        }

        usort($styles, static function (array $a, array $b): int {
            if ($a['sortOrder'] !== $b['sortOrder']) {
                return $a['sortOrder'] <=> $b['sortOrder'];
            }

            return strcasecmp($a['title'], $b['title']);
        });

        return [
            'ok' => true,
            'styles' => $styles,
            'total' => count($styles),
            'canEdit' => PermissionService::can('products.fence_styles.edit'),
            'canView' => PermissionService::can('products.fence_styles.view')
                || PermissionService::can('products.fence_styles.edit'),
            'csrf' => AuthService::csrfToken(),
        ];
    }

    /**
     * @return array{ok:bool,style?:array<string,mixed>,config?:array<string,mixed>,fileMeta?:array<string,mixed>,canEdit?:bool,canView?:bool,csrf?:string,slatHeightDefaults?:array<int,array<int,array<int,int>>>,slatHeightParent?:array<int|string,mixed>,accessoryDefaults?:list<array<string,mixed>>,error?:string}
     */
    public static function getStylePayload(string $slug, string $appBase): array
    {
        $catalog = FenceStyleModel::catalog();
        if (!isset($catalog['fences'][$slug]) || !is_array($catalog['fences'][$slug])) {
            return ['ok' => false, 'error' => 'Fence style not found.'];
        }

        $filePath = $catalog['fileSlugMap'][$slug] ?? '';
        $sourceFile = $filePath !== '' ? basename($filePath) : '';
        $style = self::stylePayload($slug, $catalog['fences'][$slug], $sourceFile, $appBase);
        $fileMeta = $filePath !== '' ? FenceStyleModel::fileMeta($filePath, $slug) : ['fileType' => 'unknown', 'parentSlug' => ''];

        $payload = [
            'ok' => true,
            'style' => $style,
            'config' => $catalog['fences'][$slug],
            'fileMeta' => $fileMeta,
            'canEdit' => PermissionService::can('products.fence_styles.edit'),
            'canView' => PermissionService::can('products.fence_styles.view')
                || PermissionService::can('products.fence_styles.edit'),
            'csrf' => AuthService::csrfToken(),
        ];

        // Step 2's Height choices: GO's list for "Load GO's heights", and for Slat Infill the Slat lists it offers
        // wherever it has none of its own.
        if (in_array($slug, SlatHeightListService::STYLE_SLUGS, true)) {
            $payload['slatHeightDefaults'] = SlatHeightListService::goHeights();
            if ($slug !== SlatHeightListService::OWNER_SLUG) {
                $parent = $catalog['fences'][SlatHeightListService::OWNER_SLUG][SlatHeightListService::SETTING_KEY] ?? null;
                $payload['slatHeightParent'] = is_array($parent) ? $parent : [];
            }
        }

        // Extra's Accessories rows: the planner's own rule for each line, which the file's `accessories` changes.
        $accessories = FenceAccessoryService::editorRows($slug);
        if ($accessories !== []) {
            $payload['accessoryDefaults'] = $accessories;
        }

        return $payload;
    }

    /**
     * @param array<string, string> $query
     * @return array<string, mixed>
     */
    public static function listViewData(string $adminBase, string $appBase, array $query = []): array
    {
        $payload = self::listPayload($appBase);
        $styles = is_array($payload['styles'] ?? null) ? $payload['styles'] : [];
        $error = !empty($payload['ok']) ? '' : (string) ($payload['error'] ?? 'Could not load fence styles.');

        $cards = [];
        $canEdit = PermissionService::can('products.fence_styles.edit');
        $canView = $canEdit || PermissionService::can('products.fence_styles.view');
        foreach ($styles as $style) {
            if (!is_array($style)) {
                continue;
            }
            $slug = (string) ($style['slug'] ?? '');
            $title = (string) ($style['title'] ?? $slug);
            $imageUrl = (string) ($style['imageUrl'] ?? '');
            $editRoute = 'products/fence-styles/edit/' . rawurlencode($slug);
            $swatches = is_array($style['swatches'] ?? null) ? $style['swatches'] : [];
            $cards[] = [
                'swatches'      => $swatches,
                'has_swatches'  => $swatches !== [],
                'slug'       => $slug,
                'title'      => $title,
                'image_url'  => $imageUrl,
                'has_image'  => $imageUrl !== '',
                'is_live'    => !empty($style['live']),
                'badge_class'=> !empty($style['live']) ? 'fc-admin-fence-style-badge--live' : 'fc-admin-fence-style-badge--draft',
                'badge_label'=> !empty($style['live']) ? 'Live' : 'Draft',
                'edit_route' => $editRoute,
                'edit_href'  => ViewHelper::adminUrl($adminBase, $editRoute),
                'can_view'   => $canView,
                'can_edit'   => $canEdit,
            ];
        }

        return [
            'error'          => $error,
            'has_styles'     => $cards !== [],
            'cards'          => $cards,
            'can_view'       => $canView,
            'can_edit'       => $canEdit,
            'bootstrap_json' => ViewHelper::bootstrapJson([
                'styles'  => $styles,
                'total'   => count($cards),
                'canView' => $canView,
                'canEdit' => $canEdit,
                'csrf'    => AuthService::csrfToken(),
            ]),
        ];
    }
}
