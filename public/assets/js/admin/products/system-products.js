/**
 * FC Admin — Store Products page (wc-products-GO.csv / wc-products-JG.csv).
 */
(function (global) {
    'use strict';

    var TABS = ['GO', 'JG'];
    var PRIMARY_COLUMNS = ['Images', 'SKU', 'Name'];
    var SYSTEM_COLUMN_ORDER = ['Images', 'SKU', 'Name'];
    var GALLERY_BODY_CLASS = 'fc-entries-cart-gallery-open';

    var FLASH_KEY = 'fc-system-products-download-flash';

    var flashMessage = new global.FC.util.FlashMessage({
        storageKey: FLASH_KEY,
        noticeSelector: '[data-fc-system-products-notice]',
        defaultRoot: function () {
            return document.querySelector('[data-fc-system-products-server]');
        }
    });

    // NOTE: intentionally registered under the *store-products* route — the
    // route/controller naming is cross-wired throughout this app (route
    // 'products/store-products' renders and hydrates THIS file's page,
    // route 'products/system-products' renders products/store-products.js).
    // This is pre-existing, self-consistent behavior; do not "fix" it here
    // without also updating app/views/admin/layouts/main.php and core/app.js.
    class SystemProductsPage extends global.FC.PageController {
        hydrate(container) {
            hydrateFromServer(container);
        }
    }
    var pageController = new SystemProductsPage();

    function setFlash(message, type) {
        flashMessage.set(message, type);
    }

    function consumeFlash() {
        return flashMessage.consume();
    }

    function showHeaderNotice(root, flashData) {
        flashMessage.renderInto(root, flashData);
    }

    function orderSystemProductColumns(cols) {
        var ordered = [];
        cols = cols.filter(function (col) {
            return col !== 'ID';
        });
        SYSTEM_COLUMN_ORDER.forEach(function (col) {
            if (cols.indexOf(col) !== -1) {
                ordered.push(col);
            }
        });
        cols.forEach(function (col) {
            if (ordered.indexOf(col) === -1) {
                ordered.push(col);
            }
        });
        return ordered;
    }

    function parseImageUrls(val) {
        return String(val || '')
            .split(',')
            .map(function (part) {
                return part.trim();
            })
            .filter(Boolean);
    }

    function encodeDataAttr(value) {
        return escapeHtml(JSON.stringify(value));
    }

    var FILTER_URL_KEYS = {
        source: 'source',
        q: 'q'
    };

    var lightbox = new global.FC.components.ImageLightbox({
        bodyOpenClass: GALLERY_BODY_CLASS,
        closeOnBackdrop: false
    });

    function openGalleryModal(urls, title, startIndex) {
        if (!urls || !urls.length) {
            return;
        }
        var caption = title || 'Product images';
        var slides = urls.map(function (url) {
            return { url: url, caption: caption };
        });
        lightbox.open(slides, startIndex || 0, { ariaLabel: caption, focusClose: false });
    }

    function closeGalleryModal() {
        lightbox.close();
    }

    function destroyGalleryModal() {
        closeGalleryModal();
    }

    function apiUrl(source) {
        return fcApiUrl('products', 'action=system-products&source=' + encodeURIComponent(source));
    }

    function readFiltersFromUrl() {
        var params = new URLSearchParams(window.location.search);
        var source = String(params.get(FILTER_URL_KEYS.source) || 'GO')
            .trim()
            .toUpperCase();
        if (TABS.indexOf(source) === -1) {
            source = 'GO';
        }

        return {
            source: source,
            q: params.get(FILTER_URL_KEYS.q) || ''
        };
    }

    function syncFiltersToUrl(source, q) {
        var params = new URLSearchParams();
        if (source && source !== 'GO') {
            params.set(FILTER_URL_KEYS.source, source);
        }
        if (q) {
            params.set(FILTER_URL_KEYS.q, q);
        }

        var search = params.toString();
        var nextUrl = window.location.pathname + (search ? '?' + search : '');
        var currentUrl = window.location.pathname + window.location.search;
        if (nextUrl === currentUrl) {
            return;
        }

        var state =
            window.history.state && typeof window.history.state === 'object'
                ? window.history.state
                : {};
        window.history.replaceState(state, '', nextUrl);
    }

    var escapeHtml = global.FC.util.escapeHtml;

    var formatHeader = global.FC.util.formatHeader;

    function applySearchFilter(rows, query) {
        if (!query) {
            return rows;
        }
        var q = query.toLowerCase();
        return rows.filter(function (row) {
            return Object.keys(row).some(function (key) {
                if (key === '_rowIndex') {
                    return false;
                }
                return String(row[key] || '')
                    .toLowerCase()
                    .indexOf(q) !== -1;
            });
        });
    }

    function renderLoading() {
        return (
            '<div class="flex flex-col items-center justify-center gap-3 p-12 text-slate-500">' +
            '<i class="fa-solid fa-spinner fa-spin text-2xl text-indigo-500" aria-hidden="true"></i>' +
            '<p class="text-sm">Loading store products…</p>' +
            '</div>'
        );
    }

    function renderError(message) {
        return (
            '<div class="m-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">' +
            '<p class="font-semibold">Could not load store products</p>' +
            '<p class="mt-1 text-sm">' +
            escapeHtml(message) +
            '</p>' +
            '</div>'
        );
    }

    function formatCellValue(col, val, row) {
        if (val === '') {
            return { html: '—', empty: true };
        }

        if (col === 'Images') {
            var urls = parseImageUrls(val);
            var productName =
                row && (row.Name || row.SKU) ? String(row.Name || row.SKU) : 'Product images';

            if (!urls.length) {
                return {
                    html:
                        '<div class="fc-sys-images-fill">' +
                        '<span class="fc-sys-images-placeholder" title="No images">' +
                        '<i class="fa-solid fa-image" aria-hidden="true"></i>' +
                        '<span class="sr-only">No images</span></span></div>',
                    empty: true
                };
            }

            var thumbUrl = urls[0];
            var extraCount = urls.length > 1 ? urls.length - 1 : 0;
            return {
                html:
                    '<div class="fc-sys-images-fill">' +
                    '<button type="button" class="fc-sys-images-trigger" data-fc-sys-images="' +
                    encodeDataAttr(urls) +
                    '" data-fc-sys-images-title="' +
                    escapeHtml(productName) +
                    '" aria-label="View ' +
                    String(urls.length) +
                    (urls.length === 1 ? ' image' : ' images') +
                    ' for ' +
                    escapeHtml(productName) +
                    '">' +
                    '<img src="' +
                    escapeHtml(thumbUrl) +
                    '" alt="" class="fc-sys-images-thumb" loading="lazy" decoding="async" />' +
                    '<span class="fc-sys-images-overlay" aria-hidden="true">' +
                    '<i class="fa-solid fa-magnifying-glass-plus"></i></span>' +
                    (extraCount
                        ? '<span class="fc-sys-images-badge">+' + String(extraCount) + '</span>'
                        : '') +
                    '</button></div>',
                empty: false
            };
        }

        if (col === 'Name') {
            return {
                html:
                    '<span class="block max-w-md truncate" title="' +
                    escapeHtml(val) +
                    '">' +
                    escapeHtml(val) +
                    '</span>',
                empty: false
            };
        }

        if (col === 'SKU') {
            return {
                html:
                    '<span class="fc-sys-sku-value block text-sm text-slate-800">' +
                    escapeHtml(val) +
                    '</span>',
                empty: false
            };
        }

        return { html: escapeHtml(val), empty: false };
    }

    function buildTable(columns, rows) {
        var colgroup = columns
            .map(function (col) {
                var isPrimary = PRIMARY_COLUMNS.indexOf(col) !== -1;
                var widthClass =
                    col === 'ID'
                        ? 'fc-sys-id-col'
                        : col === 'Images'
                        ? 'fc-sys-images-col'
                        : col === 'SKU'
                          ? 'fc-sys-sku-col'
                          : col === 'Name'
                            ? 'fc-sys-name-col'
                          : isPrimary
                            ? 'min-w-[8rem]'
                            : 'min-w-[6rem]';
                return '<col class="' + widthClass + '" />';
            })
            .join('');

        var thead =
            '<thead class="fc-sp-table-head text-left">' +
            '<tr>' +
            columns
                .map(function (col, colIndex) {
                    var sticky =
                        colIndex === 0
                            ? ' fc-sp-sticky fc-sp-sticky-col relative'
                            : '';
                    return (
                        '<th scope="col" class="' +
                        (col === 'Images'
                            ? 'fc-sys-images-cell '
                            : col === 'SKU'
                              ? 'fc-sys-sku-cell '
                              : col === 'Name'
                                ? 'fc-sys-name-cell '
                                : 'whitespace-nowrap ') +
                        'px-3 py-2' +
                        (col === 'Images' ? ' fc-sys-images-cell--head' : '') +
                        sticky +
                        '">' +
                        escapeHtml(formatHeader(col)) +
                        '</th>'
                    );
                })
                .join('') +
            '</tr></thead>';

        var tbody =
            '<tbody class="divide-y divide-slate-100 text-sm text-slate-700">' +
            rows
                .map(function (row, rowIdx) {
                    var stripeBg = rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
                    return (
                        '<tr class="' +
                        stripeBg +
                        '/50">' +
                        columns
                            .map(function (col, colIndex) {
                                var val = row[col] != null ? row[col] : '';
                                var formatted = formatCellValue(col, val, row);
                                var sticky =
                                    colIndex === 0
                                        ? ' fc-sp-sticky fc-sp-sticky-col relative ' + stripeBg
                                        : '';
                                return (
                                    '<td class="border-b border-slate-100' +
                                    sticky +
                                    (formatted.empty && col !== 'Images' ? ' text-slate-300' : '') +
                                    (col === 'Images' ? ' fc-sys-images-cell' : ' px-3 py-2') +
                                    (col === 'SKU' ? ' fc-sys-sku-cell' : '') +
                                    (col === 'Name' ? ' fc-sys-name-cell' : '') +
                                    (col === 'Name' || col === 'Images' || col === 'SKU'
                                        ? ''
                                        : ' whitespace-nowrap') +
                                    '">' +
                                    formatted.html +
                                    '</td>'
                                );
                            })
                            .join('') +
                        '</tr>'
                    );
                })
                .join('') +
            '</tbody>';

        return (
            '<div class="fc-sp-table-layout flex min-h-0 flex-1 flex-col">' +
            '<div class="fc-system-products-scroll fc-sp-table-body fc-sp-hide-x-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto">' +
            '<table class="fc-system-products-table fc-system-products-table--fixed w-full border-collapse text-left">' +
            '<colgroup>' +
            colgroup +
            '</colgroup>' +
            thead +
            tbody +
            '</table></div>' +
            '<div class="fc-sp-bottom-scrollbar" aria-label="Scroll table horizontally">' +
            '<div class="fc-sp-bottom-scrollbar-spacer h-px"></div>' +
            '</div></div>'
        );
    }

    function renderPage(initialData) {
        var urlFilters = readFiltersFromUrl();
        var activeTab = initialData.source || urlFilters.source || 'GO';
        var tabCache = {};
        tabCache[activeTab] = initialData;
        var columns = orderSystemProductColumns(initialData.columns || []);
        var allRows = (initialData.rows || []).slice();
        var searchQuery = urlFilters.q;
        var bottomScrollSync = null;
        var filterUrlSyncTimer = null;

        var shell =
            '<div class="flex h-full min-h-0 flex-col">' +
            '<div class="fc-gallery-page__tabs"><div class="btn-group fc-system-products-tabs" role="tablist" aria-label="Store product source">' +
            TABS.map(function (tab) {
                var isActive = tab === activeTab;
                var cached = tabCache[tab];
                var countText = '…';
                var countHidden = false;
                if (cached) {
                    var total = Number(cached.total || 0);
                    countText = String(total);
                    countHidden = !(total > 0);
                }
                return (
                    '<button type="button" role="tab" data-fc-sys-tab="' +
                    tab +
                    '" aria-selected="' +
                    (isActive ? 'true' : 'false') +
                    '" class="btn btn-sm btn-light fc-system-products-tab' +
                    (isActive ? ' is-active' : '') +
                    '">' +
                    '<span>' +
                    tab +
                    '</span>' +
                    '<span class="fc-btn-count" data-fc-sys-tab-count="' +
                    tab +
                    '"' +
                    (countHidden ? ' hidden' : '') +
                    '>' +
                    countText +
                    '</span></button>'
                );
            }).join('') +
            '</div></div>' +
            '<div class="fc-entries-page__toolbar fc-sp-toolbar fc-admin-sticky-header sticky top-0 z-20">' +
            '<div class="fc-entries-page__toolbar-row">' +
            '<label class="fc-entries-page__search-wrap">' +
            '<i class="fa-solid fa-magnifying-glass fc-entries-page__search-icon" aria-hidden="true"></i>' +
            '<input type="search" id="fc-system-products-search" class="fc-entries-page__search" placeholder="Search products…" aria-label="Search products" autocomplete="off">' +
            '</label>' +
            '<button type="button" id="fc-system-products-clear-search" class="btn btn-sm btn-light fw-semibold fc-entries-clear-filters" disabled><span>Clear Search</span></button>' +
            '</div>' +
            '<div class="fc-entries-page__count fc-sys-toolbar-meta">' +
            '<span><span id="fc-system-products-count">' +
            allRows.length +
            '</span> Items</span>' +
            '<span id="fc-system-products-file" class="fc-sys-toolbar-meta__file">' +
            escapeHtml(initialData.file || '') +
            '</span>' +
            '</div>' +
            '</div>' +
            '<div id="fc-system-products-table-wrap" class="flex min-h-0 flex-1 flex-col overflow-hidden"></div>' +
            '</div>';

        function getVisibleRows() {
            return applySearchFilter(allRows, searchQuery);
        }

        function hasActiveSearch() {
            return searchQuery.length > 0;
        }

        function refreshClearSearchButton() {
            var clearBtn = document.getElementById('fc-system-products-clear-search');
            if (clearBtn) {
                var searchOn = hasActiveSearch();
                clearBtn.disabled = !searchOn;
                clearBtn.classList.toggle('btn-dark', searchOn);
                clearBtn.classList.toggle('btn-light', !searchOn);
            }
        }

        function clearSearch() {
            searchQuery = '';
            var searchInput = document.getElementById('fc-system-products-search');
            if (searchInput) {
                searchInput.value = '';
            }
            refreshClearSearchButton();
        }

        function scheduleFilterUrlSync(immediate) {
            if (filterUrlSyncTimer) {
                window.clearTimeout(filterUrlSyncTimer);
                filterUrlSyncTimer = null;
            }
            if (immediate) {
                syncFiltersToUrl(activeTab, searchQuery);
                return;
            }
            filterUrlSyncTimer = window.setTimeout(function () {
                filterUrlSyncTimer = null;
                syncFiltersToUrl(activeTab, searchQuery);
            }, 300);
        }

        function refreshResults(options) {
            options = options || {};
            refreshClearSearchButton();
            paintTable(getVisibleRows());
            if (options.syncUrl !== false) {
                scheduleFilterUrlSync(options.immediateUrlSync);
            }
        }

        function setTabCountBadge(el, total) {
            if (!el) {
                return;
            }
            var count = Number(total || 0);
            if (!isFinite(count) || count < 0) {
                count = 0;
            }
            el.textContent = String(count);
            if (count > 0) {
                el.hidden = false;
                el.removeAttribute('hidden');
            } else {
                el.hidden = true;
                el.setAttribute('hidden', '');
            }
        }

        function updateTabCounts() {
            TABS.forEach(function (tab) {
                var el = document.querySelector('[data-fc-sys-tab-count="' + tab + '"]');
                if (el && tabCache[tab]) {
                    setTabCountBadge(el, tabCache[tab].total || 0);
                }
            });
        }

        function setActiveTabUi(tab) {
            document.querySelectorAll('[data-fc-sys-tab]').forEach(function (btn) {
                var isActive = btn.getAttribute('data-fc-sys-tab') === tab;
                btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
                btn.classList.toggle('is-active', isActive);
                btn.classList.toggle('bg-white', isActive);
                btn.classList.toggle('text-slate-900', isActive);
                btn.classList.toggle('shadow-sm', isActive);
                btn.classList.toggle('text-slate-600', !isActive);
            });
        }

        function destroyBottomHorizontalScroll() {
            if (!bottomScrollSync) {
                return;
            }
            window.removeEventListener('resize', bottomScrollSync.onResize);
            if (bottomScrollSync.scrollEl) {
                bottomScrollSync.scrollEl.removeEventListener('scroll', bottomScrollSync.onScrollMain);
            }
            if (bottomScrollSync.barEl) {
                bottomScrollSync.barEl.removeEventListener('scroll', bottomScrollSync.onScrollBar);
            }
            bottomScrollSync = null;
        }

        function initBottomHorizontalScroll(wrap) {
            destroyBottomHorizontalScroll();

            var scrollEl = wrap.querySelector('.fc-system-products-scroll');
            var barEl = wrap.querySelector('.fc-sp-bottom-scrollbar');
            var spacer = wrap.querySelector('.fc-sp-bottom-scrollbar-spacer');
            if (!scrollEl || !barEl || !spacer) {
                return;
            }

            var syncing = false;

            function updateSpacer() {
                spacer.style.width = scrollEl.scrollWidth + 'px';
                if (!syncing) {
                    syncing = true;
                    barEl.scrollLeft = scrollEl.scrollLeft;
                    syncing = false;
                }
            }

            function onScrollMain() {
                if (syncing) {
                    return;
                }
                syncing = true;
                barEl.scrollLeft = scrollEl.scrollLeft;
                syncing = false;
            }

            function onScrollBar() {
                if (syncing) {
                    return;
                }
                syncing = true;
                scrollEl.scrollLeft = barEl.scrollLeft;
                syncing = false;
            }

            function onResize() {
                updateSpacer();
            }

            scrollEl.addEventListener('scroll', onScrollMain, { passive: true });
            barEl.addEventListener('scroll', onScrollBar, { passive: true });
            window.addEventListener('resize', onResize);

            updateSpacer();
            window.requestAnimationFrame(updateSpacer);
            window.setTimeout(updateSpacer, 150);

            bottomScrollSync = {
                scrollEl: scrollEl,
                barEl: barEl,
                onScrollMain: onScrollMain,
                onScrollBar: onScrollBar,
                onResize: onResize
            };
        }

        function paintTable(rows) {
            var wrap = document.getElementById('fc-system-products-table-wrap');
            var countEl = document.getElementById('fc-system-products-count');
            if (!wrap) {
                return;
            }

            destroyBottomHorizontalScroll();

            if (!rows.length) {
                wrap.innerHTML =
                    '<p class="p-8 text-center text-sm text-slate-500">No store products match your search.</p>';
            } else {
                wrap.innerHTML = buildTable(columns, rows);
                initBottomHorizontalScroll(wrap);
            }

            if (countEl) {
                countEl.textContent =
                    rows.length === allRows.length
                        ? String(allRows.length)
                        : rows.length + ' of ' + allRows.length;
            }
        }

        function applyTabData(data) {
            activeTab = data.source || activeTab;
            columns = orderSystemProductColumns(data.columns || []);
            allRows = (data.rows || []).slice();
            tabCache[activeTab] = data;

            var fileEl = document.getElementById('fc-system-products-file');
            if (fileEl) {
                fileEl.textContent = data.file || '';
            }

            var searchInput = document.getElementById('fc-system-products-search');
            if (searchInput) {
                searchQuery = searchInput.value.trim();
            }

            setActiveTabUi(activeTab);
            updateTabCounts();
            refreshResults({ syncUrl: false });
        }

        function loadTab(tab) {
            if (tabCache[tab]) {
                applyTabData(tabCache[tab]);
                scheduleFilterUrlSync(true);
                return Promise.resolve();
            }

            var wrap = document.getElementById('fc-system-products-table-wrap');
            if (wrap) {
                wrap.innerHTML = renderLoading();
            }

            return fetch(apiUrl(tab), {
                method: 'GET',
                headers: { Accept: 'application/json' },
                credentials: 'same-origin'
            })
                .then(function (res) {
                    return res.json().then(function (body) {
                        if (!res.ok) {
                            throw new Error((body && body.error) || 'Request failed');
                        }
                        return body;
                    });
                })
                .then(function (data) {
                    if (!data.ok) {
                        throw new Error(data.error || 'Failed to load store products');
                    }
                    applyTabData(data);
                    scheduleFilterUrlSync(true);
                })
                .catch(function (err) {
                    if (wrap) {
                        wrap.innerHTML = renderError(err.message || 'Unknown error');
                    }
                });
        }

        function bindControls() {
            var tableWrap = document.getElementById('fc-system-products-table-wrap');
            if (tableWrap && !tableWrap.dataset.fcSysGalleryBound) {
                tableWrap.dataset.fcSysGalleryBound = '1';
                tableWrap.addEventListener('click', function (e) {
                    var btn = e.target.closest('[data-fc-sys-images]');
                    if (!btn) {
                        return;
                    }
                    e.preventDefault();
                    var raw = btn.getAttribute('data-fc-sys-images');
                    var urls = [];
                    try {
                        urls = JSON.parse(raw || '[]');
                    } catch (err) {
                        urls = [];
                    }
                    if (!Array.isArray(urls) || !urls.length) {
                        return;
                    }
                    openGalleryModal(
                        urls,
                        btn.getAttribute('data-fc-sys-images-title') || 'Product images',
                        0
                    );
                });
            }

            var tabList = document.querySelector('[role="tablist"][aria-label="Store product source"]');
            if (tabList) {
                tabList.addEventListener('click', function (e) {
                    var btn = e.target.closest('[data-fc-sys-tab]');
                    if (!btn) {
                        return;
                    }
                    var tab = btn.getAttribute('data-fc-sys-tab');
                    if (!tab || tab === activeTab) {
                        return;
                    }
                    loadTab(tab);
                });

                tabList.addEventListener('keydown', function (e) {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') {
                        return;
                    }
                    e.preventDefault();
                    var tabs = Array.prototype.slice.call(tabList.querySelectorAll('[data-fc-sys-tab]'));
                    var current = tabs.findIndex(function (btn) {
                        return btn.getAttribute('aria-selected') === 'true';
                    });
                    var next =
                        e.key === 'ArrowRight'
                            ? tabs[(current + 1) % tabs.length]
                            : tabs[(current - 1 + tabs.length) % tabs.length];
                    if (next) {
                        loadTab(next.getAttribute('data-fc-sys-tab'));
                        next.focus();
                    }
                });
            }

            var searchInput = document.getElementById('fc-system-products-search');
            if (searchInput) {
                searchInput.value = searchQuery;
                searchInput.addEventListener('input', function () {
                    searchQuery = searchInput.value.trim();
                    refreshClearSearchButton();
                    refreshResults({ immediateUrlSync: false });
                });
            }

            var clearBtn = document.getElementById('fc-system-products-clear-search');
            if (clearBtn) {
                clearBtn.addEventListener('click', function () {
                    clearSearch();
                    refreshResults({ immediateUrlSync: true });
                });
            }
        }

        function prefetchOtherTabs() {
            TABS.forEach(function (tab) {
                if (tabCache[tab]) {
                    return;
                }
                fetch(apiUrl(tab), {
                    method: 'GET',
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin'
                })
                    .then(function (res) {
                        return res.json();
                    })
                    .then(function (data) {
                        if (data && data.ok) {
                            tabCache[tab] = data;
                            updateTabCounts();
                        }
                    })
                    .catch(function () {
                        /* ignore prefetch errors */
                    });
            });
        }

        return {
            html: shell,
            init: function () {
                bindControls();
                refreshResults({ syncUrl: false });
                updateTabCounts();
                prefetchOtherTabs();
            },
            destroy: function () {
                if (filterUrlSyncTimer) {
                    window.clearTimeout(filterUrlSyncTimer);
                    filterUrlSyncTimer = null;
                }
                destroyBottomHorizontalScroll();
                destroyGalleryModal();
            }
        };
    }

    function loadSystemProducts(container) {
        if (!container) {
            return Promise.resolve();
        }

        if (container.querySelector('[data-fc-system-products-server]')) {
            return hydrateFromServer(container);
        }

        if (typeof global.fcAdminUrl === 'function') {
            global.location.href = global.fcAdminUrl('products/system-products');
            return Promise.resolve();
        }

        var urlFilters = readFiltersFromUrl();
        container.innerHTML = renderLoading();

        return fetch(apiUrl(urlFilters.source), {
            method: 'GET',
            headers: { Accept: 'application/json' },
            credentials: 'same-origin'
        })
            .then(function (res) {
                return res.json().then(function (data) {
                    if (!res.ok) {
                        throw new Error((data && data.error) || 'Request failed');
                    }
                    return data;
                });
            })
            .then(function (data) {
                if (!data.ok) {
                    throw new Error(data.error || 'Failed to load store products');
                }
                var page = renderPage(data);
                container.innerHTML = page.html;
                pageController.destroy = page.destroy;
                page.init();
                window.requestAnimationFrame(function () {
                    window.dispatchEvent(new Event('resize'));
                });
            })
            .catch(function (err) {
                container.innerHTML = renderError(err.message || 'Unknown error');
            });
    }

    function readBootstrapData() {
        var el = document.getElementById('fc-system-products-bootstrap');
        if (!el) {
            return null;
        }

        try {
            return JSON.parse(el.textContent || '');
        } catch (e) {
            return null;
        }
    }

    function bindProductDownload() {
        var openTrigger = document.querySelector('[data-fc-products-download-open]');
        var modal = document.querySelector('[data-fc-products-download-modal]');
        if (!openTrigger || !modal || modal.dataset.fcDownloadBound === '1') {
            return;
        }
        modal.dataset.fcDownloadBound = '1';

        var data = readBootstrapData() || {};
        var source = String(data.source || 'GO').toUpperCase();
        var csrf = String(data.csrf || '');
        var dropdown = document.querySelector('[data-fc-products-download-dropdown]');
        var toggle = dropdown ? dropdown.querySelector('[data-fc-products-download-toggle]') : null;
        var panel = dropdown ? dropdown.querySelector('.fc-products-download-dropdown__panel') : null;
        var csvTrigger = dropdown ? dropdown.querySelector('[data-fc-products-download-csv]') : null;
        var importTrigger = dropdown ? dropdown.querySelector('[data-fc-products-import-csv]') : null;
        var importInput = dropdown ? dropdown.querySelector('[data-fc-products-import-input]') : null;
        var dialog = modal.querySelector('.fc-products-download-modal__dialog');
        var startButton = modal.querySelector('[data-fc-products-download-start]');
        var startLabel = startButton ? startButton.querySelector('span') : null;
        var cancelButton = modal.querySelector('[data-fc-products-download-cancel]');
        var cancelLabel = cancelButton ? cancelButton.querySelector('span') : null;
        var closeButtons = modal.querySelectorAll('[data-fc-products-download-close]');
        var progress = modal.querySelector('[data-fc-products-download-progress]');
        var intro = modal.querySelector('[data-fc-products-download-intro]');
        var errorEl = modal.querySelector('[data-fc-products-download-error]');
        var statusEl = modal.querySelector('[data-fc-products-download-status]');
        var percentEl = modal.querySelector('[data-fc-products-download-percent]');
        var trackEl = modal.querySelector('[data-fc-products-download-track]');
        var barEl = modal.querySelector('[data-fc-products-download-bar]');
        var sourceEl = modal.querySelector('[data-fc-products-download-source]');
        var countEl = modal.querySelector('[data-fc-products-download-count]');
        var pageEl = modal.querySelector('[data-fc-products-download-page]');
        var workingEl = modal.querySelector('[data-fc-products-download-working]');
        var finalEl = modal.querySelector('[data-fc-products-download-final]');
        var elapsedEl = modal.querySelector('[data-fc-products-download-elapsed]');
        var messageEl = modal.querySelector('[data-fc-products-download-message]');
        var running = false;
        var complete = false;
        var completedThisRun = false;
        var currentJob = null;
        var previousFocus = null;

        function closeDownloadMenu() {
            if (!dropdown || !toggle || !panel) {
                return;
            }
            panel.hidden = true;
            panel.style.top = '';
            panel.style.left = '';
            panel.style.right = '';
            panel.style.minWidth = '';
            toggle.setAttribute('aria-expanded', 'false');
            dropdown.classList.remove('is-open');
        }

        function positionDownloadMenu() {
            if (!toggle || !panel || panel.hidden) {
                return;
            }
            var rect = toggle.getBoundingClientRect();
            var gap = 6;
            var minWidth = Math.max(rect.width, 200);
            panel.style.minWidth = minWidth + 'px';
            panel.style.right = 'auto';
            // Measure after showing so we can flip if needed.
            panel.style.top = (rect.bottom + gap) + 'px';
            panel.style.left = Math.max(8, rect.right - minWidth) + 'px';

            var panelRect = panel.getBoundingClientRect();
            var viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
            var viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;

            if (panelRect.right > viewportWidth - 8) {
                panel.style.left = Math.max(8, viewportWidth - panelRect.width - 8) + 'px';
            }
            if (panelRect.bottom > viewportHeight - 8) {
                var aboveTop = rect.top - gap - panelRect.height;
                if (aboveTop >= 8) {
                    panel.style.top = aboveTop + 'px';
                }
            }
        }

        function openDownloadMenu() {
            if (!dropdown || !toggle || !panel) {
                return;
            }
            panel.hidden = false;
            toggle.setAttribute('aria-expanded', 'true');
            dropdown.classList.add('is-open');
            positionDownloadMenu();
        }

        function csvDownloadUrl() {
            return fcApiUrl(
                'products',
                'action=download-products-csv&source=' + encodeURIComponent(source)
            );
        }

        function downloadCsvFile() {
            if (csvTrigger && (csvTrigger.disabled || csvTrigger.getAttribute('aria-disabled') === 'true')) {
                return;
            }
            closeDownloadMenu();
            var link = document.createElement('a');
            link.href = csvDownloadUrl();
            link.download = csvTrigger
                ? String(csvTrigger.getAttribute('data-fc-products-csv-name') || ('wc-products-' + source + '.csv'))
                : ('wc-products-' + source + '.csv');
            link.rel = 'noopener';
            document.body.appendChild(link);
            link.click();
            link.remove();
        }

        var toast = global.FC.util.toastProductsCatalogue;

        function importCsvFile(file) {
            if (!file) {
                return;
            }
            var name = String(file.name || '').toLowerCase();
            if (!name.endsWith('.csv')) {
                toast('error', 'Only .csv files can be imported.');
                return;
            }

            closeDownloadMenu();
            toast('saving', 'Importing CSV…');

            var formData = new FormData();
            formData.append('source', source);
            formData.append('csrf', csrf);
            formData.append('file', file);

            fetch(fcApiUrl('products', 'action=import-products-csv'), {
                method: 'POST',
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
                body: formData
            })
                .then(function (response) {
                    return response.json().catch(function () {
                        return { ok: false, error: 'Invalid server response.' };
                    }).then(function (body) {
                        if (!response.ok || !body.ok) {
                            throw new Error((body && body.error) || 'Could not import CSV.');
                        }
                        return body;
                    });
                })
                .then(function (body) {
                    toast('success', body.message || 'CSV imported successfully.');
                    window.setTimeout(function () {
                        window.location.reload();
                    }, 600);
                })
                .catch(function (error) {
                    toast('error', (error && error.message) || 'Could not import CSV.');
                })
                .then(function () {
                    if (importInput) {
                        importInput.value = '';
                    }
                });
        }

        if (toggle && panel) {
            toggle.addEventListener('click', function (event) {
                event.preventDefault();
                event.stopPropagation();
                if (panel.hidden) {
                    openDownloadMenu();
                } else {
                    closeDownloadMenu();
                }
            });
            panel.addEventListener('click', function (event) {
                event.stopPropagation();
            });
            document.addEventListener('click', function () {
                closeDownloadMenu();
            });
            window.addEventListener('resize', function () {
                if (!panel.hidden) {
                    positionDownloadMenu();
                }
            });
            window.addEventListener('scroll', function () {
                if (!panel.hidden) {
                    positionDownloadMenu();
                }
            }, true);
        }

        if (csvTrigger) {
            csvTrigger.addEventListener('click', function (event) {
                event.preventDefault();
                event.stopPropagation();
                downloadCsvFile();
            });
        }

        if (importTrigger && importInput) {
            importTrigger.addEventListener('click', function (event) {
                event.preventDefault();
                event.stopPropagation();
                closeDownloadMenu();
                importInput.click();
            });
            importInput.addEventListener('change', function () {
                var file = importInput.files && importInput.files[0] ? importInput.files[0] : null;
                importCsvFile(file);
            });
        }

        // Backups: the copies of this tab's catalogue in writable/backups/store-products; a restore reloads the page.
        var backupsTrigger = dropdown ? dropdown.querySelector('[data-fc-backups-open]') : null;
        if (backupsTrigger) {
            backupsTrigger.addEventListener('click', function (event) {
                event.preventDefault();
                event.stopPropagation();
                closeDownloadMenu();
                var catalogue = 'wc-products-' + source + '.csv';
                global.FcAdminBackups.open({
                    csrf: csrf,
                    module: 'products',
                    actions: {
                        list: 'system-products-backups',
                        create: 'create-system-products-backup',
                        restore: 'restore-system-products-backup',
                        delete: 'delete-system-products-backup',
                        download: 'download-system-products-backup'
                    },
                    params: { source: source },
                    nothingNew: 'Nothing new to save: ' + catalogue + ' still matches the newest copy.',
                    nothingYet: 'There is no ' + catalogue + ' to back up yet.',
                    restored: function (message) {
                        setFlash(message, 'success');
                        window.location.reload();
                    }
                });
            });
        }

        function endpoint(action, query) {
            var suffix = 'action=' + encodeURIComponent(action);
            if (query) {
                suffix += '&' + query;
            }
            return fcApiUrl('products', suffix);
        }

        function request(action, payload) {
            return fetch(endpoint(action), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json'
                },
                credentials: 'same-origin',
                body: JSON.stringify(payload)
            }).then(function (response) {
                return response.json().catch(function () {
                    return { ok: false, error: 'Invalid server response.' };
                }).then(function (body) {
                    if (!response.ok || !body.ok) {
                        var error = new Error(body.error || 'Product download failed.');
                        error.job = body.job || null;
                        throw error;
                    }
                    return body;
                });
            });
        }

        function number(value) {
            return Number(value || 0).toLocaleString();
        }

        function paint(job) {
            if (!job) {
                return;
            }
            currentJob = job;
            var percent = Math.max(0, Math.min(100, Number(job.percent || 0)));
            var processed = Number(job.processed || 0);
            var total = job.total == null ? null : Number(job.total);
            var page = Number(job.page || 0);
            var totalPages = job.totalPages == null ? null : Number(job.totalPages);
            var status = String(job.status || 'idle');

            if (progress) {
                progress.hidden = status === 'idle';
            }
            if (intro) {
                intro.hidden = status !== 'idle';
            }
            if (statusEl) {
                statusEl.textContent = status === 'complete'
                    ? 'Download complete'
                    : (status === 'failed'
                        ? 'Download failed'
                        : (status === 'cancelled'
                            ? 'Download cancelled'
                            : 'Downloading ' + source + ' products'));
            }
            if (percentEl) {
                percentEl.textContent = percent + '%';
            }
            if (trackEl) {
                trackEl.setAttribute('aria-valuenow', String(percent));
            }
            if (barEl) {
                barEl.style.width = percent + '%';
            }
            if (sourceEl) {
                sourceEl.textContent = job.store || source;
            }
            if (countEl) {
                countEl.textContent = number(processed)
                    + (total === null ? ' products' : ' of ' + number(total) + ' products');
            }
            if (pageEl) {
                pageEl.textContent = page > 0
                    ? String(page) + (totalPages === null ? '' : ' of ' + totalPages)
                    : 'Waiting';
            }
            if (workingEl) {
                workingEl.textContent = job.workingFile || 'wc-products-' + source + '-downloading.csv';
            }
            if (finalEl) {
                finalEl.textContent = job.finalFile || 'wc-products-' + source + '.csv';
            }
            if (elapsedEl) {
                elapsedEl.textContent = number(job.elapsedSeconds || 0) + 's';
            }
            if (messageEl) {
                messageEl.textContent = job.message || '';
            }

            complete = status === 'complete';
            if (startLabel && !running) {
                startLabel.textContent = completedThisRun ? 'Reload products' : 'Start download';
            }
            if (startButton && !running) {
                startButton.disabled = false;
                startButton.hidden = false;
            }
            if (cancelButton && !running) {
                cancelButton.hidden = status !== 'running';
                cancelButton.disabled = false;
            }
        }

        function resetStartButton() {
            if (startButton) {
                startButton.disabled = false;
                startButton.hidden = false;
            }
            if (startLabel) {
                startLabel.textContent = completedThisRun ? 'Reload products' : 'Start download';
            }
            if (cancelButton) {
                cancelButton.hidden = true;
                cancelButton.disabled = false;
            }
            closeButtons.forEach(function (button) {
                button.disabled = false;
            });
        }

        function startAutoReloadCountdown(seconds, flashMessage) {
            if (startButton) {
                startButton.disabled = true;
            }
            var remaining = seconds;

            function render() {
                if (startLabel) {
                    startLabel.textContent =
                        'Page reload in ' + remaining + ' second' + (remaining === 1 ? '' : 's') + '…';
                }
            }

            render();
            var timer = window.setInterval(function () {
                remaining -= 1;
                if (remaining <= 0) {
                    window.clearInterval(timer);
                    setFlash(flashMessage, 'success');
                    window.location.reload();
                    return;
                }
                render();
            }, 1000);
        }

        function showError(message, job) {
            running = false;
            completedThisRun = false;
            if (job) {
                paint(job);
            }
            if (errorEl) {
                errorEl.hidden = false;
                errorEl.textContent = message;
            }
            resetStartButton();
        }

        function runNextStep() {
            if (!running || !currentJob || !currentJob.id) {
                return;
            }
            request('download-products-step', {
                source: source,
                jobId: currentJob.id,
                csrf: csrf
            }).then(function (body) {
                if (!running) {
                    return;
                }
                paint(body.job);
                if (body.job && body.job.status === 'complete') {
                    running = false;
                    complete = true;
                    completedThisRun = true;
                    resetStartButton();
                    var completeMessage = body.job.message || 'Product download complete.';
                    toast('success', completeMessage);
                    startAutoReloadCountdown(5, completeMessage);
                    return;
                }
                window.setTimeout(runNextStep, 150);
            }).catch(function (error) {
                showError(error.message || 'Product download failed.', error.job);
            });
        }

        function begin(job) {
            currentJob = job;
            running = true;
            complete = false;
            completedThisRun = false;
            if (errorEl) {
                errorEl.hidden = true;
                errorEl.textContent = '';
            }
            if (startButton) {
                startButton.disabled = true;
                startButton.hidden = false;
            }
            if (startLabel) {
                startLabel.textContent = 'Downloading…';
            }
            if (cancelButton) {
                cancelButton.hidden = false;
                cancelButton.disabled = false;
            }
            closeButtons.forEach(function (button) {
                button.disabled = true;
            });
            paint(job);
            runNextStep();
        }

        function loadStatus() {
            return fetch(endpoint(
                'download-products-status',
                'source=' + encodeURIComponent(source)
            ), {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin'
            }).then(function (response) {
                return response.json();
            }).then(function (body) {
                if (body && body.ok && body.job) {
                    paint(body.job);
                }
            }).catch(function () {
                // The modal remains usable even when no previous job status exists.
            });
        }

        function openModal() {
            closeDownloadMenu();
            previousFocus = document.activeElement;
            modal.hidden = false;
            resetStartButton();
            global.FcAdminModal.lockScroll();
            window.requestAnimationFrame(function () {
                if (dialog) {
                    dialog.focus();
                }
            });
            loadStatus();
        }

        function closeModal() {
            if (running) {
                return;
            }
            modal.hidden = true;
            global.FcAdminModal.unlockScroll();
            if (previousFocus && typeof previousFocus.focus === 'function') {
                previousFocus.focus();
            }
        }

        openTrigger.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            openModal();
        });
        closeButtons.forEach(function (button) {
            button.addEventListener('click', closeModal);
        });
        if (cancelButton) {
            cancelButton.addEventListener('click', function () {
                if (!currentJob || !currentJob.id) {
                    return;
                }
                running = false;
                completedThisRun = false;
                cancelButton.disabled = true;
                if (cancelLabel) {
                    cancelLabel.textContent = 'Cancelling…';
                }
                request('download-products-cancel', {
                    source: source,
                    jobId: currentJob.id,
                    csrf: csrf
                }).then(function (body) {
                    paint(body.job);
                    resetStartButton();
                    if (cancelLabel) {
                        cancelLabel.textContent = 'Cancel download';
                    }
                }).catch(function (error) {
                    showError(error.message || 'Unable to cancel the product download.', error.job);
                    if (cancelLabel) {
                        cancelLabel.textContent = 'Cancel download';
                    }
                });
            });
        }
        if (startButton) {
            resetStartButton();
            startButton.addEventListener('click', function () {
                if (running) {
                    return;
                }
                if (completedThisRun) {
                    window.location.reload();
                    return;
                }
                // Start a fresh export unless this run has just completed.
                request('download-products-start', {
                    source: source,
                    csrf: csrf
                }).then(function (body) {
                    begin(body.job);
                }).catch(function (error) {
                    showError(error.message || 'Unable to start the product download.', error.job);
                });
            });
        }
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                if (!modal.hidden) {
                    closeModal();
                    return;
                }
                closeDownloadMenu();
            }
        });
        window.addEventListener('beforeunload', function (event) {
            if (!running) {
                return;
            }
            event.preventDefault();
            event.returnValue = '';
        });
    }

    /* ------------------------------------------------------------ product details modal */

    var PRODUCT_MODAL_ID = 'fc-sys-product-modal';
    var productModalEl = null;
    var productModalTrigger = null;
    var productModalImages = [];
    var productModalName = '';

    var copyFieldButton = new global.FC.components.CopyFieldButton({
        buttonClass: 'fc-sys-product-modal__copy',
        dataAttr: 'data-fc-sp-copy-for',
        onCopied: function () {
            var T = global.FcAdminToast;
            if (T) {
                T.success('Copied to clipboard');
            }
        }
    });

    function productModalOpen() {
        return !!productModalEl && productModalEl.classList.contains('fc-sp-edit-modal--visible');
    }

    /* One fact: its label above the value as text, with a copy button when there is one to copy. */
    function productFactHtml(key, label, value) {
        var id = 'fc-sys-product-' + key;
        return (
            '<div class="fc-sys-product-modal__fact">' +
            '<dt>' + escapeHtml(label) + '</dt>' +
            '<dd>' +
            (value
                ? '<span class="fc-sys-product-modal__value" id="' + id + '">' + escapeHtml(value) + '</span>' +
                  copyFieldButton.markup(id, label)
                : '<span class="fc-sys-product-modal__value fc-sys-product-modal__value--empty">—</span>') +
            '</dd>' +
            '</div>'
        );
    }

    /* The first image large, the rest as thumbnails under it; each opens the lightbox on itself. */
    function productImagesHtml(images, name) {
        if (!images.length) {
            return '<div class="fc-sys-product-modal__image fc-sys-product-modal__image--empty">No images</div>';
        }
        return (
            '<button type="button" class="fc-sys-product-modal__image" data-fc-sys-product-image="0" aria-label="View larger image of ' +
            escapeHtml(name) + '">' +
            '<img src="' + escapeHtml(images[0]) + '" alt="" decoding="async"></button>' +
            (images.length > 1
                ? '<div class="fc-sys-product-modal__thumbs">' +
                  images
                      .slice(1)
                      .map(function (url, index) {
                          return (
                              '<button type="button" class="fc-sys-product-modal__thumb" data-fc-sys-product-image="' + (index + 1) +
                              '" aria-label="View image ' + (index + 2) + ' of ' + images.length + '">' +
                              '<img src="' + escapeHtml(url) + '" alt="" loading="lazy" decoding="async"></button>'
                          );
                      })
                      .join('') +
                  '</div>'
                : '')
        );
    }

    function productContentHtml(product) {
        var images = Array.isArray(product.images) ? product.images : [];
        var name = product.name || product.sku || 'Store product';
        var description = global.FC.util.sanitizeDescriptionHtml(product.description || '');
        var hasDescription = description.trim() !== '';

        return (
            '<header class="fc-sys-product-modal__head">' +
            '<h2 class="fc-sys-product-modal__title">' +
            '<span id="fc-sys-product-name">' + escapeHtml(name) + '</span>' +
            (product.name ? copyFieldButton.markup('fc-sys-product-name', 'Name') : '') +
            '</h2>' +
            '</header>' +
            '<div class="fc-sys-product-modal__body fc-sp-edit-panels">' +
            '<div class="fc-sys-product-modal__media">' + productImagesHtml(images, name) + '</div>' +
            '<dl class="fc-sys-product-modal__facts">' +
            productFactHtml('sku', 'SKU', product.sku || '') +
            productFactHtml('id', 'ID', product.id || '') +
            productFactHtml('slug', 'Slug', product.slug || '') +
            '</dl>' +
            '<section class="fc-sys-product-modal__description">' +
            '<div class="fc-sys-product-modal__section-head">' +
            '<h3 class="fc-sys-product-modal__label">Description</h3>' +
            (hasDescription ? copyFieldButton.markup('fc-sys-product-description', 'Description') : '') +
            '</div>' +
            '<div class="fc-sp-description" id="fc-sys-product-description" tabindex="0" role="region" aria-label="Description">' +
            (hasDescription ? description : '<p class="fc-sp-description__empty">No description</p>') +
            '</div>' +
            '</section>' +
            '</div>'
        );
    }

    function productActionsHtml(product) {
        var btn = global.FcAdminBtn || {};
        return (
            (product.url
                ? '<a class="' + (btn.primary || 'btn btn-sm btn-orange fw-semibold') + '" href="' + escapeHtml(product.url) +
                  '" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>' +
                  '<span>View Product</span></a>'
                : '') +
            '<button type="button" class="' + (btn.secondary || 'btn btn-sm btn-dark fw-semibold') + '" data-fc-sys-product-close>Close</button>'
        );
    }

    function onProductModalClick(e) {
        var target = e.target;

        if (target.closest('[data-fc-sys-product-close]')) {
            e.preventDefault();
            closeProductModal();
            return;
        }

        var copyBtn = target.closest('[data-fc-sp-copy-for]');
        if (copyBtn) {
            e.preventDefault();
            copyFieldButton.copy(document.getElementById(copyBtn.getAttribute('data-fc-sp-copy-for')), copyBtn);
            return;
        }

        var thumb = target.closest('[data-fc-sys-product-image]');
        if (thumb) {
            e.preventDefault();
            openGalleryModal(productModalImages, productModalName, parseInt(thumb.getAttribute('data-fc-sys-product-image'), 10) || 0);
        }
    }

    function onProductModalKeydown(e) {
        // The image lightbox opens above the modal and takes its own Escape first.
        if (e.key !== 'Escape' || e.defaultPrevented || !productModalOpen() || document.querySelector('.fc-entries-cart-gallery')) {
            return;
        }
        e.preventDefault();
        closeProductModal();
    }

    function ensureProductModal() {
        if (productModalEl) {
            return;
        }
        document.body.insertAdjacentHTML(
            'beforeend',
            '<div id="' + PRODUCT_MODAL_ID + '" class="fixed inset-0 z-[100] items-center justify-center p-4 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="fc-sys-product-name" aria-hidden="true">' +
            '<div class="fc-sp-edit-backdrop absolute inset-0 bg-slate-900/60 backdrop-blur-[2px]" data-fc-sys-product-close aria-hidden="true"></div>' +
            '<div class="fc-sp-edit-panel relative flex max-h-[calc(100vh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl" tabindex="-1">' +
            '<button type="button" class="fencing-modal-close" data-fc-sys-product-close aria-label="Close"></button>' +
            '<div class="fc-sys-product-modal__content" data-fc-sys-product-content></div>' +
            '<div class="fc-sys-product-modal__foot">' +
            '<p class="fc-sys-product-modal__hint">Press Esc to close</p>' +
            '<div class="fc-sys-product-modal__actions" data-fc-sys-product-actions></div>' +
            '</div>' +
            '</div>' +
            '</div>'
        );
        productModalEl = document.getElementById(PRODUCT_MODAL_ID);
        productModalEl.addEventListener('click', onProductModalClick);
        document.addEventListener('keydown', onProductModalKeydown);
    }

    function openProductModal(product, trigger) {
        ensureProductModal();
        productModalTrigger = trigger || null;
        productModalImages = Array.isArray(product.images) ? product.images : [];
        productModalName = product.name || product.sku || 'Product images';

        productModalEl.querySelector('[data-fc-sys-product-content]').innerHTML = productContentHtml(product);
        productModalEl.querySelector('[data-fc-sys-product-actions]').innerHTML = productActionsHtml(product);

        productModalEl.setAttribute('aria-hidden', 'false');
        // Read back so a first open still fades in rather than appearing at full opacity.
        void productModalEl.offsetWidth;
        productModalEl.classList.add('fc-sp-edit-modal--visible');
        productModalEl.querySelector('.fc-sp-edit-panel').focus({ preventScroll: true });
    }

    /* The row carries its ID, slug and raw description; the rest is read back from its cells. */
    function productFromRow(tr) {
        var nameBtn = tr.querySelector('[data-fc-sys-product-open]');
        var skuEl = tr.querySelector('.fc-sys-sku-value');
        var viewLink = tr.querySelector('.fc-sys-sku-view-link');
        var imagesBtn = tr.querySelector('[data-fc-sys-images]');
        var tpl = tr.querySelector('template[data-fc-sys-product-description]');
        var images = [];
        try {
            images = imagesBtn ? JSON.parse(imagesBtn.getAttribute('data-fc-sys-images') || '[]') : [];
        } catch (err) {
            images = [];
        }

        return {
            id: tr.getAttribute('data-fc-sys-id') || '',
            sku: skuEl ? skuEl.textContent.trim() : '',
            name: nameBtn ? nameBtn.getAttribute('title') || '' : '',
            slug: tr.getAttribute('data-fc-sys-slug') || '',
            images: Array.isArray(images) ? images : [],
            url: viewLink ? viewLink.getAttribute('href') || '' : '',
            description: tpl ? tpl.content.textContent : ''
        };
    }

    function closeProductModal() {
        if (!productModalOpen()) {
            return false;
        }
        productModalEl.classList.remove('fc-sp-edit-modal--visible');
        productModalEl.setAttribute('aria-hidden', 'true');
        var trigger = productModalTrigger;
        productModalTrigger = null;
        if (trigger && document.body.contains(trigger)) {
            trigger.focus({ preventScroll: true });
        }
        return true;
    }

    function bindPhpRenderedPage(container) {
        var wrap = document.getElementById('fc-system-products-table-wrap');
        var bottomScrollSync = null;

        function destroyBottomHorizontalScroll() {
            if (!bottomScrollSync) {
                return;
            }
            bottomScrollSync.scrollEl.removeEventListener('scroll', bottomScrollSync.onScrollMain);
            bottomScrollSync.barEl.removeEventListener('scroll', bottomScrollSync.onScrollBar);
            window.removeEventListener('resize', bottomScrollSync.onResize);
            bottomScrollSync = null;
        }

        function initBottomHorizontalScroll(root) {
            var scrollEl = root.querySelector('.fc-system-products-scroll');
            var barEl = root.querySelector('.fc-sp-bottom-scrollbar');
            var spacer = root.querySelector('.fc-sp-bottom-scrollbar-spacer');
            if (!scrollEl || !barEl || !spacer) {
                return;
            }

            var syncing = false;

            function updateSpacer() {
                spacer.style.width = Math.max(scrollEl.scrollWidth, 1) + 'px';
                if (!syncing) {
                    syncing = true;
                    barEl.scrollLeft = scrollEl.scrollLeft;
                    syncing = false;
                }
            }

            function onScrollMain() {
                if (syncing) {
                    return;
                }
                syncing = true;
                barEl.scrollLeft = scrollEl.scrollLeft;
                syncing = false;
            }

            function onScrollBar() {
                if (syncing) {
                    return;
                }
                syncing = true;
                scrollEl.scrollLeft = barEl.scrollLeft;
                syncing = false;
            }

            function onResize() {
                updateSpacer();
            }

            scrollEl.addEventListener('scroll', onScrollMain, { passive: true });
            barEl.addEventListener('scroll', onScrollBar, { passive: true });
            window.addEventListener('resize', onResize);

            updateSpacer();
            window.requestAnimationFrame(updateSpacer);
            window.setTimeout(updateSpacer, 150);

            bottomScrollSync = {
                scrollEl: scrollEl,
                barEl: barEl,
                onScrollMain: onScrollMain,
                onScrollBar: onScrollBar,
                onResize: onResize
            };
        }

        if (wrap && !wrap.dataset.fcSysGalleryBound) {
            wrap.dataset.fcSysGalleryBound = '1';
            wrap.addEventListener('click', function (e) {
                var btn = e.target.closest('[data-fc-sys-images]');
                if (!btn) {
                    return;
                }
                e.preventDefault();
                var raw = btn.getAttribute('data-fc-sys-images');
                var urls = [];
                try {
                    urls = JSON.parse(raw || '[]');
                } catch (err) {
                    urls = [];
                }
                if (!Array.isArray(urls) || !urls.length) {
                    return;
                }
                openGalleryModal(
                    urls,
                    btn.getAttribute('data-fc-sys-images-title') || 'Product images',
                    0
                );
            });
        }

        if (wrap && !wrap.dataset.fcSysProductBound) {
            wrap.dataset.fcSysProductBound = '1';
            wrap.addEventListener('click', function (e) {
                // The image and View Product link keep their own jobs; a drag-select is someone copying.
                if (e.target.closest('a, button:not([data-fc-sys-product-open])') || String(global.getSelection() || '').trim() !== '') {
                    return;
                }
                var tr = e.target.closest('tr[data-fc-sys-product]');
                if (!tr) {
                    return;
                }
                e.preventDefault();
                openProductModal(productFromRow(tr), tr.querySelector('[data-fc-sys-product-open]'));
            });
        }

        if (wrap && wrap.querySelector('.fc-sp-table-layout')) {
            initBottomHorizontalScroll(wrap);
        }
        bindProductDownload();

        pageController.destroy = function () {
            destroyBottomHorizontalScroll();
            destroyGalleryModal();
            closeProductModal();
        };

        container.removeAttribute('aria-busy');
        showHeaderNotice(container, consumeFlash());
        window.requestAnimationFrame(function () {
            window.dispatchEvent(new Event('resize'));
        });

        return Promise.resolve(true);
    }

    function hydrateFromServer(container) {
        if (!container || !container.querySelector('[data-fc-system-products-server]')) {
            return Promise.resolve(false);
        }

        var data = readBootstrapData() || {};
        if (data.phpRendered || data.deferLoad === false) {
            return bindPhpRenderedPage(container);
        }

        var urlFilters = readFiltersFromUrl();
        var source = data.source || urlFilters.source || 'GO';
        var wrap = document.getElementById('fc-system-products-table-wrap');

        if (wrap) {
            wrap.innerHTML = renderLoading();
        }

        return fetch(apiUrl(source), {
            method: 'GET',
            headers: { Accept: 'application/json' },
            credentials: 'same-origin'
        })
            .then(function (res) {
                return res.json().then(function (body) {
                    if (!res.ok) {
                        throw new Error((body && body.error) || 'Request failed');
                    }
                    return body;
                });
            })
            .then(function (body) {
                if (!body.ok) {
                    throw new Error(body.error || 'Failed to load store products');
                }

                if (data.tabTotals && typeof data.tabTotals === 'object') {
                    TABS.forEach(function (tab) {
                        if (typeof data.tabTotals[tab] === 'number') {
                            body['__seedTotal_' + tab] = data.tabTotals[tab];
                        }
                    });
                }

                var page = renderPage(body);
                container.innerHTML = page.html;
                pageController.destroy = page.destroy;
                page.init();

                if (data.tabTotals && typeof data.tabTotals === 'object') {
                    TABS.forEach(function (tab) {
                        var el = document.querySelector('[data-fc-sys-tab-count="' + tab + '"]');
                        if (el && typeof data.tabTotals[tab] === 'number') {
                            var count = Number(data.tabTotals[tab] || 0);
                            el.textContent = String(count);
                            if (count > 0) {
                                el.hidden = false;
                                el.removeAttribute('hidden');
                            } else {
                                el.hidden = true;
                                el.setAttribute('hidden', '');
                            }
                        }
                    });
                }

                container.removeAttribute('aria-busy');
                window.requestAnimationFrame(function () {
                    window.dispatchEvent(new Event('resize'));
                });
                return true;
            })
            .catch(function (err) {
                if (wrap) {
                    wrap.innerHTML = renderError(err.message || 'Unknown error');
                } else if (container) {
                    container.innerHTML = renderError(err.message || 'Unknown error');
                }
                return false;
            });
    }

    global.FC.PageRegistry.register('products/store-products', pageController);
})(window);
