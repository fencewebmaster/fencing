<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

/**
 * Cached SKU / product indexes for wc-products-{GO|JG}.csv (store catalogue).
 */
final class WcProductSkuIndex
{
    /** Bump to invalidate previously written SKU index cache files. */
    private const CACHE_VERSION = 5;

    /**
     * @return list<string>
     */
    public static function skuSources(): array
    {
        return ['GO', 'JG'];
    }

    public static function csvPath(string $source): string
    {
        $source = strtoupper(trim($source));

        return dirname(__DIR__, 3) . '/writable/wc-products-' . $source . '.csv';
    }

    public static function cachePath(string $source): string
    {
        return CacheStorageService::cacheDir('products')
            . DIRECTORY_SEPARATOR . 'wc-products-' . strtoupper(trim($source)) . '-sku-index.json';
    }

    /**
     * Drop SKU index cache for one source (or all known sources when $source is empty).
     */
    public static function invalidate(string $source = ''): void
    {
        $sources = $source !== ''
            ? [strtoupper(trim($source))]
            : self::skuSources();

        foreach ($sources as $key) {
            if ($key === '') {
                continue;
            }
            @unlink(self::cachePath($key));
        }
    }

    /**
     * First image URL from a WC Images CSV cell (comma-separated URLs).
     */
    public static function firstImageUrl(string $images): string
    {
        $parts = preg_split('/\s*,\s*/', trim($images));
        if (!is_array($parts)) {
            return '';
        }
        foreach ($parts as $part) {
            $url = trim((string) $part);
            if ($url !== '' && preg_match('#^https?://#i', $url) === 1) {
                return $url;
            }
        }

        return '';
    }

    /**
     * @param array<string, mixed> $cached
     */
    public static function cacheIsValid(array $cached, int $mtime): bool
    {
        if ((int) ($cached['mtime'] ?? 0) !== $mtime) {
            return false;
        }
        if ((int) ($cached['version'] ?? 0) < self::CACHE_VERSION) {
            return false;
        }
        if (!is_array($cached['products'] ?? null)) {
            return false;
        }

        return true;
    }

    /**
     * Slug, colour and description are optional: a CSV written before the exporter carried those
     * columns still loads, it just leaves them empty.
     *
     * @param list<array{sku:string,name:string,image:string,slug?:string,colour?:string,description?:string}> $products
     * @return list<array{sku:string,name:string,image:string,slug:string,colour:string,description:string}>
     */
    public static function normalizeProductEntries(array $products): array
    {
        $out = [];
        $seen = [];
        foreach ($products as $row) {
            if (!is_array($row)) {
                continue;
            }
            $sku = trim((string) ($row['sku'] ?? ''));
            if ($sku === '' || isset($seen[$sku])) {
                continue;
            }
            $seen[$sku] = true;
            $out[] = [
                'sku' => $sku,
                'name' => html_entity_decode(
                    trim((string) ($row['name'] ?? '')),
                    ENT_QUOTES | ENT_HTML5,
                    'UTF-8'
                ),
                'image' => trim((string) ($row['image'] ?? '')),
                'slug' => trim((string) ($row['slug'] ?? '')),
                'colour' => trim((string) ($row['colour'] ?? '')),
                'description' => html_entity_decode(
                    trim((string) ($row['description'] ?? '')),
                    ENT_QUOTES | ENT_HTML5,
                    'UTF-8'
                ),
            ];
        }

        return $out;
    }

    /**
     * Build / load mtime-cached catalogue entries for one WC source.
     *
     * @return list<array{sku:string,name:string,image:string,slug:string,colour:string,description:string}>
     */
    public static function entriesForSource(string $source): array
    {
        $source = strtoupper(trim($source));
        if (!in_array($source, self::skuSources(), true)) {
            return [];
        }

        $path = self::csvPath($source);
        if (!is_readable($path) || !is_file($path)) {
            return [];
        }

        $mtime = (int) @filemtime($path);
        $cachePath = self::cachePath($source);
        if (is_readable($cachePath)) {
            $cached = json_decode((string) file_get_contents($cachePath), true);
            if (is_array($cached) && self::cacheIsValid($cached, $mtime)) {
                return self::normalizeProductEntries($cached['products']);
            }
        }

        $handle = fopen($path, 'rb');
        if ($handle === false) {
            return [];
        }

        $header = fgetcsv($handle);
        $skuIndex = 1;
        $nameIndex = 2;
        $imagesIndex = 3;
        // -1 until the header names them: these columns post-date the first exports, and a CSV
        // downloaded before them must still load.
        $slugIndex = -1;
        $colourIndex = -1;
        $descriptionIndex = -1;
        if (is_array($header)) {
            foreach ($header as $i => $col) {
                $key = strtoupper(trim((string) $col));
                if ($key === 'SKU') {
                    $skuIndex = (int) $i;
                } elseif ($key === 'NAME') {
                    $nameIndex = (int) $i;
                } elseif ($key === 'IMAGES') {
                    $imagesIndex = (int) $i;
                } elseif ($key === 'SLUG') {
                    $slugIndex = (int) $i;
                } elseif ($key === 'COLOUR' || $key === 'COLOR') {
                    $colourIndex = (int) $i;
                } elseif ($key === 'DESCRIPTION') {
                    $descriptionIndex = (int) $i;
                }
            }
        }

        $seen = [];
        $products = [];
        while (($row = fgetcsv($handle)) !== false) {
            if (!is_array($row)) {
                continue;
            }
            $sku = trim((string) ($row[$skuIndex] ?? ''));
            if ($sku === '' || isset($seen[$sku])) {
                continue;
            }
            $seen[$sku] = true;
            $products[] = [
                'sku' => $sku,
                'name' => html_entity_decode(
                    trim((string) ($row[$nameIndex] ?? '')),
                    ENT_QUOTES | ENT_HTML5,
                    'UTF-8'
                ),
                'image' => self::firstImageUrl((string) ($row[$imagesIndex] ?? '')),
                // A variation's row carries its parent's slug, so the link lands on the product page.
                'slug' => $slugIndex < 0 ? '' : trim((string) ($row[$slugIndex] ?? '')),
                'colour' => $colourIndex < 0 ? '' : trim((string) ($row[$colourIndex] ?? '')),
                'description' => $descriptionIndex < 0
                    ? ''
                    : html_entity_decode(
                        trim((string) ($row[$descriptionIndex] ?? '')),
                        ENT_QUOTES | ENT_HTML5,
                        'UTF-8'
                    ),
            ];
        }
        fclose($handle);

        $payload = json_encode(
            [
                'version' => self::CACHE_VERSION,
                'mtime' => $mtime,
                'products' => $products,
                'skus' => array_column($products, 'sku'),
            ],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        );
        if ($payload !== false) {
            $dir = dirname($cachePath);
            if (!is_dir($dir)) {
                @mkdir($dir, 0755, true);
            }
            @file_put_contents($cachePath, $payload, LOCK_EX);
        }

        return $products;
    }

    /**
     * Union of catalogue entries across GO + JG (first SKU wins).
     *
     * @return list<array{sku:string,name:string,image:string,slug:string,colour:string,description:string}>
     */
    public static function catalogueUnion(): array
    {
        $seen = [];
        $products = [];
        foreach (self::skuSources() as $source) {
            foreach (self::entriesForSource($source) as $row) {
                $sku = $row['sku'];
                if ($sku === '' || isset($seen[$sku])) {
                    continue;
                }
                $seen[$sku] = true;
                $products[] = $row;
            }
        }

        return $products;
    }

    /**
     * Union of SKUs across GO + JG catalogues.
     *
     * @return list<string>
     */
    public static function skuUnion(): array
    {
        return array_column(self::catalogueUnion(), 'sku');
    }

    /**
     * Union of SKUs as a keyed lookup, for `isset($lookup[$sku])` membership tests.
     * skuUnion() is a plain list, so indexing it by SKU never matches.
     *
     * @return array<string, true>
     */
    public static function skuLookup(): array
    {
        return array_fill_keys(self::skuUnion(), true);
    }

    /**
     * The SKUs of skuLookup() that the store's own lookup does not find. The saved list keeps Private and draft
     * products and outlives a removed one, so the Product SKUs page read those as found while the quick view
     * answered "Not found in the store." None when the store cannot be read: readers then go by the list alone.
     *
     * @param array<string, true> $skuSet skuLookup()
     * @return array<string, true> keyed as the list writes each SKU
     */
    public static function notInStore(array $skuSet): array
    {
        if ($skuSet === []) {
            return [];
        }
        try {
            if (empty(ProductLookupQueryService::boot()['ok'])) {
                return [];
            }
            $published = ProductLookupQueryService::publishedSkus();
        } catch (\Throwable $e) {
            error_log('FC WcProductSkuIndex::notInStore: ' . $e->getMessage());
            return [];
        }

        $notInStore = [];
        foreach (array_keys($skuSet) as $sku) {
            if (!isset($published[strtoupper((string) $sku)])) {
                $notInStore[$sku] = true;
            }
        }

        return $notInStore;
    }

    /**
     * skuLookup() less notInStore(): the SKUs that count as found on the System Products and Product SKUs
     * pages, and the only ones Scan and Deep Scan answer a gap with.
     *
     * @return array<string, true>
     */
    public static function inStoreLookup(): array
    {
        $skuSet = self::skuLookup();

        return array_diff_key($skuSet, self::notInStore($skuSet));
    }

    /**
     * The browser's copy of the catalogue. Colour and description stay server-side: the client
     * uses neither, and 2,800 descriptions would add megabytes to a payload every admin page
     * that touches a SKU field downloads.
     *
     * The slug is the exception: the Product SKUs details modal links each colour to its store page.
     *
     * @return array{ok:bool,skus:list<string>,products:list<array{sku:string,name:string,image:string,slug:string}>,notInStore:list<string>}
     */
    public static function indexPayload(): array
    {
        $products = array_map(
            static fn (array $row): array => [
                'sku' => $row['sku'],
                'name' => $row['name'],
                'image' => $row['image'],
                'slug' => $row['slug'],
            ],
            self::catalogueUnion()
        );

        $skus = array_column($products, 'sku');

        return [
            'ok' => true,
            'skus' => $skus,
            'products' => $products,
            // Of those, the ones the store's own lookup does not find: both products pages count them as missing.
            'notInStore' => array_map('strval', array_keys(self::notInStore(array_fill_keys($skus, true)))),
        ];
    }
}
