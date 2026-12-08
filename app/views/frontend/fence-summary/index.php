<?php
/**
 * Fence Summary engine (/fence-summary).
 *
 * Rendered by Controllers\Frontend\FenceSummaryController. A page with nothing to see: the planner's
 * calculating scripts, in the planner's own order, for the admin entry page that frames it.
 *
 * @var array $fences_script $fences as JS `fc_data` (PlannerPageModel::fencesForScript()).
 */

use Fc\Admin\Settings\SeoSettings;
?>
<!DOCTYPE html>
<html lang="<?php echo e(SeoSettings::language()); ?>">
    <head>
        <meta charset="UTF-8">
        <meta name="robots" content="noindex, nofollow">
        <title>Fence Summary</title>
        <?php /* Ahead of every other script: they all keep the plan in localStorage, and this page's is its own. */ ?>
        <script src="<?php echo asset('public/assets/js/frontend/fence-summary/storage.js'); ?>"></script>
        <script src="<?php echo asset('public/assets/js/vendor/jquery-3.7.1.min.js'); ?>"></script>
    </head>
    <body>

        <script type="text/javascript">
        var fc_data       = <?php echo json_encode($fences_script); ?>;
        var fc_fence_info = {};
        var planner_id    = '';
        </script>

        <?php /* The planner's chain (partials/footer.php) less the scripts that draw and bind its page. */ ?>
        <script defer src="<?php echo asset('public/assets/js/frontend/core/helpers.js'); ?>"></script>
        <script defer src="<?php echo asset('public/assets/js/frontend/core/main.js'); ?>"></script>
        <script defer src="<?php echo asset('public/assets/js/frontend/core/functions.js'); ?>"></script>
        <script defer src="<?php echo asset('public/assets/js/frontend/fences/calc/calc.js'); ?>"></script>

        <?php include view_path('frontend.partials.fence-scripts'); ?>

        <script defer src="<?php echo asset('public/assets/js/frontend/shared/cart-items.js'); ?>"></script>
        <script defer src="<?php echo asset('public/assets/js/frontend/shared/fc-planner-summary.js'); ?>"></script>
        <script defer src="<?php echo asset('public/assets/js/frontend/fence-summary/engine.js'); ?>"></script>

    </body>
</html>
