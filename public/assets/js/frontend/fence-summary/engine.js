/**
 * Fence Summary engine (/fence-summary) — a saved quote's plan in, the planner's own summary rows out.
 * Framed, out of sight, by the admin's entry page (admin/entries/detail-summary.js), which calls build().
 */
(function(global) {
    'use strict';

    // The restore the project plan page runs on load (p2.js fcHydrateProjectPlanLocalStorageFromSession): edit in pairs.
    function restorePlan(plan) {
        localStorage.clear();

        var items = fcNormalizePlannerFencePayload(fcParsePlannerFenceDataJson(plan.fences));
        items.forEach(function(item) {
            var row = item && item.form && item.form[0];
            if (!row || row.tab === undefined || row.tab === null) {
                return;
            }
            row.tab = row.tab - 1;
            fcNormalizePlannerTabRow0(row);
            localStorage.setItem('custom_fence-' + row.tab, JSON.stringify(item.form));
            if (item.settings && row.style) {
                localStorage.setItem('custom_fence-' + row.tab + '-' + row.style, JSON.stringify(item.settings));
            }
        });

        // A Slat section's post count is read from its saved cart.
        fcHydratePlannerCartItemsLocalStorage(plan.cartItems);

        var count = parseInt(plan.sectionCount, 10) || items.length || 1;
        localStorage.setItem('custom_fence-section', String(count));

        // Slat Infill's reference-only row reads its picks from project-plans; the admin sends that part alone.
        if (Array.isArray(plan.postFinish) && plan.postFinish.length) {
            localStorage.setItem('project-plans', JSON.stringify({ post_finish: plan.postFinish }));
        }

        return count;
    }

    function build(plan) {
        if (!global.fcFenceSummaryStorageReady) {
            return { ok: false, sections: [] };
        }
        return { ok: true, sections: fcBuildPlannerSummarySections(restorePlan(plan || {})) };
    }

    global.fcFenceSummaryEngine = { build: build };
})(window);
