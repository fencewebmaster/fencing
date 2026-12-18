<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

use Fc\Admin\Models\StoreProductModel;
use Fc\Admin\Presenters\StoreProductPresenter;

/**
 * Researched SKU proposals for the Missing SKUs page, held in writable/missing-products.csv.
 *
 * A row with an empty SKU is a finding too: it records why that colour cannot be filled, so the
 * page can say so instead of leaving the field to nag forever.
 *
 * SOURCE guards the file. A row marked `manual` was decided by a person and a re-scan leaves it
 * alone; only `scan` rows and gaps with no row yet are rewritten. The catalogue itself is the union
 * of both store exports, so a JG product matching a GO SKU is normal and needs no special case.
 */
final class MissingSkuScanService
{
    private const FIELDS = ['SLUG', 'COLUMN', 'CURRENT', 'SKU', 'CONFIDENCE', 'MATCHED_NAME', 'NOTE', 'SOURCE'];

    /** @var array<string, array{sku:string,confidence:string,name:string,note:string,source:string}>|null */
    private static ?array $cache = null;

    public static function csvPath(): string
    {
        return dirname(__DIR__, 3) . '/writable/missing-products.csv';
    }

    public static function isAvailable(): bool
    {
        return is_readable(self::csvPath());
    }

    /**
     * Throws the researched proposals away. An absent file is a valid state — every gap simply
     * reads as unresearched again — so this only starts the research over; products.csv, where
     * the SKUs people have actually saved live, is never touched.
     *
     * Rows a person marked `manual` go with it, which is why the page asks first.
     *
     * @return array{ok:bool,removed:bool,error?:string}
     */
    public static function clear(): array
    {
        $path = self::csvPath();
        // Dropped before the unlink, so a caller reading back cannot be served the old map.
        self::$cache = null;

        if (!is_file($path)) {
            return ['ok' => true, 'removed' => false];
        }
        if (!@unlink($path)) {
            return ['ok' => false, 'removed' => false, 'error' => 'Could not delete missing-products.csv.'];
        }

        return ['ok' => true, 'removed' => true];
    }

    /**
     * Replaces the proposals with the file at $path, a settings import's copy of another site's. Every
     * row kept names a product and a colour, or its proposal would have no field to belong to.
     *
     * @return array{ok:bool,total?:int,error?:string}
     */
    public static function importCsv(string $path): array
    {
        $rows = array_values(array_filter(
            self::readRows($path),
            static fn (array $row): bool => trim((string) ($row['SLUG'] ?? '')) !== '' && trim((string) ($row['COLUMN'] ?? '')) !== ''
        ));
        if ($rows === []) {
            return ['ok' => false, 'error' => 'CSV must contain at least one row with a SLUG and a COLUMN.'];
        }
        // Dropped before the write, as in addProposals().
        self::$cache = null;

        return self::write($rows)
            ? ['ok' => true, 'total' => count($rows)]
            : ['ok' => false, 'error' => 'Could not write missing-products.csv.'];
    }

    /**
     * Records leads a Deep Scan run produced, so its picks reach the Fill button the same way a
     * catalogue scan's do instead of being selected one field at a time.
     *
     * A person's own decision (source `manual`) is never talked over. Everything else is replaced:
     * the rows a deep run has anything to say about are the gaps its own settledKeys() left open,
     * which are mostly `not-stocked` rows carrying no SKU at all — skipping those on the grounds
     * that the key already exists would drop every lead the run just found.
     *
     * @param array<string, array{sku:string,current?:string,name?:string,note?:string}> $picks
     *        keyed "<slug>|<COLUMN>"
     * @return int How many leads were recorded.
     */
    public static function addProposals(array $picks): int
    {
        if ($picks === []) {
            return 0;
        }

        $rows = self::readRows();
        $at = [];
        foreach ($rows as $i => $row) {
            $slug = trim((string) ($row['SLUG'] ?? ''));
            $column = strtoupper(trim((string) ($row['COLUMN'] ?? '')));
            if ($slug !== '' && $column !== '') {
                $at[$slug . '|' . $column] = $i;
            }
        }

        $added = 0;
        foreach ($picks as $key => $pick) {
            $sku = trim((string) ($pick['sku'] ?? ''));
            if ($sku === '' || !str_contains($key, '|')) {
                continue;
            }
            [$slug, $column] = explode('|', $key, 2);
            $slug = trim($slug);
            $column = strtoupper(trim($column));
            if ($slug === '' || $column === '') {
                continue;
            }

            $existing = isset($at[$key]) ? $rows[$at[$key]] : null;
            if (is_array($existing)
                && strtolower(trim((string) ($existing['SOURCE'] ?? ''))) === 'manual'
            ) {
                continue;
            }

            $row = self::rowFrom(
                $slug,
                $column,
                (string) ($pick['current'] ?? ($existing['CURRENT'] ?? '')),
                [
                    'sku'        => $sku,
                    'confidence' => 'medium',
                    'name'       => (string) ($pick['name'] ?? ''),
                    'note'       => (string) ($pick['note'] ?? ''),
                    'source'     => 'deep',
                ]
            );
            if ($existing !== null) {
                $rows[$at[$key]] = $row;
            } else {
                $rows[] = $row;
                $at[$key] = array_key_last($rows);
            }
            $added++;
        }

        if ($added === 0) {
            return 0;
        }
        // Dropped before the write so the caller reading proposals back gets the new rows.
        self::$cache = null;

        return self::write($rows) ? $added : 0;
    }

    /**
     * Proposals keyed "<slug>|<COLUMN>", the same key the page builds per field.
     *
     * @return array<string, array{sku:string,confidence:string,name:string,note:string,source:string}>
     */
    public static function proposals(): array
    {
        if (is_array(self::$cache)) {
            return self::$cache;
        }

        $cache = [];
        foreach (self::readRows() as $row) {
            $slug = trim((string) ($row['SLUG'] ?? ''));
            $column = strtoupper(trim((string) ($row['COLUMN'] ?? '')));
            if ($slug === '' || $column === '') {
                continue;
            }

            $cache[$slug . '|' . $column] = [
                'sku'        => trim((string) ($row['SKU'] ?? '')),
                'confidence' => strtolower(trim((string) ($row['CONFIDENCE'] ?? ''))),
                'name'       => trim((string) ($row['MATCHED_NAME'] ?? '')),
                'note'       => trim((string) ($row['NOTE'] ?? '')),
                'source'     => strtolower(trim((string) ($row['SOURCE'] ?? ''))) ?: 'scan',
            ];
        }
        self::$cache = $cache;

        return $cache;
    }

    /**
     * Matches every gap in products.csv against the catalogue and rewrites the CSV, keeping rows a
     * person decided. Runs over the whole file, never just the rows a page filter is showing.
     *
     * @return array{ok:bool,written:int,kept:int,total:int,error?:string}
     */
    public static function scan(): array
    {
        $payload = StoreProductModel::all();
        if (empty($payload['ok'])) {
            return ['ok' => false, 'written' => 0, 'kept' => 0, 'total' => 0, 'error' => 'Could not read products.csv.'];
        }

        $catalogue = MissingSkuMatcher::prepareCatalogue();
        if ($catalogue === []) {
            return ['ok' => false, 'written' => 0, 'kept' => 0, 'total' => 0, 'error' => 'The store catalogue is empty.'];
        }

        // The page counts a SKU the store does not find as missing: here it is a gap, and never an answer to one.
        $skuSet = WcProductSkuIndex::inStoreLookup();
        $catalogue = array_values(array_filter(
            $catalogue,
            static fn (array $row): bool => isset($skuSet[$row['sku']])
        ));
        $columns = is_array($payload['columns'] ?? null) ? $payload['columns'] : [];
        $styleColors = StoreProductPresenter::styleColorsMap();
        $initials = StoreProductPresenter::colorInitialsMap();
        $existing = self::proposals();

        $byKey = [];
        $written = 0;
        $kept = 0;

        foreach (is_array($payload['rows'] ?? null) ? $payload['rows'] : [] as $product) {
            $slug = trim((string) ($product['SLUG'] ?? ''));
            if ($slug === '') {
                continue;
            }

            $allowed = StoreProductPresenter::allowedColorColumns($product, $columns, $styleColors);
            $values = [];
            $siblings = [];
            $gaps = [];

            foreach ($allowed as $column) {
                $value = trim((string) ($product[$column] ?? ''));
                $values[] = $value;
                if ($value !== '' && strtoupper($value) !== 'OFF' && isset($skuSet[$value])) {
                    $siblings[] = $value;
                    continue;
                }
                if (strtoupper($value) === 'OFF') {
                    continue;
                }
                $gaps[$column] = $value;
            }

            if ($gaps === []) {
                continue;
            }
            $agnostic = MissingSkuMatcher::isColorAgnostic($values);

            foreach ($gaps as $column => $value) {
                $key = $slug . '|' . $column;
                $prior = $existing[$key] ?? null;

                if (isset($byKey[$key]) && $byKey[$key]['SKU'] !== '') {
                    continue;
                }

                if ($prior !== null && $prior['source'] === 'manual') {
                    if (!isset($byKey[$key])) {
                        $kept++;
                    }
                    $byKey[$key] = self::rowFrom($slug, $column, $value, $prior);
                    continue;
                }

                $decision = MissingSkuMatcher::match([
                    'value'    => $value,
                    'initial'  => $initials[$column] ?? '',
                    'product'  => (string) ($product['PRODUCT'] ?? ''),
                    'style'    => (string) ($product['STYLE'] ?? ''),
                    'siblings' => $siblings,
                ], $catalogue, $agnostic);

                // A SKU that is not in the catalogue never reaches the file, however it was decided.
                if ($decision['sku'] !== '' && !isset($skuSet[$decision['sku']])) {
                    $decision = [
                        'sku'        => '',
                        'confidence' => 'not-stocked',
                        'name'       => '',
                        'note'       => 'Proposed ' . $decision['sku'] . ' is not in the catalogue - rejected.',
                    ];
                }

                if (!isset($byKey[$key])) {
                    $written++;
                }
                $byKey[$key] = self::rowFrom($slug, $column, $value, $decision + ['source' => 'scan']);
            }
        }

        $rows = array_values($byKey);
        usort($rows, static fn (array $a, array $b): int => [$a['SLUG'], $a['COLUMN']] <=> [$b['SLUG'], $b['COLUMN']]);

        if (!self::write($rows)) {
            return ['ok' => false, 'written' => 0, 'kept' => 0, 'total' => 0, 'error' => 'Could not write missing-products.csv.'];
        }
        // The memoised map is the pre-write one; a caller reading back now must see the new file.
        self::$cache = null;

        return ['ok' => true, 'written' => $written, 'kept' => $kept, 'total' => count($rows)]
;
    }

    /**
     * @param array{sku:string,confidence:string,name:string,note:string,source?:string} $decision
     * @return array<string, string>
     */
    private static function rowFrom(string $slug, string $column, string $current, array $decision): array
    {
        return [
            'SLUG'         => $slug,
            'COLUMN'       => $column,
            'CURRENT'      => $current,
            'SKU'          => $decision['sku'],
            'CONFIDENCE'   => $decision['confidence'],
            'MATCHED_NAME' => $decision['name'],
            'NOTE'         => $decision['note'],
            'SOURCE'       => (string) ($decision['source'] ?? 'scan'),
        ];
    }

    /**
     * @param string|null $path the proposals' own file when null
     * @return list<array<string, string>>
     */
    private static function readRows(?string $path = null): array
    {
        $path ??= self::csvPath();
        if (!is_readable($path)) {
            return [];
        }
        $handle = fopen($path, 'r');
        if ($handle === false) {
            return [];
        }

        $header = fgetcsv($handle);
        if (!is_array($header)) {
            fclose($handle);

            return [];
        }
        $header = array_map(static fn ($h): string => strtoupper(trim((string) $h)), $header);

        $rows = [];
        while (($row = fgetcsv($handle)) !== false) {
            if (!is_array($row)) {
                continue;
            }
            $rows[] = array_combine($header, array_pad(array_slice($row, 0, count($header)), count($header), ''));
        }
        fclose($handle);

        return $rows;
    }

    /**
     * @param list<array<string, string>> $rows
     */
    private static function write(array $rows): bool
    {
        $path = self::csvPath();
        $tmp = $path . '.tmp';
        $handle = fopen($tmp, 'w');
        if ($handle === false) {
            return false;
        }

        fputcsv($handle, self::FIELDS);
        foreach ($rows as $row) {
            fputcsv($handle, array_map(static fn (string $f): string => (string) ($row[$f] ?? ''), self::FIELDS));
        }
        fclose($handle);

        // Swap in one move so a reader never sees a half-written file.
        return rename($tmp, $path);
    }
}
