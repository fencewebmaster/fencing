/**
 * FC Admin — Planner entry detail: the Cart items / Fence Summary tabs.
 * The summary is the planner's own: the saved plan goes to the engine page (/fence-summary), framed out of sight.
 */
(function () {
    'use strict';

    var ENGINE_WAIT_MS = 20000;

    function make(tag, className, text) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    }

    function readPlan() {
        var island = document.getElementById('fc-entries-summary-bootstrap');
        try {
            return island ? JSON.parse(island.textContent || '') : null;
        } catch (e) {
            return null;
        }
    }

    // One section in the Planner details panel's own group and row markup, so both panels read alike.
    function renderSection(section) {
        var group = make('section', 'fc-entries-detail-group');
        group.appendChild(make(
            'h4',
            'fc-entries-detail-group__label',
            section.name ? section.label + ' · ' + section.name : section.label
        ));

        (section.rows || []).forEach(function (row) {
            var line = make('div', 'fc-entries-modal__row');
            var value = make('div', 'fc-entries-modal__value');

            (row.lines || []).forEach(function (part) {
                var tone = part.tone || (row.warn ? 'warn' : '');
                value.appendChild(make(
                    'span',
                    'fc-entries-summary__line' + (tone ? ' fc-entries-summary__line--' + tone : ''),
                    part.text
                ));
            });

            line.appendChild(make('div', 'fc-entries-modal__label', row.label));
            line.appendChild(value);
            group.appendChild(line);
        });

        return group;
    }

    function initSummary(root) {
        var loading = root.querySelector('[data-fc-summary-loading]');
        var error = root.querySelector('[data-fc-summary-error]');
        var list = root.querySelector('[data-fc-summary-sections]');
        var retry = root.querySelector('[data-fc-summary-retry]');
        var state = '';

        function show(next) {
            state = next;
            loading.hidden = next !== 'loading';
            error.hidden = next !== 'error';
            list.hidden = next !== 'ready';
        }

        function finish(result) {
            if (!result || !result.ok || !Array.isArray(result.sections) || !result.sections.length) {
                show('error');
                return;
            }
            list.textContent = '';
            result.sections.forEach(function (section) {
                list.appendChild(renderSection(section));
            });
            show('ready');
        }

        function load() {
            if (state === 'loading' || state === 'ready') {
                return;
            }
            var plan = readPlan();
            var url = root.getAttribute('data-fc-summary-engine') || '';
            if (!plan || !url) {
                show('error');
                return;
            }
            show('loading');

            var frame = document.createElement('iframe');
            var done = false;
            var timer = 0;

            function settle(result) {
                if (done) {
                    return;
                }
                done = true;
                window.clearTimeout(timer);
                frame.remove();
                finish(result);
            }

            frame.hidden = true;
            frame.tabIndex = -1;
            frame.setAttribute('aria-hidden', 'true');
            frame.addEventListener('load', function () {
                var result = null;
                try {
                    // Copied out as text: the frame, and every object made in it, goes away next.
                    result = JSON.parse(JSON.stringify(frame.contentWindow.fcFenceSummaryEngine.build(plan)));
                } catch (e) {
                    result = null;
                }
                settle(result);
            });
            timer = window.setTimeout(function () {
                settle(null);
            }, ENGINE_WAIT_MS);
            frame.src = url;
            document.body.appendChild(frame);
        }

        if (retry) {
            retry.addEventListener('click', function () {
                state = '';
                load();
            });
        }

        return load;
    }

    function initTabs(panel) {
        var tabs = Array.prototype.slice.call(panel.querySelectorAll('[data-fc-entries-tab]'));
        var summaryRoot = panel.querySelector('[data-fc-entries-summary]');
        var loadSummary = summaryRoot ? initSummary(summaryRoot) : null;

        function select(name, focus) {
            tabs.forEach(function (tab) {
                var active = tab.getAttribute('data-fc-entries-tab') === name;
                tab.classList.toggle('is-active', active);
                tab.setAttribute('aria-selected', active ? 'true' : 'false');
                tab.tabIndex = active ? 0 : -1;
                if (active && focus) {
                    tab.focus();
                }
            });
            panel.querySelectorAll('[data-fc-entries-pane]').forEach(function (pane) {
                pane.hidden = pane.getAttribute('data-fc-entries-pane') !== name;
            });
            panel.querySelectorAll('[data-fc-entries-tab-head]').forEach(function (head) {
                head.hidden = head.getAttribute('data-fc-entries-tab-head') !== name;
            });
            if (name === 'summary' && loadSummary) {
                loadSummary();
            }
        }

        tabs.forEach(function (tab, index) {
            tab.addEventListener('click', function () {
                select(tab.getAttribute('data-fc-entries-tab'), false);
            });
            // Arrow keys move along the tabs, as the tab pattern expects.
            tab.addEventListener('keydown', function (e) {
                var step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                if (!step) {
                    return;
                }
                e.preventDefault();
                var next = tabs[(index + step + tabs.length) % tabs.length];
                select(next.getAttribute('data-fc-entries-tab'), true);
            });
        });
    }

    document.querySelectorAll('[data-fc-entries-detail-tabs]').forEach(initTabs);
})();
