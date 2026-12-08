/**
 * Function to add or update an object in the array by key property
 * @param {array} objectArray 
 * @param {obj} obj 
 * @returns 
 */
function addObjectByKey(objectArray, obj) {
    const existingIndex = objectArray.findIndex(item => item.control_key === obj.control_key);
    if (existingIndex !== -1) {
        objectArray[existingIndex] = obj;
    } else {
        objectArray.push(obj);
    }

    return objectArray;
}

//----------------------------------------------------------------------------------

/**
 * Find Object by property value
 * @param {array} array 
 * @param {string} keyToFind 
 * @returns 
 */
function findObjectByKey(array, keyToFind) {
    for (let i = 0; i < array.length; i++) {
        if (array[i].key === keyToFind) {
            return array[i];
        }
    }
    return null;
}

//----------------------------------------------------------------------------------

/**
 * Get values from setting array
 * @param {array} setting 
 * @param {string} key 
 * @param {array} props 
 */
function updateElements(setting, key, props) {
    let entry = findObjectByKey(setting, key);
    for (let i = 0; i < props.length; i++) {
        updateElement(entry.key, props[i], entry[props[i]]);
    }
}

//----------------------------------------------------------------------------------

/**
 * Get global setting from localStorage
 */
function loadGlobalSetting() {
    let getGlobalSetting = localStorage.getItem('custom_fence-global-setting');
    let globalSettingObj = getGlobalSetting ? JSON.parse(getGlobalSetting)[0] : [];
    let globalSetting = globalSettingObj['settings'];
    let globalControlKey = globalSettingObj['control_key'];
    updateElements(globalSetting, "color_options", ["title", "subtitle", "color_code"]);
}

//----------------------------------------------------------------------------------

function clearFencingData() {
    // Planner reset: all tab payloads (custom_fence-0, custom_fence-0-slat, custom_fence-section,
    // custom_fence-global-setting, …), cart lines, plan blobs, countdown.
    removeItemStorageWith("custom_fence");
    removeItemStorageWith("cart_items");
    removeItemStorageWith("project-plans");
    removeItemStorageWith("countdown-date");
    // Step 2 Gate ONLY snapshots are section state too — keyed by the same (tab, style) pair as
    // custom_fence-{tab}-{slug}, which fcRemoveTabStyleState() already clears as a pair on a
    // per-section reset. They were missing here, and this function is what p1.js runs before
    // hydrating a saved quote (`?qid=`), so the PREVIOUS quote's snapshots survived the load:
    // picking that fence style in the loaded quote re-applied Step 2 — slat size, gap, height,
    // overall length — from a different customer's quote, silently overwriting the loaded values.
    removeItemStorageWith("fc-step2-go-snap-");
    // Last-clicked field slug, which z_fence.js reads back as the gate swing direction. Clearing
    // it here (it used to go only on the post-checkout wipe) is what "Clear All" and a `?qid=`
    // load need: z_fence's `last_clicked?.value?.includes('right') ? true : <DOM check>` takes the
    // stored value in preference to the rebuilt DOM, so a stale 'right' from the previous quote
    // pinned the new one's gate to the wrong side. Both read sites are null-safe — JSON.parse(null)
    // is null, and they fall through to the panel's own class — so removing it just restores the
    // DOM as the source of truth.
    try {
        localStorage.removeItem("last-clicked-value");
    } catch (e) {}
}

//----------------------------------------------------------------------------------

/**
 * Full browser wipe for fencing calculator keys (used after successful project-plan checkout push).
 */
function clearPlannerLocalStorage() {
    // Both extras this used to carry — the fc-step2-go-snap-* sweep and the last-clicked-value
    // removal — now live in clearFencingData(), because every planner-reset path (Clear All,
    // `?qid=` load, `?fence=` deep link) needs them, not just the post-checkout wipe. Repeating
    // them here would be a second place to keep in step with no behaviour of its own, so this is
    // deliberately a pure delegation; it stays as a distinct name because the call site reads as
    // "wipe the planner after a successful store push", not "reset fencing data".
    clearFencingData();
}

//----------------------------------------------------------------------------------

/** Remove every localStorage key whose name starts with `prefix` (snapshot keys first; safe while mutating). */
function removeItemStorageWith(prefix) {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(prefix)) keys.push(key);
    }
    keys.forEach(function (k) {
        localStorage.removeItem(k);
    });
}

//----------------------------------------------------------------------------------

/*function getCartItemStorage() {
    var values = [];
    Object.entries(localStorage).forEach(([key, value]) => {
        if (key.startsWith("cart_items")) {
            var cartData = JSON.parse(localStorage.getItem(key)),
                fence = key.split('-').pop();

            values.push({
                [fence]: cartData
            });
        }
    });
    return values;
}*/


function getCartItemStorage() {
    var values = [];
    Object.entries(localStorage).forEach(function(entry) {
        var key = entry[0];
        var value = entry[1];
        if (!key || key.indexOf('cart_items-') !== 0) {
            return;
        }
        var m = /^cart_items-(\d+)-(.+)$/.exec(key);
        if (!m) {
            return;
        }
        try {
            var cartData = JSON.parse(value);
            var id = m[2] + '-' + m[1];
            var row = {};
            row[id] = cartData;
            values.push(row);
        } catch (e) {}
    });
    return values;
}

/**
 * Restore cart_items-{section}-{slug} keys from saved planner cart_items_data (DB / session).
 */
function fcResolveSectionFenceSlugForCart(tabIdx0) {
    try {
        var raw = localStorage.getItem('custom_fence-' + tabIdx0);
        if (!raw) {
            return '';
        }
        var form = JSON.parse(raw);
        var slug = form && form[0] ? (form[0].style || form[0].fence || '') : '';
        return typeof normalizeFenceStyleSlug === 'function' ? normalizeFenceStyleSlug(slug) : String(slug || '');
    } catch (e) {
        return '';
    }
}

function fcNormalizePlannerCartItemsGrouped(cartItemsData) {
    var cart_items = [];

    if (typeof cartItemsData === 'string') {
        try {
            cart_items = JSON.parse(cartItemsData || '[]') || [];
        } catch (e) {
            cart_items = [];
        }
    } else if (Array.isArray(cartItemsData)) {
        cart_items = cartItemsData;
    } else if (cartItemsData && typeof cartItemsData === 'object') {
        cart_items = Object.keys(cartItemsData).map(function(key) {
            return cartItemsData[key];
        });
    }

    return Array.isArray(cart_items) ? cart_items : [];
}

function fcHydratePlannerCartItemsLocalStorage(cartItemsData, options) {
    options = options || {};
    var cart_items = fcNormalizePlannerCartItemsGrouped(cartItemsData);

    if (!cart_items.length) {
        return false;
    }

    if (options.clearFirst !== false) {
        removeItemStorageWith('cart_items-');
    }

    cart_items.forEach(function(row, rowIdx) {
        if (Array.isArray(row)) {
            var slugFromTab = fcResolveSectionFenceSlugForCart(rowIdx);
            if (!slugFromTab) {
                return;
            }
            try {
                localStorage.setItem('cart_items-' + rowIdx + '-' + slugFromTab, JSON.stringify(row));
            } catch (eRowArr) {}
            return;
        }

        if (!row || typeof row !== 'object') {
            return;
        }

        Object.keys(row).forEach(function(id) {
            var items = row[id];
            if (!Array.isArray(items)) {
                return;
            }

            var slug = '';
            var idx = String(rowIdx);
            var m = /^(.+)-(\d+)$/.exec(String(id));
            if (m) {
                slug = m[1];
                idx = m[2];
            } else {
                slug = fcResolveSectionFenceSlugForCart(rowIdx);
            }

            if (!slug) {
                return;
            }

            if (typeof normalizeFenceStyleSlug === 'function') {
                slug = normalizeFenceStyleSlug(slug);
            }

            try {
                localStorage.setItem('cart_items-' + idx + '-' + slug, JSON.stringify(items));
            } catch (eCart) {}
        });
    });

    return getCartItemStorage().length > 0;
}

function fcWhenPlannerQuoteReady(callback, options) {
    options = options || {};
    var maxMs = options.maxMs != null ? options.maxMs : 8000;
    var start = Date.now();

    function tick() {
        var ready = false;

        if ($('.fc-planner-page').length) {
            var $panel = $('.fc-planner-page .fencing-panel-container').first();
            var hasPanels =
                $panel.find('.fencing-panel-item, .fencing-panel-gate, .extra-panel-item').length > 0;
            var hasStyle = $('.fencing-style-item.fsi-selected').length > 0;
            ready = hasStyle && (hasPanels || Date.now() - start > 2500);
        }

        if (ready || Date.now() - start > maxMs) {
            if (typeof callback === 'function') {
                callback();
            }
            return;
        }

        setTimeout(tick, 200);
    }

    tick();
}

function fcRunQuoteReloadSubmit() {
    // A reloaded quote re-renders every section from storage; that is not a user gesture.
    if (typeof GlassPool !== 'undefined' && GlassPool.clampPromptState) {
        GlassPool.clampPromptState.armed = false;
    }
    fcWhenPlannerQuoteReady(function() {
        if (
            typeof fcHydratePlannerCartItemsLocalStorage === 'function' &&
            typeof fc_fence_info !== 'undefined' &&
            fc_fence_info &&
            fc_fence_info.cart_items_data
        ) {
            fcHydratePlannerCartItemsLocalStorage(fc_fence_info.cart_items_data);
        }

        var cart = typeof getCartItemStorage === 'function' ? getCartItemStorage() : [];
        if (cart && cart.length) {
            if (typeof Planner !== 'undefined' && typeof Planner.planCart === 'function') {
                Planner.planCart(true);
            }
            return;
        }

        var items =
            typeof fcGetPersistedFenceSectionCount === 'function'
                ? fcGetPersistedFenceSectionCount()
                : parseInt(localStorage.getItem('custom_fence-section'), 10);
        if (!Number.isFinite(items) || items < 1) {
            items = 1;
        }

        if (typeof fcRebuildPlannerCartSequential === 'function') {
            fcRebuildPlannerCartSequential(items, function() {
                if (typeof Planner !== 'undefined' && typeof Planner.planCart === 'function') {
                    Planner.planCart(true);
                }
            });
            return;
        }

        if (typeof Planner !== 'undefined' && typeof Planner.planCart === 'function') {
            Planner.planCart(true);
        }
    });
}


//----------------------------------------------------------------------------------

function mergeSettings(data, settings, key, modal_key) {
    //Check first if a control_key already exists and get it
    var find_existing_data = data.find(obj => obj[key] === modal_key);

    if (typeof find_existing_data !== "undefined") {
        let merge_settings = [];

        if( modal_key == 'gate' ) {

            find_existing_data?.settings?.fields?.forEach(obj => {
                merge_settings.push(obj);
            });

        } else {

            find_existing_data?.settings?.forEach(obj => {
                merge_settings.push(obj);
            });

        }

        settings.forEach(obj => {
            const indexToRemove = merge_settings.findIndex(item => item.key === obj.key);
            // Check if the object with the given ID was found
            if (indexToRemove !== -1) {
                // Remove the object from the array using splice
                merge_settings.splice(indexToRemove, 1);
            }
            merge_settings.push(obj);
        });
        settings = merge_settings;
    }

    return settings;
}

//----------------------------------------------------------------------------------

function updateOrCreateObjectInLocalStorage(key, newData) {
    // Check if the key already exists in localStorage
    if (localStorage.getItem(key)) {
        // If it exists, parse the JSON data and update the object
        const existingData = JSON.parse(localStorage.getItem(key));
        const updatedData = { ...existingData, ...newData };
        // Save the updated object back to localStorage
        //convert array to string
        if (updatedData['extra'] && Array.isArray(updatedData['extra'])) {
            updatedData['extra'] = updatedData['extra'].join(', ');
        }
        if (updatedData.mobile != null && updatedData.mobile !== '') {
            updatedData.mobile = fcNormalizeMobileForStorage(updatedData.mobile);
        }
        localStorage.setItem(key, JSON.stringify(updatedData));
    } else {
        // If the key doesn't exist, create a new object and save it to localStorage
        if (newData.mobile != null && newData.mobile !== '') {
            newData.mobile = fcNormalizeMobileForStorage(newData.mobile);
        }
        localStorage.setItem(key, JSON.stringify(newData));
    }
}

//----------------------------------------------------------------------------------

function getActiveFencing() {
    var sectionCount = parseInt(localStorage.getItem('custom_fence-section'), 10);
    if (!Number.isFinite(sectionCount) || sectionCount < 1) {
        return [];
    }
    var fenceStyle = [];
    for (var i = 0; i < sectionCount; i++) {
        var raw = localStorage.getItem('custom_fence-' + i);
        if (!raw) {
            continue;
        }
        try {
            var cf = JSON.parse(raw);
            if (cf && cf[0] && cf[0].style) {
                fenceStyle.push(cf[0].style);
            }
        } catch (e) {}
    }
    return fenceStyle.filter(function(v, p) {
        return fenceStyle.indexOf(v) === p;
    });
}

/**
 * How many planner sections use this fence style (matches `custom_fence-{n}` row style, slug-normalized).
 * @param {string} canonicalSlug — e.g. `fc_data[v].slug`
 * @param {string} [styleKey] — optional `fc_data` array key `v` when it can differ from stored `style`
 */
function fcPlannerSectionCountForFenceStyle(canonicalSlug, styleKey) {
    var target =
        typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(canonicalSlug)
            : String(canonicalSlug || '');
    var alt =
        styleKey !== undefined && styleKey !== null && styleKey !== ''
            ? typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(styleKey)
                : String(styleKey)
            : null;
    var n = 0;
    var sectionCount = parseInt(localStorage.getItem('custom_fence-section'), 10);
    if (!Number.isFinite(sectionCount) || sectionCount < 1) {
        return 0;
    }
    for (var i = 0; i < sectionCount; i++) {
        var raw = localStorage.getItem('custom_fence-' + i);
        if (!raw) {
            continue;
        }
        try {
            var cf = JSON.parse(raw);
            var st = cf && cf[0] && cf[0].style;
            if (!st) {
                continue;
            }
            var stNorm =
                typeof normalizeFenceStyleSlug === 'function' ? normalizeFenceStyleSlug(st) : String(st);
            if (stNorm === target || (alt !== null && stNorm === alt)) {
                n++;
            }
        } catch (e) {}
    }
    return n;
}

//----------------------------------------------------------------------------------

function savePlanner() {
    // var form = $('form')[0]; 
    var formData = new FormData();
    formData.set("action", 'save_planner');
    if (typeof planner_id !== 'undefined' && planner_id) {
        formData.set("planner_id", String(planner_id).trim());
    }
    $.ajax({
        url: 'checkout',
        type: "POST",
        data: formData,
        headers: {},
        contentType: false,
        cache: false,
        processData: false,
        success: function(response) {
            try {
                var info = JSON.parse(response);

                if (!info.error) {
                    var $qidEl = $('.quote-id-card .qic-body [id]').first();
                    if ($qidEl.length) {
                        $qidEl.text(info.id);
                    } else {
                        $('.quote-id-card .qic-body').html(info.id);
                    }
                }

            } catch (err) {

            }
        }
    });
}

//----------------------------------------------------------------------------------

const submitModal = document.getElementById("submit-modal");
const formDownload = document.getElementById("fc-planning-form");
const projectPlanKey = "project-plans";

function fcGetOtherProductsRoot() {
    return document.querySelector('#submit-modal .fc-other-products');
}

function fcSyncOtherProductsSelectionUi(root) {
    root = root || fcGetOtherProductsRoot();
    if (!root) {
        return;
    }

    $(root).find('.fc-form-check-img').each(function() {
        var $box = $(this);
        $box.toggleClass('fc-selected', $box.find('input').is(':checked'));
    });
}

function fcParseOtherProductsExtraValues(raw) {
    if (raw === null || raw === undefined || raw === '') {
        return [];
    }

    if (Array.isArray(raw)) {
        return raw.map(function(item) {
            return String(item).trim();
        }).filter(Boolean);
    }

    if (typeof raw === 'string') {
        var trimmed = raw.trim();
        if (trimmed === '' || trimmed === 'nothing') {
            return [];
        }

        if (trimmed.charAt(0) === '[') {
            try {
                var decoded = JSON.parse(trimmed);
                if (Array.isArray(decoded)) {
                    return fcParseOtherProductsExtraValues(decoded);
                }
            } catch (eJson) {}
        }

        if (trimmed.indexOf(',') !== -1) {
            return trimmed.split(',').map(function(part) {
                return part.trim();
            }).filter(Boolean);
        }

        return [trimmed];
    }

    return [];
}

/**
 * Persist NIL vs extra[] exclusively into project-plans localStorage.
 */
function fcPersistOtherProductsToProjectPlans() {
    var root = fcGetOtherProductsRoot();
    if (!root) {
        return;
    }

    var $root = $(root);
    var nilChecked = $root.find('input[name="nothing_extra"]').is(':checked');
    var extras = [];

    $root.find('input[name="extra[]"]:checked').each(function() {
        extras.push(String($(this).val()));
    });

    var existing = {};
    try {
        existing = JSON.parse(localStorage.getItem(projectPlanKey) || '{}') || {};
    } catch (eRead) {
        existing = {};
    }

    delete existing['extra[]'];

    if (nilChecked) {
        existing.nothing_extra = 'nothing';
        delete existing.extra;
    } else if (extras.length) {
        existing.extra = extras;
        delete existing.nothing_extra;
    } else {
        delete existing.extra;
        delete existing.nothing_extra;
    }

    localStorage.setItem(projectPlanKey, JSON.stringify(existing));
}

/**
 * Restore NIL vs extra[] from project-plans localStorage into the modal.
 */
function fcRestoreOtherProductsFromProjectPlans() {
    var root = fcGetOtherProductsRoot();
    if (!root) {
        return;
    }

    var $root = $(root);
    var formData = {};

    try {
        formData = JSON.parse(localStorage.getItem(projectPlanKey) || '{}') || {};
    } catch (eRead) {
        formData = {};
    }

    var extras = fcParseOtherProductsExtraValues(
        formData['extra[]'] !== undefined ? formData['extra[]'] : formData.extra
    );
    var nilSelected = String(formData.nothing_extra || '') === 'nothing';

    if (!nilSelected && extras.length === 0 && String(formData.extra || '') === 'nothing') {
        nilSelected = true;
    }

    $root.find('input[name="extra[]"]').prop('checked', false);
    $root.find('input[name="nothing_extra"]').prop('checked', false);

    if (nilSelected) {
        $root.find('input[name="nothing_extra"]').prop('checked', true);
    } else {
        extras.forEach(function(val) {
            $root.find('input[name="extra[]"][value="' + val + '"]').prop('checked', true);
        });
    }

    fcSyncOtherProductsSelectionUi(root);
}

/**
 * Save form data to local storage whenever a field changes
 */
function saveFormData() {

    const formData = {};
    const otherFormFields = formDownload ? formDownload.querySelectorAll("[name=notes]") : '';
    const formFields = submitModal.querySelectorAll("[name]");
    let formFieldsArray = [...formFields, ...otherFormFields];

    $(formFieldsArray).each(function(i, item) {

        var name = $(item).attr('name'),
            type = $(item).attr('type'),
            val = $(item).val();

        if (type === "checkbox") {
            formData[name] = formData[name] || [];

            if ($(item).is(':checked')) {
                formData[name].push(val);
            }

        } else if (type === "radio") {

            if ($(item).is(':checked')) {
                formData[name] = val;
            }

            if ($('[name="' + name + '"]').length == 1) {
                if (!$(item).is(':checked')) {
                    formData[name] = '';
                }
            }

        } else {

            if (name === 'mobile' && val != null && val !== '') {
                val = fcNormalizeMobileForStorage(val);
            }
            formData[name] = val;
        }

    });

    updateOrCreateObjectInLocalStorage(projectPlanKey, formData);
    fcPersistOtherProductsToProjectPlans();
}

//----------------------------------------------------------------------------------

// Add event listeners TO form elements inside the submit-modal div
if (submitModal) {
    $(document).on('keyup', 'textarea, input', saveFormData);
    submitModal.addEventListener("change", saveFormData);
}

//----------------------------------------------------------------------------------

/**
 * Restore data from local storage when the page loads
 */
function restoreFormData() {
    const formData = JSON.parse(localStorage.getItem(projectPlanKey)) || {};
    for (const key in formData) {
        const input = document.querySelector(`[name="${key}"]`);
        if (input) {
            if (input.type === "checkbox") {
                let selectedValues = formData[key];
                if (!Array.isArray(selectedValues)) {
                    if (typeof selectedValues === 'string') {
                        selectedValues = selectedValues
                            .split(',')
                            .map(item => item.trim())
                            .filter(Boolean);
                    } else if (selectedValues === undefined || selectedValues === null) {
                        selectedValues = [];
                    } else {
                        selectedValues = [String(selectedValues).trim()];
                    }
                } else {
                    selectedValues = selectedValues.map(item => String(item).trim());
                }

                if (Array.isArray(selectedValues)) {
                    for (let i = 0; i < selectedValues.length; i++) {
                        var checkBox = document.querySelector('input[type=checkbox][name="' + key + '"][value="' + selectedValues[i] + '"]');
                        if (checkBox) checkBox.checked = true;
                    }
                } else {
                    var checkBox = document.querySelector('input[type=checkbox][name="' + key + '"][value="' + formData[key] + '"]');
                    checkBox.checked = true;
                }
            } else if (input.type === "radio") {
                var radioBtn = document.querySelector('input[type=radio][name="' + key + '"][value="' + formData[key] + '"]');
                if (radioBtn) radioBtn.checked = true;
            } else if (input.type === "select-one") {
                input.value = formData[key];
            } else {
                // Storage is bare digits; the field always shows them spaced, through the same
                // mask typing goes through - a short legacy number groups the way typing those
                // same digits would, rather than sitting there unformatted.
                input.value = key === 'mobile'
                    ? HELPER.formatAustralianMobileInput(formData[key])
                    : formData[key];
            }
        }
    }

    fcRestoreOtherProductsFromProjectPlans();

    // Values above were set without events; float the labels of now-filled fields.
    if (typeof fcSyncDownloadPlansFloatingLabels === 'function') {
        fcSyncDownloadPlansFloatingLabels();
    }
}

//----------------------------------------------------------------------------------

/**
 * Keys equal to basePrefix or starting with basePrefix + '-' (avoids custom_fence-10 when targeting custom_fence-1).
 */
function fcListLocalStorageKeysWithBasePrefix(basePrefix) {
    var out = [];
    for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) {
            continue;
        }
        if (k === basePrefix || k.indexOf(basePrefix + '-') === 0) {
            out.push(k);
        }
    }
    return out;
}

/**
 * Distinct numeric rungs for keys like prefix + N or prefix + N + '-' + … (N integer).
 */
function fcPlannerStorageNumericRungs(prefix) {
    var escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp('^' + escaped + '(\\d+)(?:$|-)');
    var seen = {};
    for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) {
            continue;
        }
        var m = k.match(re);
        if (m) {
            seen[parseInt(m[1], 10)] = true;
        }
    }
    return Object.keys(seen)
        .map(function(x) {
            return parseInt(x, 10);
        })
        .sort(function(a, b) {
            return a - b;
        });
}

/**
 * Cart uses two shapes (legacy session merge vs cart-items.js):
 * - Flat blob: `cart_items-{sectionIndex}` (0-based, same as custom_fence index) from session reload.
 * - Slug BOM: `cart_items-{sectionIndex + 1}-{slug}` from FENCES.cartItems.init (1-based bucket).
 * Only the deleted section must be removed — do not remove `cart_items-{d+1}` flat (that is the next section).
 */
function fcRemovePlannerStorageForDeletedSection(deletedTabIndex0) {
    var d = parseInt(deletedTabIndex0, 10);
    if (!Number.isFinite(d) || d < 0) {
        return;
    }
    fcListLocalStorageKeysWithBasePrefix('custom_fence-' + d).forEach(function(k) {
        localStorage.removeItem(k);
    });

    localStorage.removeItem('cart_items-' + d);

    var slugBucketPrefix = 'cart_items-' + (d + 1) + '-';
    var slugKeys = [];
    for (var si = 0; si < localStorage.length; si++) {
        var sk = localStorage.key(si);
        if (sk && sk.indexOf(slugBucketPrefix) === 0) {
            slugKeys.push(sk);
        }
    }
    slugKeys.forEach(function(k) {
        localStorage.removeItem(k);
    });
}

function fcListCartFlatNumericIndices() {
    var seen = {};
    for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) {
            continue;
        }
        var m = /^cart_items-(\d+)$/.exec(k);
        if (m) {
            seen[parseInt(m[1], 10)] = true;
        }
    }
    return Object.keys(seen)
        .map(function(x) {
            return parseInt(x, 10);
        })
        .sort(function(a, b) {
            return a - b;
        });
}

function fcRenameCartFlatKeysAfterSectionDelete(deletedTabIndex0) {
    var d = parseInt(deletedTabIndex0, 10);
    if (!Number.isFinite(d) || d < 0) {
        return;
    }
    fcListCartFlatNumericIndices()
        .filter(function(n) {
            return n > d;
        })
        .sort(function(a, b) {
            return a - b;
        })
        .forEach(function(n) {
            var oldK = 'cart_items-' + n;
            var newK = 'cart_items-' + (n - 1);
            var val = localStorage.getItem(oldK);
            if (val != null) {
                localStorage.removeItem(oldK);
                localStorage.setItem(newK, val);
            }
        });
}

function fcRenameCartSlugBucketsAfterSectionDelete(deletedTabIndex0) {
    var d = parseInt(deletedTabIndex0, 10);
    if (!Number.isFinite(d) || d < 0) {
        return;
    }
    var buckets = {};
    for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) {
            continue;
        }
        var m = /^cart_items-(\d+)-(.+)/.exec(k);
        if (m) {
            buckets[parseInt(m[1], 10)] = true;
        }
    }
    Object.keys(buckets)
        .map(function(x) {
            return parseInt(x, 10);
        })
        .filter(function(b) {
            return b > d + 1;
        })
        .sort(function(a, b) {
            return a - b;
        })
        .forEach(function(b) {
            var oldPrefix = 'cart_items-' + b + '-';
            var newPrefix = 'cart_items-' + (b - 1) + '-';
            var keys = [];
            for (var j = 0; j < localStorage.length; j++) {
                var ck = localStorage.key(j);
                if (ck && ck.indexOf(oldPrefix) === 0) {
                    keys.push(ck);
                }
            }
            keys.forEach(function(key) {
                var rest = key.slice(oldPrefix.length);
                var val = localStorage.getItem(key);
                localStorage.removeItem(key);
                localStorage.setItem(newPrefix + rest, val);
            });
        });
}

/**
 * Rename all keys under oldPrefix to newPrefix; optionally set custom_fence base row [0].tab.
 */
function fcRenameLocalStorageKeyPrefix(oldPrefix, newPrefix, fixCustomFenceTab0) {
    var keys = fcListLocalStorageKeysWithBasePrefix(oldPrefix);
    keys.forEach(function(k) {
        var val = localStorage.getItem(k);
        var rest = k === oldPrefix ? '' : k.slice(oldPrefix.length);
        var newKey = newPrefix + rest;
        localStorage.removeItem(k);
        if (fixCustomFenceTab0 != null && /^custom_fence-\d+$/.test(newKey) && val) {
            try {
                var parsed = JSON.parse(val);
                if (parsed && parsed[0]) {
                    parsed[0].tab = fixCustomFenceTab0;
                    val = JSON.stringify(parsed);
                }
            } catch (e) {}
        }
        localStorage.setItem(newKey, val);
    });
}

/**
 * Snapshot planner fence + cart lines in localStorage (indices only; not project-plans).
 */
function fcCapturePlannerFenceCartStorageSnapshot() {
    var snap = {
        sectionRaw: localStorage.getItem('custom_fence-section'),
        kv: {}
    };
    var reCf = /^custom_fence-\d+(?:$|-)/;
    var reCart = /^cart_items-\d+(?:$|-)/;
    for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) {
            continue;
        }
        if (reCf.test(k) || reCart.test(k)) {
            snap.kv[k] = localStorage.getItem(k);
        }
    }
    return snap;
}

function fcClearPlannerFenceCartStorageKeys() {
    var reCf = /^custom_fence-\d+(?:$|-)/;
    var reCart = /^cart_items-\d+(?:$|-)/;
    var toRemove = [];
    for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) {
            continue;
        }
        if (reCf.test(k) || reCart.test(k)) {
            toRemove.push(k);
        }
    }
    toRemove.forEach(function(k) {
        localStorage.removeItem(k);
    });
}

/** Replace all indexed custom_fence / cart_items keys with snapshot (used after stale session merge). */
function fcApplyPlannerFenceCartStorageSnapshot(snap) {
    if (!snap || !snap.kv) {
        return;
    }
    fcClearPlannerFenceCartStorageKeys();
    Object.keys(snap.kv).forEach(function(k) {
        var v = snap.kv[k];
        if (v != null) {
            localStorage.setItem(k, v);
        }
    });
    if (snap.sectionRaw != null && snap.sectionRaw !== '') {
        localStorage.setItem('custom_fence-section', snap.sectionRaw);
    }
}

function fcReindexPlannerStorageAfterSectionDelete(deletedTabIndex0) {
    var d = parseInt(deletedTabIndex0, 10);
    if (!Number.isFinite(d) || d < 0) {
        return;
    }

    fcRemovePlannerStorageForDeletedSection(d);

    // Ascending so custom_fence-(d+1) moves into freed custom_fence-d before higher indices shift.
    fcPlannerStorageNumericRungs('custom_fence-')
        .filter(function(n) {
            return n > d;
        })
        .sort(function(a, b) {
            return a - b;
        })
        .forEach(function(n) {
            var newIdx = n - 1;
            fcRenameLocalStorageKeyPrefix('custom_fence-' + n, 'custom_fence-' + newIdx, newIdx);
        });

    fcRenameCartFlatKeysAfterSectionDelete(d);
    fcRenameCartSlugBucketsAfterSectionDelete(d);
    fcPlannerReindexClearedSectionsAfterDelete(d);
}

/**
 * The reset markers are section indices, so a delete has to shift them with everything else —
 * otherwise the marker points at whichever section moved down into that slot and suppresses the
 * server row for a section the user never reset.
 */
function fcPlannerReindexClearedSectionsAfterDelete(deletedTabIndex0) {
    var d = parseInt(deletedTabIndex0, 10);
    if (!Number.isFinite(d) || d < 0) {
        return;
    }
    var list = fcPlannerClearedSections();
    if (!list.length) {
        return;
    }
    var shifted = [];
    list.forEach(function(tab) {
        if (tab === d) {
            return;
        }
        shifted.push(tab > d ? tab - 1 : tab);
    });
    fcPlannerWriteClearedSections(shifted);
}

//----------------------------------------------------------------------------------

/**
 * Delete custom_fence-{idx} and custom_fence-{idx}-{styleIdx} instances in localStorage
 * @param {string} substring 
 */
function deleteAllEntriesBySubstring(substring) {
    // Use a while loop to delete all matching entries
    while (true) {
        // Find the index of the first matching key
        const index = Object.keys(localStorage).findIndex(key => key.indexOf(substring) !== -1);

        // If no more matching keys are found, exit the loop
        if (index === -1) {
            break;
        }
        // Get the matching key and delete the entry
        const matchingKey = Object.keys(localStorage)[index];
        localStorage.removeItem(matchingKey);
    }
}

//----------------------------------------------------------------------------------

/** Canonical planner slug (legacy `slat_fence` → `slat`). */
function normalizeFenceStyleSlug(slug) {
    return slug === 'slat_fence' ? 'slat' : slug;
}

/**
 * Human-readable fence style title for a planner / project-plan section (localStorage + fc_data).
 * forTab: the section tabs take a definition's shorter `tab_title` when it has one.
 */
function fcFenceSectionStyleTitle(tabIdx0, forTab) {
    var raw = localStorage.getItem('custom_fence-' + tabIdx0);
    if (!raw) {
        return '';
    }
    try {
        var tab = JSON.parse(raw);
        if (!tab || !tab[0]) {
            return '';
        }
        var slugRaw = tab[0].style || tab[0].fence || '';
        if (!slugRaw) {
            return '';
        }
        var slug =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(String(slugRaw))
                : String(slugRaw);
        if (typeof fc_data !== 'undefined' && fc_data[slug] && fc_data[slug].title) {
            return (forTab && fc_data[slug].tab_title) || fc_data[slug].title;
        }
        if (typeof fc_data !== 'undefined' && fc_data[String(slugRaw)] && fc_data[String(slugRaw)].title) {
            return (forTab && fc_data[String(slugRaw)].tab_title) || fc_data[String(slugRaw)].title;
        }
        return String(slugRaw).replace(/_/g, ' ');
    } catch (e) {
        return '';
    }
}

/** The colour title a section's style is shown in (the pick, else the style default), or ''. */
function fcFenceSectionColorTitle(tabIdx0) {
    var raw = localStorage.getItem('custom_fence-' + tabIdx0);
    if (!raw) {
        return '';
    }
    try {
        var tab = JSON.parse(raw);
        var slugRaw = tab && tab[0] ? tab[0].style || tab[0].fence || '' : '';
        if (!slugRaw) {
            return '';
        }
        var slug =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(String(slugRaw))
                : String(slugRaw);
        var color = fcFenceColor(slug);
        var swatch = color ? fcFenceColorSwatches()[color] : null;
        return swatch && swatch.title ? swatch.title : '';
    } catch (e) {
        return '';
    }
}

var FC_SECTION_TAB_STATUS_TOOLTIPS = {
    complete: 'This section is complete',
    incomplete: 'Missing overall length or Calculate not run'
};

var FC_STEP4_COLOR_STATUS_TOOLTIPS = {
    complete: 'Colour selected',
    incomplete: 'Please select a colour'
};

function fcPlannerSectionTabStatusHtml() {
    return (
        '<span class="fc-section-tab-status fc-section-tab-status--incomplete" aria-hidden="true">' +
        '<i class="fa-regular fa-circle fc-section-tab-status__icon"></i></span>'
    );
}

function fcApplyPlannerSectionTabStatusTooltip($status, tooltip) {
    if (!$status || !$status.length) {
        return;
    }

    if (typeof bootstrap !== 'undefined' && bootstrap.Tooltip) {
        var existing = bootstrap.Tooltip.getInstance($status[0]);
        if (existing) {
            existing.dispose();
        }
    }

    $status.removeAttr('title data-bs-toggle data-bs-placement data-bs-container aria-label');

    if (!tooltip) {
        $status.attr('aria-hidden', 'true');
        return;
    }

    $status
        .attr('aria-label', tooltip)
        .removeAttr('aria-hidden')
        .attr({
            title: tooltip,
            'data-bs-toggle': 'tooltip',
            'data-bs-placement': 'top',
            'data-bs-container': 'body'
        });

    if (typeof bootstrap !== 'undefined' && bootstrap.Tooltip) {
        new bootstrap.Tooltip($status[0], {
            trigger: 'hover focus',
            container: 'body',
            boundary: 'viewport'
        });
    }
}

function fcPlannerSectionHasOverallLength(tabIdx0) {
    try {
        var raw = localStorage.getItem('custom_fence-' + tabIdx0);
        if (!raw) {
            return false;
        }
        var tabRow = JSON.parse(raw);
        if (!tabRow || !tabRow[0]) {
            return false;
        }
        var slug = tabRow[0].style || tabRow[0].fence || '';
        if (typeof normalizeFenceStyleSlug === 'function') {
            slug = normalizeFenceStyleSlug(slug);
        }
        var cv =
            typeof fcReadCalculateValueForStyle === 'function'
                ? fcReadCalculateValueForStyle(tabRow[0], slug)
                : tabRow[0].calculateValue;
        var n = parseInt(String(cv != null ? cv : '').replace(/,/g, ''), 10);
        return Number.isFinite(n) && n > 0 && n !== 9999;
    } catch (e) {
        return false;
    }
}

function fcEnsurePlannerTabSectionStatusEl($tab) {
    var $name = $tab.find('.fencing-tab-name').first();
    if (!$name.length) {
        return $();
    }
    var $status = $name.find('.fc-section-tab-status').first();
    if (!$status.length) {
        $status = $(fcPlannerSectionTabStatusHtml());
        $name.prepend($status);
    }
    return $status;
}

function fcSyncPlannerTabSectionStatus($tab, tabIdx0) {
    if (!$tab || !$tab.length || !$('.fc-planner-page').length) {
        return;
    }
    if (!Number.isFinite(tabIdx0) || tabIdx0 < 0) {
        tabIdx0 = $tab.index();
    }

    var hasLength = fcPlannerSectionHasOverallLength(tabIdx0);
    var isIncomplete =
        typeof fcFenceSectionIncompleteFromStorage === 'function'
            ? fcFenceSectionIncompleteFromStorage(tabIdx0)
            : !hasLength;
    var $status = fcEnsurePlannerTabSectionStatusEl($tab);
    var $icon = $status.find('.fc-section-tab-status__icon');

    $tab.removeClass('incomplete-section');
    $status.removeClass(
        'fc-section-tab-status--complete fc-section-tab-status--incomplete fc-section-tab-status--error'
    );

    if (hasLength) {
        $status.addClass('fc-section-tab-status--complete');
        $icon.attr('class', 'fc-section-tab-status__icon fa-solid fa-circle-check');
        fcApplyPlannerSectionTabStatusTooltip($status, FC_SECTION_TAB_STATUS_TOOLTIPS.complete);
        return;
    }

    if (isIncomplete) {
        $status.addClass('fc-section-tab-status--error');
        $icon.attr('class', 'fc-section-tab-status__icon fa-solid fa-circle-exclamation');
        fcApplyPlannerSectionTabStatusTooltip($status, FC_SECTION_TAB_STATUS_TOOLTIPS.incomplete);
        return;
    }

    $status.addClass('fc-section-tab-status--incomplete');
    $icon.attr('class', 'fc-section-tab-status__icon fa-regular fa-circle');
    fcApplyPlannerSectionTabStatusTooltip($status, null);
}

function fcSyncAllPlannerSectionTabStatuses() {
    if (!$('.fc-planner-page').length) {
        return;
    }
    var $tabs =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$()
            : $(FENCES.el.fencingTab);
    $tabs.each(function(i) {
        fcSyncPlannerTabSectionStatus($(this), i);
    });
}

function fcSyncPlannerTabFenceStyle($tab, tabIdx0, titleOverride) {
    if (!$tab || !$tab.length) {
        return;
    }

    var $styleEl = $tab.find('.ftm-fence-style');
    if ($styleEl.length) {
        var title =
            titleOverride !== undefined && titleOverride !== null
                ? String(titleOverride).trim()
                : fcFenceSectionStyleTitle(tabIdx0, true);

        if (title) {
            $styleEl.text(title).prop('hidden', false).show();
        } else {
            $styleEl.empty().prop('hidden', true).hide();
        }
    }

    fcSyncPlannerTabSectionStatus($tab, tabIdx0);
}

/**
 * First line of panel size label (Step 3 / project plan): e.g. &lt;span class="fc-panel-fence-height"&gt;1200H&lt;/span&gt;&lt;br&gt;
 * Slat: calculated panel height (max height → slat rows → panel H); Barr, flat top and glass pool
 * use the fence height from calc.
 */
function fcGetPanelLabelFenceHeightLineHtml(slug, calc, opts) {
    opts = opts || {};
    var canon = normalizeFenceStyleSlug(slug);
    if (typeof SlatFence !== 'undefined' && typeof SlatFence.getPanelLabelFenceHeightLineHtml === 'function') {
        var slatLine = SlatFence.getPanelLabelFenceHeightLineHtml(canon, calc, opts);
        if (slatLine) {
            return slatLine;
        }
    }
    if (['barr', 'flat_top', 'glass_pool', 'perforated_pool'].indexOf(canon) === -1) {
        return '';
    }
    var raw = calc && calc.fence_size ? calc.fence_size.height : '';
    var h = Math.round(Number(String(raw).replace(/,/g, '')));
    if (!Number.isFinite(h) || h <= 0) {
        // Barr carries a Step 2 fence height, so a missing one means nothing to print. Flat top, glass
        // pool and perforated have no height control at all — their panels are the stock sheet the step-ups
        // rake back down to, which is the height to show.
        if (canon !== 'flat_top' && canon !== 'glass_pool' && canon !== 'perforated_pool') {
            return '';
        }
        h = FC_GLASS_PANEL_HEIGHT_MM;
    }
    return '<span class="fc-panel-fence-height">' + String(h) + 'H</span><br>';
}

/**
 * Tubular group-b Fence Height (mm): live Step 2 → calc → saved tab fields.
 * Not used for Slat / Slat Infill (those use max_fence_height + slat scaling).
 */
function fcResolveGroupBFenceHeightMm(calc, tabInfo, slug) {
    if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(slug)) {
        return 0;
    }

    var fromCalc = parseInt(String(calc?.fence_size?.height ?? '').replace(/,/g, ''), 10);
    if (Number.isFinite(fromCalc) && fromCalc > 0) {
        return fromCalc;
    }

    try {
        var el = document.querySelector('[data-section="2"] [name="fence_height"]');
        if (el && el.value) {
            var dom = parseInt(String(el.value).replace(/,/g, ''), 10);
            if (Number.isFinite(dom) && dom > 0) {
                return dom;
            }
        }
    } catch (eDom) {}

    var tab0 = tabInfo?.[0];
    if (tab0 && typeof fcReadTabRowStep2Field === 'function') {
        var slugNorm = slug || tab0.fence || tab0.style || '';
        var stored = parseInt(
            String(fcReadTabRowStep2Field(tab0, slugNorm, 'fence_height') || '').replace(/,/g, ''),
            10
        );
        if (Number.isFinite(stored) && stored > 0) {
            return stored;
        }
    }

    return 0;
}

function fcResolveGlassPoolPanelContainer($root, tab) {
    if (!$root || !$root.length) {
        var $byTab = $('#pp-' + (tab != null ? tab : 0) + ' .fencing-panel-container').first();
        if ($byTab.length) {
            return $byTab;
        }
        return typeof FENCES !== 'undefined' && FENCES.el && FENCES.el.fencingPanelContainer
            ? $(FENCES.el.fencingPanelContainer).first()
            : $();
    }

    var $el = $root.jquery ? $root : $($root);
    if ($el.hasClass('fencing-panel-container')) {
        return $el.first();
    }

    var $fc = $el.find('.fencing-panel-container').first();
    return $fc.length ? $fc : $el.first();
}

/**
 * Glass pool: move STD/SC hinge panel bundle (spacing + panel + post) next to the gate when
 * switchPanel left other panels in between (common on project-plan multi-section render).
 */
function fcEnsureGlassPoolHingeAdjacentToGate($fc) {
    if (!$fc || !$fc.length || String($fc.attr('data-type') || '') !== 'glass_pool') {
        return;
    }

    var $hinge = $fc.find('.extra-panel-item.hinge-panel, .extra-panel-item.hinge-panel-alt');
    var $gate = $fc.find('.fencing-panel-gate');
    if (!$hinge.length || !$gate.length) {
        return;
    }

    $hinge.removeClass('hinge-panel-alt').addClass('hinge-panel');

    var $runBefore = $fc.find('.fencing-panel-spacing-number, .fencing-panel-item');
    var headStrip = $runBefore.first().is('.fencing-panel-spacing-number') ? $runBefore.first()[0] : null;
    var tailStrip = $runBefore.last().is('.fencing-panel-spacing-number') ? $runBefore.last()[0] : null;

    function hingeBundleNodes() {
        var $hingeLeadSp = $hinge.prev('.fencing-panel-spacing-number');
        var $hingePost = $hinge.next('.panel-post');
        var $nodes = $();
        if ($hingeLeadSp.length) {
            $nodes = $nodes.add($hingeLeadSp);
        }
        $nodes = $nodes.add($hinge);
        if ($hingePost.length) {
            $nodes = $nodes.add($hingePost);
        }
        return $nodes;
    }

    function hasForeignPanelBetween($from, $to) {
        return $from.nextUntil($to).filter('.fencing-panel-item:not(.extra-panel-item)').length > 0;
    }

    // An end-of-run marker belongs to that END of the fence, not to the hinge panel next to it.
    // When the hinge starts the run, $hinge.prev() IS the left end marker - the selector cannot
    // tell it from the hinge's own gap - so the bundle carried the PTP90/PTPA/PTW corner into the
    // middle of the run and left the head as a plain gap. Swap the two strips before the move, so
    // the end strip keeps the head with its own label, width and classes intact and a plain gap is
    // what travels. Moving the classes alone is not enough: the end label ('(0) PTP90') and the
    // 10px corner width live in the strip itself. A side-gap end hid the same bug - it draws nothing.
    function keepEndStripAtHead() {
        var $lead = $hinge.prev('.fencing-panel-spacing-number');
        if (!$lead.length || !$lead.is('.left-panel-post, .right-panel-post')) {
            return;
        }
        var $successor = $hinge.next('.panel-post').next('.fencing-panel-spacing-number');
        if (!$successor.length || $successor.is('.left-panel-post, .right-panel-post')) {
            return;
        }
        var $slot = $('<span></span>');
        $lead.replaceWith($slot);
        $successor.replaceWith($lead);
        $slot.replaceWith($successor);
    }

    if ($gate.hasClass('panel-gate-left') && ($hinge.index() > $gate.index() || hasForeignPanelBetween($hinge, $gate))) {
        var $insertBefore = $gate.prevAll('.fencing-panel-spacing-number').first();
        if (!$insertBefore.length) {
            $insertBefore = $gate;
        }
        keepEndStripAtHead();
        // A hinge panel with no strip of its own goes after the leaf's strip, which stays on its far side as the joint
        // (a right-to-left hand change beside a step-up lost that joint).
        var $leftBundle = hingeBundleNodes();
        if ($leftBundle.first().is('.fencing-panel-spacing-number') || !$insertBefore.is('.fencing-panel-spacing-number')) {
            $leftBundle.insertBefore($insertBefore);
        } else {
            $leftBundle.insertAfter($insertBefore);
        }
    } else if ($gate.hasClass('panel-gate-right') && ($hinge.index() < $gate.index() || hasForeignPanelBetween($gate, $hinge))) {
        var $insertAfter = $gate.nextAll('.panel-post').first();
        if (!$insertAfter.length) {
            $insertAfter = $gate.nextAll('.fencing-panel-spacing-number').first();
        }
        if (!$insertAfter.length) {
            $insertAfter = $gate;
        }
        hingeBundleNodes().insertAfter($insertAfter);
    }

    // Whichever branch moved it, the run's first and last strip stay there: a right-hand gate carried the left end
    // (its PTP90 corner and tag) in beside the hinge panel and left a plain gap at the head (5,555 drew 5,567).
    [[headStrip, true], [tailStrip, false]].forEach(function(end) {
        if (!end[0] || !$.contains($fc[0], end[0])) {
            return;
        }
        var $run = $fc.find('.fencing-panel-spacing-number, .fencing-panel-item');
        var $edge = end[1] ? $run.first() : $run.last();
        if ($edge[0] === end[0]) {
            return;
        }
        if ($edge.is('.fencing-panel-spacing-number')) {
            var $slot = $('<span></span>');
            $(end[0]).replaceWith($slot);
            $edge.replaceWith(end[0]);
            $slot.replaceWith($edge);
        } else if (end[1]) {
            $(end[0]).insertBefore($edge);
        } else {
            $(end[0]).insertAfter($edge);
        }
    });

    // Leaf to hinge panel takes one strip; a joint carried in beside it goes back to the latch side it left bare
    // (right-hand gate after a step-up with no panels drew 8-9mm short).
    var run = $fc.find('.fencing-panel-spacing-number, .fencing-panel-item').toArray();
    var gi = run.indexOf($gate[0]);
    var dir = run.indexOf($hinge[0]) < gi ? -1 : 1;
    var between = [];
    for (var i = gi + dir; run[i] && run[i] !== $hinge[0]; i += dir) {
        between.push(run[i]);
    }
    var latchBare = run[gi - dir] && !$(run[gi - dir]).hasClass('fencing-panel-spacing-number');
    if (latchBare && between.length > 1 && run[i] === $hinge[0] && $(between).filter('.fencing-panel-spacing-number').length === between.length) {
        $gate[dir < 0 ? 'after' : 'before']($(between.slice(1)));
    }
}

/**
 * Glass pool: uniform display width for all panel gap strips (mm / 10 at base_margin 0.1).
 */
function fcApplyGlassPoolPanelSpacingWidths(tab, spacingMm, $root) {
    var gapMm = parseInt(String(spacingMm == null ? '' : spacingMm).replace(/,/g, ''), 10);
    if (!Number.isFinite(gapMm) || gapMm <= 0) {
        return;
    }

    var gapPx = gapMm / 10;
    var $fc = fcResolveGlassPoolPanelContainer($root, tab);

    if (!$fc.length || String($fc.attr('data-type') || '') !== 'glass_pool') {
        return;
    }

    $fc
        .find('.fencing-panel-spacing-number:not(.PTP90):not(.PTPA):not(.PTW)')
        .css('width', gapPx);
}

/**
 * Glass pool: minimum-length (zero regular panel) layouts render the hinge panel hard
 * against the gate with no spacing strip between them, so the hinge-side gap (e.g. 10mm)
 * vanished from the diagram while its width was still counted in the overall - reached
 * routinely now that an under-entered Overall Length auto-adjusts to the assembly minimum.
 * Recreate the strip; near_gate_spacing() then classes it and the hinge-type labelers keep
 * its value current like any other gate-adjacent strip.
 */
function fcEnsureGlassPoolHingeGateGapLabel($fc, tab) {
    if (!$fc || !$fc.length || String($fc.attr('data-type') || '') !== 'glass_pool') {
        return;
    }

    var $gate = $fc.find('.fencing-panel-gate');
    var $hinge = $fc.find('.extra-panel-item.hinge-panel, .extra-panel-item.hinge-panel-alt').first();
    if (!$gate.length || !$hinge.length) {
        return;
    }

    var gateIsLeft = $gate.hasClass('panel-gate-left');
    var $from = gateIsLeft ? $hinge : $gate;
    var $to = gateIsLeft ? $gate : $hinge;
    if ($from.index() < 0 || $to.index() < 0 || $from.index() >= $to.index()) {
        return;
    }

    var hingeMm = 10;
    try {
        var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData(undefined, tab) : null;
        var gateRows = (fd && fd.info ? fd.info : []).filter(function(r) {
            return r && r.control_key === 'gate';
        });
        var gaps =
            typeof FENCE !== 'undefined' && typeof FENCE.resolveGlassPoolHingeGapsMm === 'function'
                ? FENCE.resolveGlassPoolHingeGapsMm(fd, gateRows)
                : null;
        if (gaps && Number(gaps.hinge) > 0) {
            hingeMm = Number(gaps.hinge);
        }
    } catch (eGap) {}

    // This junction is always the hinge gap. Re-assert the value even when a strip already
    // exists: a re-render (e.g. the auto-adjust's second calculate) can rebuild it with the
    // generic panel-gap label.
    var $junction = $from.nextUntil($to).filter('.fencing-panel-spacing-number').first();
    if ($junction.length) {
        var $span = $junction.find('span:not(.fs-clamp)').first();
        if ($span.length) {
            $span.html(hingeMm);
        } else {
            $junction.append('<span>' + hingeMm + '</span>');
        }
        return;
    }

    $('<div class="fencing-panel-spacing-number fc-glass-hinge-gap-label"><span>' + hingeMm + '</span></div>')
        .insertBefore($to);
}

/**
 * Glass pool: two gap strips with no panel between them (latch gap + end gap on minimum
 * layouts) sit a few px apart, so their mm labels fused into one number ("9" + "50" read
 * as "950"). Drop every second label of an adjacent run one step down so both stay legible.
 */
function fcStaggerGlassPoolAdjacentGapLabels($fc) {
    var $strips = $fc.find('.fencing-panel-spacing-number');
    $strips.removeClass('fc-gap-label-stagger');

    var prevRect = null;
    var prevStaggered = false;
    $strips.each(function() {
        var rect = this.getBoundingClientRect();
        if (!rect.width) {
            return; // hidden container - geometry unknown, leave labels alone
        }
        if (prevRect && !prevStaggered && rect.left - prevRect.right < 14) {
            $(this).addClass('fc-gap-label-stagger');
            prevStaggered = true;
        } else {
            prevStaggered = false;
        }
        prevRect = rect;
    });
}

/**
 * Glass pool: the solver's gap is rarely a whole number - 37.5mm, 23.25mm - but every gap label is
 * drawn as an integer. This used to spread the remainder along the run (37,38,37,38 over a 150mm
 * span) so the labels summed to the ordered length exactly.
 *
 * The uniform figure is what the owner asked for instead: a run is set out on site to one spacing,
 * so reading two different numbers off the same drawing is what people query. The trade-off is
 * deliberate and known - four gaps labelled 38 describe 152mm where the run really has 150mm, so on
 * a long run the labels no longer add up to the overall length. The drawn widths are unchanged; it
 * is only the printed figure that is now uniform.
 *
 * Fixed hardware gaps (clamps, the gate's own hinge/latch spacings) are excluded - they are not the
 * solver's to size. So are the two run ends, which a later '(nn)' side-spacing write in z_fence/p2
 * owns; they already print the same rounded figure.
 */
function fcApplyGlassPoolUniformGapLabels($fc, exactSpacingMm) {
    if (!$fc || !$fc.length) {
        return;
    }

    var gap = Number(exactSpacingMm);
    if (!isFinite(gap) || gap <= 0) {
        return;
    }

    var $solverGaps = $fc.find('.fencing-panel-spacing-number').not('.PTP90, .PTPA, .PTW, .near-gate');
    if (!$solverGaps.length) {
        return;
    }

    var $innerGaps = $solverGaps.not('.left-panel-post, .right-panel-post');
    if (!$innerGaps.length) {
        return;
    }

    var label = String(Math.round(gap));
    $innerGaps.each(function() {
        $(this).find('span:not(.fs-clamp)').html(label);
    });
}

/** Glass pool: hinge, latch and end figures by role on the settled run. The near-gate writers label before the hinge
 *  panel moves, so an end beside it read 10 (PTP90) or 5 (PTW) instead of 0 or 25. */
function fcApplyGlassPoolRoleGapLabels($fc, tab, spacingMm) {
    if (!$fc || !$fc.length || String($fc.attr('data-type') || '') !== 'glass_pool') {
        return;
    }
    var $gate = $fc.find('.fencing-panel-gate').first();
    var $hinge = $fc.find('.extra-panel-item.hinge-panel').first();
    var info = typeof fc_data !== 'undefined' && fc_data ? fc_data.glass_pool : null;
    if (!$gate.length || !$hinge.length || !info) {
        return;
    }

    // The project plan passes its tab; the planner's late pass passes none but stamps the section on the container.
    var section = tab != null ? tab : $fc.attr('data-fc-section');
    if (section == null || section === '') {
        var pp = /pp-(\d+)/.exec($fc.closest('[id^="pp-"]').attr('id') || '');
        section = pp ? pp[1] : 0;
    }
    var cf = typeof readCustomFenceSegment === 'function' ? readCustomFenceSegment(section, 'glass_pool') : [];
    var gaps = FENCE.resolveGlassPoolHingeGapsMm({ data: info }, cf.filter(function(r) {
        return r && r.control_key === 'gate';
    }));
    var setText = function(strip, text) {
        var $value = $(strip).children('span').not('.cg-top, .sw, .fs-clamp').first();
        if ($value.length) {
            $value.text(text);
        } else {
            $(strip).prepend($('<span></span>').text(text));
        }
    };
    // Inserted strips wear the run's post-option classes, which set the figure's offset (Core-Drilled sits 5px lower).
    var postClasses = ($fc.find('.fencing-panel-spacing-number').not('.fc-glass-latch-gap-label').first().attr('class') || '')
        .split(/\s+/).filter(function(c) { return /^(fpsn-|opt-)/.test(c); }).join(' ');
    var gapStrip = function(cls, mm) {
        return $('<div class="fencing-panel-spacing-number near-gate ' + cls + ' ' + postClasses + '"></div>').append($('<span></span>').text(mm))[0];
    };
    var endText = function(side) {
        var w = HELPER.sideOptionValue(side, cf, info);
        return '(' + (w === false || w == null || w < 0 ? spacingMm : w) + ')';
    };
    var isDynamicEnd = function(side) {
        var w = HELPER.sideOptionValue(side, cf, info);
        return w === false || w == null || w < 0;
    };

    var run = $fc.find('.fencing-panel-spacing-number, .fencing-panel-item').toArray();
    var isStrip = function(el) {
        return !!el && $(el).hasClass('fencing-panel-spacing-number');
    };
    // Strips from an item outward to the next item (or the run end), nearest first.
    var stripsFrom = function(el, dir) {
        var out = [];
        for (var i = run.indexOf(el) + dir; isStrip(run[i]); i += dir) {
            out.push(run[i]);
        }
        return { strips: out, atEnd: !run[i] };
    };
    var regularCount = $fc.find('.fencing-panel-item').not('.fencing-panel-gate, .extra-panel-item, .fencing-raked-panel').length;
    var hingeDir = run.indexOf($hinge[0]) < run.indexOf($gate[0]) ? -1 : 1;
    var latchSide = hingeDir < 0 ? 'right' : 'left';

    // Hinge panel to leaf: the hinge gap, in a strip of its own.
    var toHinge = stripsFrom($gate[0], hingeDir);
    if (gaps.hinge > 0) {
        if (toHinge.strips.length) {
            setText(toHinge.strips[0], gaps.hinge);
        } else if (run[run.indexOf($gate[0]) + hingeDir] === $hinge[0]) {
            $gate[hingeDir < 0 ? 'before' : 'after'](gapStrip('fc-glass-hinge-gap-label', gaps.hinge));
        }
    }
    // Hinge panel's far side: a run end shows its own width (or the side gap).
    var beyondHinge = stripsFrom($hinge[0], hingeDir);
    if (beyondHinge.atEnd && beyondHinge.strips.length) {
        setText(beyondHinge.strips[beyondHinge.strips.length - 1], endText(hingeDir < 0 ? 'left' : 'right'));
    } else if (beyondHinge.strips.length) {
        setText(beyondHinge.strips[0], spacingMm);
    }

    // Latch side, as the solver counts it: one strip against glass or (with panels) a side-gap end; a latch strip of
    // its own beside a fixed end or on a zero-panel run. Inserted strips are near-gate, so they never bill a clamp.
    var toLatch = stripsFrom($gate[0], -hingeDir);
    var twoStrips = toLatch.atEnd ? regularCount === 0 || !isDynamicEnd(latchSide) : regularCount === 0;
    if (gaps.latch > 0 && toLatch.strips.length) {
        var far = toLatch.strips[toLatch.strips.length - 1];
        if (twoStrips && toLatch.strips.length === 1) {
            var latchStrip = gapStrip('fc-glass-latch-gap-label', gaps.latch);
            $gate[hingeDir < 0 ? 'after' : 'before'](latchStrip);
        } else {
            setText(toLatch.strips[0], toLatch.atEnd && !twoStrips ? '(' + gaps.latch + ')' : gaps.latch);
        }
        if (twoStrips && toLatch.atEnd) {
            setText(far, endText(latchSide));
            $(far).removeClass('near-gate');
        } else if (twoStrips) {
            // The step-up joint beside the latch is no glass-to-glass junction: never billed or barred as a clamp.
            setText(far, spacingMm);
            $(far).addClass('fc-glass-gate-joint');
        }
    }

    // Corner tags read their option, never a gap the writers above put in the strip's first span.
    $fc.find('span.cg-top').each(function() {
        var v = $(this).attr('data-cart-value');
        if (v) {
            $(this).text(v);
        }
    });
}

/**
 * Near-gate classes are applied during the render, BEFORE this finalize moves the hinge bundle -
 * on a right-hand gate they stayed on the pre-move neighbours, so the hinge-gap strip kept a
 * panel-gap width and label while the real one sat orphaned past the hinge panel. Re-class against
 * the settled DOM, scoped to this container (the project plan holds one per section). Unlike the
 * render-time near_gate_spacing pair, this includes prev().prev() for panel-gate-right too.
 */
function fcReapplyGlassPoolNearGateClasses($fc) {
    $fc.find('.near-gate').removeClass('near-gate');
    var $gl = $fc.find('.panel-gate-left');
    var $gr = $fc.find('.panel-gate-right');
    $gl.next().addClass('near-gate');
    $gl.next().next().addClass('near-gate');
    $gl.prev().addClass('near-gate');
    $gl.prev().prev().addClass('near-gate');
    $gr.next().addClass('near-gate');
    $gr.next().next().addClass('near-gate');
    $gr.prev().addClass('near-gate');
    $gr.prev().prev().addClass('near-gate');
}

/**
 * Glass pool: run hinge adjacency, uniform gap widths, and gate post cleanup after render.
 */
function fcFinalizeGlassPoolPanelLayout($fc, spacingMm, tab, exactSpacingMm) {
    $fc = fcResolveGlassPoolPanelContainer($fc, tab);
    if (!$fc.length || String($fc.attr('data-type') || '') !== 'glass_pool') {
        return;
    }

    // The writers below re-derive these: a stale latch strip shifted the near-gate marks on a second pass, and a hinge-gap
    // strip added while a stale old-hand pass ran stayed as a 5th strip after a hand change (G10b drew 2,369 for 2,319).
    $fc.find('.fc-glass-latch-gap-label, .fc-glass-hinge-gap-label').remove();
    $fc.find('.fc-glass-gate-joint').removeClass('fc-glass-gate-joint');
    fcEnsureGlassPoolHingeAdjacentToGate($fc);
    fcReapplyGlassPoolNearGateClasses($fc);
    fcEnsureGlassPoolHingeGateGapLabel($fc, tab);
    fcApplyGlassPoolPanelSpacingWidths(tab, spacingMm, $fc);
    fcNormalizeGlassPoolGateAdjacentPosts($fc);
    // After the gate/hinge labels are settled, so their fixed gaps keep their own figures.
    fcApplyGlassPoolUniformGapLabels($fc, exactSpacingMm != null ? exactSpacingMm : spacingMm);
    fcApplyGlassPoolRoleGapLabels($fc, tab, spacingMm);
    fcApplyGlassPoolGateGapWidths($fc);
    fcStaggerGlassPoolAdjacentGapLabels($fc);
    // The hinge move above carries the hinge panel's strip with it, so the clamp bars placed
    // (and end-stripped) earlier no longer sit on the junctions the cart bills.
    if (typeof GlassPool !== 'undefined' && typeof GlassPool.syncClampBars === 'function') {
        GlassPool.syncClampBars($fc);
    }
}

/**
 * The two strips either side of the gate carry their own gaps - hinge ~10mm, latch ~9mm - but
 * fcApplyGlassPoolPanelSpacingWidths sizes every strip from the panel figure, so a 10mm gap drew
 * as wide as a 47mm one and the leaf stood clear of its neighbours. Size them from the figure they
 * print, on the same mm/10 scale. Runs after the labelers, the only point those figures are final.
 */
function fcApplyGlassPoolGateGapWidths($fc) {
    if (!$fc || !$fc.length || String($fc.attr('data-type') || '') !== 'glass_pool') {
        return;
    }

    $fc.find('.fencing-panel-spacing-number.near-gate').each(function() {
        var $strip = $(this);
        var printed = $strip.find('span').not('.fs-clamp').first().text();
        var mm = parseInt(String(printed).replace(/[^0-9]/g, ''), 10);
        if (!Number.isFinite(mm) || mm <= 0) {
            return;
        }
        // Floor of 2px, not the raw mm/10: the gate's own gaps are ~9-10mm against 33mm+ panel
        // joints, so honest scale drew them at 1px and the leaf read as flush against its
        // neighbours. Two keeps the gap legible while staying visibly tighter than a panel joint.
        $strip.css('width', Math.max(mm / 10, 2));
    });
}

/**
 * Glass pool: gate templates include an extra post beside the gap strip; hide it when a hinge
 * panel is present so gate/hinge spacing matches panel-to-panel spacing.
 */
function fcNormalizeGlassPoolGateAdjacentPosts($fc) {
    if (!$fc || !$fc.length || String($fc.attr('data-type') || '') !== 'glass_pool') {
        return;
    }

    if (!$fc.find('.extra-panel-item.hinge-panel').length) {
        $fc.find('.panel-post.fc-glass-gate-dup-post').removeClass('fc-glass-gate-dup-post');
        return;
    }

    $fc.find('.panel-post.fc-glass-gate-dup-post').removeClass('fc-glass-gate-dup-post');

    var $gate = $fc.find('.fencing-panel-gate');
    if (!$gate.length) {
        return;
    }

    if ($gate.hasClass('panel-gate-left')) {
        var $leadPost = $gate.prev('.panel-post');
        if ($leadPost.length && $gate.prev().prev('.fencing-panel-spacing-number').length) {
            $leadPost.addClass('fc-glass-gate-dup-post');
        }
    } else if ($gate.hasClass('panel-gate-right')) {
        var $trailPost = $gate.next('.panel-post');
        if ($trailPost.length && $trailPost.next('.fencing-panel-spacing-number').length) {
            $trailPost.addClass('fc-glass-gate-dup-post');
        }
    }
}

/** @deprecated Use fcApplyGlassPoolPanelSpacingWidths — kept as alias for older call sites. */
function fcApplyGlassPoolGateHingeSpacingWidths(tab, ght, $root, spacingMm) {
    var gap = spacingMm;
    if (gap == null && ght && ght.gap && ght.gap.hinge) {
        gap = ght.gap.hinge;
    }
    fcApplyGlassPoolPanelSpacingWidths(tab, gap, $root);
}

/**
 * Step 3 / project plan: scale panel + post heights for tubular styles (Barr, Flat Top, etc.) from fence height.
 */
function fcApplyGroupBFenceDisplayHeights(calc, $scope, opts) {
    opts = opts || {};
    var slug = opts.slug || '';
    if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(slug)) {
        return;
    }

    var $root = $scope && $scope.length ? $scope : $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelContainer : '.fencing-panel-container');

    if (typeof SlatFence !== 'undefined' && typeof SlatFence.resetSlatDisplayScaling === 'function') {
        SlatFence.resetSlatDisplayScaling($root.length ? $root : null);
    }

    var heightMm = fcResolveGroupBFenceHeightMm(calc, opts.tabInfo || null, slug);
    if (!Number.isFinite(heightMm) || heightMm <= 0 || !$root.length) {
        return;
    }

    var baseMargin = typeof FENCE !== 'undefined' ? FENCE.get('item', 'base_margin') : 0.1;
    var fenceHeightPx = heightMm * baseMargin;

    $root
        .find('.fencing-panel-item:not(.fencing-raked-panel), .short-panel-item, .fencing-offcut .offcut-body')
        .css({ height: fenceHeightPx });

    // Barr posts start level with the picket tops (style.css drops their -7px lift), so they end 7px shorter;
    // 9px more leaves the panel 100mm (10px) off the ground, AS 1926.1's maximum.
    var trimTopPx = slug === 'barr' ? 16 : 0;

    $root.find('.panel-post.opt-1, .panel-post.opt-1-1').css({
        height: fenceHeightPx + 25 - trimTopPx,
        minHeight: fenceHeightPx + 25 - trimTopPx
    });
    $root.find('.panel-post.opt-2, .panel-post.opt-2-1').css({
        height: fenceHeightPx + 35 - trimTopPx,
        minHeight: fenceHeightPx + 35 - trimTopPx
    });
}

function fcHasLeftRakedPanel() {
    return $('#panel-item-left-raked').length > 0;
}

function fcHasRightRakedPanel() {
    return $('#panel-item-right-raked').length > 0;
}

/** Configured left raked panel within a fence diagram scope (not empty placeholder). */
function fcScopeHasConfiguredLeftRaked($scope) {
    if (!$scope || !$scope.length) {
        return fcHasLeftRakedPanel();
    }
    return $scope.find('#panel-item-left-raked').length > 0;
}

/** Configured right raked panel within a fence diagram scope (not empty placeholder). */
function fcScopeHasConfiguredRightRaked($scope) {
    if (!$scope || !$scope.length) {
        return fcHasRightRakedPanel();
    }
    return $scope.find('#panel-item-right-raked').length > 0;
}

/**
 * Gate + optional hinge unit at first/last bay (regular panels only between ends).
 */
function fcComputeGateMoveBoundary($scope, $gate) {
    $scope =
        $scope && $scope.length
            ? $scope
            : typeof FENCES !== 'undefined' && FENCES.el && FENCES.el.fencingPanelContainer
              ? $(FENCES.el.fencingPanelContainer).filter(':visible').first()
              : $('.fencing-panel-container:visible').first();
    $gate =
        $gate && $gate.length
            ? $gate
            : $scope.find('.fencing-panel-gate').first().length
              ? $scope.find('.fencing-panel-gate').first()
              : $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelGate : '.fencing-panel-gate').first();

    if (!$gate.length) {
        return { atFirst: false, atLast: false };
    }

    var $hinge = $scope.find('.extra-panel-item.hinge-panel, .extra-panel-item.hinge-panel-alt, .extra-panel-item').first();
    var leadIdx = $hinge.length ? Math.min($gate.index(), $hinge.index()) : $gate.index();
    var trailIdx = $hinge.length ? Math.max($gate.index(), $hinge.index()) : $gate.index();
    var $regular = $scope.find('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)');

    var gateAtFirst = !$regular.length || $regular.first().index() > leadIdx;
    var gateAtLast = !$regular.length || $regular.last().index() < trailIdx;

    var hasLeftRaked = fcScopeHasConfiguredLeftRaked($scope);
    var hasRightRaked = fcScopeHasConfiguredRightRaked($scope);

    return {
        gateAtFirst: gateAtFirst,
        gateAtLast: gateAtLast,
        hasLeftRaked: hasLeftRaked,
        hasRightRaked: hasRightRaked
    };
}

function fcGetFirstRegularPanel$() {
    var sel = typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.panelItem : '.panel-item';
    return $(sel).filter(':not(.fencing-raked-panel,.fencing-panel-gate,.extra-panel-item)').first();
}

function fcGetLastRegularPanel$() {
    var sel = typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.panelItem : '.panel-item';
    return $(sel).filter(':not(.fencing-raked-panel,.fencing-panel-gate,.extra-panel-item)').last();
}

/** Group b: a gate saved at the end of the run stays after its last panel, and a bay the run no longer has is the last one.
 *  The stored bay is from an older Overall Length: it left the gate mid-run, or a post short with two at the end (Nov 2026). */
function fcGateBayForThisRun($scope, gateRow, placement) {
    var bay = parseInt(placement, 10),
        lastId = parseInt($scope.find('.panel-item:not(.fencing-raked-panel,.fencing-panel-gate,.extra-panel-item)').last().attr('data-id'), 10);
    if (!(bay >= 0) || !Number.isFinite(lastId)) {
        return placement;
    }
    return gateRow?.settings?.position === 'last' || !$scope.find('#panel-item-' + bay).length ? lastId : placement;
}

/** Gate is at the first bay (after left raked when present). */
function fcGateIsAtFirstPosition($gate) {
    $gate = $gate && $gate.length ? $gate : $(typeof FENCES !== 'undefined' ? FENCES.el.fencingPanelGate : '.fencing-panel-gate');
    if (!$gate.length) {
        return false;
    }

    var $scope = $gate.closest('.fencing-panel-container');
    if ($scope.length && String($scope.attr('data-type') || '') === 'glass_pool') {
        return !!fcComputeGateMoveBoundary($scope, $gate).gateAtFirst;
    }

    var $firstPanel = fcGetFirstRegularPanel$();
    if (!$firstPanel.length) {
        return false;
    }

    if (fcHasLeftRakedPanel()) {
        var $leftRaked = $('#panel-item-left-raked');
        if ($leftRaked.length) {
            var $hinge = $gate.closest('.fencing-panel-container').find('.extra-panel-item').first();
            var leadIdx = $hinge.length ? Math.min($gate.index(), $hinge.index()) : $gate.index();
            return leadIdx > $leftRaked.index() && $firstPanel.index() > leadIdx;
        }
    }

    return $gate.index() < $firstPanel.index();
}

/** Gate is at the last bay (before right raked when present). */
function fcGateIsAtLastPosition($gate) {
    $gate = $gate && $gate.length ? $gate : $(typeof FENCES !== 'undefined' ? FENCES.el.fencingPanelGate : '.fencing-panel-gate');
    if (!$gate.length) {
        return false;
    }

    var $scope = $gate.closest('.fencing-panel-container');
    if ($scope.length && String($scope.attr('data-type') || '') === 'glass_pool') {
        return !!fcComputeGateMoveBoundary($scope, $gate).gateAtLast;
    }

    if (fcHasRightRakedPanel()) {
        var $rightRaked = $('#panel-item-right-raked');
        var $lastPanel = fcGetLastRegularPanel$();
        if ($rightRaked.length && $lastPanel.length) {
            var $hinge = $gate.closest('.fencing-panel-container').find('.extra-panel-item').first();
            var trailIdx = $hinge.length ? Math.max($gate.index(), $hinge.index()) : $gate.index();
            return trailIdx > $lastPanel.index() && trailIdx < $rightRaked.index();
        }
        if ($gate.hasClass('panel-gate-left')) {
            return $gate.next().is($('.right_raked-panel').first());
        }
        if ($gate.hasClass('panel-gate-right')) {
            return $gate.next().next().next().is($('.right_raked-panel').first());
        }
        return false;
    }

    return typeof HELPER !== 'undefined' && typeof HELPER.isGateOnLastPanel === 'function' && HELPER.isGateOnLastPanel();
}

/**
 * Glass pool with hinge: treat gate + hinge panel as one unit at the fence ends.
 * Returns null when not applicable.
 */
function fcGlassPoolGateHingeBoundaryState($scope, $gate) {
    $scope =
        $scope && $scope.length
            ? $scope
            : typeof fcResolveGlassPoolPanelContainer === 'function'
              ? fcResolveGlassPoolPanelContainer(null, null)
              : $('.fencing-panel-container:visible').first();
    $gate = $gate && $gate.length ? $gate : $scope.find('.fencing-panel-gate').first();

    if (
        !$scope.length ||
        String($scope.attr('data-type') || '') !== 'glass_pool' ||
        !$gate.length
    ) {
        return null;
    }

    var boundary = fcComputeGateMoveBoundary($scope, $gate);

    return {
        atFirst: boundary.gateAtFirst,
        atLast: boundary.gateAtLast,
        gateAtFirst: boundary.gateAtFirst,
        gateAtLast: boundary.gateAtLast,
        hasLeftRaked: boundary.hasLeftRaked,
        hasRightRaked: boundary.hasRightRaked
    };
}

/** Whether gate move controls should block toward the start/end of the run. */
function fcGateMoveBoundaryState($scope, $gate) {
    $scope =
        $scope && $scope.length
            ? $scope
            : typeof FENCES !== 'undefined' && FENCES.el && FENCES.el.fencingPanelContainer
              ? $(FENCES.el.fencingPanelContainer).filter(':visible').first()
              : $('.fencing-panel-container:visible').first();
    $gate =
        $gate && $gate.length
            ? $gate
            : $scope.find('.fencing-panel-gate').first().length
              ? $scope.find('.fencing-panel-gate').first()
              : $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelGate : '.fencing-panel-gate').first();

    var boundary = fcComputeGateMoveBoundary($scope, $gate);

    return {
        atFirst: boundary.gateAtFirst,
        atLast: boundary.gateAtLast
    };
}

/**
 * Gate modal move buttons (First / Left / Right / Last) — enabled when the Step 3 diagram
 * has at least one regular panel bay (same count as `move_the_gate`). Gate-only runs stay disabled.
 */
function fcSyncGateMoveControlsState() {
    var $scope = $();
    if (typeof FENCES !== 'undefined' && FENCES.el && FENCES.el.fencingPanelContainer) {
        $scope = $(FENCES.el.fencingPanelContainer).filter(':visible').first();
    }
    if (!$scope.length) {
        $scope = $('.fencing-panel-container:visible').first();
    }

    var panelBayCount = $scope.find('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)').length;
    if (!panelBayCount && typeof getSelectedFenceData === 'function') {
        try {
            var fdScope = getSelectedFenceData();
            if (fdScope && fdScope.tab !== undefined && fdScope.tab !== null) {
                var $tabScope = $('#pp-' + fdScope.tab + ' .fencing-panel-container');
                panelBayCount = $tabScope.find('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)').length;
            }
        } catch (eScope) {}
    }

    var $moveBtns = $('.fc-move-post:not([data-move="delete"])');
    if (!$moveBtns.length) {
        return;
    }

    // Centre is for the styles offersCentreGate() lists; in every other style Your Gate Details keeps the full width.
    var fdCentre = null;
    try {
        fdCentre = getSelectedFenceData();
    } catch (eCentre) {}
    var offersCentre = !!fdCentre && typeof SlatFence !== 'undefined' && SlatFence.offersCentreGate(fdCentre.slug);
    $moveBtns.filter('[data-move="centre"]').closest('.fc-gate-modal-centre').toggleClass('fc-d-none', !offersCentre);

    if (panelBayCount < 1) {
        $moveBtns.addClass('disabled');
        return;
    }

    $moveBtns.removeClass('disabled');

    var $gate = $scope.find('.fencing-panel-gate').first();
    if (!$gate.length) {
        $gate = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelGate : '.fencing-panel-gate:visible').first();
    }

    var boundary =
        typeof fcComputeGateMoveBoundary === 'function'
            ? fcComputeGateMoveBoundary($scope, $gate)
            : { gateAtFirst: false, gateAtLast: false };

    try {
        if (typeof getSelectedFenceData === 'function') {
            var fdSync = getSelectedFenceData();
            var gdSync = (fdSync && fdSync.info || []).filter(function(item) {
                return item && item.control_key === 'gate';
            });
            if (
                fdSync &&
                fdSync.data &&
                fdSync.data.panel_group === 'a' &&
                typeof fcGlassPoolUsesPlacementDrive === 'function' &&
                fcGlassPoolUsesPlacementDrive(gdSync, $gate)
            ) {
                var plSync = fcReadGlassPoolGatePlacement(gdSync);
                var lbSync = fcGetGlassPoolGateMoveBoundary(plSync, panelBayCount);
                boundary.gateAtFirst = lbSync.atFirst;
                boundary.gateAtLast = lbSync.atLast;
            }
        }
    } catch (eSyncBound) {}

    $moveBtns.filter('[data-move="first"], [data-move="left"]').toggleClass('disabled', !!boundary.gateAtFirst);
    $moveBtns.filter('[data-move="last"], [data-move="right"]').toggleClass('disabled', !!boundary.gateAtLast);
    $moveBtns.filter('[data-move="centre"]').toggleClass('disabled', !offersCentre || !SlatFence.canCentreGate(fdCentre));
}

/** Selectors that receive the shared button press animation. */
var FC_PRESSABLE_SELECTOR = [
    '.fc-pressable',
    '.btn:not(.btn-close)',
    '.btn-fc',
    '.fencing-qty-btn',
    '.fencing-qty-plus',
    '.fencing-qty-minus',
    '.fc-move-post',
    '.fc-zoom-reset',
    '.btn-fc-calculate',
    '.fc-planner-page .fc-step-4 .fc-select-color',
    '#submit-modal.fencing-modal--project-plans .fc-select-color',
    '#submit-modal .fc-other-products .fc-form-check-img'
].join(', ');

/** Clicks on inner labels/text/images — resolve press target via closest card. */
var FC_PRESSABLE_CHILD_SELECTOR = [
    '.fc-planner-page .fc-step-4 .fc-select-color *',
    '#submit-modal.fencing-modal--project-plans .fc-select-color *',
    '#submit-modal .fc-other-products .fc-form-check-img *'
].join(', ');

/** Brief pressed-state class for tap / click feedback on buttons. */
function fcTriggerPressEffect($el) {
    if (!$el || !$el.length) {
        return;
    }
    if ($el.is(':disabled') || $el.hasClass('disabled') || $el.prop('disabled')) {
        return;
    }
    if (
        $el.closest('.slick-dots').length ||
        $el.hasClass('slick-prev') ||
        $el.hasClass('slick-next') ||
        $el.hasClass('fencing-styles-arrow')
    ) {
        return;
    }

    $el.addClass('is-pressed');
    window.setTimeout(function() {
        $el.removeClass('is-pressed');
    }, 180);
}

function fcRemoveTrailingBayBeforeRightRaked() {
    var $rightRaked = $('.right_raked-panel').first();
    if (!$rightRaked.length) {
        return;
    }
    var $post = $rightRaked.prev();
    var $spacing = $post.prev();
    if (
        $post.length && $post.hasClass('panel-post') && !$post.hasClass('raked-panel-post') &&
        $spacing.length && $spacing.hasClass('fencing-panel-spacing-number')
    ) {
        $spacing.remove();
        $post.remove();
    }
}

/**
 * Glass pool with hinge panel: gate position is driven by stored placement (both left- and right-hand).
 */
function fcGlassPoolUsesPlacementDrive(gate_data, $gate) {
    var $scope =
        $gate && $gate.length
            ? $gate.closest('.fencing-panel-container')
            : typeof fcResolveGlassPoolPanelContainer === 'function'
              ? fcResolveGlassPoolPanelContainer(null, null)
              : $('.fencing-panel-container:visible').first();

    if (!$scope.length || String($scope.attr('data-type') || '') !== 'glass_pool') {
        return false;
    }
    return $scope.find('.extra-panel-item').length > 0;
}

/**
 * Glass pool left-hand: hinge + gate move together (subset of placement-drive styles).
 */
function fcGlassPoolShouldMoveGateHingeAsUnit(gate_data, $gate) {
    if (!fcGlassPoolUsesPlacementDrive(gate_data, $gate)) {
        return false;
    }
    if (fcGlassPoolIsLeftHandSwingFromGateData(gate_data)) {
        return true;
    }
    return !!($gate && $gate.length && $gate.hasClass('panel-gate-left'));
}

/** Read persisted glass-pool gate placement (-1 = first bay; N = after Nth regular panel). */
function fcReadGlassPoolGatePlacement(gate_data) {
    return fcReadGlassPoolLeftHandGatePlacement(gate_data);
}

/** Read persisted left-hand glass-pool gate placement (-1 = first bay). */
function fcReadGlassPoolLeftHandGatePlacement(gate_data) {
    var raw = gate_data?.[0]?.settings?.placement;
    if (raw === undefined || raw === null || String(raw).trim() === '') {
        return -1;
    }
    var p = parseInt(String(raw).replace(/,/g, ''), 10);
    return Number.isFinite(p) ? p : -1;
}

/** First/last bounds for glass pool from placement + regular panel count. */
function fcGetGlassPoolGateMoveBoundary(placement, regularCount) {
    return fcGetGlassPoolLeftHandMoveBoundary(placement, regularCount);
}

/** First/last bounds for left-hand glass pool from placement + regular panel count. */
function fcGetGlassPoolLeftHandMoveBoundary(placement, regularCount) {
    var p = Number.isFinite(parseInt(placement, 10)) ? parseInt(placement, 10) : -1;
    var n = parseInt(regularCount, 10) || 0;
    return {
        atFirst: p === -1,
        atLast: n > 0 && p >= n
    };
}

/**
 * Step glass-pool gate placement by one bay (left- or right-hand; panel-item-0 is hinge).
 */
function fcGlassPoolGatePlacementStep(current, move, regularCount) {
    return fcGlassPoolLeftHandGatePlacementStep(current, move, regularCount);
}

/**
 * Step left-hand glass-pool gate placement by one bay.
 * panel-item-0 is the hinge, so the first step right from -1 goes to 1 (after 1st regular panel).
 */
function fcGlassPoolLeftHandGatePlacementStep(current, move, regularCount) {
    var p = Number.isFinite(parseInt(current, 10)) ? parseInt(current, 10) : -1;
    var n = parseInt(regularCount, 10) || 0;
    if (n < 1) {
        return p;
    }

    if (move === 'right') {
        if (p === -1) {
            return 1;
        }
        if (p < n) {
            return p + 1;
        }
        return p;
    }

    if (move === 'left') {
        if (p === 1) {
            return -1;
        }
        if (p > 1) {
            return p - 1;
        }
        return p;
    }

    return p;
}

/** Persist glass-pool gate placement before diagram reload. */
function fcPersistGlassPoolGatePlacement(fd, placement, regularCount) {
    return fcPersistGlassPoolLeftHandGatePlacement(fd, placement, regularCount);
}

/** Persist left-hand glass-pool gate placement before diagram reload. */
function fcPersistGlassPoolLeftHandGatePlacement(fd, placement, regularCount) {
    if (!fd || fd.tab === undefined || fd.tab === null || !fd.slug) {
        return false;
    }
    var p = parseInt(placement, 10);
    if (!Number.isFinite(p)) {
        return false;
    }
    var n = parseInt(regularCount, 10) || 0;
    var pos = 'middle';
    if (p === -1) {
        pos = 'first';
    } else if (n > 0 && p >= n) {
        pos = 'last';
    }

    var cf =
        typeof readCustomFenceSegment === 'function'
            ? readCustomFenceSegment(fd.tab, fd.slug)
            : [];
    if (!Array.isArray(cf)) {
        cf = [];
    }

    var gi = cf.findIndex(function(item) {
        return item && item.control_key === 'gate';
    });
    if (gi < 0) {
        return false;
    }

    cf[gi].settings = cf[gi].settings || {};
    cf[gi].settings.placement = p;
    cf[gi].settings.position = pos;
    localStorage.setItem('custom_fence-' + fd.tab + '-' + fd.slug, JSON.stringify(cf));
    return true;
}

/** Detach glass-pool hinge bundle (spacing + hinge panel + post). */
function fcExtractGlassPoolHingeBundleHtml($scope) {
    if (!$scope || !$scope.length) {
        return '';
    }
    var $hinge = $scope.find('.extra-panel-item.hinge-panel, .extra-panel-item.hinge-panel-alt, .extra-panel-item').first();
    if (!$hinge.length) {
        return '';
    }

    var html = '';
    var $hingeLeadSp = $hinge.prev('.fencing-panel-spacing-number');
    var $hingePost = $hinge.next('.panel-post');

    if ($hingeLeadSp.length) {
        html += $hingeLeadSp.prop('outerHTML');
        $hingeLeadSp.remove();
    }
    html += $hinge.prop('outerHTML');
    $hinge.remove();
    if ($hingePost.length) {
        html += $hingePost.prop('outerHTML');
        $hingePost.remove();
    }

    return html;
}

/** Left-hand glass pool: hinge bundle + gate bundle HTML (removed from DOM). */
function fcExtractGlassPoolLeftHandUnitHtml($gate) {
    if (!$gate || !$gate.length) {
        return '';
    }
    var $scope = $gate.closest('.fencing-panel-container');
    var hingeHtml = fcExtractGlassPoolHingeBundleHtml($scope);
    var gateHtml = typeof fcExtractGateMoveBundle === 'function' ? fcExtractGateMoveBundle($gate) : '';
    return hingeHtml + gateHtml;
}

/** Resolve gate placement index from DOM for glass pool left-hand (hinge | gate unit). */
function fcResolveGlassPoolGatePlacementFromDom($gate, gate_data) {
    if (!$gate || !$gate.length || !fcGlassPoolUsesPlacementDrive(gate_data, $gate)) {
        return null;
    }

    var $scope = $gate.closest('.fencing-panel-container');
    var boundary =
        typeof fcGlassPoolGateHingeBoundaryState === 'function'
            ? fcGlassPoolGateHingeBoundaryState($scope, $gate)
            : null;

    if (boundary && boundary.atFirst) {
        return -1;
    }

    var regularCount = $scope.find('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)').length;

    if (boundary && boundary.atLast) {
        return regularCount > 0 ? regularCount : -1;
    }

    var $hinge = $scope.find('.extra-panel-item').first();
    if (!$hinge.length) {
        return null;
    }

    var regularBefore = $hinge.prevAll('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)').length;
    if (regularBefore > 0) {
        return regularBefore;
    }

    return -1;
}

/** Step glass pool left-hand gate+hinge unit one bay left or right. */
function fcMoveGlassPoolLeftHandUnitStep($gate, move) {
    if (!$gate || !$gate.length || (move !== 'left' && move !== 'right')) {
        return false;
    }

    var $scope = $gate.closest('.fencing-panel-container');
    if (!$scope.length || String($scope.attr('data-type') || '') !== 'glass_pool') {
        return false;
    }

    var $hinge = $scope.find('.extra-panel-item').first();
    if (!$hinge.length) {
        return false;
    }

    if (move === 'right') {
        var $nextRegular = $gate
            .nextAll('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)')
            .first();
        if (!$nextRegular.length) {
            return false;
        }

        var unitRightHtml = fcExtractGlassPoolLeftHandUnitHtml($gate);
        if (!unitRightHtml) {
            return false;
        }

        var $insertAfter = $nextRegular.next('.panel-post');
        if (!$insertAfter.length) {
            $insertAfter = $nextRegular;
        }
        $insertAfter.after(unitRightHtml);
        return true;
    }

    if (move === 'left') {
        var $prevRegular = $hinge
            .prevAll('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)')
            .first();
        if (!$prevRegular.length) {
            return false;
        }

        var unitLeftHtml = fcExtractGlassPoolLeftHandUnitHtml($gate);
        if (!unitLeftHtml) {
            return false;
        }

        var $insertBefore = $prevRegular.prev('.fencing-panel-spacing-number');
        if (!$insertBefore.length) {
            $insertBefore = $prevRegular;
        }
        $insertBefore.before(unitLeftHtml);
        return true;
    }

    return false;
}

/** panel_gate-a-r order: gate | spacing | post (panel-gate-right). */
function fcNormalizeGateBundleHtmlToGateRight(html) {
    if (!html) {
        return '';
    }
    var $wrap = $('<div>').html(html);
    var $gate = $wrap.find('.fencing-panel-gate').first();
    if (!$gate.length) {
        return html;
    }
    $gate.removeClass('panel-gate-left').addClass('panel-gate-right');

    var $children = $wrap.children();
    var $spacing = $children.filter('.fencing-panel-spacing-number').first();
    var $post = $children.filter('.panel-post').first();

    if (!$spacing.length || !$post.length) {
        $post = $gate.prev('.panel-post');
        $spacing = $post.prev('.fencing-panel-spacing-number');
    }

    if ($spacing.length && $post.length) {
        return $gate.prop('outerHTML') + $spacing.prop('outerHTML') + $post.prop('outerHTML');
    }

    return html;
}

/** panel_gate-b-l order: spacing | post | gate (panel-gate-left). */
function fcNormalizeGateBundleHtmlToGateLeft(html) {
    if (!html) {
        return '';
    }
    var $wrap = $('<div>').html(html);
    var $gate = $wrap.find('.fencing-panel-gate').first();
    if (!$gate.length) {
        return html;
    }
    $gate.removeClass('panel-gate-right').addClass('panel-gate-left');

    var $children = $wrap.children();
    var $spacing = $children.filter('.fencing-panel-spacing-number').first();
    var $post = $children.filter('.panel-post').first();

    if (!$spacing.length || !$post.length) {
        $spacing = $gate.next('.fencing-panel-spacing-number');
        $post = $spacing.next('.panel-post');
    }

    if ($spacing.length && $post.length) {
        return $spacing.prop('outerHTML') + $post.prop('outerHTML') + $('<div>').append($gate.clone()).html();
    }

    return html;
}

/**
 * Move gate to last bay: after last regular panel, immediately before right raked when present.
 */
function fcMoveGateToLastPosition($gate) {
    $gate = $gate && $gate.length ? $gate : $(typeof FENCES !== 'undefined' ? FENCES.el.fencingPanelGate : '.fencing-panel-gate');
    if (!$gate.length) {
        return false;
    }

    if (typeof fcGateIsAtLastPosition === 'function' && fcGateIsAtLastPosition($gate)) {
        return false;
    }

    var gate_data = [];
    try {
        if (typeof getSelectedFenceData === 'function') {
            var fdLast = getSelectedFenceData();
            gate_data = (fdLast && fdLast.info || []).filter(function(item) {
                return item && item.control_key === 'gate';
            });
        }
    } catch (eGateLast) {}

    var useLeftHandUnit =
        typeof fcGlassPoolShouldMoveGateHingeAsUnit === 'function' &&
        fcGlassPoolShouldMoveGateHingeAsUnit(gate_data, $gate);

    var bundleHtml = useLeftHandUnit
        ? fcExtractGlassPoolLeftHandUnitHtml($gate)
        : typeof fcExtractGateMoveBundle === 'function'
          ? fcExtractGateMoveBundle($gate)
          : '';
    if (!bundleHtml) {
        return false;
    }

    if (!useLeftHandUnit) {
        bundleHtml = fcNormalizeGateBundleHtmlToGateLeft(bundleHtml);
    }
    $gate.remove();

    var $scopeLast = $gate.closest('.fencing-panel-container');
    if (useLeftHandUnit && typeof fcPersistGlassPoolLeftHandGatePlacement === 'function') {
        var regularCountLast = $scopeLast.find('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)').length;
        try {
            if (typeof getSelectedFenceData === 'function') {
                var fdLastPl = getSelectedFenceData();
                fcPersistGlassPoolLeftHandGatePlacement(fdLastPl, regularCountLast, regularCountLast);
            }
        } catch (ePlLast) {}
    }

    if (fcHasRightRakedPanel()) {
        fcRemoveTrailingBayBeforeRightRaked();
        $('.right_raked-panel').first().before(bundleHtml);
        return true;
    }

    var lastId = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.panelItem : '.panel-item')
        .filter(':not(.fencing-raked-panel)')
        .last()
        .attr('data-id');
    if (lastId === undefined) {
        return false;
    }
    $('#panel-item-' + lastId).after(bundleHtml);
    return true;
}

/** Default option slug from a glass-pool gate field definition. */
function fcGlassPoolDefaultOptionSlug(fieldDef) {
    if (!fieldDef || !Array.isArray(fieldDef.options)) {
        return '';
    }
    var def = fieldDef.options.find(function(o) {
        return o && o.default;
    });
    return String((def || fieldDef.options[0] || {}).slug || '');
}

/**
 * Ensure persisted glass-pool gate fields exist before the modal opens (Add Gate flow).
 * Without defaults, hinge gaps are undefined and the glass solver fails on long runs.
 */
function fcGlassPoolEnsureDefaultGateFields(info, fields, settings) {
    /* Copy each field object, not just the array. The persist caller compares this result against the
       row it handed in to decide whether to write, so a shallow slice shared the objects: filling an
       empty value in place read as "no change" and the row was never saved. */
    fields = Array.isArray(fields)
        ? fields.map(function(f) {
              return f && typeof f === 'object' ? Object.assign({}, f) : f;
          })
        : [];
    if (!info || info.panel_group !== 'a') {
        return fields;
    }

    var gateFields = info.settings?.gate?.fields || [];

    /* A Gate ONLY section written from Step 2 carries the chosen leaf width as settings.size and no
       gate_width field at all. Defaulting the width blindly picked 750 for a customer who chose 890,
       and the size was then overwritten to match. A stock width in size is the answer: it also
       settles the hinge type when that is missing, since each range stocks its own widths. */
    var sizeMm = parseInt(String(settings?.size ?? '').replace(/,/g, ''), 10);
    var hingeDef = gateFields.find(function(f) {
        return f && f.slug === 'gate_hinge_type';
    });
    var hingeOptions = Array.isArray(hingeDef?.options) ? hingeDef.options : [];
    function stocksWidth(opt, w) {
        return !!(opt && Array.isArray(opt.gate_width) && opt.gate_width.some(function(x) {
            return parseInt(String(x).replace(/,/g, ''), 10) === w;
        }));
    }
    function allowedWidthsFor(slug) {
        var opt = hingeOptions.find(function(o) {
            return o && String(o.slug) === String(slug);
        });
        return Array.isArray(opt?.gate_width)
            ? opt.gate_width
                  .map(function(w) {
                      return parseInt(String(w).replace(/,/g, ''), 10);
                  })
                  .filter(function(w) {
                      return Number.isFinite(w) && w > 0;
                  })
            : [];
    }
    var hingeField = fields.find(function(f) {
        return f && f.key === 'gate_hinge_type';
    });
    var hingeSlug = hingeField && String(hingeField.val || '').trim() !== '' ? String(hingeField.val) : '';
    var widthField = fields.find(function(f) {
        return f && f.key === 'gate_width';
    });
    var widthMissing = !widthField || widthField.val === undefined || String(widthField.val).trim() === '';
    if (widthMissing && Number.isFinite(sizeMm) && sizeMm > 0) {
        var range = hingeOptions.find(function(o) {
            return o && (!hingeSlug || String(o.slug) === hingeSlug) && stocksWidth(o, sizeMm);
        });
        if (range) {
            if (!hingeSlug) {
                if (hingeField) {
                    hingeField.val = String(range.slug);
                } else {
                    fields.push({ key: 'gate_hinge_type', val: String(range.slug), tag: 'input', type: 'hidden' });
                }
            }
            if (widthField) {
                widthField.val = String(sizeMm);
            } else {
                fields.push({ key: 'gate_width', val: String(sizeMm), tag: 'input', type: 'hidden' });
            }
        }
    }
    var required = [
        { slug: 'gate_hinge_type', key: 'gate_hinge_type' },
        { slug: 'gate_hinge_panel_width', key: 'gate_hinge_panel_width' },
        { slug: 'gate_width', key: 'gate_width' },
        { slug: 'gate_hinge_position', key: 'gate_hinge_position' }
    ];

    required.forEach(function(req) {
        var existing = fields.find(function(f) {
            return f && f.key === req.key;
        });
        if (existing && existing.val !== undefined && String(existing.val).trim() !== '') {
            return;
        }
        var fieldDef = gateFields.find(function(f) {
            return f && f.slug === req.slug;
        });
        var val = fcGlassPoolDefaultOptionSlug(fieldDef);
        if (!val) {
            return;
        }
        if (existing) {
            existing.val = val;
        } else {
            fields.push({ key: req.key, val: val, tag: 'input', type: 'hidden' });
        }
    });

    /* The width has to be one the chosen hinge range actually stocks. The field-level default is 750,
       which Soft-Close does not carry, and a stored pair can disagree after a hinge change. Either way
       the cart slug matches no product and the gate silently vanishes, so pull the width onto the
       range the same way the modal dropdown does. */
    var finalHinge = fields.find(function(f) {
        return f && f.key === 'gate_hinge_type';
    });
    var finalWidth = fields.find(function(f) {
        return f && f.key === 'gate_width';
    });
    if (finalHinge && finalWidth) {
        var allowedFinal = allowedWidthsFor(finalHinge.val);
        if (allowedFinal.length) {
            var curWidth = parseInt(String(finalWidth.val ?? '').replace(/,/g, ''), 10);
            if (!allowedFinal.includes(curWidth)) {
                finalWidth.val = String(allowedFinal.includes(sizeMm) ? sizeMm : allowedFinal[0]);
            }
        }
    }

    return fields;
}

/** Resolve glass-pool hinge panel width (mm) from gate fields, calc, or fence defaults. */
function fcResolveGlassPoolHingePanelWidthMm(gate_data, calc, info) {
    var fromField = gate_data?.[0]?.settings?.fields?.find(function(item) {
        return item && item.key === 'gate_hinge_panel_width';
    });
    var w = parseInt(String(fromField?.val ?? '').replace(/,/g, ''), 10);
    if (Number.isFinite(w) && w > 0) {
        return w;
    }
    w = parseInt(String(calc?.gate_hinge_panel?.width ?? '').replace(/,/g, ''), 10);
    if (Number.isFinite(w) && w > 0) {
        return w;
    }
    if (typeof fcGlassPoolDefaultHingePanelWidthMm === 'function') {
        return fcGlassPoolDefaultHingePanelWidthMm(info);
    }
    return 1200;
}

/** Persist missing glass-pool gate field defaults before calc / diagram reload. */
function fcGlassPoolPersistGateFieldsIfNeeded(tab, slug, info) {
    if (!info || info.panel_group !== 'a' || typeof readCustomFenceSegment !== 'function') {
        return;
    }
    var cf = readCustomFenceSegment(tab, slug);
    if (!Array.isArray(cf)) {
        return;
    }
    var gi = cf.findIndex(function(item) {
        return item && item.control_key === 'gate';
    });
    if (gi < 0 || typeof fcGlassPoolEnsureDefaultGateFields !== 'function') {
        return;
    }
    var prevFields = cf[gi].settings?.fields || [];
    // Pass the row's settings: its size is the leaf width chosen in Step 2, and defaulting the width
    // without it picked 750 for an 890 gate - which update_hinge_panel then copied back over the size.
    var fields = fcGlassPoolEnsureDefaultGateFields(info, prevFields, cf[gi].settings);
    if (JSON.stringify(fields) === JSON.stringify(prevFields)) {
        return;
    }
    cf[gi].settings = cf[gi].settings || {};
    cf[gi].settings.fields = fields;
    localStorage.setItem('custom_fence-' + tab + '-' + slug, JSON.stringify(cf));
}

/**
 * Glass Pool Gate ONLY: put both ends back on "Gap".
 *
 * A gate-only run has no glass either side of the gate, so an end still set to a clamp from
 * before the switch (PTP90 / PTPA / PTW) bills a panel-to-panel or wall clamp for a junction that
 * is not there, and sets the end out at the clamp's fixed 0 or 25mm instead of the gate's own
 * hinge and latch gap. Runs at render as well as on the toggle, so a section saved with a clamp
 * end before Gate ONLY was turned on is corrected when it is next drawn.
 *
 * Only rewrites an end that is already stored: an end never opened has no row, and the config's
 * own default for it is "Gap" already.
 */
function fcGlassPoolForceGateOnlySideGap(tab, slug, info) {
    if (!info || info.panel_group !== 'a' || typeof readCustomFenceSegment !== 'function') {
        return;
    }

    var cf = readCustomFenceSegment(tab, slug);
    if (!Array.isArray(cf)) {
        return;
    }

    var row = function(control_key) {
        return cf.find(function(item) {
            return item && item.control_key === control_key;
        });
    };

    // Either flag alone means Gate ONLY - the segment's own and the tab row's are kept in step by
    // updateGateOnly()/checkGateOnly(), and update_custom_fence() reads both the same way.
    var gateOnly = !!row('gate')?.settings?.gateOnly;
    if (!gateOnly) {
        try {
            var tabRow = JSON.parse(localStorage.getItem('custom_fence-' + tab) || 'null');
            gateOnly = !!(Array.isArray(tabRow) && tabRow[0] && tabRow[0].gateOnly);
        } catch (eTabRow) {}
    }
    if (!gateOnly) {
        return;
    }

    var changed = false;

    ['left', 'right'].forEach(function(side) {
        var setting = row(side + '_side')?.settings?.find(function(item) {
            return item && item.key === side + '_option';
        });
        if (setting && setting.val !== 'side-gap') {
            setting.val = 'side-gap';
            changed = true;
        }
    });

    if (changed) {
        localStorage.setItem('custom_fence-' + tab + '-' + slug, JSON.stringify(cf));
    }
}

/** Gate hinge type option from glass-pool fence config. */
function fcGlassPoolGetGateHingeTypeOption(info, hingeTypeSlug) {
    var fieldDef = (info?.settings?.gate?.fields || []).find(function(f) {
        return f && f.slug === 'gate_hinge_type';
    });
    if (!fieldDef || !Array.isArray(fieldDef.options)) {
        return null;
    }
    if (hingeTypeSlug !== undefined && hingeTypeSlug !== null && String(hingeTypeSlug).trim() !== '') {
        var match = fieldDef.options.find(function(o) {
            return o && String(o.slug) === String(hingeTypeSlug);
        });
        if (match) {
            return match;
        }
    }
    return (
        fieldDef.options.find(function(o) {
            return o && o.default;
        }) || fieldDef.options[0] ||
        null
    );
}

/**
 * Filter gate-width dropdown to widths allowed for the selected hinge type.
 * Returns the selected width (mm) after sync, or null when not applicable.
 */
function fcGlassPoolSyncGateWidthDropdown(fd, hingeTypeSlug) {
    if (!fd || !fd.data || fd.data.panel_group !== 'a') {
        return null;
    }

    var htOpt = fcGlassPoolGetGateHingeTypeOption(fd.data, hingeTypeSlug);
    if (!htOpt || !Array.isArray(htOpt.gate_width) || !htOpt.gate_width.length) {
        return null;
    }

    var allowed = htOpt.gate_width
        .map(function(w) {
            return parseInt(String(w).replace(/,/g, ''), 10);
        })
        .filter(function(w) {
            return Number.isFinite(w) && w > 0;
        });
    if (!allowed.length) {
        return null;
    }

    var gwFieldDef = (fd.data.settings?.gate?.fields || []).find(function(f) {
        return f && f.slug === 'gate_width';
    });
    if (!gwFieldDef || !Array.isArray(gwFieldDef.options)) {
        return null;
    }

    var $select = $('.fencing-container[data-key="gate"] [name="gate_width"] select');
    if (!$select.length) {
        $select = $('#fc-control-modal [name="gate_width"] select, .js-fencing-modal [name="gate_width"] select');
    }
    if (!$select.length) {
        return null;
    }

    var prevVal = parseInt(String($select.val() || '').replace(/,/g, ''), 10);
    var gateRow = (fd.info || []).filter(function(r) {
        return r && r.control_key === 'gate';
    })[0];
    if (!Number.isFinite(prevVal) || prevVal <= 0) {
        var gwStored = (gateRow?.settings?.fields || []).find(function(f) {
            return f && f.key === 'gate_width';
        });
        prevVal = parseInt(
            String(gwStored?.val || gateRow?.settings?.size || '').replace(/,/g, ''),
            10
        );
    }

    $select.empty();
    gwFieldDef.options.forEach(function(o) {
        var w = parseInt(String(o.slug || o.size?.width || '').replace(/,/g, ''), 10);
        if (!allowed.includes(w)) {
            return;
        }
        $select.append($('<option>', { value: o.slug, text: o.title }));
    });

    var nextVal = allowed.includes(prevVal) ? prevVal : allowed[0];
    if (Number.isFinite(nextVal)) {
        $select.val(String(nextVal));
        /* The capture that runs after a hinge change reads this wrapper's value attribute, not the
           select. Leaving it stale stored the previous range's width against the new hinge, a pair no
           product matches. Keep it in step with what the customer now sees. */
        $select.closest('[name="gate_width"]').attr('value', String(nextVal));
    }
    return Number.isFinite(nextVal) ? nextVal : null;
}

/** Persist hinge type, sync gate width options, and reload Step 3 results for glass pool. */
function fcGlassPoolApplyHingeTypeChange(hingeTypeSlug, fd) {
    fd =
        fd ||
        (typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null);
    if (!fd || !fd.data || fd.data.panel_group !== 'a') {
        return;
    }

    if (typeof fcGlassPoolSyncGateWidthDropdown === 'function') {
        fcGlassPoolSyncGateWidthDropdown(fd, hingeTypeSlug);
    }

    try {
        if (typeof FENCE !== 'undefined') {
            FENCE.call('update_custom_fence_gate');
        }
    } catch (ePersist) {}

    try {
        if (typeof fcSyncGateMinOverallLength === 'function') {
            fd =
                typeof getSelectedFenceData === 'function'
                    ? getSelectedFenceData()
                    : fd;
            fcSyncGateMinOverallLength(fd, { persist: true });
        }
    } catch (eOal) {}

    try {
        if (typeof updateOverAllLength === 'function') {
            updateOverAllLength();
        }
    } catch (eOal2) {}

    try {
        if (typeof btnCalculate === 'function') {
            btnCalculate();
        }
    } catch (eCalc) {}
}

/** Default hinge panel width (mm) from glass-pool gate config. */
function fcGlassPoolDefaultHingePanelWidthMm(info) {
    var fieldDef = (info?.settings?.gate?.fields || []).find(function(f) {
        return f && f.slug === 'gate_hinge_panel_width';
    });
    var opt = (fieldDef?.options || []).find(function(o) {
        return o && o.default;
    }) || (fieldDef?.options || [])[0];
    var w = parseInt(String(opt?.size?.width ?? opt?.slug ?? '').replace(/,/g, ''), 10);
    return Number.isFinite(w) && w > 0 ? w : 1200;
}

/**
 * Glass pool: true when gate hinge position is left-hand.
 */
function fcGlassPoolIsLeftHandSwingFromGateData(gate_data) {
    if (!gate_data || !gate_data.length) {
        return false;
    }
    var field = gate_data[0].settings?.fields?.find(function(item) {
        return item.key === 'gate_hinge_position';
    });
    return !!(field?.val && String(field.val).includes('left'));
}

/** Glass pool: true when gate hinge position is right-hand. */
function fcGlassPoolIsRightHandSwingFromGateData(gate_data) {
    if (!gate_data || !gate_data.length) {
        return false;
    }
    var field = gate_data[0].settings?.fields?.find(function(item) {
        return item.key === 'gate_hinge_position';
    });
    return !!(field?.val && String(field.val).includes('right'));
}

/**
 * Glass pool / panel-group a: insert point for gate-at-first (before hinge bundle when present).
 */
function fcGetGlassPoolGateFirstInsert$($scope) {
    $scope =
        $scope && $scope.length
            ? $scope
            : typeof fcResolveGlassPoolPanelContainer === 'function'
              ? fcResolveGlassPoolPanelContainer(null, null)
              : $('.fencing-panel-container:visible').first();

    if (!$scope.length || String($scope.attr('data-type') || '') !== 'glass_pool') {
        return $();
    }

    var $hinge = $scope.find('.extra-panel-item.hinge-panel, .extra-panel-item').first();
    if ($hinge.length) {
        var $hingeLead = $hinge.prev('.fencing-panel-spacing-number');
        return $hingeLead.length ? $hingeLead : $hinge;
    }

    return $();
}

/**
 * Glass pool left-hand at first: insert gate after the hinge bundle (HINGE | GATE | panels).
 */
function fcGetGlassPoolGateFirstInsertAfterHinge$($scope) {
    $scope =
        $scope && $scope.length
            ? $scope
            : typeof fcResolveGlassPoolPanelContainer === 'function'
              ? fcResolveGlassPoolPanelContainer(null, null)
              : $('.fencing-panel-container:visible').first();

    if (!$scope.length || String($scope.attr('data-type') || '') !== 'glass_pool') {
        return $();
    }

    var $hinge = $scope.find('.extra-panel-item.hinge-panel, .extra-panel-item.hinge-panel-alt, .extra-panel-item').first();
    if (!$hinge.length) {
        return $();
    }

    var $hingePost = $hinge.next('.panel-post');
    return $hingePost.length ? $hingePost : $hinge;
}

/**
 * Move gate to first bay: before hinge panel (glass pool) or first regular panel.
 */
function fcMoveGateToFirstPosition($gate) {
    $gate = $gate && $gate.length ? $gate : $(typeof FENCES !== 'undefined' ? FENCES.el.fencingPanelGate : '.fencing-panel-gate');
    if (!$gate.length) {
        return false;
    }

    if (typeof fcGateMoveBoundaryState === 'function') {
        var boundary = fcGateMoveBoundaryState(null, $gate);
        if (boundary && boundary.atFirst) {
            return false;
        }
    } else if (typeof fcGateIsAtFirstPosition === 'function' && fcGateIsAtFirstPosition($gate)) {
        return false;
    }

    var $scope =
        typeof fcResolveGlassPoolPanelContainer === 'function'
            ? fcResolveGlassPoolPanelContainer(null, null)
            : $('.fencing-panel-container:visible').first();
    var isGlassPool = $scope.length && String($scope.attr('data-type') || '') === 'glass_pool';

    var gate_data = [];
    try {
        if (typeof getSelectedFenceData === 'function') {
            var fdMove = getSelectedFenceData();
            gate_data = (fdMove && fdMove.info || []).filter(function(item) {
                return item && item.control_key === 'gate';
            });
        }
    } catch (eGateData) {}

    var isLeftFirstLayout =
        isGlassPool &&
        fcGlassPoolIsLeftHandSwingFromGateData(gate_data) &&
        $scope.find('.extra-panel-item').length;

    if (isLeftFirstLayout) {
        var unitHtml =
            typeof fcExtractGlassPoolLeftHandUnitHtml === 'function'
                ? fcExtractGlassPoolLeftHandUnitHtml($gate)
                : '';
        if (!unitHtml) {
            return false;
        }

        var $insertBefore = fcGetFirstRegularPanel$();
        if (!$insertBefore.length) {
            $insertBefore = $('#panel-item-0, #panel-item-x').first();
        }
        if ($insertBefore.length) {
            $insertBefore.before(unitHtml);
        } else if (fcHasLeftRakedPanel()) {
            $('.left_raked-panel').first().after(unitHtml);
        } else if ($scope.length) {
            $scope.prepend(unitHtml);
        } else {
            return false;
        }

        if (typeof fcPersistGlassPoolLeftHandGatePlacement === 'function') {
            var regularCount = $scope.find('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel,.extra-panel-item)').length;
            try {
                if (typeof getSelectedFenceData === 'function') {
                    var fdFirst = getSelectedFenceData();
                    fcPersistGlassPoolLeftHandGatePlacement(fdFirst, -1, regularCount);
                }
            } catch (ePlFirst) {}
        }
        return true;
    }

    var bundleHtml = typeof fcExtractGateMoveBundle === 'function' ? fcExtractGateMoveBundle($gate) : '';
    if (!bundleHtml) {
        return false;
    }

    if (isGlassPool && typeof fcNormalizeGateBundleHtmlToGateRight === 'function') {
        bundleHtml = fcNormalizeGateBundleHtmlToGateRight(bundleHtml);
    }

    var $insertBefore = isGlassPool ? fcGetGlassPoolGateFirstInsert$($scope) : $();
    if (!$insertBefore.length) {
        $insertBefore = fcGetFirstRegularPanel$();
    }
    if (!$insertBefore.length) {
        $insertBefore = $('#panel-item-0, #panel-item-x').first();
    }

    if ($insertBefore.length) {
        $insertBefore.before(bundleHtml);
    } else if (fcHasLeftRakedPanel()) {
        $('.left_raked-panel').first().after(bundleHtml);
    } else {
        return false;
    }

    $gate.remove();
    return true;
}

/** Detach gate + spacing + post bundle from the DOM (panel-group b templates). */
function fcExtractGateMoveBundle($gate) {
    if (!$gate || !$gate.length) {
        return '';
    }

    if ($gate.hasClass('panel-gate-left')) {
        var $spacing = $gate.prev().prev();
        var $post = $gate.prev();
        if ($spacing.length && $post.length) {
            var leftHtml = $spacing.prop('outerHTML') + $post.prop('outerHTML') + $gate.prop('outerHTML');
            $spacing.remove();
            $post.remove();
            return leftHtml;
        }
    }

    if ($gate.hasClass('panel-gate-right')) {
        // Prefer spacing/post before gate (panel-gate-a-l / glass pool at last position).
        var $postBefore = $gate.prev('.panel-post');
        var $spacingBefore = $postBefore.length ? $postBefore.prev('.fencing-panel-spacing-number') : $();
        if ($spacingBefore.length && $postBefore.length) {
            var beforeHtml = $spacingBefore.prop('outerHTML') + $postBefore.prop('outerHTML') + $gate.prop('outerHTML');
            $spacingBefore.remove();
            $postBefore.remove();
            return beforeHtml;
        }

        var $spacingR = $gate.next('.fencing-panel-spacing-number');
        var $postR = $spacingR.length ? $spacingR.next('.panel-post') : $();
        if ($spacingR.length && $postR.length) {
            var rightHtml = $gate.prop('outerHTML') + $spacingR.prop('outerHTML') + $postR.prop('outerHTML');
            $spacingR.remove();
            $postR.remove();
            return rightHtml;
        }
    }

    var $spacingLegacy = $gate.prev().prev();
    var $postLegacy = $gate.prev();
    if ($spacingLegacy.length && $postLegacy.length) {
        var legacyHtml = $spacingLegacy.prop('outerHTML') + $postLegacy.prop('outerHTML') + $gate.prop('outerHTML');
        $spacingLegacy.remove();
        $postLegacy.remove();
        return legacyHtml;
    }

    return '';
}

/** True only during the first Step 3 restore after a full planner page load. */
var _fcPlannerStep3SkeletonLoadPass = false;

function fcBeginPlannerStep3SkeletonLoadPass() {
    _fcPlannerStep3SkeletonLoadPass = true;
}

function fcEndPlannerStep3SkeletonLoadPass() {
    _fcPlannerStep3SkeletonLoadPass = false;
}

function fcShouldShowPlannerStep3Skeleton() {
    return !!_fcPlannerStep3SkeletonLoadPass;
}

/** Planner Step 3 — show fence diagram skeleton overlay. */
function fcShowPlannerStep3Skeleton() {
    if (!fcShouldShowPlannerStep3Skeleton()) {
        return;
    }
    if (!$('.fc-planner-page').length) {
        return;
    }
    var $section = $('.fc-planner-page .js-fc-form-step[data-section="3"]');
    if (!$section.length) {
        return;
    }
    $section.find('.js-fc-planner-step3-skeleton')
        .removeClass('fc-d-none')
        .attr('aria-hidden', 'false');
    $section.find('.fencing-display-result').addClass('fc-planner-step3-result--loading');
}

/** Planner Step 3 — hide fence diagram skeleton overlay. */
function fcHidePlannerStep3Skeleton() {
    if (!$('.fc-planner-page').length) {
        return;
    }
    $('.fc-planner-page .js-fc-planner-step3-skeleton')
        .addClass('fc-d-none')
        .attr('aria-hidden', 'true');
    $('.fc-planner-page .fencing-display-result').removeClass('fc-planner-step3-result--loading');
}

/** Re-apply Step 3 panel/post heights after the planner skeleton hides (slat vs tubular paths). */
function fcReapplyPlannerStep3DisplayHeights() {
    if (!$('.fc-planner-page').length) {
        return;
    }
    try {
        var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (!fd || !fd.slug) {
            return;
        }
        var calc = typeof calculate_fences === 'function' ? calculate_fences() : null;
        if (!calc) {
            return;
        }
        var $scope = $('#pp-' + fd.tab + ' .fencing-panel-container');
        if (!$scope.length) {
            $scope = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelContainer : '.fencing-panel-container');
        }
        if (!$scope.length) {
            return;
        }

        requestAnimationFrame(function() {
            try {
                if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(fd.slug)) {
                    if (typeof SlatFence.applySlatFenceDisplayHeights === 'function') {
                        SlatFence.applySlatFenceDisplayHeights(
                            fd.slug,
                            calc,
                            { fenceInfo: fd.info, tabInfo: fd.tabInfo },
                            $scope
                        );
                    }
                    return;
                }
                if (typeof fcApplyGroupBFenceDisplayHeights === 'function') {
                    fcApplyGroupBFenceDisplayHeights(calc, $scope, {
                        slug: fd.slug,
                        tabInfo: fd.tabInfo
                    });
                }
            } catch (eApply) {}
            if (typeof step !== 'undefined' && step === 1 && typeof HELPER.captureStep3ResultBaseHeight === 'function') {
                requestAnimationFrame(function() {
                    HELPER.captureStep3ResultBaseHeight();
                });
            }
        });
    } catch (e) {}
}

/** Defer Step 3 render so skeleton paints before sync diagram build (double rAF). */
function fcRunWithPlannerStep3Skeleton(renderFn) {
    if (typeof renderFn !== 'function') {
        return;
    }
    if (!fcShouldShowPlannerStep3Skeleton()) {
        // Still synchronous: the cart is scraped from this DOM straight after; only the paint is held.
        fcHoldPlannerStep3Box();
        try {
            renderFn();
        } finally {
            fcReapplyPlannerStep3DisplayHeights();
            fcSettlePlannerStep3BoxSoon();
        }
        return;
    }
    fcShowPlannerStep3Skeleton();
    requestAnimationFrame(function() {
        requestAnimationFrame(function() {
            try {
                renderFn();
            } finally {
                fcHidePlannerStep3Skeleton();
                fcReapplyPlannerStep3DisplayHeights();
            }
        });
    });
}

/* Planner Step 3 rebuilds: the box keeps its height under a skeleton until the run settles, so the page never bounces. */
var _fcStep3Box = null;
var FC_STEP3_SKELETON_MIN = 250;

function fcPlannerStep3Box() {
    return $('.fc-planner-page .js-fc-form-step[data-section="3"] .fencing-display-result').first()[0] || null;
}

/** Before a rebuild: pin the box (each pick empties and redraws the run twice, dropping its gate headroom in between). */
function fcHoldPlannerStep3Box() {
    var box = fcPlannerStep3Box();
    if (!box) {
        return;
    }
    if (_fcStep3Box) {
        clearTimeout(_fcStep3Box.settleTimer);
        return;
    }
    if (box.classList.contains('fc-planner-step3-result--sizing')) {
        box.classList.remove('fc-planner-step3-result--sizing');
        box.style.height = '';
    }
    // Nothing drawn yet (first Calculate) is only the box's padding: pinning that would hold it 230px short.
    var drawn = box.getClientRects().length && box.querySelector('.fencing-panel-container > *');
    var height = drawn ? box.offsetHeight : 0;
    _fcStep3Box = { box: box, height: height, minHeight: box.style.minHeight, shownAt: Date.now(), settleTimer: null };
    if (height > 0) {
        // Fixed while covered, so neither a dip mid-rebuild nor the new run's size moves the page until it is revealed.
        box.style.height = height + 'px';
    }
    // Covered, not hidden: hidden, the run lays out short (88px for 319) and grows on reveal.
    $(box).addClass('fc-planner-step3-result--holding fc-planner-step3-result--skeleton').attr('aria-busy', 'true')
        .find('.js-fc-planner-step3-skeleton').removeClass('fc-d-none');
}

/** After each rebuild: release once no rebuild has run for a moment and the drawing's follow-up frames are done. */
function fcSettlePlannerStep3BoxSoon() {
    var hold = _fcStep3Box;
    if (!hold) {
        return;
    }
    clearTimeout(hold.settleTimer);
    hold.settleTimer = setTimeout(function() {
        var done = false;
        var finish = function() {
            if (!done) {
                done = true;
                fcReleasePlannerStep3Box(hold);
            }
        };
        requestAnimationFrame(function() {
            requestAnimationFrame(finish);
        });
        setTimeout(finish, 200);
    }, 80);
}

function fcReleasePlannerStep3Box(hold) {
    if (hold !== _fcStep3Box) {
        return;
    }
    var wait = hold.shownAt + FC_STEP3_SKELETON_MIN - Date.now();
    if (wait > 0) {
        hold.settleTimer = setTimeout(function() {
            fcReleasePlannerStep3Box(hold);
        }, wait);
        return;
    }
    _fcStep3Box = null;

    var box = hold.box;
    var $box = $(box);
    var shown = box.offsetHeight;
    box.style.height = '';
    box.style.minHeight = hold.minHeight;
    $box.removeClass('fc-planner-step3-result--holding fc-planner-step3-result--skeleton').removeAttr('aria-busy')
        .find('.js-fc-planner-step3-skeleton').addClass('fc-d-none');
    $box.addClass('fc-planner-step3-result--reveal');
    setTimeout(function() {
        $box.removeClass('fc-planner-step3-result--reveal');
    }, 260);

    var natural = box.offsetHeight;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (shown > 0 && natural > 0 && Math.abs(natural - shown) > 1 && !reduce) {
        // The run really did change height: ease to it rather than jump.
        box.style.height = shown + 'px';
        $box.addClass('fc-planner-step3-result--sizing');
        void box.offsetHeight;
        box.style.height = natural + 'px';
        setTimeout(function() {
            if (!_fcStep3Box || _fcStep3Box.box !== box) {
                box.style.height = '';
            }
            $box.removeClass('fc-planner-step3-result--sizing');
        }, 240);
    }
    if (typeof step !== 'undefined' && step === 1 && typeof HELPER !== 'undefined' && typeof HELPER.captureStep3ResultBaseHeight === 'function') {
        HELPER.captureStep3ResultBaseHeight();
    }
}

/** Baseline for Step 3 UPDATE visibility — captured after planner finishes loading saved fence styles. */
var fcPlannerUpdateFenceBaseline = null;

function fcNormalizeStyleSlugForPlannerSnapshot(s) {
    if (s === undefined || s === null || s === '') {
        return '';
    }
    return normalizeFenceStyleSlug(String(s));
}

/**
 * Stable snapshot: section count + chosen style per tab (matches `custom_fence-{i}`).
 */
function fcGetFenceStyleSnapshot() {
    var nRaw = localStorage.getItem('custom_fence-section');
    var n = nRaw === null || nRaw === '' ? NaN : parseInt(nRaw, 10);
    if (!Number.isFinite(n) || n < 1) {
        n = 1;
    }
    try {
        var tabLen = document.querySelectorAll('.fencing-tab').length;
        if (tabLen > 0) {
            n = Math.max(n, tabLen);
        }
    } catch (e) {}

    var styles = [];
    for (var i = 0; i < n; i++) {
        var raw = localStorage.getItem('custom_fence-' + i);
        var tab = raw ? JSON.parse(raw) : [];
        var styleRaw = tab[0] && tab[0].style !== undefined && tab[0].style !== null ? tab[0].style : '';
        styles.push(fcNormalizeStyleSlugForPlannerSnapshot(styleRaw));
    }
    return JSON.stringify({ n: n, styles: styles });
}

function fcCapturePlannerUpdateFenceBaseline() {
    fcPlannerUpdateFenceBaseline = fcGetFenceStyleSnapshot();
}

/**
 * Keep UPDATE column visible; the colour rules are enforced on click now
 * (see fcRefreshPlannerStep4ColorValidation), not by holding the button disabled.
 * Previously hid the column when fence snapshot diverged from baseline, which blocked colour-based enable on tab=2.
 */
function fcSyncPlannerUpdateButtonVisibility() {
    var $btn = $('.fc-btn-update');
    if (!$btn.length) {
        return;
    }
    $btn.closest('.col-lg-auto').removeClass('fc-d-none');
    fcRefreshPlannerStep4ColorValidation();
}

/**
 * The real slide behind a Slick clone, for an option tile that was clicked.
 *
 * `infinite` duplicates every slide, and a tap lands on whichever copy is on screen. On a phone the
 * colour row shows 2.2 of its tiles, so with three colours six of the nine tappable swatches are
 * clones. Every reader of a selection counts originals only - the two below, and
 * fcCollectPlannerColorRowsFromDom() which is what actually stores the colour - so a selection left
 * on a clone read as no selection at all: the swatch looked chosen, nothing was saved, and Step 4
 * answered "Please select a colour". Returns the tile untouched when it is not a clone, or when
 * there is no slider or no slug to match it back by.
 */
function fcResolveSlickOptionOriginal($el) {
    if (!$el || !$el.length || !$el.closest('.slick-cloned').length) {
        return $el;
    }

    var $slider = $el.closest('.slick-slider');
    var slug = $el.attr('data-slug');

    if (!$slider.length || slug === undefined || slug === null || slug === '') {
        return $el;
    }

    var $original = $slider
        .find('.fc-select-post, .fc-select-item')
        .filter(function() {
            return (
                $(this).attr('data-slug') === slug &&
                $(this).closest('.slick-cloned').length === 0
            );
        })
        .first();

    return $original.length ? $original : $el;
}

/**
 * Carry an option tile's selected state onto the clones Slick made of it.
 *
 * The copies are static - Slick never re-syncs them - so selecting the real slide on its own would
 * leave the tile the customer actually tapped looking unselected, with the highlight sitting on a
 * slide that may be scrolled off screen.
 */
function fcSyncSlickOptionCopies($el) {
    if (!$el || !$el.length) {
        return;
    }

    var $slider = $el.closest('.slick-slider');
    var slug = $el.attr('data-slug');

    if (!$slider.length || slug === undefined || slug === null || slug === '') {
        return;
    }

    var selected = $el.hasClass('fc-selected');

    $slider
        .find('.fc-select-post, .fc-select-item')
        .filter(function() {
            return (
                $(this).attr('data-slug') === slug &&
                $(this).closest('.slick-cloned').length > 0
            );
        })
        .toggleClass('fc-selected', selected);
}

/**
 * Each `.fc-color-options` row has a selection in real DOM only (not Slick `infinite` clones).
 * Cloned slides copy `.fc-selected`, so a naive count of `.fc-selected` stays > row count and keeps buttons disabled.
 */
function fcPlannerColorOptionGroupsComplete($scope) {
    var $groups = $scope.find('.fc-color-options');
    if (!$groups.length) {
        return false;
    }
    var complete = true;
    $groups.each(function() {
        var n = $(this)
            .find('.fc-select-item.fc-selected')
            .filter(function() {
                return $(this).closest('.slick-cloned').length === 0;
            }).length;
        if (n < 1) {
            complete = false;
            return false;
        }
    });
    return complete;
}

/**
 * Planner Step 4: mark each colour carousel row so scripts/CSS can find rows without a real selection
 * (ignores Slick infinite clones). Query e.g. `.fc-step-4 [data-fc-planner-has-selection="0"]` or
 * `.fc-planner-color-options-row--unselected`.
 */
function fcSyncPlannerStep4ColorRowMarkers($scope) {
    if (!$scope || !$scope.length) {
        return;
    }
    $scope.find('.fc-color-options').each(function() {
        var $g = $(this);
        var $sel = $g
            .find('.fc-select-item.fc-selected')
            .filter(function() {
                return $(this).closest('.slick-cloned').length === 0;
            })
            .first();
        var n = $sel.length;
        var has = n >= 1;
        var fenceSlug = $g.attr('data-slug') || '';
        var colorTitle = has ? ($sel.attr('data-color-title') || '').trim() : '';
        $g.attr('data-fc-planner-has-selection', has ? '1' : '0');
        if (fenceSlug) {
            $g.attr('data-fc-planner-color-fence', fenceSlug);
        } else {
            $g.removeAttr('data-fc-planner-color-fence');
        }
        var $card = $g.closest('.fc-card');
        if ($card.length) {
            $card.attr('data-fc-planner-has-selection', has ? '1' : '0');
            if (fenceSlug) {
                $card.attr('data-fc-planner-color-fence', fenceSlug);
            } else {
                $card.removeAttr('data-fc-planner-color-fence');
            }
            $card.toggleClass('fc-planner-color-options-row--unselected', !has);

            var $iconSlot = $card.find('.fc-color-options-planner-status-icon');
            var $titleText = $card.find('.fc-color-options-planner-title-text');
            if ($iconSlot.length && $titleText.length) {
                var fenceLabel = ($card.attr('data-fc-planner-fence-title') || '').trim();
                if (!fenceLabel && $titleText.find('strong').length) {
                    fenceLabel = $titleText.find('strong').first().text().trim();
                }

                $iconSlot
                    .removeClass(
                        'fc-color-options-planner-status-icon--good fc-color-options-planner-status-icon--bad'
                    )
                    .empty();
                if (has) {
                    $iconSlot
                        .addClass('fc-color-options-planner-status-icon--good')
                        .append(
                            $('<i>', {
                                class: 'fa-solid fa-check fc-color-options-planner-status-icon__inner',
                                'aria-hidden': 'true'
                            })
                        );
                    fcApplyPlannerSectionTabStatusTooltip(
                        $iconSlot,
                        FC_STEP4_COLOR_STATUS_TOOLTIPS.complete
                    );
                } else {
                    $iconSlot
                        .addClass('fc-color-options-planner-status-icon--bad')
                        .append(
                            $('<i>', {
                                class: 'fa-solid fa-exclamation fc-color-options-planner-status-icon__inner',
                                'aria-hidden': 'true'
                            })
                        );
                    fcApplyPlannerSectionTabStatusTooltip(
                        $iconSlot,
                        FC_STEP4_COLOR_STATUS_TOOLTIPS.incomplete
                    );
                }

                // Separator and trailing value are their own elements, not bare text nodes, so the
                // fence name can lead and the colour read as a value beside it. The separator glyph
                // is drawn in CSS; this element stays empty.
                $titleText.empty();
                if (fenceLabel) {
                    $titleText.append($('<strong>').text(fenceLabel));
                }
                $titleText.append(
                    $('<span>', {
                        class: 'fc-color-options-planner-title-sep',
                        'aria-hidden': 'true'
                    })
                );
                $titleText.append(
                    $('<span>', { class: 'fc-color-options-planner-title-value' }).text(
                        has && colorTitle ? colorTitle : 'Choose a Colour'
                    )
                );
            }
        }
    });
}

/* A disabled UPDATE / Create Project Plan named nothing that was missing - the only clue was the
   small orange chip on a card that may be scrolled off. Both buttons stay live now and answer on
   click, the way Download Your Project Plans does: jQuery Validate's own `label.error` pill is
   raised on the group that is unanswered. */
var FC_STEP4_COLOR_ERROR_MESSAGE = 'Please select a colour.';
var FC_STEP4_NO_SECTIONS_ERROR_MESSAGE = 'Please add a fence section first.';

/** Scope to .fc-step-4 only: #submit-modal lives inside #fc-planning-form and duplicates .fc-color-options. */
function fcPlannerStep4Scope() {
    return $('#fc-planning-form .fc-step-4');
}

function fcClearPlannerStep4ColorValidation($scope) {
    if (!$scope || !$scope.length) {
        return;
    }
    $scope.find('label.error.fc-step4-error').remove();
    $scope.find('.fc-planner-color-options-row--invalid').removeClass('fc-planner-color-options-row--invalid');
}

/**
 * Raise the pill on every colour row still unanswered - and on the empty step, which has no row to
 * hang one off. Returns the element to scroll to, or null when there is nowhere to put a message.
 */
function fcShowPlannerStep4ColorValidation($scope) {
    fcClearPlannerStep4ColorValidation($scope);

    var $groups = $scope.find('.fc-color-options');
    if (!$groups.length) {
        var $wrap = $scope.find('.fc-planner-color-options-wrap').first();
        if (!$wrap.length) {
            return null;
        }
        $wrap.append(
            $('<label>', { class: 'error fc-step4-error fc-step4-error--empty' })
                .text(FC_STEP4_NO_SECTIONS_ERROR_MESSAGE)
        );
        return $wrap;
    }

    var $first = null;
    $groups.each(function() {
        var $g = $(this);
        // Slick `infinite` clones copy .fc-selected, so an unanswered row still counts > 0 unless
        // the clones are dropped first - the filter fcPlannerColorOptionGroupsComplete uses.
        var n = $g
            .find('.fc-select-item.fc-selected')
            .filter(function() {
                return $(this).closest('.slick-cloned').length === 0;
            }).length;
        if (n >= 1) {
            return;
        }
        var $card = $g.closest('.fc-card');
        // On the card body, not the card: the dark header already carries the status chip and the
        // section count, and a pill straddling that corner would land on top of them.
        var $host = $card.length ? $card.find('.fc-card-body').first() : $g;
        if (!$host.length) {
            $host = $g;
        }
        $card.addClass('fc-planner-color-options-row--invalid');
        $host.append(
            $('<label>', { class: 'error fc-step4-error' }).text(FC_STEP4_COLOR_ERROR_MESSAGE)
        );
        if (!$first) {
            $first = $card.length ? $card : $g;
        }
    });
    return $first;
}

/* Step 3's NEXT > Select PLAN OPTIONS used to sit disabled until the section had been calculated,
   which told the customer nothing about why. It stays live now and answers on click, the same way
   Step 4's buttons do - see fcValidatePlannerStep4Colors(). */
var FC_STEP3_NOT_CALCULATED_MESSAGE = 'Please run Calculate first.';

function fcClearPlannerStep3Validation() {
    $('.fc-planner-page').find('label.error.fc-step3-error').remove();
}

/**
 * Gate for NEXT > Select PLAN OPTIONS: the section has to have been calculated, or there are no
 * real measurements behind the plan options being chosen.
 *
 * Not a panel count - the fence draws itself the moment a style is picked, so panels exist well
 * before Calculate has run. calculateValue is the signal, the same one the reset dialog reads to
 * decide whether a section has anything worth warning about.
 */
function fcValidatePlannerStep3Ready() {
    fcClearPlannerStep3Validation();

    var calculated =
        typeof fcSectionIsCalculated === 'function'
            ? fcSectionIsCalculated()
            : $('.fencing-panel-item:visible').length > 0;

    if (calculated) {
        return true;
    }

    var $host = $('.fc-btn-next-step:visible').first().closest('div');
    if (!$host.length) {
        return false; // nowhere to put the message - still block, the section is not ready
    }

    $host.append(
        $('<label>', { class: 'error fc-step3-error' }).text(FC_STEP3_NOT_CALCULATED_MESSAGE)
    );
    $host.scrollTo(300, 110);

    return false;
}

/**
 * Step 4 (tab=2) gate for UPDATE / Create Project Plan. Paints the pills and walks the page to the
 * first offender when something is missing; clears them and returns true when the step is answered.
 */
function fcValidatePlannerStep4Colors() {
    var $scope = fcPlannerStep4Scope();
    if (!$scope.length) {
        return true;
    }
    fcSyncPlannerStep4ColorRowMarkers($scope);

    if ($scope.find('.fc-color-options').length && fcPlannerColorOptionGroupsComplete($scope)) {
        fcClearPlannerStep4ColorValidation($scope);
        return true;
    }

    var $target = fcShowPlannerStep4ColorValidation($scope);
    if ($target && $target.length) {
        $target.scrollTo(300, 110);
    }
    return false;
}

/**
 * Keep the Step 4 markers in step with the colour rows, and retire a pill the moment its row is
 * answered. Only once a message exists - so a first tick never raises one on a customer who has not
 * asked to move on yet, the rule the Anything Else group already follows.
 */
function fcRefreshPlannerStep4ColorValidation() {
    var $scope = fcPlannerStep4Scope();
    fcSyncPlannerStep4ColorRowMarkers($scope);

    if (!$scope.length || !$scope.find('label.error.fc-step4-error').length) {
        return;
    }
    if ($scope.find('.fc-color-options').length && fcPlannerColorOptionGroupsComplete($scope)) {
        fcClearPlannerStep4ColorValidation($scope);
        return;
    }
    fcShowPlannerStep4ColorValidation($scope);
}

/** `custom_fence-{tab}-{style}` payload; tries canonical key then legacy `slat_fence`. */
function readCustomFenceSegment(tab, styleSlug) {
    if (styleSlug === undefined || styleSlug === null || styleSlug === '') {
        return [];
    }
    var canon = normalizeFenceStyleSlug(styleSlug);
    var tryKeys = [canon];
    if (canon === 'slat') {
        tryKeys.push('slat_fence');
    }
    if (canon !== String(styleSlug)) {
        tryKeys.push(String(styleSlug));
    }
    var seen = {};
    for (var k = 0; k < tryKeys.length; k++) {
        var key = tryKeys[k];
        if (seen[key]) continue;
        seen[key] = true;
        var raw = localStorage.getItem('custom_fence-' + tab + '-' + key);
        if (!raw) continue;
        var segment = JSON.parse(raw);
        // Older Slat quotes saved "135 Degree Angle" as a post footing; the Corner field holds the turn now.
        var migrated = canon === 'slat' && typeof SlatFence !== 'undefined' ? SlatFence.migrateLegacyTurnSegment(segment) : null;
        if (migrated) {
            localStorage.setItem('custom_fence-' + tab + '-' + key, JSON.stringify(migrated));
            return migrated;
        }
        return segment;
    }
    return [];
}

/**
 * Step 2 controls for `fieldsByStyle` — includes fields moved into `.fc-step2-height-slot` /
 * `.fc-step2-pair-slot` (e.g. Barr `fence_height`, Slat `max_fence_height`) which are outside
 * `.step-2_field[data-action="change"]`.
 */
function fcCollectStep2FieldsFromDom() {
    var byName = {};
    var $section = $('[data-section="2"]');
    if (!$section.length) {
        return [];
    }

    function upsert(name, value) {
        if (!name) {
            return;
        }
        byName[name] = value !== undefined && value !== null ? String(value) : '';
    }

    $section
        .find(
            '[data-action="change"] .form-control, ' +
                '.fc-step2-height-slot .form-control, ' +
                '.fc-step2-height-slot .fc-max-fence-height-input, ' +
                '.fc-step2-pair-slot .form-control, ' +
                '.fc-step2-slat-select-row .form-control'
        )
        .each(function() {
            if (this.name) {
                upsert(this.name, $(this).val());
            }
        });

    $section
        .find(
            '[data-action="change"] input[type="radio"]:checked, ' +
                '.fc-step2-height-slot input[type="radio"]:checked, ' +
                '.fc-step2-pair-slot input[type="radio"]:checked'
        )
        .each(function() {
            upsert(this.name, this.value);
        });

    var fields = [];
    Object.keys(byName).forEach(function(name) {
        fields.push({ name: name, value: byName[name] });
    });
    return fields;
}

/** Re-apply saved Step 2 values after DOM layout moves / Select2 re-init. */
function fcReapplyStep2SavedFieldValues(tabRow0, slug) {
    if (!tabRow0 || slug === undefined || slug === null || slug === '') {
        return;
    }
    var restored = fcStep2RestoreFieldsForStyle(tabRow0, slug);
    for (var ri = 0; ri < restored.length; ri++) {
        var f = restored[ri];
        if (!f || !f.name) {
            continue;
        }
        if (f.value === undefined || f.value === null || String(f.value) === '') {
            continue;
        }
        if (
            f.name === 'max_fence_height' &&
            typeof SlatFence !== 'undefined' &&
            SlatFence.isSlatLike(slug)
        ) {
            continue;
        }
        var $els = $('[data-section="2"] [name="' + f.name + '"]');
        if (!$els.length) {
            continue;
        }
        if (($els.first().attr('type') || '').toLowerCase() === 'radio') {
            $els.filter('[value="' + f.value + '"]').prop('checked', true);
        } else {
            $els.val(f.value);
            if ($els.is('select') && $els.data('select2')) {
                $els.trigger('change.select2');
            }
        }
    }
}

/**
 * Before switching fence style on the same section: snapshot Step 2 DOM + tab row metrics into
 * `fieldsByStyle`, `measurementByStyle`, `calculateValueByStyle`, etc. for the outgoing slug so
 * `custom_fence-{tab}-{slug}` / tab payloads for the previous style remain intact.
 */
function fcPersistStep2ForOutgoingFenceStyle(tabIdx, slugNorm) {
    if (tabIdx === undefined || tabIdx === null || slugNorm === undefined || slugNorm === null || slugNorm === '') {
        return;
    }
    if (typeof fcIsStep2DomDirty === 'function' && fcIsStep2DomDirty()) {
        return;
    }
    try {
        var raw = localStorage.getItem('custom_fence-' + tabIdx);
        if (!raw) {
            return;
        }
        var tabInfo = JSON.parse(raw);
        if (!tabInfo[0]) {
            return;
        }
        var fields =
            typeof fcCollectStep2FieldsFromDom === 'function'
                ? fcCollectStep2FieldsFromDom()
                : $('[data-section="2"] [data-action="change"] .form-control').serializeArray();
        try {
            if (typeof SlatFence !== 'undefined' && typeof SlatFence.normalizeStep2FieldsBeforeSave === 'function') {
                fields = SlatFence.normalizeStep2FieldsBeforeSave({
                    slug: slugNorm,
                    prevFields:
                        tabInfo[0].fieldsByStyle && tabInfo[0].fieldsByStyle[slugNorm]
                            ? tabInfo[0].fieldsByStyle[slugNorm]
                            : tabInfo[0].fields || [],
                    nextFields: fields,
                    maxHeightEl: document.querySelector('[name="max_fence_height"]')
                });
            }
        } catch (eN) {}
        tabInfo[0].fieldsByStyle = tabInfo[0].fieldsByStyle || {};
        tabInfo[0].fieldsByStyle[slugNorm] = fields;
        tabInfo[0].measurementByStyle = tabInfo[0].measurementByStyle || {};
        var $box = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.measurementBoxNumber : '.measurement-box-number');
        var mbnPersist = $box.val() != null ? String($box.val()) : '';
        if (
            typeof SlatFence !== 'undefined' &&
            SlatFence.isMainSlatSlug(slugNorm) &&
            SlatFence.isGateOnlyPlaceholderMm(mbnPersist)
        ) {
            var fdPersist = {
                slug: slugNorm,
                tab: tabIdx,
                info: readCustomFenceSegment(tabIdx, slugNorm),
                data: typeof fc_data !== 'undefined' ? fc_data[slugNorm] : null,
                tabInfo: tabInfo
            };
            if (SlatFence.shouldLockStep2OverallForStdGateOnly(fdPersist)) {
                var dispPersist = SlatFence.computeSlatGateOnlyStdOverallDisplayMm(fdPersist);
                if (Number.isFinite(dispPersist) && dispPersist > 0) {
                    mbnPersist = String(dispPersist);
                }
            }
        }
        tabInfo[0].measurementByStyle[slugNorm] = {
            val: mbnPersist,
            dataLast: $box.attr('data-last') || '',
            dataPrevGateOnlyMbn: $box.attr('data-prev-gate-only-mbn') || ''
        };
        tabInfo[0].calculateValueByStyle = tabInfo[0].calculateValueByStyle || {};
        if (tabInfo[0].calculateValue !== undefined && tabInfo[0].calculateValue !== null) {
            tabInfo[0].calculateValueByStyle[slugNorm] = tabInfo[0].calculateValue;
        }
        tabInfo[0].isCalculateByStyle = tabInfo[0].isCalculateByStyle || {};
        if (tabInfo[0].isCalculate !== undefined && tabInfo[0].isCalculate !== null) {
            tabInfo[0].isCalculateByStyle[slugNorm] = tabInfo[0].isCalculate;
        }
        tabInfo[0].gateOnlyByStyle = tabInfo[0].gateOnlyByStyle || {};
        tabInfo[0].gateOnlyByStyle[slugNorm] = !!tabInfo[0].gateOnly;
        localStorage.setItem('custom_fence-' + tabIdx, JSON.stringify(tabInfo));

        if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(slugNorm)) {
            var gapPersist = '';
            var sizePersist = '';
            for (var gi = 0; gi < fields.length; gi++) {
                if (fields[gi] && fields[gi].name === 'slat_gap') {
                    gapPersist = fields[gi].value;
                }
                if (fields[gi] && fields[gi].name === 'slat_size') {
                    sizePersist = fields[gi].value;
                }
            }
            var heightPersist = '';
            var mhEl = document.querySelector('[data-section="2"] [name="max_fence_height"]');
            if (mhEl && !mhEl.disabled) {
                heightPersist = (mhEl.value || '').toString().trim();
            }
            if (!heightPersist) {
                for (var hi = 0; hi < fields.length; hi++) {
                    if (fields[hi] && fields[hi].name === 'max_fence_height') {
                        heightPersist = fields[hi].value;
                        break;
                    }
                }
            }
            if (
                !heightPersist &&
                typeof SlatFence.getMaxFenceHeightValForStep2 === 'function'
            ) {
                heightPersist = SlatFence.getMaxFenceHeightValForStep2(tabInfo[0], slugNorm);
            }
            try {
                SlatFence.persistSlatGapFromStep2(tabIdx, slugNorm, gapPersist);
                SlatFence.persistSlatSizeFromStep2(tabIdx, slugNorm, sizePersist);
                SlatFence.persistMaxFenceHeightFromStep2(tabIdx, slugNorm, heightPersist);
            } catch (eGap) {}
        }
    } catch (e) {}
}

/** Slug keys to try when reading/writing per-style Step 2 `fieldsByStyle` (legacy `slat_fence` → `slat`). */
function fcStep2StyleFieldKeys(slugNorm) {
    var canon =
        typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(slugNorm)
            : String(slugNorm || '');
    var keys = [];
    var seen = {};
    function push(k) {
        if (!k || seen[k]) {
            return;
        }
        seen[k] = true;
        keys.push(k);
    }
    push(canon);
    if (canon === 'slat') {
        push('slat_fence');
    }
    if (String(slugNorm) !== canon) {
        push(String(slugNorm));
    }
    return keys;
}

/**
 * When switching Barr → Slat/Infill, remove `max_fence_height` saved for the slat slug if it
 * matches Barr `fence_height` (legacy normalize default or accidental bleed).
 */
function fcStripSlatMaxHeightCopiedFromBarr(tabIdx, prevSlugNorm, newSlugNorm) {
    if (tabIdx === undefined || tabIdx === null) {
        return;
    }
    if (typeof SlatFence === 'undefined' || !SlatFence.isSlatLike(newSlugNorm)) {
        return;
    }
    var prevCanon =
        typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(prevSlugNorm || '')
            : String(prevSlugNorm || '');
    if (prevCanon !== 'barr') {
        return;
    }
    try {
        var raw = localStorage.getItem('custom_fence-' + tabIdx);
        if (!raw) {
            return;
        }
        var tabInfo = JSON.parse(raw);
        var row0 = tabInfo[0];
        if (!row0) {
            return;
        }
        var barrH = fcReadTabRowStep2Field(row0, 'barr', 'fence_height');
        if (!barrH) {
            return;
        }
        var tryKeys = fcStep2StyleFieldKeys(newSlugNorm);
        var changed = false;
        row0.fieldsByStyle = row0.fieldsByStyle || {};
        for (var ki = 0; ki < tryKeys.length; ki++) {
            var key = tryKeys[ki];
            var arr = row0.fieldsByStyle[key];
            if (!Array.isArray(arr) || !arr.length) {
                continue;
            }
            var filtered = arr.filter(function(f) {
                if (f && f.name === 'max_fence_height' && String(f.value) === String(barrH)) {
                    changed = true;
                    return false;
                }
                return true;
            });
            if (filtered.length !== arr.length) {
                row0.fieldsByStyle[key] = filtered;
            }
        }
        if (!changed) {
            return;
        }
        var newCanon =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(newSlugNorm)
                : String(newSlugNorm);
        var activeCanon =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(row0.style || '')
                : String(row0.style || '');
        if (activeCanon === newCanon) {
            row0.fields = fcStep2RestoreFieldsForStyle(row0, newSlugNorm);
        }
        localStorage.setItem('custom_fence-' + tabIdx, JSON.stringify(tabInfo));
        try {
            SlatFence.persistMaxFenceHeightFromStep2(tabIdx, newSlugNorm, '');
        } catch (eP) {}
    } catch (e) {}
}

/** Fields to restore on Step 2 for `slugNorm` (per-style), without bleeding another style's `fields`. */
function fcStep2RestoreFieldsForStyle(tabRow0, slugNorm) {
    if (!tabRow0 || slugNorm === undefined || slugNorm === null || slugNorm === '') {
        return [];
    }
    var tryKeys = fcStep2StyleFieldKeys(slugNorm);
    var fbs = tabRow0.fieldsByStyle;
    if (fbs) {
        for (var ki = 0; ki < tryKeys.length; ki++) {
            var key = tryKeys[ki];
            if (Object.prototype.hasOwnProperty.call(fbs, key)) {
                return Array.isArray(fbs[key]) ? fbs[key] : [];
            }
        }
    }
    if (!fbs && tabRow0.fields && tabRow0.fields.length) {
        var styleCanon =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(tabRow0.style || '')
                : String(tabRow0.style || '');
        for (var sj = 0; sj < tryKeys.length; sj++) {
            if (styleCanon === tryKeys[sj] || tabRow0.style === tryKeys[sj]) {
                if (
                    typeof SlatFence !== 'undefined' &&
                    SlatFence.isSlatLike(slugNorm) &&
                    !tabRow0.fields.some(function(f) {
                        return f && f.name === 'max_fence_height';
                    })
                ) {
                    return [];
                }
                return tabRow0.fields;
            }
        }
    }
    return [];
}

/** Read per-style Step 2 measurement snapshot (`measurementByStyle`) with slug key variants. */
function fcGetStep2MeasurementForStyle(tabRow0, slugNorm) {
    if (!tabRow0 || slugNorm === undefined || slugNorm === null || slugNorm === '') {
        return null;
    }
    var mbs = tabRow0.measurementByStyle;
    if (!mbs || typeof mbs !== 'object') {
        return null;
    }
    var tryKeys = fcStep2StyleFieldKeys(slugNorm);
    for (var ki = 0; ki < tryKeys.length; ki++) {
        var key = tryKeys[ki];
        if (Object.prototype.hasOwnProperty.call(mbs, key)) {
            return mbs[key];
        }
    }
    return null;
}

/** Per-style calculate value fallback when `measurementByStyle` is empty. */
function fcGetStep2CalculateValueForStyle(tabRow0, slugNorm) {
    if (!tabRow0 || slugNorm === undefined || slugNorm === null || slugNorm === '') {
        return null;
    }
    var cvBy = tabRow0.calculateValueByStyle;
    if (cvBy && typeof cvBy === 'object') {
        var tryKeys = fcStep2StyleFieldKeys(slugNorm);
        for (var ki = 0; ki < tryKeys.length; ki++) {
            var key = tryKeys[ki];
            if (Object.prototype.hasOwnProperty.call(cvBy, key)) {
                var v = cvBy[key];
                if (v !== undefined && v !== null && String(v) !== '') {
                    return v;
                }
            }
        }
    }
    var styleCanon =
        typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(tabRow0.style || '')
            : String(tabRow0.style || '');
    for (var sj = 0; sj < fcStep2StyleFieldKeys(slugNorm).length; sj++) {
        if (styleCanon === fcStep2StyleFieldKeys(slugNorm)[sj] && tabRow0.calculateValue != null && tabRow0.calculateValue !== '') {
            return tabRow0.calculateValue;
        }
    }
    return null;
}

/** Overall length (mm) for a section/style from tab row storage (legacy + current shapes). */
function fcReadCalculateValueForStyle(tabRow0, slugNorm) {
    if (!tabRow0) {
        return null;
    }
    var slug =
        slugNorm !== undefined && slugNorm !== null && slugNorm !== ''
            ? typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(slugNorm)
                : String(slugNorm)
            : typeof normalizeFenceStyleSlug === 'function'
              ? normalizeFenceStyleSlug(tabRow0.style || '')
              : String(tabRow0.style || '');

    var m = fcGetStep2MeasurementForStyle(tabRow0, slug);
    if (m && m.val !== undefined && m.val !== null && String(m.val) !== '') {
        var mNum = parseInt(String(m.val).replace(/,/g, ''), 10);
        if (mNum === 9999) {
            var resolved9999 = fcResolveSlatGateOnlyStdOverallForTabRow(tabRow0, slug);
            if (Number.isFinite(resolved9999) && resolved9999 > 0) {
                return resolved9999;
            }
        } else if (Number.isFinite(mNum) && mNum > 0) {
            return mNum;
        }
    }

    var cv = fcGetStep2CalculateValueForStyle(tabRow0, slug);
    if (cv !== undefined && cv !== null && String(cv) !== '') {
        return cv;
    }

    if (tabRow0.mbn !== undefined && tabRow0.mbn !== null && String(tabRow0.mbn).trim() !== '') {
        return tabRow0.mbn;
    }

    if (tabRow0.calculateValue !== undefined && tabRow0.calculateValue !== null && tabRow0.calculateValue !== '') {
        return tabRow0.calculateValue;
    }

    return null;
}

/** Step 2 field from tab row `fields` / `fieldsByStyle` (for calc on project-plan). */
function fcReadTabRowStep2Field(tabRow0, slugNorm, fieldName) {
    if (!tabRow0 || !fieldName) {
        return '';
    }
    var slug =
        slugNorm !== undefined && slugNorm !== null && slugNorm !== ''
            ? slugNorm
            : tabRow0.style || '';
    var restored = fcStep2RestoreFieldsForStyle(tabRow0, slug);
    for (var ri = 0; ri < restored.length; ri++) {
        var f = restored[ri];
        if (f && f.name === fieldName && f.value !== undefined && f.value !== null && String(f.value) !== '') {
            return String(f.value);
        }
    }
    var styleCanon =
        typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(slug)
            : String(slug || '');
    if (
        Array.isArray(tabRow0.fields) &&
        (!styleCanon ||
            styleCanon ===
                (typeof normalizeFenceStyleSlug === 'function'
                    ? normalizeFenceStyleSlug(tabRow0.style || '')
                    : String(tabRow0.style || '')))
    ) {
        for (var fi = 0; fi < tabRow0.fields.length; fi++) {
            var row = tabRow0.fields[fi];
            if (row && row.name === fieldName && row.value !== undefined && row.value !== null && String(row.value) !== '') {
                return String(row.value);
            }
        }
    }
    return '';
}

/** True when a section has enough data to render / submit a plan (legacy quotes used `mbn` only). */
function fcPlannerTabRowHasPlanData(tabRow0, slugNorm) {
    if (!tabRow0) {
        return false;
    }
    var cv = fcReadCalculateValueForStyle(tabRow0, slugNorm);
    var n = parseInt(String(cv != null ? cv : '').replace(/,/g, ''), 10);
    if (Number.isFinite(n) && n > 0 && n !== 9999) {
        return true;
    }
    if (tabRow0.isCalculate === 1 || tabRow0.isCalculate === true) {
        return true;
    }
    var icBy = tabRow0.isCalculateByStyle;
    if (icBy && typeof icBy === 'object' && slugNorm) {
        var keys = fcStep2StyleFieldKeys(slugNorm);
        for (var ki = 0; ki < keys.length; ki++) {
            if (icBy[keys[ki]]) {
                return true;
            }
        }
    }
    return false;
}

function fcHasMeaningfulStep2TabRow(tabRow0) {
    return fcPlannerTabRowHasPlanData(tabRow0, tabRow0 && tabRow0.style);
}

/** Normalize legacy tab row shape after load-quote (`mbn`, `slat_fence`, missing `calculateValue`). */
function fcNormalizePlannerTabRow0(tabRow0) {
    if (!tabRow0 || typeof tabRow0 !== 'object') {
        return tabRow0;
    }
    if (tabRow0.style === 'slat_fence') {
        tabRow0.style = 'slat';
    }
    if (typeof normalizeFenceStyleSlug === 'function' && tabRow0.style) {
        tabRow0.style = normalizeFenceStyleSlug(String(tabRow0.style));
    }
    var slug = tabRow0.style;

    if (
        (tabRow0.calculateValue === undefined || tabRow0.calculateValue === null || tabRow0.calculateValue === '') &&
        tabRow0.mbn !== undefined &&
        tabRow0.mbn !== null &&
        String(tabRow0.mbn).trim() !== ''
    ) {
        var mbnNum = parseInt(String(tabRow0.mbn).replace(/,/g, ''), 10);
        if (mbnNum === 9999 && typeof fcResolveSlatGateOnlyStdOverallForTabRow === 'function') {
            var resolvedNorm = fcResolveSlatGateOnlyStdOverallForTabRow(tabRow0, slug);
            if (Number.isFinite(resolvedNorm) && resolvedNorm > 0) {
                mbnNum = resolvedNorm;
                tabRow0.mbn = resolvedNorm;
            }
        }
        tabRow0.calculateValue = Number.isFinite(mbnNum) ? mbnNum : tabRow0.mbn;
    }

    if (
        (tabRow0.calculateValue === undefined || tabRow0.calculateValue === null || tabRow0.calculateValue === '') &&
        typeof fcReadCalculateValueForStyle === 'function'
    ) {
        var cv = fcReadCalculateValueForStyle(tabRow0, slug);
        if (cv !== undefined && cv !== null && String(cv) !== '') {
            var cvNum = parseInt(String(cv).replace(/,/g, ''), 10);
            tabRow0.calculateValue = Number.isFinite(cvNum) ? cvNum : cv;
        }
    }

    if (tabRow0.calculateValue && !tabRow0.isCalculate) {
        tabRow0.isCalculate = 1;
    }

    if ((!tabRow0.fields || !tabRow0.fields.length) && tabRow0.fieldsByStyle && slug) {
        tabRow0.fields = fcStep2RestoreFieldsForStyle(tabRow0, slug);
    }

    return tabRow0;
}

function fcParsePlannerFenceDataJson(raw) {
    if (raw === undefined || raw === null || raw === '') {
        return [];
    }
    if (Array.isArray(raw)) {
        return raw;
    }
    if (typeof raw !== 'string') {
        return [];
    }
    try {
        var parsed = JSON.parse(raw);
        if (typeof parsed === 'string') {
            parsed = JSON.parse(parsed);
        }
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function fcNormalizePlannerFencePayload(items) {
    if (!Array.isArray(items)) {
        return [];
    }
    items.forEach(function(v) {
        if (!v || !v.form || !v.form[0]) {
            return;
        }
        fcNormalizePlannerTabRow0(v.form[0]);
    });
    return items;
}

function fcPlannerHasPersistedCartItems() {
    try {
        for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (k && k.indexOf('cart_items-') === 0) {
                return true;
            }
        }
    } catch (e) {}
    return false;
}

/** Slat Gate ONLY + STD: resolve stored 9999 / missing OAL to computed display overall (mm). */
function fcResolveSlatGateOnlyStdOverallForTabRow(tabRow0, slugNorm, tabIdx) {
    if (typeof SlatFence === 'undefined' || !SlatFence.isMainSlatSlug(slugNorm)) {
        return null;
    }
    if (tabIdx === undefined || tabIdx === null) {
        tabIdx = $('.fencing-tab.fencing-tab-selected').index();
    }
    if (!fcGetStep2GateOnlyForStyle(tabIdx, slugNorm, tabRow0)) {
        return null;
    }
    var slug = typeof normalizeFenceStyleSlug === 'function' ? normalizeFenceStyleSlug(slugNorm) : slugNorm;
    var info = typeof fc_data !== 'undefined' ? fc_data[slug] : null;
    if (!info) {
        return null;
    }
    var cf =
        typeof readCustomFenceSegment === 'function' ? readCustomFenceSegment(tabIdx, slug) : [];
    if (!Array.isArray(cf)) {
        cf = [];
    }
    var fd = { slug: slug, tab: tabIdx, info: cf, data: info, tabInfo: tabRow0 ? [tabRow0] : [] };
    if (!SlatFence.shouldLockStep2OverallForStdGateOnly(fd)) {
        return null;
    }
    return SlatFence.computeSlatGateOnlyStdOverallDisplayMm(fd);
}

/** Gate ONLY flag for a style (`gateOnlyByStyle` with slug key variants, then segment). */
function fcGetStep2GateOnlyForStyle(tabIdx, slugNorm, tabRow0) {
    var gbs = (tabRow0 && tabRow0.gateOnlyByStyle) || {};
    var tryKeys = fcStep2StyleFieldKeys(slugNorm);
    for (var ki = 0; ki < tryKeys.length; ki++) {
        var key = tryKeys[ki];
        if (Object.prototype.hasOwnProperty.call(gbs, key)) {
            return !!gbs[key];
        }
    }
    var seg = readCustomFenceSegment(tabIdx, slugNorm);
    var segGate = (seg || []).filter(function(r) {
        return r.control_key === 'gate';
    })[0];
    return !!(segGate && segGate.settings && segGate.settings.gateOnly);
}

/** True when `gateOnlyByStyle` has an explicit entry for this style (incl. false). */
function fcStyleHasExplicitGateOnlyFlag(tabRow0, slugNorm) {
    var gbs = (tabRow0 && tabRow0.gateOnlyByStyle) || {};
    var tryKeys =
        typeof fcStep2StyleFieldKeys === 'function'
            ? fcStep2StyleFieldKeys(slugNorm)
            : [slugNorm];
    for (var ki = 0; ki < tryKeys.length; ki++) {
        if (Object.prototype.hasOwnProperty.call(gbs, tryKeys[ki])) {
            return true;
        }
    }
    return false;
}

/** Whether the active planner section is Gate ONLY (segment + tab / Step 2 snapshot). */
function fcIsPlannerGateOnlyActive(fd) {
    if (!fd) {
        return false;
    }
    var gateRows = (fd.info || []).filter(function(item) {
        return item.control_key === 'gate';
    });
    var segGo = !!(gateRows[0] && gateRows[0].settings && gateRows[0].settings.gateOnly);
    var tabGo = false;
    if (fd.tabInfo && fd.tabInfo[0]) {
        tabGo = !!fcGetStep2GateOnlyForStyle(fd.tab, fd.slug, fd.tabInfo[0]);
        // Do not let a stale tab-level flag override an explicit per-style false
        // (e.g. after leaving Slat Gate ONLY for another fence style).
        if (
            !tabGo &&
            fd.tabInfo[0].gateOnly &&
            !fcStyleHasExplicitGateOnlyFlag(fd.tabInfo[0], fd.slug)
        ) {
            tabGo = true;
        }
    }
    return !!(segGo || tabGo);
}

/** Unlock Step 2 Overall Length after leaving Slat Gate ONLY (or any non-locked style). */
function fcUnlockStep2OverallLengthField() {
    var $box = $(
        typeof FENCES !== 'undefined' && FENCES.el
            ? FENCES.el.measurementBoxNumber
            : '.measurement-box-number'
    );
    if (!$box.length) {
        return;
    }
    $box.prop('readonly', false).removeAttr('aria-disabled');
    $box.closest('.fc-input-container').removeClass('fc-measurement-locked-gate-only');
}

/** The standard sheet height a step-up rakes back down to (the drawing's 120px panels). Flat top
 *  and glass pool have no height control, so this is also the height their panel labels print. */
var FC_GLASS_PANEL_HEIGHT_MM = 1200;

/**
 * Draws a step-up (raked) panel to scale: its real width, its tall end at the step-up height,
 * and a rake that drops back to the standard sheet beside it. The sizes go on the side's
 * .raked-panel wrapper as CSS variables that style.css builds the sheet from. Glass pool and
 * flat top both read them; the styles that keep the stock sheet simply never reference them.
 *
 * @return {number} The step-up drop in px (0 when nothing was sized), for the headroom above the row.
 */
function fcSizeGlassRakedPanel($rakedWrap, widthMm, heightMm) {
    var el = $rakedWrap && $rakedWrap[0];
    var scale = (typeof FENCE !== 'undefined' && FENCE.get('item', 'base_margin')) || 0.1;
    var w = parseFloat(widthMm);
    var h = parseFloat(heightMm);
    if (!el || !(w > 0) || !(h > FC_GLASS_PANEL_HEIGHT_MM)) {
        return 0;
    }
    var dropPx = (h - FC_GLASS_PANEL_HEIGHT_MM) * scale;
    el.style.setProperty('--fc-rake-w', (w * scale) + 'px');
    el.style.setProperty('--fc-rake-h', (h * scale) + 'px');
    el.style.setProperty('--fc-rake-drop', dropPx + 'px');
    // Flat top's top rail rakes over 37% of the panel (PoolSafe 1200W: 648 flat, 444 rake, 108 flat), so the
    // rail's lower corners slide back along the rake by this many rail depths; CSS has no sqrt to work it out.
    var slope = dropPx / (w * scale * 0.37);
    el.style.setProperty('--fc-rake-mitre', ((Math.hypot(1, slope) - 1) / slope).toFixed(4));
    return dropPx;
}

/** Read left/right step-up selection from segment storage (side row or legacy add_step_up_panels row). */
function fcResolveStepUpRakedSetting(custom_fence, rakedKey) {
    if (!Array.isArray(custom_fence) || (rakedKey !== 'left_raked' && rakedKey !== 'right_raked')) {
        return null;
    }
    var sideKey = rakedKey === 'left_raked' ? 'left_side' : 'right_side';
    var sideRow = custom_fence.find(function(item) {
        return item && item.control_key === sideKey;
    });
    var fromSide = (sideRow?.settings || []).find(function(row) {
        return row && row.key === rakedKey;
    });
    if (fromSide && fromSide.val !== undefined && fromSide.val !== null && String(fromSide.val).trim() !== '') {
        return fromSide;
    }
    var stepRow = custom_fence.find(function(item) {
        return item && item.control_key === 'add_step_up_panels';
    });
    return (stepRow?.settings || []).find(function(row) {
        return row && row.key === rakedKey;
    }) || null;
}

/** Mirror left/right step-up values into the add_step_up_panels segment for diagram render. */
function fcSyncStepUpPanelsStorageFromSides(fd) {
    fd = fd || (typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null);
    if (!fd || fd.tab === undefined || fd.tab === null || !fd.slug) {
        return;
    }
    var cf = Array.isArray(fd.info) ? fd.info.slice() : [];
    var leftRaked = fcResolveStepUpRakedSetting(cf, 'left_raked');
    var rightRaked = fcResolveStepUpRakedSetting(cf, 'right_raked');
    var settings = [];
    if (leftRaked) {
        settings.push(leftRaked);
    }
    if (rightRaked) {
        settings.push(rightRaked);
    }
    cf = cf.filter(function(item) {
        return item && item.control_key !== 'add_step_up_panels';
    });
    if (settings.length) {
        cf.push({
            id: fd.slug,
            control_key: 'add_step_up_panels',
            settings: settings
        });
    }
    localStorage.setItem('custom_fence-' + fd.tab + '-' + fd.slug, JSON.stringify(cf));
}

/** Persist + redraw after a step-up card is selected in the left/right modal. */
function fcApplyStepUpPanelSelection(rakedKey) {
    if (rakedKey !== 'left_raked' && rakedKey !== 'right_raked') {
        return;
    }
    var fd =
        typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    if (typeof fcSyncStepUpPanelsStorageFromSides === 'function') {
        fcSyncStepUpPanelsStorageFromSides(fd);
    }
    try {
        $('.raked-panel').html('');
        FENCE.call('update_raked_panels', ['left_raked', 'right_raked']);
    } catch (eRaked) {}
    try {
        if (typeof updateOverAllLength === 'function') {
            updateOverAllLength();
        }
    } catch (eOal) {}
    try {
        if (typeof btnCalculate === 'function') {
            btnCalculate();
        }
    } catch (eCalc) {}
    if ($('.js-fencing-modal').length
        && !fcSuppressControlModalCloseOnFcSelectChange
        && !FCModal.keepsOpenOnPick(document.getElementById('fc-control-modal'))) {
        try {
            FCModal.close();
        } catch (eClose) {}
    }
}

/** Whether a modal field config has notes/info content below the options. */
function fcModalFieldHasNotesContent(field) {
    if (!field) {
        return false;
    }
    if (Array.isArray(field.info) && field.info.length) {
        return true;
    }
    var notes = field.notes;
    if (!notes) {
        return false;
    }
    return (
        !!notes.image ||
        !!(notes.title && String(notes.title).trim()) ||
        !!(notes.description && String(notes.description).trim())
    );
}

/** Drop body bottom gap when there is no notes/info section below the options. */
function fcSyncModalAreaBodyMargin($area, field) {
    if (!$area || !$area.length) {
        return;
    }
    var $body = $area.find('.fencing-modal-body').first();
    var $notes = $area.find('.fencing-modal-notes').first();
    var notesHasContent =
        $notes.children().length > 0 &&
        (!!$notes.text().trim() || $notes.find('img, .fc-alert-gray, .fc-selection-details').length > 0);

    if (notesHasContent || fcModalFieldHasNotesContent(field)) {
        if (!$body.hasClass('mb-4') && !$body.hasClass('mb-3')) {
            $body.addClass('mb-4');
        }
        return;
    }

    $body.removeClass('mb-4 mb-3');
}

/** Modal field: left/right "Add Step-Up Panel" block (Glass Pool / Flat Top). */
function fcIsStepUpPanelModalField(field) {
    if (!field) {
        return false;
    }
    if (field.key === 'add_step_up_panels') {
        return true;
    }
    var slug = String(field.slug || '');
    if (slug === 'left_raked' || slug === 'right_raked') {
        return true;
    }
    return String(field.title || '').trim() === 'Add Step-Up Panel';
}

/**
 * Gate ONLY on Glass Pool / Flat Top: omit step-up panel sections from left/right modals.
 * @param {string} fenceSlug
 * @param {Array} fields
 * @param {boolean} [gateOnlyOverride]
 */
function fcFilterModalFieldsForGateOnly(fenceSlug, fields, gateOnlyOverride) {
    if (!Array.isArray(fields)) {
        return fields;
    }
    if ($.inArray(String(fenceSlug || ''), ['glass_pool', 'flat_top']) === -1) {
        return fields;
    }
    var gateOnly =
        typeof gateOnlyOverride === 'boolean'
            ? gateOnlyOverride
            : fcIsPlannerGateOnlyActive(
                  typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null
              );
    if (!gateOnly) {
        return fields;
    }
    return fields.filter(function(field) {
        return !fcIsStepUpPanelModalField(field);
    });
}

/** After switching style (or rebuilding Step 2): apply saved overall length + Gate ONLY for this slug. */
function fcApplyStep2ForIncomingFenceStyle(tabIdx, slugNorm) {
    if (tabIdx === undefined || tabIdx === null || slugNorm === undefined || slugNorm === null || slugNorm === '') {
        return;
    }
    fcRunWithoutStep2DirtyTracking(function() {
    try {
        var raw = localStorage.getItem('custom_fence-' + tabIdx);
        if (!raw) {
            return;
        }
        var tabInfo = JSON.parse(raw);
        if (!tabInfo[0]) {
            return;
        }
        var row0 = tabInfo[0];
        if (typeof fcStripOverMaxOverallLengthFromTabStorage === 'function') {
            fcStripOverMaxOverallLengthFromTabStorage(tabIdx, slugNorm);
            try {
                var rawFresh = localStorage.getItem('custom_fence-' + tabIdx);
                tabInfo = rawFresh ? JSON.parse(rawFresh) : tabInfo;
                row0 = tabInfo[0] || row0;
            } catch (eFresh) {}
        }
        var $box = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.measurementBoxNumber : '.measurement-box-number');
        var m = fcGetStep2MeasurementForStyle(row0, slugNorm);
        var valToShow =
            m && m.val !== undefined && m.val !== null && String(m.val) !== ''
                ? String(m.val)
                : null;
        if (valToShow === null) {
            var cv = fcGetStep2CalculateValueForStyle(row0, slugNorm);
            if (cv !== undefined && cv !== null && String(cv) !== '') {
                valToShow = String(cv);
            }
        }
        if (typeof fcSanitizeOverallLengthRestoreVal === 'function') {
            valToShow = fcSanitizeOverallLengthRestoreVal(valToShow);
            if (!valToShow) {
                valToShow = null;
            }
        }
        if (
            valToShow !== null &&
            typeof SlatFence !== 'undefined' &&
            SlatFence.isMainSlatSlug(slugNorm) &&
            SlatFence.isGateOnlyPlaceholderMm(valToShow)
        ) {
            var resolvedGo = fcResolveSlatGateOnlyStdOverallForTabRow(row0, slugNorm, tabIdx);
            if (Number.isFinite(resolvedGo) && resolvedGo > 0) {
                valToShow = String(resolvedGo);
            }
        }
        if (valToShow !== null) {
            $box.val(valToShow);
            if (m && m.dataLast && !SlatFence.isGateOnlyPlaceholderMm(m.dataLast)) {
                $box.attr('data-last', m.dataLast);
            } else if (Number.isFinite(parseInt(valToShow, 10))) {
                $box.attr('data-last', valToShow);
            } else {
                $box.removeAttr('data-last');
            }
            if (m && m.dataPrevGateOnlyMbn) {
                $box.attr('data-prev-gate-only-mbn', m.dataPrevGateOnlyMbn);
            } else {
                $box.removeAttr('data-prev-gate-only-mbn');
            }
        } else {
            $box.val('');
            $box.removeAttr('data-last');
            $box.removeAttr('data-prev-gate-only-mbn');
        }
        $box.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');
        var wantGo = fcGetStep2GateOnlyForStyle(tabIdx, slugNorm, row0);
        if (typeof updateGateOnly === 'function') {
            updateGateOnly(!!wantGo);
        }
        if (typeof checkGateOnly === 'function') {
            checkGateOnly();
        }
        if (wantGo && typeof SlatFence !== 'undefined' && SlatFence.isMainSlatSlug(slugNorm)) {
            try {
                SlatFence.syncStep2GateOnlyOverallField({
                    slug: slugNorm,
                    tab: tabIdx,
                    info: readCustomFenceSegment(tabIdx, slugNorm),
                    data: typeof fc_data !== 'undefined' ? fc_data[slugNorm] : null,
                    tabInfo: [row0]
                });
            } catch (eSyncGo) {}
        }
    } catch (e) {}
    if (typeof fcMarkStep2Committed === 'function') {
        fcMarkStep2Committed();
    }
    });
}

/** True while Step 2 DOM differs from last Calculate / Enter commit. */
var _fcStep2DomDirty = false;
var _fcStep2SuppressDirty = 0;

function fcIsStep2DomDirty() {
    return !!_fcStep2DomDirty;
}

function fcMarkStep2DomDirty() {
    if (_fcStep2SuppressDirty > 0) {
        return;
    }
    _fcStep2DomDirty = true;
}

function fcMarkStep2Committed() {
    _fcStep2DomDirty = false;
}

/** Run restore / programmatic Step 2 updates without marking the form dirty. */
function fcRunWithoutStep2DirtyTracking(fn) {
    _fcStep2SuppressDirty++;
    try {
        if (typeof fn === 'function') {
            fn();
        }
    } finally {
        _fcStep2SuppressDirty--;
    }
}

/**
 * Persist current Step 2 DOM into `custom_fence-{tab}` (fieldsByStyle, measurement, gate ONLY, slat extras).
 * Skipped while Step 2 has uncommitted edits — use Calculate / Enter to commit first.
 */
function fcPersistStep2Immediate(opts) {
    opts = opts || {};
    if (!$('.fc-planner-page').length) {
        return;
    }
    if (!opts.force && typeof fcIsStep2DomDirty === 'function' && fcIsStep2DomDirty()) {
        return;
    }
    try {
        var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (!fd || !fd.data || fd.tab === undefined || fd.tab === null || !fd.slug) {
            return;
        }
        if (typeof FENCE !== 'undefined' && typeof FENCE.call === 'function') {
            FENCE.call('set_cutom_fence_data', opts);
        }
    } catch (e) {}
}

var _fcStep2PersistTimer = null;

/** Debounced Step 2 save (default 250ms). */
function fcPersistStep2Debounced(delayMs) {
    var delay = delayMs === undefined || delayMs === null ? 250 : delayMs;
    if (_fcStep2PersistTimer) {
        clearTimeout(_fcStep2PersistTimer);
    }
    _fcStep2PersistTimer = setTimeout(function() {
        _fcStep2PersistTimer = null;
        fcPersistStep2Immediate();
    }, delay);
}

/** Full `custom_fence-{tab}-{style}` JSON blob for submit (tries slat / slat_fence key variants). */
function readPlannerSectionSettingsBlob(tabIdx0, styleSlug) {
    if (styleSlug === undefined || styleSlug === null || styleSlug === '') {
        return null;
    }
    var canon = normalizeFenceStyleSlug(styleSlug);
    var tryKeys = [canon];
    if (canon === 'slat') {
        tryKeys.push('slat_fence');
    }
    if (canon !== String(styleSlug)) {
        tryKeys.push(String(styleSlug));
    }
    var seen = {};
    for (var k = 0; k < tryKeys.length; k++) {
        var key = tryKeys[k];
        if (seen[key]) continue;
        seen[key] = true;
        var raw = localStorage.getItem('custom_fence-' + tabIdx0 + '-' + key);
        if (raw) {
            try {
                return JSON.parse(raw);
            } catch (e) {
                return null;
            }
        }
    }
    return null;
}

/**
 * Lists localStorage keys like `custom_fence-0-slat` (per-section style blobs).
 * Used by planner `reloadFencingData` to snapshot segment JSON before PHP session merge overwrites it
 * (post options, sides, gate, etc. all live in these blobs — not only in `custom_fence-{tab}`).
 */
/**
 * Sections emptied by Reset. Deleting a section changes the section count, which reloadFencingData()
 * reads as structure drift and lets local storage win — a reset leaves the count alone, so the
 * session/quote rows for that tab merged straight back in and the fence returned on reload. This is
 * the marker that tells the merge the emptiness was deliberate.
 *
 * Top-level key on purpose: `custom_fence-{n}-…` is the per-style segment namespace, which
 * fcRemoveTabStyleSegments() purges and fcPlannerListCustomFenceSegmentBlobKeys() enumerates.
 */
var FC_PLANNER_CLEARED_SECTIONS_KEY = 'custom_fence-cleared';

function fcPlannerClearedSections() {
    try {
        var raw = localStorage.getItem(FC_PLANNER_CLEARED_SECTIONS_KEY);
        var list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter(function(n) { return Number.isFinite(n); }) : [];
    } catch (e) {
        return [];
    }
}

function fcPlannerWriteClearedSections(list) {
    try {
        if (!list || !list.length) {
            localStorage.removeItem(FC_PLANNER_CLEARED_SECTIONS_KEY);
            return;
        }
        localStorage.setItem(FC_PLANNER_CLEARED_SECTIONS_KEY, JSON.stringify(list));
    } catch (e) {}
}

function fcPlannerMarkSectionCleared(tab) {
    tab = parseInt(tab, 10);
    if (!Number.isFinite(tab) || tab < 0) {
        return;
    }
    var list = fcPlannerClearedSections();
    if (list.indexOf(tab) === -1) {
        list.push(tab);
        fcPlannerWriteClearedSections(list);
    }
}

/**
 * Drop the marker once the tab carries real Step 2 data again — a style pick on its own is not
 * enough, or the very next merge would overwrite the half-built section with the old server row.
 */
function fcPlannerPruneClearedSections() {
    var list = fcPlannerClearedSections();
    if (!list.length) {
        return list;
    }
    var kept = list.filter(function(tab) {
        try {
            var raw = localStorage.getItem('custom_fence-' + tab);
            if (!raw) {
                return true;
            }
            var row = JSON.parse(raw);
            var r0 = row && row[0];
            if (!r0) {
                return true;
            }
            var rebuilt =
                (r0.calculateValue != null && r0.calculateValue !== '') ||
                (typeof fcHasMeaningfulStep2TabRow === 'function' && fcHasMeaningfulStep2TabRow(r0));
            return !rebuilt;
        } catch (e) {
            return true;
        }
    });
    if (kept.length !== list.length) {
        fcPlannerWriteClearedSections(kept);
    }
    return kept;
}

function fcPlannerListCustomFenceSegmentBlobKeys() {
    var keys = [];
    try {
        for (var idx = 0; idx < localStorage.length; idx++) {
            var k = localStorage.key(idx);
            if (!k || !/^custom_fence-\d+-/.test(k)) {
                continue;
            }
            if (/^custom_fence-\d+$/.test(k)) {
                continue;
            }
            keys.push(k);
        }
    } catch (e) {}
    return keys;
}

/**
 * After session `fence_data` is merged into localStorage, restore `control_key: gate` entries from the
 * pre-merge snapshot when the merged blob lost them (gate often exists only locally until submit).
 */
function fcRestorePlannerGateSegmentBlobsAfterSessionMerge(snap, qidFromUrl) {
    if (qidFromUrl || !snap || typeof snap !== 'object') {
        return;
    }
    Object.keys(snap).forEach(function(key) {
        var rawBefore = snap[key];
        if (!rawBefore || typeof rawBefore !== 'string') {
            return;
        }
        var rawAfter = localStorage.getItem(key);
        if (!rawAfter) {
            return;
        }
        var arrBefore;
        var arrAfter;
        try {
            arrBefore = JSON.parse(rawBefore);
            arrAfter = JSON.parse(rawAfter);
        } catch (e) {
            return;
        }
        if (!Array.isArray(arrBefore) || !Array.isArray(arrAfter)) {
            return;
        }
        var gateBefore = arrBefore.filter(function(item) {
            return item && item.control_key === 'gate';
        });
        var gateAfter = arrAfter.filter(function(item) {
            return item && item.control_key === 'gate';
        });

        function gateIsCustom(gateRow) {
            if (!gateRow || !gateRow.settings || !Array.isArray(gateRow.settings.fields)) {
                return false;
            }
            var f = gateRow.settings.fields.find(function(item) {
                return item && item.key === 'use_std';
            });
            return !!(f && (f.val === false || f.val === 'false'));
        }

        // Session merge removed gate entirely — restore from snapshot.
        if (gateBefore.length && !gateAfter.length) {
            var mergedMissing = arrAfter
                .filter(function(item) {
                    return !item || item.control_key !== 'gate';
                })
                .concat(gateBefore);
            try {
                localStorage.setItem(key, JSON.stringify(mergedMissing));
            } catch (e2) {}
            return;
        }

        // Both have gate: PHP session often ships a stale STD gate; prefer local custom gate + width.
        if (gateBefore.length && gateAfter.length && gateIsCustom(gateBefore[0])) {
            var ix = arrAfter.findIndex(function(item) {
                return item && item.control_key === 'gate';
            });
            if (ix !== -1) {
                arrAfter[ix] = gateBefore[0];
                try {
                    localStorage.setItem(key, JSON.stringify(arrAfter));
                } catch (e3) {}
            }
        }
    });
}

/**
 * After session `fence_data` is merged into localStorage, restore each `custom_fence-{tab}-{slug}`
 * value from a pre-merge snapshot. `$_SESSION['fc_data']['fences']` can lag behind local edits
 * (e.g. post options changed in the planner but not yet POSTed via the /submit route). Previously only
 * `custom_fence-{tab}` was restored for tabs with `calculateValue`, so segment blobs were still
 * overwritten and changes disappeared on reload — especially after load-quote + session hydrate.
 */
function fcRestorePlannerSegmentBlobsAfterSessionMerge(snap, qidFromUrl, didFullLocalRestore) {
    if (qidFromUrl || didFullLocalRestore || !snap || typeof snap !== 'object') {
        return;
    }
    Object.keys(snap).forEach(function(key) {
        var raw = snap[key];
        if (raw == null || raw === '') {
            return;
        }
        try {
            localStorage.setItem(key, raw);
        } catch (e) {}
    });
}

//----------------------------------------------------------------------------------

function getSelectedFenceData(slug, itab) {
    var slugRaw = slug ? slug : $('.fencing-style-item.fsi-selected').attr('data-slug'),
        itab = itab ? itab : $('.fencing-tab.fencing-tab-selected').index(),
        slugNorm = normalizeFenceStyleSlug(slugRaw),
        info = readCustomFenceSegment(itab, slugRaw),
        data = fc_data[slugNorm];

    var tabInfo = localStorage.getItem('custom_fence-' + itab),
        tabInfo = tabInfo ? JSON.parse(tabInfo) : [];
    if (tabInfo[0] && tabInfo[0].style === 'slat_fence') {
        tabInfo[0].style = 'slat';
    }

    var modalKey = $(FENCES.el.fencingContainer).attr('data-key'),
        mbn = $(FENCES.el.measurementBoxNumber).val();

    return {
        slug: slugNorm,
        tab: itab,
        info: info,
        data: data,
        mbn: mbn,
        modalKey: modalKey,
        tabInfo: tabInfo
    }
}

//----------------------------------------------------------------------------------

/**
 * Slat Fence: set CSS slat gap based on selected "slat_gap".
 *
 * We render slats using `repeating-linear-gradient` in CSS (see `public/assets/css/frontend/style.css`).
 * This function updates `--fc-slat-gap-px` on the slat fence container so the visible
 * gap matches the selected mm option (scaled to the planner UI).
 */
function getSlatGapMm(custom_fence, info) {
    if (typeof SlatFence === 'undefined') {
        return null;
    }
    return SlatFence.getGapMm(custom_fence, info);
}

function slatGapMmToPx(mm) {
    if (typeof SlatFence === 'undefined') {
        return 1;
    }
    return SlatFence.mmToPx(mm);
}

function getSlatMaxFenceHeightMm() {
    if (typeof SlatFence === 'undefined') {
        return null;
    }
    return SlatFence.getMaxFenceHeightMm();
}

function slatFenceHeightMmToPx(mm) {
    if (typeof SlatFence === 'undefined') {
        return 1;
    }
    return SlatFence.mmToPx(mm);
}

function getSlatSizeMm(custom_fence, fallback = 65) {
    if (typeof SlatFence === 'undefined') {
        return fallback;
    }
    return SlatFence.getSizeMm(custom_fence, fallback);
}

function isSlatFenceLike(target) {
    if (typeof SlatFence === 'undefined') {
        return false;
    }
    const slug = (typeof target === 'string') ? target : target?.slug;
    return SlatFence.isSlatLike(slug);
}

/** Validate planner Step 2 Overall Length against data-min / data-max (and Gate ONLY rules). */
function fcValidateOverallLengthMm(opts) {
    opts = opts || {};
    var box =
        opts.el ||
        (typeof document !== 'undefined' ? document.querySelector('.measurement-box-number') : null);
    if (!box) {
        return { valid: true, val: null, min: null, max: null, message: '' };
    }

    var raw = String(box.value || '')
        .replace(/,/g, '')
        .trim();
    var min = parseInt(box.getAttribute('data-min') || '', 10);
    var max = parseInt(box.getAttribute('data-max') || '', 10);
    var val = parseInt(raw, 10);
    var fcGateOnlyPlaceholderMm = 9999;
    var fdVal = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    // A style's own maximum comes first: main Slat's stated 90 m, and 3 m for one Slat Infill opening.
    var styleMax =
        fdVal && typeof SlatFence !== 'undefined' && typeof SlatFence.getOverallMaxMm === 'function'
            ? SlatFence.getOverallMaxMm(fdVal.slug)
            : NaN;
    if (Number.isFinite(styleMax) && (!Number.isFinite(max) || styleMax < max)) {
        max = styleMax;
    }
    // Slat Gate ONLY + STD: only an empty box takes the gate's length; a typed one is checked like any style's.
    var slatGoEmpty =
        !raw &&
        fdVal &&
        typeof SlatFence !== 'undefined' &&
        SlatFence.shouldLockStep2OverallForStdGateOnly(fdVal);
    var skipMinMaxForGateOnlyPlaceholder = val === fcGateOnlyPlaceholderMm;

    if (slatGoEmpty) {
        var disp =
            typeof SlatFence.computeSlatGateOnlyStdOverallDisplayMm === 'function'
                ? SlatFence.computeSlatGateOnlyStdOverallDisplayMm(fdVal)
                : null;
        if (Number.isFinite(disp) && disp > 0) {
            val = disp;
            raw = String(disp);
        }
    }

    if (!raw) {
        return { valid: false, val: val, min: min, max: max, message: 'Please enter the amount' };
    }
    if (!Number.isFinite(val)) {
        return { valid: false, val: val, min: min, max: max, message: 'Invalid value' };
    }
    if (!skipMinMaxForGateOnlyPlaceholder && Number.isFinite(min) && val < min) {
        return {
            valid: false,
            val: val,
            min: min,
            max: max,
            message: ' Invalid ' + HELPER.number_format(min) + 'mm min'
        };
    }
    if (!skipMinMaxForGateOnlyPlaceholder && Number.isFinite(max) && val > max) {
        return {
            valid: false,
            val: val,
            min: min,
            max: max,
            message: ' Invalid ' + HELPER.number_format(max) + 'mm max'
        };
    }

    return { valid: true, val: val, min: min, max: max, message: '' };
}

/** Read Overall Length min/max from the Step 2 input (data-min / data-max). */
function fcGetOverallLengthMinMaxMm() {
    var box =
        typeof document !== 'undefined' ? document.querySelector('.measurement-box-number') : null;
    if (!box) {
        return { min: null, max: null };
    }
    return {
        min: parseInt(box.getAttribute('data-min') || '', 10),
        max: parseInt(box.getAttribute('data-max') || '', 10)
    };
}

/** True when a stored/display mm value exceeds the configured Overall Length maximum. */
function fcIsOverallLengthValueOverMaxMm(val) {
    var num = parseInt(String(val != null ? val : '').replace(/,/g, ''), 10);
    if (!Number.isFinite(num)) {
        return false;
    }
    var max = fcGetOverallLengthMinMaxMm().max;
    return Number.isFinite(max) && num > max;
}

/** Value safe to restore into Overall Length on reload; over-max becomes empty. */
function fcSanitizeOverallLengthRestoreVal(val) {
    if (val === undefined || val === null || String(val).trim() === '') {
        return '';
    }
    if (fcIsOverallLengthValueOverMaxMm(val)) {
        return '';
    }
    return String(val).trim();
}

/**
 * Remove over-max Overall Length from tab localStorage so reload does not restore it.
 * @returns {boolean} true when storage was updated
 */
function fcStripOverMaxOverallLengthFromTabStorage(tabIdx, slugNorm) {
    if (tabIdx === undefined || tabIdx === null || slugNorm === undefined || slugNorm === null || slugNorm === '') {
        return false;
    }
    try {
        var raw = localStorage.getItem('custom_fence-' + tabIdx);
        if (!raw) {
            return false;
        }
        var tabInfo = JSON.parse(raw);
        var row0 = tabInfo[0];
        if (!row0) {
            return false;
        }

        var changed = false;
        var keys = fcStep2StyleFieldKeys(slugNorm);
        var styleCanon =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(String(slugNorm))
                : String(slugNorm);

        function stripVal(v) {
            if (v === undefined || v === null || String(v).trim() === '') {
                return false;
            }
            if (!fcIsOverallLengthValueOverMaxMm(v)) {
                return false;
            }
            return true;
        }

        if (row0.measurementByStyle && typeof row0.measurementByStyle === 'object') {
            for (var mi = 0; mi < keys.length; mi++) {
                var mk = keys[mi];
                if (!Object.prototype.hasOwnProperty.call(row0.measurementByStyle, mk)) {
                    continue;
                }
                var mRow = row0.measurementByStyle[mk];
                if (mRow && stripVal(mRow.val)) {
                    mRow.val = '';
                    mRow.dataLast = '';
                    mRow.dataPrevGateOnlyMbn = '';
                    changed = true;
                }
            }
        }

        if (row0.calculateValueByStyle && typeof row0.calculateValueByStyle === 'object') {
            for (var ci = 0; ci < keys.length; ci++) {
                var ck = keys[ci];
                if (Object.prototype.hasOwnProperty.call(row0.calculateValueByStyle, ck) && stripVal(row0.calculateValueByStyle[ck])) {
                    delete row0.calculateValueByStyle[ck];
                    changed = true;
                }
            }
        }

        if (row0.isCalculateByStyle && typeof row0.isCalculateByStyle === 'object') {
            for (var ii = 0; ii < keys.length; ii++) {
                var ik = keys[ii];
                if (Object.prototype.hasOwnProperty.call(row0.isCalculateByStyle, ik) && row0.isCalculateByStyle[ik]) {
                    var cv =
                        row0.calculateValueByStyle && row0.calculateValueByStyle[ik] != null
                            ? row0.calculateValueByStyle[ik]
                            : row0.calculateValue;
                    if (stripVal(cv)) {
                        row0.isCalculateByStyle[ik] = false;
                        changed = true;
                    }
                }
            }
        }

        var rowMatchesStyle =
            keys.indexOf(styleCanon) !== -1 ||
            (row0.style && keys.indexOf(String(row0.style)) !== -1);
        if (rowMatchesStyle) {
            if (stripVal(row0.calculateValue)) {
                row0.calculateValue = '';
                row0.isCalculate = false;
                changed = true;
            }
            if (stripVal(row0.mbn)) {
                row0.mbn = '';
                changed = true;
            }
        }

        if (changed) {
            localStorage.setItem('custom_fence-' + tabIdx, JSON.stringify(tabInfo));
        }
        return changed;
    } catch (e) {
        return false;
    }
}

/**
 * Fence diagram horizontal scroll strip (planner Step 3 `.fc-project-plan-hscroll` or legacy).
 * @param {JQuery} [$context]
 * @returns {JQuery}
 */
function fcGetFenceDiagramHScroll$($context) {
    if (typeof HELPER !== 'undefined' && typeof HELPER.getFenceDiagramHScroll$ === 'function') {
        return HELPER.getFenceDiagramHScroll$($context);
    }
    var $visible = $('.fencing-display-result:visible').first();
    if (!$visible.length) {
        return $();
    }
    var $nested = $visible.children('.fc-project-plan-hscroll').first();
    return $nested.length ? $nested : $visible;
}

/** Center a selector inside the fence diagram scroll strip (planner / legacy). */
function fcFenceDiagramScrollCenter(elem, speed) {
    var $scroll = fcGetFenceDiagramHScroll$();
    if ($scroll.length && typeof $scroll.scrollCenter === 'function') {
        $scroll.scrollCenter(elem, speed);
    }
}

/**
 * Center an element in the diagram hscroll after planner Step 3 finishes re-rendering
 * (e.g. gate move triggers `btnCalculate` → deferred `load_fencing_items`).
 */
function fcFenceDiagramScrollCenterAfterRender(elem, speed) {
    var attempts = 0;
    var maxAttempts = 6;

    function tryScroll(isFollowUp) {
        if (!isFollowUp) {
            attempts++;
        }
        var $scroll = fcGetFenceDiagramHScroll$();
        var hasTarget =
            $scroll.length &&
            $scroll.find(elem).filter(':visible').length > 0;
        if (!hasTarget) {
            if (attempts < maxAttempts) {
                requestAnimationFrame(function() {
                    tryScroll(false);
                });
            }
            return;
        }
        fcFenceDiagramScrollCenter(elem, speed);
        if (!isFollowUp) {
            requestAnimationFrame(function() {
                tryScroll(true);
            });
        }
    }

    // Planner diagram build is deferred by two animation frames (`fcRunWithPlannerStep3Skeleton`).
    requestAnimationFrame(function() {
        requestAnimationFrame(function() {
            tryScroll(false);
        });
    });
}

/**
 * Planner Step 3: keep the left end post in view (wide runs are horizontally scrollable).
 * Skipped for Slat Infill — post values are intentionally hidden there.
 */
function fcScrollPlannerStep3ToLeftPost(slug) {
    if (!$('.fc-planner-page').length) {
        return;
    }
    if (typeof SlatFenceInfill !== 'undefined' && SlatFenceInfill.isActive(slug)) {
        return;
    }
    var $scroll = fcGetFenceDiagramHScroll$();
    if (!$scroll.length) {
        return;
    }
    requestAnimationFrame(function() {
        var scrollEl = $scroll[0];
        if (!scrollEl) {
            return;
        }
        scrollEl.scrollLeft = 0;
        var $anchor = $scroll
            .find('.fencing-panel-container .post-left, .fencing-panel-container .panel-post')
            .first();
        if ($anchor.length) {
            var pad = 12;
            var anchorLeft = $anchor[0].offsetLeft;
            // Slat Wall Fix draws its wall left of the end post, in room the run keeps as left padding: keep it in view too.
            var lead = parseFloat(window.getComputedStyle($anchor[0].parentElement).paddingLeft) || 0;
            if (Number.isFinite(anchorLeft)) {
                scrollEl.scrollLeft = Math.max(0, anchorLeft - lead - pad);
            }
        }
    });
}

/**
 * Should this end's Centers tick and value be flagged red (`cp_no-post--*`)?
 *
 * Glass Pool has no end posts at all - every left/right option is a clamp or a gap - so both ends
 * always carry `.no-post`, and the end value came out red even where the side gap was a real
 * dimension to set out to (42mm off a wall, 25mm on an angled clamp). Red reads as "nothing to
 * measure to", so on panel group 'a' keep it for a 0mm side only: the panel-to-panel clamp, where
 * the glass meets with no gap between. Every other group is unchanged - there `.no-post` really is
 * a post the customer removed. Shared with project-plan's `load_center_point()`.
 */
function fcShouldFlagNoPostEnd($fc, side) {
    var $end = $fc.find('.' + side + '-panel-post.no-post');

    if (!$end.length) {
        return false;
    }

    if ($fc.attr('data-group') !== 'a') {
        return true;
    }

    // The side gap the end already carries. Read the strip's FIRST span, not its text: the value
    // sits there alone ("(25)"), while the option slug beside it is its own .sw.cg-top span and
    // carries digits of its own - PTP90 would otherwise read as a 90mm gap. Brackets are optional
    // because the gate pass can leave the label bare. Both the spacing number and the bare
    // .panel-post can wear the side class while only one holds a value, so take the first that
    // does; nothing readable at all leaves the flag on rather than dropping it on an unfamiliar
    // shape.
    var gap = '';

    $end.each(function() {
        if (gap !== '') {
            return;
        }
        var found = /-?\d+/.exec($(this).find('span').first().text());
        if (found) {
            gap = found[0];
        }
    });

    return gap === '' || parseInt(gap, 10) === 0;
}

/**
 * Wraps an end label as `(50)`. Strips existing parens first so repeated sync passes cannot nest
 * them; a blank value stays '' for the hide-post-value `:empty` rule.
 */
function fcFormatCenterPointLabel(value) {
    var text = String(value == null ? '' : value).trim();
    while (text.length > 1 && text.charAt(0) === '(' && text.charAt(text.length - 1) === ')') {
        text = text.slice(1, -1).trim();
    }
    return text === '' ? '' : '(' + text + ')';
}

/**
 * Re-wrap every Centers end marker in a scope. Runs at the tail of each sync pass, not at the
 * write sites - four different sources fill these.
 */
function fcApplyCenterPointParens(scope) {
    var $scope = scope ? $(scope) : $(document);
    if (!$scope.length) {
        return;
    }
    $scope.find('.fc-start-c-p, .fc-end-c-p').each(function() {
        var label = fcFormatCenterPointLabel($(this).text());
        if (label === '') {
            $(this).empty();
            return;
        }
        $(this).text(label);
    });
}

/**
 * Same for the run's two end gaps. Only the strip's own value span is touched - `.cg-top` carries
 * data-cart-value for the BOM.
 */
function fcApplyEndGapParens(scope) {
    var $scope = scope ? $(scope) : $(document);
    if (!$scope.length) {
        return;
    }
    var $containers = $scope.find('.fencing-panel-container').add($scope.filter('.fencing-panel-container'));
    $containers.each(function() {
        // Per container, not per scope: a project plan holds one of these per section.
        var $strips = $(this).find('.fencing-panel-spacing-number');
        if (!$strips.length) {
            return;
        }
        $strips.first().add($strips.last()).each(function() {
            var $value = $(this).children('span').not('.cg-top, .sw, .fs-clamp').first();
            if (!$value.length) {
                return;
            }
            var label = fcFormatCenterPointLabel($value.text());
            if (label === '') {
                $value.empty();
                $(this).removeClass('fc-end-gap-paren');
                return;
            }
            $value.text(label);
            // Marks the strip for the CSS offset that recentres the wider label.
            $(this).addClass('fc-end-gap-paren');
        });
    });
}

/** Both end-label passes, run together at the tail of every sync. */
function fcApplyEndLabelParens(scope) {
    fcApplyCenterPointParens(scope);
    fcApplyEndGapParens(scope);
}

/**
 * Gate hinges and latch for panel-group b (Flat Top, Barr, Slat). Group a builds its own set in
 * z_fence.js, which is why that block is gated on `group == 'a'` - group b drew no hardware at all.
 * Decorative only: no cart keys, no measurement, and pointer-events off so the leaf's own modal
 * click still lands. Hinge side comes from panel-gate-left/right, the same pairing z_fence makes
 * when it sets fc-hinges-left alongside panel-gate-left - hinges screw into the post, so the
 * post side is the hinge side. A double gate hangs off both posts and meets in the middle.
 * `hingeSide` ('left' / 'right', from fcGateHingeSide) is the customer's own Hinge Position and
 * outranks the post side for a single gate.
 */
function fcRenderGateHardware(scope, hingeSide) {
    var $scope = scope ? $(scope) : $(document);
    if (!$scope.length) {
        return;
    }
    var $containers = $scope.find('.fencing-panel-container').add($scope.filter('.fencing-panel-container'));
    $containers.each(function() {
        var $container = $(this);
        if (String($container.attr('data-group') || '') !== 'b') {
            return;
        }
        $container.find('.fc-gate-hw').remove();
        $container.find('.fencing-panel-gate').each(function() {
            var $gate = $(this);
            var isDouble = $gate.find('.double-gate').length > 0;
            var side = hingeSide || ($gate.hasClass('panel-gate-left') ? 'left' : 'right');
            var parts = isDouble
                ? fcGateHardwareHtml('left') + fcGateHardwareHtml('right')
                : fcGateHardwareHtml(side);
            $gate.append('<span class="fc-gate-hw" aria-hidden="true">' + parts + '</span>');
        });
    });
}

/**
 * Group b: the side a single gate's hinges are on, from Gate Options > Hinge Position (asked for
 * Dec 2026: Flat Top, as Glass Pool has it). The saved pick, else the field's default; '' where the
 * style's fence file has no `gate_hinge_side` field, and the gate's own post side stands.
 * Not glass's `gate_hinge_position`: the calculator reads that key as a hinge panel on any style,
 * and a pick stored under it added a panel to a Flat Top run.
 */
function fcGateHingeSide(info, custom_fence) {
    var fieldDef = (info?.settings?.gate?.fields || []).find(function(f) {
        return f && f.slug === 'gate_hinge_side';
    });
    if (!fieldDef) {
        return '';
    }
    var gateRow = (custom_fence || []).filter(function(item) {
        return item && item.control_key === 'gate';
    })[0];
    var stored = (gateRow?.settings?.fields || []).find(function(f) {
        return f && f.key === 'gate_hinge_side';
    });
    var val = String(stored?.val || fcGlassPoolDefaultOptionSlug(fieldDef));
    return val.includes('right') ? 'right' : val.includes('left') ? 'left' : '';
}

/**
 * One leaf's hardware: two hinge knuckles on `side`, latch on the closing edge opposite it.
 * The catalogue is D&D/SafeTech for every group-b style - HIN-HD-ASC (TruClose heavy duty
 * adjustable self-closing) and LAT-MTP (MagnaLatch magnetic top pull), so the latch carries a
 * keeper on the post and sits at the head of the gate rather than mid-height.
 */
function fcGateHardwareHtml(side) {
    var leaf = 'fc-gate-hw__leaf fc-gate-hw__leaf--' + side;
    return (
        '<span class="' + leaf + '">' +
            '<span class="fc-gate-hw__hinge fc-gate-hw__hinge--top"></span>' +
            '<span class="fc-gate-hw__hinge fc-gate-hw__hinge--bot"></span>' +
            '<span class="fc-gate-hw__latch">' +
                '<span class="fc-gate-hw__keeper"></span>' +
            '</span>' +
        '</span>'
    );
}

/** Planner Step 3: the section on screen's gate hardware, hinges on its saved Hinge Position. */
function fcSyncPlannerGateHardware() {
    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    var $fc = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelContainer : '.fencing-panel-container');

    fcRenderGateHardware($fc, fd && fd.data ? fcGateHingeSide(fd.data, fd.info) : '');
}

/**
 * Planner Step 3: first/last panel markers + end post labels (mirrors project-plan `load_center_point`).
 * Not used for Slat Infill.
 */
function fcSyncPlannerStep3PanelEnds(slug) {
    if (!$('.fc-planner-page').length) {
        return;
    }
    if (typeof SlatFenceInfill !== 'undefined' && SlatFenceInfill.isActive(slug)) {
        return;
    }

    var $fc = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelContainer : '.fencing-panel-container');
    if (!$fc.length) {
        return;
    }

    // Raked items count as items here: excluding them put .last-item (and the surviving
    // .fc-last-c-p, since the removal below is driven off this same set) on the last STRAIGHT panel
    // of a right-raked run, so the end post value rendered one panel short of the end.
    var $items = $fc.find('.fencing-panel-item');
    $items.removeClass('first-item last-item');
    if ($items.length) {
        $items.first().addClass('first-item');
        $items.last().addClass('last-item');
    }

    // A raked wrapper is "both ends" only when it is the run's whole content. The old count
    // spanned both wrappers, so a single right-side rake matched it and marked BOTH wrappers
    // first+last - surfacing the right rake's start value mid-run. Mirrors project-plan's
    // load_center_point().
    var $rakedWraps = $fc.find('.raked-panel').has('.raked-panel-container');

    if ($rakedWraps.length === 1 && !$items.not('.fencing-raked-panel').length) {
        $rakedWraps.addClass('first-item last-item');
    } else {
        $rakedWraps.filter('.left_raked-panel').first().addClass('first-item');
        $rakedWraps.filter('.right_raked-panel').first().addClass('last-item');
    }

    $fc.find('.cp_no-post--left').removeClass('cp_no-post--left');
    $fc.find('.cp_no-post--right').removeClass('cp_no-post--right');

    var flagLeftEnd = fcShouldFlagNoPostEnd($fc, 'left');

    if (flagLeftEnd) {
        $fc.find('.fc-center-point').first().addClass('cp_no-post--left');
    }
    if (fcShouldFlagNoPostEnd($fc, 'right')) {
        $fc.find('.fc-center-point').last().addClass('cp_no-post--right');
    }

    // A run of one item (Gate ONLY, a lone panel) carries both Centers lines on that same
    // element, so .fc-last-c-p's opening tick lands exactly on .fc-first-c-p's - and painted
    // its default black over the red no-post tick underneath. Colour it from the end it is
    // actually sitting on. Multi-item runs leave it black: there it marks a real posted junction.
    $fc.find('.cp_no-post--left-dup').removeClass('cp_no-post--left-dup');
    if (flagLeftEnd) {
        var $cpAll = $fc.find('.fc-center-point');
        var $cpFirstItem = $cpAll.first().closest('.fencing-panel-item');
        var $cpLast = $cpAll.last();
        if ($cpFirstItem.length && $cpLast.closest('.fencing-panel-item').is($cpFirstItem)) {
            $cpLast.addClass('cp_no-post--left-dup');
        }
    }

    // No blanket flag on a gate-only run any more, Glass Pool included. The Centers width and the
    // "Centers" label are bare text nodes sharing .fc-center-point, so colouring that element to
    // mark the label reddened the width with it - and the width is a real dimension to build to.
    // Every style is left to the per-end rule instead, which still reddens a genuine 0mm end
    // through fcShouldFlagNoPostEnd().
    $items.not(':last').find('.fc-last-c-p').remove();

    var $spacingNums = $fc.find('.fencing-panel-spacing-number');
    var hidePostValue =
        typeof SlatFence !== 'undefined' && SlatFence.shouldHidePostValue(slug);

    if (hidePostValue) {
        $spacingNums.find('> span:first-child').text('');
        $fc.addClass('fc-hide-post-value');
        $items.each(function() {
            var $panel = $(this);
            if (
                $panel.find('.fc-panel-size').length &&
                typeof ProjectPlan !== 'undefined' &&
                ProjectPlan.fixCentersWidthWithoutEndPost
            ) {
                ProjectPlan.fixCentersWidthWithoutEndPost($panel);
            }
        });
        $fc.find('.fc-start-c-p').empty();
        $fc.find('.fc-end-c-p').empty();
    } else {
        $fc.removeClass('fc-hide-post-value');
        $fc.find('.fc-start-c-p').html($spacingNums.first().find('> span:first-child').html());
        $fc.find('.fc-end-c-p').html($spacingNums.last().find('> span:first-child').html());
    }

    var group = $fc.attr('data-group');
    if (group === 'a') {
        $fc.find('.first-item .fc-start-c-p').html($fc.find('.left-panel-post span:not(.cg-top)').text());
        $fc.find('.last-item .fc-end-c-p').html($fc.find('.right-panel-post span:not(.cg-top)').text());
    } else if (group === 'b') {
        if ($fc.find('.left-panel-post.no-post').length) {
            var $firstPanel = $fc.find('.fencing-panel-item.first-item').first();
            if (
                $firstPanel.length &&
                $firstPanel.find('.fc-panel-size').length &&
                typeof ProjectPlan !== 'undefined' &&
                ProjectPlan.fixCentersWidthWithoutEndPost
            ) {
                ProjectPlan.fixCentersWidthWithoutEndPost($firstPanel);
            }
        }
        if ($fc.find('.right-panel-post.no-post').length) {
            var $lastPanel = $fc.find('.fencing-panel-item.last-item').first();
            if (
                $lastPanel.length &&
                $lastPanel.find('.fc-panel-size').length &&
                typeof ProjectPlan !== 'undefined' &&
                ProjectPlan.fixCentersWidthWithoutEndPost
            ) {
                ProjectPlan.fixCentersWidthWithoutEndPost($lastPanel);
            }
        }
    }

    if (typeof SlatFence !== 'undefined' && SlatFence.isMainSlatSlug(slug)) {
        try {
            SlatFence.syncSlatNoPostEndCenterMarkers($fc[0]);
        } catch (eSlat) {}
    }

    // Last, so it catches whichever of the four fills above actually ran.
    fcApplyEndLabelParens($fc);

    fcSyncPlannerGateHardware();

    fcScrollPlannerStep3ToLeftPost(slug);
}

/**
 * Show / clear Overall Length validation under the field; hide Step 3 when invalid.
 * @returns {{ valid: boolean, message: string }}
 */
function fcApplyOverallLengthValidationUi(opts) {
    opts = opts || {};
    var result = fcValidateOverallLengthMm(opts);
    var box =
        opts.el ||
        (typeof document !== 'undefined' ? document.querySelector('.measurement-box-number') : null);
    if (!box) {
        return result;
    }

    var $msg = $(box).closest('.fc-input-container').find('.fc-input-msg').first();
    if (!result.valid) {
        $msg.addClass('fcim-show').html(result.message || 'Invalid value');
        if (opts.hideStep3 !== false && typeof fcHidePlannerStep3Results === 'function') {
            fcHidePlannerStep3Results();
        }
    } else if (opts.clearMessage !== false) {
        $msg.removeClass('fcim-show').html('');
    }

    return result;
}

function updateStep2MeasurementCopy(target) {
    if (typeof SlatFence === 'undefined') {
        return;
    }
    const slug = (typeof target === 'string') ? target : target?.slug;
    // Every style, not Slat alone: Slat Infill's "Opening Width" wording stayed on the next style shown.
    if (!slug) {
        return;
    }
    SlatFence.applyStep2MeasurementCopy(slug);
}

function applySlatGapPattern(custom_fence, info, container, calc) {
    if (typeof SlatFence === 'undefined') {
        return;
    }
    SlatFence.applyGapPattern(custom_fence, info, container, calc);
}

//----------------------------------------------------------------------------------

/**
 * @deprecated Use fcReindexPlannerStorageAfterSectionDelete.
 */
function refreshLocalStorage(activeSectionIndex, target) {
    if (typeof fcReindexPlannerStorageAfterSectionDelete === 'function') {
        fcReindexPlannerStorageAfterSectionDelete(activeSectionIndex);
    }
}

//----------------------------------------------------------------------------------

var fcIncompleteSectionsPendingStatus = '';

function fcPlannerHasQuoteId() {
    return typeof planner_id !== 'undefined' && planner_id && String(planner_id).trim() !== '';
}

/**
 * Planner page: apply server session / DB snapshot to localStorage (after project-plan edits).
 */
function fcSyncPlannerClientStateFromServer() {
    if (!$('.fc-planner-page').length || !fcPlannerHasQuoteId()) {
        return;
    }

    var projectPlansJson = null;

    if (typeof fc_session_project_plans !== 'undefined' && fc_session_project_plans) {
        projectPlansJson =
            typeof fc_session_project_plans === 'string'
                ? fc_session_project_plans
                : JSON.stringify(fc_session_project_plans);
    } else if (typeof fc_fence_info !== 'undefined' && fc_fence_info && fc_fence_info.project_plans_data) {
        var pp = fc_fence_info.project_plans_data;
        projectPlansJson = typeof pp === 'string' ? pp : JSON.stringify(pp);
    }

    if (projectPlansJson) {
        try {
            localStorage.setItem('project-plans', projectPlansJson);
        } catch (ePp) {}
    }

    if (typeof fc_fence_info !== 'undefined' && fc_fence_info && fc_fence_info.cart_items_data) {
        try {
            var cartItems = JSON.parse(fc_fence_info.cart_items_data || '[]') || [];
            if (cartItems.length && typeof fcHydratePlannerCartItemsLocalStorage === 'function') {
                fcHydratePlannerCartItemsLocalStorage(cartItems, { clearFirst: true });
            }
        } catch (eCart) {}
    }
}

/** Loader line under planner submit (Download plans / proceed with incomplete sections). */
function fcSetPlannerSubmitLoaderMessage() {
    var $cap = $('.li-create small');
    if (!$cap.length) {
        return;
    }
    if (fcPlannerHasQuoteId()) {
        $cap.html('Updating your plan...');
    } else {
        $cap.html('Creating your plan...');
    }
}

function fcFenceSectionIncompleteFromStorage(tid) {
    var form = null;
    try {
        var raw = localStorage.getItem('custom_fence-' + tid);
        form = raw ? JSON.parse(raw) : null;
    } catch (e) {
        form = null;
    }
    return form == null || !form[0]?.calculateValue;
}

function fcGetFirstIncompleteFenceSectionIndex() {
    var first = -1;
    var $tabs =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$()
            : $(FENCES.el.fencingTab);
    $tabs.each(function(i) {
        if (fcFenceSectionIncompleteFromStorage(i)) {
            first = i;
            return false;
        }
    });
    return first;
}

function fcApplyIncompleteSectionTabHighlight() {
    var $tabs =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$()
            : $(FENCES.el.fencingTab);
    $tabs.removeClass('incomplete-section');
    if (typeof fcSyncAllPlannerSectionTabStatuses === 'function') {
        fcSyncAllPlannerSectionTabStatuses();
    }
}

function fcShowIncompleteSectionsModal(status) {
    fcIncompleteSectionsPendingStatus = status || '';
    $('.fc-loader-overlay').hide();
    var el = document.getElementById('fc-incomplete-sections-modal');
    if (!el) {
        return;
    }
    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        bootstrap.Modal.getOrCreateInstance(el).show();
    } else {
        $(el).modal('show');
    }
}

function fcShowPopupAlertModal(title, message) {
    var $pa = $('#popup-alert');
    if (!$pa.length) {
        window.alert(message || title || '');
        return;
    }

    $pa.find('.modal-title').html(title || 'Notice');
    $pa.find('.modal-message').html(message || '');
    $pa.find('.fencing-measurement-box').addClass('d-none');

    var el = document.getElementById('popup-alert');
    if (!el) {
        return;
    }
    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        bootstrap.Modal.getOrCreateInstance(el).show();
    } else {
        $pa.modal('show');
    }
}

function fcBuildLoadQuoteErrorHtml(message) {
    var safeMessage = $('<div>').text(message || '').html();
    return (
        '<div class="fc-load-quote-error__inner">' +
        '<span class="fc-load-quote-error__icon" aria-hidden="true">' +
        '<i class="fa-solid fa-circle-exclamation"></i>' +
        '</span>' +
        '<span class="fc-load-quote-error__text">' +
        safeMessage +
        '</span>' +
        '</div>'
    );
}

function fcClearLoadQuoteModalError() {
    var $modal = $('#load-quote');
    if (!$modal.length) {
        return;
    }
    $modal.find('.fc-load-quote-error').addClass('d-none').empty();
    $modal.find('[name="qid"]').removeClass('is-invalid');
}

function fcShowLoadQuoteModalError(message, attemptedQid) {
    var $modal = $('#load-quote');
    if (!$modal.length) {
        window.alert(message || 'Quote ID could not be loaded.');
        return;
    }

    var $error = $modal.find('.fc-load-quote-error');
    var $input = $modal.find('[name="qid"]');

    if (message) {
        $error.html(fcBuildLoadQuoteErrorHtml(message)).removeClass('d-none');
    } else {
        $error.addClass('d-none').empty();
    }

    if (attemptedQid) {
        $input.val(String(attemptedQid));
    }
    $input.addClass('is-invalid');

    var el = document.getElementById('load-quote');
    if (el && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        bootstrap.Modal.getOrCreateInstance(el).show();
    } else {
        $modal.modal('show');
    }
}

function fcInitLoadQuoteModalFromServer() {
    if (typeof fc_load_quote_failed === 'undefined' || !fc_load_quote_failed) {
        return;
    }

    var message =
        typeof fc_load_quote_error === 'string' && fc_load_quote_error
            ? fc_load_quote_error
            : 'No quote found for that Quote ID. Please check the ID and try again.';
    var attempt =
        typeof fc_load_quote_attempt === 'string' ? fc_load_quote_attempt : '';

    try {
        if (typeof history.replaceState === 'function') {
            var u = new URL(window.location.href);
            if (u.searchParams.has('qid')) {
                u.searchParams.delete('qid');
                u.searchParams.delete('silent');
                var qs = u.searchParams.toString();
                history.replaceState({}, '', u.pathname + (qs ? '?' + qs : '') + u.hash);
            }
        }
    } catch (e) {}

    fcShowLoadQuoteModalError(message, attempt);
}

function fcGoPlannerCompleteIncompleteSections() {
    fcApplyIncompleteSectionTabHighlight();
    $('.fc-section-step').hide();
    $('[data-tab="1"]').show();
    HELPER.tabContainerScroll();
    $('html').scrollTo(100, 0);

    var firstIncomplete = fcGetFirstIncompleteFenceSectionIndex();
    if (firstIncomplete < 0) {
        return;
    }
    var $targetTab =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$().eq(firstIncomplete)
            : $(FENCES.el.fencingTab).eq(firstIncomplete);
    if (!$targetTab.length) {
        return;
    }
    // Match Planner.reload_fence_items: defer so layout/step 1 is visible, then run fencingTab()
    // (load style from localStorage, .fsi-selected + click, step 3 / fence UI).
    setTimeout(function() {
        $targetTab.trigger('click');
        if (typeof window.fcRefreshFencingStylesSlick === 'function') {
            requestAnimationFrame(function() {
                window.fcRefreshFencingStylesSlick();
            });
        }
    }, 100);
}

/**
 * Reliable fence section count from localStorage. Heals custom_fence-section when it
 * drifts from actual custom_fence-0..n-1 keys (e.g. after incomplete-section compaction + cart init).
 *
 * Only ever grows the persisted count to match storage, never shrinks it: a freshly
 * added trailing section is a tab with no saved fields yet (no custom_fence-{n-1} row),
 * which is normal mid-entry state, not drift — shrinking here would silently orphan that
 * section (it previously did, when this was called mid-calculation from the Slat BOM's
 * cross-section pooling before the last-added section had saved anything).
 */
function fcGetPersistedFenceSectionCount() {
    var raw = localStorage.getItem('custom_fence-section');
    var n = raw === null || raw === '' ? NaN : parseInt(raw, 10);

    var count = 0;
    for (var i = 0; i < 64; i++) {
        if (localStorage.getItem('custom_fence-' + i) != null) {
            count = i + 1;
        } else {
            break;
        }
    }

    if (Number.isFinite(n) && n >= 1) {
        if (count > n) {
            localStorage.setItem('custom_fence-section', String(count));
            return count;
        }
        return n;
    }

    if (count >= 1) {
        localStorage.setItem('custom_fence-section', String(count));
        return count;
    }
    return 0;
}

//----------------------------------------------------------------------------------

function fcGatherFenceSectionStorageSnapshot(oldIdx0) {
    var raw = {};
    var cfPrefix = 'custom_fence-' + oldIdx0;
    var cartPrefix = 'cart_items-' + (oldIdx0 + 1);
    var keys = [];
    for (var ki = 0; ki < localStorage.length; ki++) {
        keys.push(localStorage.key(ki));
    }
    keys.forEach(function(key) {
        if (!key) {
            return;
        }
        if (key === cfPrefix || key.indexOf(cfPrefix + '-') === 0) {
            raw[key] = localStorage.getItem(key);
        } else if (key === cartPrefix || key.indexOf(cartPrefix + '-') === 0) {
            raw[key] = localStorage.getItem(key);
        }
    });
    return raw;
}

function fcRemapFenceStorageKey(key, oldIdx0, newIdx0) {
    var cfOld = 'custom_fence-' + oldIdx0;
    var cfNew = 'custom_fence-' + newIdx0;
    if (key === cfOld) {
        return cfNew;
    }
    if (key.indexOf(cfOld + '-') === 0) {
        return cfNew + key.slice(cfOld.length);
    }
    var cartOld = 'cart_items-' + (oldIdx0 + 1);
    var cartNew = 'cart_items-' + (newIdx0 + 1);
    if (key === cartOld) {
        return cartNew;
    }
    if (key.indexOf(cartOld + '-') === 0) {
        return cartNew + key.slice(cartOld.length);
    }
    return key;
}

function fcApplyFenceSectionSnapshotAtNewIndex(snapshotKeyVals, oldIdx0, newIdx0) {
    Object.keys(snapshotKeyVals).forEach(function(oldKey) {
        var newKey = fcRemapFenceStorageKey(oldKey, oldIdx0, newIdx0);
        var val = snapshotKeyVals[oldKey];
        if (newKey === 'custom_fence-' + newIdx0 && val) {
            try {
                var parsed = JSON.parse(val);
                if (parsed && parsed[0]) {
                    parsed[0].tab = newIdx0;
                    val = JSON.stringify(parsed);
                }
            } catch (e) {}
        }
        localStorage.setItem(newKey, val);
    });
}

function fcStripNumericCustomFenceAndCartLocalStorage() {
    var keys = [];
    for (var ri = 0; ri < localStorage.length; ri++) {
        keys.push(localStorage.key(ri));
    }
    keys.forEach(function(key) {
        if (!key) {
            return;
        }
        if (/^custom_fence-\d+/.test(key) || /^cart_items-\d+/.test(key)) {
            localStorage.removeItem(key);
        }
    });
}

function fcReorderProjectPlansColorForSectionCompaction(keepOldIndices) {
    try {
        var raw = localStorage.getItem('project-plans');
        if (!raw) {
            return;
        }
        var project_plans = JSON.parse(raw);
        if (!project_plans || !Array.isArray(project_plans.color)) {
            return;
        }
        var oldColors = project_plans.color;
        project_plans.color = keepOldIndices
            .map(function(oldI) {
                var row = oldColors[oldI];
                if (
                    !row ||
                    row.fence == null ||
                    row.color == null ||
                    String(row.fence) === '' ||
                    String(row.color) === ''
                ) {
                    return null;
                }
                var fenceSlug = String(row.fence);
                if (typeof normalizeFenceStyleSlug === 'function') {
                    fenceSlug = normalizeFenceStyleSlug(fenceSlug);
                }
                return { fence: fenceSlug, color: row.color };
            })
            .filter(Boolean);
        localStorage.setItem('project-plans', JSON.stringify(project_plans));
    } catch (e) {}
}

/**
 * Fence section tabs in the planner strip only (matches `HELPER.getFenceSectionTabCount` scope).
 */
function fcGetPlannerSectionTabs$() {
    var $area = $('.fc-planner-page').find(FENCES.el.tabArea).first();
    if (!$area.length) {
        $area = $(FENCES.el.tabArea).first();
    }
    return $area.children('.fencing-tab');
}

/**
 * Switch to Section 1 before leaving Section Details (e.g. NEXT → Plan Options).
 * Runs `onReady` immediately when Section 1 is already active.
 *
 * @param {Function} onReady
 */
function fcPlannerActivateSectionOneThen(onReady) {
    if (typeof onReady !== 'function') {
        return;
    }
    if (!$('.fc-planner-page').length) {
        onReady();
        return;
    }
    var $tabs =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$()
            : $('.fc-planner-page .fencing-tab');
    if (!$tabs.length) {
        onReady();
        return;
    }
    var $section1 = $tabs.filter('.fc-section-1').first();
    if (!$section1.length) {
        $section1 = $tabs.first();
    }
    if ($section1.hasClass('fencing-tab-selected')) {
        onReady();
        return;
    }
    $section1.trigger('click');
    setTimeout(onReady, 100);
}

/**
 * How many section indices (0..n-1) to evaluate when dropping incomplete rows.
 * Uses counter, persisted count, DOM tabs, and highest custom_fence-{n} base key so stale
 * `custom_fence-section` cannot skip trailing sections.
 */
function fcGetFenceSectionCompactionSlotCount() {
    var domCount = 0;
    if (typeof HELPER !== 'undefined' && typeof HELPER.getFenceSectionTabCount === 'function') {
        domCount = HELPER.getFenceSectionTabCount();
    } else if (typeof fcGetPlannerSectionTabs$ === 'function') {
        domCount = fcGetPlannerSectionTabs$().length;
    } else if (typeof $ !== 'undefined' && FENCES && FENCES.el && FENCES.el.fencingTab) {
        domCount = $(FENCES.el.fencingTab).length;
    }
    var storedRaw = localStorage.getItem('custom_fence-section');
    var storedCount = parseInt(storedRaw, 10);
    var fromCounter = Number.isFinite(storedCount) && storedCount > 0 ? storedCount : 0;
    var fromPersist =
        typeof fcGetPersistedFenceSectionCount === 'function' ? fcGetPersistedFenceSectionCount() : 0;
    var maxBaseIdx = -1;
    try {
        for (var ki = 0; ki < localStorage.length; ki++) {
            var key = localStorage.key(ki);
            if (!key) {
                continue;
            }
            var m = /^custom_fence-(\d+)$/.exec(key);
            if (m) {
                var ix = parseInt(m[1], 10);
                if (ix > maxBaseIdx) {
                    maxBaseIdx = ix;
                }
            }
        }
    } catch (e) {}
    var fromKeys = maxBaseIdx >= 0 ? maxBaseIdx + 1 : 0;
    return Math.max(fromCounter, fromPersist, domCount, fromKeys, 1);
}

function fcRebuildFencingTabsAfterCompaction(newCount, onReady) {
    var $area = $('.fc-planner-page').find(FENCES.el.tabArea).first();
    if (!$area.length) {
        $area = $(FENCES.el.tabArea).first();
    }
    $area.empty();
    for (var i = 1; i <= newCount; i++) {
        var index = i - 1;
        var sectionTab =
            '<div class="fencing-tab fencing-tab-selected fc-section-' +
            i +
            '">' +
            '<div class="fencing-tab-name">' +
            fcPlannerSectionTabStatusHtml() +
            '<span class="ftm-title">SECTION</span> <span class="fencing-tab-number">' +
            i +
            '</span>' +
            '<div class="ftm-fence-style" hidden></div>' +
            '<div class="ftm-measurement"></div>' +
            '</div>' +
            '</div>';
        $area.append(sectionTab);
        $area.children('.fencing-tab').removeClass('fencing-tab-selected');
        $area.children('.fencing-tab').last().addClass('fencing-tab-selected');
        var custom_fence_tabs = localStorage.getItem('custom_fence-' + index);
        var data_tabs = [];
        if (custom_fence_tabs) {
            try {
                data_tabs = JSON.parse(custom_fence_tabs);
            } catch (e) {
                data_tabs = [];
            }
        }
        var mesurement = data_tabs[0]?.calculateValue
            ? parseInt(data_tabs[0].calculateValue, 10).toLocaleString() + ' ' + FENCES.defaultValues.unit
            : '';
        $area.find('.fencing-tab.fencing-tab-selected').first().find('.ftm-measurement').html(mesurement);
        if (typeof fcSyncPlannerTabFenceStyle === 'function') {
            fcSyncPlannerTabFenceStyle($area.find('.fencing-tab.fencing-tab-selected').first(), index);
        }
        $(FENCES.el.jsFcFormStep).hide();
    }
    HELPER.hideDeleteSectionBtn();
    HELPER.tabContainerScroll();
    HELPER.refreshSectionTabIndex();
    setTimeout(function() {
        var $first = $area.children('.fencing-tab').first();
        if ($first.length) {
            $first.trigger('click');
        }
        if (typeof window.fcRefreshFencingStylesSlick === 'function') {
            requestAnimationFrame(function() {
                window.fcRefreshFencingStylesSlick();
            });
        }
        if (typeof window.fcRefreshColorOptionsSlick === 'function') {
            requestAnimationFrame(function() {
                window.fcRefreshColorOptionsSlick();
            });
        }
        try {
            if (typeof fcCapturePlannerUpdateFenceBaseline === 'function') {
                fcCapturePlannerUpdateFenceBaseline();
            }
            if (typeof fcSyncPlannerUpdateButtonVisibility === 'function') {
                fcSyncPlannerUpdateButtonVisibility();
            }
        } catch (err) {}
        setTimeout(function() {
            if (typeof onReady === 'function') {
                onReady();
            }
        }, 200);
    }, 100);
    if (typeof fcSyncAllPlannerSectionTabStatuses === 'function') {
        fcSyncAllPlannerSectionTabStatuses();
    }
}

/**
 * Remove incomplete (empty / not calculated) sections, reindex storage and tabs.
 * Used when user chooses "Proceed to project plan" on the incomplete-sections modal.
 * @param {function(boolean):void} [done] — called with true when ready to continue submit, false if aborted
 */
function fcCompactFencePlannerRemoveIncompleteSections(done) {
    var finishOk = function() {
        if (typeof done === 'function') {
            done(true);
        }
    };
    var finishAbort = function() {
        if (typeof done === 'function') {
            done(false);
        }
    };

    var sectionCount = fcGetFenceSectionCompactionSlotCount();

    var keepOldIndices = [];
    for (var i = 0; i < sectionCount; i++) {
        if (!fcFenceSectionIncompleteFromStorage(i)) {
            keepOldIndices.push(i);
        }
    }

    if (keepOldIndices.length === sectionCount) {
        finishOk();
        return;
    }

    if (keepOldIndices.length === 0) {
        $('.fc-loader-overlay').hide();
        window.alert(
            'There are no completed sections to save. Run Calculate on at least one fence section, then try again.'
        );
        finishAbort();
        return;
    }

    var snapshots = [];
    for (var s = 0; s < keepOldIndices.length; s++) {
        snapshots.push(fcGatherFenceSectionStorageSnapshot(keepOldIndices[s]));
    }

    fcStripNumericCustomFenceAndCartLocalStorage();

    for (var n = 0; n < keepOldIndices.length; n++) {
        fcApplyFenceSectionSnapshotAtNewIndex(snapshots[n], keepOldIndices[n], n);
    }

    localStorage.setItem('custom_fence-section', String(keepOldIndices.length));

    fcReorderProjectPlansColorForSectionCompaction(keepOldIndices);

    fcRebuildFencingTabsAfterCompaction(keepOldIndices.length, finishOk);
}

/**
 * Rebuild cart_items-* from the live fence DOM one section at a time.
 * A tight synchronous loop fails: tab switches + fence renders are async, so cart rows were empty on project-plan.
 */
/**
 * Rebuild cart BOM for one planner / project-plan section (rows × panels for slat).
 */
function fcRefreshPlannerCartForTab(tabIdx) {
    if (typeof FENCES === 'undefined' || !FENCES.cartItems || typeof FENCES.cartItems.init !== 'function') {
        return;
    }
    tabIdx = parseInt(tabIdx, 10);
    if (!Number.isFinite(tabIdx) || tabIdx < 0) {
        return;
    }
    try {
        FENCES.cartItems.init(tabIdx, { skipTabClick: true });
    } catch (e) {}
}

/**
 * Rebuild every section cart in localStorage (sync, no tab-click delay).
 */
function fcRebuildAllPlannerCarts(sectionCount) {
    var n = parseInt(sectionCount, 10);
    if (!Number.isFinite(n) || n < 1) {
        return;
    }
    for (var i = 0; i < n; i++) {
        fcRefreshPlannerCartForTab(i);
    }
}

/**
 * Call `done` once the planner's fence diagram is actually showing section `tabIdx`.
 *
 * Switching tabs re-renders through fcRunWithPlannerStep3Skeleton, which defers the render behind
 * two animation frames, so a caller that clicks a tab and reads the diagram in the same task counts
 * whichever section is still on screen. `data-fc-section` is stamped by the renderer (see
 * FENCE.load_fencing_items), and the cart-node count has to hold still for one frame after that
 * before the diagram is read.
 *
 * Polls on requestAnimationFrame deliberately — that is the same clock the render is waiting on, so
 * this cannot outrun it — with a wall-clock backstop for the backgrounded tab, where no frame ever
 * arrives and the rebuild has to finish anyway rather than wait for the user to come back.
 */
function fcWhenPlannerSectionRendered(tabIdx, done) {
    if (typeof done !== 'function') {
        return;
    }
    if (typeof requestAnimationFrame !== 'function') {
        done();
        return;
    }

    // Head-room, not an expected wait: the render itself is two frames.
    var framesLeft = 90;
    var lastCount = -1;
    var finished = false;

    function finish() {
        if (finished) {
            return;
        }
        finished = true;
        done();
    }

    // Frames stop arriving entirely in a backgrounded tab, and so does the render — but the rebuild
    // must still finish rather than hang until the user comes back, so fall through on the clock.
    setTimeout(finish, 2000);

    function poll() {
        if (finished) {
            return;
        }

        var container =
            document.querySelector('.fc-planner-page .fencing-panel-container') ||
            document.querySelector('.fencing-panel-container');

        if (!container) {
            finish();
            return;
        }

        var stamped = parseInt(container.getAttribute('data-fc-section'), 10);
        var count = container.querySelectorAll('[data-cart-key]').length;
        var settled = stamped === tabIdx && count === lastCount;
        lastCount = count;

        if (settled || --framesLeft <= 0) {
            finish();
            return;
        }
        requestAnimationFrame(poll);
    }

    requestAnimationFrame(poll);
}

function fcRebuildPlannerCartSequential(sectionCount, onDone) {
    // Clicks through every section tab and renders each one. None of those renders is a user
    // gesture, so no clamp gap dialog may come out of them — least of all over the submit
    // loader, for a section that is not on screen.
    if (typeof GlassPool !== 'undefined' && GlassPool.clampPromptState) {
        GlassPool.clampPromptState.armed = false;
    }
    removeItemStorageWith('cart_items-');
    if (!sectionCount || sectionCount < 1) {
        if (typeof onDone === 'function') {
            onDone();
        }
        return;
    }
    var idx = 0;

    function finishStep() {
        try {
            FENCES.cartItems.init(idx, {
                skipTabClick: true,
                scopeRoot: FENCES.cartItems.getProcessScopeRoot(idx)
            });
        } catch (e) {}
        idx++;
        setTimeout(step, 0);
    }

    // Which page we are on, NOT whether `#pp-{idx}` exists: the planner's single live diagram is
    // itself `<div id="pp-0">` (planner/step-3.php), so probing for `#pp-0` matched on the planner
    // too and section 0 was rebuilt without ever switching to it — it was billed with whatever
    // section happened to be on screen. Only the project plan renders every `#pp-{n}` at once.
    var onPlanner = !!document.querySelector('.fc-planner-page');

    function step() {
        if (idx >= sectionCount) {
            if (typeof onDone === 'function') {
                onDone();
            }
            return;
        }

        if (!onPlanner) {
            // Project plan: every section is already in the DOM, so there is nothing to wait for.
            try {
                FENCES.cartItems.init(idx, {
                    skipTabClick: true,
                    scopeRoot: document.querySelector('#pp-' + idx)
                });
            } catch (e) {}
            idx++;
            setTimeout(step, 0);
            return;
        }

        // Planner: one section on screen at a time. Click the tab, then wait for that section's
        // diagram to render before counting it — reading straight after the click billed the
        // section with whatever was still displayed.
        try {
            $('.fc-section-' + (idx + 1)).click();
        } catch (e) {}
        fcWhenPlannerSectionRendered(idx, finishStep);
    }

    step();
}

/**
 * Project plan: refresh $_SESSION['fc_cart'] from recomputed localStorage cart_items.
 */
function fcSyncProjectPlanSessionCart(onDone) {
    if (typeof getCartItemStorage !== 'function') {
        if (typeof onDone === 'function') {
            onDone(false);
        }
        return;
    }
    var cart_items = getCartItemStorage();
    if (!cart_items || !cart_items.length) {
        if (typeof onDone === 'function') {
            onDone(false);
        }
        return;
    }

    var formData = new FormData();
    formData.set('action', 'rebuild_cart_from_plans');
    formData.set('cart_items', JSON.stringify(cart_items));

    try {
        var colors = null;
        if (typeof fcCollectPlannerColorRowsFromDom === 'function') {
            colors = fcCollectPlannerColorRowsFromDom();
        }
        if (!Array.isArray(colors) || !colors.length) {
            var project_plans = JSON.parse(localStorage.getItem('project-plans') || '{}') || {};
            if (Array.isArray(project_plans.color)) {
                colors = project_plans.color;
            }
        }
        if (Array.isArray(colors) && colors.length) {
            formData.set('color', JSON.stringify(colors));
        }
        var projectPlansRaw = localStorage.getItem('project-plans');
        if (projectPlansRaw) {
            formData.set('project_plans', projectPlansRaw);
        }
    } catch (eColor) {}

    var checkoutUrl =
        typeof base_url === 'function'
            ? base_url('checkout')
            : 'checkout';

    fetch(checkoutUrl, { method: 'POST', body: formData, credentials: 'same-origin' })
        .then(function(res) {
            return res.text();
        })
        .then(function(html) {
            if (html && typeof $ !== 'undefined') {
                var $table = $('.fc-table-items');
                if ($table.length) {
                    $table.html(html);
                }
            }
            if (typeof onDone === 'function') {
                onDone(true);
            }
        })
        .catch(function() {
            if (typeof onDone === 'function') {
                onDone(false);
            }
        });
}

//----------------------------------------------------------------------------------

var fcPlannerSubmitInFlight = false;

/**
 * Read the saved quote id back from /submit ("SUCCESS:<planner_id>").
 */
function fcParseSavedPlannerId(response) {
    if (typeof response !== 'string') {
        return '';
    }
    var parts = response.trim().split(':');
    return parts.length > 1 ? parts[1].trim() : '';
}

function submit_fence_planner(status = '', options) {
    options = options || {};
    var forceProceed = options.forceProceed === true;

    function runSubmitBody() {
        var set_fc_data = [];
        var incompleteSection = 0;
        var formStyle = '';

        var $submitTabs =
            typeof fcGetPlannerSectionTabs$ === 'function'
                ? fcGetPlannerSectionTabs$()
                : $('.fc-planner-page').find(FENCES.el.tabArea).first().children('.fencing-tab');
        if (!$submitTabs.length) {
            $submitTabs = $('.fencing-tab');
        }

        $submitTabs.each(function(tid) {
            var raw = localStorage.getItem('custom_fence-' + tid);
            var form = null;
            if (raw) {
                try {
                    form = JSON.parse(raw);
                } catch (e) {
                    form = null;
                }
            }
            var settings = null;

            if (form != null) {

                settings = readPlannerSectionSettingsBlob(tid, form[0]?.style);
                if (!formStyle && form[0]?.style) {
                    formStyle = form[0].style;
                }

                form[0].style = form[0]?.style;
                var tabIdx =
                    typeof form[0]?.tab === 'number' && Number.isFinite(form[0].tab) ? form[0].tab : tid;
                form[0].tab = tabIdx + 1;

                set_fc_data.push({
                    'form': form,
                    'settings': settings
                });

                var rowComplete =
                    typeof fcPlannerTabRowHasPlanData === 'function'
                        ? fcPlannerTabRowHasPlanData(form[0], form[0]?.style)
                        : !!form[0]?.calculateValue;
                if (!rowComplete) {
                    incompleteSection += 1;
                }

            } else {
                incompleteSection += 1;
            }

        });

        if (incompleteSection > 0) {
            $('.fc-loader-overlay').hide();
            if (forceProceed) {
                window.alert(
                    'Could not prepare your plan: some sections are still incomplete after cleanup. Please run Calculate on each section you want to keep.'
                );
            } else {
                fcShowIncompleteSectionsModal(status);
            }
            return false;
        }

        var items = typeof fcGetPersistedFenceSectionCount === 'function'
            ? fcGetPersistedFenceSectionCount()
            : parseInt(localStorage.getItem('custom_fence-section'), 10);
        if (!Number.isFinite(items) || items < 1) {
            items = 1;
        }

        function afterCartReady() {
            var domColors = [];
            if ($('.fc-planner-page').length && $('#fc-planning-form .fc-step-4 .fc-color-options').length) {
                domColors = fcCollectPlannerColorRowsFromDom();
                updateOrCreateObjectInLocalStorage('project-plans', { color: domColors });
            } else if (typeof fcCollectPlannerColorRowsFromDom === 'function') {
                domColors = fcCollectPlannerColorRowsFromDom();
            }

            var project_plans = JSON.parse(localStorage.getItem('project-plans')) || {};
            if (!Array.isArray(project_plans.color) || !project_plans.color.length) {
                project_plans.color = domColors;
            }
            var cart_items = getCartItemStorage();
            if (!cart_items || cart_items.length === 0) {
                if (
                    typeof fcHydratePlannerCartItemsLocalStorage === 'function' &&
                    typeof fc_fence_info !== 'undefined' &&
                    fc_fence_info &&
                    fc_fence_info.cart_items_data
                ) {
                    fcHydratePlannerCartItemsLocalStorage(fc_fence_info.cart_items_data, { clearFirst: false });
                    cart_items = getCartItemStorage();
                }
            }
            if (!cart_items || cart_items.length === 0) {
                $('.fc-loader-overlay').hide();
                if (typeof fcShowPopupAlertModal === 'function') {
                    fcShowPopupAlertModal(
                        'Materials list',
                        'Could not build the materials list for your fence. Open each section tab, run Calculate, then try again.'
                    );
                } else {
                    window.alert(
                        'Could not build the materials list for your fence. Open each section tab, run Calculate, then try again.'
                    );
                }
                return;
            }

            var form = $('form')[0];
            var formData = new FormData(form);

            formData.set("fences", JSON.stringify(set_fc_data));

            formData.set("cart_items", JSON.stringify(cart_items));

            formData.set("project_plans", JSON.stringify(project_plans));

            if (Array.isArray(project_plans.color)) {
                project_plans.color.forEach(function(row, idx) {
                    if (!row || !row.fence || !row.color) {
                        return;
                    }
                    formData.set('color[' + idx + '][fence]', row.fence);
                    formData.set('color[' + idx + '][color]', row.color);
                });
            }

            Object.entries(project_plans || {}).forEach(([key, value]) => {
                // Reference only: it is saved inside project_plans above, never as an fc_data field the cart reads.
                if (key === 'post_finish') {
                    return;
                }
                if (typeof value === 'object') {
                    value = JSON.stringify(value);
                }

                if (key === 'mobile' && value != null && value !== '') {
                    value = fcNormalizeMobileForStorage(value);
                }

                if (key.includes("[]")) {
                    key = key.replace('[]', '');
                }

                formData.set(key, value);
            });

            // Send the quote id the page was rendered with: /submit can then update the existing
            // row even when the PHP session no longer holds it (expired session, dropped cookie).
            var existingPlannerId = fcPlannerHasQuoteId() ? String(planner_id).trim() : '';
            if (existingPlannerId) {
                formData.set('planner_id', existingPlannerId);
            }

            // Tells /submit not to overwrite the 'reloaded' status this same page load
            // just set server-side (PlannerController -> PlannerRecordService::markReloaded()).
            formData.set('is_quote_reload', options.isQuoteReload ? '1' : '0');

            // Only the Download-Plans modal's final step sets this — lets SubmitController
            // tell this apart from the ordinary Update button, which also POSTs to /submit.
            if (options.triggerEarlyWebhook) {
                formData.set('trigger_early_webhook', '1');
            }

            var uri_success = '';
            if (formStyle == 'barr') {
                uri_success = '&barr-success';
            } else if (formStyle == 'flat_top') {
                uri_success = '&ftpf-success';
            } else if (formStyle == 'glass_pool') {
                uri_success = '&glass-success';
            }

            // A second POST while the first is still open would save the plan twice.
            if (fcPlannerSubmitInFlight) {
                return;
            }
            fcPlannerSubmitInFlight = true;

            $.ajax({
                url: 'submit',
                type: "POST",
                data: formData,
                headers: {},
                contentType: false,
                cache: false,
                processData: false,
                success: function(response) {
                    try {

                        var savedPlannerId = fcParseSavedPlannerId(response);
                        if (savedPlannerId && typeof planner_id !== 'undefined') {
                            planner_id = savedPlannerId;
                        }

                        var quoteId = savedPlannerId || existingPlannerId;
                        var count = 0;
                        var target = quoteId
                            ? 'project-plan?project-success&qid=' + encodeURIComponent(quoteId) + uri_success
                            : 'project-plan?project-success' + uri_success;

                        setTimeout(function() {
                            $('.fc-loader ul li').each(function(i) {
                                var _this = $(this);
                                setTimeout(function() {
                                    _this.addClass('fc-text-success');
                                    count++;
                                    if (count == 1) {
                                        window.location = target;
                                    }
                                }, 1000 * i);
                            });
                        }, 1000);
                    } catch (err) {

                    }
                },
                error: function() {
                    fcPlannerSubmitInFlight = false;
                    $('.fc-loader-overlay').hide();
                    if (typeof fcShowPopupAlertModal === 'function') {
                        fcShowPopupAlertModal(
                            'Save failed',
                            'We could not save your plan. Please check your connection and try again.'
                        );
                    } else {
                        window.alert('We could not save your plan. Please try again.');
                    }
                }
            });
        }

        if (options.skipCartRebuild) {
            var hydratedCart = getCartItemStorage();
            if (!hydratedCart || !hydratedCart.length) {
                if (
                    typeof fcHydratePlannerCartItemsLocalStorage === 'function' &&
                    typeof fc_fence_info !== 'undefined' &&
                    fc_fence_info &&
                    fc_fence_info.cart_items_data
                ) {
                    fcHydratePlannerCartItemsLocalStorage(fc_fence_info.cart_items_data);
                    hydratedCart = getCartItemStorage();
                }
            }

            if (hydratedCart && hydratedCart.length) {
                afterCartReady();
                return;
            }

            fcRebuildPlannerCartSequential(items, afterCartReady);
            return;
        }

        fcRebuildPlannerCartSequential(items, afterCartReady);
    }

    if (forceProceed) {
        fcCompactFencePlannerRemoveIncompleteSections(function(ok) {
            if (ok !== true) {
                return;
            }
            runSubmitBody();
        });
    } else {
        runSubmitBody();
    }
}

//----------------------------------------------------------------------------------

/**
 * Planner Step 4 — one skeleton card per active fence type (matches loaded colour sections).
 */
function renderPlannerColorOptionsSkeletonCards(count, tplEl, $host) {
    $host.empty();
    if (!tplEl || count < 1) {
        return;
    }
    var frag = document.createDocumentFragment();
    var i;
    for (i = 0; i < count; i++) {
        frag.appendChild(tplEl.content.cloneNode(true));
    }
    $host.append(frag);
}

/**
 * Show real colour cards (opacity fade-in), init Slick after mount is displayed, then remove skeletons.
 */
function transitionPlannerColorOptionsReveal($host, $mount) {
    $mount.removeClass('fc-d-none').addClass('fc-color-options-mount--entering');
    requestAnimationFrame(function() {
        if (typeof window.fcRefreshColorOptionsSlick === 'function') {
            window.fcRefreshColorOptionsSlick();
        }
        requestAnimationFrame(function() {
            setTimeout(function() {
                $host.addClass('fc-planner-skeleton-host--exiting');
                requestAnimationFrame(function() {
                    $mount.addClass('fc-color-options-mount--visible');
                    $host.addClass('fc-planner-skeleton-host--hidden');
                });
                setTimeout(function() {
                    $host.addClass('fc-d-none')
                        .empty()
                        .removeClass('fc-planner-skeleton-host--exiting fc-planner-skeleton-host--hidden');
                    $mount.removeClass('fc-color-options-mount--entering fc-color-options-mount--visible');
                    if (typeof window.fcRefreshColorOptionsSlick === 'function') {
                        window.fcRefreshColorOptionsSlick();
                    }
                }, 430);
            }, 55);
        });
    });
}

/**
 * Colours the currently selected panel options leave available for a fence style, or null when
 * nothing restricts them.
 *
 * A panel option may only be manufactured in some colours — Flat Top's "Full Size Panels 3000W"
 * carries `desc: 'ONLY Available In BLACK'` — and that used to be advisory text only: every colour
 * stayed selectable, and a SKU with `off` in that colour column is silently dropped from the
 * materials list further down (CartBuilderService::getProductSkus), so the customer got posts and
 * brackets with no panels. The option's `colors` array in writable/fences/*.php is the rule; this
 * intersects it across every section using the style, since one colour is chosen per style.
 */
function fcAllowedColorsForFenceStyle(styleSlug) {
    var info = typeof fc_data !== 'undefined' ? fc_data[styleSlug] : null;
    var options = info?.settings?.panel_options?.fields?.[0]?.options;
    if (!Array.isArray(options) || !options.length) {
        return null;
    }

    var sections = parseInt(localStorage.getItem('custom_fence-section'), 10);
    if (!Number.isFinite(sections) || sections < 1) {
        sections = 1;
    }

    var allowed = null;
    var restricted = false;

    for (var tab = 0; tab < sections; tab++) {
        var tabRaw = localStorage.getItem('custom_fence-' + tab);
        var tabInfo = tabRaw ? JSON.parse(tabRaw) : [];
        var raw = tabInfo?.[0]?.fence || tabInfo?.[0]?.style || '';
        if (!raw || normalizeFenceStyleSlug(raw) !== styleSlug) {
            continue;
        }

        var segment = readCustomFenceSegment(tab, raw);
        var selected = get_field_options(segment, info, 'panel_options', 'panel_option');
        var option = Array.isArray(selected) ? selected[0] : selected;
        var colors = option?.colors;
        if (!Array.isArray(colors) || !colors.length) {
            continue; // this section's option allows anything the style allows
        }

        // Keep only colours this style is actually made in. A restriction naming none of them
        // is a config error, not a constraint: honouring it would grey out every swatch and
        // leave the customer with no way to finish the quote. Dropping it fails open, which is
        // recoverable; a picker with nothing selectable is not. A restriction that survives
        // this filter is real, so genuinely conflicting sections still grey out as they should.
        if (Array.isArray(info?.color)) {
            colors = colors.filter(function(c) {
                return info.color.indexOf(c) !== -1;
            });
            if (!colors.length) {
                continue;
            }
        }

        restricted = true;
        allowed = allowed === null
            ? colors.slice()
            : allowed.filter(function(c) {
                  return colors.indexOf(c) !== -1;
              });
    }

    return restricted ? (allowed || []) : null;
}

/** A style's default colour (fence style editor), or '' when unset, off its colour list or ruled out by a panel option. */
function fcDefaultFenceColor(styleSlug) {
    var info = typeof fc_data !== 'undefined' ? fc_data[styleSlug] : null;
    var color = String(info?.default_color || '');
    if (!color || !Array.isArray(info.color) || info.color.indexOf(color) === -1) {
        return '';
    }
    var allowed = fcAllowedColorsForFenceStyle(styleSlug);
    return allowed === null || allowed.indexOf(color) !== -1 ? color : '';
}

/**
 * Step 4: grey out colours the selected panel option cannot be made in, and drop a selection that
 * has just become invalid so the plan cannot be submitted against it.
 */
function fcApplyPanelOptionColorRestrictions($scope) {
    $scope = $scope && $scope.length ? $scope : $('[data-load="color-options"]');
    if (!$scope.length) {
        return;
    }

    $scope.find('.fc-color-options').each(function() {
        var $group = $(this);
        var styleSlug = String($group.attr('data-slug') || '');
        if (!styleSlug) {
            return;
        }

        var allowed = fcAllowedColorsForFenceStyle(styleSlug);
        var $items = $group.find('.fc-select-color');

        if (allowed === null) {
            $items.removeClass('fc-select-color--unavailable')
                .removeAttr('aria-disabled')
                .removeAttr('title');
            return;
        }

        $items.each(function() {
            var $item = $(this);
            var ok = allowed.indexOf(String($item.attr('data-slug') || '')) !== -1;
            $item.toggleClass('fc-select-color--unavailable', !ok)
                .attr('aria-disabled', ok ? null : 'true')
                .attr('title', ok ? null : 'Not available with the panel option selected for this fence');
            if (!ok) {
                $item.removeClass('fc-selected');
            }
        });

        // One colour left is no longer a choice: it takes the selection (clones too, so whichever
        // carousel copy is on screen shows it), and update_color_options below saves it.
        if (allowed.length === 1 && !$items.filter('.fc-selected').length) {
            var $sole = $items.filter('[data-slug="' + allowed[0] + '"]').addClass('fc-selected');
            if (typeof fcSyncSlickOptionCopies === 'function' && $sole.length) {
                fcSyncSlickOptionCopies($sole.first());
            }
        }
    });

    if (typeof update_color_options === 'function') {
        try {
            update_color_options();
        } catch (e) {}
    }
}

function loadColorOptions() {
    var $host = $('.js-fc-color-options-skeleton-host');
    var $mount = $('.js-fc-color-options-mount');
    var tplEl = document.getElementById('fc-planner-color-options-skeleton-card');
    var hasSkeleton = $host.length && $mount.length && tplEl;

    function applyColorOptionsFill() {
        var project = null;
        try {
            project = JSON.parse(localStorage.getItem('project-plans'));
        } catch (e) {
            project = null;
        }

        var colorOption = $('[data-load="color-options"]');
        var items = getActiveFencing();

        colorOption.html('');

        $.each(items, function(k, v) {
            if (v) {
                var slug = fc_data[v].slug,
                    title = fc_data[v].title,
                    colors = fc_data[v].color;

                var numSections =
                    typeof fcPlannerSectionCountForFenceStyle === 'function'
                        ? fcPlannerSectionCountForFenceStyle(slug, v)
                        : 0;
                var sectionCountLabel = numSections > 0 ? numSections + ' \u00d7' : '';

                var tpl = $('script[data-type="color_options"]').text()
                    .replace(/{{slug}}/gi, slug)
                    .replace(/{{title}}/gi, title)
                    .replace(/{{section_count_label}}/gi, sectionCountLabel);

                colorOption.append(tpl);

                var $group = colorOption.find('.fc-color-options[data-slug="' + slug + '"]').last();
                var allowedColors = Array.isArray(colors) ? colors : [];

                // Keep only style colors, in the order from fence style settings
                // e.g. 'color' => ['black', 'white', 'monument']
                $.each(allowedColors, function(ci, colorSlug) {
                    var $item = $group.find('.fc-select-color[data-slug="' + colorSlug + '"]');
                    if (!$item.length) {
                        return;
                    }
                    $item.addClass('on');
                    var $slide = $item.closest('.fc-color-options__slide');
                    if ($slide.length) {
                        $group.append($slide);
                    }
                });
                $group.find('.fc-select-color:not(.on)').closest('.fc-color-options__slide').remove();
                $group.find('.fc-select-color:not(.on)').remove();
            }
        });

        if (project && project.color) {
            $.each(project.color, function(k, v) {
                if (!v || v.fence == null || v.color == null) {
                    return;
                }
                $('#fc-planning-form .fc-color-options[data-slug="' + v.fence + '"] .fc-select-item[data-slug="' + v.color + '"]').addClass('fc-selected');
            });
        }

        // Panel options can rule colours out (e.g. Full Size Panels 3000W is black only), so this
        // runs after the style's own colour list is built and before the reveal.
        fcApplyPanelOptionColorRestrictions(colorOption);

        if (typeof fcRefreshPlannerStep4ColorValidation === 'function') {
            fcRefreshPlannerStep4ColorValidation();
        }

        if (hasSkeleton) {
            $host.attr('aria-busy', 'false');
            transitionPlannerColorOptionsReveal($host, $mount);
        } else if (typeof window.fcRefreshColorOptionsSlick === 'function') {
            requestAnimationFrame(function() {
                window.fcRefreshColorOptionsSlick();
            });
        }

        //  setActiveColor();
    }

    if (hasSkeleton) {
        var count = getActiveFencing().filter(Boolean).length;

        $mount.addClass('fc-d-none').removeClass('fc-color-options-mount--visible fc-color-options-mount--entering');

        $host.removeClass('fc-d-none fc-planner-skeleton-host--exiting fc-planner-skeleton-host--hidden').empty();

        if (count > 0) {
            renderPlannerColorOptionsSkeletonCards(count, tplEl, $host);
            $host.attr('aria-busy', 'true');
        } else {
            $host.attr('aria-busy', 'false').addClass('fc-d-none');
        }

        requestAnimationFrame(function() {
            requestAnimationFrame(applyColorOptionsFill);
        });
    } else {
        applyColorOptionsFill();
    }
}

//----------------------------------------------------------------------------------

/**
 * Update element
 * @param {string} control_key 
 * @param {string} property 
 * @param {string} value 
 */
function updateElement(control_key, property, value) {
    if (typeof document.querySelector('.js-' + control_key + '-' + property) === undefined) {
        return;
    }
    let getEl = document.querySelector('.js-' + control_key + '-' + property);
    if (property === "color_code") {
        getEl.style.backgroundColor = value;

        if (getEl.querySelector('strong').textContent.toLowerCase().includes('white')) {
            getEl.querySelector('strong').style.color = "#000";
        }
    } else {
        getEl.textContent = value;
    }
}

//----------------------------------------------------------------------------------

function restore_items(remove_index) {
    var last_tid = $('.fencing-tab:last-child').index();
    $(".fencing-tab").each(function() {
        var tid = $(this).index();
        if (remove_index <= tid) {
            var next_index = tid + 1;
            form = JSON.parse(localStorage.getItem('custom_fence-' + next_index));
            settings = localStorage.getItem('custom_fence-' + next_index + '-' + form[0].style);
            // Update items
            localStorage.setItem('custom_fence-' + tid, JSON.stringify(form));
            if (settings) {
                localStorage.setItem('custom_fence-' + tid + '-' + form[0].style, settings);
            }
        }
    });
}

//----------------------------------------------------------------------------------

/** Saved Step 2 field value from `fieldsByStyle` (null = field not stored for this style). */
function fcStep2SavedFieldValue(tabRow0, slugNorm, fieldName) {
    if (!tabRow0 || !fieldName) {
        return null;
    }
    var restored = fcStep2RestoreFieldsForStyle(tabRow0, slugNorm);
    var found = false;
    for (var i = 0; i < restored.length; i++) {
        if (restored[i] && restored[i].name === fieldName) {
            found = true;
            var v = restored[i].value;
            if (v !== undefined && v !== null && String(v) !== '') {
                return String(v);
            }
            return '';
        }
    }
    return found ? '' : null;
}

/** Apply Barr Step 2 catalog default for Fence Height (1200mm) when no saved value. */
function fcApplyBarrFenceHeightDefault(info) {
    if (!info || !Array.isArray(info.form)) {
        return;
    }
    var formField = null;
    for (var fi = 0; fi < info.form.length; fi++) {
        if (info.form[fi] && info.form[fi].slug === 'fence_height') {
            formField = info.form[fi];
            break;
        }
    }
    if (!formField || formField.default === undefined || formField.default === null || formField.default === '') {
        return;
    }
    var $fh = $('[data-section="2"] [name="fence_height"]');
    if (!$fh.length) {
        return;
    }
    $fh.val(String(formField.default));
    if ($fh.data('select2')) {
        $fh.trigger('change.select2');
    }
}

/** Barr Fence Height: catalog default only when this style has no saved height yet. */
function fcApplyBarrFenceHeightIfUnsaved(tabRow0, slugNorm, info) {
    var slug =
        typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(slugNorm || '')
            : String(slugNorm || '');
    if (slug !== 'barr') {
        return;
    }
    var saved = fcStep2SavedFieldValue(tabRow0, slugNorm, 'fence_height');
    if (saved !== null && saved !== '') {
        return;
    }
    fcApplyBarrFenceHeightDefault(info);
}

function fcDestroyStep2Select2($targets) {
    if (typeof $.fn.select2 !== 'function') {
        return;
    }
    var $els = $targets && $targets.length ? $targets : $('[data-section="2"] select.form-control');
    $els.each(function() {
        var $s = $(this);
        if ($s.data('select2')) {
            $s.select2('destroy');
        }
    });
}

/** Searchable Select2 for Step 2 fence/slat dropdowns. */
function fcInitStep2Select2($targets) {
    if (typeof $.fn.select2 !== 'function') {
        return;
    }
    var $els = $targets && $targets.length ? $targets : $('[data-section="2"] select.form-control');
    $els.each(function() {
        var $s = $(this);
        if (!$s.length || $s.data('select2')) {
            return;
        }
        if (!$s.is(':visible')) {
            return;
        }
        var $parent = $s.closest('.js-fc-form-step[data-section="2"]');
        if (!$parent.length) {
            $parent = $('[data-section="2"]').first();
        }
        $s.select2({
            theme: 'bootstrap-5',
            width: '100%',
            minimumResultsForSearch: 0,
            placeholder: $s.find('option[value=""]').first().text() || 'Select',
            /* No clear cross on these. Every Step 2 dropdown is a measurement the section cannot be
               calculated without, so emptying one back to the placeholder is never a state the
               customer wants to land in - the way out of a wrong value is picking another one. The
               placeholder stays, it just no longer brings allowClear's × with it. */
            allowClear: false,
            dropdownParent: $parent.length ? $parent : $(document.body)
        });
        if ($s.prop('disabled')) {
            $s.prop('disabled', true);
        }
    });
}

/** Re-init Select2 after options or value change. */
function fcRefreshStep2Select2($targets) {
    fcDestroyStep2Select2($targets);
    fcInitStep2Select2($targets);
}

//----------------------------------------------------------------------------------

function extra_fields() {
    var fd = getSelectedFenceData();

    var i = fd.slug,
        tab = fd.tab,
        custom_fence = fd.info,
        info = fd.data,
        tabInfo = fd.tabInfo;

    var modal_key = fd.modKey,
        mbn = fd.mbn;

    // [START] FORM FIELDS ON STEP 3
    fcDestroyStep2Select2();
    try {
        if (typeof SlatFence !== 'undefined' && typeof SlatFence.resetStep2SlatFieldLayout === 'function') {
            SlatFence.resetStep2SlatFieldLayout();
        }
    } catch (eLayout) {}
    $('[data-action="change"]').html('');

    $.each(info.form, function(k, v) {

        // A style that reads listed heights (fence_heights_mm: its own, or Slat's for Slat Infill) gets Fence Height as a dropdown.
        var fieldType = v.type;
        if (
            fieldType === 'slat-max-height-input' &&
            typeof SlatFence !== 'undefined' &&
            typeof SlatFence.slatListedHeightsMap === 'function' &&
            SlatFence.slatListedHeightsMap(info.slug)
        ) {
            fieldType = 'slat-max-height-select';
        }

        var tpl = $('script[data-type="' + fieldType + '"]').text()
            .replace(/{{title}}/gi, v.title)
            .replace(/{{slug}}/gi, v.slug)
            .replace(/{{description}}/gi, v.description)
            .replace(/{{default}}/gi, v.default ?? '')
            .replace(/{{min}}/gi, v.min ?? '')
            .replace(/{{max}}/gi, v.max ?? '');


        $(v.target).append(tpl);

        if (
            (fieldType === 'slat-max-height-input' || fieldType === 'slat-max-height-select') &&
            typeof SlatFence !== 'undefined'
        ) {
            var mhInit = document.querySelector('[data-section="2"] [name="max_fence_height"]');
            if (fieldType === 'slat-max-height-input' && typeof SlatFence.refreshStep2MaxFenceHeightBounds === 'function') {
                SlatFence.refreshStep2MaxFenceHeightBounds({});
            } else if (mhInit && typeof SlatFence.seedMaxFenceHeightPlaceholder === 'function') {
                SlatFence.seedMaxFenceHeightPlaceholder(mhInit, { force: true });
            }
        }

        // Select field / Step 2 slat gap dropdown
        if (v.type === 'select-field' || v.type === 'slat-gap-select' || v.type === 'slat-size-select') {
            var selectName = 'slat_gap';
            if (v.type === 'slat-size-select') {
                selectName = 'slat_size';
            } else if (v.type !== 'slat-gap-select') {
                selectName = v.slug;
            }
            if (v.type === 'slat-gap-select' && typeof SlatFence !== 'undefined') {
                SlatFence.populateSlatGapStep2Select(SlatFence.buildSlatGapSelectOptions(info));
            } else if (v.type === 'slat-size-select' && typeof SlatFence !== 'undefined') {
                var sizeRows =
                    Array.isArray(v.slat_size_rows) && v.slat_size_rows.length
                        ? v.slat_size_rows
                        : SlatFence.buildSlatSizeSelectOptions(info);
                SlatFence.populateSlatSizeStep2Select(sizeRows);
            } else {
                $.each(v.option, function(optVal, optLabel) {
                    $('[name="' + selectName + '"]').append(
                        $('<option>', {
                            value: optVal,
                            text: optLabel
                        })
                    );
                });
            }

            $('[name="' + selectName + '"]').val(v.default != null ? v.default : '');
        }

        if (v.slug === 'panel_count') {
            $('[name="panel_count"]').attr('step', '1');
        }

        // Radio field
        if (v.type === 'radio-field') {
            var $radioWrap = $('.js-radio-field[data-slug="' + v.slug + '"]');
            $radioWrap.html('');

            $.each(v.option, function(i, item) {
                var rawId = (v.slug + '_' + String(i));
                var safeId = rawId.replace(/[^a-zA-Z0-9\-_]/g, '_');

                var $row = $('<div>', { class: 'form-check' });
                var $input = $('<input>', {
                    class: 'form-check-input',
                    type: 'radio',
                    name: v.slug,
                    id: safeId,
                    value: i
                });
                var $label = $('<label>', {
                    class: 'form-check-label',
                    for: safeId,
                    text: item
                });

                $row.append($input).append($label);
                $radioWrap.append($row);
            });

            var defaultRadioValue = v.default ?? '';
            if (defaultRadioValue !== '' && defaultRadioValue !== null && defaultRadioValue !== undefined) {
                $('input[type="radio"][name="' + v.slug + '"][value="' + defaultRadioValue + '"]').prop('checked', true);
            }
        }

    });

    const restoreFields = fcStep2RestoreFieldsForStyle(tabInfo[0], i);
    $.each(restoreFields, function(k, v) {
        if (v.value === undefined || v.value === null || String(v.value) === '') {
            return;
        }
        // Defer until after height row layout + Select2 (field may sit in `.fc-step2-height-slot`).
        if (v.name === 'fence_height') {
            return;
        }
        // Fence Height is rebuilt after slat gap/size hydrate (avoids blank select on style switch).
        if (v.name === 'max_fence_height' && typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(i)) {
            return;
        }
        var $els = $('[name="' + v.name + '"]');
        if (!$els.length) return;

        if ($els.first().attr('type') === 'radio') {
            $els.filter('[value="' + v.value + '"]').prop('checked', true);
        } else {
            $els.val(v.value);
            if ($els.is('select') && $els.data('select2')) {
                $els.trigger('change.select2');
            }
        }
    });
    // Ensure panel_count is restored from tab storage (fallback)
    try {
        const customFenceTab = JSON.parse(localStorage.getItem('custom_fence-' + tab)) || [];
        var restoredPanels = fcStep2RestoreFieldsForStyle(customFenceTab[0], i);
        var savedPanel;
        for (var pxi = 0; pxi < restoredPanels.length; pxi++) {
            if (restoredPanels[pxi] && restoredPanels[pxi].name === 'panel_count') {
                savedPanel = restoredPanels[pxi].value;
                break;
            }
        }
        if (savedPanel !== undefined && savedPanel !== null && $('[name="panel_count"]').length) {
            $('[name="panel_count"]').val(savedPanel);
        }
    } catch (e) {
        // ignore
    }

    try {
        if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(i)) {
            SlatFence.hydrateStep2SlatSelects(i, tabInfo[0], custom_fence, info, {});
            SlatFence.scheduleStep2SlatSelect2AfterVisible(i, tabInfo[0]);
        }
    } catch (e2) {}

    try {
        if (
            typeof SlatFence !== 'undefined' &&
            typeof SlatFence.ensureStep2SlatHeightPairRow === 'function' &&
            (i === 'barr' || SlatFence.isSlatLike(i))
        ) {
            SlatFence.ensureStep2SlatHeightPairRow(i);
        } else if (
            typeof SlatFence !== 'undefined' &&
            typeof SlatFence.syncStep2BlocksSpacingBeforeOverall === 'function'
        ) {
            SlatFence.syncStep2BlocksSpacingBeforeOverall();
        }
    } catch (ePair) {}

    try {
        if (typeof SlatFence === 'undefined' || !SlatFence.isSlatLike(i)) {
            fcInitStep2Select2();
        }
    } catch (eS2) {}

    try {
        if (typeof fcReapplyStep2SavedFieldValues === 'function') {
            fcReapplyStep2SavedFieldValues(tabInfo[0], i);
        }
    } catch (eRe) {}

    try {
        if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(i)) {
            SlatFence.restoreStep2MaxFenceHeightAfterStep2Init(i, tabInfo[0]);
            var savedMm = SlatFence.getMaxFenceHeightValForStep2(tabInfo[0], i);
            if (!savedMm) {
                var mhClear = SlatFence.getStep2MaxFenceHeightEl();
                if (mhClear) {
                    mhClear.value = '';
                }
            }
        }
    } catch (eMh) {}

    try {
        if (typeof fcApplyStep2ForIncomingFenceStyle === 'function') {
            fcApplyStep2ForIncomingFenceStyle(tab, i);
        }
    } catch (eApply) {}

    try {
        fcApplyBarrFenceHeightIfUnsaved(tabInfo[0], i, info);
    } catch (eBarr) {}

    updateStep2MeasurementCopy(i);
    // [END] FORM FIELDS ON STEP 3
}


//----------------------------------------------------------------------------------

/**
 * Colour rows currently shown in the UI (planner Step 4 vs project-plan modal), one entry per fence group.
 * Avoids global `.fc-color-options` (Step 4 + #submit-modal duplicates) and Slick clone `.fc-selected` noise.
 */
function fcCollectPlannerColorRowsFromDom() {
    var color_data = [];
    var $groups;
    if (
        $('.fc-planner-page').length &&
        $('#fc-planning-form .fc-step-4 .fc-color-options').length
    ) {
        $groups = $('#fc-planning-form .fc-step-4 .fc-color-options');
    } else if ($('#submit-modal.fencing-modal--project-plans .fc-color-options').length) {
        $groups = $('#submit-modal.fencing-modal--project-plans .fc-color-options');
    } else {
        $groups = $(FENCES.el.fcColorOptions);
    }

    $groups.each(function() {
        var $g = $(this);
        var fenceRaw = $g.attr('data-slug');
        if (!fenceRaw) {
            return;
        }
        var $sel = $g
            .find('.fc-select-item.fc-selected')
            .filter(function() {
                return $(this).closest('.slick-cloned').length === 0;
            })
            .first();
        var color = $sel.attr('data-slug');
        if (!color) {
            return;
        }
        var fenceSlug =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(String(fenceRaw))
                : String(fenceRaw);
        color_data.push({ fence: fenceSlug, color: color });
    });

    return color_data;
}

/**
 * Project plan modal → sync selected colours into hidden form inputs (your-project-details).
 * Only reads from the submit modal carousel, not the read-only colour display cards.
 */
function fcSyncProjectPlanColorHiddenInputsFromModal() {
    if (typeof fcCollectPlannerColorRowsFromDom !== 'function') {
        return [];
    }

    var colors = fcCollectPlannerColorRowsFromDom();
    if (!Array.isArray(colors) || !colors.length) {
        return colors;
    }

    colors.forEach(function(row) {
        if (!row || !row.fence || !row.color) {
            return;
        }

        var normFence =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(String(row.fence))
                : String(row.fence);

        $('.your-project-details .fc-color-options').each(function() {
            var $group = $(this);
            var slugRaw = String($group.attr('data-slug') || '');
            var slugNorm =
                typeof normalizeFenceStyleSlug === 'function'
                    ? normalizeFenceStyleSlug(slugRaw)
                    : slugRaw;

            if (slugNorm !== normFence && slugRaw !== String(row.fence)) {
                return;
            }

            $group.find('.input-fence').val(slugRaw || normFence);
            $group.find('.input-color').val(row.color);
        });
    });

    try {
        updateOrCreateObjectInLocalStorage('project-plans', { color: colors });
    } catch (e) {}

    return colors;
}

function update_color_options() {
    colorData = color_data = [];
    color_data = fcCollectPlannerColorRowsFromDom();
    colorData = { color: color_data };
    updateOrCreateObjectInLocalStorage('project-plans', colorData);
    // The diagrams repaint in the picked colour now, not on the next Calculate.
    fcApplyDiagramColors();
}

/** The customer's own colour pick for a fence style (project-plans.color) while the panel options allow it, else ''. */
function fcPickedFenceColor(fenceSlug) {
    var color = '';
    try {
        var plans = JSON.parse(localStorage.getItem('project-plans')) || {};
        (Array.isArray(plans.color) ? plans.color : []).forEach(function(row) {
            if (row && row.fence === fenceSlug && row.color) {
                color = String(row.color);
            }
        });
        // A pick a panel option has since ruled out gives way, as Step 4 drops it on its next pass.
        var allowed = color ? fcAllowedColorsForFenceStyle(fenceSlug) : null;
        if (allowed && allowed.indexOf(color) === -1) {
            color = '';
        }
    } catch (e) {}
    return color;
}

/**
 * When the panel options leave exactly one colour (Flat Top's Full Size Panels 3000W is black
 * only), that colour becomes the saved pick — the customer has no choice left to make. Returns
 * the colour it ensured, or '' when there is no such single colour.
 */
function fcAutoSelectSoleAllowedColor(fenceSlug) {
    var info = typeof fc_data !== 'undefined' ? fc_data[fenceSlug] : null;
    if (!info || !Array.isArray(info.color)) {
        return '';
    }
    var allowed = fcAllowedColorsForFenceStyle(fenceSlug);
    if (!allowed || allowed.length !== 1 || info.color.indexOf(allowed[0]) === -1) {
        return '';
    }
    var sole = allowed[0];
    if (fcPickedFenceColor(fenceSlug) === sole) {
        return sole;
    }
    var plans = {};
    try {
        plans = JSON.parse(localStorage.getItem('project-plans')) || {};
    } catch (e) {}
    var found = false;
    var rows = (Array.isArray(plans.color) ? plans.color : []).map(function(row) {
        if (row && row.fence === fenceSlug) {
            found = true;
            return { fence: fenceSlug, color: sole };
        }
        return row;
    });
    if (!found) {
        rows.push({ fence: fenceSlug, color: sole });
    }
    updateOrCreateObjectInLocalStorage('project-plans', { color: rows });
    return sole;
}

/** The colour a fence style is drawn in: the pick, else the style's default, else ''. */
function fcFenceColor(fenceSlug) {
    var color = fcPickedFenceColor(fenceSlug);
    // The default only reaches the drawings; Step 4, the drawer and the Fence Colour badge wait for a pick.
    if (!color) {
        try {
            color = fcDefaultFenceColor(fenceSlug);
        } catch (e) {}
    }
    return color;
}

var fcFenceColorSwatchMap = null;

/** Swatch data by colour slug from the color_options template, which the planner and project plan both emit. */
function fcFenceColorSwatches() {
    if (!fcFenceColorSwatchMap) {
        fcFenceColorSwatchMap = {};
        $($.parseHTML($('script[data-type="color_options"]').first().text() || '')).find('.fc-select-color[data-slug]').each(function() {
            var $swatch = $(this);
            fcFenceColorSwatchMap[$swatch.attr('data-slug')] = {
                code: String($swatch.attr('data-color-code') || ''),
                title: String($swatch.attr('data-color-title') || ''),
                finish: String($swatch.attr('data-color-subtitle') || '')
            };
        });
    }
    return fcFenceColorSwatchMap;
}

/** A colour's swatch value: a hex, a gradient or a url(). */
function fcFenceColorCode(colorSlug) {
    var swatch = fcFenceColorSwatches()[colorSlug];
    return swatch ? swatch.code : '';
}

/** [r, g, b] from a #rgb or #rrggbb swatch; null for a gradient or image swatch. */
function fcHexToRgb(code) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(code || '').trim());
    if (!m) {
        return null;
    }
    var hex = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    return [0, 2, 4].map(function(i) {
        return parseInt(hex.substr(i, 2), 16);
    });
}

/** One drawn style's powder coat on <html> (style.css [data-fc-{key}-color]): the swatch colour and a darker edge. */
function fcApplyFenceCoat(fenceSlug, key) {
    var root = document.documentElement;
    var slug = fcFenceColor(fenceSlug);
    var rgb = fcHexToRgb(slug ? fcFenceColorCode(slug) : '');

    if (!rgb) {
        root.removeAttribute('data-fc-' + key + '-color');
        root.removeAttribute('data-fc-' + key + '-tone');
        root.style.removeProperty('--fc-' + key + '-color');
        root.style.removeProperty('--fc-' + key + '-edge');
        return;
    }

    // A light coat needs a deeper edge than a dark one to show on the white drawing ground.
    var light = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 > 0.6;
    var edge = rgb.map(function(c) {
        return Math.round(c * (light ? 0.557 : 0.62));
    });
    root.setAttribute('data-fc-' + key + '-color', slug);
    root.setAttribute('data-fc-' + key + '-tone', light ? 'light' : 'dark');
    root.style.setProperty('--fc-' + key + '-color', 'rgb(' + rgb.join(', ') + ')');
    root.style.setProperty('--fc-' + key + '-edge', 'rgb(' + edge.join(', ') + ')');
}

/** Diagram colours and the Step 3 colour badge follow the picks (glass hardware finish, powder coats); runs on a pick and after every render. */
function fcApplyDiagramColors() {
    // A panel option can leave one colour standing while Step 4 is not on screen to say so.
    try {
        ['flat_top', 'barr', 'slat', 'slat_fence_infill', 'glass_pool', 'perforated_pool'].forEach(function(slug) {
            fcAutoSelectSoleAllowedColor(slug);
        });
    } catch (e) {}
    if (typeof GlassPool !== 'undefined' && typeof GlassPool.applyHardwareFinish === 'function') {
        GlassPool.applyHardwareFinish();
    }
    // The styles whose drawings style.css can recolour: fence slug, then its key there.
    fcApplyFenceCoat('flat_top', 'flat-top');
    fcApplyFenceCoat('barr', 'barr');
    fcApplyFenceCoat('slat', 'slat');
    fcApplyFenceCoat('slat_fence_infill', 'slat-infill');
    fcApplyFenceCoat('perforated_pool', 'perforated');
    fcApplyPostFinishCoat();
    fcSyncPlannerColorButton();
    fcSyncPlannerPostFinishButton();
}

/** The selected section's fence style when it has colours to pick from, else ''. */
function fcPlannerColorStyleSlug() {
    try {
        var fd = getSelectedFenceData();
        return fd && fd.data && Array.isArray(fd.data.color) && fd.data.color.length ? String(fd.slug) : '';
    } catch (e) {
        return '';
    }
}

/**
 * Step 3 "Fence Colour" control, between the section's own controls and Edit Right Side. The row is
 * rebuilt on every section render, so this re-adds it; the badge is the customer's colour pick.
 */
function fcSyncPlannerColorButton() {
    var $controls = $('.fc-planner-page ' + (typeof FENCES !== 'undefined' && FENCES.el && FENCES.el.fencingPanelControls
        ? FENCES.el.fencingPanelControls
        : '.fencing-panel-controls'));
    if (!$controls.length) {
        return;
    }
    var slug = fcPlannerColorStyleSlug();
    var $btn = $controls.find('#btn-fence_color');

    // No style picked on this section yet. Slat Infill disables every other control but still has colours.
    if (!slug) {
        $btn.remove();
        return;
    }

    if (!$btn.length) {
        $btn = $('<button>', {
            type: 'button',
            id: 'btn-fence_color',
            class: 'btn-fc btn-fc-outline-default fc-mb-1 fc-fence-color-btn',
            'aria-haspopup': 'dialog'
        }).append(
            $('<span>', { class: 'fc-fence-color-dot', 'aria-hidden': 'true' }),
            $('<span>').text('Fence'),
            ' Colour'
        );
        var $next = $controls.find('#btn-right_side, #btn-planner-shortcuts, #btn-planner-summary').first();
        if ($next.length) {
            $btn.insertBefore($next);
        } else {
            $btn.appendTo($controls);
        }
    }

    var picked = fcPickedFenceColor(slug);
    var swatch = picked ? fcFenceColorSwatches()[picked] : null;
    // Until the customer picks, a dashed ring, even while the drawing shows the default.
    $btn.find('.fc-fence-color-dot')
        .attr('style', swatch && swatch.code ? 'background:' + swatch.code : null)
        .toggleClass('fc-fence-color-dot--empty', !(swatch && swatch.code));
    $btn.attr('title', swatch ? 'Fence colour: ' + (swatch.title + ' ' + swatch.finish).trim() : 'No fence colour selected yet');

    // An open colour drawer follows a pick made elsewhere (Step 4, or a panel option ruling one out).
    $('#fc-control-modal .fc-fence-color-tile[data-fence="' + slug + '"]').each(function() {
        var $tile = $(this);
        var on = $tile.attr('data-color') === picked && !$tile.hasClass('fc-fence-color-tile--unavailable');
        $tile.toggleClass('fc-selected', on).attr('aria-checked', on ? 'true' : 'false');
    });
}

/** Fills and opens the control drawer with the section style's colours as tiles, in its swatch order. */
function fcOpenFenceColorDrawer($btn) {
    var slug = fcPlannerColorStyleSlug();
    if (!slug) {
        return;
    }

    var info = fc_data[slug];
    var swatches = fcFenceColorSwatches();
    var allowed = fcAllowedColorsForFenceStyle(slug);
    // Only the customer's own pick is marked; the default colours the drawing but is not a choice.
    var current = fcPickedFenceColor(slug);
    var $grid = $('<div>', { class: 'row px-2 fc-fence-color-grid', role: 'radiogroup', 'aria-label': 'Fence colour' });

    info.color.forEach(function(colorSlug) {
        var swatch = swatches[colorSlug];
        if (!swatch) {
            return;
        }
        var ok = allowed === null || allowed.indexOf(colorSlug) !== -1;
        var on = ok && colorSlug === current;
        var $tile = $('<button>', {
            type: 'button',
            class: 'fc-fence-color-tile' + (on ? ' fc-selected' : '') + (ok ? '' : ' fc-fence-color-tile--unavailable'),
            role: 'radio',
            'aria-checked': on ? 'true' : 'false',
            'aria-label': (swatch.title + ' ' + swatch.finish).trim(),
            'data-fence': slug,
            'data-color': colorSlug
        }).attr('style', 'background:' + swatch.code);
        if (!ok) {
            // Same wording as the greyed-out Step 4 swatch.
            $tile.attr({ 'aria-disabled': 'true', title: 'Not available with the panel option selected for this fence' });
        }
        // Three a row on phones; from 768px the style's Swatches per row (Fence Styles editor), like the option grids.
        $('<div>', { class: 'col-4 col-md-' + 12 / (typeof fcModalOptionsPerRow === 'function' ? fcModalOptionsPerRow(info.color_columns) : 3) + ' px-1 fc-fence-color-cell' })
            .append(
                $tile,
                $('<p>', { class: 'fc-fence-color-name' }).text(swatch.title),
                $('<p>', { class: 'fc-fence-color-finish' }).text(swatch.finish)
            )
            .appendTo($grid);
    });

    var $area = $('<div>', { class: 'fencing-modal-area fencing-modal-area--fence-color', 'data-field': 'fence_color' }).append(
        $('<div>', { class: 'fencing-modal-header' }).append(
            $('<div>', { class: 'fencing-modal-title fc-font-2' }).text('Fence Colour')
        ),
        $('<div>', { class: 'fencing-modal-body fc-font-1 fc-p-0' }).append(
            $('<div>', { class: 'fencing-form-group' }).append($grid)
        ),
        // The note the way addNotesOrInfo builds the other drawers': titled, icon-led, in the grey card.
        $('<div>', { class: 'fencing-modal-notes' }).append(
            $('<div>', { class: 'row align-items-center' }).append(
                $('<div>', { class: 'col-sm' }).append(
                    $('<div>', { class: 'fc-alert-gray field-note' }).append(
                        $('<label>', { class: 'mb-2 fw-bold' }).append(
                            $('<i>', { class: 'fa-solid fa-circle-exclamation me-1', 'aria-hidden': 'true' }),
                            document.createTextNode('One Colour Per Fence Style')
                        ),
                        $('<div>', { class: 'fc-text-gray fc-modal-note-body' }).text(
                            'Your colour applies to every ' + info.title + ' section in this plan, and matches the colour selected in Step 4.'
                        )
                    )
                )
            )
        )
    );

    $('#fc-control-modal .fc-modal-content').addClass('has-multiple-areas').empty().append($area);
    FCModal.open('#fc-control-modal');
    // The drawer swaps content in place, so whichever control lit it before goes dark.
    $('.fc-btn-active').removeClass('fc-btn-active');
    $btn.addClass('fc-btn-active');
}

/** A Step 3 drawer pick: saved to project-plans.color and mirrored into Step 4, which rebuilds that list from its own tiles. */
function fcSetFenceColor(fenceSlug, colorSlug) {
    if (!fenceSlug || !colorSlug) {
        return;
    }

    var plans = {};
    try {
        plans = JSON.parse(localStorage.getItem('project-plans')) || {};
    } catch (e) {}
    var found = false;
    var rows = (Array.isArray(plans.color) ? plans.color : []).map(function(row) {
        if (row && row.fence === fenceSlug) {
            found = true;
            return { fence: fenceSlug, color: colorSlug };
        }
        return row;
    });
    if (!found) {
        rows.push({ fence: fenceSlug, color: colorSlug });
    }
    updateOrCreateObjectInLocalStorage('project-plans', { color: rows });

    // Slick clones included, so the carousel shows the pick whichever copy is on screen.
    var $items = fcPlannerStep4Scope().find('.fc-color-options[data-slug="' + fenceSlug + '"] .fc-select-item');
    if ($items.length) {
        $items.removeClass('fc-selected').filter('[data-slug="' + colorSlug + '"]').addClass('fc-selected');
        fcRefreshPlannerStep4ColorValidation();
    }

    fcApplyDiagramColors();
    fcSaveFenceColorsToQuote();
}

//----------------------------------------------------------------------------------

// Step 3 Post Options: a reference-only post finish per style, kept beside the colour in project-plans
// and never priced, counted or sent to the cart. The catalog is data/post-finishes.js.
var FC_POST_FINISH_STYLES = ['slat_fence_infill'];

// Each category card shows a realistic sample from the swatch renderer: one representative finish, or four
// colours side by side for Paint & Coatings, where a single flat colour would not read as paint.
var FC_POST_FINISH_CAT_SAMPLES = {
    aluminum: ['aluminum-brushed'],
    brick: ['classic-red-brick'],
    composite: ['composite-slat-screen'],
    concrete: ['raw-cast-concrete'],
    paint: ['paint-classic-cream-colorbond', 'paint-pale-eucalypt-colorbond', 'paint-headland-colorbond-heritage', 'paint-deep-ocean-colorbond'],
    steel: ['corrugated-iron-galvanised'],
    stone: ['sandstone-ledgestone-cladding'],
    tile: ['glazed-ceramic-tile'],
    wood: ['merbau']
};

/** A category card's 40px sample: its finishes side by side, or the category's first finish when none is listed. */
function fcPostFinishCatSampleHtml(catId) {
    if (typeof FCPostFinishSwatches === 'undefined') {
        return '';
    }
    var entries = (FC_POST_FINISH_CAT_SAMPLES[catId] || []).map(fcPostFinishEntry).filter(Boolean);
    if (!entries.length) {
        entries = fcPostFinishCatalog().finishes.filter(function(f) {
            return f.category === catId;
        }).slice(0, 1);
    }
    return entries.map(function(entry) {
        return FCPostFinishSwatches.svg(entry, { w: Math.round(40 / entries.length), h: 40 });
    }).join('');
}

/** Hides the arrows when one run of cards already fits the strip. */
function fcSyncPostFinishCatArrows($area) {
    var $cats = $area.find('.fc-post-finish-cats');
    var strip = $area.find('.fc-post-finish-tabs')[0];
    if (!$cats.length || !strip) {
        return;
    }
    $cats.toggleClass('fc-post-finish-cats--no-overflow', strip.scrollWidth / 3 <= strip.clientWidth + 1);
}

/** Scrolls the category strip so this card sits in its middle: a slide, or an instant jump when `smooth` is off. */
function fcCenterPostFinishTab(tab, smooth) {
    var strip = tab && tab.parentNode;
    if (!strip) {
        return;
    }
    var s = strip.getBoundingClientRect();
    var t = tab.getBoundingClientRect();
    var left = Math.max(0, strip.scrollLeft + (t.left + t.width / 2) - (s.left + strip.clientLeft + strip.clientWidth / 2));
    if (smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        fcSlidePostFinishStrip(strip, left);
        return;
    }
    fcStopPostFinishSlide(strip);
    strip.scrollLeft = left;
}

/** The strip's own eased slide: native smooth scrolling was cut short mid-glide by snapping and the loop reset. */
function fcSlidePostFinishStrip(strip, left) {
    fcStopPostFinishSlide(strip);
    var from = strip.scrollLeft;
    var dist = left - from;
    if (Math.abs(dist) < 1) {
        return;
    }
    // Longer trips take a little longer, within a range that still reads as one gesture.
    var duration = Math.min(700, Math.max(420, Math.abs(dist)));
    var elapsed = 0;
    var prev = null;
    strip.classList.add('fc-post-finish-tabs--sliding');
    var step = function(now) {
        // A stalled frame (a heavy grid render, GC) advances the slide one step, not the whole stall.
        elapsed += prev === null ? 0 : Math.min(now - prev, 34);
        prev = now;
        var p = Math.min(1, elapsed / duration);
        // Ease in and out (cubic), so the strip starts and settles gently.
        strip.scrollLeft = from + dist * (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
        if (p < 1) {
            strip.__fcSlide = requestAnimationFrame(step);
            return;
        }
        fcStopPostFinishSlide(strip);
        fcNormalizePostFinishStrip(strip, false);
    };
    strip.__fcSlide = requestAnimationFrame(step);
}

/** Ends a running slide where it is and hands the strip back to snapping and the loop reset. */
function fcStopPostFinishSlide(strip) {
    if (strip.__fcSlide) {
        cancelAnimationFrame(strip.__fcSlide);
        strip.__fcSlide = 0;
    }
    strip.classList.remove('fc-post-finish-tabs--sliding');
}

/** Keeps the endless strip inside its middle run; a one-run jump is invisible because the runs repeat. */
function fcNormalizePostFinishStrip(strip, eager) {
    var runW = strip.scrollWidth / 3;
    if (!runW) {
        return;
    }
    var sl = strip.scrollLeft;
    if (sl < runW * (eager ? 0.5 : 0.25) || sl >= runW * (eager ? 1.5 : 1.9)) {
        strip.scrollLeft = runW * 0.5 + ((sl - runW * 0.5) % runW + runW) % runW;
    }
}

/** The selected section's style when it offers Post Options, else ''. */
function fcPostFinishStyleSlug() {
    try {
        var fd = getSelectedFenceData();
        return fd && FC_POST_FINISH_STYLES.indexOf(String(fd.slug)) !== -1 ? String(fd.slug) : '';
    } catch (e) {
        return '';
    }
}

var fcPostFinishFenceColorsSynced = false;

function fcPostFinishCatalog() {
    if (typeof FC_POST_FINISH_CATALOG === 'undefined' || !FC_POST_FINISH_CATALOG || !Array.isArray(FC_POST_FINISH_CATALOG.finishes)) {
        return { categories: [], finishes: [] };
    }
    // Entries tied to a fence colour take the planner's own swatch (once, before anything is drawn),
    // so a post in "Monument Matt" is exactly the Monument Matt of the slats beside it.
    if (!fcPostFinishFenceColorsSynced) {
        fcPostFinishFenceColorsSynced = true;
        var swatches = typeof fcFenceColorSwatches === 'function' ? fcFenceColorSwatches() : {};
        FC_POST_FINISH_CATALOG.finishes.forEach(function(f) {
            var sw = f.fenceColor ? swatches[f.fenceColor] : null;
            var rgb = sw ? fcHexToRgb(sw.code) : null;
            if (!rgb) {
                return;
            }
            var toHex = function(parts) {
                return '#' + parts.map(function(c) {
                    return ('0' + Math.max(0, Math.min(255, Math.round(c))).toString(16)).slice(-2);
                }).join('');
            };
            f.colors = Object.assign({}, f.colors, {
                base: toHex(rgb),
                accent: toHex(rgb.map(function(c) {
                    return c * 0.9;
                }))
            });
        });
    }
    return FC_POST_FINISH_CATALOG;
}

/** A catalog entry by id, or null. */
function fcPostFinishEntry(id) {
    var list = fcPostFinishCatalog().finishes;
    for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) {
            return list[i];
        }
    }
    return null;
}

function fcPostFinishCategoryName(categoryId) {
    var cats = fcPostFinishCatalog().categories;
    for (var i = 0; i < cats.length; i++) {
        if (cats[i].id === categoryId) {
            return String(cats[i].name);
        }
    }
    return '';
}

/** The saved pick for a style, {fence, id, category, name}, or null. */
function fcPickedPostFinish(fenceSlug) {
    var picked = null;
    try {
        var plans = JSON.parse(localStorage.getItem('project-plans')) || {};
        (Array.isArray(plans.post_finish) ? plans.post_finish : []).forEach(function(row) {
            if (row && row.fence === fenceSlug && row.id) {
                picked = row;
            }
        });
    } catch (e) {}
    return picked;
}

/** "Category – Name" for the summary line, or ''. */
function fcPostFinishSummaryValue(fenceSlug) {
    var row = fcPickedPostFinish(fenceSlug);
    return row && row.name ? (row.category ? row.category + ' – ' : '') + row.name : '';
}

/** An entry's own photo as an absolute URL (CSS custom properties resolve relative ones elsewhere), or ''. */
function fcPostFinishImageUrl(entry) {
    if (!entry || !entry.image) {
        return '';
    }
    try {
        return new URL(String(entry.image), document.baseURI).href;
    } catch (e) {
        return '';
    }
}

/** A finish as a CSS url() value, the photo when set, else its generated swatch drawn in a w x h box. */
function fcPostFinishCssUrl(entry, w, h) {
    var src = fcPostFinishImageUrl(entry);
    if (!src && typeof FCPostFinishSwatches !== 'undefined') {
        src = FCPostFinishSwatches.dataUri(entry, { w: w, h: h });
    }
    return src ? 'url("' + src.replace(/"/g, '%22') + '")' : '';
}

/** Saves a pick, or clears it with null. Only project-plans.post_finish changes: no product, price or cart data. */
function fcSetPostFinish(fenceSlug, entry) {
    if (!fenceSlug) {
        return;
    }
    var plans = {};
    try {
        plans = JSON.parse(localStorage.getItem('project-plans')) || {};
    } catch (e) {}
    var rows = (Array.isArray(plans.post_finish) ? plans.post_finish : []).filter(function(row) {
        return row && row.fence !== fenceSlug;
    });
    if (entry) {
        rows.push({ fence: fenceSlug, id: entry.id, category: fcPostFinishCategoryName(entry.category), name: entry.name });
    }
    updateOrCreateObjectInLocalStorage('project-plans', { post_finish: rows });
    fcApplyPostFinishCoat();
    fcSyncPlannerPostFinishButton();
}

var fcPostFinishSaveTimer = null;
var fcFenceColorSaveTimer = null;

/** A colour pick goes straight into the saved quote too, so a reload keeps it (fcSetFenceColor calls this). */
function fcSaveFenceColorsToQuote() {
    if (!fcPlannerHasQuoteId()) {
        return;
    }
    clearTimeout(fcFenceColorSaveTimer);
    fcFenceColorSaveTimer = setTimeout(function() {
        var rows = [];
        try {
            rows = (JSON.parse(localStorage.getItem('project-plans')) || {}).color || [];
        } catch (e) {}
        $.ajax({
            url: 'ajax',
            type: 'POST',
            dataType: 'json',
            data: { action: 'save-fence-colors', color: JSON.stringify(rows) }
        }).done(function(res) {
            if (!res || (!res.success && !res.skipped)) {
                console.warn('Fence colour was not saved to the quote:', res && res.message);
            }
        }).fail(function() {
            console.warn('Fence colour was not saved to the quote: request failed.');
        });
    }, 300);
}

/** A drawer pick goes straight into the saved quote, so a reload keeps it; with no quote yet the next /submit carries it. */
function fcSavePostFinishToQuote() {
    if (!fcPlannerHasQuoteId()) {
        return;
    }
    // Quick successive picks send one request, with the last pick.
    clearTimeout(fcPostFinishSaveTimer);
    fcPostFinishSaveTimer = setTimeout(function() {
        var rows = [];
        try {
            rows = (JSON.parse(localStorage.getItem('project-plans')) || {}).post_finish || [];
        } catch (e) {}
        $.ajax({
            url: 'ajax',
            type: 'POST',
            dataType: 'json',
            data: { action: 'save-post-finish', post_finish: JSON.stringify(rows) }
        }).done(function(res) {
            if (!res || (!res.success && !res.skipped)) {
                console.warn('Post finish was not saved to the quote:', res && res.message);
            }
        }).fail(function() {
            console.warn('Post finish was not saved to the quote: request failed.');
        });
    }, 300);
}

/** Drops picks for styles no section uses any more; run once a style change has been saved. */
function fcPrunePostFinish() {
    var plans;
    try {
        plans = JSON.parse(localStorage.getItem('project-plans')) || {};
    } catch (e) {
        return;
    }
    if (!Array.isArray(plans.post_finish) || !plans.post_finish.length) {
        return;
    }
    var inUse = getActiveFencing().map(normalizeFenceStyleSlug);
    var rows = plans.post_finish.filter(function(row) {
        return row && inUse.indexOf(row.fence) !== -1;
    });
    if (rows.length === plans.post_finish.length) {
        return;
    }
    updateOrCreateObjectInLocalStorage('project-plans', { post_finish: rows });
    fcApplyPostFinishCoat();
    fcSyncPlannerPostFinishButton();
}

/** Paints Slat Infill's drawn piers in the picked finish (style.css [data-fc-slat-infill-post-finish]). */
function fcApplyPostFinishCoat() {
    var root = document.documentElement;
    var row = fcPickedPostFinish('slat_fence_infill');
    var entry = row ? fcPostFinishEntry(row.id) : null;

    // The texture is drawn at the piers' rendered height and painted 1:1, so a taller fence gets
    // more brick courses or boards at the same size rather than a magnified pattern.
    var texH = 240;
    if (entry) {
        var tallest = 0;
        document.querySelectorAll(':is(.fc-planner-page, .fc-project-plan-page) .fencing-panel-container[data-type="slat_fence_infill"] .panel-post').forEach(function(p) {
            tallest = Math.max(tallest, p.offsetHeight);
        });
        if (tallest) {
            texH = Math.min(760, Math.max(120, Math.ceil(tallest / 8) * 8));
        }
    }

    var css = entry ? fcPostFinishCssUrl(entry, 30, texH) : '';
    var id = css ? entry.id : '';

    // Runs after every render; the texture is only rebuilt when the pick or the pier height changes.
    if ((root.getAttribute('data-fc-slat-infill-post-finish') || '') === id &&
        (!id || root.getAttribute('data-fc-slat-infill-post-finish-h') === String(texH))) {
        return;
    }
    // One rule rather than a custom property on <html>: every element would inherit the large data: URI,
    // which slows each style copy the project plan's image export makes.
    var style = document.getElementById('fc-post-finish-coat');
    if (!style) {
        style = document.createElement('style');
        style.id = 'fc-post-finish-coat';
        document.head.appendChild(style);
    }
    style.textContent = css
        ? '[data-fc-slat-infill-post-finish] :is(.fc-planner-page, .fc-project-plan-page) .fencing-panel-container[data-type="slat_fence_infill"] { --fc-slat-infill-post-tex-h: ' + texH + 'px; } ' +
            '[data-fc-slat-infill-post-finish] :is(.fc-planner-page, .fc-project-plan-page) .fencing-panel-container[data-type="slat_fence_infill"] .panel-post::before { background-image: ' + css + '; }'
        : '';
    if (id) {
        root.setAttribute('data-fc-slat-infill-post-finish', id);
        root.setAttribute('data-fc-slat-infill-post-finish-h', String(texH));
    } else {
        root.removeAttribute('data-fc-slat-infill-post-finish');
        root.removeAttribute('data-fc-slat-infill-post-finish-h');
    }
}

/** Step 3 "Post Finish" control, always just before Fence Colour; the badge is the saved finish. */
function fcSyncPlannerPostFinishButton() {
    var $controls = $('.fc-planner-page ' + (typeof FENCES !== 'undefined' && FENCES.el && FENCES.el.fencingPanelControls
        ? FENCES.el.fencingPanelControls
        : '.fencing-panel-controls'));
    if (!$controls.length) {
        return;
    }
    var slug = fcPostFinishStyleSlug();
    var $btn = $controls.find('#btn-post_finish');

    if (!slug) {
        $btn.remove();
        return;
    }

    if (!$btn.length) {
        $btn = $('<button>', {
            type: 'button',
            id: 'btn-post_finish',
            class: 'btn-fc btn-fc-outline-default fc-mb-1 fc-post-finish-btn',
            'aria-haspopup': 'dialog'
        }).append(
            $('<span>', { class: 'fc-post-finish-dot', 'aria-hidden': 'true' }),
            $('<span>').text('Post'),
            ' Finish'
        );
    }
    // The colour button can be re-created after this one, so the order is re-checked every pass.
    var $anchor = $controls.find('#btn-fence_color');
    if (!$anchor.length) {
        $anchor = $controls.find('#btn-right_side, #btn-planner-shortcuts, #btn-planner-summary').first();
    }
    if ($anchor.length) {
        if ($btn.next()[0] !== $anchor[0]) {
            $btn.insertBefore($anchor);
        }
    } else if (!$btn.parent().length) {
        $btn.appendTo($controls);
    }

    var row = fcPickedPostFinish(slug);
    var entry = row ? fcPostFinishEntry(row.id) : null;
    var $dot = $btn.find('.fc-post-finish-dot');
    // The badge is only redrawn when the pick changes, not on every render pass.
    if (($dot.attr('data-finish') || '') !== (entry ? entry.id : '')) {
        var dot = entry ? fcPostFinishCssUrl(entry, 48, 48) : '';
        $dot.css('background-image', dot || '')
            .toggleClass('fc-post-finish-dot--empty', !dot)
            .attr('data-finish', dot ? entry.id : '');
    }
    $dot.toggleClass('fc-post-finish-dot--empty', !$dot.attr('data-finish'));
    $btn.attr('title', row ? 'Post finish (reference only): ' + fcPostFinishSummaryValue(slug) : 'No post finish selected yet');

    fcSyncPostFinishDrawer();
}

/** An open Post Options drawer follows the saved pick: tiles, No Preference and the match preview. */
function fcSyncPostFinishDrawer() {
    var $area = $('#fc-control-modal .fencing-modal-area--post-finish');
    if (!$area.length) {
        return;
    }
    var picked = fcPickedPostFinish(String($area.attr('data-fence') || ''));
    var pickedId = picked ? String(picked.id) : '';
    $area.find('.fc-post-finish-tile').each(function() {
        var on = $(this).attr('data-id') === pickedId;
        $(this).toggleClass('fc-selected', on).attr('aria-checked', on ? 'true' : 'false');
    });
    $area.find('.fc-post-finish-none').toggleClass('fc-selected', !pickedId).attr('aria-pressed', pickedId ? 'false' : 'true');
    var colorSlug = fcPickedFenceColor(String($area.attr('data-fence') || ''));
    $area.find('.fc-post-finish-color').each(function() {
        var on = $(this).attr('data-color') === colorSlug;
        $(this).toggleClass('fc-selected', on).attr('aria-checked', on ? 'true' : 'false');
    });
    fcRenderPostFinishPreview($area, null);
}

/** Tile swatch markup: the entry's photo when set, else its generated SVG. */
function fcPostFinishSwatchHtml(entry) {
    var src = fcPostFinishImageUrl(entry);
    if (src) {
        return $('<img>', { src: src, alt: '', loading: 'lazy' })[0].outerHTML;
    }
    return typeof FCPostFinishSwatches !== 'undefined' ? FCPostFinishSwatches.svg(entry) : '';
}

/** Slat fill for the match preview: the fence colour when picked (first hex of a gradient), else null. */
function fcPostFinishSlatColor(fenceSlug) {
    var colorSlug = fcPickedFenceColor(fenceSlug);
    var swatch = colorSlug ? fcFenceColorSwatches()[colorSlug] : null;
    if (!swatch) {
        return null;
    }
    var hex = /#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(String(swatch.code || ''));
    return { fill: hex ? hex[0] : '#9ea1a4', title: (swatch.title + ' ' + swatch.finish).trim() };
}

/** Redraws the drawer's match preview: two posts in `hover` (or the saved finish) with the fence's slats between. */
function fcRenderPostFinishPreview($area, hover) {
    var $preview = $area.find('.fc-post-finish-preview');
    if (!$preview.length) {
        return;
    }
    var slug = String($area.attr('data-fence') || '');
    var picked = fcPickedPostFinish(slug);
    var entry = hover || (picked ? fcPostFinishEntry(picked.id) : null);
    var slat = fcPostFinishSlatColor(slug);
    var fill = slat ? slat.fill : '#b9bcc0';

    var svg = '<svg viewBox="0 0 240 136" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">';
    svg += '<rect x="0" y="129" width="240" height="7" fill="#d9d6cf"/>';
    // Horizontal slats, as the planner draws Slat Infill.
    for (var y = 22; y + 9 <= 128; y += 13) {
        svg += '<rect x="44" y="' + y + '" width="152" height="9" fill="' + fill + '"/>' +
            '<rect x="44" y="' + y + '" width="152" height="1.5" fill="#fff" opacity="0.35"/>' +
            '<rect x="44" y="' + (y + 7.5) + '" width="152" height="1.5" fill="#000" opacity="0.18"/>';
    }
    [14, 196].forEach(function(x) {
        if (entry) {
            var src = fcPostFinishImageUrl(entry);
            svg += src
                ? '<image href="' + src.replace(/"/g, '&quot;') + '" x="' + x + '" y="8" width="30" height="121" preserveAspectRatio="xMidYMid slice"/>'
                : '<svg x="' + x + '" y="8" width="30" height="121" viewBox="0 0 30 121" preserveAspectRatio="xMidYMid slice">' +
                    (typeof FCPostFinishSwatches !== 'undefined' ? FCPostFinishSwatches.inner(entry, 30, 121) : '') + '</svg>';
            svg += '<rect x="' + x + '" y="8" width="30" height="121" fill="none" stroke="#000" stroke-opacity="0.28"/>';
        } else {
            svg += '<rect x="' + x + '" y="8" width="30" height="121" fill="#eceae6" stroke="#9e9e9e" stroke-dasharray="4 3"/>';
        }
    });
    svg += '</svg>';

    $preview.find('.fc-post-finish-preview__art').html(svg);
    $preview.find('.fc-post-finish-preview__post').text(entry ? entry.name : 'No post finish chosen');
    $preview.find('.fc-post-finish-preview__post-label').text(hover && (!picked || hover.id !== picked.id) ? 'Previewing' : 'Posts');
    $preview.find('.fc-post-finish-preview__slats').text(slat ? slat.title : 'Choose a fence colour to compare.')
        .toggleClass('fc-post-finish-preview__slats--empty', !slat);
}

function fcPostFinishMatches(entry, query) {
    return !query || String(entry.name).toLowerCase().indexOf(query) !== -1;
}

/**
 * Display order for finishes: colour family (neutrals, warm, green, blue, violet), lighter to
 * darker within it, and same-style finishes together inside a lightness band, so like sits with like.
 */
function fcPostFinishDisplayOrder(list) {
    var keyOf = function(f) {
        var m = /^#([0-9a-f]{6})$/i.exec(String((f.colors || {}).base || ''));
        var r = 128;
        var g = 128;
        var b = 128;
        if (m) {
            r = parseInt(m[1].slice(0, 2), 16);
            g = parseInt(m[1].slice(2, 4), 16);
            b = parseInt(m[1].slice(4, 6), 16);
        }
        var mx = Math.max(r, g, b);
        var mn = Math.min(r, g, b);
        var light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        var fam = 0;
        // Enough chroma to read as a colour rather than a white/grey/black.
        if ((mx - mn) / 255 >= 0.09) {
            var d = mx - mn;
            var h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
            h *= 60;
            fam = h < 75 || h >= 330 ? 1 : h < 165 ? 2 : h < 270 ? 3 : 4;
        }
        return { fam: fam, band: Math.round((1 - light) * 12), light: light, pattern: String(f.pattern || ''), name: String(f.name || '') };
    };
    var keys = {};
    list.forEach(function(f) {
        keys[f.id] = keyOf(f);
    });
    // Pinned entries (the fence colours) lead in their set order; the family sort follows.
    var pin = function(f) {
        return f.pinned ? Number(f.pinned) : Infinity;
    };
    return list.slice().sort(function(a, b) {
        var ka = keys[a.id];
        var kb = keys[b.id];
        var pa = pin(a);
        var pb = pin(b);
        if (pa !== pb) {
            return pa === Infinity ? 1 : pb === Infinity ? -1 : pa - pb;
        }
        return (ka.fam - kb.fam) ||
            (ka.band - kb.band) ||
            ka.pattern.localeCompare(kb.pattern) ||
            (kb.light - ka.light) ||
            ka.name.localeCompare(kb.name);
    });
}

function fcPostFinishTile(entry, pickedId) {
    var on = entry.id === pickedId;
    return $('<button>', {
        type: 'button',
        class: 'fc-post-finish-tile' + (on ? ' fc-selected' : ''),
        role: 'radio',
        'aria-checked': on ? 'true' : 'false',
        'aria-label': entry.name,
        'data-id': entry.id
    }).append(
        $('<span>', { class: 'fc-post-finish-tile__swatch', 'aria-hidden': 'true' }).html(fcPostFinishSwatchHtml(entry)),
        $('<span>', { class: 'fc-post-finish-tile__name', 'aria-hidden': 'true' }).text(entry.name)
    );
}

/** Fills the tab counts and the grid: the active category, or every match grouped by category while searching. */
function fcRenderPostFinishGrid($area) {
    var catalog = fcPostFinishCatalog();
    var picked = fcPickedPostFinish(String($area.attr('data-fence') || ''));
    var pickedId = picked ? String(picked.id) : '';
    var query = $.trim(String($area.find('.fc-post-finish-search__input').val() || '')).toLowerCase();
    var active = String($area.attr('data-tab') || '');
    var $panel = $area.find('.fc-post-finish-panel').empty();

    $area.find('.fc-post-finish-tab').each(function() {
        var $tab = $(this);
        var catId = $tab.attr('data-category');
        var count = catalog.finishes.filter(function(f) {
            return f.category === catId && fcPostFinishMatches(f, query);
        }).length;
        var on = !query && catId === active;
        // The count is only computed to fade a tab a search leaves empty; it is not shown.
        $tab.toggleClass('fc-post-finish-tab--active', on)
            .toggleClass('fc-post-finish-tab--none', !count)
            .attr({ 'aria-selected': on ? 'true' : 'false', tabindex: on || (query && catId === catalog.categories[0].id) ? '0' : '-1' });
        if ($tab.hasClass('fc-post-finish-tab--clone')) {
            $tab.attr('tabindex', '-1').removeAttr('aria-selected');
        }
    });

    if (!query) {
        $panel.attr({ 'aria-labelledby': 'fc-post-finish-tab-' + active }).removeAttr('aria-label');
        $('<div>', { class: 'fc-post-finish-grid', role: 'radiogroup', 'aria-label': fcPostFinishCategoryName(active) })
            .append(fcPostFinishDisplayOrder(catalog.finishes.filter(function(f) {
                return f.category === active;
            })).map(function(f) {
                return fcPostFinishTile(f, pickedId);
            }))
            .appendTo($panel);
        return;
    }

    $panel.attr('aria-label', 'Search results').removeAttr('aria-labelledby');
    var found = 0;
    catalog.categories.forEach(function(cat) {
        var items = fcPostFinishDisplayOrder(catalog.finishes.filter(function(f) {
            return f.category === cat.id && fcPostFinishMatches(f, query);
        }));
        if (!items.length) {
            return;
        }
        found += items.length;
        $panel.append(
            $('<p>', { class: 'fc-post-finish-group' }).text(cat.name + ' (' + items.length + ')'),
            $('<div>', { class: 'fc-post-finish-grid', role: 'radiogroup', 'aria-label': cat.name }).append(items.map(function(f) {
                return fcPostFinishTile(f, pickedId);
            }))
        );
    });
    if (!found) {
        $('<p>', { class: 'fc-post-finish-empty', role: 'status' })
            .text('No post finishes match "' + $.trim(String($area.find('.fc-post-finish-search__input').val())) + '".')
            .appendTo($panel);
    }
}

/** Fills and opens the control drawer with the post finish catalog, the way Fence Colour opens it. */
function fcOpenPostFinishDrawer($btn) {
    var slug = fcPostFinishStyleSlug();
    var catalog = fcPostFinishCatalog();
    if (!slug || !catalog.categories.length) {
        return;
    }

    var picked = fcPickedPostFinish(slug);
    var pickedEntry = picked ? fcPostFinishEntry(picked.id) : null;
    // Opens on the saved finish's category; Paint & Coatings is the default before a pick.
    var startTab = pickedEntry ? pickedEntry.category : 'paint';

    // The preview's own colour row: the style's colours, restricted the way Fence Colour restricts them.
    var pfSwatches = fcFenceColorSwatches();
    var pfAllowed = fcAllowedColorsForFenceStyle(slug);
    var $colorRow = $('<dd>', { class: 'fc-post-finish-preview__colors', role: 'radiogroup', 'aria-label': 'Fence colour' }).append(
        (((typeof fc_data !== 'undefined' && fc_data[slug]) || {}).color || []).filter(function(colorSlug) {
            return pfSwatches[colorSlug] && (pfAllowed === null || pfAllowed.indexOf(colorSlug) !== -1);
        }).map(function(colorSlug) {
            var sw = pfSwatches[colorSlug];
            return $('<button>', {
                type: 'button',
                class: 'fc-post-finish-color',
                role: 'radio',
                'aria-checked': 'false',
                'aria-label': (sw.title + ' ' + sw.finish).trim(),
                'data-color': colorSlug
            }).attr('style', 'background:' + sw.code);
        })
    );

    var $tabs = $('<div>', { class: 'fc-post-finish-tabs', role: 'tablist', 'aria-label': 'Post finish categories' });
    catalog.categories.forEach(function(cat) {
        $('<button>', {
            type: 'button',
            class: 'fc-post-finish-tab',
            id: 'fc-post-finish-tab-' + cat.id,
            role: 'tab',
            'aria-controls': 'fc-post-finish-panel',
            'data-category': cat.id
        }).append(
            $('<span>', { class: 'fc-post-finish-tab__thumb', 'aria-hidden': 'true' }).html(fcPostFinishCatSampleHtml(cat.id)),
            $('<span>', { class: 'fc-post-finish-tab__label' }).text(cat.name)
        ).appendTo($tabs);
    });
    // Two cloned runs bracket the real one, so the strip loops; the clones are inert to Tab and readers.
    var $realCards = $tabs.children();
    var fcCloneRun = function() {
        return $realCards.clone()
            .addClass('fc-post-finish-tab--clone')
            .attr({ 'aria-hidden': 'true', role: 'presentation', tabindex: -1 })
            .removeAttr('id aria-controls aria-selected');
    };
    $tabs.prepend(fcCloneRun()).append(fcCloneRun());

    var $area = $('<div>', {
        class: 'fencing-modal-area fencing-modal-area--post-finish',
        'data-field': 'post_finish',
        'data-fence': slug,
        'data-tab': startTab
    }).append(
        $('<div>', { class: 'fencing-modal-header' }).append(
            $('<div>', { class: 'fencing-modal-title fc-font-2' }).text('Post Finish')
        ),
        // Fence Colour's note card (titled, icon-led, grey), kept above the preview rather than at the foot.
        $('<div>', { class: 'fencing-modal-notes' }).append(
            $('<div>', { class: 'row align-items-center' }).append(
                $('<div>', { class: 'col-sm' }).append(
                    $('<div>', { class: 'fc-alert-gray field-note', role: 'note' }).append(
                        $('<label>', { class: 'mb-2 fw-bold' }).append(
                            $('<i>', { class: 'fa-solid fa-circle-exclamation me-1', 'aria-hidden': 'true' }),
                            document.createTextNode('Note')
                        ),
                        $('<div>', { class: 'fc-text-gray fc-modal-note-body' }).text(
                            'Post finishes are for reference only and are not included with the products. Use this as a guide for your existing posts and select the closest match.'
                        )
                    )
                )
            )
        ),
        $('<div>', { class: 'fencing-modal-body fc-font-1 fc-p-0' }).append(
            $('<div>', { class: 'fc-post-finish-preview' }).append(
                $('<div>', { class: 'fc-post-finish-preview__art' }),
                $('<dl>', { class: 'fc-post-finish-preview__text' }).append(
                    $('<dt>', { class: 'fc-post-finish-preview__post-label' }).text('Posts'),
                    $('<dd>', { class: 'fc-post-finish-preview__post' }),
                    $('<dt>').text('Slats'),
                    $('<dd>', { class: 'fc-post-finish-preview__slats' }),
                    $colorRow
                )
            ),
            $('<div>', { class: 'fc-post-finish-toolbar' }).append(
                $('<div>', { class: 'fc-post-finish-search has-clear' }).append(
                    $('<i>', { class: 'fa-solid fa-magnifying-glass', 'aria-hidden': 'true' }),
                    // No name: #fc-control-modal sits inside #fc-planning-form, which posts and restores named fields.
                    $('<input>', {
                        type: 'text',
                        class: 'form-control fc-post-finish-search__input',
                        placeholder: 'Search finishes',
                        autocomplete: 'off',
                        'aria-label': 'Search post finishes'
                    })
                ),
                $('<div>', { class: 'fc-post-finish-cats' }).append(
                    $('<button>', {
                        type: 'button',
                        class: 'fc-post-finish-cats__arrow fc-post-finish-cats__arrow--prev',
                        'aria-label': 'Scroll categories back'
                    }).append($('<i>', { class: 'fa-solid fa-chevron-left', 'aria-hidden': 'true' })),
                    $tabs,
                    $('<button>', {
                        type: 'button',
                        class: 'fc-post-finish-cats__arrow fc-post-finish-cats__arrow--next',
                        'aria-label': 'Scroll categories forward'
                    }).append($('<i>', { class: 'fa-solid fa-chevron-right', 'aria-hidden': 'true' }))
                )
            ),
            $('<div>', { class: 'fc-post-finish-panel', id: 'fc-post-finish-panel', role: 'tabpanel' }),
            // Pinned to the drawer's foot (style.css), so it stays in reach while the finishes scroll.
            $('<div>', { class: 'fc-post-finish-footer' }).append(
                $('<button>', {
                    type: 'button',
                    class: 'fc-post-finish-none' + (picked ? '' : ' fc-selected'),
                    'aria-pressed': picked ? 'false' : 'true',
                    'data-id': ''
                }).append(
                    $('<i>', { class: 'fa-solid fa-ban', 'aria-hidden': 'true' }),
                    $('<span>').text('No Preference - Choose Default')
                )
            )
        )
    );

    $('#fc-control-modal .fc-modal-content').addClass('has-multiple-areas').empty().append($area);
    fcRenderPostFinishGrid($area);
    fcSyncPostFinishDrawer();
    FCModal.open('#fc-control-modal');
    // Swipes and arrow paging both land here; one frame per burst keeps the arrow state current.
    $tabs.on('scroll', function() {
        var el = this;
        if (el.__fcCatRaf) {
            return;
        }
        el.__fcCatRaf = requestAnimationFrame(function() {
            el.__fcCatRaf = 0;
            // A slide resets the loop itself once it lands; jumping a run mid-glide would break it.
            if (!el.__fcSlide) {
                fcNormalizePostFinishStrip(el, false);
            }
            fcSyncPostFinishCatArrows($area);
        });
    });
    // A swipe, wheel or press takes over from a running slide.
    ['wheel', 'touchstart', 'pointerdown'].forEach(function(type) {
        $tabs[0].addEventListener(type, function() {
            fcStopPostFinishSlide(this);
        }, { passive: true });
    });
    // The sticky search and tabs pin just under the sticky header band (style.css).
    $area[0].style.setProperty('--fc-post-finish-head-h', Math.round($area.children('.fencing-modal-header').outerHeight() || 49) + 'px');
    // Centre the saved finish's card in the middle run once the strip has a layout.
    fcCenterPostFinishTab($area.find('.fc-post-finish-tab--active').not('.fc-post-finish-tab--clone')[0], false);
    fcSyncPostFinishCatArrows($area);
    // The drawer swaps content in place, so whichever control lit it before goes dark.
    $('.fc-btn-active').removeClass('fc-btn-active');
    $btn.addClass('fc-btn-active');
}

//----------------------------------------------------------------------------------

// raked panel
function computeOverallraked(value, side, leftRakedBefore, rightRakedBefore) {
    var rakedCount = $('.' + side + '-panel .fencing-panel-item-size').length,
        rakedBefore = (side == 'left_raked') ? leftRakedBefore : rightRakedBefore;

    var fd = getSelectedFenceData();

    var tabInfo = fd.tabInfo,
        slug = fd.info,
        custom_fence = fd.info,
        data = fd.data;

    var mbn = parseInt($('.measurement-box-number').val()),
        raked = 1200 + FENCE.get(slug, 'post');

    if (value != 'none' && rakedCount && rakedBefore == 0) {
        $('.measurement-box-number').val(mbn + raked);
    }

    if (value == 'none' && rakedCount == 0) {
        $('.measurement-box-number').val(mbn - raked);
    }

    // $('.btn-fc-calculate').trigger('click');
    btnCalculate();
}

//----------------------------------------------------------------------------------

/**
 * @TODO - This is a temporary solution
 */
function removeDuplicateCloseBtn() {
    $('.fencing-modal-area ~ .fencing-modal-area .fencing-modal-close').remove();
}

//----------------------------------------------------------------------------------

/**
 * Add Notes or Info if value exists in array
 */
function addNotesOrInfo(el, v) {
    var details = v.info,
        notes = v.notes;

    if (details || notes) {
        if (details) {
            const Item = ({ title, description }) => `<div class="fc-selection-details">
                <label>${title}</label>
                <p>${description}</p>
            </div>`;
            el.append(details.map(Item).join(''));
        }
        if (notes) {
            var hasNoteContent =
                !!notes.image ||
                !!(notes.title && String(notes.title).trim()) ||
                !!(notes.description && String(notes.description).trim());
            if (!hasNoteContent) {
                return;
            }
            notes_html = `<div class="row align-items-center">`;
            if (notes.image) {
                notes_html += `<div class="col-sm-3 note-img"><img src="${notes.image}" class="border rounded p-2 mb-3"></div>`;
            }

            notes_html += `<div class="col-sm">
                <div class="fc-alert-gray field-note">`;
            
            if( notes.title ) {
                notes_html += `<label class="mb-2 fw-bold">
                    <i class="fa-solid fa-circle-exclamation me-1"></i>
                        ${notes.title}
                    </label>`;                
            }

            // The Panel Clamps note carries a {{panel_clamp_ranges}} token rather than literal
            // sizes, so the copy cannot go stale against the panel_clamps ranges it describes.
            var notesDescription = notes.description;
            if (
                typeof notesDescription === 'string' &&
                notesDescription.indexOf('{{panel_clamp_ranges}}') !== -1 &&
                typeof GlassPool !== 'undefined' &&
                typeof GlassPool.clampSizesFromInfo === 'function'
            ) {
                var fdNote = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
                if (fdNote && fdNote.data && fdNote.data.panel_group === 'a') {
                    var clampRanges = GlassPool.clampSizesFromInfo(fdNote.data).map(function(size) {
                        return size.title + ' (' + size.minGapMm + 'mm - ' + size.maxGapMm + 'mm Gap)';
                    }).join('<br>');
                    notesDescription = notesDescription.replace(/{{panel_clamp_ranges}}/gi, clampRanges);
                }
            }

             notes_html += `<div class="fc-text-gray fc-modal-note-body">${notesDescription}</div>
                </div>
            </div>`;

            notes_html += `</div>`;
            el.append(notes_html);
        }
    }
}

//----------------------------------------------------------------------------------

/**
 * The in-field clear control. One place: it is injected on load from here and again from the keyup
 * handler in events.js, and the two copies used to drift.
 *
 * A <button>, not the <i> it used to be - as an icon it could not be tabbed to, could not be fired
 * from the keyboard, and screen readers never announced it at all. type="button" is load-bearing:
 * these fields sit inside #fc-planning-form, where a bare button submits the step. The name carries
 * the field's own label, so a reader moving button to button hears "Clear Mobile" rather than six
 * buttons all called "Clear".
 */
function fcClearButton($input) {
    var label = '';

    try {
        label = $input
            .closest('.fc-label-group, .fc-form-group, .form-group')
            .find('label')
            .not('.error')
            .first()
            .text();
    } catch (e) {}

    label = $.trim(String(label || '').replace(/\*/g, ''));

    var name = label ? 'Clear ' + label : 'Clear this field';

    /* Built through jQuery rather than concatenated, so the label lands in the attribute escaped. */
    return $('<button/>', {
        type: 'button',
        /* Out of the tab order: Tab through the form should walk the fields, not stop on a clear
           button between every one of them. Still focusable programmatically, still clickable, and
           still announced in a screen reader's element list - and Escape in the field clears it
           without a pointer (fcHasClearEscape in events.js). */
        tabindex: -1,
        'class': 'fa-solid fa-circle-xmark form-control-clear',
        'aria-label': name
    });
}

function loadClearForm() {
    $('.has-clear .form-control').each(function() {
        var _this = $(this);
        if (_this.val()) {
            _this.siblings('.form-control-clear').remove();
            _this.after(fcClearButton(_this));
        }
    });
}

/**
 * Glass-solver auto-fit state. `pending` dedupes the two render sites that both report the
 * same failed calc in one pass; `setTo`/`attempts` stop a loop if a solver-suggested length
 * ever fails on the retry (it should not - candidates are solver-verified).
 */
var fcGlassOalAutoFit = { pending: false, setTo: null, attempts: 0 };

/**
 * Render the calc solver message ('.err-message', Step 3).
 *
 * When the glass solver fails but reports a verified buildable length (selected_values
 * .closest_lengths), the planner no longer shows the red error: it snaps Overall Length to
 * the nearest working value, re-runs the normal Calculate flow, and announces the change in
 * the top-right toast. The red error remains the fallback for failures with no known fix.
 * Calculation logic is untouched - this is the same correction the customer used to type in
 * by hand.
 */
function fcApplyCalcSolutionMessage(calc) {
    var msg = (calc && calc.selected_values && calc.selected_values.message) || '';

    if (!msg) {
        $('.err-message').html('');
        fcGlassOalAutoFit.setTo = null;
        fcGlassOalAutoFit.attempts = 0;
        return;
    }

    // An auto-fit is already scheduled for this pass - keep the error hidden, the retry decides.
    if (fcGlassOalAutoFit.pending) {
        $('.err-message').html('');
        return;
    }

    var $box = $('.measurement-box-number').first();
    var entered = parseInt(String($box.val() || '').replace(/,/g, ''), 10);

    // Manual edit since our last fix - the guard belongs to the old value.
    if (fcGlassOalAutoFit.setTo !== null && entered !== fcGlassOalAutoFit.setTo) {
        fcGlassOalAutoFit.setTo = null;
        fcGlassOalAutoFit.attempts = 0;
    }

    var target = fcPickClosestBuildableLength(calc.selected_values.closest_lengths, entered, $box);

    if (!target || fcGlassOalAutoFit.attempts >= 1) {
        $('.err-message').html(msg);
        return;
    }

    fcGlassOalAutoFit.pending = true;
    fcGlassOalAutoFit.setTo = target;
    fcGlassOalAutoFit.attempts += 1;
    $('.err-message').html('');

    // Deferred so the failing calculate pass finishes rendering before the corrected one starts.
    setTimeout(function() {
        fcGlassOalAutoFit.pending = false;

        $('.measurement-box-number').val(target).attr('data-last', String(target));

        if (typeof popupToast === 'function') {
            popupToast(
                'Overall Length adjusted',
                'Glass panels can\'t be cut to fit <b>' + fcFormatMm(entered) + ' mm</b> exactly, so ' +
                    'Overall Length was set to <b>' + fcFormatMm(target) + ' mm</b> — the closest ' +
                    'length that works.',
                'GP-FIT'
            );
        }

        // The gesture that reached here is still the customer's: the failing pass cleared the
        // clamp arm, so re-arm before the corrected solve or the length they just accepted
        // would never offer its gap adjustment.
        if (typeof GlassPool !== 'undefined' && typeof GlassPool.armClampPrompt === 'function') {
            GlassPool.armClampPrompt();
        }

        if (typeof btnCalculate === 'function') {
            btnCalculate();
        } else {
            $('.btn-fc-calculate').first().trigger('click');
        }
    }, 0);
}

/** No Post fit state: the same shape and job as fcGlassOalAutoFit above. */
var fcNoPostFit = { pending: false, setTo: null, attempts: 0 };

/**
 * No Post ends with Even panels: a panel can't be wider than its option, so once the freed post
 * width no longer fits (selected_values.no_post_shortfall) the panels cover less than the length
 * entered - a 2,500 wall-to-wall run of 2400W panels is 2,400. The panels are right as drawn; it
 * is the Overall Length that follows them, as it already does for the gate and step-up minimums
 * and the glass auto-fit above: lowered to what the panels cover, re-run through the normal
 * Calculate flow, and announced in the top-right toast. One attempt per entered value, so a
 * shortfall the retry somehow keeps can never loop.
 */
function fcApplyNoPostFitLength(calc) {
    var shortfall = parseInt(calc && calc.selected_values && calc.selected_values.no_post_shortfall, 10) || 0;

    if (!shortfall) {
        fcNoPostFit.setTo = null;
        fcNoPostFit.attempts = 0;
        return false;
    }

    if (fcNoPostFit.pending) {
        return true;
    }

    var $box = $('.measurement-box-number').first();
    if (!$box.length) {
        return false;
    }
    var entered = parseInt(String($box.val() || '').replace(/,/g, ''), 10);

    // Manual edit since our last fix - the guard belongs to the old value.
    if (fcNoPostFit.setTo !== null && entered !== fcNoPostFit.setTo) {
        fcNoPostFit.setTo = null;
        fcNoPostFit.attempts = 0;
    }

    var target = entered - shortfall;
    var min = parseInt($box.attr('data-min') || '', 10);
    if (
        !Number.isFinite(entered) ||
        !(target > 0) ||
        (Number.isFinite(min) && target < min) ||
        fcNoPostFit.attempts >= 1
    ) {
        return false;
    }

    var stock = parseInt(calc.long_panel && calc.long_panel.length, 10) || 0;

    fcNoPostFit.pending = true;
    fcNoPostFit.setTo = target;
    fcNoPostFit.attempts += 1;

    // Deferred so the render that found the shortfall finishes before the corrected one starts.
    setTimeout(function() {
        fcNoPostFit.pending = false;

        $('.measurement-box-number').val(target).attr('data-last', String(target));

        if (typeof popupToast === 'function') {
            popupToast(
                FENCE.settings.message.oal_changed,
                FENCE.settings.message.no_post_fit
                    .replace(/{{stock}}/gi, fcFormatMm(stock))
                    .replace(/{{from}}/gi, fcFormatMm(entered))
                    .replace(/{{overall}}/gi, fcFormatMm(target)),
                'NP'
            );
        }

        if (typeof btnCalculate === 'function') {
            btnCalculate();
        } else {
            $('.btn-fc-calculate').first().trigger('click');
        }
    }, 0);

    return true;
}

/**
 * Glass pool: the panel-to-panel clamp status line under the diagram, the dimmed-bars diagram
 * state and (planner) the gap-adjustment prompt - GlassPool.applyClampMessage does the work.
 *
 * Only the post-persist render site in z_fence.js passes a calc. updateOverAllLength() reports
 * the same solve, but from inputs btnCalculate() has not stored yet, and a prompt built on
 * those offered an adjustment for a layout the customer was never shown. `calc === null` (and
 * any non-glass fence) clears the line, so a gate-only section or a style switch does not keep
 * the last glass message.
 */
function fcApplyGlassClampMessage(calc, fd) {
    if (typeof GlassPool === 'undefined' || typeof GlassPool.applyClampMessage !== 'function') {
        return;
    }
    if (!fd || !fd.data) {
        return;
    }
    GlassPool.applyClampMessage(fd.data.panel_group === 'a' ? calc : null, fd);
}

/**
 * Nearest of the solver's shortenTo/extendTo to what the customer entered, respecting the
 * input's data-min/data-max. Tie prefers shortening - never silently plans past the space
 * the customer measured.
 */
function fcPickClosestBuildableLength(closest, entered, $box) {
    if (!closest || !Number.isFinite(entered)) {
        return 0;
    }

    var min = parseInt($box.attr('data-min') || '', 10);
    var max = parseInt($box.attr('data-max') || '', 10);

    var candidates = [closest.shortenTo, closest.extendTo].filter(function(mm) {
        if (!Number.isFinite(mm) || mm <= 0 || mm === entered) {
            return false;
        }
        if (Number.isFinite(min) && mm < min) {
            return false;
        }
        if (Number.isFinite(max) && mm > max) {
            return false;
        }
        return true;
    });

    if (!candidates.length) {
        return 0;
    }

    candidates.sort(function(a, b) {
        var d = Math.abs(entered - a) - Math.abs(entered - b);
        return d !== 0 ? d : a - b; // tie: smaller (shorten) first
    });

    return candidates[0];
}

/** 1234567 -> "1,234,567" for toast copy. */
function fcFormatMm(mm) {
    return String(mm).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

//----------------------------------------------------------------------------------

/**
 * Gate / step-up counts from the saved plan while nothing is drawn. A rejected Calculate (empty box, over the
 * maximum) wipes the drawing but keeps the plan, and counting the drawing then let 300 through on a 1,110 gate run.
 */
function fcSavedPartsWhenNothingDrawn(calc) {
    var $drawing = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelContainer : '.fencing-panel-container');
    if (!$drawing.length || $drawing.children().length) {
        return null;
    }
    if (!calc) {
        try {
            calc = calculate_fences();
        } catch (eCalc) {
            return null;
        }
    }
    if (!calc || !calc.gate) {
        return null;
    }
    return {
        gate: calc.gate.count > 0 ? 1 : 0,
        raked: (calc.left_raked?.width > 0 ? 1 : 0) + (calc.right_raked?.width > 0 ? 1 : 0)
    };
}

function updateOverAllLength(data) {
    var _mbn = $('.measurement-box-number'),
        mbn = parseInt(_mbn.val()),
        lastMbn = parseInt(_mbn.attr('data-last')),
        lastMbn = HELPER.isNaNtoZero(lastMbn) == 0 ? mbn : lastMbn;

    /** Step 2 Gate ONLY uses this sentinel in the overall field; do not treat it as "user length > gate". */
    var mbnRawDisplay = parseInt(String(_mbn.val() || '').replace(/,/g, ''), 10);
    var fcGateOnlyPlaceholderMm = 9999;

    var fd = getSelectedFenceData();

    var slug = fd.slug,
        tab = fd.tab,
        custom_fence = fd.info,
        info = fd.data;

    // Slat Fence: overall length is entered from a reference line, so calculations
    // use an effective overall (entered + offset), but we keep showing entered.
    var width_dimension_offset =
        typeof SlatFence !== 'undefined' ? SlatFence.getWidthDimensionOffset(fd) : 0;
    if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(slug)) {
        mbn = parseInt(mbn, 10) + width_dimension_offset;
        lastMbn = parseInt(lastMbn, 10) + width_dimension_offset;
    }

    var calc = calculate_fences();

    // Nothing drawn: the saved plan says what is on the run (fcSavedPartsWhenNothingDrawn).
    var savedParts = fcSavedPartsWhenNothingDrawn(calc);

    var hasGate = data?.gate ? data.gate : savedParts ? savedParts.gate : $('.fencing-panel-gate').length,
        hasRaked = data?.raked ? data.raked : savedParts ? savedParts.raked : $('.raked-panel-container').length,
        panel_item = $('.panel-item:not(.fencing-panel-gate,.fencing-raked-panel)').length;

    var raked = gate = overall = adjustGap = left_side_width_post = right_side_width_post = 0;

    var minusPosts = FENCE.minus_posts(fd.info),
        post_panel = FENCE.get(slug, 'post');

    var left_side_width = HELPER.sideOptionValue('left', custom_fence, info),
        right_side_width = HELPER.sideOptionValue('right', custom_fence, info);

    if( left_side_width >= 0 || right_side_width >= 0) {
       post = FENCE.get(slug, 'post');
       left_side_width = (left_side_width >= 0 ? post-left_side_width : 0);
       right_side_width = (right_side_width >= 0 ? post-right_side_width : 0);

       left_side_width_post = (left_side_width >= 0 ? post-left_side_width : post_panel);
       right_side_width_post = (right_side_width >= 0 ? post-right_side_width : post_panel);

       adjustGap = left_side_width + right_side_width;        
    }

    // With raked and gate
    // Post fences take one step-up as two: footprint + their own post. The fixed 50 + 1,200 + 50 put Barr (25mm posts) 25mm over.
    if( hasRaked == 1 && info.panel_group == 'a' ) {
        raked = hasRaked * FENCE.get('item', 'raked');       
    } else {
        raked = (hasRaked * FENCE.get('item', 'raked_post')) + post_panel;                  
    }

    if( hasGate ) {
        gate = FENCE.get(slug, 'gate');
    }

    // Is custom gate
    var gate_data = fd.info.filter(function(item) {
        return item.control_key == 'gate';
    });

    isCustomGate = gate_data[0]?.settings?.fields?.find(obj => obj['key'] === "use_std" && obj['val'] === false );

    gateOnly = gate_data[0]?.settings?.gateOnly;

    // A style without custom gates (Glass Pool, Premium Perforated) must not be told to switch to one.
    var offersCustomGate = !!info?.settings?.gate?.custom;


    if (
        FENCE.isGateMinOalStyle(slug) ||
        gateOnly ||
        (panel_item == 0 && !hasRaked) ||
        (hasGate && !hasRaked)
    ) {
        fence_gate_posts_gaps = parseInt(FENCE.get(slug, 'gate_posts_gaps'), 10);
    } else {
        fence_gate_posts_gaps = parseInt(FENCE.get(slug, 'gate_post_gaps'), 10);
    }


    var slatGateOpeningMm = 0;
    if (typeof SlatFence !== 'undefined' && SlatFence.isMainSlatSlug(slug) && gate_data.length) {
        slatGateOpeningMm = SlatFence.getGateOpeningWidthMm(slug, gate_data, calc);
    }

    if( isCustomGate ) {
        gate =
            slatGateOpeningMm > 0
                ? slatGateOpeningMm + fence_gate_posts_gaps
                : parseInt(gate_data[0]?.settings.size, 10) + fence_gate_posts_gaps;
    }

    gate_posts_gaps =
        slatGateOpeningMm > 0
            ? slatGateOpeningMm + fence_gate_posts_gaps
            : parseInt(gate_data[0]?.settings.size, 10) + fence_gate_posts_gaps;


    // is glass fence
    
	if( info.panel_group == 'a' ) {
        var gate_hinge_type = gate_data[0]?.settings?.fields.find(function(item) {
            return item.key == 'gate_hinge_type';
        });

        var gate_hinge_types = info.settings.gate.fields.find(function(item) {
            return item.slug == 'gate_hinge_type';
        });
        var ght = gate_hinge_types.options.find(function(item) {
            return item.slug == gate_hinge_type?.val;
        });

        var gate = parseInt(gate_data[0]?.settings?.size),
       		gate_posts_gaps = gate + ght?.gap?.hinge + ght?.gap?.latch,
       		adjustGap = 0;
	}



        
    var stdGateMinOverallMm = null;
    var customGateMinOverallMm = null;
    if (FENCE.isGateMinOalStyle(slug) && gate_data.length) {
        if (!isCustomGate) {
            stdGateMinOverallMm = FENCE.getStdGateMinOverallPhysicalMm(fd);
        } else {
            var customLeaf = FENCE.resolveCustomGateLeafWidthMm(fd);
            if (
                customLeaf &&
                typeof SlatFence !== 'undefined' &&
                SlatFence.isMainSlatSlug(slug) &&
                typeof SlatFence.computeDisplayOverallFromGateLeafMm === 'function'
            ) {
                customGateMinOverallMm = SlatFence.computeDisplayOverallFromGateLeafMm(fd, customLeaf, {
                    isDouble: FENCE.isDoubleGate(gate_data)
                });
            } else if (customLeaf) {
                customGateMinOverallMm = FENCE.getCustomGateMinOverallPhysicalMm(
                    fd,
                    customLeaf,
                    FENCE.isDoubleGate(gate_data)
                );
            }
        }
    }

    // GATE ONLY + STD | ON POST CHANGED
    if(gateOnly && !isCustomGate ||
        gateOnly && !isCustomGate && data?.removePost) {

        // Slat: a longer typed length becomes a custom gate up to the widest gate + its spacing; rerun on that gate.
        if (!data?.removePost && typeof SlatFence !== 'undefined' && SlatFence.promoteStep2GateOnlyStdFromOverall(fd)) {
            return updateOverAllLength(data);
        }

        // Compare to full gate-only min overall (posts/spacing), not gate opening alone — otherwise
        // after the 9999 placeholder is replaced with computed min OAL (e.g. Glass Pool), the next
        // calculate pass sees mbn > gateOpening and wrongly clears Gate ONLY.
        var gateOnlyMinOverallStd =
            stdGateMinOverallMm != null
                ? stdGateMinOverallMm
                : gate_posts_gaps - minusPosts - adjustGap;
        var shouldClearGateOnlyOal =
            !data?.removePost &&
            !Number.isNaN(mbnRawDisplay) &&
            mbnRawDisplay !== fcGateOnlyPlaceholderMm &&
            Number.isFinite(gateOnlyMinOverallStd) &&
            mbn > gateOnlyMinOverallStd &&
            mbn > lastMbn;

        if (shouldClearGateOnlyOal) {
            updateGateOnly(false);
            if (typeof checkGateOnly === 'function') {
                checkGateOnly();
            }
        } else if (mbn <= lastMbn || data?.removePost) {
            var overall =
                stdGateMinOverallMm != null
                    ? stdGateMinOverallMm
                    : gate_posts_gaps - minusPosts - adjustGap;

            var msg = (offersCustomGate ? FENCE.settings.message.min_gate_only : FENCE.settings.message.min_gate_only_no_custom)
                .replace(/{{overall}}/gi, overall);

            if(overall != mbn && !isNaN(overall))
                popupToast("Important", msg, 'STD');
        }
    }      

    // GATE ONLY + CUSTOM GATE | ON POST CHANGED
    if(gateOnly && isCustomGate ||
        gateOnly && isCustomGate && data?.removePost) {

        var gateOnlyMinOverallCg =
            customGateMinOverallMm != null
                ? customGateMinOverallMm
                : gate_posts_gaps - minusPosts;
        var slatGoCustom =
            typeof SlatFence !== 'undefined' &&
            SlatFence.isMainSlatSlug(slug) &&
            gateOnly &&
            isCustomGate;

        if (slatGoCustom) {
            try {
                updateGateOnly(true);
            } catch (eGoKeepCg) {}
            if (typeof checkGateOnly === 'function') {
                checkGateOnly();
            }
        } else {
            var shouldClearGateOnlyOalCg =
                !data?.removePost &&
                !Number.isNaN(mbnRawDisplay) &&
                mbnRawDisplay !== fcGateOnlyPlaceholderMm &&
                Number.isFinite(gateOnlyMinOverallCg) &&
                mbn > gateOnlyMinOverallCg &&
                mbn > lastMbn;

            if (shouldClearGateOnlyOalCg) {
                updateGateOnly(false);
                if (typeof checkGateOnly === 'function') {
                    checkGateOnly();
                }
            } else if (mbn <= lastMbn || data?.removePost) {
                var overall =
                    customGateMinOverallMm != null
                        ? customGateMinOverallMm
                        : gate_posts_gaps - minusPosts;

                var msg = FENCE.settings.message.min_gate_only
                    .replace(/{{overall}}/gi, overall);

                if(overall != mbn && !isNaN(overall))
                    popupToast("Important", msg, 'CG');
            }
        }

    } 



    // GATE BAND: from just above the gate minimum to the first length with room for a post and the
    // narrowest panel there is no layout. The run drew the gate alone with the rest unaccounted for,
    // or a 1-85mm sliver billed as a full panel and a post (1,200 on Flat Top: a 40mm panel). The
    // Overall Length goes back to the gate run instead - the owner's rule for No Post ends, what the
    // parts cover - and the toast names the next size up and the custom gate for an exact fit.
    // Glass has its own gate model (hinge panel, flexible gaps) and is left out.
    //
    // The gate span with ONE post, the post it shares with the next part: a standard gate's
    // FENCE.get(slug, 'gate') is that already, but a custom gate's `gate` above carries
    // gate_posts_gaps (two posts) while the step-up span holds the post between them, so raked + gate
    // counted it twice (2,240 for a 1300H step-up and an 800 custom gate whose run is 2,190). The
    // RAKED + GATE minimum below uses the same figure, so the two rules can never fight over a length.
    var gateOnePostMm = isCustomGate
        ? (slatGateOpeningMm > 0 ? slatGateOpeningMm : parseInt(gate_data[0]?.settings?.size, 10)) +
            (parseInt(FENCE.get(slug, 'gate_post_gaps'), 10) || 0)
        : gate;
    var rakedGateMinMm = (raked + gateOnePostMm) - minusPosts;
    var isSlatBand = typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(slug);
    var gateBandMin = null;
    var gateBandNext = null;
    if (hasGate && !gateOnly && info?.panel_group == 'b') {
        gateBandMin = hasRaked
            ? rakedGateMinMm
            : isCustomGate
                ? (customGateMinOverallMm != null ? customGateMinOverallMm : gate_posts_gaps - minusPosts)
                : (stdGateMinOverallMm != null ? stdGateMinOverallMm : gate_posts_gaps - minusPosts);
        var minPanelOnGate = parseInt(FENCE.get(slug, 'minPanelWidthOnGate'), 10) || 86;
        gateBandNext = gateBandMin + post_panel + minPanelOnGate;
        // Slat types its length to a reference line (Outside: outside of posts, the default;
        // Centre-line: post centres, half a post less per end post), while both minimums above are outside to
        // outside (computeDisplayOverallFromGateLeafMm says so despite its name): move the minimum
        // onto the typed line. Its first length with a panel is its own gate-only test
        // (SlatFence.isWithinGateOnlyOverallRange: typed + offset - gate span - step-ups >= 86), which gives a
        // No Post end no credit: quote that rather than promise a panel it will not lay.
        if (isSlatBand && Number.isFinite(width_dimension_offset)) {
            gateBandMin = SlatFence.outsideToTypedLineMm(fd, gateBandMin);
            // raked - post_panel: the step-ups' footprints (calc.js C9 + C10). Left out, next fell under min and 2,465-2,500 drew 2,365.
            gateBandNext = SlatFence.getSlatGateCalcC8Mm(slug, gate_data, post_panel) + (raked - post_panel) + minPanelOnGate - width_dimension_offset;
        }
    }
    var inGateBand =
        gateBandMin != null && Number.isFinite(gateBandMin) && gateBandMin > 0 &&
        Number.isFinite(gateBandNext) && mbnRawDisplay > gateBandMin && mbnRawDisplay < gateBandNext;
    var gateBandMsg = function() {
        var text = !offersCustomGate
            ? FENCE.settings.message.gate_band_no_custom
            : isCustomGate
                ? FENCE.settings.message.gate_band_custom
                : FENCE.settings.message.gate_band;
        return text
            .replace(/{{next}}/gi, fcFormatMm(gateBandNext))
            .replace(/{{overall}}/gi, fcFormatMm(gateBandMin));
    };

    // Beside a step-up both gate rules write the gate + step-up minimum: word it as RAKED + GATE does, not "for a GATE".
    var gateRakedWording = hasRaked && gateBandMin != null && !inGateBand;
    var gateRakedMsg = function(overall) {
        return FENCE.settings.message.min_gate_raked
            .replace(/{{overall}}/gi, overall)
            .replace(/{{hasRaked}}/gi, hasRaked);
    };

    // STD GATE + PANEL ITEM | ON POST CHANGED
    var stdGateMinCompare =
        stdGateMinOverallMm != null
            ? stdGateMinOverallMm
            : gate_posts_gaps - minusPosts;
    if (
        !isCustomGate &&
        hasGate &&
        ((panel_item > 0 && mbn < stdGateMinCompare) ||
            (panel_item == 0 && mbn < stdGateMinCompare) ||
            (panel_item == 0 && data?.removePost))
    ) {

        // Slat: the minimum on its typed line (gateBandMin), not the outside figure (Centre-line read 50mm over). Beside
        // a step-up too: the gate alone (1,060) left a No Post toggle to the step-up rule, which wrote 1,250 for 2,310.
        var overall = gateBandMin != null && (isSlatBand || hasRaked)
            ? gateBandMin
            : stdGateMinOverallMm != null
                ? stdGateMinOverallMm
                : gate_posts_gaps - minusPosts - adjustGap;

        // Slat arrives here from above its physical minimum: that is the gate band, not a short run.
        var msg = inGateBand
            ? gateBandMsg()
            : gateRakedWording
                ? gateRakedMsg(overall)
                : (offersCustomGate ? FENCE.settings.message.min_gate_custom : FENCE.settings.message.min_gate)
                    .replace(/{{overall}}/gi, overall);

        // Not when the box already shows the minimum: Slat's offset makes mbn read under it even
        // then, and the repeat toast overwrote the band wording from the pass that moved the length.
        if(overall != mbn && overall != mbnRawDisplay && !isNaN(overall))
            popupToast(inGateBand || gateRakedWording ? FENCE.settings.message.oal_changed : "Important", msg, 'STD+P');

    } 

    // CUSTOM GATE + PANEL ITEM | ON POST CHANGED
    var customGateMinCompare =
        customGateMinOverallMm != null
            ? customGateMinOverallMm
            : gate_posts_gaps - minusPosts;
    if (
        isCustomGate &&
        hasGate &&
        ((panel_item > 0 && mbn < customGateMinCompare) ||
            (panel_item == 0 && mbn < customGateMinCompare) ||
            (panel_item == 0 && data?.removePost))
    ) {

        // Slat: on its typed line and with the band wording, as the standard-gate block above (and beside a step-up).
        var overall = gateBandMin != null && (isSlatBand || hasRaked)
            ? gateBandMin
            : customGateMinOverallMm != null
                ? customGateMinOverallMm
                : gate_posts_gaps - minusPosts;

        var msg = inGateBand
            ? gateBandMsg()
            : gateRakedWording
                ? gateRakedMsg(overall)
                : FENCE.settings.message.min_gate_custom
                    .replace(/{{overall}}/gi, overall);

        if(overall != mbn && overall != mbnRawDisplay && !isNaN(overall))
            popupToast(inGateBand || gateRakedWording ? FENCE.settings.message.oal_changed : "Important", msg, 'CG+P');

    } 


    // GATE BAND (see gateBandMin above): nothing else moved the length, so the gate run it is.
    if (inGateBand && !overall) {
        var overall = gateBandMin;

        popupToast(FENCE.settings.message.oal_changed, gateBandMsg(), 'GB');
    }

    // STEP-UP BAND: as GATE BAND, but beside a step-up with no gate (1,301-1,435 drew 1,300 short or a 1-85mm sliver).
    // A gate run is GATE BAND's; Glass has its own step-up model and is left out.
    var stepUpBandMin = raked - minusPosts;
    // Slat: on mbn's line (its typed line + the Width Dimension offset). Against the outside 1,300, 1,300 Outside wrote 1,400 and laid a 50mm sliver.
    if (isSlatBand && Number.isFinite(width_dimension_offset)) {
        stepUpBandMin = SlatFence.outsideToTypedLineMm(fd, stepUpBandMin) + width_dimension_offset;
    }
    var stepUpBandNext = stepUpBandMin + post_panel + (parseInt(FENCE.get('item', 'min_panel_width'), 10) || 86);
    // Slat lays no panel until mbn passes the step-ups' footprints (calc.js slatSpan > 0): both ends No Post drew 1,200 at 1,336-1,350.
    if (isSlatBand && Number.isFinite(width_dimension_offset)) {
        stepUpBandNext = Math.max(stepUpBandNext, raked - post_panel + 1);
    }
    var inStepUpBand =
        hasRaked && !hasGate && !gateOnly && info?.panel_group == 'b' &&
        mbn > stepUpBandMin && mbn < stepUpBandNext;
    // The toasts quote the typed line (width_dimension_offset is 0 off Slat).
    var stepUpBandMsg = function() {
        return FENCE.settings.message.step_up_band
            .replace(/{{next}}/gi, fcFormatMm(stepUpBandNext - width_dimension_offset))
            .replace(/{{overall}}/gi, fcFormatMm(stepUpBandMin - width_dimension_offset));
    };

    // RAKED + PANEL ITEM (a No Post toggle on a gate run is the gate rules': this wrote the step-up alone, 1,250 for 2,310)
    if(hasRaked && panel_item > 0 && mbn < stepUpBandMin ||
        hasRaked && panel_item == 0 && mbn < stepUpBandMin ||
        hasRaked && panel_item == 0 && data?.removePost && !hasGate) {
        
        // Post fences: the side terms put a No Post end's post back, raising a 1,250 run to 1,300. Glass keeps
        // them: there they carry its spacing and clamp ends, and its auto-fit settles on what they give.
        var overall = stepUpBandMin + (info.panel_group == 'a' ? left_side_width_post + right_side_width_post : 0);

        // Turning on No Post lowers a run at the old minimum into the band (1,300 -> 1,250): its wording, not "Minimum".
        var msg = inStepUpBand
            ? stepUpBandMsg()
            : FENCE.settings.message.min_raked
                .replace(/{{overall}}/gi, overall - width_dimension_offset)
                .replace(/{{hasRaked}}/gi, hasRaked);

        if(overall != mbn && !isNaN(overall)) 
            popupToast(FENCE.settings.message.oal_changed, msg, 'SU');

    } 

    // STEP-UP BAND (see stepUpBandMin above): nothing else moved the length, so the step-up run it is.
    if (inStepUpBand && !overall) {
        var overall = stepUpBandMin;

        popupToast(FENCE.settings.message.oal_changed, stepUpBandMsg(), 'SUB');
    }

    // RAKED + GATE (rakedGateMinMm: the gate counted with one post, see GATE BAND above)
    // Slat: its typed-line minimum (gateBandMin), compared on mbn's line. Centre-line wrote the outside 2,365.
    var rakedGateMinTyped = isSlatBand && gateBandMin != null ? gateBandMin : rakedGateMinMm;
    if(hasGate && hasRaked && panel_item > 0 && mbn < rakedGateMinTyped + width_dimension_offset ||
        hasGate && hasRaked && panel_item == 0 && mbn < rakedGateMinTyped + width_dimension_offset ||
        data?.removePost && hasRaked && gateOnly ) {

        var overall = rakedGateMinTyped;

        var msg = FENCE.settings.message.min_gate_raked
            .replace(/{{overall}}/gi, overall)
            .replace(/{{hasRaked}}/gi, hasRaked);

        if(overall != mbn && !isNaN(overall)) 
            popupToast(FENCE.settings.message.oal_changed, msg, 'R+G');

    } 

/* 
    var gate_hinge_panel_width = gate_data[0]?.settings?.fields.find(function(item) {
        return item.key == 'gate_hinge_panel_width';
    });

    var gate_panel_width = gate_data[0]?.settings?.fields.find(function(item) {
        return item.key == 'gate_width';
    });

    gate_hinge_panel = parseInt(gate_hinge_panel_width?.val) + parseInt(gate_panel_width?.val);


    var edit_spacing_data = fd.info.filter(function(item) {
        return item.control_key === 'edit_spacing';
    });

    var gate_swing = gate_data[0]?.settings?.fields.find(function(item) {
        return item.key == 'gate_hinge_position';
    });


   var glass_overall = gate_hinge_panel;

    console

    var gate_placement = gate_data[0]?.settings?.placement;


    if(!gateOnly && mbn < glass_overall && gate_swing.val.includes('left') && gate_placement == 0 || 
       !gateOnly && mbn < glass_overall && gate_swing.val.includes('right') && gate_placement == -1 ) {

        var overall = glass_overall;

        var msg = FENCE.settings.message.min_gate_hinge
            .replace(/{{overall}}/gi, overall);

        if(overall != mbn && !isNaN(overall)) 
            popupToast(FENCE.settings.message.oal_changed, msg, 'G+H');

    }
*/
	
	if( !gateOnly ) {
		fcApplyCalcSolutionMessage(calc);
	} else {
		$('.err-message').html('');
		// Clear only: this runs before btnCalculate persists Step 2, so the clamp line and
		// prompt are left to the post-persist render site (z_fence.js).
		if (typeof fcApplyGlassClampMessage === 'function') {
			fcApplyGlassClampMessage(null, fd);
		}
	}

    var slatGoCustomSkipOalRewrite =
        typeof SlatFence !== 'undefined' &&
        SlatFence.isMainSlatSlug(slug) &&
        gateOnly &&
        isCustomGate;

    // The band compares the typed figure, so a Slat entry exactly one width offset above its minimum
    // (1,215 Outside) has mbn == overall yet still has to be written back.
    if (overall && !isNaN(overall) && (overall != mbn || (inGateBand && overall != mbnRawDisplay)) && !slatGoCustomSkipOalRewrite) {
       if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(slug)) {
            var dispOv = overall;
            if (!hasGate) {
                dispOv = SlatFence.getDisplayOverallLength(slug, overall, width_dimension_offset);
            }
            _mbn.val(dispOv);
            _mbn.attr('data-last', String(dispOv));
       } else if (FENCE.isGateMinOalStyle(slug) && hasGate) {
            _mbn.val(overall);
            _mbn.attr('data-last', String(overall));
       } else {
            _mbn.val(overall);
            _mbn.attr('data-last', String(overall));
       }
    }

    if (data?.removePost && FENCE.isGateMinOalStyle(slug) && hasGate) {
        try {
            FENCE.syncGateOverallOnPostChange(fd);
        } catch (eGatePostOal) {}
    }

}

//----------------------------------------------------------------------------------

/** Sync Step 2 Overall Length to gate minimum (STD or custom) for planner gate styles. */
function fcSyncGateMinOverallLength(fd, opts) {
    opts = opts || {};
    fd =
        fd ||
        (typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null);
    if (!fd || !FENCE.isGateMinOalStyle(fd.slug)) {
        return false;
    }
    if (FENCE.isCustomGateFd(fd)) {
        return FENCE.syncOverallFromCustomGateWidth(fd, opts);
    }
    if (FENCE.isStdGateFd(fd)) {
        return FENCE.syncOverallFromStdGateWidth(fd, opts);
    }
    return false;
}

//----------------------------------------------------------------------------------

function checkGateOnly() {
    var fd = getSelectedFenceData(),
        slug = fd.slug,
        tab = fd.tab;

    var gate_data = fd.info.filter(function(item) {
        return item.control_key == 'gate';
    });

    var segGo = !!(gate_data[0]?.settings?.gateOnly);
    var tabGo = false;
    if (fd.tabInfo && fd.tabInfo[0]) {
        tabGo = !!fcGetStep2GateOnlyForStyle(tab, slug, fd.tabInfo[0]);
        if (
            !tabGo &&
            fd.tabInfo[0].gateOnly &&
            !fcStyleHasExplicitGateOnlyFlag(fd.tabInfo[0], slug)
        ) {
            tabGo = true;
        }
    }
    if (tabGo && !segGo && gate_data.length) {
        try {
            var key = 'custom_fence-' + tab + '-' + slug;
            var cf = JSON.parse(localStorage.getItem(key));
            if (cf) {
                for (var gi = 0; gi < cf.length; gi++) {
                    if (cf[gi].control_key === 'gate') {
                        cf[gi].settings = cf[gi].settings || {};
                        cf[gi].settings.gateOnly = true;
                    }
                }
                localStorage.setItem(key, JSON.stringify(cf));
            }
        } catch (eSync) {}
    }

    var value = !!(segGo || tabGo);

    // Before the UI is synced: a gate-only glass run has no glass to clamp to, so the ends go
    // back to "Gap" whichever path set the flag.
    if (value && typeof fcGlassPoolForceGateOnlySideGap === 'function') {
        fcGlassPoolForceGateOnlySideGap(tab, slug, fd.data);
    }

    $('[name="gate_only"]').prop('checked', value);

    $('[name="gate_only"]').each(function() {
        var wrap = $(this).closest('.fc-select-2');
        if (value) {
            wrap.addClass('fc-selected');
        } else {
            wrap.removeClass('fc-selected');
        }
    });

    $('[name="gate_only_step2"]').prop('checked', value);
    $('.select-gate_only_step2').each(function() {
        var wrap = $(this);
        if (value) {
            wrap.addClass('fc-selected');
        } else {
            wrap.removeClass('fc-selected');
        }
    });

    fcSyncPanelControlsGateOnlyDisabled(value);

    if (typeof SlatFence !== 'undefined' && fd && SlatFence.isMainSlatSlug(slug)) {
        try {
            SlatFence.syncSlatGateAddAndOptionsEnabled(fd);
        } catch (eSyncGateBtn) {}
        try {
            SlatFence.syncStep2GateOnlyHeightMode(fd);
        } catch (eSyncH) {}
    }

    // Always sync Overall Length lock: unlock when leaving Slat Gate ONLY / non-slat styles.
    if (typeof SlatFence !== 'undefined' && typeof SlatFence.syncStep2GateOnlyOverallField === 'function') {
        try {
            SlatFence.syncStep2GateOnlyOverallField(fd);
        } catch (eSyncMbn) {}
    } else if (!value) {
        fcUnlockStep2OverallLengthField();
    }
}

/**
 * Gate ONLY: the gate modal stays enabled; left/right side and post/spigot options modals stay
 * enabled only for tubular styles (Glass Pool has no real ends or posts left to configure).
 * @param {boolean} [forcedGateOnly] If set, use this instead of reading segment/tab (avoids stale fd right after storage write).
 */
function fcSyncPanelControlsGateOnlyDisabled(forcedGateOnly) {
    var $controls = $(typeof FENCES !== 'undefined' && FENCES.el && FENCES.el.fencingPanelControls
        ? FENCES.el.fencingPanelControls
        : '.fencing-panel-controls');
    if (!$controls.length) {
        return;
    }

    // Read up front: the style decides which keys stay live, so it is needed even when the caller
    // already knows the flag. getSelectedFenceData() has no fence to return on an empty planner.
    var fd = null;
    try {
        fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    } catch (eFd) {}

    var gateOnly;
    if (typeof forcedGateOnly === 'boolean') {
        gateOnly = forcedGateOnly;
    } else {
        if (!fd || !fd.info) {
            return;
        }
        gateOnly = fcIsPlannerGateOnlyActive(fd);
    }

    // Glass Pool gives up its two end controls as well: a gate-only run has no glass either side
    // of the gate, so there is no end to set out - both are the gate's own hinge and latch gap,
    // and the sides are held on "Gap" regardless (fcGlassPoolForceGateOnlySideGap). The tubular
    // styles keep theirs: a no-post end is still a real choice on a gate-only run there. Spigots
    // (post_options) follows the same split: Glass Pool has no posts to spigot on a gate-only run,
    // but a tubular style's real posts still need their post/spigot option set.
    var endsEditable = !(fd && fd.data && fd.data.panel_group === 'a');

    var gateOnlyAllowedKeys = {
        gate: true,
        post_options: endsEditable,
        left_side: endsEditable,
        right_side: endsEditable
    };

    $controls.find('.fencing-btn-modal').each(function() {
        var $btn = $(this);
        var key = $btn.attr('data-key');
        if (gateOnly && !gateOnlyAllowedKeys[key]) {
            $btn
                .prop('disabled', true)
                .attr('aria-disabled', 'true')
                .addClass('fc-panel-control--gate-only-disabled');
        } else {
            $btn
                .prop('disabled', false)
                .removeAttr('aria-disabled')
                .removeClass('fc-panel-control--gate-only-disabled');
        }
    });

    if (typeof fcEnsurePlannerSummaryButton === 'function') {
        fcEnsurePlannerSummaryButton();
    }
}


function fcStep2GateOnlySnapKey(tab, slugNorm) {
    return 'fc-step2-go-snap-' + tab + '-' + slugNorm;
}

/**
 * When Gate ONLY is toggled off (or on), update any Step 1 style-switch snapshot for this tab+slug
 * so returning to this fence style does not re-apply Gate ONLY after the user unchecked it.
 */
function fcPatchStep2GateOnlySnapshotGateOnlyFlag(tab, slugNorm, gateOnlyVal) {
    if (tab === undefined || tab === null || slugNorm === undefined || slugNorm === null || slugNorm === '') {
        return;
    }
    var raw = localStorage.getItem(fcStep2GateOnlySnapKey(tab, slugNorm));
    if (!raw) {
        return;
    }
    try {
        var o = JSON.parse(raw);
        if (!o || o.v !== 1) {
            return;
        }
        o.gateOnly = !!gateOnlyVal;
        localStorage.setItem(fcStep2GateOnlySnapKey(tab, slugNorm), JSON.stringify(o));
    } catch (e) {}
}

/**
 * Persist Step 2 + tab row slice while Gate ONLY is on; used when switching fence style on Step 1.
 */
function fcSaveStep2GateOnlySnapshot(tab, slugNorm, prevFd) {
    if (tab === undefined || tab === null || !slugNorm || !prevFd) {
        return;
    }
    var $box = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.measurementBoxNumber : '.measurement-box-number');
    var changeFields =
        typeof fcCollectStep2FieldsFromDom === 'function'
            ? fcCollectStep2FieldsFromDom()
            : $('[data-section="2"] [data-action="change"] .form-control').serializeArray();
    try {
        changeFields =
            typeof SlatFence !== 'undefined' &&
            typeof SlatFence.normalizeStep2FieldsBeforeSave === 'function'
                ? SlatFence.normalizeStep2FieldsBeforeSave({
                      slug: slugNorm,
                      prevFields: prevFd.tabInfo[0]?.fieldsByStyle?.[slugNorm] || prevFd.tabInfo[0]?.fields || [],
                      nextFields: changeFields,
                      maxHeightEl: document.querySelector('[name="max_fence_height"]')
                  })
                : changeFields;
    } catch (eNorm) {}

    var t0 = prevFd.tabInfo && prevFd.tabInfo[0];
    var snapMbn = $box.val() != null ? String($box.val()) : '';
    if (
        typeof SlatFence !== 'undefined' &&
        SlatFence.isMainSlatSlug(slugNorm) &&
        SlatFence.isGateOnlyPlaceholderMm(snapMbn)
    ) {
        var fdSnap = {
            slug: slugNorm,
            tab: tab,
            info: readCustomFenceSegment(tab, slugNorm),
            data: typeof fc_data !== 'undefined' ? fc_data[slugNorm] : null,
            tabInfo: t0 ? [t0] : []
        };
        if (SlatFence.shouldLockStep2OverallForStdGateOnly(fdSnap)) {
            var dispSnap = SlatFence.computeSlatGateOnlyStdOverallDisplayMm(fdSnap);
            if (Number.isFinite(dispSnap) && dispSnap > 0) {
                snapMbn = String(dispSnap);
            }
        }
    }
    var snap = {
        v: 1,
        tab: tab,
        slugNorm: slugNorm,
        mbn: snapMbn,
        dataLast: $box.attr('data-last') || '',
        dataPrevGateOnlyMbn: $box.attr('data-prev-gate-only-mbn') || '',
        gateOnly: true,
        calculateValue: t0 && t0.calculateValue !== undefined ? t0.calculateValue : null,
        isCalculate: t0 && t0.isCalculate !== undefined ? t0.isCalculate : null,
        fields: changeFields,
        fieldsByStyle: t0 && t0.fieldsByStyle ? JSON.parse(JSON.stringify(t0.fieldsByStyle)) : {}
    };
    try {
        localStorage.setItem(fcStep2GateOnlySnapKey(tab, slugNorm), JSON.stringify(snap));
    } catch (eLS) {}
}

/**
 * Restore Step 2 + tab row from snapshot when returning to a fence style after Gate ONLY style switch.
 */
function fcApplyStep2GateOnlySnapshot(snap) {
    if (!snap || snap.v !== 1 || snap.tab === undefined) {
        return;
    }
    var $box = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.measurementBoxNumber : '.measurement-box-number');
    var snapMbnShow = snap.mbn != null ? String(snap.mbn) : '';
    if (
        typeof SlatFence !== 'undefined' &&
        SlatFence.isMainSlatSlug(snap.slugNorm) &&
        SlatFence.isGateOnlyPlaceholderMm(snapMbnShow)
    ) {
        try {
            var rawTab = localStorage.getItem('custom_fence-' + snap.tab);
            var tabRowSnap = rawTab ? JSON.parse(rawTab) : [];
            var resolvedSnap = fcResolveSlatGateOnlyStdOverallForTabRow(
                tabRowSnap[0],
                snap.slugNorm,
                snap.tab
            );
            if (Number.isFinite(resolvedSnap) && resolvedSnap > 0) {
                snapMbnShow = String(resolvedSnap);
            }
        } catch (eResSnap) {}
    }
    $box.val(snapMbnShow);
    if (
        snap.dataLast &&
        !(typeof SlatFence !== 'undefined' && SlatFence.isGateOnlyPlaceholderMm(snap.dataLast))
    ) {
        $box.attr('data-last', snap.dataLast);
    } else if (snapMbnShow) {
        $box.attr('data-last', snapMbnShow);
    } else {
        $box.removeAttr('data-last');
    }
    if (snap.dataPrevGateOnlyMbn) {
        $box.attr('data-prev-gate-only-mbn', snap.dataPrevGateOnlyMbn);
    } else {
        $box.removeAttr('data-prev-gate-only-mbn');
    }
    $box.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');

    $.each(snap.fields || [], function(_, f) {
        if (!f || !f.name) {
            return;
        }
        var els = document.getElementsByName(f.name);
        if (!els || !els.length) {
            return;
        }
        var $els = $(els);
        if (($els.first().attr('type') || '').toLowerCase() === 'radio') {
            $els.filter(function() {
                return String(this.value) === String(f.value);
            }).prop('checked', true);
        } else {
            $els.val(f.value);
        }
    });

    try {
        var raw = localStorage.getItem('custom_fence-' + snap.tab);
        var tabInfo = raw ? JSON.parse(raw) : [];
        if (tabInfo[0]) {
            tabInfo[0].calculateValue =
                snap.calculateValue !== undefined && snap.calculateValue !== null
                    ? snap.calculateValue
                    : parseInt(String(snap.mbn || '').replace(/,/g, ''), 10) || tabInfo[0].calculateValue;
            tabInfo[0].gateOnly = !!snap.gateOnly;
            tabInfo[0].fields = snap.fields || tabInfo[0].fields;
            if (snap.fieldsByStyle && typeof snap.fieldsByStyle === 'object') {
                tabInfo[0].fieldsByStyle = snap.fieldsByStyle;
            }
            localStorage.setItem('custom_fence-' + snap.tab, JSON.stringify(tabInfo));
        }
    } catch (eTab) {}

    if (typeof updateGateOnly === 'function') {
        updateGateOnly(!!snap.gateOnly);
    }
    if (typeof checkGateOnly === 'function') {
        checkGateOnly();
    }
    if (typeof measurementBoxNumber === 'function') {
        try {
            measurementBoxNumber();
        } catch (eM) {}
    }
}

/**
 * After switching to another style while Gate ONLY was on: empty Step 2 and turn off Gate ONLY for the new style.
 */
function fcClearStep2AfterGateOnlyStyleSwitch() {
    var $box = $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.measurementBoxNumber : '.measurement-box-number');
    $box.val('');
    $box.removeAttr('data-last');
    $box.removeAttr('data-prev-gate-only-mbn');
    $box.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');
    if (typeof fcUnlockStep2OverallLengthField === 'function') {
        fcUnlockStep2OverallLengthField();
    } else {
        $box.prop('readonly', false).removeAttr('aria-disabled');
        $box.closest('.fc-input-container').removeClass('fc-measurement-locked-gate-only');
    }
    $('.select-gate_only_step2').removeClass('fc-selected');
    $('[name="gate_only_step2"]').prop('checked', false);
    if (typeof updateGateOnly === 'function') {
        updateGateOnly(false);
    }
    if (typeof fcHidePlannerStep3Results === 'function') {
        fcHidePlannerStep3Results();
    } else {
        try {
            $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingPanelContainer : '.fencing-panel-container').html('');
        } catch (e) {}
        $('.js-fc-form-step[data-section="3"]').hide();
    }
    if (typeof checkGateOnly === 'function') {
        checkGateOnly();
    }
    try {
        var tab = $('.fencing-tab.fencing-tab-selected').index();
        var raw = localStorage.getItem('custom_fence-' + tab);
        var tabInfo = raw ? JSON.parse(raw) : [];
        if (tabInfo[0]) {
            tabInfo[0].gateOnly = false;
            var fdClear = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
            var snClear = fdClear && fdClear.slug;
            tabInfo[0].gateOnlyByStyle = tabInfo[0].gateOnlyByStyle || {};
            if (snClear) {
                tabInfo[0].gateOnlyByStyle[snClear] = false;
                if (tabInfo[0].fieldsByStyle && typeof tabInfo[0].fieldsByStyle === 'object') {
                    if (tabInfo[0].fieldsByStyle[snClear]) {
                        delete tabInfo[0].fieldsByStyle[snClear];
                    }
                }
            }
            localStorage.setItem('custom_fence-' + tab, JSON.stringify(tabInfo));
        }
    } catch (e2) {}
    if (typeof measurementBoxNumber === 'function') {
        try {
            measurementBoxNumber();
        } catch (e3) {}
    }
}

//----------------------------------------------------------------------------------

function switchPanel(pa, pb) {

    var panel_a = $(pa),
        panel_b = $(pb);

    if( panel_a.length ) {
        // Create temporary marker
        const temp = $('<span id="temp-marker"></span>');
        panel_a.before(temp);
        panel_b.before(panel_a);
        temp.replaceWith(panel_b);

        setPanelItemsID();
    }
}

//----------------------------------------------------------------------------------

function setPanelItemsID(tab = 0) {
    $('#pp-'+tab+' .panel-item:not(.fencing-panel-gate, #pp-'+tab+' .fencing-raked-panel)').each(function(k, v) {
        $(this).attr('id', 'panel-item-'+k).attr('data-id', k);
    });
}

//----------------------------------------------------------------------------------

function checkGateWidthType() {
    var fd = getSelectedFenceData(),
        slug = fd.slug,
        tab = fd.tab,
        info = fd.info,
        data = fd.data;

    var gateWidth = data?.settings?.gate?.size.width,
        use_std = true;

    // Is custom gate
    var gate_data = info.filter(function(item) {
        return item.control_key == 'gate';
    });

    var useStdField = gate_data[0]?.settings?.fields?.find(function(obj) {
        return obj.key === 'use_std';
    });
    isCustomGate = !!(useStdField && (useStdField.val === false || useStdField.val === 'false'));

    if (isCustomGate) {
        gateWidth = gate_data[0]?.settings?.size;
        var widthField = gate_data[0]?.settings?.fields?.find(function(f) {
            return f.key === 'width';
        });
        if (
            (gateWidth === undefined || gateWidth === null || gateWidth === '') &&
            widthField &&
            widthField.val !== undefined &&
            widthField.val !== null &&
            String(widthField.val).trim() !== ''
        ) {
            gateWidth = widthField.val;
        }
        use_std = false;
    }

    if (gateWidth !== undefined && gateWidth !== null && gateWidth !== '') {
        gateWidth = parseInt(String(gateWidth).replace(/,/g, ''), 10);
        if (!Number.isFinite(gateWidth)) {
            gateWidth = data?.settings?.gate?.size.width;
        }
    }

    $('[name="use_std"]').prop('checked', use_std);

    $('.select-use_std').removeClass('fc-selected');
    if (use_std) {
        $('.select-use_std[data-val="std"]').addClass('fc-selected');
    } else {
        $('.select-use_std[data-val="custom"]').addClass('fc-selected');
    }

    $('[name="width"]').val(gateWidth);

    // STD Gate Width: Custom Gate Width is display-only. CUSTOM: editable.
    if (use_std) {
        if (typeof FENCE !== 'undefined' && typeof FENCE.call === 'function') {
            FENCE.call('disabledCustomGate');
        } else {
            $('[name="width"]').attr('readonly', 'readonly').addClass('disabled text-muted');
            $('.custom-gate .fc-gate-modal-custom-width-section .fencing-qty-btn').addClass('disabled');
        }
        if (gateWidth !== undefined && gateWidth !== null && gateWidth !== '') {
            $('[name="width"]').val(gateWidth);
        }
    } else {
        $('[name="width"]').removeAttr('readonly').removeClass('disabled text-muted');
        $('.custom-gate .fc-gate-modal-custom-width-section .fencing-qty-btn').removeClass('disabled');
        if (typeof SlatFence !== 'undefined' && typeof SlatFence.syncGateModalCalculateButtonState === 'function') {
            SlatFence.syncGateModalCalculateButtonState();
        } else {
            $('.custom-gate .fc-gate-modal-custom-width-section button')
                .removeAttr('disabled')
                .removeClass('btn-light disabled')
                .addClass('btn-dark');
        }
    }
}

//----------------------------------------------------------------------------------

function removeStepPanels(cf) {
    var fd = getSelectedFenceData(),
        slug = fd.slug,
        tab = fd.tab,
        key = `custom_fence-${tab}-${slug}`,
        cf = JSON.parse(localStorage.getItem(key));

    if( cf ) {
        for(let i = 0; i < cf.length; i++) {
            if($.inArray(cf[i].control_key, ['left_side', 'right_side', 'add_step_up_panels']) !== -1) {
                var left = cf[i].settings.filter(function(item) {
                    return $.inArray(item.key, ['left_raked', 'right_raked']) == -1;
                });
                cf[i].settings = left;
            }
        }            
        // Remove step up panel
        localStorage.setItem(key, JSON.stringify(cf));
    }
}

//----------------------------------------------------------------------------------

/**
 * Remove persisted gate segment so calc / load_fencing_items / cart do not keep rendering a gate.
 */
function fcRemoveGateSegmentFromStorage(tab, slug) {
    if (tab == null || tab === '' || !slug) {
        return;
    }
    try {
        var key = 'custom_fence-' + tab + '-' + slug;
        var cf = JSON.parse(localStorage.getItem(key) || 'null');
        if (!Array.isArray(cf)) {
            return;
        }
        var next = cf.filter(function(item) {
            return item && item.control_key !== 'gate';
        });
        if (next.length !== cf.length) {
            localStorage.setItem(key, JSON.stringify(next));
        }
    } catch (eRm) {}
}

//----------------------------------------------------------------------------------

/** Keep `settings.gateOnly` and modal `gate_only` field row in sync for set_field_value / reload. */
function fcSyncGateOnlyInSegmentStorage(cf, val) {
    if (!cf || !Array.isArray(cf)) {
        return;
    }
    var on = !!val;
    for (var i = 0; i < cf.length; i++) {
        if (cf[i].control_key !== 'gate' || !cf[i].settings) {
            continue;
        }
        cf[i].settings.gateOnly = on;
        var fields = cf[i].settings.fields;
        if (!Array.isArray(fields)) {
            fields = cf[i].settings.fields = [];
        }
        var found = false;
        for (var j = 0; j < fields.length; j++) {
            if (fields[j] && fields[j].key === 'gate_only') {
                fields[j].val = on;
                fields[j].tag = fields[j].tag || 'input';
                found = true;
                break;
            }
        }
        if (!found) {
            fields.push({ key: 'gate_only', tag: 'input', val: on });
        }
    }
}

/** Ticking Gate ONLY sets both ends to No Post on every style whose ends offer it; the side drawers put a post back (Nov 2026). */
function fcSeedGateOnlyNoPost() {
    try {
        var fd = getSelectedFenceData();
        // Fence Styles → Extra → Gate ONLY: a style set to Included keeps the posts its ends have.
        if (fd?.data?.gate_only_posts === 'include') {
            return;
        }
        var sideFields = function(side) {
            return fd?.data?.settings?.[side + '_side']?.fields || [];
        };
        var offersNoPost = ['left', 'right'].every(function(side) {
            return sideFields(side).some(function(field) {
                return field?.slug === side + '_option' && (field.options || []).some(function(o) {
                    return o?.slug === 'no-post';
                });
            });
        });
        if (!offersNoPost) {
            return;
        }
        var key = 'custom_fence-' + fd.tab + '-' + fd.slug;
        var segment = JSON.parse(localStorage.getItem(key) || '[]');
        if (!Array.isArray(segment)) {
            return;
        }
        var postOpt = segment.find(function(row) {
            return row?.control_key === 'post_options';
        })?.settings?.find(function(item) {
            return item?.key === 'post_option';
        })?.val;

        ['left', 'right'].forEach(function(side) {
            var row = segment.find(function(r) {
                return r?.control_key === side + '_side';
            });
            // gateOnlyNoPost marks the end as ours and holds what unticking restores ('' drops the row); a drawer save clears it.
            if (!row) {
                var defaultOf = function(slug) {
                    var field = sideFields(side).find(function(f) {
                        return f?.slug === slug;
                    });
                    return field ? (field.options || []).find(function(o) { return o?.default; })?.slug || field.options?.[0]?.slug : null;
                };
                var settings = [
                    { key: side + '_option', val: 'no-post', tag: 'div', type: 'range_option' },
                    { key: 'post_option', val: postOpt || defaultOf('post_option') || 'opt-1', tag: 'div', type: 'image_option' }
                ];
                if (defaultOf('post_angle')) {
                    settings.push({ key: 'post_angle', val: defaultOf('post_angle'), tag: 'div', type: 'image_option' });
                }
                segment.push({ id: fd.slug, control_key: side + '_side', gateOnlyNoPost: '', settings: settings });
                return;
            }
            var opt = (row.settings || []).find(function(item) {
                return item?.key === side + '_option';
            });
            if (!opt) {
                opt = { key: side + '_option', val: 'yes-post', tag: 'div', type: 'range_option' };
                row.settings = (row.settings || []).concat([opt]);
            }
            if (!String(opt.val || '').includes('no-post')) {
                row.gateOnlyNoPost = opt.val;
                opt.val = 'no-post';
            }
        });
        localStorage.setItem(key, JSON.stringify(segment));
    } catch (e) {}
}

/** Gate ONLY is off again: give back the ends its tick set to No Post. */
function fcHealGateOnlyNoPost() {
    try {
        var fd = getSelectedFenceData();
        var key = 'custom_fence-' + fd.tab + '-' + fd.slug;
        var segment = JSON.parse(localStorage.getItem(key) || '[]');
        var ours = function(row) {
            return !!row && typeof row.gateOnlyNoPost === 'string';
        };
        if (!Array.isArray(segment) || !segment.some(ours)) {
            return;
        }
        segment = segment.filter(function(row) {
            return !(ours(row) && row.gateOnlyNoPost === '');
        });
        segment.forEach(function(row) {
            if (!ours(row)) {
                return;
            }
            var optKey = row.control_key === 'right_side' ? 'right_option' : 'left_option';
            (row.settings || []).forEach(function(item) {
                if (item?.key === optKey) {
                    item.val = row.gateOnlyNoPost;
                }
            });
            delete row.gateOnlyNoPost;
        });
        localStorage.setItem(key, JSON.stringify(segment));
    } catch (e) {}
}

function updateGateOnly(val) {
    // The No Post ends a Gate ONLY tick set go back when it turns off.
    if (!val) {
        fcHealGateOnlyNoPost();
    }
    var fd = getSelectedFenceData(),
        tab = fd.tab,
        slug = fd.slug,
        key = `custom_fence-${tab}-${slug}`,
        width = fd?.data?.settings?.gate?.size?.width,
        cf = JSON.parse(localStorage.getItem(key));

    if( cf ) {
        fcSyncGateOnlyInSegmentStorage(cf, val);
        localStorage.setItem(key, JSON.stringify(cf));
    }

    // Tab row (`custom_fence-{tab}`) is used on reload / tab switch / set_cutom_fence_data; keep it in sync
    // so Gate ONLY survives gate width changes and page refresh (segment alone was not enough).
    try {
        var tabRowKey = 'custom_fence-' + tab;
        var tabRow = JSON.parse(localStorage.getItem(tabRowKey) || 'null');
        if (Array.isArray(tabRow) && tabRow[0] && typeof tabRow[0] === 'object') {
            tabRow[0].gateOnly = !!val;
            tabRow[0].gateOnlyByStyle = tabRow[0].gateOnlyByStyle || {};
            tabRow[0].gateOnlyByStyle[slug] = !!val;
            localStorage.setItem(tabRowKey, JSON.stringify(tabRow));
        }
    } catch (eTab) {}

    try {
        if (typeof fcPatchStep2GateOnlySnapshotGateOnlyFlag === 'function') {
            fcPatchStep2GateOnlySnapshotGateOnlyFlag(tab, slug, !!val);
        }
    } catch (eSnap) {}

    try {
        if (typeof fcSyncPanelControlsGateOnlyDisabled === 'function') {
            fcSyncPanelControlsGateOnlyDisabled(!!val);
        }
    } catch (eSync) {}

    if (typeof checkGateOnly === 'function') {
        checkGateOnly();
    }
}

//----------------------------------------------------------------------------------

function updateGateSettings(skey, sval) {
    var fd = getSelectedFenceData(),
        tab = fd.tab,
        slug = fd.slug,
        key = `custom_fence-${tab}-${slug}`,
        width = fd?.data?.settings?.gate?.size?.width,
        cf = JSON.parse(localStorage.getItem(key));

    if( cf ) {
        for(let i = 0; i < cf.length; i++) {
            if($.inArray(cf[i].control_key, ['gate']) !== -1) {
                cf[i].settings[skey] = sval;
            }
        }    
        
        localStorage.setItem(key, JSON.stringify(cf));
    }
}

//----------------------------------------------------------------------------------

function updateSettingsValue(storage_key, data, control_key, key, value) {

    var settings_data = data.filter(function(item) {
        return item.control_key == control_key;
    });

    if( settings_data ) {
        settings = updateFieldSettings(settings_data[0]?.settings, key, value);

        if( settings) {
            settings_data[0]?.settings
            newData = updateControlSettings(data, control_key, settings_data[0] );
            localStorage.setItem(storage_key, JSON.stringify(newData));
        }
    }
}

//----------------------------------------------------------------------------------

function updateFieldSettings(data, key, value) {
    for(let i = 0; i < data?.length; i++) {
        if($.inArray(data[i].key, [key]) !== -1) {
            data[i].val = value;
        }
    }    
    return data;
}

//----------------------------------------------------------------------------------

function updateControlSettings(data, control_key, settings) {
    for(let i = 0; i < data.length; i++) {
        if($.inArray(data[i].control_key, [control_key]) !== -1) {
            data[i] = settings;
        }
    }    
    return data;
}

//----------------------------------------------------------------------------------

function setGateFieldSettings(fd, key, value) {

    var gate_data = fd.info.filter(function(item) {
        return item.control_key == 'gate';
    });

    if( gate_data.length ) {
        gate_data[0].settings.fields = updateFieldSettings(gate_data[0]?.settings?.fields, key, value);
        newData = updateControlSettings(fd.info, 'gate', gate_data[0]);

        localStorage.setItem('custom_fence-' + fd.tab + '-' + fd.slug, JSON.stringify(newData));        
    }
}

//----------------------------------------------------------------------------------

/*
    Extended custom functions
*/

//----------------------------------------------------------------------------------

$.fn.scrollTo = function(speed, offset) {
    offset = offset || 0;
    if (!this.length) {
        return this;
    }
    var pos = this.first().offset();
    if (!pos || !Number.isFinite(pos.top)) {
        return this;
    }
    $('html, body').animate(
        {
            scrollTop: pos.top - offset
        },
        speed === undefined ? 100 : speed
    );
    return this;
};

//----------------------------------------------------------------------------------

$.fn.swapWith = function(to) {
    return this.each(function() {
        var _this = $(this),
            copy_to = $(to).clone(true),
            copy_from = _this.clone(true);
        $(to).replaceWith(copy_from);
        _this.replaceWith(copy_to);
    });
}

//----------------------------------------------------------------------------------

$.fn.scrollCenter = function(elem, speed) {
    var $scroll = $(this);
    var scrollEl = $scroll[0];
    if (!scrollEl) {
        return this;
    }

    var $target = $scroll.find(elem).filter(':visible').first();
    if (!$target.length) {
        $target = $(elem).filter(':visible').first();
    }
    if (!$target.length) {
        return this;
    }

    var targetEl = $target[0];
    var targetRect = targetEl.getBoundingClientRect();
    var scrollRect = scrollEl.getBoundingClientRect();
    var delta =
        targetRect.left + targetRect.width / 2 - (scrollRect.left + scrollRect.width / 2);
    var newScrollLeft = scrollEl.scrollLeft + delta;
    var maxScroll = Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth);
    newScrollLeft = Math.max(0, Math.min(newScrollLeft, maxScroll));

    var animSpeed = speed === undefined ? 1000 : speed;
    if (!animSpeed || animSpeed <= 0) {
        scrollEl.scrollLeft = newScrollLeft;
    } else {
        $scroll.stop(true).animate({ scrollLeft: newScrollLeft }, animSpeed);
    }
    return this;
};

//----------------------------------------------------------------------------------

// Address suggestions: FC's own street list (address-lookup, built from the national G-NAF file) in place of Google Places.
// Two letters of the street, as the server takes (AddressLookupService::MIN_CHARS): edit in pairs.
var FC_ADDRESS_MIN_CHARS = 2;
// A unit, lot or house number typed before the street ("3/12", "unit 4, 12", "lot 9"): kept as typed in the filled address.
var FC_ADDRESS_NUMBER_PREFIX = /^\s*((?:(?:unit|u|apt|apartment|flat|shop|suite|lot|level|lvl)\.?\s*)?\d+[a-z]?(?:\s*[\/-]\s*\d+[a-z]?)*(?:\s*,?\s+\d+[a-z]?(?:\s*-\s*\d+[a-z]?)?)?)[\s,]+(?=\D)/i;
var FC_ADDRESS_UNIT_WORDS = ['unit', 'u', 'apt', 'apartment', 'flat', 'shop', 'suite', 'lot', 'level', 'lvl'];
// Short forms that bold a whole word in the list ("tce" lights up Terrace): G-NAF spells street types out.
var FC_ADDRESS_ABBR = {
    av: 'avenue', ave: 'avenue', bvd: 'boulevard', blvd: 'boulevard', cct: 'circuit', cl: 'close', cr: 'crescent',
    cres: 'crescent', ct: 'court', dr: 'drive', esp: 'esplanade', gr: 'grove', hwy: 'highway', mt: 'mount',
    pde: 'parade', pl: 'place', pt: 'point', rd: 'road', st: 'street', tce: 'terrace'
};
var fcAddressCache = {};
var fcAddressCount = 0;
var fcAddressOpen = null;
var fcAddressStatusEl = null;

function fcIsAddressInput(el) {
    return !!(el && el.tagName === 'INPUT' && el.name === 'address' && el.closest('.fc-planner-page, .fc-project-plan-page'));
}

/** The nearest block holding this field's Post Code and State (the plans modal or Edit Details). */
function fcAddressScope(input) {
    var el = input.parentElement;
    while (el && !el.querySelector('[name="postcode"]')) {
        el = el.parentElement;
    }
    return el || document;
}

function fcAddressNumberPrefix(value) {
    var m = String(value).match(FC_ADDRESS_NUMBER_PREFIX);
    return m ? m[1].replace(/[\s,]+$/, '') : '';
}

function fcAddressStreetPart(value) {
    var m = String(value).match(FC_ADDRESS_NUMBER_PREFIX);
    return (m ? String(value).slice(m[0].length) : String(value)).trim();
}

function fcAddressTokens(text) {
    return String(text).toLowerCase().replace(/['’`]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
}

/** Letters the server will search. A number still on its own ("12", "unit 4") is dropped there: asked, it answered "no match". */
function fcAddressSearchLength(street) {
    var words = fcAddressTokens(street);
    var isNumber = function(word) {
        return /^\d+[a-z]?$/.test(word || '');
    };
    while (words.length) {
        if (isNumber(words[0])) {
            words.shift();
        } else if (FC_ADDRESS_UNIT_WORDS.indexOf(words[0]) !== -1 && isNumber(words[1])) {
            words.splice(0, 2);
        } else {
            break;
        }
    }
    return words.join('').length;
}

/** Tell screen readers what the list now holds; cleared first so the same words are read again. */
function fcAddressAnnounce(text) {
    if (!fcAddressStatusEl) {
        fcAddressStatusEl = document.createElement('div');
        fcAddressStatusEl.className = 'fc-address-status';
        fcAddressStatusEl.setAttribute('role', 'status');
        fcAddressStatusEl.setAttribute('aria-live', 'polite');
        document.body.appendChild(fcAddressStatusEl);
    }
    fcAddressStatusEl.textContent = '';
    setTimeout(function() {
        fcAddressStatusEl.textContent = text;
    }, 60);
}

/** The field's list and state, made on first use. On <body>: inside the plans modal's scrolling body the list was cut off. */
function fcAddressSetup(input) {
    if (input.__fcAddress) {
        return input.__fcAddress;
    }
    var list = document.createElement('ul');
    list.className = 'fc-address-suggest';
    list.id = 'fc-address-suggest-' + (++fcAddressCount);
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Address suggestions');
    list.hidden = true;
    document.body.appendChild(list);

    input.setAttribute('autocomplete', 'off');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');

    var state = { input: input, list: list, items: [], active: -1, timer: null, loadingTimer: null, controller: null };
    // mousedown, not click: the field keeps focus, so blur cannot close the list before the pick lands.
    list.addEventListener('mousedown', function(e) {
        e.preventDefault();
        var item = e.target.closest('[data-index]');
        if (item) {
            fcAddressPick(state, parseInt(item.getAttribute('data-index'), 10));
        }
    });
    // One highlight for mouse and keys, so Enter always takes the row that looks chosen.
    list.addEventListener('mousemove', function(e) {
        var item = e.target.closest('[data-index]');
        if (item) {
            fcAddressSetActive(state, parseInt(item.getAttribute('data-index'), 10), false);
        }
    });
    input.__fcAddress = state;
    return state;
}

function fcAddressLookup(state) {
    var street = fcAddressStreetPart(state.input.value);
    if (fcAddressSearchLength(street) < FC_ADDRESS_MIN_CHARS) {
        fcAddressClose(state);
        return;
    }
    var stateField = fcAddressScope(state.input).querySelector('[name="state"]');
    var hint = stateField && stateField.value ? stateField.value : '';
    var key = street.toLowerCase().replace(/\s+/g, ' ') + '|' + hint;
    if (fcAddressCache[key]) {
        fcAddressRender(state, fcAddressCache[key]);
        return;
    }

    if (state.controller) {
        state.controller.abort();
    }
    clearTimeout(state.loadingTimer);
    var controller = typeof AbortController === 'function' ? new AbortController() : {};
    state.controller = controller;
    // A slow answer (a busy live server) shows it is coming: a bar over the old list, or a Searching row.
    state.loadingTimer = setTimeout(function() {
        if (state.controller === controller) {
            fcAddressLoading(state, true);
        }
    }, 250);

    var settle = function() {
        clearTimeout(state.loadingTimer);
        state.controller = null;
        fcAddressLoading(state, false);
    };
    fetch('address-lookup?q=' + encodeURIComponent(street) + '&state=' + encodeURIComponent(hint), controller.signal ? { signal: controller.signal } : {})
        .then(function(response) {
            return response.ok ? response.json() : { results: [] };
        })
        .then(function(data) {
            if (state.controller !== controller) {
                return;
            }
            settle();
            var payload = {
                results: data && Array.isArray(data.results) ? data.results : [],
                available: !(data && data.available === false)
            };
            fcAddressCache[key] = payload;
            // A letter typed since has its own answer coming: drawn under it, this one listed streets that no longer matched.
            if (document.activeElement === state.input && fcAddressStreetPart(state.input.value) === street) {
                fcAddressRender(state, payload);
            }
        })
        .catch(function() {
            if (state.controller === controller) {
                settle();
                fcAddressClose(state);
            }
        });
}

function fcAddressLoading(state, on) {
    state.list.classList.toggle('is-loading', on);
    state.input.setAttribute('aria-busy', on ? 'true' : 'false');
    if (on && state.list.hidden) {
        fcAddressMessage(state, 'Searching…', true);
    }
}

/** A row that is not a street (searching, no match) in place of the list. */
function fcAddressMessage(state, text, busy) {
    var list = state.list;
    state.items = [];
    state.active = -1;
    list.textContent = '';
    var item = document.createElement('li');
    item.className = 'fc-address-suggest__message' + (busy ? ' is-busy' : '');
    item.setAttribute('role', 'presentation');
    item.textContent = text;
    list.appendChild(item);
    fcAddressShow(state);
}

/** Bold the start of each word a typed word begins (or abbreviates), as Google's list did. */
function fcAddressHighlight(el, text, tokens) {
    var at = 0;
    text = String(text);
    text.replace(/[A-Za-z0-9']+/g, function(word, offset) {
        var plain = word.toLowerCase().replace(/'/g, '');
        var length = 0;
        tokens.forEach(function(token) {
            if (FC_ADDRESS_ABBR[token] === plain) {
                length = word.length;
            } else if (plain.indexOf(token) === 0 && token.length > length) {
                length = Math.min(token.length, word.length);
            }
        });
        if (length) {
            el.appendChild(document.createTextNode(text.slice(at, offset)));
            var strong = document.createElement('strong');
            strong.textContent = word.slice(0, length);
            el.appendChild(strong);
            at = offset + length;
        }
        return word;
    });
    el.appendChild(document.createTextNode(text.slice(at)));
}

function fcAddressRender(state, payload) {
    if (!payload.available) {
        fcAddressClose(state);
        return;
    }
    var results = payload.results;
    if (!results.length) {
        fcAddressMessage(state, 'No street matches that. Check the spelling, or type your full address.', false);
        fcAddressAnnounce('No matching streets.');
        return;
    }

    var list = state.list;
    var prefix = fcAddressNumberPrefix(state.input.value);
    var tokens = fcAddressTokens(fcAddressStreetPart(state.input.value));
    state.items = results;
    state.active = -1;
    list.textContent = '';

    results.forEach(function(result, index) {
        var item = document.createElement('li');
        item.id = list.id + '-' + index;
        item.className = 'fc-address-suggest__item';
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', 'false');
        item.setAttribute('data-index', String(index));

        var pin = document.createElement('span');
        pin.className = 'fc-address-suggest__pin';
        pin.setAttribute('aria-hidden', 'true');
        var icon = document.createElement('i');
        icon.className = 'fa-solid fa-location-dot';
        pin.appendChild(icon);

        var text = document.createElement('span');
        text.className = 'fc-address-suggest__text';
        var street = document.createElement('span');
        street.className = 'fc-address-suggest__street';
        // The number the customer typed leads the row, so it reads as the address that will be filled.
        if (prefix) {
            var number = document.createElement('strong');
            number.textContent = prefix + ' ';
            street.appendChild(number);
        }
        fcAddressHighlight(street, result.street, tokens);
        var place = document.createElement('span');
        place.className = 'fc-address-suggest__place';
        fcAddressHighlight(place, [result.locality, result.state, result.postcode].filter(Boolean).join(' '), tokens);

        text.appendChild(street);
        text.appendChild(place);
        item.appendChild(pin);
        item.appendChild(text);
        list.appendChild(item);
    });

    // The G-NAF licence asks for attribution, as Google's list carried its own.
    var credit = document.createElement('li');
    credit.className = 'fc-address-suggest__credit';
    credit.setAttribute('aria-hidden', 'true');
    credit.textContent = 'Address data © Geoscape Australia (G-NAF)';
    list.appendChild(credit);

    fcAddressShow(state);
    fcAddressAnnounce(results.length + (results.length === 1 ? ' street' : ' streets') + ' found. Use the up and down arrows to choose.');
}

function fcAddressShow(state) {
    state.list.scrollTop = 0;
    state.list.hidden = false;
    fcAddressOpen = state;
    fcAddressPlace(state);
    state.input.setAttribute('aria-expanded', 'true');
    state.input.removeAttribute('aria-activedescendant');
}

/** Hang the list from the field (above it when the room is there and not below), hidden while the field is scrolled out of its pane. */
function fcAddressPlace(state) {
    var list = state.list;
    var rect = state.input.getBoundingClientRect();
    var pane = state.input.closest('.fencing-modal-body--scroll');
    var paneRect = pane ? pane.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    // The visual viewport, not the window: a phone keyboard covers the bottom of the page without resizing it on iOS.
    var view = window.visualViewport;
    var viewTop = view ? view.offsetTop : 0;
    var viewBottom = view ? view.offsetTop + view.height : window.innerHeight;
    var below = viewBottom - rect.bottom - 12;
    var above = rect.top - viewTop - 12;
    var up = below < 180 && above > below;

    list.style.left = rect.left + 'px';
    list.style.width = rect.width + 'px';
    list.style.top = up ? 'auto' : (rect.bottom + 4) + 'px';
    list.style.bottom = up ? (window.innerHeight - rect.top + 4) + 'px' : 'auto';
    list.style.maxHeight = Math.max(120, Math.min(380, up ? above : below)) + 'px';
    list.style.visibility = rect.bottom <= paneRect.top || rect.top >= paneRect.bottom || !rect.width ? 'hidden' : '';
}

function fcAddressClose(state) {
    if (fcAddressOpen === state) {
        fcAddressOpen = null;
    }
    if (state.controller) {
        if (state.controller.abort) {
            state.controller.abort();
        }
        state.controller = null;
    }
    clearTimeout(state.loadingTimer);
    state.list.classList.remove('is-loading');
    state.input.removeAttribute('aria-busy');
    state.list.hidden = true;
    state.items = [];
    state.active = -1;
    state.input.setAttribute('aria-expanded', 'false');
    state.input.removeAttribute('aria-activedescendant');
}

function fcAddressSetActive(state, index, scroll) {
    var list = state.list;
    state.active = index;
    list.querySelectorAll('[role="option"]').forEach(function(item, i) {
        var on = i === index;
        item.classList.toggle('is-active', on);
        item.setAttribute('aria-selected', on ? 'true' : 'false');
        // The list's own scroll only: scrollIntoView would also move the modal and the page.
        if (on && scroll && item.offsetTop < list.scrollTop) {
            list.scrollTop = item.offsetTop;
        } else if (on && scroll && item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
            list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
        }
    });
    state.input.setAttribute('aria-activedescendant', list.id + '-' + index);
}

function fcAddressMove(state, step) {
    var count = state.items.length;
    if (count) {
        fcAddressSetActive(state, state.active < 0 ? (step > 0 ? 0 : count - 1) : (state.active + step + count) % count, true);
    }
}

/** Fill Address (the typed number kept), Post Code and State, then announce them as a typed edit would. */
function fcAddressPick(state, index) {
    var result = state.items[index];
    if (!result) {
        return;
    }
    var input = state.input;
    var prefix = fcAddressNumberPrefix(input.value);
    input.value = (prefix ? prefix + ' ' : '') + result.street + (result.locality ? ', ' + result.locality : '');

    var scope = fcAddressScope(input);
    var postcode = scope.querySelector('[name="postcode"]');
    var stateField = scope.querySelector('[name="state"]');
    var filled = [];
    if (postcode && result.postcode) {
        postcode.value = result.postcode;
        filled.push(postcode);
    }
    if (stateField && result.state && stateField.querySelector('option[value="' + result.state + '"]')) {
        stateField.value = result.state;
        filled.push(stateField);
    }
    fcAddressClose(state);

    // A bare street still needs its number: the cursor waits at the front, where it goes.
    if (!prefix && input.setSelectionRange) {
        input.setSelectionRange(0, 0);
    }
    // The fields filled for the customer flash once, so the change below the list is seen.
    filled.forEach(function(el) {
        el.classList.remove('fc-address-filled');
        void el.offsetWidth;
        el.classList.add('fc-address-filled');
        // Dropped once played: a field re-shown with the class (the modal's steps) would replay the flash.
        el.addEventListener('animationend', function() {
            el.classList.remove('fc-address-filled');
        }, { once: true });
    });
    fcAddressAnnounce('Address filled' + (filled.length ? ', with the post code and state' : '') + '.');

    // change only, never input: input is what asks for suggestions, and would reopen the list just closed.
    var validator = null;
    try {
        validator = $(input).closest('form').data('validator');
    } catch (eVd) {}
    [input, postcode, stateField].forEach(function(el) {
        if (!el) {
            return;
        }
        el.dispatchEvent(new Event('change', { bubbles: true }));
        // Only a field already flagged is re-checked, so a pick never raises an error the customer has not reached.
        if (validator && $(el).hasClass('error')) {
            validator.element(el);
        }
    });

    if (typeof saveFormData === 'function') {
        saveFormData();
    }
    if (typeof fcSyncDownloadPlansFloatingLabels === 'function') {
        fcSyncDownloadPlansFloatingLabels();
    }
}

document.addEventListener('input', function(e) {
    if (!fcIsAddressInput(e.target)) {
        return;
    }
    var state = fcAddressSetup(e.target);
    clearTimeout(state.timer);
    state.timer = setTimeout(function() {
        fcAddressLookup(state);
    }, 180);
});

// Capture phase: the list owns these keys while it is open, ahead of the plans modal's Enter-to-next and Escape.
document.addEventListener('keydown', function(e) {
    var state = fcIsAddressInput(e.target) ? e.target.__fcAddress : null;
    if (!state || state.list.hidden) {
        return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && state.items.length) {
        e.preventDefault();
        fcAddressMove(state, e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && state.active >= 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        fcAddressPick(state, state.active);
    } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        fcAddressClose(state);
    } else if (e.key === 'Tab' || e.key === 'Enter') {
        // Enter with no row chosen walks on as in any field: with the list left up it fell through to the form's submit.
        fcAddressClose(state);
    }
}, true);

// Scrolls do not bubble out of the modal's pane, hence capture; the phone keyboard opening is a resize.
function fcAddressReplace() {
    if (fcAddressOpen) {
        fcAddressPlace(fcAddressOpen);
    }
}
document.addEventListener('scroll', fcAddressReplace, { capture: true, passive: true });
window.addEventListener('resize', fcAddressReplace);
if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', fcAddressReplace);
    window.visualViewport.addEventListener('scroll', fcAddressReplace);
}

// The fields' clear buttons empty them with a keyup, not an input event.
document.addEventListener('keyup', function(e) {
    if (fcIsAddressInput(e.target) && e.target.__fcAddress && !e.target.value.trim()) {
        fcAddressClose(e.target.__fcAddress);
    }
});

// Set up on focus, so the field is announced as a combobox before the first word is typed.
document.addEventListener('focusin', function(e) {
    if (fcIsAddressInput(e.target)) {
        fcAddressSetup(e.target);
    }
});

document.addEventListener('focusout', function(e) {
    var state = fcIsAddressInput(e.target) ? e.target.__fcAddress : null;
    if (!state) {
        return;
    }
    setTimeout(function() {
        if (document.activeElement !== state.input) {
            fcAddressClose(state);
        }
    }, 150);
});

//----------------------------------------------------------------------------------

// $('#mobile').inputmask('9999 999 999');
