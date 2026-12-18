<?php

declare(strict_types=1);

namespace Fc\Admin\Presenters;

use Fc\Admin\Helpers\StringHelper;
use Fc\Admin\Helpers\UrlHelper;
use Fc\Admin\Helpers\ViewHelper;
use Fc\Admin\Models\StoreProductModel;
use Fc\Admin\Services\AdminSiteRegistry;
use Fc\Admin\Services\AuthService;
use Fc\Admin\Services\BackupService;
use Fc\Admin\Services\FenceCatalogService;
use Fc\Admin\Services\MissingSkuScanService;
use Fc\Admin\Services\PermissionService;
use Fc\Admin\Services\ProductLookupQueryService;
use Fc\Admin\Services\StoreProductMaintenanceService;
use Fc\Admin\Settings\FenceColorSettings;

/**
 * Serves the System Products admin page (route products/system-products, data
 * writable/products.csv) — the class name is deliberately inverted relative to the
 * route/UI; do not rename either side to "match". Formatting/view-model helpers plus
 * the page-level viewData() orchestrator, which reads through StoreProductModel
 * (and the Model calls back into this class — a documented two-way legacy coupling).
 */
final class StoreProductPresenter
{
    /** Regex class body for the icons descriptions carry as decoration (✔️ 🧰 ⊕ and arrows) and the emoji joiners. */
    private const DESCRIPTION_ICONS = '\x{2190}-\x{2BFF}\x{1F000}-\x{1FAFF}\x{FE0F}\x{200D}';

    /** What the reason in a backup's file name reads as in the Backups dialog; a manual copy shows none. */
    private const BACKUP_REASON_LABELS = [
        'manual'  => '',
        'import'  => 'Before Import CSV',
        'merge'   => 'Before Add / Update Rows',
        'update'  => 'Before Update Products',
        'edit'    => 'Before row edits',
        'reorder' => 'Before a reorder',
        // Restore saves no copy any more; the ones it made before Dec 2026 are still listed.
        'restore' => 'Before a restore',
    ];

    /**
     * Columns shown on the system-products list table (products.csv).
     *
     * @return list<string>
     */
    public static function listColumns(): array
    {
        return ['SLUG', 'PRODUCT', 'DESCRIPTION', 'SUPPLIER', 'SKUs', 'STYLE', 'Colors'];
    }

    /**
     * @return array<string, string> STYLE csv key => human label
     */
    public static function styleLabels(): array
    {
        static $cache = null;
        if (is_array($cache)) {
            return $cache;
        }

        $cache = [];
        foreach (PlannerEntryPresenter::fenceCatalog() as $fenceKey => $info) {
            if (!is_array($info)) {
                continue;
            }
            $plannerSlug = (string) ($info['slug'] ?? $fenceKey);
            $styleKey = FenceCatalogService::productsCsvStyleForFence($plannerSlug);
            $title = trim((string) ($info['title'] ?? ''));
            if ($title === '') {
                $title = ViewHelper::formatHeader($styleKey);
            }
            $cache[$styleKey] = $title;
        }

        return $cache;
    }

    /**
     * products.csv STYLE => the fence's feature image path, relative to the planner app root.
     *
     * @return array<string, string>
     */
    public static function styleImages(): array
    {
        static $cache = null;
        if (is_array($cache)) {
            return $cache;
        }

        $cache = [];
        foreach (PlannerEntryPresenter::fenceCatalog() as $fenceKey => $info) {
            if (!is_array($info)) {
                continue;
            }
            $image = ltrim(trim((string) ($info['image'] ?? '')), '/');
            if ($image === '') {
                continue;
            }
            $plannerSlug = (string) ($info['slug'] ?? $fenceKey);
            $cache[FenceCatalogService::productsCsvStyleForFence($plannerSlug)] = $image;
        }

        return $cache;
    }

    public static function styleLabel(string $styleKey, array $styleLabels = []): string
    {
        $styleKey = trim($styleKey);
        if ($styleKey === '') {
            return '';
        }
        if ($styleLabels !== [] && isset($styleLabels[$styleKey])) {
            return (string) $styleLabels[$styleKey];
        }

        return ViewHelper::formatHeader($styleKey);
    }

    /**
     * Maps products.csv STYLE values to allowed color column names (uppercase CSV headers).
     *
     * @return array<string, list<string>>
     */
    public static function styleColorsMap(): array
    {
        static $cache = null;
        if (is_array($cache)) {
            return $cache;
        }

        $cache = [];
        foreach (PlannerEntryPresenter::fenceCatalog() as $fenceKey => $info) {
            if (!is_array($info) || !isset($info['color']) || !is_array($info['color'])) {
                continue;
            }

            $plannerSlug = (string) ($info['slug'] ?? $fenceKey);
            $styleKey = FenceCatalogService::productsCsvStyleForFence($plannerSlug);
            $columns = [];
            foreach ($info['color'] as $colorSlug) {
                $columns[] = self::colorSlugToCsvColumn((string) $colorSlug);
            }
            $cache[$styleKey] = array_values(array_unique($columns));
        }

        return $cache;
    }

    public static function csvColumnToColorSlug(string $column): string
    {
        return strtolower(str_replace('-', '_', trim($column)));
    }

    public static function colorSlugToCsvColumn(string $slug): string
    {
        return strtoupper(str_replace('-', '_', $slug));
    }

    public static function colorBackground(string $csvColumn): string
    {
        $slug = self::csvColumnToColorSlug($csvColumn);
        $colors = FenceColorSettings::legacyMap();
        if (is_array($colors[$slug] ?? null)) {
            return (string) ($colors[$slug]['background_color'] ?? '#cbd5e1');
        }

        return '#cbd5e1';
    }

    /**
     * The colour's code inside a product SKU (XP-6100-S65-BS-CTS -> BS), as set in
     * Settings -> Fence colours. Empty when that colour has none.
     */
    public static function colorInitial(string $csvColumn): string
    {
        $slug = self::csvColumnToColorSlug($csvColumn);
        $colors = FenceColorSettings::legacyMap();

        return is_array($colors[$slug] ?? null)
            ? strtoupper(trim((string) ($colors[$slug]['initial'] ?? '')))
            : '';
    }

    /**
     * Every colour's SKU code, keyed by CSV header, for the JS that labels SKU fields.
     * Colours without an initial are left out so the client can test with a plain lookup.
     *
     * @return array<string, string>
     */
    public static function colorInitialsMap(): array
    {
        static $cache = null;
        if (is_array($cache)) {
            return $cache;
        }

        $cache = [];
        foreach (FenceColorSettings::legacyMap() as $slug => $info) {
            $initial = strtoupper(trim((string) (is_array($info) ? ($info['initial'] ?? '') : '')));
            if ($initial !== '') {
                $cache[self::colorSlugToCsvColumn((string) $slug)] = $initial;
            }
        }

        return $cache;
    }

    /**
     * Every colour's swatch background, keyed by CSV header, for the JS that labels SKU fields.
     *
     * @return array<string, string>
     */
    public static function colorBackgroundsMap(): array
    {
        static $cache = null;
        if (is_array($cache)) {
            return $cache;
        }

        $cache = [];
        foreach (FenceColorSettings::legacyMap() as $slug => $info) {
            $background = trim((string) (is_array($info) ? ($info['background_color'] ?? '') : ''));
            if ($background !== '') {
                $cache[self::colorSlugToCsvColumn((string) $slug)] = rtrim($background, '; ');
            }
        }

        return $cache;
    }

    public static function colorLabel(string $csvColumn): string
    {
        $slug = self::csvColumnToColorSlug($csvColumn);
        $colors = FenceColorSettings::legacyMap();
        if (is_array($colors[$slug] ?? null)) {
            $title = trim((string) ($colors[$slug]['title'] ?? ''));
            if ($title !== '') {
                return $title;
            }
        }

        return ViewHelper::formatHeader($csvColumn);
    }

    /**
     * Strips the fixed detail columns (SLUG, PRODUCT, DESCRIPTION, SUPPLIER, STYLE) from a
     * CSV header list, leaving only color-SKU columns.
     *
     * @param list<string> $columns
     * @return list<string>
     */
    public static function colorColumnsFromList(array $columns): array
    {
        $detailColumns = ['SLUG', 'PRODUCT', 'DESCRIPTION', 'SUPPLIER', 'STYLE'];

        return array_values(array_filter(
            $columns,
            static fn(string $col): bool => !in_array($col, $detailColumns, true)
        ));
    }

    /**
     * @return list<string>
     */
    public static function parseColorFilters(array $query, array $allowedColumns = []): array
    {
        $raw = $query['color'] ?? [];
        if (is_string($raw)) {
            $raw = trim($raw) !== '' ? [$raw] : [];
        }
        if (!is_array($raw)) {
            return [];
        }

        $allowedLookup = [];
        foreach ($allowedColumns as $column) {
            $allowedLookup[strtoupper($column)] = $column;
        }

        $selected = [];
        foreach ($raw as $value) {
            $key = strtoupper(trim((string) $value));
            if ($key === '') {
                continue;
            }
            if ($allowedLookup !== [] && !isset($allowedLookup[$key])) {
                continue;
            }
            $selected[] = $allowedLookup[$key] ?? $key;
        }

        return array_values(array_unique($selected));
    }

    /**
     * @param list<array{column:string,label:string,background:string}> $options
     * @param list<string> $selected
     */
    public static function colorFilterLabel(array $options, array $selected): string
    {
        if ($selected === []) {
            return 'All colors';
        }

        $labelsByColumn = [];
        foreach ($options as $option) {
            $column = (string) ($option['column'] ?? '');
            if ($column === '') {
                continue;
            }
            $labelsByColumn[strtoupper($column)] = (string) ($option['label'] ?? $column);
        }

        $labels = [];
        foreach ($selected as $column) {
            $labels[] = $labelsByColumn[strtoupper($column)] ?? self::colorLabel($column);
        }

        return ViewHelper::multiSelectSummaryLabel($labels, 'All colors');
    }

    /**
     * @param list<string> $columns
     * @param list<string> $selected
     * @return list<array{column:string,label:string,background:string,is_checked:bool}>
     */
    public static function colorOptions(array $columns, array $selected): array
    {
        $selectedLookup = [];
        foreach ($selected as $column) {
            $selectedLookup[strtoupper($column)] = true;
        }

        $options = [];
        foreach ($columns as $column) {
            $options[] = [
                'column'      => $column,
                'label'       => self::colorLabel($column),
                'background'  => self::colorBackground($column),
                'is_checked'  => isset($selectedLookup[strtoupper($column)]),
            ];
        }

        return $options;
    }

    /**
     * Style-allowed color SKU columns for a product row (same rules as the edit modal).
     *
     * @param list<string> $columns
     * @param array<string, list<string>> $styleColors
     * @return list<string>
     */
    public static function allowedColorColumns(array $row, array $columns, array $styleColors): array
    {
        $style = trim((string) ($row['STYLE'] ?? ''));
        if (isset($styleColors[$style]) && is_array($styleColors[$style])) {
            return array_values($styleColors[$style]);
        }

        return self::colorColumnsFromList($columns);
    }

    /**
     * @param list<string> $allColumns
     * @param array<string, list<string>> $styleColors
     * @param array<string, true> $skuSetLookup Uppercased/exact trimmed SKU => true
     * @return array{found:int,total:int,complete:bool}
     */
    public static function skusSummary(
        array $row,
        array $allColumns,
        array $styleColors,
        array $skuSetLookup
    ): array {
        $allowed = self::allowedColorColumns($row, $allColumns, $styleColors);
        $total = count($allowed);
        $found = 0;
        $offCount = 0;

        foreach ($allowed as $column) {
            $sku = trim((string) ($row[$column] ?? ''));
            if ($sku === '') {
                continue;
            }
            // "OFF" marks a colour this product is deliberately not sold in, so it counts as
            // complete rather than as a gap to chase.
            if (strtoupper($sku) === 'OFF') {
                $found++;
                $offCount++;
                continue;
            }
            if (isset($skuSetLookup[$sku])) {
                $found++;
            }
        }

        return [
            'found'    => $found,
            'total'    => $total,
            'complete' => $total > 0 && $found === $total,
            'off'      => $offCount,
        ];
    }

    /**
     * @param list<string> $allColumns
     * @param array<string, list<string>> $styleColors
     * @param array<string, true> $skuSetLookup
     */
    public static function skusCellHtml(
        array $row,
        array $allColumns,
        array $styleColors,
        array $skuSetLookup
    ): string {
        $summary = self::skusSummary($row, $allColumns, $styleColors, $skuSetLookup);
        if ($summary['total'] === 0) {
            return '<span class="text-slate-300">—</span>';
        }

        $complete = $summary['complete'];
        $hasOff = ($summary['off'] ?? 0) > 0;
        // A real gap outranks everything: grey first, then red for a colour set to OFF, else green.
        if (!$complete) {
            $statusClass = 'fc-sp-sku-status--missing';
        } elseif ($hasOff) {
            $statusClass = 'fc-sp-sku-status--off';
        } else {
            $statusClass = 'fc-sp-sku-status--found';
        }
        $wrapClass = $complete ? 'fc-sp-skus-summary--complete' : 'fc-sp-skus-summary--incomplete';
        $ratio = $summary['found'] . '/' . $summary['total'];
        if ($hasOff) {
            $label = $complete
                ? 'All style SKUs accounted for — includes a colour set to OFF'
                : 'Some style SKUs missing — includes a colour set to OFF';
        } else {
            $label = $complete
                ? 'All style SKUs found in store catalogue'
                : 'Some style SKUs missing from store catalogue';
        }

        return '<span class="fc-sp-skus-summary ' . $wrapClass . '" title="' . StringHelper::escapeHtml($label) . '">'
            . '<span class="fc-sp-sku-status ' . $statusClass . '" aria-hidden="true"></span>'
            . '<span>' . StringHelper::escapeHtml($ratio) . '</span>'
            . '</span>';
    }

    /**
     * @param list<string> $allColumns
     * @param array<string, list<string>> $styleColors
     */
    public static function colorsCellHtml(array $row, array $allColumns, array $styleColors): string
    {
        $allowed = self::allowedColorColumns($row, $allColumns, $styleColors);

        $items = [];
        foreach ($allowed as $column) {
            $sku = trim((string) ($row[$column] ?? ''));
            if ($sku === '' || strtoupper($sku) === 'OFF') {
                continue;
            }

            $label = strtoupper(str_replace(['-', '_'], ' ', $column));
            $background = self::colorBackground($column);
            $items[] = '<span class="fc-sys-product-color">'
                . '<span class="fc-sys-product-color__swatch" style="background:'
                . StringHelper::escapeHtml($background)
                . ';" title="' . StringHelper::escapeHtml($label) . '" aria-hidden="true"></span>'
                . '<span class="fc-sys-product-color__label">' . StringHelper::escapeHtml($label) . '</span>'
                . '</span>';
        }

        if ($items === []) {
            return '<span class="text-slate-300">—</span>';
        }

        return '<div class="fc-sys-product-colors">' . implode('', $items) . '</div>';
    }

    /**
     * @param list<string> $values
     * @param array<string, string> $labelMap
     * @return list<array{value:string,label:string,is_selected:bool}>
     */
    public static function selectOptionsLabeled(
        array $values,
        string $selected,
        string $allLabel,
        array $labelMap = []
    ): array {
        $options = [
            ['value' => '', 'label' => $allLabel, 'is_selected' => $selected === ''],
        ];
        foreach ($values as $value) {
            $options[] = [
                'value'        => $value,
                'label'        => $labelMap[$value] ?? ViewHelper::formatHeader($value),
                'is_selected'  => $value === $selected,
            ];
        }

        return $options;
    }

    /**
     * @param list<string> $values
     * @return list<array{value:string,label:string,is_selected:bool}>
     */
    public static function selectOptions(array $values, string $selected, string $allLabel): array
    {
        $options = [
            ['value' => '', 'label' => $allLabel, 'is_selected' => $selected === ''],
        ];
        foreach ($values as $value) {
            $options[] = [
                'value'        => $value,
                'label'        => $value,
                'is_selected'  => $value === $selected,
            ];
        }

        return $options;
    }

    /**
     * @param list<string> $allColumns
     * @param list<array<string, mixed>> $rows
     * @param list<string> $displayColumns
     * @param array<string, string> $styleLabels
     * @param array<string, list<string>> $styleColors
     * @param list<string>|array<string, true> $skuSet
     */
    public static function tableHtml(
        array $allColumns,
        array $rows,
        bool $draggable,
        bool $flatScroll = false,
        array $displayColumns = [],
        array $styleLabels = [],
        array $styleColors = [],
        bool $canEdit = true,
        array $skuSet = [],
        string $sortColumn = '',
        string $sortDir = 'asc'
    ): string {
        if ($displayColumns === []) {
            $displayColumns = $allColumns;
        }

        $skuSetLookup = [];
        foreach ($skuSet as $key => $value) {
            if (is_string($key) && $value === true) {
                $skuSetLookup[$key] = true;
                continue;
            }
            $sku = trim((string) $value);
            if ($sku !== '') {
                $skuSetLookup[$sku] = true;
            }
        }

        $colgroup = ($draggable ? '<col class="w-10" />' : '');
        foreach ($displayColumns as $col) {
            $widthClass = match ($col) {
                'SLUG' => 'w-[14rem]',
                'PRODUCT' => 'w-[18rem]',
                'SUPPLIER' => 'w-[6rem]',
                'STYLE' => 'w-[7rem]',
                'Colors' => 'fc-sys-product-colors-col',
                'DESCRIPTION' => 'fc-sys-product-desc-col',
                'SKUs' => 'fc-sys-product-skus-col',
                default => 'w-[8rem]',
            };
            $colgroup .= '<col class="' . $widthClass . '" />';
        }

        $thead = '<thead class="fc-sp-table-head text-left"><tr>';
        if ($draggable) {
            $thead .= '<th scope="col" class="fc-sp-sticky fc-sp-sticky-grip px-2 py-2 w-10" aria-label="Reorder"></th>';
        }
        foreach ($displayColumns as $colIndex => $col) {
            $sticky = $colIndex === 0 ? ' fc-sp-sticky fc-sp-sticky-col relative' : '';
            $header = $col === 'Colors' || $col === 'SKUs' ? $col : ViewHelper::formatHeader($col);
            $sortable = $col !== 'Colors';
            $isActiveSort = $sortable && $sortColumn === $col;
            $ariaSort = $isActiveSort ? ($sortDir === 'desc' ? 'descending' : 'ascending') : 'none';
            $iconClass = $isActiveSort
                ? ($sortDir === 'desc' ? 'fa-sort-down text-slate-600' : 'fa-sort-up text-slate-600')
                : 'fa-sort text-slate-300';
            $headClass = 'whitespace-nowrap px-3 py-2' . $sticky
                . ($col === 'DESCRIPTION' ? ' fc-sys-product-desc-cell' : '')
                . ($col === 'Colors' ? ' fc-sys-product-colors-cell' : '')
                . ($col === 'SKUs' ? ' fc-sys-product-skus-cell' : '')
                . ($sortable ? ' cursor-pointer select-none hover:bg-slate-100' : '');
            $thead .= '<th scope="col" class="' . trim($headClass) . '"'
                . ($sortable ? ' data-sort-col="' . StringHelper::escapeHtml($col) . '" role="button" tabindex="0" aria-sort="' . $ariaSort . '"' : '')
                . '>' . ($sortable
                    ? '<div class="flex items-center justify-between gap-1"><span>' . StringHelper::escapeHtml($header) . '</span>'
                        . '<i class="fa-solid ' . $iconClass . ' fc-sp-sort-icon" aria-hidden="true"></i></div>'
                    : '<span>' . StringHelper::escapeHtml($header) . '</span>')
                . '</th>';
        }
        $thead .= '</tr></thead>';

        $tbody = '<tbody id="fc-store-products-tbody" class="divide-y divide-slate-100 text-sm text-slate-700">';
        foreach ($rows as $rowIdx => $row) {
            $dataRowIndex = (int) ($row['_rowIndex'] ?? $rowIdx);
            $stripeBg = $rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
            $rowClass = 'fc-store-products-row ' . $stripeBg . '/50';
            if ($canEdit) {
                $rowClass .= ' fc-store-products-row--clickable';
            }
            $tbody .= '<tr data-row-index="' . $dataRowIndex . '"'
                . ($canEdit ? ' data-fc-sp-editable="1"' : '')
                . ' class="' . $rowClass . '">';
            if ($draggable) {
                $tbody .= '<td class="fc-sp-sticky fc-sp-sticky-grip cursor-grab border-b border-slate-100 px-2 py-2 text-center text-slate-400 active:cursor-grabbing '
                    . $stripeBg . '" title="Drag to reorder"><i class="fa-solid fa-grip-vertical pointer-events-none" aria-hidden="true"></i></td>';
            }
            foreach ($displayColumns as $colIndex => $col) {
                $sticky = $colIndex === 0 ? ' fc-sp-sticky fc-sp-sticky-col relative ' . $stripeBg : '';
                if ($col === 'Colors') {
                    $cellHtml = self::colorsCellHtml($row, $allColumns, $styleColors);
                    $tbody .= '<td class="border-b border-slate-100 px-3 py-2 fc-sys-product-colors-cell' . $sticky . '">'
                        . $cellHtml . '</td>';
                    continue;
                }
                if ($col === 'SKUs') {
                    $cellHtml = self::skusCellHtml($row, $allColumns, $styleColors, $skuSetLookup);
                    $tbody .= '<td class="border-b border-slate-100 px-3 py-2 fc-sys-product-skus-cell' . $sticky . '">'
                        . $cellHtml . '</td>';
                    continue;
                }

                $val = (string) ($row[$col] ?? '');
                $empty = $val === '';
                $displayVal = $col === 'STYLE'
                    ? self::styleLabel($val, $styleLabels)
                    : $val;
                // The description is stored as markup; a table cell wants the words, or every row
                // prints its own tags. Only the edit modal renders it.
                if ($col === 'DESCRIPTION') {
                    $displayVal = self::descriptionToText($displayVal);
                    $empty = trim($displayVal) === '';
                }
                $cellClass = 'border-b border-slate-100 px-3 py-2' . $sticky
                    . ($empty ? ' text-slate-300' : '')
                    . ($col === 'DESCRIPTION' ? ' fc-sys-product-desc-cell' : '');
                if ($col === 'DESCRIPTION' && !$empty) {
                    // Clamped to three lines and left alone: the full text is in the edit modal,
                    // which the row already opens.
                    $cellBody = '<span class="fc-sys-desc">'
                        . StringHelper::escapeHtml($displayVal)
                        . '</span>';
                } else {
                    $cellBody = $empty ? '—' : StringHelper::escapeHtml($displayVal);
                }
                $tbody .= '<td class="' . trim($cellClass) . '"'
                    . ($col === 'DESCRIPTION' && !$empty ? ' title="' . StringHelper::escapeHtml($displayVal) . '"' : '')
                    . '>'
                    . $cellBody
                    . '</td>';
            }
            $tbody .= '</tr>';
        }
        $tbody .= '</tbody>';

        $table = '<table class="fc-store-products-table fc-sp-table-fixed border-collapse text-left">'
            . '<colgroup>' . $colgroup . '</colgroup>'
            . $thead . $tbody
            . '</table>';

        if ($flatScroll) {
            return $table;
        }

        $scrollClass = 'fc-store-products-scroll fc-sp-table-body fc-sp-hide-x-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto'
            . ($draggable ? ' fc-sp-has-grip' : '');

        return '<div class="fc-sp-table-layout flex min-h-0 flex-1 flex-col">'
            . '<div class="' . $scrollClass . '">'
            . $table
            . '</div>'
            . '<div class="fc-sp-bottom-scrollbar" aria-label="Scroll table horizontally">'
            . '<div class="fc-sp-bottom-scrollbar-spacer h-px"></div></div></div>';
    }

    /**
     * @param array<string, scalar|null> $overrides
     */
    public static function url(string $adminBase, array $overrides = []): string
    {
        $base = ViewHelper::adminUrl($adminBase, 'products/system-products');
        $perPageRaw = $overrides['per_page'] ?? 50;
        $isAll = is_string($perPageRaw) && strtolower(trim($perPageRaw)) === 'all';

        $colors = [];
        if (isset($overrides['colors']) && is_array($overrides['colors'])) {
            $colors = array_values(array_filter(array_map(
                static fn($value): string => trim((string) $value),
                $overrides['colors']
            )));
        }
        unset($overrides['colors']);

        $params = array_filter(
            [
                'supplier' => trim((string) ($overrides['supplier'] ?? '')),
                'style'    => trim((string) ($overrides['style'] ?? '')),
                'q'        => trim((string) ($overrides['q'] ?? '')),
                'sort'     => trim((string) ($overrides['sort'] ?? '')),
                'dir'      => strtolower(trim((string) ($overrides['dir'] ?? ''))),
                'page'     => $isAll ? 1 : (int) ($overrides['page'] ?? 1),
                'per_page' => $isAll ? 'all' : (int) $perPageRaw,
                'incomplete' => array_key_exists('incomplete', $overrides)
                    ? (!empty($overrides['incomplete']) ? '1' : '0')
                    : '',
            ],
            static function ($value, string $key): bool {
                if ($key === 'page') {
                    return (int) $value > 1;
                }
                if ($key === 'per_page') {
                    if ($value === 'all') {
                        return true;
                    }

                    return (int) $value > 0 && (int) $value !== 50;
                }
                if ($key === 'dir') {
                    return $value === 'desc';
                }
                if ($key === 'incomplete') {
                    return $value === '1' || $value === '0';
                }

                return $value !== '' && $value !== null;
            },
            ARRAY_FILTER_USE_BOTH
        );

        if ($colors !== []) {
            $params['color'] = $colors;
        }

        if ($params === []) {
            return $base;
        }

        return $base . '?' . http_build_query($params);
    }

    /**
     * @param list<int|string> $pages
     * @return list<array{type:string,label:string,url:string}>
     */
    public static function paginationLinks(
        string $adminBase,
        array $filters,
        int|string $perPage,
        int $currentPage,
        array $pages
    ): array {
        return ViewHelper::paginationLinks(
            $pages,
            $currentPage,
            static fn (int $num): string => self::url($adminBase, array_merge($filters, [
                'page'     => $num,
                'per_page' => $perPage,
            ]))
        );
    }

    /**
     * @param array<string, string> $query
     * @return array<string, mixed>
     */
    public static function viewData(string $adminBase, array $query = []): array
    {
        $filterMeta = StoreProductModel::filterOptions();
        $colorColumnValues = is_array($filterMeta['colors'] ?? null) ? $filterMeta['colors'] : [];
        $selectedColors = self::parseColorFilters($query, $colorColumnValues);

        $sortableColumns = array_values(array_diff(self::listColumns(), ['Colors']));
        $sortColumn = trim((string) ($query['sort'] ?? ''));
        if (!in_array($sortColumn, $sortableColumns, true)) {
            $sortColumn = '';
        }
        $sortDir = strtolower(trim((string) ($query['dir'] ?? 'asc'))) === 'desc' ? 'desc' : 'asc';

        $incompleteOnly = array_key_exists('incomplete', $query)
            ? in_array(strtolower(trim((string) $query['incomplete'])), ['1', 'true', 'on', 'yes'], true)
            : false;

        $filters = [
            'supplier'   => trim((string) ($query['supplier'] ?? '')),
            'style'      => trim((string) ($query['style'] ?? '')),
            'q'          => trim((string) ($query['q'] ?? '')),
            'colors'     => $selectedColors,
            'sort'       => $sortColumn,
            'dir'        => $sortDir,
            'incomplete' => $incompleteOnly,
        ];
        $hasActiveFilters = $filters['supplier'] !== ''
            || $filters['style'] !== ''
            || $filters['q'] !== ''
            || $filters['colors'] !== []
            || $incompleteOnly;

        $perPageOptions = [50, 100, 250, 500];
        $paging = ViewHelper::parseListPagination($query, $perPageOptions, 50);
        $isAll = $paging['is_all'];
        $perPage = $paging['per_page'];
        $page = $paging['page_or_first'];
        $perPageUrlValue = $paging['per_page_value'];

        $supplierValues = is_array($filterMeta['suppliers'] ?? null) ? $filterMeta['suppliers'] : [];
        $styleValues = is_array($filterMeta['styles'] ?? null) ? $filterMeta['styles'] : [];
        $colorOptions = self::colorOptions($colorColumnValues, $selectedColors);

        $payload = StoreProductModel::query($filters, $page, $isAll ? 50 : $perPage, $isAll);
        [$payload, $page] = ViewHelper::clampPageRequery(
            $payload,
            $page,
            $isAll,
            static fn (int $clamped): array => StoreProductModel::query($filters, $clamped, $perPage, false)
        );

        $error = !empty($payload['ok']) ? '' : (string) ($payload['error'] ?? 'Could not load system products.');
        $columns = is_array($payload['columns'] ?? null) ? $payload['columns'] : [];
        $rows = is_array($payload['rows'] ?? null) ? $payload['rows'] : [];
        $styleLabels = self::styleLabels();
        $styleColors = is_array($payload['styleColors'] ?? null) ? $payload['styleColors'] : [];
        $displayColumns = self::listColumns();
        $total = (int) ($payload['total'] ?? 0);
        $totalPages = $isAll ? 1 : max(1, (int) ($payload['total_pages'] ?? 1));
        $currentPage = $isAll ? 1 : max(1, (int) ($payload['page'] ?? $page));
        $formAction = ViewHelper::adminUrl($adminBase, 'products/system-products');
        $canEdit = PermissionService::can('products.system_products.edit');
        $canReorder = $canEdit && $isAll && !$hasActiveFilters && $sortColumn === '';

        $countLabel = $hasActiveFilters
            ? $total . ' match' . ($total === 1 ? '' : 'es')
            : (string) $total;

        $skuSet = [];
        if ($error === '' && $rows !== []) {
            // A SKU the store's own lookup does not find counts as missing in the tally, as on Product SKUs.
            $skuSet = \Fc\Admin\Services\WcProductSkuIndex::inStoreLookup();
        }

        $tableHtml = '';
        if ($error === '') {
            if ($rows === []) {
                $tableHtml = '<p class="p-8 text-center text-sm text-slate-500">'
                    . ($hasActiveFilters ? 'No system products match your filters.' : 'No system products found.')
                    . '</p>';
            } else {
                $tableHtml = self::tableHtml(
                    $columns,
                    $rows,
                    $canReorder,
                    true,
                    $displayColumns,
                    $styleLabels,
                    $styleColors,
                    $canEdit,
                    $skuSet,
                    $sortColumn,
                    $sortDir
                );
            }
        }

        $paginationPages = ViewHelper::paginationWindow($currentPage, $totalPages);
        $pagination = [
            'show'     => !$isAll && $totalPages > 1,
            'prev_url' => (!$isAll && $currentPage > 1)
                ? self::url($adminBase, array_merge($filters, [
                    'page'     => $currentPage - 1,
                    'per_page' => $perPageUrlValue,
                ]))
                : '',
            'next_url' => (!$isAll && $currentPage < $totalPages)
                ? self::url($adminBase, array_merge($filters, [
                    'page'     => $currentPage + 1,
                    'per_page' => $perPageUrlValue,
                ]))
                : '',
        ];

        $clearUrl = self::url($adminBase, [
            'per_page' => $perPageUrlValue,
        ]);

        return [
            'error'              => $error,
            // CSV download affordances — derived here so the view stays read-only.
            'csv_ready'          => $error === '',
            'csv_name'           => AdminSiteRegistry::currentSiteFilenameSlug() . '-system-products.csv',
            'columns'            => $columns,
            'filters'            => $filters,
            'has_active_filters' => $hasActiveFilters,
            'supplier_options'   => self::selectOptions(
                $supplierValues,
                $filters['supplier'],
                'All suppliers'
            ),
            'style_options'      => self::selectOptionsLabeled(
                $styleValues,
                $filters['style'],
                'All styles',
                $styleLabels
            ),
            'color_options'      => $colorOptions,
            'selected_colors'    => $selectedColors,
            'color_filter_label' => self::colorFilterLabel($colorOptions, $selectedColors),
            'incomplete_sku'     => $incompleteOnly,
            'count_label'        => $countLabel,
            'file_label'         => (string) ($payload['file'] ?? 'products.csv'),
            'table_html'         => $tableHtml,
            'form_action'        => $formAction,
            'clear_url'          => $clearUrl,
            'page'               => $currentPage,
            'per_page'           => $isAll ? 'all' : $perPage,
            'is_all'             => $isAll,
            'can_reorder'        => $canReorder,
            'can_edit'           => $canEdit,
            'per_page_options'   => $perPageOptions,
            'total'              => $total,
            'total_pages'        => $totalPages,
            'pagination'         => $pagination,
            'pagination_links'   => $isAll
                ? []
                : self::paginationLinks(
                    $adminBase,
                    $filters,
                    $perPageUrlValue,
                    $currentPage,
                    $paginationPages
                ),
            'bootstrap_json'     => ViewHelper::bootstrapJson([
                'ok'          => !empty($payload['ok']),
                'phpRendered' => true,
                'deferLoad'   => false,
                'columns'     => $columns,
                'rows'        => $rows,
                'total'       => $total,
                'file'        => (string) ($payload['file'] ?? 'products.csv'),
                'styleColors' => $styleColors,
                'styleLabels' => $styleLabels,
                'colorInitials' => self::colorInitialsMap(),
                'colorBackgrounds' => self::colorBackgroundsMap(),
                'filters'     => array_merge($filters, [
                    'page'     => $currentPage,
                    'per_page' => $perPageUrlValue,
                ]),
                'canReorder'  => $canReorder,
                'canEdit'     => $canEdit,
                'csrf'        => AuthService::csrfToken(),
            ]),
        ];
    }

    /**
     * The words out of a stored description, for a table cell or a tooltip. A <br> becomes a space
     * rather than nothing, so the bullet lines do not run together into one word, and the tick and
     * toolbox icons go with the markup — they are decoration on a storefront and noise in a cell.
     */
    public static function descriptionToText(string $value): string
    {
        $text = (string) preg_replace('#<br\s*/?>#i', ' ', $value);
        $text = strip_tags($text);
        $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = (string) preg_replace('/[' . self::DESCRIPTION_ICONS . ']/u', ' ', $text);

        return trim((string) preg_replace('/\s+/u', ' ', $text));
    }

    /**
     * Product SKUs page (route products/product-skus): every System Products row with its own
     * inline SKU fields. The SKU switch narrows the list to the rows still worth reviewing — the
     * ones whose colour SKUs are blank, unknown to the store catalogue or not found in the store
     * itself — and reads the same `incomplete` parameter, off by default, that the System Products
     * list uses.
     *
     * @param array<string, string> $query
     * @return array<string, mixed>
     */
    public static function missingSkuViewData(string $adminBase, array $query = []): array
    {
        $filterMeta = StoreProductModel::filterOptions();
        $incompleteOnly = array_key_exists('incomplete', $query)
            ? in_array(strtolower(trim((string) $query['incomplete'])), ['1', 'true', 'on', 'yes'], true)
            : false;
        $filters = [
            'supplier'   => trim((string) ($query['supplier'] ?? '')),
            'style'      => trim((string) ($query['style'] ?? '')),
            'q'          => trim((string) ($query['q'] ?? '')),
            'colors'     => [],
            'sort'       => '',
            'dir'        => 'asc',
            'incomplete' => $incompleteOnly,
        ];
        $hasActiveFilters = $filters['supplier'] !== ''
            || $filters['style'] !== ''
            || $filters['q'] !== ''
            || $incompleteOnly;

        $payload = StoreProductModel::query($filters, 1, 50, true);
        $error = !empty($payload['ok']) ? '' : (string) ($payload['error'] ?? 'Could not load system products.');
        $columns = is_array($payload['columns'] ?? null) ? $payload['columns'] : [];
        $styleColors = is_array($payload['styleColors'] ?? null) ? $payload['styleColors'] : [];
        $styleLabels = self::styleLabels();
        $styleImages = self::styleImages();
        // Fence images live under the planner app root, two levels up from the admin script.
        $plannerBase = UrlHelper::plannerAppBaseFromAdminScript();
        $skuSet = $error === '' ? \Fc\Admin\Services\WcProductSkuIndex::skuLookup() : [];
        // What fills a field here: a SKU the saved list holds and the store finds.
        $inStore = array_diff_key($skuSet, \Fc\Admin\Services\WcProductSkuIndex::notInStore($skuSet));
        $proposals = MissingSkuScanService::proposals();

        $scanFillable = 0;
        $rows = [];
        foreach (is_array($payload['rows'] ?? null) ? $payload['rows'] : [] as $row) {
            $summary = self::skusSummary($row, $columns, $styleColors, $inStore);
            // A row with no colour columns has no SKU fields to edit, so it never belongs here.
            if (($summary['total'] ?? 0) === 0) {
                continue;
            }
            // Only the switch hides settled rows now — the Model also keeps rows that are complete
            // but carry an OFF colour, and those read as done.
            if ($incompleteOnly && !empty($summary['complete'])) {
                continue;
            }

            $rowIndex = (int) ($row['_rowIndex'] ?? -1);
            $fields = [];
            foreach (self::allowedColorColumns($row, $columns, $styleColors) as $column) {
                $value = trim((string) ($row[$column] ?? ''));
                $isOff = strtoupper($value) === 'OFF';
                // A SKU the store's own lookup does not find is a gap too: the tick was green over a product nobody can buy.
                $isGap = !$isOff && ($value === '' || !isset($inStore[$value]));
                // The status the JS would paint anyway, so the page reads correctly before it runs.
                $status = $isOff ? 'off' : ($value === '' ? 'empty' : ($isGap ? 'missing' : 'found'));
                // The saved list holds it, so it is not unknown: it is the store that does not find it.
                if ($status === 'missing' && isset($skuSet[$value])) {
                    $status = 'notfound';
                }

                // A researched proposal, re-checked here so a hand-edited missing-products CSV cannot put an
                // unknown SKU in front of anyone, nor a scan a SKU the store does not find.
                $proposal = $proposals[(string) ($row['SLUG'] ?? '') . '|' . $column] ?? null;
                $scanSku = '';
                $scanNote = '';
                if ($isGap && is_array($proposal)) {
                    $scanNote = (string) $proposal['note'];
                    $candidate = (string) $proposal['sku'];
                    if ($candidate !== '' && isset($inStore[$candidate])) {
                        $scanSku = $candidate;
                        $scanFillable++;
                    }
                }

                $fields[] = [
                    'column'      => $column,
                    'label'       => ViewHelper::formatHeader($column),
                    'initial'     => self::colorInitial($column),
                    'value'       => $value,
                    'id'          => 'fc-ms-' . $rowIndex . '-' . strtolower(str_replace(['-', ' '], '_', $column)),
                    'swatch'      => self::colorBackground($column),
                    'is_off'      => $isOff,
                    'is_gap'      => $isGap,
                    'scan_sku'    => $scanSku,
                    'scan_note'   => $scanNote,
                    'check_class' => 'fc-sp-sku-check--' . $status,
                    'check_icon'  => [
                        'off'      => 'fa-solid fa-circle',
                        'found'    => 'fa-solid fa-check',
                        'notfound' => 'fa-solid fa-exclamation',
                        'missing'  => 'fa-solid fa-xmark',
                        'empty'    => 'fa-solid fa-exclamation',
                    ][$status],
                    'check_title' => [
                        'off'      => 'Set to OFF — counted as complete',
                        'found'    => 'Found in store catalogue — click for similar SKUs',
                        'notfound' => 'Not found in the store — click for similar SKUs',
                        'missing'  => 'Not in store catalogue — click for similar SKUs',
                        'empty'    => 'No SKU — click for similar catalogue SKUs',
                    ][$status],
                ];
            }

            // Same order as the edit modal's SKU section: by colour label, not the style's own list order.
            usort($fields, static fn(array $a, array $b): int => strcasecmp($a['label'], $b['label']));

            $missing = 0;
            foreach ($fields as $field) {
                if (!empty($field['is_gap'])) {
                    $missing++;
                }
            }

            $style = (string) ($row['STYLE'] ?? '');
            $supplier = strtoupper(trim((string) ($row['SUPPLIER'] ?? '')));
            $styleImage = $styleImages[$style] ?? '';

            $rows[] = [
                'row_index'     => $rowIndex,
                'slug'          => (string) ($row['SLUG'] ?? ''),
                'product'       => (string) ($row['PRODUCT'] ?? ''),
                'supplier'      => $supplier,
                'supplier_class' => $supplier === '' ? '' : ' fc-ms-chip--' . strtolower($supplier),
                'style'         => $style,
                'style_label'   => self::styleLabel($style, $styleLabels),
                'style_image'   => $styleImage === '' ? '' : $plannerBase . '/' . $styleImage,
                // Raw store markup for the details modal, which sanitises it client-side like the edit modal.
                'description'   => (string) ($row['DESCRIPTION'] ?? ''),
                'fields'        => $fields,
                'missing_count' => $missing,
                'total_count'   => count($fields),
                'missing_label' => $missing . ' of ' . count($fields) . ' missing',
            ];
        }

        $total = count($rows);

        $supplierValues = is_array($filterMeta['suppliers'] ?? null) ? $filterMeta['suppliers'] : [];
        $styleValues = is_array($filterMeta['styles'] ?? null) ? $filterMeta['styles'] : [];

        // Scan, Deep Scan, Fill and Clear Scan change the list, so they stay with editors; the download only reads it.
        $scanGroupAvailable = PermissionService::can('products.system_products.edit');
        $downloadAvailable = PermissionService::can('products.system_products.view');
        // Counted from the same rows productSkusCsv() writes, so the menu's number is the file's.
        $downloadCount = count(self::productSkusExportEntries($rows));

        return [
            'error'            => $error,
            'rows'             => $rows,
            'total'            => $total,
            'count_label'      => $total . ' product' . ($total === 1 ? '' : 's'),
            'filters'          => $filters,
            'has_filters'      => $hasActiveFilters,
            'incomplete_sku'   => $incompleteOnly,
            'empty_message'    => $hasActiveFilters
                ? ($incompleteOnly
                    ? 'Every system product matching your filters has its colour SKUs filled in.'
                    : 'No products match your filters.')
                : 'No system products to show.',
            'form_action'      => ViewHelper::adminUrl($adminBase, 'products/product-skus'),
            // Counts the rows worked on in this visit, which is none until the page is used;
            // refreshFilledCount() in missing-sku.js keeps it from there.
            'filled_label'     => '0/' . $total,
            'scan_available'   => PermissionService::can('products.system_products.edit'),
            // Its own gate, not scan_available reused: Deep Scan writes nothing and may one day
            // be opened to anyone who can read the page.
            'deep_scan_available' => PermissionService::can('products.system_products.edit'),
            'clear_available'  => PermissionService::can('products.system_products.edit'),
            'clear_enabled'    => MissingSkuScanService::isAvailable(),
            'clear_meta'       => MissingSkuScanService::isAvailable()
                ? 'Deletes missing-products.csv'
                : 'No saved scan to clear',
            // The gear only earns its place once something can go in it.
            'menu_available'   => $scanGroupAvailable || $downloadAvailable,
            'scan_group_available' => $scanGroupAvailable,
            'download_available' => $downloadAvailable,
            'download_enabled' => $downloadCount > 0,
            'download_meta'    => $downloadCount === 0
                ? 'No SKUs to download'
                : 'Type, SKU, Name, Description · ' . $downloadCount . ' SKU' . ($downloadCount === 1 ? '' : 's'),
            // The page's own filters, handed back to the download so the file follows what is listed.
            'download_query'   => http_build_query(array_filter([
                'supplier'   => $filters['supplier'],
                'style'      => $filters['style'],
                'q'          => $filters['q'],
                'incomplete' => $incompleteOnly ? '1' : '',
            ], static fn (string $value): bool => $value !== '')),
            'download_name'    => self::productSkusCsvFilename(),
            'scan_meta'        => 'Match every gap against the store catalogue',
            'deep_scan_meta'   => 'Rank the catalogue by name and description',
            'fill_available'   => MissingSkuScanService::isAvailable() && $scanFillable > 0,
            'fill_count'       => $scanFillable,
            'fill_label'       => $scanFillable === 0
                ? 'Nothing to fill'
                : 'Fill ' . $scanFillable . ' SKU' . ($scanFillable === 1 ? '' : 's'),
            'fill_meta'        => $scanFillable === 0
                ? 'Run Scan or Deep Scan to find proposals'
                : 'Fills the fields for review — nothing is saved',
            'supplier_options' => self::selectOptions($supplierValues, $filters['supplier'], 'All suppliers'),
            'style_options'    => self::selectOptionsLabeled($styleValues, $filters['style'], 'All styles', $styleLabels),
            'can_edit'         => PermissionService::can('products.system_products.edit'),
            'bootstrap_json'   => ViewHelper::bootstrapJson([
                'ok'      => $error === '',
                'total'   => $total,
                'canEdit' => PermissionService::can('products.system_products.edit'),
                'csrf'    => AuthService::csrfToken(),
            ]),
        ];
    }

    /**
     * System Products -> Actions -> Backups: every copy of products.csv in the backups folder,
     * newest first, in the shape BackupPresenter::payload() describes.
     *
     * @return array{ok:bool,folder:string,writable:bool,files:list<array<string,mixed>>}
     */
    public static function backupsPayload(): array
    {
        $live = StoreProductModel::csvPath();

        return BackupPresenter::payload(
            StoreProductMaintenanceService::BACKUP_BUCKET,
            self::BACKUP_REASON_LABELS,
            static fn (string $copy): bool => BackupService::sameBytes($copy, $live),
            static fn (string $name): string => self::backupDownloadName($name),
            basename($live)
        );
    }

    /** A backup's save-as name: the site first, as the Export CSV download has it. */
    public static function backupDownloadName(string $name): string
    {
        return AdminSiteRegistry::currentSiteFilenameSlug() . '-system-' . $name;
    }

    /** The Product SKUs download's file name, shared by the menu item and the response header. */
    public static function productSkusCsvFilename(): string
    {
        return AdminSiteRegistry::currentSiteFilenameSlug() . '-product-skus.csv';
    }

    /**
     * The Product SKUs download in WooCommerce's product CSV columns: every SKU the page lists under the
     * same filters, once, with the first listing row's name and description (as plain text). Type is the
     * store's own; a SKU the store lacks gets none, which WooCommerce's importer reads as simple.
     *
     * @param array<string, string> $query
     * @return array{ok:bool,status?:int,error?:string,header?:list<string>,rows?:list<list<string>>}
     */
    public static function productSkusCsv(array $query): array
    {
        // The page's own rows, so the file can never list a SKU the page would not.
        $page = self::missingSkuViewData('', $query);
        if ((string) $page['error'] !== '') {
            return ['ok' => false, 'status' => 500, 'error' => (string) $page['error']];
        }

        $entries = self::productSkusExportEntries($page['rows']);
        $boot = ProductLookupQueryService::boot();
        if (empty($boot['ok'])) {
            return ['ok' => false, 'status' => 503, 'error' => (string) ($boot['error'] ?? 'Store database unavailable.')];
        }
        try {
            $types = ProductLookupQueryService::productTypesBySku(array_column($entries, 'sku'));
        } catch (\Throwable $e) {
            error_log('FC productSkusCsv: ' . $e->getMessage());
            return ['ok' => false, 'status' => 500, 'error' => 'Could not read the product types from the store.'];
        }

        $rows = [];
        foreach ($entries as $key => $entry) {
            $rows[] = [$types[$key] ?? '', $entry['sku'], $entry['name'], self::descriptionToLines($entry['description'])];
        }

        return ['ok' => true, 'header' => ['Type', 'SKU', 'Name', 'Description'], 'rows' => $rows];
    }

    /**
     * A stored description as plain text for the Product SKUs download: the markup goes, and so do the icons,
     * bullets (✔️ 🧰 ⊕ •) and ** emphasis; dashes and curly quotes turn plain. Unlike descriptionToText()'s
     * one-line cell text, each <br>, paragraph and list item keeps a line of its own.
     */
    private static function descriptionToLines(string $value): string
    {
        $text = (string) preg_replace('#<br\s*/?>|</?(?:p|div|li|ul|ol|h[1-6]|tr|table|blockquote)\b[^>]*>#i', "\n", $value);
        $text = html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        // Before the icon strip, which would otherwise take the U+2212 minus sign with the maths symbols.
        $text = strtr($text, [
            "\u{2010}" => '-', "\u{2011}" => '-', "\u{2012}" => '-', "\u{2013}" => '-', "\u{2014}" => '-', "\u{2015}" => '-',
            "\u{2212}" => '-', "\u{2018}" => "'", "\u{2019}" => "'", "\u{201C}" => '"', "\u{201D}" => '"', "\u{2026}" => '...',
            "\u{200B}" => '', "\u{200C}" => '', "\u{2060}" => '', "\u{FEFF}" => '',
        ]);
        $text = (string) preg_replace('/[' . self::DESCRIPTION_ICONS . '\x{2022}\x{2023}\x{2043}*]/u', ' ', $text);

        $lines = [];
        foreach (preg_split('/\R/u', $text) ?: [] as $line) {
            $line = trim((string) preg_replace('/[\s\x{00A0}]+/u', ' ', $line));
            if ($line !== '') {
                $lines[] = $line;
            }
        }

        return implode("\n", $lines);
    }

    /**
     * Each SKU the given page rows list, once, keyed by the SKU uppercased (WooCommerce matches SKUs
     * case-blind) and in page order, so a SKU on several rows keeps the first row's name and description.
     *
     * @param list<array<string, mixed>> $rows missingSkuViewData() rows
     * @return array<string, array{sku:string,name:string,description:string}>
     */
    private static function productSkusExportEntries(array $rows): array
    {
        $entries = [];
        foreach ($rows as $row) {
            foreach ($row['fields'] as $field) {
                $sku = (string) $field['value'];
                $key = strtoupper($sku);
                if ($sku === '' || !empty($field['is_off']) || isset($entries[$key])) {
                    continue;
                }
                $entries[$key] = [
                    'sku'         => $sku,
                    'name'        => (string) $row['product'],
                    'description' => (string) $row['description'],
                ];
            }
        }

        return $entries;
    }
}
