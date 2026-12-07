<?php
/**
 * FC Admin — the Backups dialog of System Products, Store Products and Fence Styles: the Update
 * Products dialog chrome with its own data-fc-backups-* hooks, filled by components/backups-dialog.js.
 *
 * @var string $fcBackupsHint The line under the title: whose copies the list holds.
 */
?>
<div class="fc-desc-update fc-backups" data-fc-backups-modal hidden>
    <div class="fc-desc-update__backdrop" aria-hidden="true"></div>
    <section
        class="fc-desc-update__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fc-backups-title"
        tabindex="-1"
    >
        <button type="button" class="fencing-modal-close" data-fc-backups-close aria-label="Close"></button>
        <header class="fc-desc-update__header">
            <span class="fc-desc-update__icon" aria-hidden="true"><i class="fa-solid fa-clock-rotate-left"></i></span>
            <div>
                <h2 id="fc-backups-title">Backups</h2>
                <p><?php echo e($fcBackupsHint); ?></p>
            </div>
        </header>
        <div class="fc-desc-update__body">
            <p class="fc-backups__status" data-fc-backups-status role="status" aria-live="polite">Reading the folder…</p>

            <div class="fc-desc-update__changes" data-fc-backups-changes hidden>
                <p class="fc-desc-update__changes-head">
                    <span data-fc-backups-label>Backups</span>
                </p>
                <ul class="fc-desc-update__list fc-backups__list" data-fc-backups-list></ul>
            </div>

            <div class="fc-desc-update__error" data-fc-backups-error hidden role="alert"></div>
        </div>
        <footer class="fc-desc-update__footer">
            <button type="button" class="btn btn-sm btn-light fw-semibold" data-fc-backups-close>Close</button>
            <button type="button" class="btn btn-sm btn-orange fw-semibold" data-fc-backups-create>
                <i class="fa-solid fa-plus" aria-hidden="true"></i>
                <span>Back up now</span>
            </button>
        </footer>
    </section>
</div>
