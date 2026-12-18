/**
 * FC Admin — Product SKUs (route products/product-skus).
 *
 * The server renders every row and its colour SKU fields; this file only enhances them:
 * catalogue status ticks, thumbnails, a suggestions popover and a per-row save. SKU semantics
 * (missing / OFF / found / not found in the store, and the suggestion matcher) come from
 * FcAdminSkuFields, exported by products/store-products.js, so the two pages cannot drift apart.
 */
(function (global) {
    'use strict';

    var API_UPDATE = fcApiUrl('products', 'action=update-store-product');
    var API_SCAN = fcApiUrl('products', 'action=scan-missing-skus');
    var API_DEEP_SCAN = fcApiUrl('products', 'action=deep-scan-missing-skus');
    var API_CLEAR = fcApiUrl('products', 'action=clear-missing-skus');
    var SKU = global.FcAdminSkuFields || null;
    var escapeHtml = global.FC.util.escapeHtml;

    var csrf = '';
    // Deep Scan leads, keyed "slug|COLUMN". Advisory, so they live here and never touch an input.
    var deepSuggestions = {};
    var canEdit = false;
    var pageRoot = null;
    var openSuggestWrap = null;
    var openSuggestMatches = [];
    var openSuggestSeed = '';
    var docClickBound = false;

    var copyFieldButton = new global.FC.components.CopyFieldButton({
        dataAttr: 'data-fc-sp-copy-for',
        onCopied: function () {
            var T = global.FcAdminToast;
            if (T) {
                T.success('Copied to clipboard');
            }
        }
    });

    class MissingSkuPage extends global.FC.PageController {
        hydrate(container) {
            hydrateFromServer(container);
        }

        destroy() {
            closeDetails();
            closeSuggest();
            closeActionsMenu();
            if (SKU && typeof SKU.closeGallery === 'function') {
                SKU.closeGallery();
            }
        }
    }

    function readBootstrap() {
        var el = document.getElementById('fc-missing-sku-bootstrap');
        if (!el) {
            return {};
        }
        try {
            return JSON.parse(el.textContent || '{}') || {};
        } catch (err) {
            return {};
        }
    }

    function rowsIn(root) {
        return Array.prototype.slice.call(root.querySelectorAll('[data-fc-ms-row]'));
    }

    function fieldsIn(row) {
        return Array.prototype.slice.call(row.querySelectorAll('[data-fc-ms-field]'));
    }

    function inputIn(field) {
        return field.querySelector('.fc-sp-field-control--sku');
    }

    /* The menu options wrap their label beside an icon, so it has to be asked for by name. */
    function labelOf(btn) {
        return btn ? btn.querySelector('[data-fc-ms-label]') : null;
    }

    /* ---------------------------------------------------------------- status + thumbnails */

    /* In the saved list, yet the store's own lookup does not find it: a red exclamation, counted as missing. */
    function storeLacks(value) {
        return !!SKU && SKU.notInStore(value);
    }

    function paintStatus(field) {
        var input = inputIn(field);
        var btn = field.querySelector('[data-fc-sp-sku-check]');
        if (!input || !btn || !SKU) {
            return;
        }
        var value = input.value;
        var off = SKU.isOff(value);
        var empty = !off && SKU.normalize(value) === '';
        var inList = !off && !empty && SKU.existsInCatalogue(value);
        var notFound = inList && storeLacks(value);
        var found = inList && !notFound;
        var missing = !off && !empty && !inList;

        btn.classList.toggle('fc-sp-sku-check--off', off);
        btn.classList.toggle('fc-sp-sku-check--empty', empty);
        btn.classList.toggle('fc-sp-sku-check--found', found);
        btn.classList.toggle('fc-sp-sku-check--notfound', notFound);
        btn.classList.toggle('fc-sp-sku-check--missing', missing);
        input.classList.toggle('fc-sp-field-control--empty', empty);
        // A SKU the store does not find counts as missing: the row's count, the SKU switch and Fill follow this class.
        field.classList.toggle('fc-ms-field--gap', empty || missing || notFound);

        var icon = btn.querySelector('i');
        if (icon) {
            icon.className = off
                ? 'fa-solid fa-circle'
                : found
                  ? 'fa-solid fa-check'
                  : empty || notFound
                    ? 'fa-solid fa-exclamation'
                    : 'fa-solid fa-xmark';
        }
        btn.title = off
            ? 'Set to OFF — counted as complete'
            : found
              ? 'Found in store catalogue — click for similar SKUs'
              : notFound
                ? 'Not found in the store — click for similar SKUs'
                : empty
                  ? 'No SKU — click for similar catalogue SKUs'
                  : 'Not in store catalogue — click for similar SKUs';
        btn.setAttribute('aria-label', btn.title);

        paintThumb(field, value);
    }

    function paintThumb(field, value) {
        var slot = field.querySelector('[data-fc-sp-sku-thumb]');
        if (!slot || !SKU) {
            return;
        }
        var image = String(SKU.meta(value).image || '').trim();
        var current = slot.tagName === 'IMG' ? slot.getAttribute('src') || '' : '';
        if (current === image) {
            return;
        }
        slot.outerHTML = image
            ? '<img class="fc-sp-sku-thumb fc-sp-sku-thumb--viewable" data-fc-sp-sku-thumb data-fc-ms-thumb-view src="' +
              escapeHtml(image) +
              '" alt="" loading="lazy" decoding="async" tabindex="0" role="button" aria-label="View larger image">'
            : '<span class="fc-sp-sku-thumb fc-sp-sku-thumb--empty" data-fc-sp-sku-thumb aria-hidden="true"></span>';
    }

    function paintRow(row) {
        var gaps = 0;
        fieldsIn(row).forEach(function (field) {
            paintStatus(field);
            if (field.classList.contains('fc-ms-field--gap')) {
                gaps++;
            }
        });
        var label = row.querySelector('[data-fc-ms-missing-label]');
        if (label) {
            var total = fieldsIn(row).length;
            label.textContent = gaps === 0 ? 'All filled' : gaps + ' of ' + total + ' missing';
            label.classList.toggle('fc-ms-chip--gap', gaps > 0);
            label.classList.toggle('fc-ms-chip--done', gaps === 0);
        }
    }

    /* ------------------------------------------------------------------------ suggestions */

    /* The toolbar's "Filled Rows n/total". `n` is the rows you worked on here — filled by Fill,
       typed into, or saved this visit — which is exactly the set the toggle filters to, so the
       count and the filter always describe the same rows. Not "rows with no gaps": the page lists
       every product now, so that counted the hundreds that arrived complete. */
    function refreshFilledCount() {
        var el = document.querySelector('[data-fc-ms-filled-count]');
        if (!el) {
            return;
        }
        // Retired rows are out of the list, so they are out of both halves of the tally. Leaving
        // them in strands the Filled Rows filter on an empty page: it would still see rows to
        // show, so it would not switch itself off, and nothing would be left to look at.
        var rows = rowsIn(document).filter(function (row) {
            return !row.classList.contains('is-retired');
        });
        var touched = 0;
        var touchedFilled = 0;
        rows.forEach(function (row) {
            var isFilled = fieldsIn(row).every(function (field) {
                return !field.classList.contains('fc-ms-field--gap');
            });
            // The row's own "All filled" chip reads this, and it is still per-row completeness.
            row.classList.toggle('is-filled', isFilled);

            if (row.classList.contains('has-scanned')
                || row.classList.contains('is-dirty')
                || row.classList.contains('is-saved')) {
                touched++;
                if (isFilled) {
                    touchedFilled++;
                }
            }
        });

        el.textContent = touched + '/' + rows.length;
        var wrap = el.closest('.fc-ms-filled');
        if (wrap) {
            // Green once nothing you touched is still short a SKU — the work in hand is done.
            wrap.classList.toggle('is-complete', touched > 0 && touchedFilled === touched);
        }
        refreshFilledToggle(touched);
        // Every path that changes a row's dirty state lands here, so the toolbar Save rides along.
        refreshSaveAll();
    }

    /* The toggle means nothing until you have filled something, so it stays out of the toolbar
       until then. Losing the last such row also clears the filter, or it would hide every row
       with no way back. */
    function refreshFilledToggle(eligible) {
        var toggle = document.querySelector('[data-fc-ms-only-filled]');
        if (!toggle) {
            return;
        }
        if (eligible === 0 && toggle.checked) {
            toggle.checked = false;
            if (pageRoot) {
                pageRoot.classList.remove('is-only-filled');
            }
        }
        var control = toggle.closest('.fc-ms-only-filled');
        if (control) {
            control.hidden = eligible === 0;
        }
    }

    /** A blank field has nothing to match on, so it borrows a filled sibling's SKU as the seed. */
    function seedFor(field) {
        var input = inputIn(field);
        var own = input ? SKU.normalize(input.value) : '';
        if (own && !SKU.isOff(own)) {
            return own;
        }
        var row = field.closest('[data-fc-ms-row]');
        var seed = '';
        if (row) {
            fieldsIn(row).some(function (sibling) {
                var value = SKU.normalize((inputIn(sibling) || {}).value || '');
                if (value && !SKU.isOff(value)) {
                    seed = value;
                    return true;
                }
                return false;
            });
        }
        return seed;
    }

    /**
     * Marks the part of a candidate SKU the matcher scored on: the seed as a substring when it is
     * one, otherwise the shared opening characters it ranked by.
     */
    function highlightSku(sku, seed) {
        var text = String(sku || '');
        var q = SKU.normalize(seed || '');
        if (!q) {
            return escapeHtml(text);
        }
        var lower = text.toLowerCase();
        var qLower = q.toLowerCase();
        var start = lower.indexOf(qLower);
        var end;
        if (start !== -1) {
            end = start + qLower.length;
        } else if (qLower.indexOf(lower) !== -1) {
            start = 0;
            end = text.length;
        } else {
            start = 0;
            end = 0;
            while (end < text.length && end < qLower.length && lower.charAt(end) === qLower.charAt(end)) {
                end += 1;
            }
        }
        if (end <= start) {
            return escapeHtml(text);
        }
        return (
            escapeHtml(text.slice(0, start)) +
            '<mark class="fc-ms-hl">' +
            escapeHtml(text.slice(start, end)) +
            '</mark>' +
            escapeHtml(text.slice(end))
        );
    }

    function suggestRowsHtml(matches, seed) {
        return matches
            .map(function (item) {
                var sku = SKU.normalize(item && item.sku ? item.sku : item);
                var meta = item && item.name != null ? item : SKU.meta(sku);
                var name = SKU.productName(meta.name) || 'Untitled product';
                var image = String(meta.image || '').trim();
                var thumbInner = image
                    ? '<img class="fc-sp-sku-suggest__thumb" src="' +
                      escapeHtml(image) +
                      '" alt="" loading="lazy" decoding="async">'
                    : '<span class="fc-sp-sku-suggest__thumb fc-sp-sku-suggest__thumb--empty" aria-hidden="true"></span>';
                return (
                    '<div class="fc-sp-sku-suggest__row" role="option">' +
                    '<button type="button" class="fc-sp-sku-suggest__thumb-btn" data-fc-ms-sku-preview-open="' +
                    escapeHtml(sku) +
                    '" aria-label="View larger image for ' +
                    escapeHtml(name) +
                    '" title="View larger image">' +
                    thumbInner +
                    '</button>' +
                    '<div class="fc-sp-sku-suggest__meta">' +
                    '<div class="fc-sp-sku-suggest__name">' +
                    escapeHtml(name) +
                    '</div>' +
                    '<code class="fc-sp-sku-suggest__sku">' +
                    highlightSku(sku, seed) +
                    '</code>' +
                    // Deep Scan leads carry how much of the title they cover; SKU matches do not.
                    (item && item.percent
                        ? '<span class="fc-sp-sku-suggest__score" title="Deep Scan — covers ' +
                          escapeHtml(String(item.percent)) +
                          '% of this product’s title">' +
                          escapeHtml(String(item.percent)) +
                          '% title match</span>'
                        : '') +
                    '</div>' +
                    '<button type="button" class="btn btn-sm btn-orange fw-semibold fc-sp-sku-suggest__use" data-fc-ms-sku-use="' +
                    escapeHtml(sku) +
                    '">Use</button>' +
                    '</div>'
                );
            })
            .join('');
    }

    /* Same shape as the edit modal's dropdown: a scrolling list with a filter box pinned below. */
    function filterMatches(matches, query) {
        var q = String(query || '').trim().toLowerCase();
        if (!q) {
            return matches;
        }
        return matches.filter(function (item) {
            var sku = SKU.normalize(item && item.sku ? item.sku : item);
            var meta = item && item.name != null ? item : SKU.meta(sku);
            return (
                String(sku).toLowerCase().indexOf(q) !== -1 ||
                String(meta.name || '').toLowerCase().indexOf(q) !== -1
            );
        });
    }

    function suggestListBodyHtml(matches, seed, filterQuery) {
        if (!matches.length) {
            return (
                '<div class="fc-sp-sku-suggest__empty">' +
                (seed
                    ? 'No similar SKUs found.'
                    : 'Type part of a SKU, or fill one colour first, to see catalogue matches.') +
                '</div>'
            );
        }
        var filtered = filterMatches(matches, filterQuery);
        if (!filtered.length) {
            return '<div class="fc-sp-sku-suggest__empty">No products match this filter.</div>';
        }
        return suggestRowsHtml(filtered, seed);
    }

    function suggestMenuHtml(matches, seed, filterQuery) {
        filterQuery = filterQuery == null ? '' : String(filterQuery);
        return (
            '<div class="fc-sp-sku-suggest__list" data-fc-ms-sku-suggest-list role="listbox" aria-label="Similar catalogue SKUs">' +
            suggestListBodyHtml(matches, seed, filterQuery) +
            '</div>' +
            '<div class="fc-sp-sku-suggest__toolbar">' +
            '<label class="fc-sp-sku-suggest__filter-label" for="fc-ms-sku-suggest-filter">Filter</label>' +
            '<input type="search" id="fc-ms-sku-suggest-filter" class="fc-sp-sku-suggest__filter" data-fc-ms-sku-suggest-filter placeholder="Filter by name or SKU\u2026" value="' +
            escapeHtml(filterQuery) +
            '" autocomplete="off" spellcheck="false">' +
            '</div>'
        );
    }

    function previewHtml(sku) {
        var meta = SKU.meta(sku);
        var name = SKU.productName(meta.name) || 'Untitled product';
        var image = String(meta.image || '').trim();
        return (
            '<div class="fc-sp-sku-suggest__preview" data-fc-ms-sku-preview>' +
            '<div class="fc-sp-sku-suggest__preview-body">' +
            '<div class="fc-sp-sku-suggest__preview-media">' +
            (image
                ? '<img class="fc-sp-sku-suggest__preview-image" src="' + escapeHtml(image) + '" alt="">'
                : '<div class="fc-sp-sku-suggest__preview-image fc-sp-sku-suggest__preview-image--empty" aria-hidden="true"></div>') +
            '</div>' +
            '<div class="fc-sp-sku-suggest__preview-name">' + escapeHtml(name) + '</div>' +
            '<code class="fc-sp-sku-suggest__preview-sku">' + escapeHtml(SKU.normalize(sku)) + '</code>' +
            '</div>' +
            '<div class="fc-sp-sku-suggest__preview-footer">' +
            '<button type="button" class="btn btn-sm btn-dark fw-semibold" data-fc-ms-sku-preview-close>Close</button>' +
            '</div>' +
            '</div>'
        );
    }

    /* The preview takes the menu over while it is up, so list and filter step aside for it. */
    function togglePreviewChrome(menu, previewing) {
        var list = menu.querySelector('[data-fc-ms-sku-suggest-list]');
        var toolbar = menu.querySelector('.fc-sp-sku-suggest__toolbar');
        menu.classList.toggle('is-preview-open', previewing);
        if (list) {
            list.hidden = previewing;
        }
        if (toolbar) {
            toolbar.hidden = previewing;
        }
    }

    function closePreview() {
        if (!openSuggestWrap) {
            return false;
        }
        var menu = openSuggestWrap.querySelector('[data-fc-sp-sku-suggest]');
        if (!menu || !menu.classList.contains('is-preview-open')) {
            return false;
        }
        var preview = menu.querySelector('[data-fc-ms-sku-preview]');
        if (preview) {
            preview.parentNode.removeChild(preview);
        }
        togglePreviewChrome(menu, false);
        return true;
    }

    function openPreview(sku) {
        if (!openSuggestWrap || !sku) {
            return;
        }
        var menu = openSuggestWrap.querySelector('[data-fc-sp-sku-suggest]');
        if (!menu) {
            return;
        }
        closePreview();
        menu.insertAdjacentHTML('beforeend', previewHtml(sku));
        togglePreviewChrome(menu, true);
    }

    /* Breathing room between the menu and whichever edge it is measured against. */
    var SUGGEST_GUTTER = 8;

    /* Enough menu to be worth opening when neither side of the field has real room. */
    var SUGGEST_MIN_HEIGHT = 160;

    /**
     * The menu is wider than its field and taller than the room under a field near the foot of the
     * list, so it anchors right when it would run off-screen and opens upward when that is where
     * the room is — capped to the room it actually has, or the list is clipped instead of scrolled.
     */
    function positionSuggest(menu) {
        menu.classList.remove('fc-sp-sku-suggest--flip', 'fc-sp-sku-suggest--above');
        menu.style.removeProperty('max-height');

        if (menu.getBoundingClientRect().right > window.innerWidth - SUGGEST_GUTTER) {
            menu.classList.add('fc-sp-sku-suggest--flip');
        }

        var anchor = (menu.closest('.fc-sp-field-input-wrap--sku') || menu).getBoundingClientRect();
        // The rows scroll inside .fc-ms-scroll, which clips the menu long before the viewport does.
        var scroller = menu.closest('.fc-ms-scroll');
        var box = scroller ? scroller.getBoundingClientRect() : null;
        var below = Math.min(box ? box.bottom : window.innerHeight, window.innerHeight)
            - anchor.bottom - SUGGEST_GUTTER;
        var above = anchor.top - Math.max(box ? box.top : 0, 0) - SUGGEST_GUTTER;

        var needed = menu.offsetHeight;
        if (needed <= below) {
            return;
        }
        var room = below;
        if (above > below) {
            menu.classList.add('fc-sp-sku-suggest--above');
            room = above;
        }
        // Only ever reduce it: an inline max-height above the stylesheet's would let the list
        // exceed the height the popover is designed to be.
        if (needed > room) {
            menu.style.maxHeight = Math.max(room, SUGGEST_MIN_HEIGHT) + 'px';
        }
    }

    function closeSuggest() {
        if (!openSuggestWrap) {
            return false;
        }
        var menu = openSuggestWrap.querySelector('[data-fc-sp-sku-suggest]');
        var btn = openSuggestWrap.querySelector('[data-fc-sp-sku-check]');
        if (menu) {
            menu.hidden = true;
            menu.innerHTML = '';
        }
        if (btn) {
            btn.setAttribute('aria-expanded', 'false');
        }
        openSuggestWrap = null;
        openSuggestMatches = [];
        openSuggestSeed = '';
        return true;
    }

    function openSuggest(wrap) {
        if (!SKU || !wrap) {
            return;
        }
        var field = wrap.closest('[data-fc-ms-field]');
        var menu = wrap.querySelector('[data-fc-sp-sku-suggest]');
        var btn = wrap.querySelector('[data-fc-sp-sku-check]');
        if (!field || !menu) {
            return;
        }
        closeSuggest();
        openSuggestWrap = wrap;
        menu.hidden = false;
        menu.innerHTML = '<div class="fc-sp-sku-suggest__empty">Loading catalogue…</div>';
        if (btn) {
            btn.setAttribute('aria-expanded', 'true');
        }

        SKU.ensureIndex().then(function () {
            if (openSuggestWrap !== wrap) {
                return;
            }
            var seed = seedFor(field);
            openSuggestSeed = seed;
            openSuggestMatches = mergeSuggestions(deepFor(field), seed ? SKU.suggest(seed, 24) : []);
            menu.innerHTML = suggestMenuHtml(openSuggestMatches, seed, '');
            positionSuggest(menu);
        });
    }

    /* ------------------------------------------------------------------------------ saving */

    function setRowStatus(row, message, state) {
        var el = row.querySelector('[data-fc-ms-status]');
        if (!el) {
            return;
        }
        el.textContent = message || '';
        el.classList.toggle('is-error', state === 'error');
    }

    /* Every image in this row, so the gallery opens on the one clicked and pages the rest. */
    function gallerySlidesFor(row, fromField) {
        var slides = [];
        var startIndex = 0;
        fieldsIn(row).forEach(function (field) {
            var input = inputIn(field);
            if (!input) {
                return;
            }
            var image = String(SKU.meta(input.value).image || '').trim();
            if (!image) {
                return;
            }
            if (field === fromField) {
                startIndex = slides.length;
            }
            slides.push({
                url: image,
                color: global.FC.util.formatHeader(input.name || ''),
                sku: SKU.normalize(input.value) || String(input.value || '').trim()
            });
        });

        return { slides: slides, startIndex: startIndex };
    }

    /* The row's slug, supplier and fence style, shown under the store details in the SKU quick view. */
    function galleryInfoFor(row) {
        var supplier = row.querySelector('[data-fc-ms-chip="supplier"]');
        var style = row.querySelector('[data-fc-ms-chip="style"]');
        return {
            slug: row.getAttribute('data-slug') || '',
            supplier: supplier ? supplier.textContent.trim() : '',
            style: style ? style.textContent.trim() : row.getAttribute('data-style') || ''
        };
    }

    function openThumbGallery(thumb) {
        if (!SKU || typeof SKU.openGallery !== 'function') {
            return;
        }
        var row = thumb.closest('[data-fc-ms-row]');
        if (!row) {
            return;
        }
        var picked = gallerySlidesFor(row, thumb.closest('[data-fc-ms-field]'));
        SKU.openGallery(picked.slides, picked.startIndex, galleryInfoFor(row));
    }

    /* ---------------------------------------------------------------------- details modal */

    var detailsEl = null;
    var detailsRow = null;
    var detailsTrigger = null;

    var DETAILS_STATUS = {
        found: { icon: 'fa-solid fa-check', title: 'Found in store catalogue' },
        notfound: { icon: 'fa-solid fa-exclamation', title: 'Not found in the store' },
        missing: { icon: 'fa-solid fa-xmark', title: 'Not in store catalogue' },
        empty: { icon: 'fa-solid fa-exclamation', title: 'No SKU' },
        off: { icon: 'fa-solid fa-circle', title: 'Set to OFF — counted as complete' }
    };

    function detailsOpen() {
        return !!detailsEl && detailsEl.classList.contains('is-open');
    }

    /* Rebuilt from class and text, so the modal never carries the row's data hooks. */
    function detailsChipHtml(chip) {
        return chip
            ? '<span class="' + escapeHtml(chip.className) + '">' + escapeHtml(chip.textContent.trim()) + '</span>'
            : '';
    }

    function detailsFactHtml(label, valueHtml) {
        return '<div class="fc-ms-details__fact"><dt>' + escapeHtml(label) + '</dt><dd>' + valueHtml + '</dd></div>';
    }

    /* Reads the row's live inputs, so unsaved edits show as they stand. */
    function detailsColourHtml(field, index) {
        var input = inputIn(field);
        var value = input ? input.value : '';
        var sku = SKU ? SKU.normalize(value) : String(value).trim();
        var state = SKU && SKU.isOff(value)
            ? 'off'
            : sku === ''
              ? 'empty'
              : !(SKU && SKU.existsInCatalogue(value))
                ? 'missing'
                : storeLacks(value) ? 'notfound' : 'found';
        var status = DETAILS_STATUS[state];
        var meta = SKU && sku !== '' ? SKU.meta(sku) : { name: '', image: '' };
        var image = String(meta.image || '').trim();
        var label = field.querySelector('.fc-sp-field__label');
        var nameEl = label ? label.querySelector('span:not([class])') : null;
        var swatch = label ? label.querySelector('.fc-ms-swatch') : null;
        var initial = label ? label.querySelector('.fc-ms-initial') : null;
        var colour = nameEl
            ? nameEl.textContent.trim()
            : global.FC.util.formatHeader(field.getAttribute('data-column') || '');
        var note = {
            found: (SKU && SKU.productName(meta.name)) || 'In store catalogue',
            notfound: 'Not found in the store',
            missing: 'Not in store catalogue',
            empty: 'No SKU set',
            off: 'Not sold in this colour'
        }[state];
        var skuId = 'fc-ms-details-sku-' + index;
        var storeUrl = state === 'found' && typeof SKU.productUrl === 'function' ? SKU.productUrl(sku) : '';

        return (
            '<li class="fc-ms-details__colour fc-ms-details__colour--' + state + '">' +
            (image
                ? '<button type="button" class="fc-ms-details__thumb" data-fc-ms-details-thumb="' + index +
                  '" aria-label="View larger image of ' + escapeHtml(colour) + '">' +
                  '<img src="' + escapeHtml(image) + '" alt="" loading="lazy" decoding="async"></button>'
                : '<span class="fc-ms-details__thumb fc-ms-details__thumb--empty" aria-hidden="true"></span>') +
            '<div class="fc-ms-details__colour-main">' +
            '<div class="fc-ms-details__colour-label">' +
            (swatch ? swatch.outerHTML : '') +
            '<span>' + escapeHtml(colour) + '</span>' +
            (initial ? initial.outerHTML : '') +
            '</div>' +
            '<div class="fc-ms-details__colour-sku">' +
            '<span class="fc-ms-details__status" role="img" aria-label="' + escapeHtml(status.title) +
            '" title="' + escapeHtml(status.title) + '"><i class="' + status.icon + '" aria-hidden="true"></i></span>' +
            (sku === ''
                ? '<span class="fc-ms-details__sku fc-ms-details__sku--none">No SKU</span>'
                : '<code class="fc-ms-details__sku" id="' + skuId + '">' + escapeHtml(sku) + '</code>' +
                  (state === 'off' ? '' : copyFieldButton.markup(skuId, colour + ' SKU', { compact: true }))) +
            '</div>' +
            '<div class="fc-ms-details__colour-foot">' +
            '<div class="fc-ms-details__colour-note" title="' + escapeHtml(note) + '">' + escapeHtml(note) + '</div>' +
            (storeUrl
                ? '<a class="fc-ms-details__open" href="' + escapeHtml(storeUrl) + '" target="_blank" rel="noopener noreferrer"' +
                  ' aria-label="Open the ' + escapeHtml(colour) + ' product in a new tab" title="Open product in a new tab">' +
                  '<i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>'
                : '') +
            '</div>' +
            '</div>' +
            '</li>'
        );
    }

    function detailsColoursHtml(row) {
        return fieldsIn(row).map(detailsColourHtml).join('');
    }

    function detailsContentHtml(row) {
        var productEl = row.querySelector('.fc-ms-row__product');
        var product = productEl ? productEl.textContent.trim() : '';
        var slug = row.getAttribute('data-slug') || '';
        var styleKey = row.getAttribute('data-style') || '';
        var styleChip = row.querySelector('[data-fc-ms-chip="style"]');
        var styleLabel = styleChip ? styleChip.textContent.trim() : styleKey;
        var featureEl = row.querySelector('.fc-ms-row__style-image');
        var feature = featureEl && featureEl.tagName === 'IMG' ? featureEl.getAttribute('src') || '' : '';
        var tpl = row.querySelector('template[data-fc-ms-description]');
        var description = tpl ? global.FC.util.sanitizeDescriptionHtml(tpl.content.textContent) : '';
        var hasDescription = description.trim() !== '';
        var colourCount = fieldsIn(row).length;

        return (
            '<header class="fc-ms-details__head">' +
            '<h2 class="fc-ms-details__title" id="fc-ms-details-title">' + escapeHtml(product || slug) + '</h2>' +
            '<div class="fc-ms-details__sub">' +
            '<code class="fc-ms-details__slug" id="fc-ms-details-slug">' + escapeHtml(slug) + '</code>' +
            (row.classList.contains('is-dirty')
                ? '<span class="fc-ms-chip fc-ms-details__unsaved" title="The SKUs below include edits you have not saved yet">Unsaved edits</span>'
                : '') +
            (slug ? copyFieldButton.markup('fc-ms-details-slug', 'Slug', { compact: true }) : '') +
            '</div>' +
            '</header>' +
            '<div class="fc-ms-details__body">' +
            '<aside class="fc-ms-details__aside">' +
            (feature
                ? '<button type="button" class="fc-ms-details__feature" data-fc-ms-details-feature="' + escapeHtml(feature) +
                  '" aria-label="View larger featured image">' +
                  '<img src="' + escapeHtml(feature) + '" alt="' + escapeHtml(styleLabel) + '" decoding="async"></button>'
                : '<span class="fc-ms-details__feature fc-ms-details__feature--empty" aria-hidden="true"></span>') +
            '<dl class="fc-ms-details__facts">' +
            detailsFactHtml(
                'Fence style',
                '<span>' + escapeHtml(styleLabel) + '</span>' +
                (styleKey && styleKey !== styleLabel ? '<code class="fc-ms-details__code">' + escapeHtml(styleKey) + '</code>' : '')
            ) +
            detailsFactHtml('Supplier', detailsChipHtml(row.querySelector('[data-fc-ms-chip="supplier"]')) || '—') +
            detailsFactHtml('SKUs', detailsChipHtml(row.querySelector('[data-fc-ms-missing-label]'))) +
            '</dl>' +
            '</aside>' +
            '<div class="fc-ms-details__main">' +
            '<section class="fc-ms-details__section fc-ms-details__section--description">' +
            '<div class="fc-ms-details__section-head">' +
            '<h3 class="fc-ms-details__section-title">Description</h3>' +
            (hasDescription ? copyFieldButton.markup('fc-ms-details-description', 'Description', { compact: true }) : '') +
            '</div>' +
            '<div class="fc-ms-details__description" id="fc-ms-details-description">' +
            (hasDescription ? description : '<p class="fc-ms-details__empty">No description</p>') +
            '</div>' +
            '</section>' +
            '<section class="fc-ms-details__section">' +
            '<div class="fc-ms-details__section-head">' +
            '<h3 class="fc-ms-details__section-title">Colours <span class="fc-ms-details__count">' + colourCount + '</span></h3>' +
            '</div>' +
            '<ul class="fc-ms-details__colours" data-fc-ms-details-colours>' + detailsColoursHtml(row) + '</ul>' +
            '</section>' +
            '</div>' +
            '</div>'
        );
    }

    function onDetailsClick(e) {
        var target = e.target;

        if (target.closest('[data-fc-ms-details-close]')) {
            e.preventDefault();
            closeDetails();
            return;
        }

        var copyBtn = target.closest('[data-fc-sp-copy-for]');
        if (copyBtn) {
            e.preventDefault();
            copyFieldButton.copy(document.getElementById(copyBtn.getAttribute('data-fc-sp-copy-for')), copyBtn);
            return;
        }

        if (!SKU || typeof SKU.openGallery !== 'function') {
            return;
        }

        var thumb = target.closest('[data-fc-ms-details-thumb]');
        if (thumb && detailsRow) {
            e.preventDefault();
            var field = fieldsIn(detailsRow)[parseInt(thumb.getAttribute('data-fc-ms-details-thumb'), 10)];
            var picked = gallerySlidesFor(detailsRow, field);
            SKU.openGallery(picked.slides, picked.startIndex, galleryInfoFor(detailsRow));
            return;
        }

        var feature = target.closest('[data-fc-ms-details-feature]');
        if (feature) {
            e.preventDefault();
            SKU.openGallery([{ url: feature.getAttribute('data-fc-ms-details-feature'), color: '', sku: '' }], 0);
        }
    }

    function onDetailsKeydown(e) {
        // The SKU quick view opens above the modal and takes its own Escape first.
        if (e.key !== 'Escape' || e.defaultPrevented || !detailsOpen() || document.querySelector('.fc-sku-qv')) {
            return;
        }
        e.preventDefault();
        closeDetails();
    }

    function ensureDetailsModal() {
        if (detailsEl) {
            return;
        }
        document.body.insertAdjacentHTML(
            'beforeend',
            '<div class="fc-ms-details" id="fc-ms-details" role="dialog" aria-modal="true" aria-labelledby="fc-ms-details-title" aria-hidden="true">' +
            '<div class="fc-ms-details__backdrop" data-fc-ms-details-close aria-hidden="true"></div>' +
            '<div class="fc-ms-details__panel" tabindex="-1">' +
            '<button type="button" class="fencing-modal-close" data-fc-ms-details-close aria-label="Close"></button>' +
            '<div class="fc-ms-details__content" data-fc-ms-details-content></div>' +
            '</div>' +
            '</div>'
        );
        detailsEl = document.getElementById('fc-ms-details');
        detailsEl.addEventListener('click', onDetailsClick);
        document.addEventListener('keydown', onDetailsKeydown);
    }

    function openDetails(row, trigger) {
        closeSuggest();
        closeActionsMenu();
        ensureDetailsModal();
        detailsRow = row;
        detailsTrigger = trigger || null;

        var content = detailsEl.querySelector('[data-fc-ms-details-content]');
        content.innerHTML = detailsContentHtml(row);
        // Read back so a first open still transitions in rather than appearing at full opacity.
        void detailsEl.offsetWidth;
        detailsEl.classList.add('is-open');
        detailsEl.setAttribute('aria-hidden', 'false');
        detailsEl.querySelector('.fc-ms-details__panel').focus({ preventScroll: true });

        // Statuses and images need the catalogue index; repaint the colours once it is in.
        if (SKU) {
            SKU.ensureIndex().then(function () {
                var list = detailsRow === row && detailsOpen()
                    ? detailsEl.querySelector('[data-fc-ms-details-colours]')
                    : null;
                if (list) {
                    list.innerHTML = detailsColoursHtml(row);
                }
            });
        }
    }

    function closeDetails() {
        if (!detailsOpen()) {
            return false;
        }
        detailsEl.classList.remove('is-open');
        detailsEl.setAttribute('aria-hidden', 'true');
        var trigger = detailsTrigger;
        detailsRow = null;
        detailsTrigger = null;
        if (trigger && document.body.contains(trigger)) {
            trigger.focus({ preventScroll: true });
        }
        return true;
    }

    /* ------------------------------------------------------------------------------- scan */

    /* Fills the researched SKUs from writable/missing-products-*.csv. Nothing is written to
       products.csv here — each row still has to be saved, and the tint is kept on every field
       the scan touched so it stays obvious which ones changed. */
    function runScan(root, btn) {
        if (!canEdit) {
            return;
        }

        var filled = 0;
        rowsIn(root).forEach(function (row) {
            var touched = 0;
            fieldsIn(row).forEach(function (field) {
                var sku = field.getAttribute('data-fc-ms-scan-sku');
                var input = inputIn(field);
                // Only fill what is still a gap, so an edit made since page load is never clobbered.
                if (!sku || !input || !field.classList.contains('fc-ms-field--gap')) {
                    return;
                }
                input.value = sku;
                field.classList.add('fc-ms-field--scanned');
                touched++;
            });

            if (touched > 0) {
                filled += touched;
                // No status line: the dashed frame, the marked fields and the row's own tick already
                // say the row was filled, and the toolbar reports the run's total.
                row.classList.add('is-dirty', 'has-scanned');
                row.classList.remove('is-saved');
                paintRow(row);
            }
        });

        refreshFilledCount();

        if (btn) {
            btn.disabled = true;
            var label = labelOf(btn);
            if (label) {
                label.textContent = filled === 0 ? 'Nothing to fill' : 'Filled ' + filled;
            }
        }

        var T = global.FcAdminToast;
        if (T) {
            if (filled === 0) {
                T.show('No SKUs to fill — every proposal is already applied.');
            } else {
                T.success(filled + (filled === 1 ? ' SKU filled' : ' SKUs filled') + ' — nothing saved yet, press Save in the toolbar.');
            }
        }
    }

    function runRescan(btn) {
        if (!canEdit || btn.disabled) {
            return;
        }
        var label = labelOf(btn);
        var was = label ? label.textContent : '';
        btn.disabled = true;
        if (label) {
            label.textContent = 'Scanning…';
        }

        fetch(API_SCAN, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ csrf: csrf })
        })
            .then(function (res) {
                return res.json().then(function (body) {
                    if (!res.ok || !body.ok) {
                        throw new Error((body && body.error) || 'Scan failed');
                    }
                    return body;
                });
            })
            .then(function (body) {
                applyProposals(body.proposals || {});
                setClearState(!!body.hasScan);
                var T = global.FcAdminToast;
                if (T) {
                    T.success(
                        'Scanned the catalogue — ' + body.written + ' matched, ' +
                        body.kept + ' kept as researched.'
                    );
                }
            })
            .catch(function (err) {
                var T = global.FcAdminToast;
                if (T) {
                    T.error(err.message || 'Scan failed');
                }
            })
            .finally(function () {
                btn.disabled = false;
                if (label) {
                    label.textContent = was;
                }
            });
    }

    /* Restamps every field with the freshly scanned proposal, and re-counts what Fill would do. */
    function applyProposals(proposals) {
        var fillable = 0;
        rowsIn(document).forEach(function (row) {
            var slug = row.getAttribute('data-slug') || '';
            fieldsIn(row).forEach(function (field) {
                var proposal = proposals[slug + '|' + field.getAttribute('data-column')];
                var sku = proposal ? String(proposal.sku || '') : '';
                var note = proposal ? String(proposal.note || '') : '';

                // A proposal the store does not find would leave the gap it was meant to fill.
                if (sku && !storeLacks(sku) && field.classList.contains('fc-ms-field--gap')) {
                    field.setAttribute('data-fc-ms-scan-sku', sku);
                    fillable++;
                } else {
                    field.removeAttribute('data-fc-ms-scan-sku');
                }
                if (note) {
                    field.setAttribute('data-fc-ms-scan-note', note);
                } else {
                    field.removeAttribute('data-fc-ms-scan-note');
                }
            });
        });

        var fillBtn = document.querySelector('[data-fc-ms-scan]');
        if (fillBtn) {
            fillBtn.disabled = fillable === 0;
            var label = labelOf(fillBtn);
            if (label) {
                label.textContent = fillable === 0
                    ? 'Nothing to fill'
                    : 'Fill ' + fillable + (fillable === 1 ? ' SKU' : ' SKUs');
            }
            var meta = fillBtn.querySelector('[data-fc-ms-fill-meta]');
            if (meta) {
                meta.textContent = fillable === 0
                    ? 'Run Scan or Deep Scan to find proposals'
                    : 'Fills the fields for review — nothing is saved';
            }
        }
    }

    /* -------------------------------------------------------------------------- deep scan */

    /* Ranks the catalogue by product title for the gaps the catalogue Scan could not place.
       Nothing is written and nothing is filled: the leads are stamped on the fields so the
       existing suggestions popover can offer them, and a person still picks one. */
    function runDeepScan(btn) {
        if (btn.disabled) {
            return;
        }
        var label = labelOf(btn);
        var was = label ? label.textContent : '';
        btn.disabled = true;
        if (label) {
            label.textContent = 'Thinking…';
        }

        fetch(API_DEEP_SCAN, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ csrf: csrf })
        })
            .then(function (res) {
                return res.json().then(function (body) {
                    if (!res.ok || !body.ok) {
                        throw new Error((body && body.error) || 'Deep scan failed');
                    }
                    return body;
                });
            })
            .then(function (body) {
                var shown = applyDeepSuggestions(body.suggestions || {});
                // The run's top pick per gap is recorded server-side, so Fill can apply the lot
                // rather than the popover being opened field by field.
                applyProposals(body.proposals || {});
                setClearState(!!body.hasScan);
                var T = global.FcAdminToast;
                if (!T) {
                    return;
                }
                // The scan covers the whole file, so the tally is the file's; `shown` only says
                // whether the filters currently in force are hiding all of it.
                var tally = 'Deep scan matched ' + body.matched + ' of ' + body.gaps + ' open gaps';
                if (body.matched === 0) {
                    T.show('Deep scan found no title matches for the ' + body.gaps + ' open gaps.');
                } else if (shown === 0) {
                    T.show(tally + ', none on this page — clear the filters to see them.');
                } else {
                    T.success(tally + ' — press Fill to apply them, or open a marked field to pick another.');
                }
            })
            .catch(function (err) {
                var T = global.FcAdminToast;
                if (T) {
                    T.error(err.message || 'Deep scan failed');
                }
            })
            .finally(function () {
                btn.disabled = false;
                if (label) {
                    label.textContent = was;
                }
            });
    }

    /* Marks the fields that came back with leads. Returns how many gaps are visible here, counted
       by key: products.csv holds several rows per slug, so one gap can mark more than one field. */
    function applyDeepSuggestions(suggestions) {
        deepSuggestions = suggestions || {};

        var shown = {};
        rowsIn(document).forEach(function (row) {
            var slug = row.getAttribute('data-slug') || '';
            fieldsIn(row).forEach(function (field) {
                var key = slug + '|' + field.getAttribute('data-column');
                var hits = deepSuggestions[key];
                var count = hits && hits.length ? hits.length : 0;
                field.classList.toggle('fc-ms-field--deep', count > 0);
                if (count > 0) {
                    field.setAttribute('data-fc-ms-deep-count', String(count));
                    shown[key] = true;
                } else {
                    field.removeAttribute('data-fc-ms-deep-count');
                }
            });
        });

        return Object.keys(shown).length;
    }

    function deepFor(field) {
        var row = field.closest('[data-fc-ms-row]');
        if (!row) {
            return [];
        }
        var key = (row.getAttribute('data-slug') || '') + '|' + field.getAttribute('data-column');
        var hits = deepSuggestions[key];
        return hits && hits.length ? hits : [];
    }

    /* Deep leads head the popover; the SKU matcher's own list follows, minus anything already up. */
    function mergeSuggestions(deep, matches) {
        var seen = {};
        var out = deep.map(function (hit) {
            var sku = SKU.normalize(hit.sku);
            seen[sku] = true;
            return {
                sku: hit.sku,
                name: hit.name,
                image: hit.image,
                percent: hit.percent
            };
        });

        matches.forEach(function (item) {
            var sku = SKU.normalize(item && item.sku ? item.sku : item);
            if (!seen[sku]) {
                out.push(item);
            }
        });

        return out;
    }

    /* ----------------------------------------------------------------------- actions menu */

    function actionsMenu() {
        return document.querySelector('[data-fc-ms-actions]');
    }

    function closeActionsMenu() {
        var menu = actionsMenu();
        var panel = menu ? menu.querySelector('.fc-ms-actions__panel') : null;
        if (!panel || panel.hidden) {
            return false;
        }
        global.FC.components.DropdownRegistry.notifyClosed(menu);
        panel.hidden = true;
        menu.classList.remove('is-open');
        var toggle = menu.querySelector('[data-fc-ms-actions-toggle]');
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'false');
        }
        return true;
    }

    function openActionsMenu(menu) {
        var panel = menu.querySelector('.fc-ms-actions__panel');
        if (!panel) {
            return;
        }
        // The admin allows one dropdown at a time, so the topbar's menus close as this one opens.
        global.FC.components.DropdownRegistry.openExclusive(menu, closeActionsMenu);
        panel.hidden = false;
        menu.classList.add('is-open');
        var toggle = menu.querySelector('[data-fc-ms-actions-toggle]');
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'true');
        }
    }

    /* Throws away writable/missing-products.csv. Rows a person decided by hand go with it, which
       is why this asks first; the SKUs already saved into products.csv are untouched. */
    /* Clear Scan only means something while a saved scan exists. Scan and Deep Scan both create
       one, so the menu has to follow them without waiting for a reload. */
    function setClearState(available) {
        var btn = document.querySelector('[data-fc-ms-clear]');
        if (!btn) {
            return;
        }
        btn.disabled = !available;
        btn.setAttribute('aria-disabled', available ? 'false' : 'true');
        var meta = btn.querySelector('[data-fc-ms-clear-meta]');
        if (meta) {
            meta.textContent = available ? 'Deletes missing-products.csv' : 'No saved scan to clear';
        }
    }

    function runClear(btn) {
        if (!canEdit || btn.disabled) {
            return;
        }
        if (!global.confirm(
            'Clear the saved scan?\n\nThis deletes missing-products.csv, including any rows decided '
            + 'by hand. SKUs already saved on a row are not affected.'
        )) {
            return;
        }

        var label = labelOf(btn);
        var was = label ? label.textContent : '';
        var cleared = false;
        btn.disabled = true;
        if (label) {
            label.textContent = 'Clearing…';
        }

        fetch(API_CLEAR, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ csrf: csrf })
        })
            .then(function (res) {
                return res.json().then(function (body) {
                    if (!res.ok || !body.ok) {
                        throw new Error((body && body.error) || 'Clear failed');
                    }
                    return body;
                });
            })
            .then(function (body) {
                cleared = true;
                // The proposals stamped into the markup came from the file that just went.
                applyProposals({});
                setClearState(false);
                var T = global.FcAdminToast;
                if (T) {
                    T.success(body.removed
                        ? 'Scan cleared — missing-products.csv deleted.'
                        : 'There was no saved scan to clear.');
                }
            })
            .catch(function (err) {
                var T = global.FcAdminToast;
                if (T) {
                    T.error(err.message || 'Clear failed');
                }
            })
            .finally(function () {
                if (label) {
                    label.textContent = was;
                }
                // Nothing left to clear once the file is gone; a failed run can be retried.
                if (!cleared) {
                    setClearState(true);
                }
            });
    }

    /* The server builds the file from the page's own filters. Fetched rather than linked, so a failure
       shows as a toast instead of being saved as the CSV. */
    function runDownload(btn) {
        if (btn.disabled) {
            return;
        }
        var label = labelOf(btn);
        var was = label ? label.textContent : '';
        var name = btn.getAttribute('data-fc-ms-download-name') || 'product-skus.csv';
        var query = btn.getAttribute('data-fc-ms-download-query') || '';
        btn.disabled = true;
        if (label) {
            label.textContent = 'Preparing CSV…';
        }

        fetch(fcApiUrl('products', 'action=download-product-skus-csv' + (query ? '&' + query : '')), {
            headers: { Accept: 'text/csv' },
            credentials: 'same-origin'
        })
            .then(function (res) {
                if (!res.ok) {
                    return res.json().catch(function () {
                        return {};
                    }).then(function (body) {
                        throw new Error((body && body.error) || 'Download failed');
                    });
                }
                return res.blob();
            })
            .then(function (blob) {
                var url = URL.createObjectURL(blob);
                var link = document.createElement('a');
                link.href = url;
                link.download = name;
                document.body.appendChild(link);
                link.click();
                link.remove();
                global.setTimeout(function () {
                    URL.revokeObjectURL(url);
                }, 1000);
                var T = global.FcAdminToast;
                if (T) {
                    T.success('Downloaded ' + name);
                }
            })
            .catch(function (err) {
                var T = global.FcAdminToast;
                if (T) {
                    T.error(err.message || 'Download failed');
                }
            })
            .finally(function () {
                btn.disabled = false;
                if (label) {
                    label.textContent = was;
                }
            });
    }

    /* Resolves true only when the row reached disk, so a bulk run can tally what landed.
       `quiet` keeps the per-row toast out of the way when the toolbar is saving many. */
    /* The toolbar's "N products". Retired rows have left the list for good, so they leave the
       count with them. Rows the Filled Rows filter is merely hiding still count: that filter
       changes what you are looking at, not what the page holds. Wording matches the presenter's
       count_label, which renders the same string on load. */
    function refreshCount() {
        var el = document.querySelector('[data-fc-ms-count]');
        if (!el) {
            return;
        }
        var n = rowsIn(document).filter(function (row) {
            return !row.classList.contains('is-retired');
        }).length;
        el.textContent = n + ' product' + (n === 1 ? '' : 's');
    }

    /** True while the SKU switch is narrowing the page to products still missing a store SKU. */
    function needsSkuListOnly() {
        var toggle = document.querySelector('.fc-sp-incomplete-toggle__input[name="incomplete"]');

        // The switch reads "show all products", so unchecked is the narrowed list.
        return !!toggle && !toggle.checked;
    }

    /* Collapses a finished row out of the list. Height has to be pinned to its measured value
       first, because a transition from `auto` never runs; the negative bottom margin closes the
       list's own 0.75rem gap as it goes, so the rows below slide up smoothly rather than jumping
       once it is removed. The row stays in the DOM so the toolbar tallies still count it. */
    var RETIRE_MS = 320;

    function retireRow(row) {
        if (row.classList.contains('is-retiring') || row.classList.contains('is-retired')) {
            return;
        }
        row.style.height = row.getBoundingClientRect().height + 'px';
        // Read it back, so the pinned height is the transition's start value rather than its end.
        void row.offsetHeight;
        row.classList.add('is-retiring');
        row.style.height = '0px';

        global.setTimeout(function () {
            row.classList.remove('is-retiring');
            row.classList.add('is-retired');
            row.style.height = '';
            refreshCount();
            // The tallies and the Filled Rows filter describe the list, which just got shorter.
            refreshFilledCount();
        }, RETIRE_MS);
    }

    /* products.csv is read whole, edited and written whole on every save, and takes no lock. Two
       saves in flight at once means the second one's read pre-dates the first one's write, so the
       first row's edit is silently dropped — the file stays valid, the change just vanishes. Every
       save on the page therefore queues here: a row's own button, the toolbar's run, and Enter
       inside a SKU field. */
    var saveQueue = Promise.resolve();

    // Saves in flight, row and toolbar alike; the page stays locked until the last one lands.
    var busyCount = 0;
    var busyFocus = null;

    /* Inert rather than disabled, so the tick and Save logic that owns `disabled` is left alone. */
    function lockPage(on) {
        if (!pageRoot) {
            return;
        }
        if (on) {
            closeSuggest();
            closeActionsMenu();
            busyFocus = pageRoot.contains(document.activeElement) ? document.activeElement : null;
        }
        pageRoot.classList.toggle('is-busy', on);
        pageRoot.querySelectorAll('.fc-entries-page__toolbar-form, [data-fc-missing-sku-list]').forEach(function (el) {
            el.toggleAttribute('inert', on);
        });
        // Inert took focus away from the field or button that started the save; hand it back.
        if (!on && busyFocus && busyFocus.isConnected) {
            busyFocus.focus({ preventScroll: true });
        }
        if (!on) {
            busyFocus = null;
        }
    }

    function beginBusy() {
        if (busyCount++ === 0) {
            lockPage(true);
        }
    }

    function endBusy() {
        if (busyCount > 0 && --busyCount === 0) {
            lockPage(false);
        }
    }

    function queueSave(task) {
        var run = saveQueue.then(task, task);
        // A failed save must not poison the queue for the ones behind it.
        saveQueue = run.catch(function () {});

        return run;
    }

    function saveRow(row, quiet) {
        if (!canEdit || row.getAttribute('data-saving') === '1') {
            return Promise.resolve(false);
        }
        var rowIndex = parseInt(row.getAttribute('data-row-index'), 10);
        if (!Number.isFinite(rowIndex)) {
            return Promise.resolve(false);
        }

        beginBusy();
        var btn = row.querySelector('[data-fc-ms-save]');
        row.setAttribute('data-saving', '1');
        row.classList.add('is-saving');
        if (btn) {
            btn.disabled = true;
            btn.classList.add('is-saving');
        }
        // No "Saving..." line: the button spins in place instead (buttons.css `.btn.is-saving`), so the
        // feedback sits where the click landed.
        setRowStatus(row, '', '');

        return queueSave(function () {
            // Read when the turn comes, not when the button was pressed: anything typed while this
            // waited behind another save still reaches the file.
            var fields = {};
            fieldsIn(row).forEach(function (field) {
                var input = inputIn(field);
                if (input) {
                    fields[input.name] = input.value;
                }
            });

            // The body is read inside the queued task, not after it: fetch settles on the headers,
            // and the next save must not start until this one's response is fully in.
            return fetch(API_UPDATE, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ rowIndex: rowIndex, fields: fields, csrf: csrf })
            }).then(function (res) {
                return res.json().then(function (body) {
                    if (!res.ok || !body.ok) {
                        throw new Error((body && body.error) || 'Update failed');
                    }

                    return body;
                });
            });
        })
            .then(function () {
                // Read before the scan marks are cleared below: the retire rule turns on whether
                // Fill put these SKUs here, not on whether someone typed them.
                var wasFilled = row.classList.contains('has-scanned');

                row.classList.remove('is-dirty');
                // The row keeps its place until the next load, so the list cannot jump under the cursor.
                row.classList.add('is-saved');
                // No "Saved" line: the green number badge and left edge already say so, and the
                // text only cleared on the next edit, so it lingered long after it was news.
                setRowStatus(row, '', '');
                // The scan marks have done their job once the row is on disk.
                row.classList.remove('has-scanned');
                fieldsIn(row).forEach(function (field) {
                    field.classList.remove('fc-ms-field--scanned');
                    // The lead has been acted on; the mark would only point at a settled field.
                    field.classList.remove('fc-ms-field--deep');
                    field.removeAttribute('data-fc-ms-deep-count');
                });
                paintRow(row);
                refreshFilledCount();
                // Saved with nothing left over, so the row may have outlived the list it is in.
                // With the SKU switch off the list is "products still missing a SKU", and a
                // completed row no longer belongs there however it was completed. With the switch
                // on the list is every product, where a completed row still belongs — so only the
                // ones Fill worked on clear themselves away.
                if ((needsSkuListOnly() || wasFilled) && fieldsIn(row).every(function (field) {
                    return !field.classList.contains('fc-ms-field--gap');
                })) {
                    retireRow(row);
                }
                var T = global.FcAdminToast;
                if (T && !quiet) {
                    T.success('Saved to products.csv');
                }

                return true;
            })
            .catch(function (err) {
                setRowStatus(row, err.message || 'Save failed', 'error');
                var T = global.FcAdminToast;
                if (T && !quiet) {
                    T.error(err.message || 'Save failed');
                }
                return false;
            })
            .finally(function () {
                row.removeAttribute('data-saving');
                row.classList.remove('is-saving');
                if (btn) {
                    btn.disabled = false;
                    btn.classList.remove('is-saving');
                }
                endBusy();
            });
    }

    /* The toolbar Save: how many rows are ticked, and whether it can be pressed. Every path that
       changes a row's dirty state funnels through here, so the ticks are refreshed first. */
    function refreshSaveAll() {
        refreshPicks();

        var btn = document.querySelector('[data-fc-ms-save-all]');
        if (!btn) {
            return;
        }
        // Mid-run it is the progress readout and stays disabled; the run's finally recomputes it.
        if (btn.getAttribute('data-saving') === '1') {
            return;
        }
        var pending = pickedRows().length;
        btn.disabled = pending === 0;
        btn.setAttribute('aria-disabled', pending === 0 ? 'true' : 'false');
        var label = btn.querySelector('[data-fc-ms-save-all-label]');
        if (label) {
            label.textContent = pending === 0 ? 'Save' : 'Save ' + pending;
        }
    }

    /* A row is tickable only while it has unsaved edits — ticking a row with nothing to write
       would just rewrite products.csv for no reason. A row that has only now become editable is
       ticked for you, so Fill then Save still takes no clicking; saving one clears its tick. */
    function refreshPicks() {
        var selectable = 0;
        var picked = 0;

        rowsIn(document).forEach(function (row) {
            var pick = row.querySelector('[data-fc-ms-pick]');
            if (!pick) {
                return;
            }
            var editable = row.classList.contains('is-dirty');
            if (editable) {
                // Was not selectable a moment ago, so this is the row's first tick.
                if (pick.disabled) {
                    pick.checked = true;
                }
                selectable++;
                if (pick.checked) {
                    picked++;
                }
            } else {
                pick.checked = false;
            }
            pick.disabled = !editable;
            row.classList.toggle('is-picked', pick.checked);
        });

        var all = document.querySelector('[data-fc-ms-pick-all]');
        if (all) {
            all.disabled = selectable === 0;
            all.checked = selectable > 0 && picked === selectable;
            all.indeterminate = picked > 0 && picked < selectable;
        }
    }

    function dirtyRows() {
        return rowsIn(document).filter(function (row) {
            return row.classList.contains('is-dirty');
        });
    }

    /** The rows Save writes: edited and left ticked. */
    function pickedRows() {
        return dirtyRows().filter(function (row) {
            var pick = row.querySelector('[data-fc-ms-pick]');

            return !pick || pick.checked;
        });
    }

    /* products.csv is rewritten whole on every save and takes no lock, so the rows go one at a
       time — sending them together would have each write drop the edits of the one before it. */
    function saveAllDirty(btn) {
        if (!canEdit || btn.getAttribute('data-saving') === '1') {
            return;
        }
        var rows = pickedRows();
        if (rows.length === 0) {
            return;
        }

        // Held across the whole run, so the page does not unlock between one row and the next.
        beginBusy();
        var label = btn.querySelector('[data-fc-ms-save-all-label]');
        var was = label ? label.textContent : '';
        btn.setAttribute('data-saving', '1');
        btn.disabled = true;

        var saved = 0;
        var skipped = 0;
        rows
            .reduce(function (chain, row, i) {
                return chain.then(function () {
                    // Its own Save button may have written it while this run waited its turn, and
                    // every save rewrites the whole file — so don't write it a second time.
                    if (!row.classList.contains('is-dirty')) {
                        skipped++;

                        return undefined;
                    }
                    if (label) {
                        label.textContent = 'Saving ' + (i + 1) + '/' + rows.length;
                    }

                    return saveRow(row, true).then(function (ok) {
                        if (ok) {
                            saved++;
                        }
                    });
                });
            }, Promise.resolve())
            .then(function () {
                var T = global.FcAdminToast;
                if (!T) {
                    return;
                }
                var attempted = rows.length - skipped;
                var failed = attempted - saved;
                if (attempted === 0) {
                    T.show('Nothing left to save — those rows were already written.');
                } else if (saved === 0) {
                    T.error('Nothing saved — ' + failed + ' row' + (failed === 1 ? '' : 's') + ' failed.');
                } else if (failed > 0) {
                    T.show('Saved ' + saved + ' of ' + attempted + ' rows — ' + failed + ' failed.');
                } else {
                    T.success('Saved ' + saved + ' row' + (saved === 1 ? '' : 's') + ' to products.csv');
                }
            })
            .finally(function () {
                btn.removeAttribute('data-saving');
                if (label) {
                    label.textContent = was;
                }
                refreshSaveAll();
                endBusy();
            });
    }

    /* ------------------------------------------------------------------------------ paste */

    /* The number is the ident's ::before, so a click on it lands on the ident itself — as does one in
       the empty space after the name, which is why only the part left of the style tile counts. */
    function rowFromNumberClick(e) {
        var ident = e.target;
        if (!ident.classList || !ident.classList.contains('fc-ms-row__ident')) {
            return null;
        }
        var tile = ident.querySelector('.fc-ms-row__view');
        if (tile && e.clientX >= tile.getBoundingClientRect().left) {
            return null;
        }

        return ident.closest('[data-fc-ms-row]');
    }

    /* Ctrl+click on a row's number: the copied SKU goes into every colour of that row, unsaved, the
       same as typing it would. */
    function pasteIntoRow(row) {
        var T = global.FcAdminToast;
        if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
            if (T) {
                T.error('This browser cannot read the clipboard on this page.');
            }
            return;
        }

        navigator.clipboard.readText().then(
            function (text) {
                var value = SKU ? SKU.normalize(text) : String(text || '').trim();
                if (value === '') {
                    if (T) {
                        T.show('Nothing to paste — copy a SKU first.');
                    }
                    return;
                }
                // A range copied from a sheet arrives as lines and tabs, which an input runs together.
                if (/[\r\n\t]/.test(value)) {
                    if (T) {
                        T.error('The clipboard holds more than one value — copy a single SKU.');
                    }
                    return;
                }
                // Clipboard access can prompt first, and a save started meanwhile would mark this row
                // saved without the paste.
                if (busyCount > 0) {
                    if (T) {
                        T.show('Wait for the save to finish, then try again.');
                    }
                    return;
                }

                var changed = 0;
                fieldsIn(row).forEach(function (field) {
                    var input = inputIn(field);
                    if (input && input.value !== value) {
                        input.value = value;
                        changed++;
                    }
                });
                if (changed === 0) {
                    if (T) {
                        T.show('Every colour in this row already has ' + value + '.');
                    }
                    return;
                }

                row.classList.add('is-dirty');
                row.classList.remove('is-saved');
                setRowStatus(row, '', '');
                paintRow(row);
                refreshFilledCount();
                if (T) {
                    T.success('Pasted ' + value + ' into ' + changed + (changed === 1 ? ' colour' : ' colours') + ' — nothing saved yet.');
                }
            },
            function () {
                if (T) {
                    T.error('Could not read the clipboard — allow clipboard access for this site.');
                }
            }
        );
    }

    /* ---------------------------------------------------------------------------- hydrate */

    function bindRoot(root) {
        if (root.getAttribute('data-fc-ms-bound') === '1') {
            return;
        }
        root.setAttribute('data-fc-ms-bound', '1');
        pageRoot = root;

        // The sidebar stays live during a save; leaving mid-run would drop the rows still queued.
        global.addEventListener('beforeunload', function (e) {
            if (busyCount > 0) {
                e.preventDefault();
                e.returnValue = '';
            }
        });

        root.addEventListener('input', function (e) {
            var filterInput = e.target.closest
                ? e.target.closest('[data-fc-ms-sku-suggest-filter]')
                : null;
            if (filterInput) {
                var list = openSuggestWrap
                    ? openSuggestWrap.querySelector('[data-fc-ms-sku-suggest-list]')
                    : null;
                if (list) {
                    list.innerHTML = suggestListBodyHtml(
                        openSuggestMatches,
                        openSuggestSeed,
                        filterInput.value
                    );
                }
                return;
            }

            var input = e.target.closest ? e.target.closest('.fc-sp-field-control--sku') : null;
            if (!input) {
                return;
            }
            var field = input.closest('[data-fc-ms-field]');
            var row = input.closest('[data-fc-ms-row]');
            if (row) {
                row.classList.add('is-dirty');
                row.classList.remove('is-saved');
                setRowStatus(row, '', '');
            }
            if (field) {
                paintStatus(field);
            }
            // The row chip and the toolbar tally both read gap counts, so keep them live as you type.
            if (row) {
                paintRow(row);
            }
            refreshFilledCount();
        });

        root.addEventListener('change', function (e) {
            var target = e.target;

            var pickAll = target.closest ? target.closest('[data-fc-ms-pick-all]') : null;
            if (pickAll) {
                var want = pickAll.checked;
                rowsIn(root).forEach(function (row) {
                    var pick = row.querySelector('[data-fc-ms-pick]');
                    if (pick && !pick.disabled) {
                        pick.checked = want;
                    }
                });
                refreshSaveAll();
                return;
            }

            if (target.closest && target.closest('[data-fc-ms-pick]')) {
                refreshSaveAll();
                return;
            }

            var toggle = target.closest ? target.closest('[data-fc-ms-only-filled]') : null;
            if (!toggle) {
                return;
            }
            root.classList.toggle('is-only-filled', toggle.checked);
            refreshFilledCount();
        });

        root.addEventListener('click', function (e) {
            var target = e.target;

            if (canEdit && (e.ctrlKey || e.metaKey)) {
                var numberRow = rowFromNumberClick(e);
                if (numberRow) {
                    e.preventDefault();
                    pasteIntoRow(numberRow);
                    return;
                }
            }

            var thumbView = target.closest('[data-fc-ms-thumb-view]');
            if (thumbView) {
                e.preventDefault();
                openThumbGallery(thumbView);
                return;
            }

            var detailsBtn = target.closest('[data-fc-ms-details]');
            if (detailsBtn) {
                e.preventDefault();
                var detailsRowEl = detailsBtn.closest('[data-fc-ms-row]');
                if (detailsRowEl) {
                    openDetails(detailsRowEl, detailsBtn);
                }
                return;
            }

            var actionsToggle = target.closest('[data-fc-ms-actions-toggle]');
            if (actionsToggle) {
                e.preventDefault();
                // Or the document handler below would close it again in the same click.
                e.stopPropagation();
                var menu = actionsMenu();
                var panel = menu ? menu.querySelector('.fc-ms-actions__panel') : null;
                if (panel && panel.hidden) {
                    openActionsMenu(menu);
                } else {
                    closeActionsMenu();
                }
                return;
            }

            var rescanBtn = target.closest('[data-fc-ms-rescan]');
            if (rescanBtn) {
                e.preventDefault();
                closeActionsMenu();
                runRescan(rescanBtn);
                return;
            }

            var deepBtn = target.closest('[data-fc-ms-deep-scan]');
            if (deepBtn) {
                e.preventDefault();
                closeActionsMenu();
                runDeepScan(deepBtn);
                return;
            }

            var clearBtn = target.closest('[data-fc-ms-clear]');
            if (clearBtn) {
                e.preventDefault();
                closeActionsMenu();
                runClear(clearBtn);
                return;
            }

            var downloadBtn = target.closest('[data-fc-ms-download]');
            if (downloadBtn) {
                e.preventDefault();
                closeActionsMenu();
                runDownload(downloadBtn);
                return;
            }

            var scanBtn = target.closest('[data-fc-ms-scan]');
            if (scanBtn) {
                e.preventDefault();
                closeActionsMenu();
                // The index decides found vs missing, so wait for it or the tint would be guesswork.
                if (SKU) {
                    SKU.ensureIndex().then(function () {
                        runScan(root, scanBtn);
                    });
                }
                return;
            }

            var copyBtn = target.closest('[data-fc-sp-copy-for]');
            if (copyBtn) {
                e.preventDefault();
                var control = document.getElementById(copyBtn.getAttribute('data-fc-sp-copy-for'));
                copyFieldButton.copy(control, copyBtn);
                return;
            }

            var previewOpen = target.closest('[data-fc-ms-sku-preview-open]');
            if (previewOpen) {
                e.preventDefault();
                e.stopPropagation();
                openPreview(previewOpen.getAttribute('data-fc-ms-sku-preview-open') || '');
                return;
            }

            var previewClose = target.closest('[data-fc-ms-sku-preview-close]');
            if (previewClose) {
                e.preventDefault();
                e.stopPropagation();
                closePreview();
                return;
            }

            var useBtn = target.closest('[data-fc-ms-sku-use]');
            if (useBtn) {
                e.preventDefault();
                var wrap = useBtn.closest('.fc-sp-field-input-wrap--sku');
                var useInput = wrap ? wrap.querySelector('.fc-sp-field-control--sku') : null;
                if (useInput) {
                    useInput.value = useBtn.getAttribute('data-fc-ms-sku-use') || '';
                    useInput.dispatchEvent(new Event('input', { bubbles: true }));
                    useInput.focus();
                }
                closeSuggest();
                return;
            }

            var checkBtn = target.closest('[data-fc-sp-sku-check]');
            if (checkBtn) {
                e.preventDefault();
                var checkWrap = checkBtn.closest('.fc-sp-field-input-wrap--sku');
                if (openSuggestWrap === checkWrap) {
                    closeSuggest();
                } else {
                    openSuggest(checkWrap);
                }
                return;
            }

            var saveBtn = target.closest('[data-fc-ms-save]:not([data-fc-ms-save-all])');
            if (saveBtn) {
                e.preventDefault();
                var saveRowEl = saveBtn.closest('[data-fc-ms-row]');
                if (saveRowEl) {
                    saveRow(saveRowEl);
                }
                return;
            }

            var saveAllBtn = target.closest('[data-fc-ms-save-all]');
            if (saveAllBtn) {
                e.preventDefault();
                saveAllDirty(saveAllBtn);
                return;
            }
        });

        // Enter saves the row it was pressed in, the way the edit modal's form submit does.
        root.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && (closePreview() || closeSuggest() || closeActionsMenu())) {
                e.preventDefault();
                return;
            }
            var thumb = e.target.closest ? e.target.closest('[data-fc-ms-thumb-view]') : null;
            if (thumb && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                openThumbGallery(thumb);
                return;
            }

            if (e.key !== 'Enter') {
                return;
            }
            var input = e.target.closest ? e.target.closest('.fc-sp-field-control--sku') : null;
            if (!input) {
                return;
            }
            e.preventDefault();
            var row = input.closest('[data-fc-ms-row]');
            if (row) {
                saveRow(row);
            }
        });

        if (!docClickBound) {
            docClickBound = true;
            document.addEventListener('click', function (e) {
                var menu = actionsMenu();
                if (menu && !menu.contains(e.target)) {
                    closeActionsMenu();
                }
                if (!openSuggestWrap) {
                    return;
                }
                if (!openSuggestWrap.contains(e.target)) {
                    closeSuggest();
                }
            });
        }
    }

    function hydrateFromServer(container) {
        var root = (container || document).querySelector('[data-fc-missing-sku-server]');
        if (!root) {
            return;
        }

        var boot = readBootstrap();
        csrf = String(boot.csrf || '');
        canEdit = !!boot.canEdit;
        // Leads belong to the page that asked for them; a re-render has none until Deep Scan runs.
        deepSuggestions = {};

        bindRoot(root);

        if (!SKU) {
            return;
        }
        // Fields render before the catalogue index resolves; ticks and thumbnails land when it does.
        SKU.ensureIndex().then(function () {
            rowsIn(root).forEach(paintRow);
            refreshFilledCount();
        });
    }

    global.FC.PageRegistry.register('products/product-skus', new MissingSkuPage());
})(window);
