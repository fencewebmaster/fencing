<?php

declare(strict_types=1);

namespace Fc\Admin\Services;

/**
 * GO's Slat fence heights: every height the CTS - Quickscreen sheet of its cut-to-size order form (V9.03) offers in its
 * Height dropdown. The list behind the Slat style's `fence_heights_mm` setting, read by the Fence Styles editor's "Load
 * GO's heights".
 */
final class SlatHeightListService
{
    /** The setting in the fence file: [slat size][gap][number of slats] => height in mm. */
    public const SETTING_KEY = 'fence_heights_mm';

    /** The style whose lists the Slat gate reads, and Slat Infill too wherever it has no list of its own. */
    public const OWNER_SLUG = 'slat';

    /**
     * Styles that may hold the setting. Slat Infill's own list for a slat size and gap comes before Slat's, as the
     * planner reads them (SlatFence.slatHeightListSlugs in fences/calc/slat_fence.js).
     */
    public const STYLE_SLUGS = ['slat', 'slat_fence_infill'];

    /** Tenths of a mm, so every height is exact: a 65 slat is designed at 65.3 and a 90 at 90.3. */
    private const WIDTHS = [65 => 653, 90 => 903];

    /** The sheet's Slat Spacing dropdown (Tables!W6:W12), in mm. */
    private const GAPS = [0, 5, 9, 12, 15, 20, 30];

    /**
     * Every gap from the Quickscreen sheet (asked for 30 Nov 2026). Gaps 0, 5, 9 and 20 came from GO's Xpress sheet
     * before, 2 to 75mm taller; the planner still reads a height saved off those lists as GO's Xpress screen.
     *
     * @return array<int, array<int, array<int, int>>> [slat size][gap][slats] => mm
     */
    public static function goHeights(): array
    {
        $heights = [];
        foreach (self::WIDTHS as $size => $width) {
            foreach (self::GAPS as $gap) {
                $heights[$size][$gap] = self::quickscreen($width, $gap * 10);
            }
        }

        return $heights;
    }

    /**
     * GO's Quickscreen sheet (QSHS!Z51): ROUND(N x (width + gap) - gap + one 3 cap), from 3 slats up to the 5800 side
     * frame.
     *
     * @return array<int, int> slats => height
     */
    private static function quickscreen(int $width, int $gap): array
    {
        $pitch = $width + $gap;
        $heights = [];
        for ($slats = 3, $most = intdiv(58000 + $gap, $pitch); $slats <= $most; $slats++) {
            $heights[$slats] = intdiv($slats * $pitch - $gap + 30 + 5, 10);
        }

        return $heights;
    }
}
