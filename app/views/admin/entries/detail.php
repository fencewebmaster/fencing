<?php
/**
 * FC Admin — Single entry detail (server-rendered).
 *
 * Read-only template: PlannerEntryPresenter::detailViewData() guarantees the
 * 'item' key (null when the entry is missing — the body branches on that).
 * Escaping via the global e()/cell() helpers; the layout gates rendering.
 *
 * @var array<string, mixed> $fcEntriesDetailPage
 */

$page = $fcEntriesDetailPage;
$item = $page['item'];
?>
<div class="fc-entries-detail-page">
    <header class="fc-entries-detail-page__header">
        <div class="fc-entries-detail-page__heading">
            <a class="btn btn-sm btn-light fc-entries-detail-page__back" href="<?php echo e((string) ($page['list_url'] ?? '')); ?>">
                <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
                Back to planner entries
            </a>
            <?php if (is_array($item)) : ?>
            <div class="fc-entries-detail-page__title-row">
                <h2 class="fc-entries-detail-page__title"><?php echo e((string) ($page['header_title'] ?? '')); ?></h2>
                <?php if (($page['header_status_label'] ?? '') !== '') : ?>
                <span class="<?php echo e((string) ($page['header_status_class'] ?? '')); ?>"><?php echo e((string) ($page['header_status_label'] ?? '')); ?></span>
                <?php endif; ?>
            </div>
            <?php if (($page['header_meta'] ?? '') !== '') : ?>
            <p class="fc-entries-detail-page__meta"><?php echo e((string) ($page['header_meta'] ?? '')); ?></p>
            <?php endif; ?>
            <?php endif; ?>
        </div>
        <?php if (is_array($item)) : ?>
        <div class="fc-entries-detail-page__actions">
            <div
                class="fc-entries-toolbar-menu"
                data-fc-entries-detail-menu
                data-fc-entries-api="<?php echo e((string) ($page['api_url'] ?? 'api.php?module=entries')); ?>"
                data-fc-entries-csrf="<?php echo e((string) ($page['csrf'] ?? '')); ?>"
                data-fc-entry-id="<?php echo (int) ($page['entry_id'] ?? 0); ?>"
            >
                <button
                    type="button"
                    class="btn btn-sm btn-dark fc-entries-toolbar-menu__toggle"
                    data-fc-entries-detail-menu-toggle
                    aria-haspopup="true"
                    aria-expanded="false"
                    aria-label="Actions"
                    title="Actions"
                >
                    <span>Actions</span>
                    <span class="btn-caret" aria-hidden="true"><i class="fa-solid fa-chevron-down fc-products-download-dropdown__caret"></i></span>
                </button>
                <div class="fc-entries-toolbar-menu__panel fc-admin-menu__panel" data-fc-entries-detail-menu-panel hidden>
                    <div class="fc-admin-menu__head">
                        <span class="fc-admin-menu__head-title">Entry actions</span>
                        <?php if (!empty($page['can_send_pre_planner'])) : ?>
                        <span class="fc-admin-menu__head-hint">Sends to the <?php echo e((string) ($page['webhook_mode_label'] ?? 'Live')); ?> webhook — a real send either way</span>
                        <?php endif; ?>
                    </div>
                    <div class="fc-admin-menu__group">
                        <a
                            class="fc-entries-toolbar-menu__item fc-admin-menu__option"
                            href="<?php echo e((string) ($page['planner_url'] ?? '#')); ?>"
                            target="_blank"
                            rel="noopener noreferrer"
                            data-fc-entries-open-planner
                        >
                            <span class="fc-admin-menu__option-icon" aria-hidden="true"><i class="fa-solid fa-compass-drafting"></i></span>
                            <span class="fc-admin-menu__option-text">
                                <span class="fc-admin-menu__option-label">Open planner</span>
                                <span class="fc-admin-menu__option-meta">Loads this quote in a new tab</span>
                            </span>
                        </a>
                        <?php if (!empty($page['can_send_pre_planner'])) : ?>
                        <button
                            type="button"
                            class="fc-entries-toolbar-menu__item fc-admin-menu__option"
                            data-fc-entries-send-pre-planner
                            data-fc-planner-id="<?php echo e((string) ($page['planner_id'] ?? '')); ?>"
                            data-fc-webhook-mode="<?php echo e((string) ($page['webhook_mode_label'] ?? 'Live')); ?>"
                            data-fc-webhook-sent-at="<?php echo e((string) ($page['webhook_sent_label'] ?? '')); ?>"
                        >
                            <span class="fc-admin-menu__option-icon" aria-hidden="true"><i class="fa-solid fa-paper-plane"></i></span>
                            <span class="fc-admin-menu__option-text">
                                <span class="fc-admin-menu__option-label">Send Pre-Planner Submission</span>
                                <span class="fc-admin-menu__option-meta"><?php
                                    $fcWebhookSent = (string) ($page['webhook_sent_label'] ?? '');
                                    echo $fcWebhookSent !== ''
                                        ? 'Last sent ' . e($fcWebhookSent)
                                        : 'Not sent yet';
                                ?></span>
                            </span>
                        </button>
                        <?php endif; ?>
                    </div>
                </div>
            </div>
        </div>
        <?php endif; ?>
    </header>

    <?php if (($page['error'] ?? '') !== '') : ?>
    <div class="fc-entries-error">
        <p class="fc-entries-error__title">Could not load entry</p>
        <p><?php echo e((string) $page['error']); ?></p>
    </div>
    <?php elseif (is_array($item)) : ?>
    <div class="fc-entries-detail-page__body">
        <div class="fc-entries-detail-page__grid">
            <section class="fc-entries-detail-panel fc-entries-detail-panel--entry" data-fc-entries-detail-panel="planner">
                <header class="fc-entries-detail-panel__head fc-entries-detail-panel__head--copyable">
                    <div class="fc-entries-detail-panel__head-text">
                        <h3 class="fc-entries-detail-panel__title">Planner details</h3>
                        <p class="fc-entries-detail-panel__subtitle">Contact, project, and quote information</p>
                    </div>
                    <button
                        type="button"
                        class="btn btn-sm btn-light fc-entries-detail-copy fc-entries-detail-copy--all"
                        data-fc-copy-text="<?php echo e((string) ($page['copy_all_text'] ?? '')); ?>"
                        data-fc-copy-all
                        aria-label="Copy all planner details"
                        title="Copy all details"
                    >
                        <i class="fa-regular fa-copy" aria-hidden="true"></i>
                    </button>
                </header>
                <div class="fc-entries-detail-panel__body">
                <div class="fc-entries-modal__meta fc-entries-modal__meta--detail">
                    <?php foreach ($page['detail_groups'] as $detailGroup) : ?>
                    <section class="fc-entries-detail-group">
                        <h4 class="fc-entries-detail-group__label"><?php echo e((string) ($detailGroup['label'] ?? '')); ?></h4>
                    <?php foreach ($detailGroup['rows'] as $detailRow) : ?>
                    <div class="fc-entries-modal__row fc-entries-detail-copy-row" data-fc-entries-detail-row="<?php echo e((string) ($detailRow['key'] ?? '')); ?>">
                        <div class="fc-entries-modal__label"><?php echo e((string) ($detailRow['label'] ?? '')); ?></div>
                        <div class="fc-entries-modal__value-wrap">
                            <div class="fc-entries-modal__value<?php echo e((string) ($detailRow['value_class'] ?? '')); ?>">
                            <?php if (($detailRow['link_type'] ?? '') === 'planner_id' && ($detailRow['display'] ?? '') !== '—') : ?>
                            <a href="<?php echo e((string) ($detailRow['planner_url'] ?? '')); ?>" target="_blank" rel="noopener noreferrer"><?php echo cell($detailRow['display'] ?? ''); ?></a>
                            <?php elseif (($detailRow['link_type'] ?? '') === 'site_url' && ($detailRow['display'] ?? '') !== '—') : ?>
                            <a href="<?php echo e((string) ($detailRow['display'] ?? '')); ?>" target="_blank" rel="noopener noreferrer"><?php echo cell($detailRow['display'] ?? ''); ?></a>
                            <?php elseif (($detailRow['link_type'] ?? '') === 'email' && ($detailRow['display'] ?? '') !== '—') : ?>
                            <a href="mailto:<?php echo e((string) ($detailRow['display'] ?? '')); ?>"><?php echo cell($detailRow['display'] ?? ''); ?></a>
                            <?php elseif (($detailRow['link_type'] ?? '') === 'mobile' && ($detailRow['tel_url'] ?? '') !== '') : ?>
                            <a href="<?php echo e((string) ($detailRow['tel_url'] ?? '')); ?>"><?php echo cell($detailRow['display'] ?? ''); ?></a>
                            <?php elseif (($detailRow['link_type'] ?? '') === 'ip_address' && ($detailRow['ipinfo_url'] ?? '') !== '') : ?>
                            <a href="<?php echo e((string) ($detailRow['ipinfo_url'] ?? '')); ?>" target="_blank" rel="noopener noreferrer"><?php echo cell($detailRow['display'] ?? ''); ?></a>
                            <?php elseif (($detailRow['link_type'] ?? '') === 'status' && ($detailRow['display'] ?? '') !== '—') : ?>
                            <span class="<?php echo e((string) ($detailRow['status_class'] ?? '')); ?>"><?php echo cell($detailRow['display'] ?? ''); ?></span>
                            <?php elseif (($detailRow['key'] ?? '') === 'device' && ($detailRow['display'] ?? '') !== '—') : ?>
                            <span class="fc-entries-device">
                                <i class="<?php echo e((string) ($detailRow['device_icon'] ?? 'fa-solid fa-circle-question')); ?>" aria-hidden="true"></i>
                                <span><?php echo cell($detailRow['display'] ?? ''); ?></span>
                            </span>
                            <?php elseif (($detailRow['key'] ?? '') === 'fence_type' && !empty($detailRow['display_items']) && is_array($detailRow['display_items'])) : ?>
                            <span class="fc-entries-fence-types">
                                <?php foreach ($detailRow['display_items'] as $fenceLine) : ?>
                                <span class="fc-entries-fence-types__item"><?php echo cell($fenceLine); ?></span>
                                <?php endforeach; ?>
                            </span>
                            <?php elseif (!empty($detailRow['display_items']) && is_array($detailRow['display_items'])) : ?>
                            <ul class="fc-entries-detail-extra-list mb-0">
                                <?php foreach ($detailRow['display_items'] as $extraItem) : ?>
                                <li><?php echo cell($extraItem); ?></li>
                                <?php endforeach; ?>
                            </ul>
                            <?php else : ?>
                            <?php echo cell($detailRow['display'] ?? ''); ?>
                            <?php endif; ?>
                            </div>
                            <button
                                type="button"
                                class="btn btn-sm btn-light fc-entries-detail-copy"
                                data-fc-copy-text="<?php echo e((string) ($detailRow['copy'] ?? '')); ?>"
                                aria-label="<?php echo e('Copy ' . ($detailRow['label'] ?? '')); ?>"
                                title="Copy"
                            >
                                <i class="fa-regular fa-copy" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                    <?php endforeach; ?>
                    </section>
                    <?php endforeach; ?>
                </div>
                </div>
            </section>

            <section class="fc-entries-detail-panel fc-entries-detail-panel--cart" data-fc-entries-detail-tabs>
                <header class="fc-entries-detail-panel__head fc-entries-detail-panel__head--tabs">
                    <div class="fc-entries-detail-panel__head-text" data-fc-entries-tab-head="cart">
                        <h3 class="fc-entries-detail-panel__title">Cart items</h3>
                        <p class="fc-entries-detail-panel__subtitle"><?php echo e((string) ($page['cart_subtitle'] ?? '')); ?></p>
                    </div>
                    <div class="fc-entries-detail-panel__head-text" data-fc-entries-tab-head="summary" hidden>
                        <h3 class="fc-entries-detail-panel__title">Fence Summary</h3>
                        <p class="fc-entries-detail-panel__subtitle"><?php echo e((string) ($page['summary_subtitle'] ?? '')); ?></p>
                    </div>
                    <div class="btn-group fc-entries-detail-tabs" role="tablist" aria-label="Quote views">
                        <button
                            type="button"
                            role="tab"
                            id="fc-entries-tab-cart"
                            class="btn btn-sm btn-light is-active"
                            data-fc-entries-tab="cart"
                            aria-selected="true"
                            aria-controls="fc-entries-pane-cart"
                        >Cart items</button>
                        <button
                            type="button"
                            role="tab"
                            id="fc-entries-tab-summary"
                            class="btn btn-sm btn-light"
                            data-fc-entries-tab="summary"
                            aria-selected="false"
                            aria-controls="fc-entries-pane-summary"
                            tabindex="-1"
                        >Fence Summary</button>
                    </div>
                </header>

                <div class="fc-entries-detail-pane" id="fc-entries-pane-cart" role="tabpanel" aria-labelledby="fc-entries-tab-cart" data-fc-entries-pane="cart">
                <div class="fc-entries-detail-panel__body fc-entries-detail-panel__body--flush fc-entries-detail-panel__body--cart">
                <div class="fc-entries-detail-panel__cart-main" data-fc-lazy-root>
                <?php if (empty($page['has_cart_items'])) : ?>
                <div class="fc-entries-detail-page__cart-empty">
                    <i class="fa-solid fa-box-open fc-entries-detail-page__cart-empty-icon" aria-hidden="true"></i>
                    <p class="fc-entries-detail-page__cart-empty-title">No cart items</p>
                    <p class="fc-entries-detail-page__cart-empty-text">This planner does not have any saved cart lines yet.</p>
                </div>
                <?php else : ?>
                <div
                    class="fc-entries-cart-filters"
                    data-fc-entries-cart-filters
                    data-fc-cart-total-lines="<?php echo (int) ($page['cart_item_count'] ?? 0); ?>"
                    data-fc-cart-total-units="<?php echo (int) ($page['cart_total_qty'] ?? 0); ?>"
                >
                    <label class="fc-entries-cart-filters__search-wrap">
                        <i class="fa-solid fa-magnifying-glass fc-entries-cart-filters__search-icon" aria-hidden="true"></i>
                        <input
                            type="search"
                            class="fc-entries-cart-filters__search"
                            data-fc-cart-search
                            placeholder="Search products…"
                            autocomplete="off"
                            spellcheck="false"
                        >
                    </label>
                    <?php if (($page['cart_fence_options'] ?? []) !== []) : ?>
                    <div
                        class="fc-entries-fence-dropdown fc-entries-cart-filters__fence"
                        data-fc-entries-fence-dropdown
                        data-fc-entries-fence-default-label="All fence styles"
                    >
                        <button
                            type="button"
                            class="fc-entries-page__filter fc-entries-fence-dropdown__toggle"
                            id="fc-entries-cart-fence-toggle"
                            aria-haspopup="listbox"
                            aria-expanded="false"
                            aria-controls="fc-entries-cart-fence-panel"
                        >
                            <span class="fc-entries-fence-dropdown__label" data-fc-entries-fence-label>All fence styles</span>
                            <i class="fa-solid fa-chevron-down fc-entries-fence-dropdown__caret" aria-hidden="true"></i>
                        </button>
                        <div
                            class="fc-entries-fence-dropdown__panel"
                            id="fc-entries-cart-fence-panel"
                            role="listbox"
                            aria-labelledby="fc-entries-cart-fence-toggle"
                            hidden
                        >
                            <div class="fc-entries-fence-dropdown__options">
                                <?php foreach ($page['cart_fence_options'] as $fenceOption) : ?>
                                <label class="fc-entries-fence-dropdown__option" role="option" aria-selected="false">
                                    <input
                                        type="checkbox"
                                        value="<?php echo e((string) ($fenceOption['slug'] ?? '')); ?>"
                                        data-fc-entries-fence-checkbox
                                    >
                                    <span><?php echo e((string) ($fenceOption['name'] ?? '')); ?></span>
                                    <span class="fc-entries-fence-dropdown__count"><?php echo (int) ($fenceOption['count'] ?? 0); ?></span>
                                </label>
                                <?php endforeach; ?>
                            </div>
                            <div class="fc-entries-fence-dropdown__footer">
                                <button type="button" class="btn btn-sm btn-light" data-fc-entries-fence-clear>
                                    <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                                    Clear selection
                                </button>
                            </div>
                        </div>
                    </div>
                    <?php endif; ?>
                    <button
                        type="button"
                        class="btn btn-sm btn-light fc-entries-cart-filters__clear"
                        data-fc-cart-clear
                        disabled
                    >
                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                        Clear
                    </button>
                </div>
                <div class="fc-entries-cart-table-wrap">
                    <table class="fc-entries-cart-table">
                        <thead>
                            <tr>
                                <th scope="col" class="fc-entries-cart-table__th-image"><span class="screen-reader-text">Image</span></th>
                                <th scope="col" class="fc-entries-cart-table__th-qty">Qty</th>
                                <th scope="col">Product</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($page['cart_rows'] as $cartRow) : ?>
                            <tr
                                class="fc-entries-cart-table__row<?php echo e((string) ($cartRow['row_class'] ?? '')); ?>"
                                data-fc-cart-row
                                data-fc-cart-search="<?php echo e((string) ($cartRow['search_haystack'] ?? '')); ?>"
                                data-fc-cart-fence="<?php echo e((string) ($cartRow['fence_slug'] ?? '')); ?>"
                                data-fc-cart-qty="<?php echo (int) ($cartRow['row_qty'] ?? 0); ?>"
                            >
                                <td class="fc-entries-cart-table__image">
                                    <div class="fc-entries-cart-table__image-fill">
                                    <?php if (($cartRow['image_url'] ?? '') !== '') : ?>
                                    <button
                                        type="button"
                                        class="fc-entries-cart-table__thumb-btn"
                                        data-fc-cart-gallery-open
                                        data-fc-cart-gallery-url="<?php echo e((string) ($cartRow['image_url'] ?? '')); ?>"
                                        data-fc-cart-gallery-caption="<?php echo e((string) ($cartRow['gallery_caption'] ?? '')); ?>"
                                        aria-label="View image: <?php echo e((string) ($cartRow['gallery_caption'] ?? '')); ?>"
                                    >
                                        <img alt="" class="fc-entries-cart-table__thumb fc-lazy" data-fc-lazy data-fc-lazy-src="<?php echo e((string) ($cartRow['image_url'] ?? '')); ?>" decoding="async">
                                        <span class="fc-entries-cart-table__thumb-overlay" aria-hidden="true">
                                            <i class="fa-solid fa-magnifying-glass-plus"></i>
                                        </span>
                                    </button>
                                    <?php else : ?>
                                    <span class="fc-entries-cart-table__thumb-placeholder" aria-hidden="true">
                                        <i class="fa-solid fa-image"></i>
                                    </span>
                                    <?php endif; ?>
                                    </div>
                                </td>
                                <td class="fc-entries-cart-table__qty">
                                    <div class="fc-entries-cart-table__qty-cell">
                                        <?php if (!empty($cartRow['is_optional'])) : ?>
                                        <span class="fc-entries-cart-table__qty-value fc-entries-cart-table__qty-value--muted">—</span>
                                        <span class="fc-entries-cart-table__qty-note"><?php echo (int) ($cartRow['optional_qty'] ?? 0); ?> if added</span>
                                        <?php else : ?>
                                        <span class="fc-entries-cart-table__qty-value"><?php echo (int) ($cartRow['row_qty'] ?? 0); ?></span>
                                        <?php endif; ?>
                                    </div>
                                </td>
                                <td class="fc-entries-cart-table__desc">
                                    <div class="fc-entries-cart-table__name-row">
                                        <div class="fc-entries-cart-table__name"><?php echo cell($cartRow['name'] ?? ''); ?></div>
                                        <?php if (!empty($cartRow['is_optional'])) : ?>
                                        <span class="fc-entries-cart-table__badge">Optional</span>
                                        <?php endif; ?>
                                    </div>
                                    <?php if (($cartRow['sku'] ?? '') !== '') : ?>
                                    <div class="fc-entries-cart-table__sku"><?php echo cell($cartRow['sku'] ?? ''); ?></div>
                                    <?php endif; ?>
                                    <?php if (($cartRow['fence_label'] ?? '') !== '' && ($cartRow['fence_slug'] ?? '') !== '') : ?>
                                    <button
                                        type="button"
                                        class="fc-entries-cart-table__fence fc-entries-cart-table__fence--btn"
                                        data-fc-cart-fence-chip="<?php echo e((string) ($cartRow['fence_slug'] ?? '')); ?>"
                                        title="Filter by <?php echo e((string) ($cartRow['fence_label'] ?? '')); ?>"
                                        aria-pressed="false"
                                    ><?php echo e((string) ($cartRow['fence_label'] ?? '')); ?></button>
                                    <?php elseif (($cartRow['fence_label'] ?? '') !== '') : ?>
                                    <span class="fc-entries-cart-table__fence"><?php echo e((string) ($cartRow['fence_label'] ?? '')); ?></span>
                                    <?php endif; ?>
                                    <?php if (($cartRow['note'] ?? '') !== '') : ?>
                                    <div class="fc-entries-cart-table__note"><?php echo e((string) ($cartRow['note'] ?? '')); ?></div>
                                    <?php endif; ?>
                                </td>
                            </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
                <div class="fc-entries-cart-table__no-results" data-fc-cart-no-results hidden>
                    <i class="fa-solid fa-filter fc-entries-cart-table__no-results-icon" aria-hidden="true"></i>
                    <p>No cart items match your search or fence style filters.</p>
                </div>
                <?php endif; ?>
                </div>
                </div>
                <footer class="fc-entries-detail-panel__foot">
                    <span data-fc-cart-footer-lines><?php echo e((string) ($page['cart_lines_label'] ?? '')); ?></span>
                    <span class="fc-entries-detail-panel__foot-total" data-fc-cart-footer-units><?php echo e((string) ($page['cart_units_label'] ?? '')); ?></span>
                </footer>
                </div>

                <div class="fc-entries-detail-pane" id="fc-entries-pane-summary" role="tabpanel" aria-labelledby="fc-entries-tab-summary" data-fc-entries-pane="summary" hidden>
                <?php if (empty($page['has_summary_plan'])) : ?>
                <div class="fc-entries-detail-page__cart-empty">
                    <i class="fa-solid fa-ruler-combined fc-entries-detail-page__cart-empty-icon" aria-hidden="true"></i>
                    <p class="fc-entries-detail-page__cart-empty-title">No fence sections</p>
                    <p class="fc-entries-detail-page__cart-empty-text">This planner does not have a saved fence plan yet.</p>
                </div>
                <?php else : ?>
                <?php /* The saved plan, for entries/detail-summary.js: the planner's own scripts read it on the engine page. */ ?>
                <script type="application/json" id="fc-entries-summary-bootstrap"><?php echo $page['summary_bootstrap_json']; ?></script>
                <div
                    class="fc-entries-detail-panel__body fc-entries-summary"
                    data-fc-entries-summary
                    data-fc-summary-engine="<?php echo e((string) ($page['summary_engine_url'] ?? '')); ?>"
                >
                    <div class="fc-entries-detail-page__cart-empty" data-fc-summary-loading role="status">
                        <i class="fa-solid fa-spinner fa-spin fc-entries-detail-page__cart-empty-icon" aria-hidden="true"></i>
                        <p class="fc-entries-detail-page__cart-empty-title">Reading the saved plan…</p>
                    </div>
                    <div class="fc-entries-detail-page__cart-empty" data-fc-summary-error role="alert" hidden>
                        <i class="fa-solid fa-triangle-exclamation fc-entries-detail-page__cart-empty-icon" aria-hidden="true"></i>
                        <p class="fc-entries-detail-page__cart-empty-title">Fence Summary not available</p>
                        <p class="fc-entries-detail-page__cart-empty-text">The saved plan could not be read. Open planner, under Actions, loads the quote itself.</p>
                        <button type="button" class="btn btn-sm btn-light fc-entries-summary__retry" data-fc-summary-retry>Try again</button>
                    </div>
                    <div class="fc-entries-modal__meta fc-entries-modal__meta--detail" data-fc-summary-sections hidden></div>
                </div>
                <?php endif; ?>
                </div>
            </section>
        </div>
    </div>
    <?php endif; ?>
</div>
