/**
 * FC Admin — the Backups dialog: the dated copies of a page's data files in writable/backups, each
 * with a gear for Download, Restore and Delete. Shared by System Products, Store Products and Fence
 * Styles: the markup is admin/partials/backups-dialog.php, and the page names the API actions.
 */
(function (global) {
    'use strict';

    var escapeHtml = global.FC.util.escapeHtml;
    var state = null;

    /**
     * @param {Object} config
     * @param {string} config.csrf
     * @param {string} config.module API module the actions belong to
     * @param {{list:string,create:string,restore:string,delete:string,download:string}} config.actions
     * @param {Object<string,string>} [config.params] sent with every call (Store Products' source)
     * @param {string} config.nothingNew Back up now's answer when the newest copy already holds the file
     * @param {string} config.nothingYet Back up now's answer when there is no file to copy
     * @param {string} [config.restores] what a restore replaces, when a copy holds more than its one file
     * @param {function(string)} [config.restored] takes over after a restore: the page reloads itself
     * @param {function(boolean)} [config.closed] told on close whether a restore went through
     */
    function open(config) {
        var modal = document.querySelector('[data-fc-backups-modal]');
        if (!modal || state) {
            return;
        }

        var el = {
            modal: modal,
            status: modal.querySelector('[data-fc-backups-status]'),
            changes: modal.querySelector('[data-fc-backups-changes]'),
            label: modal.querySelector('[data-fc-backups-label]'),
            list: modal.querySelector('[data-fc-backups-list]'),
            error: modal.querySelector('[data-fc-backups-error]'),
            createBtn: modal.querySelector('[data-fc-backups-create]')
        };

        state = { config: config, el: el, files: [], menu: null, asking: false, busy: false, changed: false };
        if (el.changes) {
            el.changes.hidden = true;
        }
        if (el.list) {
            el.list.innerHTML = '';
        }
        if (el.createBtn) {
            el.createBtn.disabled = false;
        }
        showError('');
        showStatus('Reading the folder…');
        modal.hidden = false;
        global.FcAdminModal.lockScroll();
        var dialog = modal.querySelector('.fc-desc-update__dialog');
        if (dialog) {
            dialog.focus();
        }

        if (modal.dataset.fcBound !== '1') {
            modal.dataset.fcBound = '1';
            modal.querySelectorAll('[data-fc-backups-close]').forEach(function (btn) {
                btn.addEventListener('click', close);
            });
            var backdrop = modal.querySelector('.fc-desc-update__backdrop');
            if (backdrop) {
                // A double-click on the menu item lands its second click here, on the dialog it just opened.
                backdrop.addEventListener('click', function (event) {
                    if (event.detail > 1) {
                        return;
                    }
                    close();
                });
            }
            if (el.createBtn) {
                el.createBtn.addEventListener('click', createBackup);
            }
            if (el.list) {
                el.list.addEventListener('click', onListClick);
            }
        }
        // On the document, not the dialog: Tab can carry focus to the page behind the backdrop.
        document.addEventListener('keydown', onKeydown);

        request(apiUrl('list'), null)
            .then(function (body) {
                render(body, '');
            })
            .catch(function (error) {
                showStatus('');
                showError(failure(error, 'Could not read the backups folder.'));
            });
    }

    function onKeydown(event) {
        // Escape steps back one level: an open gear menu, then the dialog. A question on top takes its own.
        if (event.key !== 'Escape' || (state && (state.busy || state.asking))) {
            return;
        }
        if (!closeMenu(true)) {
            close();
        }
    }

    function close() {
        // A restore or delete answers here, and a question on top is about a row here: both keep the dialog.
        if (!state || state.busy || state.asking) {
            return;
        }
        closeMenu(false);
        var closed = state.config.closed;
        var changed = state.changed;
        state.el.modal.hidden = true;
        document.removeEventListener('keydown', onKeydown);
        global.FcAdminModal.unlockScroll();
        state = null;
        if (typeof closed === 'function') {
            closed(changed);
        }
    }

    /* Feedback stays in the dialog: a toast would sit under its backdrop. */
    function showStatus(message) {
        var status = state && state.el.status;
        if (status) {
            status.textContent = message;
            status.hidden = message === '';
        }
    }

    function showError(message) {
        var error = state && state.el.error;
        if (error) {
            error.textContent = message;
            error.hidden = message === '';
        }
    }

    /* The server's own words when it answered; a request that never arrived has only the browser's "Failed to fetch". */
    function failure(error, fallback) {
        return (error && error.body && error.message) || fallback;
    }

    /* One of the page's actions, with the page's own params (and `extra`, already encoded) in the query. */
    function apiUrl(key, extra) {
        var params = state.config.params || {};
        var query = 'action=' + encodeURIComponent(state.config.actions[key]);
        Object.keys(params).forEach(function (name) {
            query += '&' + encodeURIComponent(name) + '=' + encodeURIComponent(params[name]);
        });
        return fcApiUrl(state.config.module, query + (extra || ''));
    }

    function payload(file) {
        var params = state.config.params || {};
        var body = { csrf: state.config.csrf };
        Object.keys(params).forEach(function (name) {
            body[name] = params[name];
        });
        if (file) {
            body.file = file;
        }
        return body;
    }

    /* GET the list, or POST `body` for a new copy, a restore or a delete; each answers with the folder's files. */
    function request(url, body) {
        var options = { credentials: 'same-origin', headers: { Accept: 'application/json' } };
        if (body) {
            options.method = 'POST';
            options.headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(body);
        }

        return fetch(url, options).then(function (response) {
            return response
                .json()
                .catch(function () {
                    return { ok: false, error: 'Invalid server response.' };
                })
                .then(function (answer) {
                    if (!response.ok || !answer || !answer.ok) {
                        var failed = new Error((answer && answer.error) || 'Could not read the backups folder.');
                        failed.body = answer;
                        throw failed;
                    }
                    return answer;
                });
        });
    }

    function when(seconds) {
        var date = new Date(Number(seconds) * 1000);
        if (isNaN(date.getTime())) {
            return '';
        }
        return date.toLocaleString(undefined, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        });
    }

    /* What a restore replaces: the copy's own file (products.csv), or the page's words for a copy of several. */
    function restores(target) {
        return state.config.restores || target;
    }

    function menuOption(icon, label) {
        return (
            '<span class="fc-admin-menu__option-icon" aria-hidden="true"><i class="fa-solid ' + icon + '"></i></span>' +
            '<span class="fc-admin-menu__option-text"><span class="fc-admin-menu__option-label">' +
            label + '</span></span>'
        );
    }

    function rowHtml(file, index) {
        var name = String(file.name || '');
        var target = String(file.target || '');
        var label = String(file.label || '');
        var menuId = 'fc-backups-menu-' + index;
        var option = 'fc-products-download-dropdown__option fc-admin-menu__option';
        var url = apiUrl('download', '&file=' + encodeURIComponent(name));
        return (
            '<li class="fc-desc-update__item fc-backups__item" data-fc-backups-item="' + escapeHtml(name) + '"' +
            ' data-fc-backups-target="' + escapeHtml(target) + '">' +
            '<div class="fc-backups__text">' +
            '<div class="fc-backups__when">' +
            '<span>' + escapeHtml(when(file.time)) + '</span>' +
            (label
                ? '<span class="fc-desc-update__source fc-desc-update__source--muted">' + escapeHtml(label) + '</span>'
                : '') +
            (file.current ? '<span class="fc-desc-update__source">Current</span>' : '') +
            '</div>' +
            '<div class="fc-backups__file"><code>' + escapeHtml(name) + '</code>' +
            '<span>' + escapeHtml(String(file.sizeLabel || '')) + '</span></div>' +
            '</div>' +
            '<div class="fc-products-download-dropdown fc-backups__menu" data-fc-backups-menu>' +
            '<button type="button" class="btn btn-sm btn-light fc-backups__gear fc-products-download-trigger"' +
            ' data-fc-backups-menu-toggle aria-haspopup="menu" aria-expanded="false"' +
            ' aria-controls="' + menuId + '" aria-label="Actions for ' + escapeHtml(name) + '"' +
            ' title="Actions"><i class="fa-solid fa-gear" aria-hidden="true"></i></button>' +
            '<div class="fc-products-download-dropdown__panel fc-admin-menu__panel" id="' + menuId + '"' +
            ' role="menu" aria-label="Actions for ' + escapeHtml(name) + '" hidden>' +
            '<div class="fc-admin-menu__group">' +
            '<a class="' + option + ' fc-backups__menu-link" role="menuitem" href="' + escapeHtml(url) + '"' +
            ' download="' + escapeHtml(String(file.downloadName || name)) + '">' +
            menuOption('fa-download', 'Download') + '</a>' +
            '<button type="button" class="' + option + '" role="menuitem" data-fc-backups-ask="restore"' +
            (file.matches
                ? ' disabled title="Nothing to restore: this copy matches ' + escapeHtml(restores(target)) + '"'
                : '') + '>' +
            menuOption('fa-rotate-left', 'Restore') + '</button>' +
            '</div>' +
            '<div class="fc-admin-menu__divider" role="separator"></div>' +
            '<div class="fc-admin-menu__group">' +
            '<button type="button" class="' + option + ' fc-admin-menu__option--danger" role="menuitem"' +
            ' data-fc-backups-ask="delete">' + menuOption('fa-trash-can', 'Delete') + '</button>' +
            '</div>' +
            '</div>' +
            '</div>' +
            '</li>'
        );
    }

    function render(body, note) {
        if (!state) {
            return;
        }
        var el = state.el;
        var files = (body && body.files) || [];
        var folder = String((body && body.folder) || '');

        // The redraw takes the open menu away with its row.
        closeMenu(false);
        state.files = files;
        if (el.list) {
            el.list.innerHTML = files.map(rowHtml).join('');
        }
        if (el.changes) {
            el.changes.hidden = files.length === 0;
        }
        if (el.label) {
            el.label.textContent = files.length + (files.length === 1 ? ' backup' : ' backups');
        }
        showStatus(
            note ||
                (files.length === 0
                    ? 'No backups yet. One is saved before the next change, or press Back up now.'
                    : '')
        );
        showError(
            body && body.writable === false
                ? 'The folder ' + folder + ' cannot be written to, so no copies are being saved.'
                : ''
        );
    }

    /* One click handler for every row: the list is redrawn after each answer. */
    function onListClick(event) {
        // A double-click's second click lands on whatever the first one put under the cursor.
        if (!state || state.busy || event.detail > 1) {
            return;
        }
        var item = event.target.closest('[data-fc-backups-item]');
        var toggle = event.target.closest('[data-fc-backups-menu-toggle]');
        if (toggle) {
            var menu = toggle.closest('[data-fc-backups-menu]');
            if (menu === state.menu) {
                closeMenu(false);
            } else {
                openMenu(menu);
            }
            return;
        }
        var option = event.target.closest('[data-fc-backups-menu] [role="menuitem"]');
        if (option) {
            if (option.disabled) {
                return;
            }
            var kind = option.getAttribute('data-fc-backups-ask');
            // Download is a link and has already started; only the menu goes, and focus returns to the gear.
            closeMenu(!kind);
            if (kind && item) {
                ask(item, kind);
            }
        }
    }

    /* The list scrolls and would clip the panel, so it is placed against the viewport, as the Sites gear's is. */
    function positionMenu() {
        var menu = state && state.menu;
        if (!menu) {
            return;
        }
        var rect = menu.querySelector('[data-fc-backups-menu-toggle]').getBoundingClientRect();
        var panel = menu.querySelector('[role="menu"]');
        var gap = 6;
        var height = panel.offsetHeight;
        var below = rect.bottom + gap;
        panel.style.left = Math.max(8, Math.round(rect.right - panel.offsetWidth)) + 'px';
        panel.style.top = Math.round(
            below + height > global.innerHeight - 8 && rect.top - gap - height >= 8 ? rect.top - gap - height : below
        ) + 'px';
    }

    function onMenuOutside(event) {
        var menu = state && state.menu;
        if (menu && !menu.contains(event.target)) {
            closeMenu(false);
        }
    }

    /* A scroll or a resize takes the gear out from under its panel, so the menu closes. */
    function onMenuMoved() {
        closeMenu(false);
    }

    function openMenu(menu) {
        var registry = global.FC.components && global.FC.components.DropdownRegistry;
        closeMenu(false);
        // One dropdown at a time across the admin, so the topbar's menus close as this opens.
        if (registry) {
            registry.openExclusive(menu, closeMenu);
        }
        state.menu = menu;
        menu.classList.add('is-open');
        menu.querySelector('[role="menu"]').hidden = false;
        menu.querySelector('[data-fc-backups-menu-toggle]').setAttribute('aria-expanded', 'true');
        positionMenu();
        document.addEventListener('click', onMenuOutside);
        global.addEventListener('resize', onMenuMoved);
        global.addEventListener('scroll', onMenuMoved, true);
    }

    /* Closes the open gear menu; false when there was none, so Escape can go on to the next level. */
    function closeMenu(refocus) {
        var menu = state && state.menu;
        if (!menu) {
            return false;
        }
        var registry = global.FC.components && global.FC.components.DropdownRegistry;
        var toggle = menu.querySelector('[data-fc-backups-menu-toggle]');
        state.menu = null;
        menu.classList.remove('is-open');
        menu.querySelector('[role="menu"]').hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        if (registry) {
            registry.notifyClosed(menu);
        }
        document.removeEventListener('click', onMenuOutside);
        global.removeEventListener('resize', onMenuMoved);
        global.removeEventListener('scroll', onMenuMoved, true);
        // Focus was on an item inside the panel that just closed; give it back to the gear.
        if (refocus === true) {
            toggle.focus();
        }
        return true;
    }

    var QUESTIONS = {
        restore: {
            title: 'Restore this backup?',
            message: '{name} will replace ',
            unsaved: ' No backup holds what is there now: cancel and press Back up now first to keep it.',
            label: 'Restore',
            busy: 'Restoring ',
            failed: 'Could not restore the backup.'
        },
        delete: {
            title: 'Delete this backup?',
            message: '{name} will be deleted for good. It cannot be brought back.',
            label: 'Delete',
            busy: 'Deleting ',
            failed: 'Could not delete the backup.'
        }
    };

    /* A double-click's second click lands on the question the first one opened: it must not answer it. */
    function swallowRepeatClick(event) {
        if (event.detail > 1) {
            event.stopPropagation();
        }
    }

    /* Restore and Delete ask first, in the admin's own confirm popup, which opens above this dialog. */
    function ask(item, kind) {
        var question = QUESTIONS[kind];
        var asked = state;
        if (!question || asked.asking) {
            return;
        }
        var target = item.getAttribute('data-fc-backups-target') || '';
        var message = question.message;
        if (kind === 'restore') {
            // Restore saves no copy of what it replaces, so it says when no backup holds that as it is.
            var held = asked.files.some(function (file) {
                return file.target === target && !!file.current;
            });
            message += restores(target) + '.' + (held ? '' : question.unsaved);
        }
        asked.asking = true;
        document.addEventListener('click', swallowRepeatClick, true);
        global.FcAdminModal.confirm({
            title: question.title,
            message: message,
            emphasis: { name: item.getAttribute('data-fc-backups-item') || '' },
            confirmLabel: question.label
        }).then(function (ok) {
            document.removeEventListener('click', swallowRepeatClick, true);
            // A tick later: the Escape that cancelled the question is still on its way to this dialog's handler.
            global.setTimeout(function () {
                asked.asking = false;
            }, 0);
            var gear = item.querySelector('[data-fc-backups-menu-toggle]');
            if (ok) {
                run(item, kind, gear);
            } else if (gear) {
                gear.focus();
            }
        });
    }

    function setBusy(busy) {
        if (!state) {
            return;
        }
        var el = state.el;
        state.busy = busy;
        if (el.createBtn) {
            el.createBtn.disabled = busy;
        }
        if (el.list) {
            el.list.classList.toggle('fc-backups__list--busy', busy);
        }
    }

    function run(item, kind, gear) {
        var question = QUESTIONS[kind];
        var name = item.getAttribute('data-fc-backups-item') || '';
        var target = item.getAttribute('data-fc-backups-target') || '';
        if (!state.config.csrf) {
            showError('Missing security token. Refresh and try again.');
            return;
        }
        setBusy(true);
        // The row's gear spins while its copy is restored or deleted.
        if (gear) {
            gear.classList.add('is-saving');
        }
        showError('');
        showStatus(question.busy + name + '…');

        request(apiUrl(kind), payload(name))
            .then(function (body) {
                if (body.restored) {
                    var done = 'Restored ' + restores(target) + ' from ' + name + '.';
                    // What the page behind shows belongs to the file just replaced, so the page reloads.
                    if (typeof state.config.restored === 'function') {
                        state.config.restored(done);
                        return;
                    }
                    state.changed = true;
                    setBusy(false);
                    render(body, done);
                    return;
                }
                setBusy(false);
                render(
                    body,
                    body.deleted
                        ? 'Deleted ' + name + '.'
                        : name + ' already matches ' + restores(target) + ', so nothing was changed.'
                );
            })
            .catch(function (error) {
                setBusy(false);
                if (gear) {
                    gear.classList.remove('is-saving');
                }
                // A refusal still carries the list: the copy may have gone from the folder meanwhile.
                if (error && error.body && Array.isArray(error.body.files)) {
                    render(error.body, '');
                } else {
                    showStatus('');
                }
                showError(failure(error, question.failed));
            });
    }

    function createBackup() {
        if (!state || state.busy) {
            return;
        }
        var el = state.el;
        var config = state.config;
        if (!config.csrf) {
            showError('Missing security token. Refresh and try again.');
            return;
        }
        if (el.createBtn) {
            el.createBtn.disabled = true;
        }
        showError('');
        showStatus('Saving a copy…');

        request(apiUrl('create'), payload(''))
            .then(function (body) {
                if (el.createBtn) {
                    el.createBtn.disabled = false;
                }
                var file = String(body.file || '');
                render(body, body.created ? 'Saved ' + file + '.' : file ? config.nothingNew : config.nothingYet);
            })
            .catch(function (error) {
                if (el.createBtn) {
                    el.createBtn.disabled = false;
                }
                // A refusal still carries the list.
                if (error && error.body && Array.isArray(error.body.files)) {
                    render(error.body, '');
                } else {
                    showStatus('');
                }
                showError(failure(error, 'Could not save a backup.'));
            });
    }

    global.FcAdminBackups = { open: open };
})(window);
