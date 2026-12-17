/**
 * FC Admin — Settings → Import / Export tab: saves the parts ticked to one .json file, brings in the ones ticked
 * from such a file (read here and sent in pieces, as a whole site's is over any upload limit), and the backups.
 */
(function (global) {
    'use strict';

    // An id in an object, not a bare one, so each message replaces the last.
    var TOAST_TRANSFER = { id: 'fc-settings-transfer' };

    // What one import request aims to hold: below the 2 MB post_max_size some hosts still ship.
    var REQUEST_BYTES = 1500000;
    var REQUEST_ITEMS = 200;

    // Parts that can go an item at a time. The others go whole: Fence Styles takes one backup a request.
    var IN_ITEMS = ['store-products', 'media-library', 'planner-entries'];

    // What an import adds to, and what it replaces there. Every other part is replaced whole.
    var ADDED_TO = { 'media-library': 'pictures of the same name', 'planner-entries': 'entries with the same planner ID' };

    // Parts a restore takes an import's additions out of, as SettingsBackupService::ADDED_TO has them.
    var TAKEN_OUT_OF = ['fence-styles', 'media-library', 'planner-entries'];

    var UNREADABLE = 'The file has it in a form this page cannot read.';

    function listed(names) {
        return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    }

    function counted(count, noun) {
        return count.toLocaleString('en-AU') + ' ' + (count === 1 ? noun : noun.replace(/y$/, 'ie') + 's');
    }

    /** A backup's time in the admin's date format, which can be one without a time: two made on one day need it. */
    function when(backup) {
        var format = global.fcAdminDateFormat();
        return global.fcFormatAdminDate(backup.time, /[Hhg]/.test(format) ? format : format + ' h:i A');
    }

    /** What SettingsTransferService::import() passes over: an export leaves out a part it has nothing for. */
    function isEmpty(value) {
        return value == null || value === '' || (typeof value === 'object' && Object.keys(value).length === 0);
    }

    /** A file's two sections, found as SettingsTransferService::import() finds them. */
    function sections(data) {
        return {
            settings: data.settings && typeof data.settings === 'object' ? data.settings : data,
            data: data.data && typeof data.data === 'object' ? data.data : {}
        };
    }

    /** A part's second line in the Import card: the file's own counts, where this site's are no guide. */
    function fileHint(part, value) {
        switch (part.id) {
            case 'addresses':
                return counted(Number(value.streets) || 0, part.noun);
            case 'system-products':
            case 'product-skus':
                // Quoted text goes first, as a description can hold line breaks. The header has no break before it.
                return typeof value === 'string'
                    ? counted((value.replace(/"[^"]*"/g, '-').match(/\n(?=[^\r\n])/g) || []).length, part.noun)
                    : '';
            case 'store-products':
                return listed(Object.keys(value));
            default:
                return part.noun ? counted(Object.keys(value).length, part.noun) : part.hint;
        }
    }

    /** The address book's base64 in requests of `most` bytes; AddressBookService puts them back together. */
    function addressRequests(text, most) {
        var step = most - most % 3;
        var size = text.length / 4 * 3 - (text.slice(-2).split('=').length - 1);
        var total = Math.ceil(size / step);
        var upload = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        var requests = [];
        for (var index = 0; index < total; index++) {
            requests.push({
                ids: ['addresses'],
                size: Math.min(step, size - index * step),
                chunk: { upload: upload, index: index, total: total, offset: index * step, size: size },
                base64: text.slice(index * step / 3 * 4, (index + 1) * step / 3 * 4)
            });
        }
        return requests;
    }

    /** Adds what one request did for a part to what the ones before it did. */
    function addResult(done, id, result) {
        var part = done[id] = done[id] || { saved: false, count: 0, errors: [] };
        part.saved = part.saved || !!result.saved;
        part.count += result.count || 0;
        if (result.error && part.errors.indexOf(result.error) === -1) {
            part.errors.push(result.error);
        }
    }

    /** A double-click's second press lands on what the first one opened: it must neither answer it nor take its focus. */
    function swallowRepeat(e) {
        if (e.detail > 1) {
            e.preventDefault();
            e.stopPropagation();
        } else {
            document.removeEventListener('mousedown', swallowRepeat, true);
            document.removeEventListener('click', swallowRepeat, true);
        }
    }

    function ignoreRepeat() {
        document.addEventListener('mousedown', swallowRepeat, true);
        document.addEventListener('click', swallowRepeat, true);
    }

    /** @returns {Promise<boolean>} the answer; the popup closes without giving `button` its focus back */
    function ask(button, question) {
        ignoreRepeat();
        return global.FcAdminModal.confirm(question).then(function (ok) {
            button.focus({ preventScroll: true });
            return ok;
        });
    }

    /** A press on a button at work falls through it and takes its focus away. Not while something else has it. */
    function refocus(button) {
        if (document.activeElement === document.body) {
            button.focus({ preventScroll: true });
        }
    }

    /** @returns {Promise<Object>} the server's answer, refusals included; rejected when it gives none */
    function post(action, body) {
        var isForm = body instanceof FormData;
        return fetch(global.fcApiUrl('settings', 'action=' + action), {
            method: 'POST',
            credentials: 'same-origin',
            headers: Object.assign({ Accept: 'application/json' }, isForm ? {} : { 'Content-Type': 'application/json' }),
            body: isForm ? body : JSON.stringify(body)
        }).then(function (response) {
            return response.json().catch(function () {
                throw new Error('Invalid server response.');
            });
        }, function () {
            throw new Error('The connection dropped part way through.');
        });
    }

    class ImportExportTabController extends global.FC.Settings.TabController {
        bind() {
            var self = this;
            var panel = document.getElementById('fc-settings-panel-import-export');
            if (!panel || this.panel) {
                return;
            }
            this.panel = panel;
            this.exportCard = panel.querySelector('[data-fc-transfer="export"]');
            this.importCard = panel.querySelector('[data-fc-transfer="import"]');
            this.backupsCard = panel.querySelector('[data-fc-transfer="restore"]');
            this.fileInput = panel.querySelector('[data-fc-transfer-file]');

            panel.addEventListener('click', function (e) {
                var button = e.target.closest('[data-fc-transfer-action]');
                var action = button ? button.getAttribute('data-fc-transfer-action') : '';
                if (action === 'export') {
                    self.exportFile(button);
                } else if (action === 'import') {
                    self.importFile(button);
                } else if (action === 'choose') {
                    self.chooseFile();
                } else if (action === 'cancel') {
                    self.showImport(null);
                } else if (action === 'backup') {
                    self.createBackup(button);
                } else if (action === 'restore') {
                    self.restoreBackup(button);
                } else if (action === 'back') {
                    self.listBackups();
                    self.backupsCard.querySelector('[data-fc-transfer-action="backup"]').focus({ preventScroll: true });
                }
            });
            panel.addEventListener('change', function (e) {
                if (e.target === self.fileInput) {
                    if (self.fileInput.files[0]) {
                        self.readFile(self.fileInput.files[0]);
                    }
                    return;
                }
                if (e.target.matches('[data-fc-transfer-all]')) {
                    e.target.closest('[data-fc-transfer-group]').querySelectorAll('[data-fc-transfer-part]:enabled').forEach(function (part) {
                        part.checked = e.target.checked;
                    });
                }
                self.syncTicks(e.target.closest('[data-fc-transfer]'));
            });
            this.bindDrop();
            this.bindMenus();
            global.addEventListener('beforeunload', function (e) {
                if (self.busy) {
                    e.preventDefault();
                    e.returnValue = '';
                }
            });

            this.syncTicks(this.exportCard);
            this.showImport(null);
            this.listBackups();
        }

        /** A file can be dropped anywhere on the Import card, whatever it shows. */
        bindDrop() {
            var self = this;
            var card = this.importCard;
            var light = function (on) {
                var drop = card.querySelector('.fc-address-book__drop');
                if (drop) {
                    drop.classList.toggle('is-dragover', on);
                }
            };
            ['dragenter', 'dragover'].forEach(function (type) {
                card.addEventListener(type, function (e) {
                    if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        light(true);
                    }
                });
            });
            card.addEventListener('dragleave', function (e) {
                if (!card.contains(e.relatedTarget)) {
                    light(false);
                }
            });
            card.addEventListener('drop', function (e) {
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                    e.preventDefault();
                    light(false);
                    self.readFile(e.dataTransfer.files[0]);
                }
            });
        }

        /** The gear on each backup: its menu, and what is chosen there. */
        bindMenus() {
            var self = this;
            this.backupsCard.addEventListener('click', function (e) {
                var gear = e.target.closest('[aria-haspopup="menu"]');
                if (gear) {
                    self.showMenu(gear.parentNode === self.menu ? null : gear.parentNode);
                    return;
                }
                var option = e.target.closest('[role="menuitem"]');
                if (!option) {
                    return;
                }
                var row = option.closest('[data-fc-transfer-backup]');
                var backup = self.state.transferBackups.filter(function (one) {
                    return one.file === row.getAttribute('data-fc-transfer-backup');
                })[0];
                var chosen = option.getAttribute('data-fc-transfer-menu');
                self.showMenu(null);
                ignoreRepeat();
                if (chosen === 'open') {
                    self.openBackup({ backup: backup });
                } else if (chosen === 'download') {
                    self.downloadBackup(backup, row.querySelector('[aria-haspopup="menu"]'));
                } else {
                    self.deleteBackup(backup, row.querySelector('[aria-haspopup="menu"]'));
                }
            });
            document.addEventListener('click', function (e) {
                if (self.menu && !self.menu.contains(e.target)) {
                    self.showMenu(null);
                }
            });
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && self.menu) {
                    var gear = self.menu.firstElementChild;
                    self.showMenu(null);
                    gear.focus();
                }
            });
            global.addEventListener('resize', function () {
                self.placeMenu();
            });
            global.addEventListener('scroll', function () {
                self.placeMenu();
            }, true);
        }

        /** Opens one gear's menu and closes the one open; with null, closes it only. */
        showMenu(menu) {
            var self = this;
            var dropdowns = global.FC.components.DropdownRegistry;
            var show = function (one, on) {
                one.classList.toggle('is-open', on);
                one.firstElementChild.setAttribute('aria-expanded', String(on));
                one.lastElementChild.hidden = !on;
            };
            if (this.menu) {
                show(this.menu, false);
                dropdowns.notifyClosed(this.menu);
            }
            this.menu = menu;
            if (menu) {
                // One dropdown at a time across the admin, so the topbar's menus close as this opens.
                dropdowns.openExclusive(menu, function () {
                    self.showMenu(null);
                });
                show(menu, true);
                this.placeMenu();
            }
        }

        /** The open menu sits against the viewport, under its gear or above it, as the Sites gear's does. */
        placeMenu() {
            if (!this.menu) {
                return;
            }
            var gear = this.menu.firstElementChild.getBoundingClientRect();
            var panel = this.menu.lastElementChild;
            var gap = 6;
            var above = gear.top - gap - panel.offsetHeight;
            var below = gear.bottom + gap;
            panel.style.left = Math.max(8, Math.round(gear.right - panel.offsetWidth)) + 'px';
            panel.style.top = Math.round(below + panel.offsetHeight > global.innerHeight - 8 && above >= 8 ? above : below) + 'px';
        }

        /** @returns {string[]} ids of the parts ticked in a card */
        ticked(card) {
            return Array.prototype.map.call(card.querySelectorAll('[data-fc-transfer-part]:checked:enabled'), function (part) {
                return part.value;
            });
        }

        /** Brings a card's group ticks, its count and its button in line with the parts ticked in it. */
        syncTicks(card) {
            card.querySelectorAll('[data-fc-transfer-group]').forEach(function (group) {
                var all = group.querySelector('[data-fc-transfer-all]');
                var total = group.querySelectorAll('[data-fc-transfer-part]:enabled').length;
                var on = group.querySelectorAll('[data-fc-transfer-part]:checked:enabled').length;
                all.checked = on > 0 && on === total;
                all.indeterminate = on > 0 && on < total;
                all.disabled = total === 0;
            });
            var count = this.ticked(card).length;
            card.querySelector('[data-fc-transfer-count]').textContent = count + ' selected';
            card.querySelector('[data-fc-transfer-action="' + card.getAttribute('data-fc-transfer') + '"]').disabled = count === 0;
        }

        /** @returns {string[]} the labels of the parts with these ids */
        labels(ids) {
            return this.state.transferParts.filter(function (part) {
                return ids.indexOf(part.id) !== -1;
            }).map(function (part) {
                return part.label;
            });
        }

        /** The names `named` gives parts, by part id, in one line: the settings groups as one when they are all there. */
        inShort(named, allSettings) {
            var parts = this.state.transferParts;
            var settings = parts.filter(function (part) {
                return part.section === 'settings';
            });
            var all = settings.every(function (part) {
                return named[part.id];
            });
            return listed((all ? [allSettings] : []).concat(parts.filter(function (part) {
                return named[part.id] && !(all && part.section === 'settings');
            }).map(function (part) {
                return named[part.id];
            })));
        }

        /** The parts with these ids by name, as the questions put them. */
        named(ids) {
            var names = {};
            this.state.transferParts.forEach(function (part) {
                names[part.id] = ids.indexOf(part.id) !== -1 ? part.label : '';
            });
            return this.inShort(names, 'all settings');
        }

        /** @returns {string[]} ids of the tabs with edits not saved yet */
        unsavedTabs() {
            return Array.prototype.map.call(document.querySelectorAll('[data-fc-settings-tab-dirty]:not([hidden])'), function (dot) {
                return dot.getAttribute('data-fc-settings-tab-dirty');
            });
        }

        /** A file holds what is saved, not what is still being edited on another tab: says which of `ids` those are. */
        leftOut(ids) {
            var left = this.labels(this.unsavedTabs().filter(function (id) {
                return ids.indexOf(id) !== -1;
            }));
            return left.length ? ' Unsaved changes to ' + listed(left) + ' are not in it.' : '';
        }

        exportFile(button) {
            var ids = this.ticked(this.exportCard);
            this.download(button, 'action=export&parts=' + ids.join(','), 'Exported to {name}.' + this.leftOut(ids), 'Could not export.');
        }

        /** Saves a file the server makes to the computer, and says how that went. */
        download(button, query, success, failure) {
            if (!global.FC.util.setSaving(button, true)) {
                return;
            }
            // Asked for as JSON, or a session that has run out is answered with the login page, which would be saved as the file.
            fetch(global.fcApiUrl('settings', query), {
                credentials: 'same-origin',
                headers: { Accept: 'application/json' }
            })
                .then(function (response) {
                    if (!response.ok) {
                        return response.json().catch(function () {
                            return {};
                        }).then(function (body) {
                            throw new Error(body.error || failure);
                        });
                    }
                    var name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '');
                    var size = Number(response.headers.get('X-FC-Export-Size'));
                    return response.blob().then(function (blob) {
                        // Cut short on the way, it would only be found out when someone needs it.
                        if (size && blob.size !== size) {
                            throw new Error('The file did not arrive whole. Try again.');
                        }
                        var url = URL.createObjectURL(blob);
                        var link = document.createElement('a');
                        link.href = url;
                        link.download = name ? name[1] : 'fc-export.json';
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                        global.setTimeout(function () {
                            URL.revokeObjectURL(url);
                        }, 1000);
                        global.FC.util.toast('success', success.replace('{name}', link.download), TOAST_TRANSFER);
                    });
                })
                .catch(function (error) {
                    global.FC.util.toast('error', (error && error.message) || failure, TOAST_TRANSFER);
                })
                .then(function () {
                    global.FC.util.setSaving(button, false);
                    refocus(button);
                });
        }

        chooseFile() {
            this.fileInput.value = '';
            this.fileInput.click();
        }

        /** Looks inside a file, so the card can list what it holds. */
        readFile(file) {
            var self = this;
            if (this.busy) {
                return;
            }
            if (!/\.json$/i.test(file.name)) {
                this.showImport(null, file.name + ' is not a .json file.');
                return;
            }
            var reader = new FileReader();
            reader.onload = function () {
                var data = null;
                try {
                    data = JSON.parse(reader.result);
                } catch (e) {
                    data = null;
                }
                if (!data || typeof data !== 'object') {
                    self.showImport(null, file.name + ' is not valid JSON.');
                    return;
                }
                var parts = self.partsIn(data);
                if (!parts.length) {
                    self.showImport(null, file.name + ' has nothing in it that can be imported here.');
                    return;
                }
                self.showImport({ file: file, data: data, parts: parts });
                self.importCard.scrollIntoView({ block: 'start' });
            };
            reader.onerror = function () {
                self.showImport(null, 'Could not read ' + file.name + '.');
            };
            reader.readAsText(file);
        }

        /** The parts a file holds, as the card lists them. */
        partsIn(data) {
            var held = sections(data);
            var found = [];
            this.state.transferParts.forEach(function (part) {
                var value = part.keys.map(function (key) {
                    return held[part.section][key];
                }).filter(function (entry) {
                    return !isEmpty(entry);
                })[0];
                if (value !== undefined) {
                    found.push(Object.assign({}, part, {
                        hint: part.can_import ? fileHint(part, value) : 'Your role cannot import this'
                    }));
                }
            });
            return found;
        }

        /** Draws the Import card: the drop zone, or the chosen file and a tick on each part it holds. */
        showImport(chosen, problem) {
            var body = this.importCard.querySelector('[data-fc-transfer-body]');
            // The button pressed goes with the old content; focus moves on to the card's next one.
            var hadFocus = body.contains(document.activeElement);
            this.chosen = chosen;
            this.importCard.querySelector('[data-fc-transfer-aside]').hidden = !chosen;

            if (!chosen) {
                body.innerHTML =
                    '<div><button type="button" class="fc-address-book__drop w-full" data-fc-transfer-action="choose">' +
                    '<span class="fc-address-book__drop-icon" aria-hidden="true"><i class="fa-solid fa-cloud-arrow-up"></i></span>' +
                    '<span class="fc-address-book__drop-title">Drop an exported <code>.json</code> here, or <u>choose a file</u></span></button>' +
                    this.problemHtml(problem) + '</div>';
                this.syncTicks(this.importCard);
                if (hadFocus) {
                    body.querySelector('.fc-address-book__drop').focus({ preventScroll: true });
                }
                return;
            }

            var exported = new Date(chosen.data.exportedAt || '');
            body.innerHTML = this.openedHtml(chosen, problem, 'fa-file-code', chosen.file.name, [
                chosen.data.site ? 'From ' + chosen.data.site : '',
                isNaN(exported.getTime()) ? '' : 'Exported ' + global.fcFormatAdminDate(exported),
                global.FcGalleryUploadQueue.formatBytes(chosen.file.size)
            ],
            '<button type="button" class="btn btn-sm btn-light" data-fc-transfer-action="choose">Choose another file</button>' +
                '<button type="button" class="btn btn-sm btn-light" data-fc-transfer-action="cancel">Cancel</button>');
            this.syncTicks(this.importCard);
            if (hadFocus) {
                this.importCard.querySelector('[data-fc-transfer-action="import"]').focus({ preventScroll: true });
            }
        }

        problemHtml(problem) {
            return problem
                ? '<div class="fc-address-book__note" data-tone="bad" role="alert"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i><span>' +
                    global.FC.util.escapeHtml(problem) + '</span></div>'
                : '';
        }

        /** A file or backup open in its card: its name and `buttons`, then a tick on each of its parts. */
        openedHtml(opened, problem, icon, name, meta, buttons) {
            var esc = global.FC.util.escapeHtml;
            var self = this;
            var groups = {};
            opened.parts.forEach(function (part) {
                var ticked = part.can_import && (!opened.ticked || opened.ticked.indexOf(part.id) !== -1);
                groups[part.group] = (groups[part.group] || '') + self.partHtml(part, ticked);
            });
            return '<div><div class="fc-address-book__file"><span class="fc-address-book__file-icon" aria-hidden="true"><i class="fa-solid ' + icon + '"></i></span>' +
                '<span class="fc-address-book__file-text"><span class="fc-address-book__file-name" title="' + esc(name) + '">' + esc(name) + '</span>' +
                '<span class="fc-address-book__file-meta">' + esc(meta.filter(Boolean).join(' · ')) + '</span></span>' +
                '<span class="fc-transfer__file-actions">' + buttons + '</span></div>' + this.problemHtml(problem) + '</div>' +
                Object.keys(groups).map(function (label) {
                    return '<div role="group" aria-label="' + esc(label) + '" data-fc-transfer-group><label class="fc-gp-tree__label">' +
                        self.checkHtml('data-fc-transfer-all') + '<span class="fc-gp-section__title">' + esc(label) + '</span></label>' +
                        '<div class="fc-transfer__parts">' + groups[label] + '</div></div>';
                }).join('');
        }

        partHtml(part, ticked) {
            var esc = global.FC.util.escapeHtml;
            return '<label class="fc-gp-tree__label fc-transfer__part">' +
                this.checkHtml('value="' + esc(part.id) + '" data-fc-transfer-part' + (ticked ? ' checked' : '') + (part.can_import ? '' : ' disabled')) +
                '<i class="fa-solid ' + esc(part.icon) + ' fc-transfer__icon" aria-hidden="true"></i>' +
                '<span class="fc-transfer__text"><span class="fc-transfer__name">' + esc(part.label) + '</span>' +
                '<span class="fc-transfer__hint">' + esc(part.hint) + '</span></span></label>';
        }

        checkHtml(attributes) {
            return '<span class="fc-gp-tree__check"><input type="checkbox" class="fc-gp-tree__check-input" ' + attributes + '>' +
                '<span class="fc-gp-tree__check-ui" aria-hidden="true"><i class="fa-solid fa-check fc-gp-tree__check-icon fc-gp-tree__check-icon--on"></i>' +
                '<i class="fa-solid fa-minus fc-gp-tree__check-icon fc-gp-tree__check-icon--partial"></i></span></span>';
        }

        importFile(button) {
            var self = this;
            var ids = this.ticked(this.importCard);
            if (this.busy) {
                return;
            }
            var added = ids.filter(function (id) {
                return ADDED_TO[id];
            });
            var replaced = ids.filter(function (id) {
                return !ADDED_TO[id];
            });
            ask(button, {
                title: 'Import into this site?',
                message: [
                    replaced.length ? 'This replaces {replaced} on this site.' : '',
                    added.length
                        ? (replaced.length ? 'It adds to {added}, replacing only ' : 'This adds to {added} on this site, replacing only ') +
                            listed(added.map(function (id) {
                                return ADDED_TO[id];
                            })) + '.'
                        : '',
                    'A backup of what is there now is saved first.',
                    this.unsavedTabs().length ? 'Unsaved changes on other tabs will be lost.' : ''
                ].filter(Boolean).join(' '),
                emphasis: { replaced: this.named(replaced), added: this.named(added) },
                confirmLabel: 'Import'
            }).then(function (ok) {
                if (ok) {
                    self.sendImport(button, ids);
                }
            });
        }

        /**
         * The requests that carry the parts ticked, in saving order. A part or item too large for this server
         * goes into `done` as an error instead.
         */
        pack(ids, done) {
            var held = sections(this.chosen.data);
            // The form around the file takes a little of what the server accepts.
            var limit = this.state.transferMaxBytes - 4096;
            var most = Math.min(REQUEST_BYTES, limit);
            var requests = [];
            var open = null;
            this.state.transferParts.forEach(function (part) {
                part.keys.forEach(function (key) {
                    var value = held[part.section][key];
                    if (ids.indexOf(part.id) === -1 || isEmpty(value)) {
                        return;
                    }
                    if (part.id === 'addresses') {
                        if (typeof value.gzip !== 'string' || !value.gzip || value.gzip.length % 4) {
                            addResult(done, part.id, { error: UNREADABLE });
                            return;
                        }
                        requests = requests.concat(addressRequests(value.gzip, most));
                        open = null;
                        return;
                    }
                    var inItems = IN_ITEMS.indexOf(part.id) !== -1 && typeof value === 'object';
                    (inItems ? Object.keys(value) : [key]).forEach(function (name) {
                        var item = inItems ? value[name] : value;
                        var size = new Blob([JSON.stringify(name), JSON.stringify(item)]).size;
                        if (size > limit) {
                            addResult(done, part.id, {
                                error: (!inItems ? 'It' : item && item.planner_id ? 'Entry ' + item.planner_id : name) + ' is larger than this server accepts (' +
                                    global.FcGalleryUploadQueue.formatBytes(limit) + ').'
                            });
                            return;
                        }
                        if (!open || open.size + size > most || open.items === REQUEST_ITEMS) {
                            open = { ids: [], size: 0, items: 0, file: { settings: {}, data: {} } };
                            requests.push(open);
                        }
                        if (open.ids.indexOf(part.id) === -1) {
                            open.ids.push(part.id);
                        }
                        var into = open.file[part.section];
                        if (!inItems) {
                            into[key] = item;
                        } else if (Array.isArray(value)) {
                            (into[key] = into[key] || []).push(item);
                        } else {
                            (into[key] = into[key] || {})[name] = item;
                        }
                        open.size += size;
                        open.items++;
                    });
                });
            });
            return requests;
        }

        /** @returns {Promise<Object<string, Object>>} what one request did, by part id, as import() answers */
        send(request) {
            var form = new FormData();
            form.append('csrf', this.state.csrf);
            if (!request.chunk) {
                form.append('parts', request.ids.join(','));
                form.append('file', new Blob([JSON.stringify(request.file)], { type: 'application/json' }), 'import.json');
                return post('import', form).then(function (answer) {
                    if (!answer.results) {
                        throw new Error(answer.error || 'Could not import the file.');
                    }
                    return answer.results;
                });
            }

            var text = '';
            try {
                text = global.atob(request.base64);
            } catch (e) {
                return Promise.resolve({ addresses: { error: UNREADABLE } });
            }
            var bytes = new Uint8Array(text.length);
            for (var i = 0; i < text.length; i++) {
                bytes[i] = text.charCodeAt(i);
            }
            Object.keys(request.chunk).forEach(function (field) {
                form.append(field, String(request.chunk[field]));
            });
            form.append('chunk', new Blob([bytes]), 'addresses.gz');
            return post('address-book-import', form).then(function (answer) {
                if (!answer.ok) {
                    return { addresses: { error: answer.error || 'It could not be saved.' } };
                }
                return answer.done ? { addresses: { saved: true, count: answer.details.streets } } : {};
            });
        }

        /** Holds Settings still while `button` works: an edit made meanwhile is lost to the reload, an export would be half of each site. */
        hold(on, button) {
            this.busy = on;
            global.FC.util.setSaving(button, on);
            document.querySelectorAll(
                '[data-fc-settings-tablist], [data-fc-transfer-group], [data-fc-transfer-action], .fc-transfer__file-actions, .fc-backups__list'
            ).forEach(function (el) {
                el.inert = on && el !== button;
            });
        }

        /** Saves what an import is about to write, but for what an earlier try with the file has. @returns {Promise<boolean>} whether to go on */
        backUpFirst(button, chosen, ids) {
            var self = this;
            // That one may have been deleted since.
            if (!this.state.transferBackups.some(function (backup) {
                return backup.file === chosen.copy;
            })) {
                chosen.backedUp = [];
                chosen.copy = '';
            }
            var left = ids.filter(function (id) {
                return chosen.backedUp.indexOf(id) === -1;
            });
            if (!left.length) {
                return Promise.resolve(true);
            }
            return post('backup-create', { csrf: this.state.csrf, parts: left.join(',') }).then(function (answer) {
                if (!answer.ok) {
                    throw Object.assign(new Error(answer.error || 'The server did not say why.'), { signedOut: !answer.backups });
                }
                self.takeBackups(answer);
                chosen.backedUp = chosen.backedUp.concat(left);
                // No file when this site had nothing to save.
                chosen.copy = chosen.copy || answer.file;
                return true;
            }).catch(function (error) {
                // The import would be refused as well.
                if (error.signedOut) {
                    throw error;
                }
                return ask(button, {
                    title: 'Import without a backup?',
                    message: 'What is there now could not be saved first. {error} Without a backup, this import cannot be undone.',
                    emphasis: { error: error.message },
                    confirmLabel: 'Import'
                });
            });
        }

        sendImport(button, ids) {
            var self = this;
            var chosen = this.chosen;
            var done = {};
            var requests = this.pack(ids, done);
            var total = requests.reduce(function (sum, request) {
                return sum + request.size;
            }, 0);
            var sent = 0;
            var at = 0;
            var cancelled = false;
            this.hold(true, button);
            this.addProgress(this.importCard, 'Import');

            var next = function () {
                if (at === requests.length) {
                    return;
                }
                var request = requests[at];
                self.showProgress('Importing ' + (request.ids.length > 3 ? counted(request.ids.length, 'part') : listed(self.labels(request.ids))) + '…', sent / total);
                // The address book's first piece refused, the rest of it has nothing to join.
                return (request.chunk && done.addresses ? Promise.resolve({}) : self.send(request)).then(function (results) {
                    Object.keys(results).forEach(function (id) {
                        addResult(done, id, results[id]);
                    });
                    sent += request.size;
                    at++;
                    return next();
                });
            };

            this.showProgress('Saving a backup…', 0);
            this.backUpFirst(button, chosen, ids.filter(function (id) {
                return requests.some(function (request) {
                    return request.ids.indexOf(id) !== -1;
                });
            })).then(function (goOn) {
                cancelled = !goOn;
                return goOn ? next() : null;
            }).then(function () {
                if (!cancelled) {
                    self.finish(button, done, false, 'imported');
                    return;
                }
                self.hold(false, button);
                chosen.ticked = ids;
                self.showImport(chosen);
            }, function (error) {
                // The server is out of reach or has signed the admin out: what was still to go is not in.
                requests.slice(at).forEach(function (request) {
                    request.ids.forEach(function (id) {
                        addResult(done, id, { error: (error && error.message) || 'Could not import the file.' });
                    });
                });
                self.finish(button, done, true, 'imported');
            });
        }

        /** Ends an import or a restore: reloads when it changed this site, or says in its card what did not go through. */
        finish(button, done, stopped, verb, note) {
            var isImport = verb === 'imported';
            var opened = isImport ? this.chosen : this.opened;
            var saved = Object.keys(done).some(function (id) {
                return done[id].saved;
            });
            // Pressed again, the button goes on with these.
            var failed = Object.keys(done).filter(function (id) {
                return done[id].errors.length;
            });
            var text = this.summary(done, verb) + (note || '') +
                (isImport && saved && failed.length && opened.copy ? ' To undo it, restore the backup saved before it.' : '');
            if (saved && !stopped) {
                this.busy = false;
                global.FC.Settings.reloadWithNotice(text, failed.length ? 'error' : 'success');
                return;
            }
            this.hold(false, button);
            opened.ticked = failed;
            text += saved ? ' Reload this page to see what is ' + (isImport ? 'in' : 'back') + '.' : '';
            if (isImport) {
                this.showImport(opened, text);
            } else {
                this.openBackup(opened, text);
            }
        }

        /** Puts a bar under the name of what is open in a card, for showProgress() to move. */
        addProgress(card, label) {
            card.querySelector('.fc-address-book__file').insertAdjacentHTML(
                'afterend',
                '<div class="fc-transfer__progress"><div class="fc-address-book__progress" role="progressbar" aria-label="' + label + '" aria-valuemin="0" aria-valuemax="100"><span></span></div>' +
                '<div class="fc-address-book__progress-meta"><span aria-live="polite"></span><strong></strong></div></div>'
            );
        }

        showProgress(text, share) {
            var bar = this.panel.querySelector('[role="progressbar"]');
            var percent = Math.round(share * 100);
            var meta = bar.nextElementSibling;
            bar.setAttribute('aria-valuenow', String(percent));
            bar.firstElementChild.style.width = percent + '%';
            // Only when it changes, as a screen reader reads it out each time it is set.
            if (meta.firstElementChild.textContent !== text) {
                meta.firstElementChild.textContent = text;
            }
            meta.lastElementChild.textContent = percent + '%';
        }

        /** What was imported or restored and what was not, parts with the same problem together. */
        summary(done, verb) {
            var self = this;
            var through = {};
            var problems = {};
            this.state.transferParts.forEach(function (part) {
                var result = done[part.id];
                if (!result) {
                    return;
                }
                var name = part.label + (result.count ? ' (' + counted(result.count, part.noun) + ')' : '');
                if (!result.errors.length) {
                    through[part.id] = name;
                    return;
                }
                var problem = (result.saved ? ' only partly ' : ' not ') + verb + ': ' + result.errors.join(' ');
                (problems[problem] = problems[problem] || {})[part.id] = name;
            });
            var went = this.inShort(through, 'all settings');
            return (went ? [verb.charAt(0).toUpperCase() + verb.slice(1) + ' ' + went + '.'] : []).concat(Object.keys(problems).map(function (problem) {
                var names = problems[problem];
                var ids = Object.keys(names);
                return self.inShort(names, 'All settings') + (ids.length > 1 || /s( \(|$)/.test(names[ids[0]]) ? ' were' : ' was') + problem;
            })).join(' ');
        }

        /** Takes the backups there are now out of an answer. */
        takeBackups(answer) {
            if (answer.backups) {
                this.state.transferBackups = answer.backups;
                if (!this.opened) {
                    this.listBackups();
                }
            }
        }

        /** Draws the Backups card's list, newest first. */
        listBackups() {
            var self = this;
            var backups = this.state.transferBackups;
            this.showMenu(null);
            this.opened = null;
            this.backupsCard.querySelector('[data-fc-transfer-aside="list"]').hidden = false;
            this.backupsCard.querySelector('[data-fc-transfer-aside="opened"]').hidden = true;
            this.backupsCard.querySelector('[data-fc-transfer-body]').innerHTML = '<div>' + (backups.length
                ? '<ul class="fc-desc-update__list fc-backups__list"' + (this.busy ? ' inert' : '') + '>' + backups.map(function (backup) {
                    return self.backupHtml(backup);
                }).join('') + '</ul>'
                : '<p class="m-0 text-sm text-slate-500">No backups yet. One is saved before each import, or press Create Backup.</p>') + '</div>';
        }

        /** One backup in the list: when it was made, what it holds, and what this role may do with it. */
        backupHtml(backup) {
            var esc = global.FC.util.escapeHtml;
            var made = when(backup);
            var names = {};
            var held = this.state.transferParts.filter(function (part) {
                return backup.parts && backup.parts[part.id] !== undefined;
            });
            held.forEach(function (part) {
                names[part.id] = part.label;
            });
            var holds = !backup.parts ? 'This backup cannot be read' : backup.whole ? 'Everything' : this.inShort(names, 'All settings');
            var option = function (action, icon, label) {
                return '<button type="button" class="fc-products-download-dropdown__option fc-admin-menu__option' + (action === 'delete' ? ' fc-admin-menu__option--danger' : '') +
                    '" role="menuitem" data-fc-transfer-menu="' + action + '"><span class="fc-admin-menu__option-icon" aria-hidden="true"><i class="fa-solid ' + icon + '"></i></span>' +
                    '<span class="fc-admin-menu__option-text"><span class="fc-admin-menu__option-label">' + label + '</span></span></button>';
            };
            var keep = (held.length && held.every(function (part) {
                return part.can_export;
            }) ? option('download', 'fa-download', 'Download') : '') + (held.some(function (part) {
                return part.can_import;
            }) ? option('open', 'fa-rotate-left', 'Restore') : '');
            var remove = held.every(function (part) {
                return part.can_export || part.can_import;
            }) ? option('delete', 'fa-trash-can', 'Delete') : '';

            return '<li class="fc-desc-update__item fc-backups__item" data-fc-transfer-backup="' + esc(backup.file) + '"><div class="fc-backups__text">' +
                '<div class="fc-backups__when"><span>' + esc(made) + '</span>' +
                (backup.before_import ? '<span class="fc-desc-update__source fc-desc-update__source--muted">Before import</span>' : '') + '</div>' +
                '<div class="fc-backups__file"><span>' + esc(holds) + ' · ' + esc(global.FcGalleryUploadQueue.formatBytes(backup.size)) + '</span></div></div>' +
                (keep || remove
                    ? '<div class="fc-products-download-dropdown fc-backups__menu"><button type="button" class="btn btn-sm btn-light fc-backups__gear fc-products-download-trigger"' +
                        ' aria-haspopup="menu" aria-expanded="false" aria-label="Actions for the backup of ' + esc(made) + '" title="Actions"><i class="fa-solid fa-gear" aria-hidden="true"></i></button>' +
                        '<div class="fc-products-download-dropdown__panel fc-admin-menu__panel" role="menu" aria-label="Actions" hidden>' +
                        [keep, remove].filter(Boolean).map(function (group) {
                            return '<div class="fc-admin-menu__group">' + group + '</div>';
                        }).join('<div class="fc-admin-menu__divider" role="separator"></div>') + '</div></div>'
                    : '') + '</li>';
        }

        createBackup(button) {
            var note = this.leftOut(this.unsavedTabs());
            this.changeBackups(button, 'backup-create', {}, 'Could not save a backup.', function (answer) {
                return (answer.created ? 'Backup saved.' : 'Nothing has changed since the last backup.') + note;
            });
        }

        downloadBackup(backup, gear) {
            this.download(gear, 'action=backup-download&file=' + encodeURIComponent(backup.file), 'Downloaded {name}.', 'Could not download the backup.');
        }

        deleteBackup(backup, gear) {
            var self = this;
            ask(gear, {
                title: 'Delete this backup?',
                message: 'The backup of {date} will be deleted for good. It cannot be brought back.',
                emphasis: { date: when(backup) },
                confirmLabel: 'Delete'
            }).then(function (ok) {
                if (ok) {
                    self.changeBackups(gear, 'backup-delete', { file: backup.file }, 'Could not delete the backup.', function () {
                        return 'Backup deleted.';
                    });
                }
            });
        }

        /** Makes or deletes a backup, and says how that went. */
        changeBackups(button, action, body, failure, success) {
            var self = this;
            this.hold(true, button);
            return post(action, Object.assign({ csrf: this.state.csrf }, body)).then(function (answer) {
                self.takeBackups(answer);
                if (!answer.ok) {
                    throw new Error(answer.error || failure);
                }
                global.FC.util.toast('success', success(answer), TOAST_TRANSFER);
            }).catch(function (error) {
                global.FC.util.toast('error', error.message || failure, TOAST_TRANSFER);
            }).then(function () {
                self.hold(false, button);
                // The gear of a backup deleted is gone with the old list.
                refocus(button.isConnected ? button : self.backupsCard.querySelector('[data-fc-transfer-action="backup"]'));
            });
        }

        /** Shows what one backup holds, with a tick on each part, in place of the list. */
        openBackup(opened, problem) {
            var backup = opened.backup;
            var card = this.backupsCard;
            this.opened = opened;
            opened.parts = this.state.transferParts.filter(function (part) {
                return backup.parts[part.id] !== undefined;
            }).map(function (part) {
                // The backup's own count; the page's hint is of this site now. Store Products are not counted.
                var hint = part.noun && part.id !== 'store-products' ? counted(backup.parts[part.id], part.noun) : part.empty ? '' : part.hint;
                return Object.assign({}, part, { hint: part.can_import ? hint : 'Your role cannot restore this' });
            });
            card.querySelector('[data-fc-transfer-aside="list"]').hidden = true;
            card.querySelector('[data-fc-transfer-aside="opened"]').hidden = false;
            card.querySelector('[data-fc-transfer-body]').innerHTML = this.openedHtml(opened, problem, 'fa-clock-rotate-left', 'Backup of ' + when(backup), [
                backup.before_import ? 'Saved before an import' : '',
                global.FcGalleryUploadQueue.formatBytes(backup.size)
            ], '<button type="button" class="btn btn-sm btn-light" data-fc-transfer-action="back">Cancel</button>');
            this.syncTicks(card);
            card.scrollIntoView({ block: 'start' });
            card.querySelector('[data-fc-transfer-action="restore"]').focus({ preventScroll: true });
        }

        restoreBackup(button) {
            var self = this;
            var ids = this.ticked(this.backupsCard);
            var added = ids.filter(function (id) {
                return TAKEN_OUT_OF.indexOf(id) !== -1;
            });
            if (this.busy) {
                return;
            }
            ask(button, {
                title: 'Restore this backup?',
                message: [
                    'This puts {parts} back to the copy saved on {date}.',
                    added.length ? 'What an import has added to {added} since then is taken out; anything else added since stays.' : '',
                    'What is there now is not saved first: to keep it, cancel and press Create Backup.',
                    this.unsavedTabs().length ? 'Unsaved changes on other tabs will be lost.' : ''
                ].filter(Boolean).join(' '),
                emphasis: { parts: this.named(ids), added: this.named(added), date: when(this.opened.backup) },
                confirmLabel: 'Restore'
            }).then(function (ok) {
                if (ok) {
                    self.sendRestore(button, ids);
                }
            });
        }

        /** Puts the parts ticked back one after another, a long list in several requests. */
        sendRestore(button, ids) {
            var self = this;
            var done = {};
            var removed = {};
            var kept = 0;
            var at = 0;
            var from = 0;
            this.hold(true, button);
            this.addProgress(this.backupsCard, 'Restore');

            var next = function () {
                if (at === ids.length) {
                    return;
                }
                self.showProgress('Restoring ' + listed(self.labels([ids[at]])) + '…', at / ids.length);
                return post('backup-restore', { csrf: self.state.csrf, file: self.opened.backup.file, part: ids[at], from: from }).then(function (answer) {
                    // Only the refusal of a part comes with the backups there are; any other refuses the rest too.
                    if (!answer.ok && !answer.backups) {
                        throw new Error(answer.error);
                    }
                    self.takeBackups(answer);
                    addResult(done, ids[at], { saved: answer.ok || answer.count > 0, count: answer.count, error: answer.ok ? '' : answer.error || 'It could not be saved.' });
                    removed[ids[at]] = (removed[ids[at]] || 0) + (answer.removed || 0);
                    kept += answer.kept || 0;
                    from = (answer.ok && answer.next) || 0;
                    at += from ? 0 : 1;
                    return next();
                });
            };

            Promise.resolve().then(next).then(function () {
                return false;
            }, function (error) {
                ids.slice(at).forEach(function (id) {
                    addResult(done, id, { error: (error && error.message) || 'Could not restore the backup.' });
                });
                return true;
            }).then(function (stopped) {
                var takenOut = self.state.transferParts.filter(function (part) {
                    return removed[part.id];
                }).map(function (part) {
                    return counted(removed[part.id], part.noun);
                });
                self.finish(button, done, stopped, 'restored',
                    (takenOut.length ? ' Took out ' + listed(takenOut) + ' that an import had added.' : '') +
                    (kept ? ' Left alone, as changed since: ' + counted(kept, 'entry') + '.' : ''));
            });
        }
    }

    global.FC.Settings = global.FC.Settings || {};
    global.FC.Settings.tabs = global.FC.Settings.tabs || {};
    global.FC.Settings.tabs.importExport = new ImportExportTabController();
})(window);
