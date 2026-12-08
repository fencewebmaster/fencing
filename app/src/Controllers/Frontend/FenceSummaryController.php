<?php

declare(strict_types=1);

namespace Fc\Admin\Controllers\Frontend;

use Fc\Admin\Models\PlannerPageModel;

/**
 * Fence Summary engine (/fence-summary): the planner's scripts with no planner, framed out of
 * sight by the admin's entry page so a saved quote's Fence Summary is the planner's own.
 *
 * Session-less, like /lookup and /versions, and it holds no quote: the admin page hands the
 * saved plan to the frame and reads the rows back. Never indexed.
 */
final class FenceSummaryController extends BaseFrontendController
{
    public function index(): void
    {
        header('X-Robots-Tag: noindex, nofollow');

        view('frontend.fence-summary.index', [
            'fences_script' => PlannerPageModel::fencesForScript($this->fences()),
        ]);
    }
}
