var _doc = $(document),
    _win = $(window);

/** When true, `fcSelectOption` will not auto-close `#fc-control-modal` (Step 2 Gate ONLY programmatic gate sync). */
var fcSuppressControlModalCloseOnFcSelectChange = false;

/*
    ----------------------------------------------------------------
    [START] CLICK EVENT
    ----------------------------------------------------------------
*/

/* Glass pool clamp gap prompt: armed by a genuine user gesture only. The renders a gesture
   triggers (Calculate, a Step 2 edit, an option modal change) may raise the dialog; the same
   renders reached by script - the style-tile restore on page load, tab switches, a quote
   reload, the pre-submit cart rebuild - never do. isTrusted tells the two apart: every scripted
   .click()/.trigger() arrives untrusted.

   Native CAPTURE on document, not a jQuery delegated bind. Delegation dispatches from the
   target upward, so a handler matched on an inner element (the tile, the range input) runs
   BEFORE one matched on an ancestor - the render had already happened and consumed nothing,
   then the ancestor armed for whatever rendered next. Capture also survives the bubble-phase
   `.fc-modal-content` stopPropagation (events.js, control modal), which otherwise hid every
   click inside the modal from an ancestor-bound handler. */
document.addEventListener('click', fcArmClampPromptOnGesture, true);
document.addEventListener('change', fcArmClampPromptOnGesture, true);
document.addEventListener('keydown', fcArmClampPromptOnGesture, true);

function fcArmClampPromptOnGesture(e) {
    if (!e || !e.isTrusted || !e.target || typeof e.target.closest !== 'function') {
        return;
    }
    // Enter in Step 2 runs Calculate through step2EnterNavigate — the primary glass flow, and
    // neither a click nor a change.
    if (e.type === 'keydown' && e.key !== 'Enter') {
        return;
    }
    var inScope = e.target.closest(
        '.btn-fc-calculate, #fc-control-modal, .js-fc-form-step[data-section="2"]'
    );
    if (!inScope) {
        return;
    }
    if (typeof GlassPool !== 'undefined' && typeof GlassPool.armClampPrompt === 'function') {
        GlassPool.armClampPrompt();
    }
}

_doc.on('click', '.form-control-clear', formControlClear);

function formControlClear() {
    var _this = $(this);
    _this.siblings('.form-control').val('').focus().trigger('keyup');
    _this.remove();
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-btn-update', fcBtnUpdate);

function fcBtnUpdate(e) {
    // type="submit", so the default has to go before the gate: an unanswered colour row must not
    // fall through to #fc-planning-form's own submitHandler.
    e.preventDefault();
    if (typeof fcValidatePlannerStep4Colors === 'function' && !fcValidatePlannerStep4Colors()) {
        return;
    }
    Planner.planCart();
}

//----------------------------------------------------------------------------------

_doc.on('click', '#fc-incomplete-sections-modal [data-action="complete-sections"]', fcIncompleteSectionsModal_completeSections);

function fcIncompleteSectionsModal_completeSections(e) {
    e?.preventDefault();
    var el = document.getElementById('fc-incomplete-sections-modal');
    if (el && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        var m = bootstrap.Modal.getInstance(el);
        if (m) {
            m.hide();
        }
    }
    if (typeof fcGoPlannerCompleteIncompleteSections === 'function') {
        fcGoPlannerCompleteIncompleteSections();
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '#fc-incomplete-sections-modal [data-action="proceed-anyway"]', fcIncompleteSectionsModal_proceedAnyway);

function fcIncompleteSectionsModal_proceedAnyway(e) {
    e?.preventDefault();
    var el = document.getElementById('fc-incomplete-sections-modal');
    if (el && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        var m = bootstrap.Modal.getInstance(el);
        if (m) {
            m.hide();
        }
    }
    $('.fc-loader-overlay').show();
    if (typeof fcSetPlannerSubmitLoaderMessage === 'function') {
        fcSetPlannerSubmitLoaderMessage();
    }
    if (typeof submit_fence_planner === 'function') {
        submit_fence_planner(fcIncompleteSectionsPendingStatus, { forceProceed: true });
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '.js-fc-zoom-reset', jsFcZoomReset);

function jsFcZoomReset() {
    HELPER.zooming('reset');
}

//----------------------------------------------------------------------------------

_doc.on('click', '.popup-alert', popupAlert);

function popupAlert(title, message) {
    var _this = $(this);
    var $pa = $('#popup-alert');
    var modalTitle = title || _this.attr('data-title') || 'Notice';
    var modalMessage = message || _this.attr('data-message') || '';

    $pa.find('.modal-title').html(modalTitle);
    $pa.find('.modal-message').html(modalMessage);
    $pa.find('.fencing-measurement-box').addClass('d-none');

    var el = document.getElementById('popup-alert');
    if (el && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        bootstrap.Modal.getOrCreateInstance(el).show();
    } else {
        $pa.modal('show');
    }
}

//----------------------------------------------------------------------------------

_doc.on('input', '#load-quote [name="qid"]', function() {
    if (typeof fcClearLoadQuoteModalError === 'function') {
        fcClearLoadQuoteModalError();
    }
});

_doc.on('show.bs.modal', '#load-quote', function() {
    if (typeof fc_load_quote_failed !== 'undefined' && fc_load_quote_failed) {
        return;
    }
    if (typeof fcClearLoadQuoteModalError === 'function') {
        fcClearLoadQuoteModalError();
    }
});

//----------------------------------------------------------------------------------

// Shared behaviour for every .fc-modal dialog. Two jobs: put focus on the marked control so
// Enter cannot land on whatever the browser happened to focus (on Clear All that means the
// destructive button), and restore data-fc-role, because Bootstrap stamps role="dialog" over
// the markup's alertdialog on show and strips the attribute again on hide.
_doc.on('shown.bs.modal', '.fc-modal', fcModalShown);

function fcModalShown() {
    var $modal = $(this);
    var role = $modal.attr('data-fc-role');

    if (role) {
        $modal.attr('role', role);
    }

    $modal.find('[data-fc-autofocus]').first().trigger('focus');
}

//----------------------------------------------------------------------------------

// Name the sections that still need work. "One or more fence sections are incomplete" left
// people opening every tab to find them.
_doc.on('show.bs.modal', '#fc-incomplete-sections-modal', fcIncompleteSectionsModalShow);

function fcIncompleteSectionsModalShow() {
    var $modal = $(this);
    var $list = $modal.find('.js-fc-incomplete-sections-list');
    var sections = [];

    if (typeof fcFenceSectionIncompleteFromStorage === 'function') {
        var count = parseInt(localStorage.getItem('custom_fence-section'), 10);
        if (!Number.isFinite(count) || count < 1) {
            count = 0;
        }
        for (var i = 0; i < count; i++) {
            if (fcFenceSectionIncompleteFromStorage(i)) {
                sections.push(i + 1);
            }
        }
    }

    $list.empty();
    $.each(sections, function(_, n) {
        $list.append(
            $('<li>').append(
                $('<i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>'),
                $('<span>').text('Section ' + n)
            )
        );
    });

    // The check that opened this modal (fcPlannerTabRowHasPlanData) is not the one used here,
    // so an empty list is possible — keep the generic sentence rather than show an empty box.
    var named = sections.length > 0;
    $list.toggleClass('d-none', !named);
    $modal.find('.js-fc-incomplete-sections-lead').toggleClass('d-none', !named);
    $modal.find('.js-fc-incomplete-sections-fallback').toggleClass('d-none', named);
}

//----------------------------------------------------------------------------------

// Reopening after a back-navigation restores the DOM mid-confirm; reset the button so it is
// not stuck on the spinner.
_doc.on('show.bs.modal', '#clear-all-data', fcClearAllModalShow);

function fcClearAllModalShow() {
    var $confirm = $('#clear-all-data .js-fc-clear-all-confirm');

    $confirm.removeClass('is-busy').removeAttr('aria-disabled');
    $confirm.find('.js-fc-clear-all-confirm-icon').attr('class', 'fa-solid fa-trash-can me-2 js-fc-clear-all-confirm-icon');
    $confirm.find('.js-fc-clear-all-confirm-label').text('Yes, clear all');
}

// Confirm is a link, so an impatient second click fires a second navigation before the first
// unloads. Lock it and show progress instead.
_doc.on('click', '#clear-all-data .js-fc-clear-all-confirm', fcClearAllModalConfirm);

function fcClearAllModalConfirm(e) {
    var $confirm = $(this);

    if ($confirm.hasClass('is-busy')) {
        e.preventDefault();
        return;
    }

    $confirm.addClass('is-busy').attr('aria-disabled', 'true');
    $confirm.find('.js-fc-clear-all-confirm-icon').attr('class', 'fa-solid fa-spinner fa-spin me-2 js-fc-clear-all-confirm-icon');
    $confirm.find('.js-fc-clear-all-confirm-label').text('Clearing...');
}

//----------------------------------------------------------------------------------

_doc.on('click', '.popup-toast', popupToast);

function popupToast(title, message, code) {
    const _lt = $('#liveToast');
    const toastBootstrap = bootstrap.Toast.getOrCreateInstance(_lt);

    var _this = $(this);

    title = title || _this.attr('data-title');
    message = message || _this.attr('data-message');

    // Fill before show(): the toast is aria-live, and showing the empty shell first meant
    // screen readers announced nothing.
    _lt.find('.toast-title').html(title);
    _lt.find('.toast-body').html(message);

    // `code` is the internal rule that fired (STD, R+G, SU, …) — a developer breadcrumb a
    // customer can do nothing with, so it only renders in debug mode.
    var $code = _lt.find('.toast-code');
    if (window.FC_DEBUG) {
        $code.html(code).removeClass('d-none');
    } else {
        $code.empty().addClass('d-none');
    }

    // Shown while the last toast fades out, Bootstrap's pending hide finished after it and the new toast never appeared.
    if (fcToastFading) {
        _lt.one('hidden.bs.toast', function() {
            toastBootstrap.show();
        });
        return;
    }
    toastBootstrap.show();
}

// One hide timer for #liveToast (its data-bs-config turns Bootstrap's autohide off): Bootstrap armed one per show() and the next
// show() cancelled only the newest, so a click that raised several toasts hid the next toast early (a Yes Post toast lasted 0.3s).
var fcToastHideTimer = null;
var fcToastFading = false;
var fcToastHeld = { mouse: false, focus: false };

_doc.on('show.bs.toast', '#liveToast', fcToastShowStarted);
_doc.on('shown.bs.toast', '#liveToast', fcArmToastHide);
_doc.on('hide.bs.toast', '#liveToast', fcToastHideStarted);
_doc.on('hidden.bs.toast', '#liveToast', fcToastHidden);
_doc.on('mouseenter mouseleave focusin focusout', '#liveToast', fcToastHold);

// The last toast's hide fired during the next one's fade-in, before 'shown' re-armed it (a toast 8s after another lasted 0.3s).
function fcToastShowStarted() {
    clearTimeout(fcToastHideTimer);
}

function fcArmToastHide() {
    clearTimeout(fcToastHideTimer);

    var $lt = $('#liveToast');
    // Paused while hovered or focused, as Bootstrap's own autohide was.
    if (!$lt.hasClass('show') || fcToastHeld.mouse || fcToastHeld.focus) {
        return;
    }

    var delay = parseInt(($lt.data('bsConfig') || {}).delay, 10) || 8000;
    fcToastHideTimer = setTimeout(function() {
        bootstrap.Toast.getOrCreateInstance($lt[0]).hide();
    }, delay);
}

function fcToastHideStarted() {
    fcToastFading = true;
    clearTimeout(fcToastHideTimer);
}

function fcToastHidden() {
    fcToastFading = false;
}

function fcToastHold(e) {
    if (e.type === 'focusout' && this.contains(e.relatedTarget)) {
        return;
    }

    fcToastHeld[e.type.indexOf('focus') === 0 ? 'focus' : 'mouse'] = e.type === 'mouseenter' || e.type === 'focusin';
    fcArmToastHide();
}

//----------------------------------------------------------------------------------

_doc.on('click', '[data-remove]', removePanelItem);

function removePanelItem() {
    var _this = $(this);

    if(_this.attr('data-remove') == 'gate') {
        try {
            var fdRm = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
            if (fdRm && typeof fcRemoveGateSegmentFromStorage === 'function') {
                fcRemoveGateSegmentFromStorage(fdRm.tab, fdRm.slug);
            }
        } catch (eRmSeg) {}
        FENCE.call('move_the_gate', 'delete');
    } else if(_this.attr('data-remove') == 'step_up') {
        removeStepPanels();
        btnCalculate();
    }
    
    $('.modal').modal('hide');
}

//----------------------------------------------------------------------------------

/**
 * Show Step 2 "Gate ONLY" when `fc_data` defines an enabled gate (`settings.gate` present and not `disabled`).
 */
function fcSyncStep2GateOnlyVisibility() {
    var $wrap = $('.fc-step2-gate-only');
    if (!$wrap.length) {
        return;
    }
    var slugRaw = $('.fencing-style-item.fsi-selected').attr('data-slug');
    if (!slugRaw) {
        $wrap.addClass('d-none');
        return;
    }
    var slugNorm =
        typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(slugRaw)
            : String(slugRaw);
    var meta = typeof fc_data !== 'undefined' && fc_data ? fc_data[slugNorm] : null;
    var gateSettings = meta && meta.settings && meta.settings.gate;
    var gateDisabled =
        !!(
            gateSettings &&
            (gateSettings.disabled === true ||
                gateSettings.disabled === 1 ||
                String(gateSettings.disabled).toLowerCase() === 'true')
        );
    var hasGate = !!(gateSettings && !gateDisabled);
    if (hasGate) {
        $wrap.removeClass('d-none');
    } else {
        $wrap.addClass('d-none');
        if ($wrap.find('[name="gate_only_step2"]').prop('checked')) {
            $('.select-gate_only_step2').removeClass('fc-selected');
            $wrap.find('[name="gate_only_step2"]').prop('checked', false);
            try {
                updateGateOnly(false);
            } catch (eGo) {}
            if (typeof checkGateOnly === 'function') {
                checkGateOnly();
            }
        }
    }

    if (typeof SlatFence !== 'undefined' && typeof SlatFence.ensureStep2SlatHeightPairRow === 'function') {
        SlatFence.ensureStep2SlatHeightPairRow(slugNorm);
        try {
            var fdGo = typeof getSelectedFenceData === 'function' ? getSelectedFenceData(slugNorm) : null;
            SlatFence.reinitStep2SlatSelect2();
            if (fdGo && fdGo.tabInfo && fdGo.tabInfo[0]) {
                SlatFence.restoreStep2MaxFenceHeightAfterStep2Init(slugNorm, fdGo.tabInfo[0]);
            }
        } catch (eGoS2) {}
    } else if (
        typeof SlatFence !== 'undefined' &&
        typeof SlatFence.syncStep2BlocksSpacingBeforeOverall === 'function'
    ) {
        SlatFence.syncStep2BlocksSpacingBeforeOverall();
    }
}

/**
 * Open Gate Options (#fc-control-modal) from Step 2 Gate ONLY flow.
 * Retries briefly so `#btn-gate` exists after `btnCalculate` / `load_fencing_items`.
 */
function fcOpenStep2GateOptionsModalThenPickWidth() {
    var attempts = 0;
    var maxAttempts = 18;

    function pickWidthSoon() {
        setTimeout(function() {
            fcStep2AutoPickGateWidthAndCalculate();
        }, 420);
    }

    function tryClick() {
        attempts++;
        var $btn = $('#btn-gate.fencing-btn-modal').first();
        if (!$btn.length) {
            $btn = $('.fencing-panel-controls .fencing-btn-modal[data-key="gate"]').first();
        }
        if (!$btn.length) {
            $btn = $('.fencing-panel-gate .fencing-btn-modal[data-key="gate"]').first();
        }
        if ($btn.length) {
            $btn.trigger('click');
            pickWidthSoon();
            return;
        }
        if (attempts < maxAttempts) {
            setTimeout(tryClick, 100);
        } else {
            pickWidthSoon();
        }
    }

    setTimeout(tryClick, 180);
}

/** After Gate Options modal opens: pick lowest STD gate width (or first) and trigger change / calculate. */
function fcStep2AutoPickGateWidthAndCalculate() {
    var $stdSel = $('.fencing-container[data-key="gate"] [name="gate_width"] select');
    if (!$stdSel.length) {
        $stdSel = $('#fc-control-modal [name="gate_width"] select, .js-fencing-modal [name="gate_width"] select');
    }
    if ($stdSel.length) {
        var $opts = $stdSel.first().find('option:not(:disabled)');
        var $pick = $opts.filter(function() {
            return this.selected && String(this.value || '').trim() !== '';
        }).first();
        if (!$pick.length) {
            var bestEl = null;
            var bestMm = Infinity;
            $opts.each(function() {
                var mm = parseInt(String(this.value || '').replace(/,/g, ''), 10);
                if (Number.isFinite(mm) && mm > 0 && mm < bestMm) {
                    bestMm = mm;
                    bestEl = this;
                }
            });
            $pick = bestEl ? $(bestEl) : $opts.first();
        }
        if ($pick.length && String($pick.val() || '').trim() !== '') {
            fcSuppressControlModalCloseOnFcSelectChange = true;
            try {
                $stdSel.first().val($pick.val()).trigger('change');
            } finally {
                fcSuppressControlModalCloseOnFcSelectChange = false;
            }
            return;
        }
    }
    try {
        FENCE.call('update_custom_fence_gate');
    } catch (e1) {}
    try {
        btnCalculate();
    } catch (e2) {}
    try {
        var fdPick = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (fdPick && typeof SlatFence !== 'undefined' && SlatFence.isMainSlatSlug(fdPick.slug)) {
            updateOverAllLength();
            SlatFence.syncStep2GateOnlyOverallField(fdPick, { persist: true });
        }
    } catch (eGo) {}
}

function fcGateOnlyStep2Enable() {
    var $box = $(FENCES.el.measurementBoxNumber);
    var $row = $('.select-gate_only_step2');
    var prev = $box.val() || '';
    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    var slatStdGo =
        fd &&
        typeof SlatFence !== 'undefined' &&
        SlatFence.isMainSlatSlug(fd.slug);

    if (!slatStdGo || !SlatFence.isGateOnlyPlaceholderMm(prev)) {
        if (prev && !(slatStdGo && SlatFence.isGateOnlyPlaceholderMm(prev))) {
            $box.attr('data-prev-gate-only-mbn', prev);
        }
    }
    if (!slatStdGo) {
        $box.val(9999).attr('data-last', '9999');
    }

    var _width = $('[name="width"]');
    var default_width = fd?.data?.settings?.gate?.size?.width;
    if (_width.length && !_width.val()) {
        _width.val(default_width);
    }

    // The section's saved settings before the tick writes its gate row: a refused tick puts them back.
    var segKey = fd ? 'custom_fence-' + fd.tab + '-' + fd.slug : '';
    var segBefore = segKey ? localStorage.getItem(segKey) : null;

    updateGateOnly(true);
    // Before the length is filled, so it counts the No Post ends.
    fcSeedGateOnlyNoPost();
    removeStepPanels();
    if (!slatStdGo) {
        updateOverAllLength();
    }

    FENCE.call('update_gate', 'add');
    FENCE.call('update_custom_fence_gate');
    /* Slat: Gate ONLY derives Overall Length itself (leaf + posts + gaps), so an empty box is not a
       missing answer. The validator already accepts that - but only once a gate row exists, and on a
       fresh section that row is written by the Calculate this validation was blocking. Fill the box
       first, from the stored custom leaf where there is one, else the STD leaf, so Gate ONLY can be
       turned on before any length is typed and no message lands on the length field. */
    if (slatStdGo && (!$box.val() || SlatFence.isGateOnlyPlaceholderMm($box.val()))) {
        var fdFill = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : fd;
        var fillMm = null;
        try {
            if (typeof SlatFence.isSlatCustomGateFd === 'function' && SlatFence.isSlatCustomGateFd(fdFill)) {
                var leafFill = SlatFence.resolveCustomGateLeafWidthMm(fdFill, {});
                if (leafFill) {
                    fillMm = SlatFence.computeDisplayOverallFromGateLeafMm(fdFill, leafFill, {
                        isDouble: SlatFence.resolveGateTypeIsDouble(fdFill)
                    });
                }
            }
            if (fillMm == null || !Number.isFinite(fillMm) || fillMm <= 0) {
                var infoFill = (fdFill && fdFill.info) || [];
                var hasGateRowFill = infoFill.some(function(item) {
                    return item && item.control_key === 'gate';
                });
                var fdStd = hasGateRowFill
                    ? fdFill
                    : $.extend({}, fdFill, {
                          info: infoFill.concat([{ control_key: 'gate', settings: {} }])
                      });
                fillMm = FENCE.getStdGateMinOverallPhysicalMm(fdStd);
            }
        } catch (eFill) {
            fillMm = null;
        }
        if (Number.isFinite(fillMm) && fillMm > 0) {
            $box.val(fillMm).attr('data-last', String(fillMm));
            $box.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');
        }
    }
    if (!validateStep2BeforeCalculate(false)) {
        updateGateOnly(false);
        // The tick's gate row stayed behind: the next Calculate drew a gate nobody added, or put the section's own gate
        // back in the first bay.
        if (segKey) {
            if (segBefore === null) {
                localStorage.removeItem(segKey);
            } else {
                localStorage.setItem(segKey, segBefore);
            }
        }
        $box.val(prev);
        if (prev) {
            $box.attr('data-last', prev);
        } else {
            $box.removeAttr('data-last');
        }
        $box.removeAttr('data-prev-gate-only-mbn');
        $row.removeClass('fc-selected');
        $row.find('[name="gate_only_step2"]').prop('checked', false);
        if (typeof checkGateOnly === 'function') {
            checkGateOnly();
        }
        // A refused tick said nothing: Step 2 hides its messages until armed, and the length's was cleared here.
        // Checked again with the tick off, so each empty or wrong field carries the message Calculate gives it.
        fcArmStep2Errors();
        fcStep2QuietDisabledHeight(true);
        validateStep2BeforeCalculate(false);
        return;
    }

    btnCalculate();

    if (slatStdGo) {
        try {
            updateOverAllLength();
        } catch (eOal) {}
        try {
            SlatFence.syncStep2GateOnlyOverallField(getSelectedFenceData(), { persist: true });
        } catch (eSync) {}
    }

    if (typeof checkGateOnly === 'function') {
        checkGateOnly();
    } else if (slatStdGo) {
        try {
            SlatFence.syncStep2GateOnlyHeightMode(getSelectedFenceData());
        } catch (eSyncH) {}
    }

    try {
        if (typeof fcPersistStep2Immediate === 'function') {
            fcPersistStep2Immediate({ force: true });
        }
    } catch (ePs) {}

    fcOpenStep2GateOptionsModalThenPickWidth();
}

function fcHidePlannerStep3Results() {
    try {
        $(FENCES.el.fencingPanelContainer).html('');
    } catch (e) {}
    $('.js-fc-form-step[data-section="3"]').hide();
    try {
        $('.fencing-result-msg').hide();
    } catch (e2) {}
    try {
        $('.err-message').html('');
    } catch (e3) {}
    // NEXT > Select PLAN OPTIONS is no longer held disabled; fcValidatePlannerStep3Ready() answers
    // on click instead. Its message goes with the results it was about.
    if (typeof fcClearPlannerStep3Validation === 'function') {
        fcClearPlannerStep3Validation();
    }
}

/**
 * Clear Step 2 Gate ONLY UI + storage when the gate was removed elsewhere (e.g. Delete in Gate Options).
 * Does not call `move_the_gate` — the gate is already gone.
 */
function fcUncheckStep2GateOnlyAfterGateDelete() {
    try {
        var fdRm = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (fdRm && typeof fcRemoveGateSegmentFromStorage === 'function') {
            fcRemoveGateSegmentFromStorage(fdRm.tab, fdRm.slug);
        }
    } catch (eSeg) {}

    var $row = $('.select-gate_only_step2');
    if (!$row.length) {
        return;
    }

    var wasOn =
        $row.hasClass('fc-selected') ||
        $row.find('[name="gate_only_step2"]').prop('checked');

    var gateOnlyStored = false;
    try {
        var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        var gateRow = (fd?.info || []).filter(function(it) {
            return it && it.control_key === 'gate';
        })[0];
        gateOnlyStored = !!(gateRow && gateRow.settings && gateRow.settings.gateOnly);
    } catch (eFd) {}

    if (!wasOn && !gateOnlyStored) {
        return;
    }

    var $box = $(FENCES.el.measurementBoxNumber);
    try {
        updateGateOnly(false);
    } catch (eGo) {}

    $row.removeClass('fc-selected');
    $row.find('[name="gate_only_step2"]').prop('checked', false);

    var prev = $box.attr('data-prev-gate-only-mbn');
    if (prev !== undefined && prev !== null && String(prev) !== '') {
        $box.val(prev);
        $box.attr('data-last', prev);
    } else {
        $box.val('');
        $box.removeAttr('data-last');
    }
    $box.removeAttr('data-prev-gate-only-mbn');
    $box.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');

    fcHidePlannerStep3Results();
    try {
        measurementBoxNumber();
    } catch (eMb) {}
    if (typeof checkGateOnly === 'function') {
        checkGateOnly();
    }
    try {
        updateCalculateButtonByStep2Completeness();
    } catch (eUp) {}
    try {
        FENCE.call('update_custom_fence_tab');
    } catch (eTab) {}
    try {
        if (typeof fcPersistStep2Immediate === 'function') {
            fcPersistStep2Immediate({ force: true });
        }
    } catch (ePs) {}
    try {
        if (
            typeof SlatFence !== 'undefined' &&
            typeof SlatFence.syncStep2BlocksSpacingBeforeOverall === 'function'
        ) {
            SlatFence.syncStep2BlocksSpacingBeforeOverall();
        }
    } catch (eSp) {}
}

function fcGateOnlyStep2Disable() {
    var $row = $('.select-gate_only_step2');
    var $box = $(FENCES.el.measurementBoxNumber);
    $row.removeClass('fc-selected');
    $row.find('[name="gate_only_step2"]').prop('checked', false);
    updateGateOnly(false);
    $box.val('');
    $box.removeAttr('data-last');
    $box.removeAttr('data-prev-gate-only-mbn');
    $box.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');
    try {
        FCModal.close('#fc-control-modal');
    } catch (eMc) {}
    try {
        FENCE.call('move_the_gate', 'delete', { skipGateOnlySync: true });
    } catch (eRmGate) {}
    fcHidePlannerStep3Results();
    try {
        measurementBoxNumber();
    } catch (eMb) {}
    if (typeof checkGateOnly === 'function') {
        checkGateOnly();
    }
    try {
        updateCalculateButtonByStep2Completeness();
    } catch (eUp) {}
    try {
        FENCE.call('update_custom_fence_tab');
    } catch (eTab) {}
    try {
        if (typeof fcPersistStep2Immediate === 'function') {
            fcPersistStep2Immediate({ force: true });
        }
    } catch (ePs) {}
    // measurementBoxNumber() and the tab reload above re-validate the box we just emptied. Empty here
    // means "not answered yet", not a wrong entry: the customer clicked a checkbox, not the length field.
    if (!$box.val()) {
        $box.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');
    }
}

_doc.on('click', '.select-gate_only_step2', function(e) {
    e.preventDefault();
    var $row = $(this);
    var $cb = $row.find('[name="gate_only_step2"]');
    var turningOn = !$cb.prop('checked');
    $cb.prop('checked', turningOn);
    $row.toggleClass('fc-selected', turningOn);
    if (turningOn) {
        fcGateOnlyStep2Enable();
    } else {
        fcGateOnlyStep2Disable();
    }
});

//----------------------------------------------------------------------------------

/**
 * The style card carries this section's own Reset (X) and Delete controls, so a click on one of
 * them bubbles here as if it were a style pick. fcFenceResetAll defers its work in a setTimeout,
 * which meant the style handlers ran afterwards and wrote custom_fence-{tab} straight back — the
 * section came back labelled with its old style, empty, and Step 4 still counted it as a fence.
 */
function fcClickIsSectionControl(e) {
    var t = e && (e.target || (e.originalEvent && e.originalEvent.target));
    if (!t || typeof t.closest !== 'function') {
        return false;
    }
    return !!t.closest('.fc-fence-reset-all, .fc-fence-reset, .js-btn-delete-fence');
}

_doc.on('click', '.fencing-style-item', fencingStyleItem);

function fencingStyleItem(e) {
    var _this = $(this);

    if (fcClickIsSectionControl(e)) {
        return;
    }

    if (_this.hasClass('fencing-style-item--unavailable') || _this.attr('data-live') === '0') {
        return;
    }

    var plannerPage = $('.fc-planner-page').length;
    var tabIdx = $('.fencing-tab.fencing-tab-selected').index();
    var prevSlugRaw = $('.fencing-style-item.fsi-selected').attr('data-slug');
    var newSlugRaw = _this.attr('data-slug');
    var prevSlugNorm =
        prevSlugRaw && typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(String(prevSlugRaw))
            : String(prevSlugRaw || '');
    var newSlugNorm =
        newSlugRaw && typeof normalizeFenceStyleSlug === 'function'
            ? normalizeFenceStyleSlug(String(newSlugRaw))
            : String(newSlugRaw || '');

    var styleChanged =
        !!plannerPage &&
        prevSlugRaw &&
        newSlugRaw &&
        prevSlugNorm !== newSlugNorm;

    var gateOnlyPrev = false;
    if (styleChanged && typeof getSelectedFenceData === 'function') {
        var prevFd = getSelectedFenceData(prevSlugRaw, tabIdx);
        var g0 = prevFd.info.filter(function(item) {
            return item.control_key === 'gate';
        })[0];
        gateOnlyPrev = !!(
            (g0 && g0.settings && g0.settings.gateOnly) ||
            (prevFd.tabInfo[0] && prevFd.tabInfo[0].gateOnly)
        );
        if (gateOnlyPrev && typeof fcSaveStep2GateOnlySnapshot === 'function') {
            fcSaveStep2GateOnlySnapshot(tabIdx, prevSlugNorm, prevFd);
        }
    }

    if (styleChanged && plannerPage && typeof fcPersistStep2ForOutgoingFenceStyle === 'function') {
        fcPersistStep2ForOutgoingFenceStyle(tabIdx, prevSlugNorm);
    }
    if (styleChanged && plannerPage && typeof fcMarkStep2Committed === 'function') {
        fcMarkStep2Committed();
    }

    if (
        styleChanged &&
        plannerPage &&
        typeof fcStripSlatMaxHeightCopiedFromBarr === 'function'
    ) {
        fcStripSlatMaxHeightCopiedFromBarr(tabIdx, prevSlugNorm, newSlugNorm);
    }

    var alreadyActive = _this.hasClass('fsi-selected');
    var userTrustedClick =
        !!(e && e.originalEvent && e.originalEvent.isTrusted === true);

    $('.fencing-style-item').removeClass('fsi-selected');

    _this.addClass('fsi-selected');

    // Only rewrite ?fence= when it already exists (e.g. /planner?fence=slat → flat_top).
    // Do not add fence to a clean /planner URL.
    if (plannerPage && typeof HELPER.syncFenceURLParam === 'function') {
        HELPER.syncFenceURLParam(newSlugNorm || newSlugRaw);
    }

    extra_fields();
    fcDisarmStep2Errors();

    if (plannerPage) {
        try {
            var snapRaw = localStorage.getItem(fcStep2GateOnlySnapKey(tabIdx, newSlugNorm));
            if (snapRaw && typeof fcApplyStep2GateOnlySnapshot === 'function') {
                fcApplyStep2GateOnlySnapshot(JSON.parse(snapRaw));
            } else if (gateOnlyPrev && typeof fcClearStep2AfterGateOnlyStyleSwitch === 'function') {
                fcClearStep2AfterGateOnlyStyleSwitch();
            }
        } catch (errSnap) {}
    }

    var canRenderStep3 = false;
    try {
        canRenderStep3 = !!updateCalculateButtonByStep2Completeness();
    } catch (err) {}
    if (canRenderStep3) {
        var didAutoCalc = false;
        try {
            didAutoCalc = !!plannerTryAutoCalculateIfStep2Complete({
                scrollToStep3: false,
                showNativeTooltip: false
            });
        } catch (err2) {}
        if (!didAutoCalc) {
            try {
                if (
                    typeof fcValidateOverallLengthMm !== 'function' ||
                    fcValidateOverallLengthMm().valid
                ) {
                    FENCE.call('load_fencing_items');
                } else if (typeof fcApplyOverallLengthValidationUi === 'function') {
                    fcApplyOverallLengthValidationUi({ hideStep3: true });
                }
            } catch (e2) {}
        }
    } else {
        fcHidePlannerStep3Results();
    }

    if (styleChanged && plannerPage && typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(newSlugNorm)) {
        try {
            var fdStyle = typeof getSelectedFenceData === 'function' ? getSelectedFenceData(newSlugNorm) : null;
            SlatFence.syncStep2MaxFenceHeightDisabledState(newSlugNorm);
            SlatFence.scheduleStep2SlatSelect2AfterVisible(
                newSlugNorm,
                fdStyle && fdStyle.tabInfo ? fdStyle.tabInfo[0] : null
            );
        } catch (errH2) {}
    }

    $('.js-fc-form-step[data-section="2"]').fadeIn(200, function() {
        if (alreadyActive && userTrustedClick) {
            $(this).scrollTo(100, 54);
        }
    });

    setTimeout(function() {
        checkGateOnly();
        if (typeof fcSyncStep2GateOnlyVisibility === 'function') {
            fcSyncStep2GateOnlyVisibility();
        }
        try { updateCalculateButtonByStep2Completeness(); } catch (err) {}
        try {
            if (typeof SlatFence !== 'undefined' && typeof SlatFence.scheduleStep2SlatSelect2AfterVisible === 'function') {
                var fdVis = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
                SlatFence.scheduleStep2SlatSelect2AfterVisible(
                    fdVis ? fdVis.slug : '',
                    fdVis && fdVis.tabInfo ? fdVis.tabInfo[0] : null
                );
            } else if (typeof fcInitStep2Select2 === 'function') {
                fcInitStep2Select2();
            }
        } catch (errS2) {}

    }, 100);    
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fencing-style-item', fencingStyleItem_2);

function fencingStyleItem_2(e) {
    var _this = $(this);
    if (fcClickIsSectionControl(e)) {
        return;
    }
    if (_this.hasClass('fencing-style-item--unavailable') || _this.attr('data-live') === '0') {
        return;
    }

    var fd = getSelectedFenceData();

    var gate_data = fd.info.filter(function(item) {
        return item.control_key == 'gate';
    });

    gateOnly = gate_data[0]?.settings?.gateOnly;

    if(gateOnly) {
        updateOverAllLength();
    }

    FENCE.call('update_custom_fence_style_item');
    // New sections start with no `custom_fence-{tab}` row; Step 2 may still be "dirty" from
    // programmatic resets — always seed storage when a style is picked on the planner.
    FENCE.call('set_cutom_fence_data', $('.fc-planner-page').length ? { force: true } : {});

    setTimeout(function() {
        try {
            if (typeof fcSyncPlannerUpdateButtonVisibility === 'function') {
                fcSyncPlannerUpdateButtonVisibility();
            }
            // After the save above, so a switch away from Slat Infill drops its post finish.
            if (typeof fcPrunePostFinish === 'function') {
                fcPrunePostFinish();
            }
        } catch (err) {}
    }, 0);
}

//----------------------------------------------------------------------------------

_doc.on('click', '#btn-gate', btnGate);

_doc.on('click', '#btn-planner-summary', function() {
    if (typeof fcOpenPlannerSummaryModal === 'function') {
        fcOpenPlannerSummaryModal();
    }
});

_doc.on('click', '.fc-project-plan-summary-btn', function() {
    var section = parseInt($(this).data('section'), 10);
    if (typeof fcOpenPlannerSummaryModal === 'function') {
        fcOpenPlannerSummaryModal(Number.isFinite(section) ? section : undefined);
    }
});

/** True when the active planner diagram already has a gate panel. */
function fcPlannerGateIsOnPlan() {
    return $('.fencing-panel-gate:visible').length > 0;
}

/** Keep #btn-gate in Gate Options mode when a gate is already on the plan. */
function fcSyncPlannerGateButtonMode($btn) {
    $btn = $btn && $btn.length ? $btn : $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.btnGate : '#btn-gate');
    if (!$btn.length || !fcPlannerGateIsOnPlan()) {
        return;
    }
    $btn.addClass('edit-gate').removeClass('add-gate');
    if (!/gate\s*options/i.test($btn.text())) {
        $btn.html('<span>Gate</span> Options');
    }
}

function btnGate() {
    var _this = $(this),
        data = {};

    if (_this.prop('disabled')) {
        return;
    }

    if (_this.hasClass('edit-gate') || fcPlannerGateIsOnPlan()) {
        fcSyncPlannerGateButtonMode(_this);
        return;
    }

    data.gate = 1;
    var $oalBox = $(FENCES.el.measurementBoxNumber).first();
    var oalBefore = $oalBox.val();
    updateOverAllLength(data);

    FENCE.call('update_gate', 'add');
    FENCE.call('update_custom_fence_gate');

    try {
        var fdGate = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (fdGate && typeof fcSyncGateMinOverallLength === 'function') {
            fcSyncGateMinOverallLength(fdGate);
            updateOverAllLength();
        }
    } catch (eGateOal) {}

    // The length checks above only rewrite the box (gate minimum, gate band): the drawing behind the
    // drawer still showed the old length until the next Calculate. Commit and redraw as the drawers'
    // own controls do (fcSelectPost), so the gate-only run the box now names is what is drawn.
    if ($oalBox.val() !== oalBefore) {
        try {
            btnCalculate();
        } catch (eGateCalc) {}
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', FC_PRESSABLE_SELECTOR + ', ' + FC_PRESSABLE_CHILD_SELECTOR, fcPressableClickEffect);

function fcPressableClickEffect() {
    var $el = $(this);
    var $target = $el.closest('.fc-select-color').first();
    if (!$target.length) {
        $target = $el.closest('#submit-modal .fc-other-products .fc-form-check-img').first();
    }
    if (!$target.length) {
        $target = $el;
    }
    fcTriggerPressEffect($target);
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-move-post', fcMovePost);

function fcMovePost() {
    var _this = $(this),
        move = _this.data('move'),
        gate = $('.fencing-panel-gate:visible');

    if (_this.hasClass('disabled')) {
        return;
    }

    FENCE.call('move_the_gate', move);

    $('[data-section="3"]').scrollTo(100, 57);
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fencing-qty-plus', fencingQtyPlus);

function fencingQtyPlus() {
    var _this = $(this),
        input = _this.closest('.fencing-mb-input').find('input'),
        max = parseInt(input.attr('data-max')),
        val = input.val();

    // Step 2's box stops at the style's own maximum (one Slat Infill opening's 3,000), not the planner-wide one.
    if (input.hasClass('measurement-box-number') && typeof fcValidateOverallLengthMm === 'function') {
        var styleMax = fcValidateOverallLengthMm({ el: input[0] }).max;
        if (Number.isFinite(styleMax)) {
            max = styleMax;
        }
    }

    if (!val) {
        input.val(max);
        measurementBoxNumber();

        var $qtyBtn = _this.closest('.fc-input-container').find('[type="button"]');
        if (!$qtyBtn.hasClass('fc-gate-modal-calculate-btn')) {
            $qtyBtn.removeAttr('disabled')
                .removeClass('disabled')
                .removeClass('btn-light')
                .addClass('btn-dark');
        }
    } else {
        if (val < max) {
            input.val(parseInt(val, 10) + 1);
        }
    }

    if (input.hasClass('measurement-box-number')) {
        try {
            measurementBoxNumber();
        } catch (eMbQty) {}
    }

    if (input.attr('name') === 'max_fence_height') {
        input.trigger('input');
    } else if (input.attr('name') === 'gate_max_fence_height') {
        try {
            gateMaxFenceHeightValidation.call(input[0], { target: input[0], type: 'input' });
        } catch (eGhQty) {}
    } else if (
        input.attr('name') === 'width' &&
        input.closest('.custom-gate').length &&
        typeof SlatFence !== 'undefined'
    ) {
        input.trigger('keyup');
    }

    if (input.closest('.custom-gate').length && typeof SlatFence !== 'undefined' && SlatFence.syncGateModalCalculateButtonState) {
        SlatFence.syncGateModalCalculateButtonState();
    }

    $('.error-msg').removeClass('fcim-show').html('');
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fencing-qty-minus', fencingQtyMinus);

function fencingQtyMinus() {
    var _this = $(this),
        input = _this.closest('.fencing-mb-input').find('input'),
        min = parseInt(input.attr('data-min')),
        val = input.val() || min;

    if (!val) {
        input.val(min);
    } else {
        if (val > min) {
            input.val(parseInt(val, 10) - 1);
        }
    }

    if (input.hasClass('measurement-box-number')) {
        try {
            measurementBoxNumber();
        } catch (eMbQty) {}
    }

    if (input.attr('name') === 'max_fence_height') {
        input.trigger('input');
    } else if (input.attr('name') === 'gate_max_fence_height') {
        try {
            gateMaxFenceHeightValidation.call(input[0], { target: input[0], type: 'input' });
        } catch (eGhQty) {}
    } else if (
        input.attr('name') === 'width' &&
        input.closest('.custom-gate').length &&
        typeof SlatFence !== 'undefined'
    ) {
        input.trigger('keyup');
    }

    if (input.closest('.custom-gate').length && typeof SlatFence !== 'undefined' && SlatFence.syncGateModalCalculateButtonState) {
        SlatFence.syncGateModalCalculateButtonState();
    }

    $('.error-msg').removeClass('fcim-show').html('');
}

//----------------------------------------------------------------------------------

_doc.on('click', '.btn-get-link', savePlanner);

//----------------------------------------------------------------------------------

_doc.on('click', '.btn-copy-link', btnCopyLink);

function btnCopyLink() {
    var _this = $(this),
        id = _this.attr('data-id'),
        text = _this.html(),
        r = document.createRange();

    $('#' + id).show();

    r?.selectNode(document.getElementById(id));

    window.getSelection().removeAllRanges();
    window.getSelection().addRange(r);
    document.execCommand('copy');
    window.getSelection().removeAllRanges();

    // $this.html('COPIED');
    $('#' + id).css({ 'background': '#ffeb3b', 'cursor': 'progress' });

    setTimeout(function() {
        $('#' + id).css({ 'background': '', 'cursor': '' });
    }, 500);
}

_doc.on('click', '.fc-copy-quote-link', fcCopyQuoteLink);

function fcCopyTextToClipboard(text, onDone) {
    if (!text) {
        return;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(onDone).catch(function() {
            fcCopyTextToClipboardFallback(text, onDone);
        });
        return;
    }
    fcCopyTextToClipboardFallback(text, onDone);
}

function fcCopyTextToClipboardFallback(text, onDone) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
        document.execCommand('copy');
    } catch (e) {}
    document.body.removeChild(ta);
    if (typeof onDone === 'function') {
        onDone();
    }
}

function fcCopyQuoteLink(e) {
    e.preventDefault();
    e.stopPropagation();

    var $btn = $(this);
    var url = ($btn.attr('data-copy-url') || '').trim();
    if (!url) {
        return;
    }

    var $label = $btn.find('.fc-copy-quote-link__label');
    var label = $btn.data('fc-copy-label');
    if (label === undefined || label === null || label === '') {
        label = $label.length ? $label.text().trim() : $btn.text().trim();
        $btn.data('fc-copy-label', label);
    }

    fcCopyTextToClipboard(url, function() {
        if ($label.length) {
            $label.text('Copied!');
        } else {
            $btn.text('Copied!');
        }
        /* The label is the only confirmation, and it is hidden where the button is icon-only —
           the class lets CSS show the result some other way there (see .is-copied). */
        $btn.addClass('is-copied');
        setTimeout(function() {
            if ($label.length) {
                $label.text(label);
            } else {
                $btn.text(label);
            }
            $btn.removeClass('is-copied');
        }, 2000);
    });
}

//----------------------------------------------------------------------------------

// A drawer tile ruled out for the section (a Slat post too short for the fence) takes no pick: bound first, so no tile
// handler below runs, and its data-unavailable-* says why.
_doc.on('click', '.fc-select--unavailable', fcSelectUnavailable);

function fcSelectUnavailable(event) {
    var $tile = $(this);

    event.preventDefault();
    event.stopImmediatePropagation();
    if ($tile.attr('data-unavailable-note')) {
        // The toast takes HTML; these two are plain text.
        popupToast($('<i>').text($tile.attr('data-unavailable-title') || 'Not available').html(), $('<i>').text($tile.attr('data-unavailable-note')).html(), 'OFF');
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-select-post, .fc-select-item', fcSelectPostItem);

// Slat's Post Length follows the footing and the pick just made: after the pick is marked above, before fcSelectPost saves it.
_doc.on('click', '#fc-control-modal .fc-select-post', function() {
    if (typeof SlatFence !== 'undefined') {
        SlatFence.syncPostLengthTiles($(this));
    }
});

// Slat's Cut posts on site switch, in the same card: the tiles follow it and it is stored at once.
_doc.on('change', '#fc-control-modal .fc-post-cut__input', function() {
    if (typeof SlatFence !== 'undefined') {
        SlatFence.togglePostCut($(this));
    }
});

// The cuts dropdown under a Post Length tile, Select2's box included. Its click stops here: the cell around it would pick
// the tile, and on a phone that closes the drawer under the open list.
_doc.on('click', '#fc-control-modal .fc-post-cuts-wrap', function(event) {
    event.stopPropagation();
});

_doc.on('change', '#fc-control-modal .fc-post-cuts', function() {
    if (typeof SlatFence !== 'undefined') {
        SlatFence.pickPostCuts($(this));
    }
});

// Slat's Gate Alignment in the gate drawer: a tile, or Enter / Space on it, stores the choice and redraws the fence.
_doc.on('click keydown', '#fc-control-modal .fc-gate-align__pick', function(event) {
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') {
        return;
    }
    event.preventDefault();
    if (typeof SlatFence !== 'undefined') {
        SlatFence.pickGateAlign($(this));
    }
});

// The choice is offered only while the gate's height differs from the fence's, and never on Gate ONLY.
_doc.on('change input', '#fc-control-modal [name="gate_max_fence_height"]', function() {
    if (typeof SlatFence !== 'undefined') {
        SlatFence.syncGateAlignField();
    }
});

// Panel Options' Even Size note follows a pick in the drawer (Width Dimension From moves its figures), once fcSelectPost has saved it.
_doc.on('click', '#fc-control-modal .fc-select-post', function() {
    setTimeout(function() {
        if (typeof SlatFence !== 'undefined') {
            SlatFence.syncEvenOverNote();
        }
    }, 0);
});

// A move takes the gate to an end of the run or off it: Top's note names the end post only while there is one.
_doc.on('click', '#fc-control-modal .select-gate_only, #fc-control-modal .fc-move-post', function() {
    setTimeout(function() {
        if (typeof SlatFence !== 'undefined') {
            SlatFence.syncGateAlignField();
        }
    }, 0);
});

function fcSelectPostItem() {
    // A tap inside a Slick carousel lands on whichever copy of the tile is on screen, and that is
    // usually a clone - see fcResolveSlickOptionOriginal(). Everything below reads off the real
    // slide instead, which is the only one the readers of a selection count.
    var _this =
            typeof fcResolveSlickOptionOriginal === 'function'
                ? fcResolveSlickOptionOriginal($(this))
                : $(this),
        slug = _this.attr('data-slug'),
        getFormField = _this.closest('.fc-form-field');

    // A colour swatch is both .fc-select-item and .fc-select-color, so it reaches this handler as
    // well as fcSelectColor; the guard has to be on both or the greyed-out swatch still takes the
    // selection here (see fcApplyPanelOptionColorRestrictions).
    if (_this.hasClass('fc-select-color--unavailable')) {
        return;
    }

    _this.closest('.fencing-form-group').find('.fc-select').removeClass('fc-selected');
    _this.addClass('fc-selected');

    // The clones are static copies, so the tile that was actually tapped needs painting too.
    if (typeof fcSyncSlickOptionCopies === 'function') {
        fcSyncSlickOptionCopies(_this);
    }

    getFormField.attr('value', slug);

    HELPER.getSelectedColorDetails(_this, getFormField);

    // The marker outlives the drawer and a Step 4 colour swatch is a .fc-select-item too, so the tile must be in the drawer.
    var inGateDrawer = $('.fencing-container').attr('data-key') === 'gate' && _this.closest('#fc-control-modal').length > 0;

    // Gate modal: persist selections immediately so they reload on open.
    // (Gate selections were previously saved after closing the modal, which can miss values.)
    if (inGateDrawer) {
        try { FENCE.call('update_custom_fence_gate'); } catch (err) {}

        if (getFormField.attr('name') === 'gate_hinge_type') {
            var fdHt = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
            if (
                fdHt &&
                fdHt.data &&
                fdHt.data.panel_group === 'a' &&
                typeof fcGlassPoolApplyHingeTypeChange === 'function'
            ) {
                try {
                    fcGlassPoolApplyHingeTypeChange(slug, fdHt);
                } catch (errHt) {}
            }
        }

        // Slat Fence: reflect "Type Of Gate" changes on the Step 3 gate label immediately.
        // (Do NOT call update_gate('edit') here; that can re-insert the gate and duplicate it.)
        if (getFormField.attr('name') === 'gate_type') {
            try { SlatFence.syncGateHingeField(); } catch (err) {}
            try { FENCE.call('refresh_gate_label'); } catch (err) {}
            var fdGt = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
            if (fdGt && typeof fcSyncGateMinOverallLength === 'function') {
                try {
                    fcSyncGateMinOverallLength(fdGt, { persist: true });
                } catch (eSyncGt) {}
                try { updateOverAllLength(); } catch (errOal) {}
                try { btnCalculate(); } catch (errCalc) {}
            }
        }

        // Width Dimension From (in Gate Options): only where the gate is dimensioned from, never the leaf width.
        if (getFormField.attr('name') === 'width_dimension_from') {
            try { widthDimensionFrom_change?.(); } catch (err) {}
        }
    }

    // Slat Fence: Width Dimension From now lives in Panel Options modal (text_option).
    // Auto-calculate on selection if Overall Length is valid.
    if ($('.fencing-container').attr('data-key') === 'panel_options' && getFormField.attr('name') === 'width_dimension_from') {
        try { widthDimensionFrom_change?.(); } catch (err) {}
    }

    if ($('.fencing-container').attr('data-key') == 'right_side') {
        if (typeof fcFenceDiagramScrollCenter === 'function') {
            fcFenceDiagramScrollCenter('.panel-post:last', 300);
        } else {
            $('.fencing-display-result').scrollCenter('.panel-post:last', 300);
        }
    }

    if ($('.fencing-container').attr('data-key') == 'left_side') {
        if (typeof fcFenceDiagramScrollCenter === 'function') {
            fcFenceDiagramScrollCenter('.panel-post:first', 300);
        } else {
            $('.fencing-display-result').scrollCenter('.panel-post:first', 300);
        }
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-select-post', lastClickedElement);
_doc.on('change', '.fc-select-option', fcSelectOption);

function lastClickedElement() {
    var _this = $(this),
        slug = _this.attr('data-slug'),
        getFormField = _this.closest('.fc-form-field');

    // Store last clicked element
    data = {
        'name' : getFormField.attr('name'),
        'value' : slug
    }
    localStorage.setItem('last-clicked-value', JSON.stringify(data));
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-modal-content', function(e) {
    e.stopPropagation();
});

//----------------------------------------------------------------------------------

_doc.on('click', '.fencing-tab', fencingTab);

function fencingTab() {

    fcDisarmStep2Errors();

    var _this = $(this);
    var $plannerStrip =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$()
            : null;
    var prevTabIdx = -1;
    if ($plannerStrip && $plannerStrip.length) {
        var $prevSel = $plannerStrip.filter('.fencing-tab-selected');
        prevTabIdx = $plannerStrip.index($prevSel);
    } else {
        prevTabIdx = $('.fencing-tab.fencing-tab-selected').index();
    }

    // Persist Step 2 + section row for the tab we are leaving (otherwise fields only
    // saved on Calculate or fence-style click are lost when switching sections).
    var nextTabIdx =
        $plannerStrip && $plannerStrip.length ? $plannerStrip.index(_this) : _this.index();
    if (prevTabIdx >= 0 && prevTabIdx !== nextTabIdx) {
        var skipLeavingPersist = false;
        if ($plannerStrip && $plannerStrip.length) {
            var $leavingTab = $plannerStrip.eq(prevTabIdx);
            if ($leavingTab.length && $leavingTab.hasClass('is-deleting')) {
                skipLeavingPersist = true;
            }
        } else if ($('.fencing-tab.fencing-tab-selected').hasClass('is-deleting')) {
            skipLeavingPersist = true;
        }
        // Do not write localStorage for a tab being removed — delete flow already reindexed
        // custom_fence-*; persisting here overwrote e.g. custom_fence-3 with the deleted section's DOM.
        if (!skipLeavingPersist) {
            try {
                if (typeof fcPersistStep2Immediate === 'function') {
                    fcPersistStep2Immediate();
                } else {
                    FENCE.call('set_cutom_fence_data');
                }
            } catch (e) {}
        }
    }

    $(FENCES.el.fencingContainer).attr('data-key', '');

    if (
        typeof SlatFence !== 'undefined' &&
        typeof SlatFence.resetSlatDisplayScaling === 'function'
    ) {
        SlatFence.resetSlatDisplayScaling();
    }

    $('.fencing-tab').removeClass('fencing-tab-selected');

    _this.addClass('fencing-tab-selected');

    var tab =
            $plannerStrip && $plannerStrip.length
                ? $plannerStrip.index(_this)
                : $('.fencing-tab.fencing-tab-selected').index(),
        modal_key = $('.fencing-container').attr('data-key'),
        custom_fence_tabs = localStorage.getItem('custom_fence-' + tab);

    const custom_fence_tab = custom_fence_tabs ? JSON.parse(custom_fence_tabs) : [];

    HELPER.resetSectionsBlocks();

    // .not('.slick-cloned'): the slug matches Slick's clones too, and the re-click below then
    // left the class on the last clone — the real slide came back from a tab switch unmarked.
    $('.fencing-style-item[data-slug="' + custom_fence_tab[0]?.style + '"]')
        .not('.slick-cloned')
        .addClass('fsi-selected');
    var tabRow0 = custom_fence_tab[0];
    var styleSlug = tabRow0?.style;
    if (styleSlug && typeof fcStripOverMaxOverallLengthFromTabStorage === 'function') {
        fcStripOverMaxOverallLengthFromTabStorage(tab, styleSlug);
        try {
            var rawTabFresh = localStorage.getItem('custom_fence-' + tab);
            custom_fence_tab = rawTabFresh ? JSON.parse(rawTabFresh) : custom_fence_tab;
            tabRow0 = custom_fence_tab[0] || tabRow0;
        } catch (eTabFresh) {}
    }
    var measurement = FENCES.defaultValues.measurement;
    if (styleSlug && typeof fcGetStep2MeasurementForStyle === 'function') {
        var mSnap = fcGetStep2MeasurementForStyle(tabRow0, styleSlug);
        if (mSnap && mSnap.val !== undefined && mSnap.val !== null && String(mSnap.val) !== '') {
            measurement = mSnap.val;
        } else if (typeof fcGetStep2CalculateValueForStyle === 'function') {
            var cvSnap = fcGetStep2CalculateValueForStyle(tabRow0, styleSlug);
            if (cvSnap !== undefined && cvSnap !== null && String(cvSnap) !== '') {
                measurement = cvSnap;
            }
        }
    }
    if (typeof fcSanitizeOverallLengthRestoreVal === 'function') {
        measurement = fcSanitizeOverallLengthRestoreVal(measurement);
    }
    if (typeof fcRunWithoutStep2DirtyTracking === 'function') {
        fcRunWithoutStep2DirtyTracking(function() {
            $('.measurement-box-number').val(measurement);
        });
    } else {
        $('.measurement-box-number').val(measurement);
    }
    if (!measurement) {
        $('.measurement-box-number').removeAttr('data-last');
        $('.measurement-box-number').removeAttr('data-prev-gate-only-mbn');
    }
    if (measurement && styleSlug && tabRow0 && typeof fcGetStep2MeasurementForStyle === 'function') {
        var mTab = fcGetStep2MeasurementForStyle(tabRow0, styleSlug);
        if (mTab && mTab.dataLast) {
            $('.measurement-box-number').attr('data-last', mTab.dataLast);
        }
        if (mTab && mTab.dataPrevGateOnlyMbn) {
            $('.measurement-box-number').attr('data-prev-gate-only-mbn', mTab.dataPrevGateOnlyMbn);
        }
    }

    FENCE.call('update_custom_fence_tab');

    $('.fsi-selected').not('.slick-cloned').first().trigger('click');

    if (typeof fcMarkStep2Committed === 'function') {
        fcMarkStep2Committed();
    }

    HELPER.loadStep3(custom_fence_tab[0]);

    if (_this.hasClass('fencing-tab')) {
        // Do not replace ?tab=2 (Project Options) with ?section=… — e.g. reload with ?tab=2 triggers a
        // programmatic fencing-tab click that must not wipe the planner tab query param.
        var $projectOptions = $('.fc-planner-page .fc-section-step[data-tab="2"]');
        if (!$projectOptions.length || !$projectOptions.is(':visible')) {
            HELPER.setSectionURLParam();
        }
    }

    // Project Options / Colour Options: re-measure Slick when switching section (?section=N).
    if ($('.fc-planner-page').length && $('.fc-planner-page .fc-step-4').is(':visible')) {
        if (typeof window.fcRefreshColorOptionsSlick === 'function') {
            requestAnimationFrame(function() {
                window.fcRefreshColorOptionsSlick();
            });
        }
    }

    // Center the active section tab in the horizontal strip when tabs overflow.
    setTimeout(function() {
        HELPER.scrollFencingTabIntoCenter(_this);
        // …and bring this section's fence style into the picker's visible window.
        HELPER.scrollFenceStyleIntoCenter();
    }, 0);
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fencing-modal .fc-select', fencingModalFcSelect);

function fencingModalFcSelect() {
    // Ensure gate selections are persisted before closing (modal fields become non-visible after close).
    try { FENCE.call('update_custom_fence_gate'); } catch (err) {}
    // The drawer stays open on a pick and keeps its opener lit; see FCModal.keepsOpenOnPick.
    if (FCModal.keepsOpenOnPick(this)) {
        return;
    }
    FCModal.close();
    $('.fc-btn-active').removeClass('fc-btn-active');
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-modal-options--ruled > [class*="col-"], .fc-fence-color-cell', fcSelectGridCell);

/** Ruled image grids and Fence Colour (style.css): a click anywhere in a cell, caption included, picks its tile. */
function fcSelectGridCell(event) {
    var tile = '.fc-select, .fc-fence-color-tile';
    if ($(event.target).closest(tile).length) {
        return;
    }
    $(this).children(tile).first().trigger('click');
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-select-2', fcSelect2);

function fcSelect2() {
    var _this = $(this),
        _checkbox = _this.find('[type="checkbox"]'),
        _radio = _this.find('[type="radio"]');

    if (_this.hasClass('select-gate_only_step2') || _this.hasClass('select-gate_only')) {
        return;
    }

    if( _checkbox.length ) {
        var val = _checkbox.is(':checked') ? false : true;

        _this.toggleClass('fc-selected');
        _checkbox.prop('checked', val);

    } else if( _radio.length ) {

        var val = _radio.is(':checked') ? false : true;

        _this.closest('.fc-form-field').find('.fc-selected').removeClass('fc-selected');    
        _this.addClass('fc-selected');
        _radio.prop('checked', val);
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '.select-gate_only', gateOnly);

function gateOnly(e) {
    e?.preventDefault?.();
    var $row = $(e?.currentTarget).closest('.select-gate_only');
    if (!$row.length) {
        $row = $('.fencing-container[data-key="gate"] .select-gate_only').first();
    }
    var $cb = $row.find('[name="gate_only"]');
    var turningOn = !$cb.prop('checked');
    $cb.prop('checked', turningOn);
    $row.toggleClass('fc-selected', turningOn);

    var _width = $('[name="width"]');
    var fd = getSelectedFenceData(),
        default_width = fd?.data?.settings?.gate?.size?.width;

    if (turningOn) {
        if (!_width.val()) {
            _width.val(default_width);
        }

        updateGateOnly(true);
        fcSeedGateOnlyNoPost();
        removeStepPanels();
        updateOverAllLength();

        FENCE.call('update_gate', 'add');
        FENCE.call('update_custom_fence_gate');

        btnCalculate();
    } else {
        updateGateOnly(false);
        try {
            FENCE.call('move_the_gate', 'delete', { skipGateOnlySync: true });
        } catch (eRmGate) {}
        btnCalculate();
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '.select-use_std', use_std);

function use_std(e) {
    var _this = $(this),
        val = _this.attr('data-val');

    $('[name="use_std"]').prop('checked', val=='std'?true:false);    

    _this.closest('.fc-form-field').find('.fc-selected').removeClass('fc-selected');    
    _this.addClass('fc-selected');

    if (typeof SlatFence !== 'undefined' && SlatFence.enableGateModalHeightQtyButtons) {
        SlatFence.enableGateModalHeightQtyButtons();
    }

    if($('[name="use_std"]').is(':checked')) {
        // STD: lock Custom Gate Width, apply STD size, close modal.
        FENCE.call('disabledCustomGate');

        updateOverAllLength();

        FENCE.call('calculateCustomGate');

        FCModal.close();

        btnCalculate();
        return;
    }

    // CUSTOM: unlock Custom Gate Width for editing.
    $('[name="width"]').removeAttr('readonly')
        .removeClass('disabled text-muted')
        .val('')
        .focus();

    $('.custom-gate .fc-gate-modal-custom-width-section .fencing-qty-btn').removeClass('disabled');

    if (typeof SlatFence !== 'undefined' && SlatFence.syncGateModalCalculateButtonState) {
        SlatFence.syncGateModalCalculateButtonState();
    } else {
        $('.custom-gate .fc-gate-modal-custom-width-section button')
            .removeAttr('disabled')
            .removeClass('btn-light disabled')
            .addClass('btn-dark');
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '#fc-control-modal', fcControlModal);

function fcControlModal() {
    FCModal.close();
    $('.fc-btn-active').removeClass('fc-btn-active');
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fencing-tab-add', fencingTabAdd);

function fencingTabAdd(e) {
    var _this = $(this);
    
    e?.preventDefault();
    
    FENCE.call('add_new_fence_section');

    HELPER.tabContainerScroll(_this);
    
    $('html').scrollTo(100, 0);

    setTimeout(function() {
        try {
            if (typeof fcSyncPlannerUpdateButtonVisibility === 'function') {
                fcSyncPlannerUpdateButtonVisibility();
            }
        } catch (err) {}
    }, 0);
}

//----------------------------------------------------------------------------------

/* Reset and Delete Section discard work the same way Clear All does, so they get the same
   confirm dialog (planner/modals.php).

   Gated in the capture phase rather than inside each handler: the Step 3 Reset button carries
   both .fc-fence-reset-all and .fc-fence-reset, so one click runs two separate delegated
   handlers, and a guard inside either one would let the other through. Capturing on document
   stops the event before it ever reaches them. */
var FC_CONFIRM_ACTIONS = [
    { selector: '.js-btn-delete-fence', modal: '#fc-delete-section-confirm', needsConfirm: fcSectionHasFenceStyle },
    { selector: '.fc-fence-reset-all, .fc-fence-reset', modal: '#fc-reset-section-confirm', needsConfirm: fcSectionIsCalculated }
];

var fcConfirmPendingEl = null;

/** The active section's stored record, or null. Same shape the tab strip reads for its own labels. */
function fcActiveSectionData() {
    var tab = $('.fencing-tab.fencing-tab-selected').index(),
        raw = tab > -1 ? localStorage.getItem('custom_fence-' + tab) : null,
        data = [];

    if (raw) {
        try {
            data = JSON.parse(raw);
        } catch (e) {
            data = [];
        }
    }

    return (data && data[0]) ? data[0] : null;
}

// An empty section has nothing to lose, so deleting it needs no confirming. The DOM check covers
// a style picked but not yet written to storage.
function fcSectionHasFenceStyle() {
    var data = fcActiveSectionData();

    return !!(data && data.style) || $('.fencing-style-item.fsi-selected').length > 0;
}

// Until Step 2 is calculated the section holds no measurements, so Reset discards nothing worth
// warning about. calculateValue is the same field the tab strip uses to show "9,000 mm".
function fcSectionIsCalculated() {
    var data = fcActiveSectionData();

    return !!(data && data.calculateValue);
}

document.addEventListener('click', function(e) {
    if (!e.target || typeof e.target.closest !== 'function') {
        return;
    }

    for (var i = 0; i < FC_CONFIRM_ACTIONS.length; i++) {
        var el = e.target.closest(FC_CONFIRM_ACTIONS[i].selector);

        if (!el) {
            continue;
        }

        // The re-fire from the confirm button. Clear the pass and let it through untouched.
        if (el.getAttribute('data-fc-confirmed') === '1') {
            el.removeAttribute('data-fc-confirmed');
            return;
        }

        // Nothing destructive to warn about yet — let the action run straight through.
        if (typeof FC_CONFIRM_ACTIONS[i].needsConfirm === 'function' && !FC_CONFIRM_ACTIONS[i].needsConfirm()) {
            return;
        }

        var modal = document.querySelector(FC_CONFIRM_ACTIONS[i].modal);

        // No dialog on the page (project-plan includes these controls without modals.php) —
        // fall through to the original behaviour rather than blocking the button outright.
        if (!modal || typeof bootstrap === 'undefined') {
            return;
        }

        e.preventDefault();
        e.stopPropagation();
        fcConfirmPendingEl = el;
        bootstrap.Modal.getOrCreateInstance(modal).show();
        return;
    }
}, true);

_doc.on('click', '.js-fc-confirm-proceed', fcConfirmProceed);

function fcConfirmProceed() {
    var el = fcConfirmPendingEl,
        modal = this.closest ? this.closest('.modal') : null;

    fcConfirmPendingEl = null;

    if (!el) {
        return;
    }

    // Closing is left to data-bs-dismiss on the button so it never depends on this handler.
    // Re-fire only once the dialog has finished closing: the reset and delete handlers tear down
    // the DOM the modal is measuring against, and Bootstrap leaves a stuck backdrop if it is
    // mid-transition when that happens.
    //
    // Native listener rather than $.one(): jQuery reads the dots in "hidden.bs.modal" as
    // namespaces, so it binds type "hidden" and the callback is at the mercy of Bootstrap's
    // jQuery bridge. The timeout is the backstop for a modal that never emits the event.
    if (!modal) {
        fcConfirmRefire(el);
        return;
    }

    var done = false,
        finish = function() {
            if (done) {
                return;
            }
            done = true;
            modal.removeEventListener('hidden.bs.modal', finish);

            // Yield a turn before acting. Bootstrap is still inside its own hidden handling here
            // — removing the backdrop and the body class — and Delete Section rebuilds the tab
            // strip, which interrupts that and leaves the dialog and backdrop stuck on screen.
            setTimeout(function() {
                fcConfirmRefire(el);
            }, 0);
        };

    modal.addEventListener('hidden.bs.modal', finish);

    // Backstop for a dialog that never emits the event. Comfortably past Bootstrap's 300ms fade
    // so it does not pre-empt the real one.
    setTimeout(finish, 800);
}

function fcConfirmRefire(el) {
    el.setAttribute('data-fc-confirmed', '1');
    el.click();
}

// Glass pool panel-to-panel clamps: the gap prompt's Adjust Gap button, and the "Adjust gap"
// link in the Step 3 status line that re-offers a declined prompt. Both live on the GlassPool
// hook bag (fences/glass_pool.js), which loads after this file, hence the typeof guards.
_doc.on('click', '.js-fc-clamp-gap-adjust', fcClampGapAdjust);
_doc.on('click', '.js-fc-clamp-gap-manual', fcClampGapManual);
_doc.on('click', '.js-fc-clamp-gap-prompt', fcClampGapPrompt);
_doc.on('click', '.js-fc-clamp-edit-spacing', fcClampEditSpacing);

function fcClampGapAdjust() {
    if (typeof GlassPool !== 'undefined' && typeof GlassPool.applyClampGapAdjust === 'function') {
        GlassPool.applyClampGapAdjust();
    }
}

function fcClampGapManual() {
    if (typeof GlassPool !== 'undefined' && typeof GlassPool.openMaxPanelSpacing === 'function') {
        GlassPool.openMaxPanelSpacing();
    }
}

function fcClampGapPrompt(e) {
    e.preventDefault();
    if (typeof GlassPool === 'undefined' || typeof GlassPool.maybePromptClampGap !== 'function') {
        return;
    }
    GlassPool.clampPromptState.key = '';
    GlassPool.armClampPrompt();
    GlassPool.maybePromptClampGap(calculate_fences(), getSelectedFenceData());
}

// The over-maximum tag's button. No dialog is open here, so it skips openMaxPanelSpacing's close wait.
function fcClampEditSpacing(e) {
    e.preventDefault();
    var btn = document.getElementById('btn-edit_spacing');
    if (btn) {
        btn.click();
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-fence-reset-all', fcFenceResetAll);

/**
 * Every scrap of per-style state this section has worn, not just the style on screen.
 *
 * Two prefixes, and both had to go:
 *  - `custom_fence-{tab}-{slug}` — panel/gate settings. Reset only ever removed the *selected*
 *    style's key, so a style used earlier got its settings back when it was picked again.
 *  - `fc-step2-go-snap-{tab}-{slug}` — the Step 2 snapshot fcCaptureStep2GateOnlySnapshot() takes
 *    when you switch away from a style with Gate ONLY on. fencingStyleItem() replays it the moment
 *    you return to that style, so after a reset the whole of Step 2 — slat size, gap, height,
 *    overall length — came straight back on the next click of that fence.
 */
function fcRemoveTabStyleState(tab) {
    var prefixes = ['custom_fence-' + tab + '-', 'fc-step2-go-snap-' + tab + '-'];
    for (var k = localStorage.length - 1; k >= 0; k--) {
        var key = localStorage.key(k);
        if (!key) {
            continue;
        }
        for (var p = 0; p < prefixes.length; p++) {
            if (key.indexOf(prefixes[p]) === 0) {
                localStorage.removeItem(key);
                break;
            }
        }
    }
}

/**
 * Reset cleared the length box's value and nothing else, so the style's own fields (slat size/gap,
 * max_fence_height) stayed filled behind the faded step, and data-last / data-prev-gate-only-mbn
 * survived to be written into whichever style was picked next — a brand new style's
 * measurementByStyle came back carrying the reset section's dataLast. Gate ONLY also left the
 * length field readonly, which nothing downstream undoes.
 */
function fcClearStep2ForReset() {
    var $section = $('[data-section="2"]');
    var $box = $(FENCES.el.measurementBoxNumber);

    $box.val('').removeAttr('data-last').removeAttr('data-prev-gate-only-mbn');

    $section
        .find('.step-2_field, .fc-step2-height-slot, .fc-step2-pair-slot, .fc-step2-slat-select-row')
        .find('input, select')
        .each(function() {
            if (this.type === 'checkbox' || this.type === 'radio') {
                this.checked = false;
            } else {
                $(this).val('');
            }
        });

    $('.select-gate_only_step2')
        .removeClass('fc-selected')
        .find('[name="gate_only_step2"]')
        .prop('checked', false);

    $section.find('.fc-input-msg').removeClass('fcim-show').html('');

    if (typeof fcUnlockStep2OverallLengthField === 'function') {
        fcUnlockStep2OverallLengthField();
    }
    try {
        if (typeof updateGateOnly === 'function') {
            updateGateOnly(false);
        }
        if (typeof checkGateOnly === 'function') {
            checkGateOnly();
        }
    } catch (eGo) {}
}

function fcFenceResetAll(e) {
    e?.preventDefault();

    var tab = $('.fencing-tab.fencing-tab-selected').index();

    setTimeout(function() {
        $('.fsi-selected').removeClass('fsi-selected');
        $('.fencing-tab-selected').find('.ftm-measurement').html('');
        $('.fencing-tab-selected').find('.ftm-fence-style').empty().prop('hidden', true).hide();
        $('.fc-tab-title, .fc-tab-subtitle').html('');
        fcClearStep2ForReset();

        localStorage.removeItem('custom_fence-' + tab);
        fcRemoveTabStyleState(tab);
        // Clearing storage is not enough on a saved quote: the page rehydrates from the session /
        // wp_planners row on every load, so without this the fence is back after a refresh.
        if (typeof fcPlannerMarkSectionCleared === 'function') {
            fcPlannerMarkSectionCleared(tab);
        }

        $('.js-fc-form-step').fadeOut('fast');
        $('.fc-fence-reset-all').hide();

        try {
            if (typeof fcSyncPlannerUpdateButtonVisibility === 'function') {
                fcSyncPlannerUpdateButtonVisibility();
            }
            if (typeof fcSyncAllPlannerSectionTabStatuses === 'function') {
                fcSyncAllPlannerSectionTabStatuses();
            }
            if (typeof fcPrunePostFinish === 'function') {
                fcPrunePostFinish();
            }
        } catch (err) {}
    });
}

//----------------------------------------------------------------------------------

_doc.on('click', '[data-action="scroll"]', scrollToTarget);

function scrollToTarget() {
    var _this = $(this),
        target = _this.attr('data-target'),
        offset = _this.attr('data-offset');

    $(target).scrollTo(100, offset);
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-fence-reset', fcFenceReset);

function fcFenceReset(e) {
    e?.preventDefault();

    var i = $('.fencing-style-item.fsi-selected').attr('data-slug'),
        tab = $('.fencing-tab.fencing-tab-selected').index();

    localStorage.removeItem('custom_fence-' + tab + '-' + i);

    FENCE.call('move_the_gate', 'delete');
    FENCE.call('update_custom_fence_tab')
    FENCE.call('load_fencing_items');

    setTimeout(function() {
        try {
            if (typeof fcSyncPlannerUpdateButtonVisibility === 'function') {
                fcSyncPlannerUpdateButtonVisibility();
            }
        } catch (err) {}
    }, 0);
}

//----------------------------------------------------------------------------------

_doc.on('click', '.js-btn-delete-fence', jsBtnDeleteFence);

function jsBtnDeleteFence(e) {
    e?.preventDefault();

    if (HELPER.getFenceSectionTabCount() <= 1) {
        return;
    }

    var _this = $(this);

    _this.attr('disabled', 'disabled');

    var $stripDel =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$()
            : $('.fc-planner-page').find(FENCES.el.tabArea).first().children('.fencing-tab');
    var $selDel = $stripDel.filter('.fencing-tab-selected');
    var getActiveTabIndex = $stripDel.length ? $stripDel.index($selDel) : $('.fencing-tab.fencing-tab-selected').index();

    // Remove + reindex custom_fence-* and cart_items-* (1-based cart bucket) before DOM updates.
    if (typeof fcReindexPlannerStorageAfterSectionDelete === 'function') {
        fcReindexPlannerStorageAfterSectionDelete(getActiveTabIndex);
    }
    HELPER.deleteSectionTab();
    HELPER.refreshSectionTabIndex();
    HELPER.hideDeleteSectionBtn();

    // deleteSectionTab() no longer fires a fencing-tab click mid-strip (stale index vs reindexed
    // localStorage). Load the neighbour tab once the row is compact so `custom_fence-{index}` matches.
    var $stripSync =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$()
            : $('.fc-planner-page').find(FENCES.el.tabArea).first().children('.fencing-tab');
    var $selSync = $stripSync.filter('.fencing-tab-selected');
    if ($selSync.length) {
        $selSync.trigger('click');
    }

    setTimeout(function() {
        HELPER.hideDeleteSectionBtn();
        try {
            if (typeof fcSyncPlannerUpdateButtonVisibility === 'function') {
                fcSyncPlannerUpdateButtonVisibility();
            }
            if (typeof fcPrunePostFinish === 'function') {
                fcPrunePostFinish();
            }
        } catch (err) {}
    }, 0);
}

//----------------------------------------------------------------------------------

/** A drawer grid's cards a row from 768px (tablet and up): the field's Choices per row in the Fence Styles editor, 2, 3 or 4; 3 when unset. */
function fcModalOptionsPerRow(columns) {
    var perRow = parseInt(columns, 10);
    return perRow === 2 || perRow === 4 ? perRow : 3;
}

/** Modal card grid: the phone grid below 768px, then the field's own cards a row (fcModalOptionsPerRow). */
function fcModalOptionColClass(optionCount, fieldType, isStepUpRaked, modalKey, columns) {
    var perRow = fcModalOptionsPerRow(columns),
        phone;

    // Phones keep their old grid: Panel and Gate Options' wide drawings (and a field set to 2) two to a row, text tiles
    // one unless there are two, the rest two (three from 576px); three across cut off the labels on a phone.
    if (modalKey === 'panel_options' || modalKey === 'panel_options_custom' || modalKey === 'gate' || perRow === 2) {
        phone = 'col-6';
    } else {
        phone = fieldType === 'text_option' && optionCount !== 2 ? 'col-sm-4 col-12' : 'col-sm-4 col-6';
    }
    return phone + ' col-md-' + 12 / perRow;
}

/** A drawer card's caption: its title, with what follows " - " or a <br> on a quieter second line ("1400H" over "200 Step-Up"). */
function fcModalOptionCaption(opt) {
    var parts = String(opt.title || '').split(/\s+-\s+|<br\s*\/?>/i),
        html = parts[0] ? '<span class="fc-option-label__title">' + parts[0] + '</span>' : '';

    if (parts.length > 1) {
        html += '<span class="fc-option-label__meta">' + parts.slice(1).join(' ') + '</span>';
    }
    return html + (opt.desc ? '<strong class="d-block">' + opt.desc + '</strong>' : '');
}

/** Drawer card headers end with the pick in their tile field: its caption's title and detail line, never its desc. */
function fcSyncModalHeaderValues() {
    $('#fc-control-modal .fencing-modal-area').each(function() {
        var $head = $(this).children('.fencing-modal-header'),
            $value = $head.children('.fencing-modal-header__value'),
            $tile = $(this).find('.fc-form-field .fc-select.fc-selected, .fc-fence-color-tile.fc-selected').first(),
            label = '';

        if ($tile.hasClass('fc-fence-color-tile')) {
            label = $tile.attr('aria-label') || '';
        } else if ($tile.length) {
            var $name = ($tile.children('p').length ? $tile.children('p') : $tile.next('p')).first(),
                title = $.trim($name.children('.fc-option-label__title').text()),
                meta = $.trim($name.children('.fc-option-label__meta').text());
            label = title && meta ? title + ' · ' + meta : title || meta;
        }

        if (!$head.length || !label) {
            $value.remove();
            return;
        }
        if (!$value.length) {
            $value = $('<span class="fencing-modal-header__value"><i class="fa-solid fa-check" aria-hidden="true"></i><span></span></span>').appendTo($head);
        }
        // Only a real change is written, or the observer below would wake itself again.
        if ($value.children('span').text() !== label) {
            $value.children('span').text(label);
        }
    });
}

// Picks reach the drawer from a tap, a saved section restored on open and the colour rules alike, so the headers follow its DOM.
$(function() {
    var root = document.querySelector('#fc-control-modal .fc-modal-content'),
        queued = false;

    if (!root || typeof MutationObserver !== 'function') {
        return;
    }
    new MutationObserver(function() {
        if (queued) {
            return;
        }
        queued = true;
        setTimeout(function() {
            queued = false;
            fcSyncModalHeaderValues();
        }, 0);
    }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
});

_doc.on('click', '.fencing-btn-modal', fencingBtnModal);

function fencingBtnModal(event) {
    var _this = $(this);


    if (!_this.hasClass('fencing-btn-modal'))
        return false;

    if (
        _this.prop('disabled') ||
        _this.hasClass('fc-panel-control--gate-only-disabled')
    ) {
        event?.preventDefault?.();
        return false;
    }

    /* Create Project Plan is no longer held disabled, so its colour rules are answered here - the
       bail above is where they used to be answered, and this is still ahead of both FCModal.open
       and getSelectedFenceData(), which has no fence to return on an empty planner.
       stopImmediatePropagation because fcBtnCreatePlan is bound to the same click further down this
       file and would otherwise go on to set up the wizard's first pane behind a closed modal. */
    if (
        _this.hasClass('fc-btn-create-plan') &&
        typeof fcValidatePlannerStep4Colors === 'function' &&
        !fcValidatePlannerStep4Colors()
    ) {
        event?.preventDefault?.();
        event?.stopImmediatePropagation?.();
        return false;
    }

    var fd = getSelectedFenceData();

    if (fd?.slug === 'slat_fence_infill' && (_this.hasClass('panel-post') || _this.attr('data-key') === 'post_options')) {
        return false;
    }

    if (String(_this.attr('data-key') || '') === 'gate') {
        var gSt = fd?.data?.settings?.gate;
        if (
            gSt &&
            (gSt.disabled === true ||
                gSt.disabled === 1 ||
                String(gSt.disabled).toLowerCase() === 'true')
        ) {
            event?.preventDefault?.();
            return false;
        }
    }

    let modal = {
        el: '',
        content: '.fc-modal-content'
    };

    //Button Data Information
    var target = _this.attr('data-target'),
        key = _this.attr('data-key');

    var i = fd.slug,
        tab = fd.tab,
        info = fd.info,
        data = fd.data;

    modal.el = $(target);
    modal.content = modal.el.find(modal.content);
    FCModal.open(target);

    if (target === '#submit-modal' && typeof window.fcRefreshColorOptionsSlick === 'function') {
        setTimeout(function() {
            window.fcRefreshColorOptionsSlick();
        }, 220);
    }

    _this.addClass('fc-btn-active');

    if (typeof key !== "undefined") {
        modal.el.find(".fencing-modal-notes").html('');
        modal.content.html('');
    }

    FENCES.setActiveSetting(key);

    var fields = data?.settings[key]?.fields;
    if (key === 'gate' && typeof SlatFence !== 'undefined' && SlatFence.isSlatLike && SlatFence.isSlatLike(i)) {
        if (Array.isArray(fields)) {
            fields = fields.filter(function(v) {
                return v && v.slug !== 'gate_hinge_type';
            });
        }
    }

    if (typeof fcFilterModalFieldsForGateOnly === 'function') {
        fields = fcFilterModalFieldsForGateOnly(i, fields);
    }

    if (typeof fields !== "undefined") {

        modal.content.addClass('has-multiple-areas');
        if (fields.length > 1) {
            // modal.content.addClass('has-multiple-areas');
        } else {
            // modal.content.removeClass('has-multiple-areas');
        }

        $.each(fields, function(k, v) {

            let marker = '';

            if (v.marker !== undefined && v.marker !== "") {
                // A bare letter: style.css draws it as the header's round badge.
                marker = `<span class="fencing-modal-title__marker">${v.marker}</span>`;
            }

            var tpl = $('script[data-type="' + v.type + '"]').text()
                .replace(/{{field_title}}/gi, v.title)
                .replace(/{{marker}}/gi, marker)
                .replace(/{{title}}/gi, v.label)
                .replace(/{{image}}/gi, v.image)
                .replace(/{{default}}/gi, v.default)
                .replace(/{{unit}}/gi, v.unit)
                .replace(/{{field_name}}/gi, v.slug)
                .replace(/{{type}}/gi, v.type)
                .replace(/{{sub_default}}/gi, v?.weight?.default)
                .replace(/{{sub_unit}}/gi, v?.weight?.unit)
                .replace(/{{min}}/gi, v?.min)
                .replace(/{{max}}/gi, v?.max)
                .replace(/{{step}}/gi, v?.step)
                .replace(/{{check_name}}/gi, v?.check_settings?.name)
                .replace(/{{check_class}}/gi, v?.check_settings?.class)
                .replace(/{{check_label}}/gi, v?.check_settings?.label)
                .split(/\$\{(.+?)\}/g);


            modal.content.append(tpl);

            // Current area for this field (supports multiple fields of same type).
            const $area = $(target+' .fencing-modal-area').eq(k);

            if (v.type == 'dropdown_option') {

                $(v.options).each(function(i, o) {
                    $('[name="' + v.slug + '"] select').append($('<option>', { value: o.slug, text: o.title }));
                    $('[name="' + v.slug + '"] select').attr('data-key', v.key);
                });

            }

            if (v.type == 'dropdown_option_check') {

                $(v.options).each(function(i, o) {
                    $('[name="' + v.slug + '"] select').append($('<option>', { value: o.slug, text: o.title }));
                    $('[name="' + v.slug + '"] select').attr('data-key', v.key);
                });

            }

            if (v.type == 'range_option') {

                var rangeOptCount = (v.options || []).length;
                var rangeColClass = fcModalOptionColClass(rangeOptCount, 'range_option', false, key, v.columns);
                var rangeItem = function(opt) {
                    return (
                        '<div class="' +
                        rangeColClass +
                        ' mb-2 px-1 text-center">' +
                        '<div class="fc-select-post fc-select" data-key="' +
                        key +
                        '" data-slug="' +
                        opt.slug +
                        '">' +
                        '<img src="' +
                        opt.image +
                        '">' +
                        '</div>' +
                        '<p>' +
                        fcModalOptionCaption(opt) +
                        '</p>' +
                        '</div>'
                    );
                };
                // Every image grid is ruled edge to edge (style.css).
                var $rangeRow = $area.find('.row').addClass('fc-modal-options--ruled');
                $rangeRow.html(v.options.map(rangeItem).join(''));

            }

            if (v.type == 'text_option') {

                var isStepUpRaked = v.slug === 'left_raked' || v.slug === 'right_raked';
                var textOptCount = (v.options || []).length;
                var textColClass = fcModalOptionColClass(textOptCount, 'text_option', isStepUpRaked, key, v.columns);
                var Item = function(opt) {
                    return (
                        '<div class="' +
                        textColClass +
                        ' mb-2 px-1' +
                        (isStepUpRaked ? '' : ' text-center') +
                        '">' +
                        '<div class="fc-select-post fc-select" data-key="' +
                        key +
                        '" data-slug="' +
                        opt.slug +
                        '">' +
                        '<p>' +
                        fcModalOptionCaption(opt) +
                        '</p>' +
                        '</div>' +
                        '</div>'
                    );
                };

                var $row = $area.find('.row');
                if (isStepUpRaked) {
                    $area.addClass('fencing-modal-area--step-up');
                    if (typeof fcModalFieldHasNotesContent === 'function' && fcModalFieldHasNotesContent(v)) {
                        $area.find('.fencing-modal-body').addClass('mb-4');
                    }
                }
                $row.html(v.options.map(Item).join(''));
            }

            if (v.type == 'image_option') {

                var imageOptCount = (v.options || []).length;
                var imageColClass = fcModalOptionColClass(imageOptCount, 'image_option', false, key, v.columns);
                var imageItem = function(opt) {
                    return (
                        '<div class="' +
                        imageColClass +
                        ' mb-2 text-center px-1">' +
                        '<div class="fc-select-post fc-select" data-key="' +
                        key +
                        '" data-slug="' +
                        opt.slug +
                        '">' +
                        '<img src="' +
                        opt.image +
                        '" class="fc-fullwidth">' +
                        '</div>' +
                        '<p>' +
                        fcModalOptionCaption(opt) +
                        '</p>' +
                        '<p>' +
                        (opt.extra || '') +
                        '</p>' +
                        '</div>'
                    );
                };
                var $imageRow = $area.find('.row').addClass('fc-modal-options--ruled');
                $imageRow.html(v.options.map(imageItem).join(''));
                // Glass Pool and Flat Top step-up cards are images (one per height); the note keeps the step-up layout.
                if (v.slug === 'left_raked' || v.slug === 'right_raked') {
                    $area.addClass('fencing-modal-area--step-up');
                }
            }

            addNotesOrInfo($area.find('.fencing-modal-notes'), v);

            if (typeof fcSyncModalAreaBodyMargin === 'function') {
                fcSyncModalAreaBodyMargin($area, v);
            }
         
            if (v.class) {
                $area.addClass(v.class);
            }


            // GET/SET DEFAULT VALUE
            var default_value = v.options?.filter(function(item) {
                return item.default == true;
            });

            if (default_value) {

                var opt = default_value[0],
                    tag = $('.fc-form-field[name="'+v.slug+'"]').get(0).tagName.toLowerCase();

                // Set overall value for side posts
                if (v?.slug == 'post_option' && $.inArray(key, ['left_side', 'right_side']) !== -1) {

                    var post_options_filtered_data = info.filter(function(item) {
                        return item.control_key === "post_options";
                    });

                    var _postValue = post_options_filtered_data[0]?.settings[0]?.val || opt?.slug;

                    // HELPER.get_field_value(tag, v?.slug, _postValue);
                    var optValue = _postValue;

                } else {
                
                    // HELPER.get_field_value(tag, v?.slug, opt?.slug);
                    var optValue = opt?.slug;
                }

                HELPER.get_field_value(tag, v?.slug, optValue);
          
            }
        });

        // Custom gate
        if (data?.settings[key]?.custom) {

            // The cap moves with Panel Options, so it lives on FENCE where the post-change
            // reconciler can read the same number (see FENCE.reconcileCustomGateWidth).
            var gateLimits = FENCE.customGateLimits(fd);

            var maxWidth = gateLimits.maxWidth;
            var maxLength = gateLimits.maxLength;

            // Gate details copy can be configured per fence (e.g. Slat in 4-SLAT.php).
            var gateDetailsTitle = data?.settings?.gate?.custom_gate_details?.title || '';
            var gateDetailsDescription = data?.settings?.gate?.custom_gate_details?.description || '';

            var tpl = $('script[data-type="custom-gate"]').text()
                .replace(/{{maxWidth}}/gi, maxWidth)
                .replace(/{{maxLength}}/gi, maxLength)
                .replace(/{{gateDetailsTitle}}/gi, gateDetailsTitle)
                .replace(/{{gateDetailsDescription}}/gi, gateDetailsDescription);

            $('.custom-gate').html('').html(tpl);

            if (typeof SlatFence !== 'undefined') {
                SlatFence.syncGateModalMaxFenceHeightVisibility();
            }

        } else if (key === 'gate' && typeof SlatFence !== 'undefined' && SlatFence.offersCentreGate(fd.slug)) {
            // No custom gate block (Premium Perforated): the template's Equal Panels box alone, at full width.
            var $centreBox = $('<div>').html($('script[data-type="custom-gate"]').text()).find('.fc-gate-modal-centre');
            $('.custom-gate').html('').append($('<div class="row g-2 mb-2"></div>').append($centreBox.removeClass('col-md-5')));
        }
    }

    //Get data based on key
    var filtered_data = info.filter(function(item) {
        return item.control_key == key;
    });

    removeDuplicateCloseBtn();

    HELPER.set_field_value(filtered_data);

    // Slat's Post Length tiles are marked for this section once its saved pick is back in the drawer.
    if (key === 'post_options' && typeof SlatFence !== 'undefined') {
        SlatFence.syncPostLengthTiles();
    }

    // Slat's Panel Options say how far Even Size builds this run past its length, beside what Full Size lays.
    if (key === 'panel_options' && typeof SlatFence !== 'undefined') {
        SlatFence.syncEvenOverNote();
    }

    if (
        key === 'gate' &&
        data &&
        data.panel_group === 'a' &&
        typeof fcGlassPoolSyncGateWidthDropdown === 'function'
    ) {
        var gateSegGp = (info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        })[0];
        var htStored = (gateSegGp?.settings?.fields || []).find(function(f) {
            return f && f.key === 'gate_hinge_type';
        });
        var htSlug =
            htStored?.val ||
            $('.fencing-container[data-key="gate"] [name="gate_hinge_type"]').attr('value') ||
            '';
        if (htSlug) {
            try {
                fcGlassPoolSyncGateWidthDropdown(getSelectedFenceData(i), htSlug);
            } catch (eGwSync) {}
        }
    }

    // Gate modal: mirror Step 2 Gate ONLY from segment/tab storage into modal checkbox.
    if (key === 'gate' && typeof checkGateOnly === 'function') {
        checkGateOnly();
    }

    // Gate modal: sync STD/custom + width from segment storage (not only #btn-gate first add flow).
    if (key === 'gate' && data?.settings?.gate?.custom) {
        checkGateWidthType();
        if (typeof SlatFence !== 'undefined' && SlatFence.isMainSlatSlug(getSelectedFenceData()?.slug)) {
            SlatFence.syncGateModalCalculateButtonState();
        }
    }

    if (key === 'gate' && typeof SlatFence !== 'undefined') {
        SlatFence.syncGateHingeField();
        SlatFence.syncGateModalMaxFenceHeightVisibility();
        if (SlatFence.isMainSlatSlug(getSelectedFenceData()?.slug)) {
            SlatFence.hydrateGateModalMaxFenceHeight();
            SlatFence.syncGateModalCalculateButtonState();
        } else {
            SlatFence.enableGateModalHeightQtyButtons();
        }
    }

    // Default load spacing step
/*    if( $(this).attr('id') == 'btn-edit_spacing' ) {
        spacing_width = $('.fencing-panel-spacing-number:not(:first)').find('span').html();
        spacing_step = (50 - Math.round(spacing_width)) * 2;

        console.log(spacing_step);
        $('[name="panel_option"]').attr('step', spacing_step).val(spacing_width).trigger('change');
    }
*/

    // First-time Add Gate only — skip auto-calculate when opening Gate Options for an existing gate.
    if ($(this).attr('id') == 'btn-gate' && $(this).hasClass('add-gate')) {

        checkGateWidthType();

        if (!$('[name="width"]').val() || $('[name="use_std"]').is(':checked')) {
            FENCE.call('disabledCustomGate');
            FENCE.call('calculateCustomGate');
        
            btnCalculate();
        }       

    }

    if (key === 'gate' && typeof fcSyncGateMoveControlsState === 'function') {
        fcSyncGateMoveControlsState();
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '.btn-fc-calculate', btnCalculate);

/**
 * Step 2 keeps its validation messages hidden until Calculate is pressed. The render path validates
 * on its own - load_fencing_items() calls fcApplyOverallLengthValidationUi(), the slat height sync
 * calls maxFenceHeightValidation(), and the auto-calculate probe runs the whole of
 * validateStep2BeforeCalculate() - so a section nobody had touched came up red. Gating the display
 * in CSS covers every one of those call sites without unpicking them.
 */
function fcArmStep2Errors() {
    $('.js-fc-form-step[data-section="2"]').addClass('fc-step2-show-errors');
}

function fcDisarmStep2Errors() {
    $('.js-fc-form-step[data-section="2"]').removeClass('fc-step2-show-errors fc-step2-gate-only-errors');
}

// Messages armed by a Gate ONLY click leave out a Fence Height still greyed out (asked for Nov 2026); Calculate names it.
function fcStep2QuietDisabledHeight(on) {
    $('.js-fc-form-step[data-section="2"]').toggleClass('fc-step2-gate-only-errors', !!on);
}

/**
 * Step 2's Calculate stays clickable even when the step is incomplete. btnCalculate() opens with
 * validateStep2BeforeCalculate(), so a premature click flags every offending field; a greyed-out
 * button left the customer with no way to find out what was still missing.
 */
function fcEnableStep2CalculateButton() {
    $('.btn-fc-calculate')
        .removeAttr('disabled')
        .removeClass('btn-light disabled')
        .addClass('btn-dark');
}

function updateCalculateButtonByStep2Completeness() {
    var ok = true;

    var box = document.querySelector('.measurement-box-number');
    if (box) {
        var raw = (box.value || '').toString().trim();
        var min = parseInt(box.getAttribute('data-min') || '', 10);
        var max = parseInt(box.getAttribute('data-max') || '', 10);
        var val = parseInt(raw || '', 10);
        var fdOk = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        // Slat Gate ONLY + STD: only an empty box takes the gate's length; a typed one is checked like any style's.
        var slatGoEmpty =
            !raw &&
            fdOk &&
            typeof SlatFence !== 'undefined' &&
            SlatFence.shouldLockStep2OverallForStdGateOnly(fdOk);
        if (slatGoEmpty) {
            var dispOk = SlatFence.computeSlatGateOnlyStdOverallDisplayMm(fdOk);
            if (Number.isFinite(dispOk) && dispOk > 0) {
                val = dispOk;
                raw = String(dispOk);
            }
        }
        if (!raw || !Number.isFinite(val)) ok = false;
        if (
            !(slatGoEmpty && Number.isFinite(val) && val > 0) &&
            Number.isFinite(min) &&
            val < min
        ) {
            ok = false;
        }
        if (
            !(slatGoEmpty && Number.isFinite(val) && val > 0) &&
            Number.isFinite(max) &&
            val > max
        ) {
            ok = false;
        }
    }

    $('[data-section="2"] [data-action="change"] .form-control:visible').each(function() {
        if (!ok) return false;
        var el = this;
        var name = el.name || '';
        var raw = (el.value || '').toString().trim();
        if (!raw) {
            ok = false;
            return false;
        }

        if (name === 'panel_count') {
            var num = Number(raw);
            var min = parseInt(el.getAttribute('min') || '1', 10);
            var max = parseInt(el.getAttribute('max') || '100', 10);
            if (!Number.isFinite(num) || !Number.isInteger(num)) ok = false;
            if (Number.isFinite(min) && num < min) ok = false;
            if (Number.isFinite(max) && num > max) ok = false;
            if (!ok) return false;
        }

        if (el.validity && !el.validity.valid) {
            ok = false;
            return false;
        }
    });

    fcEnableStep2CalculateButton();

    return ok;
}

/** After Step 2 keydown runs Calculate, skip keypress handlers that would submit again. */
var _fcStep2EnterHandledSubmit = false;

/**
 * Focusable Step 2 fields in document order (for Enter → next field).
 */
function getStep2FocusableList() {
    var $section = $('.js-fc-form-step[data-section="2"]').filter(':visible');
    if (!$section.length) {
        return $();
    }
    return $section.first().find('input, select, textarea').filter(function() {
        var el = this;
        if (!$(el).is(':visible') || el.disabled) {
            return false;
        }
        if ($(el).closest('.select2-container').length) {
            return false;
        }
        if ($(el).hasClass('fc-step2-gate-only-input')) {
            return false;
        }
        var t = (el.type || '').toLowerCase();
        if (t === 'hidden' || t === 'button' || t === 'submit' || t === 'reset') {
            return false;
        }
        if (t === 'checkbox' || t === 'radio') {
            return false;
        }
        return true;
    });
}

/** True for Step 2 text/number inputs (Enter advances to next empty field). */
function step2IsTextOrNumberInput(el) {
    if (!el || el.tagName !== 'INPUT') {
        return false;
    }
    var t = (el.type || 'text').toLowerCase();
    return t === 'text' || t === 'number' || t === 'tel' || t === '' || t === 'search';
}

/** Focus a Step 2 control (native input or Select2-backed select). */
function step2FocusField(el) {
    if (!el) {
        return;
    }
    el.focus();
    if (typeof el.select === 'function' && (el.type || '').toLowerCase() !== 'number') {
        try {
            el.select();
        } catch (err) {}
    }
    if (el.tagName === 'SELECT' && $(el).data('select2')) {
        try {
            $(el).select2('open');
        } catch (err2) {}
    }
}

/**
 * Next empty Step 2 field after `activeEl` (skips filled controls — e.g. jump to Overall Length).
 */
function step2FindNextEmptyField(activeEl) {
    var $list = getStep2FocusableList();
    var idx = $list.index(activeEl);
    if (idx === -1) {
        return null;
    }
    for (var i = idx + 1; i < $list.length; i++) {
        var candidate = $list.get(i);
        if (!candidate) {
            continue;
        }
        if (!step2FieldTrimmedValue(candidate)) {
            return candidate;
        }
    }
    return null;
}

/** Move focus to the next empty Step 2 field; returns true when focus moved. */
function step2FocusNextEmptyFrom(activeEl) {
    var nextEl = step2FindNextEmptyField(activeEl);
    if (!nextEl) {
        return false;
    }
    step2FocusField(nextEl);
    return true;
}

function step2FieldTrimmedValue(el) {
    if (!el) {
        return '';
    }
    return String(el.value != null ? el.value : '').trim();
}

/** Clear HTML5 constraint state so only `.fc-input-msg` is shown on Step 2. */
function fcClearStep2NativeValidity(el) {
    if (!el) {
        return;
    }
    try {
        el.setCustomValidity('');
    } catch (err) {}
}

_doc.on(
    'invalid',
    '[data-section="2"] input, [data-section="2"] select, [data-section="2"] textarea, .measurement-box-number',
    function(e) {
        e.preventDefault();
        fcClearStep2NativeValidity(this);
    }
);

_doc.on(
    'input change',
    '[data-section="2"] input, [data-section="2"] select, [data-section="2"] textarea, .measurement-box-number',
    function() {
        fcClearStep2NativeValidity(this);
    }
);

/** Visible inline error for this control's fc-input-container (Step 2 UI). */
function step2FieldHasVisibleInputError(el) {
    if (!el) {
        return false;
    }
    var $wrap = $(el).closest('.fc-input-container');
    var $msg = $wrap.find('.fc-input-msg').first();
    if ($msg.hasClass('fcim-show')) {
        var html = ($msg.html() || '').toString().replace(/&nbsp;/g, ' ').trim();
        if (html.length) {
            return true;
        }
    }
    return false;
}

/**
 * Slat infill uses the same measurement input as overall length but labels it "Opening Width".
 * Enter must never move focus to the next field from this control (only Calculate when step is complete).
 */
function step2IsOpeningWidthMeasurementField(el) {
    if (!el || !$(el).hasClass('measurement-box-number')) {
        return false;
    }
    var label = ($('.js-step-2-measurement-label').first().text() || '').trim();
    return label === 'Opening Width';
}

/** True when Enter should move to the next Step 2 field instead of calculating. */
function step2ShouldAdvanceToNextField(activeEl) {
    if (!activeEl || activeEl.tagName === 'TEXTAREA') {
        return false;
    }
    // When every Step 2 field is valid, Enter submits (Calculate), not tab-to-next.
    try {
        if (updateCalculateButtonByStep2Completeness()) {
            return false;
        }
    } catch (err) {}
    var raw = step2FieldTrimmedValue(activeEl);
    if (!raw) {
        return false;
    }
    if (step2FieldHasVisibleInputError(activeEl)) {
        return false;
    }
    if (step2IsOpeningWidthMeasurementField(activeEl)) {
        return false;
    }
    return !!step2FindNextEmptyField(activeEl);
}

function step2EnterNavigate(e) {
    var code = e.keyCode || e.which;
    if (code !== 13) {
        return;
    }

    var el = e.target;
    if (!el || !el.closest || el.closest('[data-section="2"]') === null) {
        return;
    }

    var section = el.closest('[data-section="2"]');
    if (!$(section).is(':visible')) {
        return;
    }

    if (el.tagName === 'TEXTAREA') {
        return;
    }

    var type = (el.type || '').toLowerCase();
    if (type === 'hidden' || type === 'button' || type === 'submit' || el.disabled) {
        return;
    }

    if (!step2FieldTrimmedValue(el)) {
        return;
    }

    if (step2FieldHasVisibleInputError(el)) {
        return;
    }

    // All Step 2 inputs valid: Enter acts like Calculate from any field.
    try {
        if (updateCalculateButtonByStep2Completeness()) {
            e.preventDefault();
            e.stopImmediatePropagation();
            _fcStep2EnterHandledSubmit = true;
            setTimeout(function() {
                _fcStep2EnterHandledSubmit = false;
            }, 0);
            step2TrySubmitCalculateFromEnter();
            return;
        }
    } catch (err) {}

    if (step2IsOpeningWidthMeasurementField(el)) {
        return;
    }

    // Text/number inputs: Enter → next empty field (e.g. Fence Height → Overall Length).
    if (!step2IsTextOrNumberInput(el)) {
        return;
    }

    var nextEmpty = step2FindNextEmptyField(el);
    if (!nextEmpty) {
        return;
    }

    e.preventDefault();
    e.stopImmediatePropagation();
    step2FocusField(nextEmpty);
}

function validateStep2BeforeCalculate(showNativeTooltip = false) {
    var hasError = false;
    var firstInvalidEl = null;

    function markInvalid(el, message) {
        if (!el) return;
        var $wrap = $(el).closest('.fc-input-container');
        var $msg = $wrap.find('.fc-input-msg').first();
        $msg.addClass('fcim-show').html(message || 'Invalid value');
        hasError = true;
        if (!firstInvalidEl) firstInvalidEl = el;
    }

    // Overall measurement is always required in Step 2.
    var box = document.querySelector('.measurement-box-number');
    if (box && typeof fcValidateOverallLengthMm === 'function') {
        var oalResult = fcValidateOverallLengthMm({ el: box });
        if (!oalResult.valid) {
            markInvalid(box, oalResult.message);
        }
    }

    // Validate each visible Step 2 form-control. Fence Height is moved into `.fc-step2-height-slot`
    // and Number of Panels renders in a plain `.step-2_field` row, both outside the
    // [data-action="change"] block - so without naming them here the arms for them below never ran
    // and a blank Number of Panels reached Calculate unflagged.
    $(
        '[data-section="2"] [data-action="change"] .form-control:visible, ' +
            '[data-section="2"] .fc-step2-height-slot .form-control:visible, ' +
            '[data-section="2"] .fc-step2-height-slot .fc-max-fence-height-input:visible, ' +
            '[data-section="2"] .fc-step2-pair-slot .form-control:visible, ' +
            '[data-section="2"] [name="panel_count"]:visible'
    ).each(function() {
        var el = this;
        var name = el.name || '';
        var raw = (el.value || '').toString().trim();
        var $wrap = $(el).closest('.fc-input-container');
        var $msg = $wrap.find('.fc-input-msg').first();
        $msg.removeClass('fcim-show').html('');

        if (name === 'slat_gap') {
            try {
                var gapResult =
                    typeof SlatFence !== 'undefined' && SlatFence.validateSlatGapField
                        ? SlatFence.validateSlatGapField(el)
                        : { valid: !!raw, message: 'Please select a slat gap' };
                if (!gapResult.valid) {
                    markInvalid(el, gapResult.message || 'Please select a slat gap');
                }
            } catch (errGap) {
                if (!raw) {
                    markInvalid(el, 'Please select a slat gap');
                }
            }
            return;
        }

        if (name === 'slat_size') {
            try {
                var sizeResult =
                    typeof SlatFence !== 'undefined' && SlatFence.validateSlatSizeField
                        ? SlatFence.validateSlatSizeField(el)
                        : { valid: !!raw, message: 'Please select a slat size' };
                if (!sizeResult.valid) {
                    markInvalid(el, sizeResult.message || 'Please select a slat size');
                }
            } catch (errSize) {
                if (!raw) {
                    markInvalid(el, 'Please select a slat size');
                }
            }
            return;
        }

        if (name === 'panel_count') {
            if (!panelCountValidation({ target: el })) {
                hasError = true;
                if (!firstInvalidEl) firstInvalidEl = el;
            }
            return;
        }

        if (name === 'max_fence_height') {
            try { maxFenceHeightValidation?.call(el, { target: el }); } catch (err) {}
            try {
                var maxResult =
                    typeof SlatFence !== 'undefined' && SlatFence.validateMaxFenceHeightField
                        ? SlatFence.validateMaxFenceHeightField(el)
                        : { valid: !!raw, message: 'Please enter fence height' };
                if (!maxResult.valid) {
                    // After a Gate ONLY click a height still greyed out goes unnamed: the slat size and gap come first.
                    if (el.disabled && $(el).closest('.js-fc-form-step').hasClass('fc-step2-gate-only-errors')) {
                        hasError = true;
                        if (!firstInvalidEl) firstInvalidEl = el;
                    } else {
                        markInvalid(el, maxResult.message || 'Please enter fence height');
                    }
                }
            } catch (errMaxH) {
                if (!raw) {
                    markInvalid(el, 'Please enter fence height');
                }
            }
            fcClearStep2NativeValidity(el);
            return;
        }

        // Everything else: the field-specific arms above run first so they keep their own wording.
        if (!raw) {
            markInvalid(el, 'Please enter the amount');
        }
    });

    if (hasError && typeof fcHidePlannerStep3Results === 'function') {
        fcHidePlannerStep3Results();
    }

    return !hasError;
}

/**
 * Run full Step 2 validation + `btnCalculate()` when every required field is ready (same as the
 * Calculate button). Used from Enter, Barr height/length changes, and fence-style pick on Step 1.
 *
 * @param {{ scrollToStep3?: boolean, showNativeTooltip?: boolean }} opts
 * @returns {boolean} true if Calculate ran
 */
function plannerTryAutoCalculateIfStep2Complete(opts) {
    opts = opts || {};
    var scrollToStep3 = opts.scrollToStep3 !== false;
    var showNativeTooltip = opts.showNativeTooltip === true;

    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;

    try {
        var maxHEl = document.querySelector('[name="max_fence_height"]');
        if (maxHEl) {
            maxFenceHeightValidation?.call(maxHEl, { target: maxHEl });
        }
    } catch (err) {}
    try {
        var panelEl = document.querySelector('[name="panel_count"]');
        if (panelEl) {
            panelCountValidation?.call(panelEl, { target: panelEl });
        }
    } catch (err2) {}
    try {
        measurementBoxNumber();
    } catch (err3) {}

    var canCalculate = true;
    if (typeof SlatFence !== 'undefined' && SlatFence.canAutoCalculateFromStep2) {
        canCalculate = SlatFence.canAutoCalculateFromStep2({
            slug: fd?.slug,
            measurementEl: document.querySelector('.measurement-box-number'),
            panelCountEl: document.querySelector('[name="panel_count"]'),
            maxHeightEl: document.querySelector('[name="max_fence_height"]'),
            validatePanelCountFn: function(panelEl) {
                if (typeof SlatFenceInfill === 'undefined' || !SlatFenceInfill.validatePanelCountField) {
                    return true;
                }
                return SlatFenceInfill.validatePanelCountField(panelEl).valid;
            }
        });
    }

    if (!validateStep2BeforeCalculate(showNativeTooltip) || !canCalculate) {
        return false;
    }

    btnCalculate();
    if (scrollToStep3) {
        try {
            $('[data-section="3"]:visible').scrollTo(100, 57);
        } catch (e4) {}
    }
    return true;
}

/**
 * After a Step 2 dropdown change, run Calculate when all required fields are valid.
 * @param {{ scrollToStep3?: boolean }} opts
 * @returns {boolean}
 */
function step2TryAutoCalculateAfterDropdownChange(opts) {
    opts = opts || {};
    var section = document.querySelector('.js-fc-form-step[data-section="2"]');
    if (!section || !$(section).is(':visible')) {
        return false;
    }
    if (typeof plannerTryAutoCalculateIfStep2Complete !== 'function') {
        return false;
    }
    return plannerTryAutoCalculateIfStep2Complete({
        scrollToStep3: opts.scrollToStep3 === true,
        showNativeTooltip: opts.showNativeTooltip === true
    });
}

/**
 * Run validation + Calculate from Step 2 when Enter is pressed (same rules as the Calculate button).
 */
function step2TrySubmitCalculateFromEnter() {
    plannerTryAutoCalculateIfStep2Complete({
        scrollToStep3: true,
        showNativeTooltip: false
    });
}

function btnCalculate() {
    fcArmStep2Errors();
    fcStep2QuietDisabledHeight(false);

    if (!validateStep2BeforeCalculate(false)) {
        return;
    }

    var fdPreCalc = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    var isGlassPoolFence = fdPreCalc && fdPreCalc.data && fdPreCalc.data.panel_group === 'a';
    var skipEarlyOalForSlatGoCustom =
        fdPreCalc &&
        typeof SlatFence !== 'undefined' &&
        SlatFence.isStep2GateOnlyCustomGate(fdPreCalc);
    // A wiped drawing (rejected Calculate) still has its gate / step-up in the saved plan.
    var savedParts = typeof fcSavedPartsWhenNothingDrawn === 'function' ? fcSavedPartsWhenNothingDrawn() : null;
    var savedGateOrRaked = !!(savedParts && (savedParts.gate || savedParts.raked));
    if (
        !skipEarlyOalForSlatGoCustom &&
        ($('.fencing-panel-gate:visible').length ||
            $('.raked-panel-container:visible').length ||
            isGlassPoolFence ||
            savedGateOrRaked)
    ) {
        updateOverAllLength();
        if (fdPreCalc && typeof fcSyncGateMinOverallLength === 'function') {
            try {
                fcSyncGateMinOverallLength(fdPreCalc);
            } catch (eGateMinOal) {}
        }
    }

    var $plannerStrip =
        typeof fcGetPlannerSectionTabs$ === 'function'
            ? fcGetPlannerSectionTabs$()
            : $('.fc-planner-page').find(FENCES.el.tabArea).first().children('.fencing-tab');
    var $selPlannerTab = $plannerStrip.filter('.fencing-tab-selected');
    var tab = $plannerStrip.length ? $plannerStrip.index($selPlannerTab) : $('.fencing-tab.fencing-tab-selected').index();

    var box = $('.measurement-box-number'),
        last = box.attr('data-last'),
        length = parseInt(box.val()),
        custom_fence_tabs = localStorage.getItem('custom_fence-' + tab),
        custom_fence_tab;
    try {
        custom_fence_tab = custom_fence_tabs ? JSON.parse(custom_fence_tabs) : [];
    } catch (e) {
        custom_fence_tab = [];
    }

    box.attr('data-last', box.val());

    if (
        fdPreCalc &&
        typeof SlatFence !== 'undefined' &&
        SlatFence.isStep2GateOnlyCustomGate(fdPreCalc)
    ) {
        try {
            SlatFence.commitStep2GateOnlyCustomFromOverall(fdPreCalc);
        } catch (eCommitGoCg) {}
        if (
            $('.fencing-panel-gate:visible').length ||
            $('.raked-panel-container:visible').length ||
            isGlassPoolFence ||
            savedGateOrRaked
        ) {
            try {
                updateOverAllLength();
            } catch (eOalPostCommit) {}
        }
    }

    if (!custom_fence_tab || !custom_fence_tab[0]) {
        var fdFillEarly = getSelectedFenceData(undefined, tab);
        if (fdFillEarly.tabInfo && fdFillEarly.tabInfo[0]) {
            custom_fence_tab = fdFillEarly.tabInfo;
        }
    }
    if (!custom_fence_tab || !custom_fence_tab[0]) {
        try {
            FENCE.call('set_cutom_fence_data', { force: true });
            custom_fence_tabs = localStorage.getItem('custom_fence-' + tab);
            custom_fence_tab = custom_fence_tabs ? JSON.parse(custom_fence_tabs) : [];
        } catch (eInitTab) {
            custom_fence_tab = [];
        }
    }
    if (!custom_fence_tab || !custom_fence_tab[0]) {
        return;
    }

    // Persist Step 2 + calculateValue BEFORE layout render (calculate_fences reads localStorage).
    const fd = getSelectedFenceData(undefined, tab);
    const prevFields =
        typeof fcStep2RestoreFieldsForStyle === 'function'
            ? fcStep2RestoreFieldsForStyle(custom_fence_tab[0], fd.slug)
            : custom_fence_tab?.[0]?.fields || [];

    if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(fd.slug)) {
        try {
            // Before the new slat size and gap are saved: it compares them with the saved ones.
            SlatFence.resetGateHeightForNewSlatSizeOrGap(fd);
            SlatFence.persistSlatGapFromStep2(
                tab,
                fd.slug,
                $('[data-section="2"] [name="slat_gap"]').val()
            );
            SlatFence.persistSlatSizeFromStep2(
                tab,
                fd.slug,
                $('[data-section="2"] [name="slat_size"]').val()
            );
            var mhCalc = document.querySelector('[data-section="2"] [name="max_fence_height"]');
            if (mhCalc && !mhCalc.disabled && mhCalc.value) {
                if (SlatFence.isStep2GateOnlyActive(fd)) {
                    SlatFence.commitStep2GateHeightForGateOnly(fd);
                } else {
                    SlatFence.persistMaxFenceHeightFromStep2(tab, fd.slug, mhCalc.value);
                }
            }
        } catch (eGap) {}
    }

    let nextFields =
        typeof fcCollectStep2FieldsFromDom === 'function'
            ? fcCollectStep2FieldsFromDom()
            : $('[data-section="2"] [data-action="change"] .form-control').serializeArray();

    if (typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(fd.slug)) {
        var mhStep2 = document.querySelector('[data-section="2"] [name="max_fence_height"]');
        if (mhStep2 && !mhStep2.disabled && mhStep2.value) {
            var mhIdx = nextFields.findIndex(function(f) {
                return f && f.name === 'max_fence_height';
            });
            if (mhIdx >= 0) {
                nextFields[mhIdx].value = mhStep2.value;
            } else {
                nextFields.push({ name: 'max_fence_height', value: mhStep2.value });
            }
        }
    }

    $('[data-section="2"] [data-action="change"] input[type="radio"]:checked').each(function() {
        const name = this.name;
        const value = this.value;
        if (!name) return;
        const idx = nextFields.findIndex(f => f?.name === name);
        if (idx >= 0) {
            nextFields[idx].value = value;
        } else {
            nextFields.push({ name, value });
        }
    });

    if (typeof SlatFence !== 'undefined' && typeof SlatFence.normalizeStep2FieldsBeforeSave === 'function') {
        nextFields = SlatFence.normalizeStep2FieldsBeforeSave({
            slug: fd?.slug,
            prevFields: prevFields,
            nextFields: nextFields,
            maxHeightEl: document.querySelector('[name="max_fence_height"]')
        });
    }

    custom_fence_tab[0].fields = nextFields;
    custom_fence_tab[0].fieldsByStyle = {
        ...(custom_fence_tab[0].fieldsByStyle || {}),
        [fd.slug]: nextFields
    };
    custom_fence_tab[0].isCalculate = 1;
    custom_fence_tab[0].calculateValue = length;

    var slugKey = fd.slug;
    custom_fence_tab[0].measurementByStyle = custom_fence_tab[0].measurementByStyle || {};
    custom_fence_tab[0].measurementByStyle[slugKey] = {
        val: box.val() != null ? String(box.val()) : '',
        dataLast: box.attr('data-last') || '',
        dataPrevGateOnlyMbn: box.attr('data-prev-gate-only-mbn') || ''
    };
    custom_fence_tab[0].calculateValueByStyle = custom_fence_tab[0].calculateValueByStyle || {};
    custom_fence_tab[0].calculateValueByStyle[slugKey] = length;
    custom_fence_tab[0].isCalculateByStyle = custom_fence_tab[0].isCalculateByStyle || {};
    custom_fence_tab[0].isCalculateByStyle[slugKey] = custom_fence_tab[0].isCalculate;
    custom_fence_tab[0].gateOnlyByStyle = custom_fence_tab[0].gateOnlyByStyle || {};
    var gdTab = (fd.info || []).filter(function(item) {
        return item.control_key === 'gate';
    })[0];
    custom_fence_tab[0].gateOnlyByStyle[slugKey] = !!(
        (gdTab && gdTab.settings && gdTab.settings.gateOnly) ||
        custom_fence_tab[0].gateOnly
    );

    localStorage.setItem('custom_fence-' + tab, JSON.stringify(custom_fence_tab));
    $('.d-oaw').html(HELPER.number_format(length));

    if (typeof fcMarkStep2Committed === 'function') {
        fcMarkStep2Committed();
    }

    if ($('.fc-planner-page').length) {
        var $step3 = $('.js-fc-form-step[data-section="3"]');
        $step3.removeClass('fc-d-none').css('display', '');
        if (
            typeof fcShouldShowPlannerStep3Skeleton === 'function' &&
            fcShouldShowPlannerStep3Skeleton() &&
            typeof fcShowPlannerStep3Skeleton === 'function'
        ) {
            fcShowPlannerStep3Skeleton();
        }
    }

    // update_custom_fence_tab ends with load_fencing_items (single render pass).
    FENCE.call('update_custom_fence_tab');

    setTimeout(function() {
        try {
            if (typeof fcSyncPanelControlsGateOnlyDisabled === 'function') {
                fcSyncPanelControlsGateOnlyDisabled();
            }
        } catch (eGoPanel) {}
    }, 120);

    $('.js-fc-form-step[data-section="3"]').fadeIn(200);
    // Never show section tabs while Project Options (step 4) is active — btnCalculate runs from
    // many code paths and an unconditional .show() overrides fc-section-step .hide() (flicker).
    var $plannerTabs = $('.fc-planner-page .fencing-tabs-container');
    if ($plannerTabs.length) {
        var onProjectOptions =
            HELPER.getSearchParams('tab') === '2' || $('.fc-planner-page .fc-step-4').is(':visible');
        if (onProjectOptions) {
            $plannerTabs.hide();
        } else {
            $plannerTabs.show();
        }
    }

    if ($('.fc-planner-page').length) {
        HELPER.hideDeleteSectionBtn();
    }

    setTimeout(function() {

        // A fence is drawn now, so the "run Calculate first" pill has been answered — retire it
        // rather than leaving it up until the customer clicks NEXT again.
        if (typeof fcClearPlannerStep3Validation === 'function' && fcSectionIsCalculated()) {
            fcClearPlannerStep3Validation();
        }

        if (typeof fcSyncGateMoveControlsState === 'function') {
            fcSyncGateMoveControlsState();
        }

        if ($(".fencing-panel-spacing-number:contains('undefined')").length) {
            box.val(last);
            $('.btn-fc-calculate').one();

            var alert = [];

            if ($('.fencing-panel-gate:visible').length) {
                alert.push('gate');
            }
            if ($('.fencing-raked-panel').length) {
                alert.push('step up');
            }

            if ($('.fencing-raked-panel').length || $('.fencing-panel-gate:visible').length) {
                var alert_msg = 'Invalid, remove ' + alert.join(' or ') + ' first';

                $('.measurement-box-number').closest('.fc-input-container').find('.fc-input-msg').addClass('fcim-show').html(alert_msg);
            }

            setTimeout(function() {
                $('.fc-input-msg').removeClass('fcim-show').html('');
            }, 5000);
        }

    });
}

//----------------------------------------------------------------------------------

_doc.on('click', '.btn-fc-calculate', btnCalculate_v2);

function btnCalculate_v2() {
    var $step3 = $('.fc-planner-page .js-fc-form-step[data-section="3"]:visible');
    if (!$step3.length) {
        return;
    }
    $step3.scrollTo(100, 57);
}


//----------------------------------------------------------------------------------

/* Input Range */
_doc.on('click', '.fir-minus', firMinus);

function firMinus() {
    HELPER.zoom(this, "out");
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fir-plus', firPlus);

function firPlus() {
    HELPER.zoom(this, "in");
}

//----------------------------------------------------------------------------------

/* Step 2 "Important" dialog (mobile). The notice copy is per fence style and is rewritten in
   place as the style changes, so the dialog reads it from the live panel on every show rather
   than holding its own copy that would drift. The panel is notes only - its IMPORTANT heading and
   subtitle sit outside .alert-gray, and the dialog header carries that pair itself. */
_doc.on('show.bs.modal', '#fc-step2-important-modal', fcStep2ImportantModalShow);

function fcStep2ImportantModalShow() {
    var $body = $(this).find('.js-fc-step2-important-body'),
        $source = $('[data-section="2"]').find('.fc-step2-notes__body').first();

    if (!$body.length) {
        return;
    }

    if (!$source.length) {
        $body.html('<p class="fc-modal__lead mb-0">No notes for this fence style.</p>');
        return;
    }

    $body.html($source.html());
}

//----------------------------------------------------------------------------------

/* Download wizard "We'll email you the plans" dialog (mobile). Same trick as the Step 2 notice:
   the panel is hidden below md but still in the DOM, so the dialog reads its copy on show rather
   than holding a second copy of the same sentence that would drift. */
_doc.on('show.bs.modal', '#fc-download-intro-modal', fcDownloadIntroModalShow);

function fcDownloadIntroModalShow() {
    var $body = $(this).find('.js-fc-download-intro-body'),
        $source = $('#submit-modal .fc-download-intro__text').first();

    if (!$body.length) {
        return;
    }

    if (!$source.length) {
        $body.html('<p class="fc-modal__lead mb-0">Enter your details and we&rsquo;ll send your plans through.</p>');
        return;
    }

    $body.html($source.clone().removeClass('fc-download-intro__text').addClass('fc-modal__lead'));
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-zoom-fence', fcZoomFence);

function fcZoomFence(e) {
    e?.preventDefault();
    var _this = $(this),
        zoom = _this.attr('data-zoom');
    if (zoom === 'out' && step <= fcZoomMinStep) {
        return;
    }
    HELPER.zooming(zoom);
}

//----------------------------------------------------------------------------------

/**
 * Gate Options modal: Custom width Calculate (Slat + Barr-style custom gate).
 * Validates gate height (Slat) + custom width, persists, closes modal, runs planner Calculate.
 */
function fcGateModalCalculateSubmit(e) {
    e?.preventDefault?.();

    if (!$('.custom-gate').length) {
        return false;
    }

    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;

    if (fd && typeof SlatFence !== 'undefined' && SlatFence.isMainSlatSlug(fd.slug)) {
        var ghEl = SlatFence.getGateMaxFenceHeightEl();
        if (ghEl && !ghEl.disabled) {
            var ghResult = SlatFence.validateMaxFenceHeightField(ghEl);
            var $ghMsg = $(ghEl).closest('.fc-input-container').find('.fc-input-msg').first();
            $ghMsg.removeClass('fcim-show').html('');
            if (!ghResult.valid) {
                $ghMsg.addClass('fcim-show').html(ghResult.message || 'Please enter gate height');
                try {
                    ghEl.focus();
                } catch (eFocusGh) {}
                return false;
            }
            try {
                SlatFence.persistGateMaxFenceHeightToGateFields(fd.tab, fd.slug, ghEl.value);
            } catch (ePersistGh) {}
            try {
                SlatFence.mirrorGateModalHeightToStep2(fd);
            } catch (eMirGh) {}
        }
    }

    var isStd = $('[name="use_std"]').is(':checked');
    if (!isStd) {
        var widthEl = document.querySelector('.custom-gate [name="width"]');
        if (widthEl) {
            var $wWrap = $(widthEl).closest('.fc-input-container');
            var $wMsg = $wWrap.find('.fc-input-msg').first();
            var wResult = SlatFence.validateGateModalCustomWidthField(widthEl);

            $wMsg.removeClass('fcim-show').html('');
            if (!wResult.valid) {
                $wMsg.addClass('fcim-show').html(wResult.message);
                try {
                    widthEl.focus();
                } catch (eFocusW) {}
                try {
                    SlatFence.syncGateModalCalculateButtonState();
                } catch (eBtnW) {}
                return false;
            }
        }

        if (!SlatFence.canSubmitGateModalCalculate()) {
            try {
                SlatFence.syncGateModalCalculateButtonState();
            } catch (eBtnSync) {}
            return false;
        }
    }

    try {
        FENCE.call('update_custom_fence_gate');
    } catch (eUpdG) {}

    if (fd && typeof fcSyncGateMinOverallLength === 'function') {
        try {
            fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : fd;
        } catch (eFd) {}
        try {
            fcSyncGateMinOverallLength(fd, { persist: true });
        } catch (eSyncOal) {}
    }

    try {
        updateOverAllLength();
    } catch (eOal) {}
    try {
        FENCE.call('calculateCustomGate');
    } catch (eCcg) {}
    try {
        FCModal.close('#fc-control-modal');
    } catch (eClose) {}
    $('.fc-btn-active').removeClass('fc-btn-active');
    try {
        if (typeof checkGateOnly === 'function') {
            checkGateOnly();
        }
    } catch (eGo) {}
    try {
        btnCalculate();
    } catch (eCalc) {}

    return true;
}

_doc.on(
    'click',
    '.custom-gate .fc-gate-modal-calculate-btn, .custom-gate .fc-gate-modal-custom-width-section button[type="button"]',
    fcGateModalCalculateSubmit
);

_doc.on('click', '.fc-input-group button', fcInputGroup_button);

function fcInputGroup_button(e) {
    if ($(e?.target).closest('.custom-gate').length) {
        fcGateModalCalculateSubmit(e);
        return;
    }
    updateOverAllLength();
    FENCE.call('calculateCustomGate');
    FCModal.close();
    checkGateOnly();
    btnCalculate();
}

//----------------------------------------------------------------------------------

_doc.on('click', '[name="gate_hinge_position"]', fcGateHingeCalculationFix);
function fcGateHingeCalculationFix() {
        btnCalculate();
        btnCalculate();
}

// Group b's Hinge Position moves no panel: the saved pick is redrawn in place, with no recalculation.
_doc.on('click', '[name="gate_hinge_side"]', function() {
    fcSyncPlannerGateHardware();
});

//----------------------------------------------------------------------------------

_doc.on('change', '[type="dropdown_option"]', dropdownOption);

function dropdownOption() {
    updateOverAllLength();
    btnCalculate();
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-select-post', fcSelectPost);

function fcSelectPost() {
    var _this = $(this),
        modal_key = $('.fencing-container').attr('data-key'),
        fc_form_field = _this.closest(".fc-form-field");

    if (_this.attr('data-key') && _this.attr('data-key') !== "undefined") {
        modal_key = _this.attr('data-key');
    }

    // Gate modal selections are persisted via `update_custom_fence_gate()`.
    // Calling the generic `update_custom_fence('gate')` here can corrupt gate fields
    // (notably `use_std` checkbox) and reset custom gate width back to STD.
    if (modal_key === 'gate') {
        return;
    }

    // Slat's Post Length moves nothing on the drawing or the planner's cart, so it is stored without the redraw below:
    // in Post Options that redraw also puts the section's footing on end posts that chose their own.
    if (String(fc_form_field.attr('name') || '') === 'post_length' && typeof SlatFence !== 'undefined') {
        SlatFence.savePostLengthPick();
        return;
    }

    // Panel Clamps tile: reset the gap prompt and drop a standing adjustment BEFORE the row is
    // persisted, so the render update_custom_fence itself triggers already sees the final state.
    // The prompt is raised by the post-persist render site (z_fence.js), not here.
    if (modal_key === 'panel_options_custom' && String(fc_form_field.attr('name') || '') === 'post_option') {
        var fdClamp = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (fdClamp && fdClamp.data && fdClamp.data.panel_group === 'a' && typeof GlassPool !== 'undefined' && typeof GlassPool.onPanelClampOptionChanging === 'function') {
            try { GlassPool.onPanelClampOptionChanging(String(_this.attr('data-slug') || ''), fdClamp); } catch (eClamp) {}
        }
    }

    FENCE.call('update_custom_fence', modal_key);
    FENCE.call('updateOverallPosts');

    var slug = String(_this.attr('data-slug') || '');
    var fieldName = String(fc_form_field.attr('name') || '');

    if (fieldName === 'left_raked' || fieldName === 'right_raked') {
        if (typeof fcApplyStepUpPanelSelection === 'function') {
            try {
                fcApplyStepUpPanelSelection(fieldName);
            } catch (eStepUp) {}
        }
        return;
    }

    // Recalculate AOW on post change.
    // - Range options use slugs like yes-post / no-post (substring "post").
    // - Post *type* image options (Starting / End / Mid) use slugs like opt-1 / opt-2 — they must still refresh the BOM.
    if (
        slug.includes('post')
        || fieldName === 'post_option'
        || _this.closest('.fencing-modal-area').hasClass('btn-recalculate')
    ) {
        var data = {};
        data.removePost = 1;
        updateOverAllLength(data);
        try {
            var fdPost = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
            if (fdPost && FENCE.isGateMinOalStyle(fdPost.slug)) {
                FENCE.syncGateOverallOnPostChange(fdPost, { persist: true });
            }
        } catch (ePostSync) {}
        btnCalculate();
    }

    $('[data-section="3"]').scrollTo(100, 57);
}

//----------------------------------------------------------------------------------

_doc.on('change', '.fencing-input-range [type="range"]', fcSelectPanelRange);

function fcSelectPanelRange() {
    var _this = $(this),
        modal_key = $('.fencing-container').attr('data-key');

    FENCE.call('update_custom_fence', modal_key);
    FENCE.call('updateOverallPosts');

    var dataRange = { removePost: 1 };
    updateOverAllLength(dataRange);
    try {
        var fdRange = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (fdRange && FENCE.isGateMinOalStyle(fdRange.slug)) {
            FENCE.syncGateOverallOnPostChange(fdRange, { persist: true });
        }
    } catch (eSlatRangeOal) {}
    btnCalculate();

    $('[data-section="3"]').scrollTo(100, 57);
}

//----------------------------------------------------------------------------------


_doc.on('click', '.fc-select-color', fcSelectColor);

function fcSelectColor() {
    // Greyed out because the selected panel option is not made in it — the swatch stays visible so
    // the reason is legible, but it must not become the selection. Also guarded in fcSelectPostItem.
    if ($(this).hasClass('fc-select-color--unavailable')) {
        return;
    }
    update_color_options();
    try {
        if (typeof fcRefreshPlannerStep4ColorValidation === 'function') {
            fcRefreshPlannerStep4ColorValidation();
        }
    } catch (err) {}
}

//----------------------------------------------------------------------------------

// Step 3 Fence Colour drawer. Its own classes, not .fencing-btn-modal / .fc-select-post, whose handlers
// would save the pick as a section setting (update_custom_fence) instead of the style's colour.
_doc.on('click', '.fc-fence-color-btn', function() {
    fcOpenFenceColorDrawer($(this));
});

// Another control taking the drawer over only lights itself (fencingBtnModal).
_doc.on('click', '.fencing-btn-modal', function() {
    $('.fc-fence-color-btn, .fc-post-finish-btn').removeClass('fc-btn-active');
});

_doc.on('click', '.fc-fence-color-tile', fcSelectFenceColorTile);

function fcSelectFenceColorTile() {
    var $tile = $(this);
    if ($tile.hasClass('fc-fence-color-tile--unavailable')) {
        return;
    }
    fcSetFenceColor(String($tile.attr('data-fence') || ''), String($tile.attr('data-color') || ''));
    // Same as the other drawer tiles: open beside the drawing at md+, closed on the phone popup.
    if (!FCModal.keepsOpenOnPick(this)) {
        FCModal.close('#fc-control-modal');
        $('.fc-btn-active').removeClass('fc-btn-active');
    }
}

//----------------------------------------------------------------------------------

// Step 3 Post Finish drawer (Slat Infill). Own classes for the same reason as Fence Colour's, and it
// only ever writes project-plans.post_finish (fcSetPostFinish), never a section setting.
_doc.on('click', '.fc-post-finish-btn', function() {
    fcOpenPostFinishDrawer($(this));
});

// A Slat Infill post in the drawing opens the same drawer. The drawing drags to scroll with the post riding under
// the pointer, so a press that moved is a drag, not a pick.
var FC_SLAT_INFILL_POST = '.fc-planner-page .fencing-display-result .fencing-panel-container[data-type="slat_fence_infill"] .panel-post';
var fcSlatInfillPostDown = null;

_doc.on('mousedown', FC_SLAT_INFILL_POST, function(e) {
    fcSlatInfillPostDown = { x: e.clientX, y: e.clientY };
});

_doc.on('click', FC_SLAT_INFILL_POST, function(e) {
    var down = fcSlatInfillPostDown;
    fcSlatInfillPostDown = null;
    var $btn = $('#btn-post_finish');
    if (!$btn.length || (down && Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 5)) {
        return;
    }
    fcOpenPostFinishDrawer($btn);
});

_doc.on('click', '.fc-post-finish-tile, .fc-post-finish-none', fcSelectPostFinishTile);

function fcSelectPostFinishTile() {
    var $area = $(this).closest('.fencing-modal-area--post-finish');
    var id = String($(this).attr('data-id') || '');
    fcSetPostFinish(String($area.attr('data-fence') || ''), id ? fcPostFinishEntry(id) : null);
    fcSavePostFinishToQuote();
    if (!FCModal.keepsOpenOnPick(this)) {
        FCModal.close('#fc-control-modal');
        $('.fc-btn-active').removeClass('fc-btn-active');
    }
}

_doc.on('click', '.fc-post-finish-tab', function() {
    var $tab = $(this);
    var $area = $tab.closest('.fencing-modal-area--post-finish');
    // A tab leaves the search: it browses one category again.
    $area.attr({ 'data-tab': $tab.attr('data-category'), 'data-query': '' });
    $area.find('.fc-post-finish-search__input').val('').trigger('keyup');
    fcRenderPostFinishGrid($area);
    // Focus without the browser's own jump, then glide the picked card to the middle of the strip.
    this.focus({ preventScroll: true });
    // Only after the new grid's first paint: the heavy tile SVGs (brick, stone) stalled a slide
    // that had already started, and its clock then caught up in one visible leap.
    var tabEl = this;
    requestAnimationFrame(function() {
        requestAnimationFrame(function() {
            fcCenterPostFinishTab(tabEl, true);
        });
    });
});

// The preview's colour swatches make the same pick Fence Colour makes; the drawer stays open to show it.
_doc.on('click', '.fc-post-finish-color', function() {
    var $area = $(this).closest('.fencing-modal-area--post-finish');
    fcSetFenceColor(String($area.attr('data-fence') || ''), String($(this).attr('data-color') || ''));
});

// The arrows page the category strip by most of a viewport, keeping one card for continuity.
_doc.on('click', '.fc-post-finish-cats__arrow', function() {
    var strip = $(this).closest('.fc-post-finish-cats').find('.fc-post-finish-tabs')[0];
    if (!strip) {
        return;
    }
    var dir = $(this).hasClass('fc-post-finish-cats__arrow--next') ? 1 : -1;
    fcStopPostFinishSlide(strip);
    fcNormalizePostFinishStrip(strip, true);
    strip.scrollBy({
        left: dir * Math.max(100, Math.round(strip.clientWidth * 0.8)),
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
});

// Arrow keys, Home and End move along the tabs (WAI-ARIA tabs pattern).
_doc.on('keydown', '.fc-post-finish-tab', function(e) {
    var $tabs = $(this).closest('.fc-post-finish-tabs').find('.fc-post-finish-tab').not('.fc-post-finish-tab--clone');
    var i = $tabs.index($tabs.filter('[data-category="' + this.getAttribute('data-category') + '"]'));
    var next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: $tabs.length - 1 }[e.key];
    if (next === undefined) {
        return;
    }
    e.preventDefault();
    $tabs.eq((next + $tabs.length) % $tabs.length).trigger('click');
});

_doc.on('input keyup', '.fc-post-finish-search__input', function(e) {
    var $area = $(this).closest('.fencing-modal-area--post-finish');
    var query = String(this.value || '');
    if (e.type === 'keyup' && $area.attr('data-query') === query) {
        return;
    }
    $area.attr('data-query', query);
    fcRenderPostFinishGrid($area);
});

// The drawer is inside #fc-planning-form, so Enter here would submit the plan.
_doc.on('keydown', '.fc-post-finish-search__input', function(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
    }
});

// Pointer devices preview a finish on the posts before it is picked; leaving the grid shows the pick again.
_doc.on('mouseenter', '.fc-post-finish-tile', function() {
    if (window.matchMedia('(hover: hover)').matches) {
        fcRenderPostFinishPreview($(this).closest('.fencing-modal-area--post-finish'), fcPostFinishEntry(String($(this).attr('data-id') || '')));
    }
});

_doc.on('mouseleave', '.fc-post-finish-panel', function() {
    fcRenderPostFinishPreview($(this).closest('.fencing-modal-area--post-finish'), null);
});

//----------------------------------------------------------------------------------

_doc.on('click', '#submit-modal .js-fencing-modal-close', submitModal_jsFencingModalClose);

function submitModal_jsFencingModalClose() {
    // Push param in URL tab={tab}
    if (tab = HELPER.getSearchParams('tab')) {
        history.pushState({}, '', `?tab=${tab}`);
    }
}

//----------------------------------------------------------------------------------

// FCModal is a hand-rolled fadeIn/fadeOut, not a Bootstrap modal, so Escape does not close
// #submit-modal for free — neither the planner download wizard nor the project-plan editor.
// Routed through the close button so the history push in submitModal_jsFencingModalClose
// still runs.
_doc.on('keydown', fcSubmitModalKeydown);

function fcSubmitModalKeydown(e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') {
        return;
    }

    var $modal = $('#submit-modal:visible');
    if (!$modal.length) {
        return;
    }

    $modal.find('.js-fencing-modal-close').first().trigger('click');
}

//----------------------------------------------------------------------------------

/**
 * Escape clears the field the caret is in. The clear button is out of the tab order (see
 * fcClearButton), so this is the keyboard's way to it.
 *
 * Layered over fcSubmitModalKeydown above: it only swallows the key when there is something to
 * clear, so Escape on an already-empty field still closes the wizard. jQuery runs delegated
 * handlers before the selector-less ones bound to the same document, so this sees the key first
 * whatever order the two are registered in - stopImmediatePropagation is what holds the modal
 * back, since both sit on document and stopPropagation alone would not.
 */
_doc.on('keydown', '.has-clear .form-control', fcHasClearEscape);

function fcHasClearEscape(e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') {
        return;
    }

    var _this = $(this);
    if (!_this.val()) {
        return;
    }

    e.stopImmediatePropagation();
    _this.val('').trigger('keyup');
}

//----------------------------------------------------------------------------------

/**
 * Download-plans wizard floating labels: `.is-filled` on the field group keeps the label
 * floated for fields that hold a value. Runs on load, on modal open, and after programmatic
 * fills (restoreFormData, Google address autocomplete) - none of which fire input events.
 */
function fcSyncDownloadPlansFloatingLabels() {
    $('.fencing-modal--download-plans .fc-label-group').each(function() {
        var $group = $(this);
        var value = String($group.find('.form-control').first().val() || '').trim();
        $group.toggleClass('is-filled', value !== '');
    });
}

_doc.on(
    'input change keyup',
    '.fencing-modal--download-plans .fc-label-group .form-control',
    fcDownloadPlansFloatingLabelInput
);

function fcDownloadPlansFloatingLabelInput() {
    var $group = $(this).closest('.fc-label-group');
    $group.toggleClass('is-filled', String($(this).val() || '').trim() !== '');
}

$(fcSyncDownloadPlansFloatingLabels);

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-btn-form-step', fcBtnFormStep);

function fcBtnFormStep() {
    var _this = $(this),
        move = _this.attr('data-move'),
        tab = HELPER.getSearchParams('tab');

    if (!_this.hasClass('fc-btn-next')) {

        $('#submit-modal .fc-form-plan').hide();
        $('#submit-modal .fc-download-footer-actions').hide();
        $('#submit-modal [data-formtab="' + move + '"]').show();
        history.pushState({}, '', `?tab=${tab}&form=${move}`);
    }

    /* Done is left enabled: it is gated by validation now, which names what is missing, where
       disabling it only stopped the click and explained nothing. The selector reached every
       [type=submit] in the form - the planner's own UPDATE among them - so this stops that too. */
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-btn-next', fcBtnNext);

function fcBtnNext() {
    var _this = $(this);
    _this.closest('form').submit();
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-btn-step', fcBtnStep);

function fcBtnStep(e) {
    e?.preventDefault();

    var _this = $(this);
    var tab = _this.attr('tab'),
        section = _this.attr('data-section'),
        offset = _this.attr('data-offset'),
        move = _this.attr('data-move');

    /* Going forward to Plan Options needs a drawn fence - there is nothing to configure without
       one. Checked here rather than by disabling the button, so the customer is told why. */
    if (
        (move === '2' || move === 2) &&
        $('.fc-planner-page').length &&
        typeof fcValidatePlannerStep3Ready === 'function' &&
        !fcValidatePlannerStep3Ready()
    ) {
        return;
    }

    function applyPlannerTabMove() {
        if (
            (move === '2' || move === 2) &&
            $('.js-fc-form-step[data-section="3"]').is(':visible') &&
            $('.fencing-panel-gate').length
        ) {
            try {
                FENCE.call('update_custom_fence_gate');
            } catch (ePersistGate) {}
        }

        $('.fc-section-step').hide();
        $('[data-tab="' + move + '"]').show();

        $('.fencing-container').removeClass('w-side-section');
        if (move < 2) {
            $('.fencing-container').addClass('w-side-section');
        }

        history.pushState({}, '', `?tab=${move}`);

        HELPER.tabContainerScroll();

        if (move == 2) {
            loadColorOptions();
            setTimeout(function() {
                if (typeof window.fcRefreshColorOptionsSlick === 'function') {
                    window.fcRefreshColorOptionsSlick();
                }
                try {
                    if (typeof fcRefreshPlannerStep4ColorValidation === 'function') {
                        fcRefreshPlannerStep4ColorValidation();
                    }
                } catch (err) {}
            }, 120);
        }

        if (move == 1) {
            $('.fencing-tab.fencing-tab-selected:visible').trigger('click');
            if (typeof window.fcRefreshFencingStylesSlick === 'function') {
                requestAnimationFrame(function() {
                    window.fcRefreshFencingStylesSlick();
                });
            }
        }

        $('html').scrollTo(100, 0);
    }

    // Leaving Section Details: persist Step 2, then always land on Section 1 before Plan Options.
    if (move === '2' || move === 2) {
        try {
            if (typeof fcPersistStep2Immediate === 'function') {
                fcPersistStep2Immediate();
            } else {
                FENCE.call('set_cutom_fence_data');
            }
        } catch (errPersist) {}

        if (typeof fcPlannerActivateSectionOneThen === 'function') {
            fcPlannerActivateSectionOneThen(applyPlannerTabMove);
        } else {
            applyPlannerTabMove();
        }
        return;
    }

    applyPlannerTabMove();
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-form-check input', fcFormCheck_input);

function fcFormCheck_input() {
    var _this = $(this);
    var type = _this.attr('type');
    var $otherProducts = _this.closest('#submit-modal .fc-other-products');

    if (!$otherProducts.length) {
        return;
    }

    if (type === 'checkbox') {
        $otherProducts.find('.fc-form-check-empty').removeClass('fc-selected');
        $otherProducts.find('input[name="nothing_extra"]').prop('checked', false);
    } else if (type === 'radio' && _this.attr('name') === 'nothing_extra') {
        $otherProducts.find('.fc-form-check-img').not('.fc-form-check-empty').removeClass('fc-selected');
        $otherProducts.find('input[name="extra[]"]').prop('checked', false);
    }

    var check = _this.is(':checked');

    _this.closest('.fc-form-check-img').removeClass('fc-selected');

    if (check) {
        _this.closest('.fc-form-check-img').addClass('fc-selected');
    }

    /* The rule for this group hangs off NIL, so ticking a tile never re-checks it and the pill would
       sit there on a question that is now answered. Only once a message exists - so a first tick
       never raises one on a customer who has not asked to move on yet. */
    try {
        var groupValidator = _this.closest('form').data('validator');
        var nilEl = $otherProducts.find('input[name="nothing_extra"]')[0];
        if (groupValidator && nilEl && $otherProducts.find('label.error').length) {
            groupValidator.element(nilEl);
        }
    } catch (eGv) {}

    if (typeof fcPersistOtherProductsToProjectPlans === 'function') {
        fcPersistOtherProductsToProjectPlans();
    }
}

//----------------------------------------------------------------------------------

_doc.on('click', '[name="color_options"]', color_options);

function color_options() {
    try {
        if (typeof fcRefreshPlannerStep4ColorValidation === 'function') {
            fcRefreshPlannerStep4ColorValidation();
        }
    } catch (err) {}
}

//----------------------------------------------------------------------------------

_doc.on('click', '.fc-btn-create-plan', fcBtnCreatePlan);

function fcBtnCreatePlan() {
    // Colours are gated in fencingBtnModal, which runs first on this same click and stops the rest.

    // Push param in URL tab={tab}
    history.pushState({}, '', `?tab=2&form=1`);

    // Show form modal
    $('#submit-modal .fc-form-plan').hide();
    $('#submit-modal .fc-download-footer-actions').hide();

    // Show the first step of the form
    $('#submit-modal [data-formtab="1"]').show();

    if (typeof fcSyncDownloadPlansFloatingLabels === 'function') {
        fcSyncDownloadPlansFloatingLabels();
    }

    // Land the caret in the first field instead of leaving focus on the page behind.
    // Pointer-coarse layouts are skipped: focusing there springs the keyboard open over
    // a modal that is already full height.
    if (window.matchMedia && window.matchMedia('(min-width: 992px)').matches) {
        setTimeout(function() {
            $('#submit-modal.fencing-modal--download-plans [data-formtab="1"] [name="name"]').trigger('focus');
        }, 260);
    }
}

//----------------------------------------------------------------------------------

/* ----------------------------------------------------------------
    [END] CLICK EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] KEYPRESS EVENT
    ---------------------------------------------------------------- */

_doc.on('keypress', '.numeric', numeric);

function numeric(event) {
    var _this = $(this);
    if (event.which != 13 && event.which != 8) {
        if (event.which < 46 || event.which >= 58 || event.which == 47) {
            event.preventDefault();
        }
        if (event.which == 46 && _this.val().indexOf('.') != -1) {
            event.preventDefault();
        }
    }
}

//----------------------------------------------------------------------------------

_doc.on('keypress', '.measurement-box-number', measurementBoxNumber_kp);

function measurementBoxNumber_kp(e) {
    if (e.which === 13) {
        if (_fcStep2EnterHandledSubmit) {
            e?.preventDefault();
            return;
        }
        e?.preventDefault();
        if (step2ShouldAdvanceToNextField(this)) {
            step2FocusNextEmptyFrom(this);
            return;
        }
        if (validateStep2BeforeCalculate(false) && !$('.btn-fc-calculate').attr('disabled')) {
            btnCalculate();
            $('[data-section="3"]:visible').scrollTo(100, 57);
        }
    }
}

//----------------------------------------------------------------------------------

// Slat Fence: allow Enter on Max Fence Height to trigger Calculate
// (only when Overall Length is filled/valid).
_doc.on('keypress', '[name="max_fence_height"]', maxFenceHeight_kp);

function maxFenceHeight_kp(e) {
    if (e.which != 13) return;

    if (_fcStep2EnterHandledSubmit) {
        e?.preventDefault();
        return;
    }

    var fd = getSelectedFenceData();
    if (!SlatFence.isSlatLike(fd?.slug)) return;

    if (step2ShouldAdvanceToNextField(this)) {
        e?.preventDefault();
        step2FocusNextEmptyFrom(this);
        return;
    }

    e?.preventDefault();

    // Refresh tooltips (show Max Fence Height + Overall Length state).
    try { maxFenceHeightValidation?.call(this, { target: this }); } catch (err) {}
    try { measurementBoxNumber?.(); } catch (err) {}

    var canCalculate = SlatFence.canAutoCalculateFromStep2({
        slug: fd?.slug,
        measurementEl: document.querySelector('.measurement-box-number'),
        panelCountEl: document.querySelector('[name="panel_count"]'),
        maxHeightEl: document.querySelector('[name="max_fence_height"]'),
        validatePanelCountFn: function(panelEl) {
            return SlatFenceInfill.validatePanelCountField(panelEl).valid;
        }
    });

    if (SlatFence.isMainSlatSlug(fd.slug) && SlatFence.isStep2GateOnlyActive(fd)) {
        try {
            SlatFence.commitStep2GateHeightForGateOnly(fd);
        } catch (eCommitGh) {}
    }

    if (validateStep2BeforeCalculate(false) && canCalculate) {
        btnCalculate();
        $('[data-section="3"]:visible').scrollTo(100, 57);
    }
}

// Slat Infill: allow Enter on panel count to trigger Calculate
_doc.on('keypress', '[name="panel_count"]', panelCount_kp);

function panelCount_kp(e) {
    if (e.which != 13) return;

    if (_fcStep2EnterHandledSubmit) {
        e?.preventDefault();
        return;
    }

    var fd = getSelectedFenceData();
    if (fd?.slug !== 'slat_fence_infill') return;

    if (step2ShouldAdvanceToNextField(this)) {
        e?.preventDefault();
        step2FocusNextEmptyFrom(this);
        return;
    }

    e?.preventDefault();

    try { panelCountValidation?.call(this, { target: this }); } catch (err) {}
    try { measurementBoxNumber?.(); } catch (err) {}
    try {
        const maxHEl = document.querySelector('[name="max_fence_height"]');
        if (maxHEl) maxFenceHeightValidation?.call(maxHEl, { target: maxHEl });
    } catch (err) {}

    var canCalculate = SlatFence.canAutoCalculateFromStep2({
        slug: fd?.slug,
        measurementEl: document.querySelector('.measurement-box-number'),
        panelCountEl: document.querySelector('[name="panel_count"]'),
        maxHeightEl: document.querySelector('[name="max_fence_height"]'),
        validatePanelCountFn: function(panelEl) {
            return SlatFenceInfill.validatePanelCountField(panelEl).valid;
        }
    });

    if (validateStep2BeforeCalculate(false) && canCalculate) {
        btnCalculate();
        $('[data-section="3"]:visible').scrollTo(100, 57);
    }
}

//----------------------------------------------------------------------------------

_doc.on('keypress', '[input-type="number"]', inputType_number_2);

function inputType_number_2(e) {
    if (e.which == 13) {
        if (_fcStep2EnterHandledSubmit) {
            e?.preventDefault();
            return;
        }
        if (step2ShouldAdvanceToNextField(this)) {
            e?.preventDefault();
            step2FocusNextEmptyFrom(this);
            return;
        }
        var _this = $(this);
        if (_this.closest('.custom-gate').length) {
            if (_this.attr('name') === 'width' && $('[name="use_std"]').is(':checked')) {
                e?.preventDefault();
                return;
            }
            fcGateModalCalculateSubmit(e);
            e?.preventDefault();
            return;
        }
        _this.closest('.fc-input-container').find('[type="button"]').trigger('click');
        e?.preventDefault();
    }
}

_doc.on('keydown', '.custom-gate [name="gate_max_fence_height"]', function(e) {
    if (e.key !== 'Enter' && e.which !== 13) {
        return;
    }
    e.preventDefault();
    fcGateModalCalculateSubmit(e);
});

//----------------------------------------------------------------------------------

_doc.on('keypress', '.no-enter', noEnter);

function noEnter(e) {
    if (e.keyCode == 13) {
        event.preventDefault();
    }
}


//----------------------------------------------------------------------------------

_doc.on('keypress', '.text-only', textOnly);

function textOnly(e) {
    var chr = String.fromCharCode(e.which);
    if ("qwertyuioplkjhgfdsazxcvbnmQWERTYUIOPLKJHGFDSAZXCVBNM- ".indexOf(chr) < 0)
    return false;
}

//----------------------------------------------------------------------------------

_doc.on('keypress', '.numeric-only', numericOnly);

function numericOnly(e) {
    var chr = String.fromCharCode(e.which);
    if ("1234567890".indexOf(chr) < 0)
    return false;
}

//----------------------------------------------------------------------------------

_doc.on('keypress', '.no-space', noSpace);

function noSpace(e) {
    if (e.keyCode == 32) {
        event.preventDefault();
    }
}

/* ----------------------------------------------------------------
    [END] KEYPRESS EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] CHANGE EVENT
    ---------------------------------------------------------------- */

// Step 2: track uncommitted edits — values persist only on Calculate or Enter-submit.
_doc.on(
    'input change',
    '[data-section="2"] [data-action="change"] .form-control, ' +
        '[data-section="2"] .fc-step2-height-slot .form-control, ' +
        '[data-section="2"] .fc-step2-height-slot .fc-max-fence-height-input, ' +
        '[data-section="2"] .fc-step2-pair-slot .form-control, ' +
        '.measurement-box-number',
    function() {
        if (typeof fcMarkStep2DomDirty === 'function') {
            fcMarkStep2DomDirty();
        }
    }
);
_doc.on(
    'change select2:select',
    '[data-section="2"] [data-action="change"] select, [data-section="2"] .fc-step2-height-slot select',
    function() {
        if (typeof fcMarkStep2DomDirty === 'function') {
            fcMarkStep2DomDirty();
        }
        var name = (this.name || '').toString();
        if (name === 'slat_gap' || name === 'slat_size') {
            return;
        }
        if (name === 'fence_height') {
            step2BarrTryAutoCalculateIfReady();
            return;
        }
        step2TryAutoCalculateAfterDropdownChange({
            scrollToStep3: false,
            showNativeTooltip: false
        });
    }
);
_doc.on('change', '[data-section="2"] [data-action="change"] input[type="radio"]', function() {
    if (typeof fcMarkStep2DomDirty === 'function') {
        fcMarkStep2DomDirty();
    }
});
_doc.on('input change', '.measurement-box-number', function() {
    try {
        measurementBoxNumber();
    } catch (eMb) {}
});

_doc.on('change', '.fc-select-option', fcSelectOption);

function fcSelectOption() {
    var _this = $(this),
        fd = getSelectedFenceData(),
        tabInfo = fd.tabInfo,
        info = fd.info,
        value = _this.val();

    _this.parent().attr('value', value);

    var modal_key = $('.fencing-container').attr('data-key');
    var leftRakedBefore = $('.left_raked-panel .fencing-panel-item-size').length;
    var rightRakedBefore = $('.right_raked-panel .fencing-panel-item-size').length;

    if (_this.attr('data-key') && _this.attr('data-key') !== "undefined") {
        modal_key = _this.attr('data-key');
    }

    FENCE.call('update_custom_fence', modal_key);

    // Gate modal: width / hinge etc. only hit `update_custom_fence` (fields merge). Also persist
    // top-level gate settings (incl. gateOnly) so Gate ONLY survives STD width changes + reload.
    if (modal_key === 'gate') {
        try { FENCE.call('update_custom_fence_gate'); } catch (eGate) {}
    }

    var rakedSide = _this.closest('.fc-form-field').attr('name');

    if (rakedSide == 'right_raked') {
        if (typeof fcFenceDiagramScrollCenter === 'function') {
            fcFenceDiagramScrollCenter('.panel-post:last', 300);
        } else {
            $('.fencing-display-result').scrollCenter('.panel-post:last', 300);
        }
    }

    if (rakedSide == 'left_raked') {
        if (typeof fcFenceDiagramScrollCenter === 'function') {
            fcFenceDiagramScrollCenter('.panel-post:first', 300);
        } else {
            $('.fencing-display-result').scrollCenter('.panel-post:first', 300);
        }
    }

    if (_this.parents('.js-fencing-modal').length
        && !fcSuppressControlModalCloseOnFcSelectChange
        && !FCModal.keepsOpenOnPick(_this[0])) {
        FCModal.close();
    }
}

//----------------------------------------------------------------------------------

_doc.on('change', '.fc-select-option', fcSelectOption_v2);

function fcSelectOption_v2() {

    // RC BUG - 061725
    // updateGateOnly(false);
    checkGateOnly();
    updateOverAllLength();

    var side = ['left_raked', 'right_raked'];

    $('.raked-panel').html('');

    FENCE.call('update_raked_panels', side);

    if (typeof fcSyncStepUpPanelsStorageFromSides === 'function') {
        try {
            fcSyncStepUpPanelsStorageFromSides();
        } catch (eSyncStep) {}
    }

    btnCalculate();

    $('[data-section="3"]').scrollTo(100, 57);
}

//----------------------------------------------------------------------------------


/* ----------------------------------------------------------------
    [END] CHANGE EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] KEYDOWN EVENT
    ---------------------------------------------------------------- */

_doc.on('keydown', '[data-section="2"] input, [data-section="2"] select', step2EnterNavigate);

/* Enter walks the Download Your Project Plans wizard the way Step 2's own Enter already does: a
   field that passes hands focus on, one that fails states why and keeps it. The check is the form's
   own jQuery Validate instance, so Enter reports exactly what Next would - same rules, same wording,
   same label in the same place - rather than a second opinion written here. preventDefault runs
   either way: the wizard sits inside #fc-planning-form, whose Done button would otherwise take an
   Enter from any field as an implicit submit and post the plan half-filled. */
function fcDownloadPlansEnterNavigate(e) {
    var code = e.keyCode || e.which;
    if (code !== 13) {
        return;
    }

    var el = e.target;
    if (!el || el.tagName === 'TEXTAREA' || el.disabled || el.readOnly) {
        return;
    }

    // Text-like fields and the State select only; the radio panes keep Enter as their own submit.
    var type = (el.type || 'text').toLowerCase();
    var isTextLike =
        el.tagName === 'INPUT' &&
        (type === 'text' || type === 'tel' || type === 'email' || type === 'number' || type === 'search' || type === '');
    if (!isTextLike && el.tagName !== 'SELECT') {
        return;
    }

    var pane = el.closest('.fc-form-plan');
    if (!pane || !$(pane).is(':visible')) {
        return;
    }

    // The address suggestions own the Enter key while their list is up.
    if (document.querySelector('.fc-address-suggest:not([hidden])')) {
        return;
    }

    e.preventDefault();

    var validator = null;
    try {
        validator = $(el).closest('form').data('validator');
    } catch (errVd) {}

    if (validator) {
        // element() renders the message itself, so a failure only has to stop here.
        if (validator.element(el) === false) {
            return;
        }
    } else if (!String(el.value != null ? el.value : '').trim()) {
        return;
    }

    var $fields = $(pane).find('input, select').filter(function() {
        var t = (this.type || 'text').toLowerCase();
        if (t === 'hidden' || t === 'button' || t === 'submit' || t === 'reset') {
            return false;
        }
        return !this.disabled && !this.readOnly && $(this).is(':visible');
    });

    var next = $fields.get($fields.index(el) + 1);
    if (!next) {
        return;
    }

    next.focus();
    if (typeof next.select === 'function' && (next.type || '').toLowerCase() !== 'number') {
        try {
            next.select();
        } catch (errSel) {}
    }
}

_doc.on('keydown', '#submit-modal input, #submit-modal select', fcDownloadPlansEnterNavigate);

/* Enter anywhere in the wizard that is not a field presses the step's own button, so a step whose
   answer is a radio still reports what is missing instead of the key doing nothing. Fields are
   handled above; a focused radio keeps the browser's own implicit submit, which runs the same
   validation. A button already marked disabled is left alone. */
function fcDownloadPlansEnterStep(e) {
    var code = e.keyCode || e.which;
    if (code !== 13) {
        return;
    }

    var $modal = $('#submit-modal:visible');
    if (!$modal.length) {
        return;
    }

    if (!e.target || $(e.target).is('input, select, textarea, button, a, [contenteditable]')) {
        return;
    }

    var $btn = $modal.find('.fc-download-footer-actions:visible .fc-btn-next').first();
    if (!$btn.length) {
        $btn = $modal.find('.fc-form-plan:visible .fc-btn-next').first();
    }
    if (!$btn.length || $btn.hasClass('disabled') || $btn.is('[disabled]')) {
        return;
    }

    e.preventDefault();
    $btn.trigger('click');
}

_doc.on('keydown', fcDownloadPlansEnterStep);

_doc.on('keydown', function(e) {
    var code = e.keyCode || e.which;
    if (code == 27) {
        FCModal.close();
        $('.fc-btn-active').removeClass('fc-btn-active');
    }
});

/* ----------------------------------------------------------------
    [END] KEYDOWN EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] KEYUP EVENT
    ---------------------------------------------------------------- */

_doc.on('keyup input change', '.has-clear .form-control', hasClear_formControl);

function hasClear_formControl() {
    var _this = $(this),
        /* A button, not the <i> this used to be: as an icon it could not be tabbed to or fired from
           the keyboard and screen readers never announced it. type="button" is load-bearing - these
           fields sit inside #fc-planning-form and a bare button would submit the step. */
        clear = fcClearButton(_this),
        shown = _this.siblings('.form-control-clear').length > 0,
        wanted = !!_this.val();

    if (shown === wanted) return;

    if (wanted) {
        _this.after(clear);
    } else {
        _this.siblings('.form-control-clear').remove();
    }
}

//----------------------------------------------------------------------------------

_doc.on('keyup input blur', '[input-type="number"]', inputType_number);

_doc.on('input blur change', '.custom-gate [name="width"]', function() {
    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    if (!fd || typeof SlatFence === 'undefined' || !SlatFence.isMainSlatSlug(fd.slug)) {
        return;
    }
    var el = this;
    var $msg = $(el).closest('.fc-input-container').find('.fc-input-msg').first();
    $msg.removeClass('fcim-show').html('');
    var wResult = SlatFence.validateGateModalCustomWidthField(el);
    if (!wResult.valid) {
        $msg.addClass('fcim-show').html(wResult.message);
    }
    SlatFence.syncGateModalCalculateButtonState();
});

function inputType_number() {
    var _this = $(this);

    if (_this.closest('.custom-gate').length && typeof SlatFence !== 'undefined') {
        var fdGate = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (fdGate && SlatFence.isMainSlatSlug(fdGate.slug) && _this.attr('name') === 'width') {
            var $wrapGate = _this.closest('.fc-input-container');
            var $msgGate = $wrapGate.find('.fc-input-msg').first();
            $msgGate.removeClass('fcim-show').html('');
            var wResult = SlatFence.validateGateModalCustomWidthField(_this[0]);
            if (!wResult.valid) {
                $msgGate.addClass('fcim-show').html(wResult.message);
            }
            SlatFence.syncGateModalCalculateButtonState();
            return;
        }
    }

    var min = parseInt(_this.attr('data-min')),
        max = parseInt(_this.attr('data-max'));

    _this.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');
    _this.closest('.fc-input-container').find('[type="button"]').removeAttr('disabled')
        .removeClass('disabled')
        .removeClass('btn-light')
        .addClass('btn-dark');

    if (_this.val() < min || _this.val() > max) {

        if (_this.val() < min) {
            var alert = ' Invalid ' + HELPER.number_format(min) + 'mm min';
        }

        if (_this.val() > max) {
            var alert = ' Invalid ' + HELPER.number_format(max) + 'mm max';
        }

        if (_this.val() == '') {
            var alert = 'Please enter the amount';
        }

        _this.closest('.fc-input-container').find('.fc-input-msg').addClass('fcim-show').html(alert);

        _this.closest('.fc-input-container').find('[type="button"]').attr('disabled', 'disabled')
            .removeClass('btn-dark')
            .addClass('btn-light disabled');

        if (alert.length) {
            _this.closest('.fc-input-container')
                .find('.fc-input-msg')
                .addClass('fcim-show')
                .html(alert);
        }
    }
}

//----------------------------------------------------------------------------------

// Slat / Slat Infill: Step 2 slat gap → segment storage + max height options (native + Select2).
_doc.on('change select2:select', '[data-section="2"] [name="slat_gap"]', slatGapStep2_change);

function slatGapStep2_change() {
    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    if (!fd || typeof SlatFence === 'undefined' || !SlatFence.isSlatLike(fd.slug)) {
        return;
    }

    var el = this;
    var val = $(el).val();

    var $msg = $(el).closest('.fc-input-container').find('.fc-input-msg').first();
    $msg.removeClass('fcim-show').html('');
    var gapResult = SlatFence.validateSlatGapField(el);
    if (!gapResult.valid) {
        $msg.addClass('fcim-show').html(gapResult.message);
        try {
            SlatFence.syncStep2MaxFenceHeightDisabledState(fd.slug);
        } catch (eOff) {}
        try {
            updateCalculateButtonByStep2Completeness();
        } catch (e3) {}
        return;
    }

    try {
        SlatFence.onStep2SlatGapChanged(fd, val);
    } catch (e2) {}

    try {
        updateCalculateButtonByStep2Completeness();
    } catch (e3) {}

    setTimeout(function() {
        try {
            step2TryAutoCalculateAfterDropdownChange({
                scrollToStep3: false,
                showNativeTooltip: false
            });
        } catch (eAc) {}
    }, 0);
}

_doc.on('change select2:select', '[data-section="2"] [name="slat_size"]', slatSizeStep2_change);

function slatSizeStep2_change() {
    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    if (!fd || typeof SlatFence === 'undefined' || !SlatFence.isSlatLike(fd.slug)) {
        return;
    }

    var el = this;
    var val = $(el).val();

    var $msg = $(el).closest('.fc-input-container').find('.fc-input-msg').first();
    $msg.removeClass('fcim-show').html('');
    var sizeResult = SlatFence.validateSlatSizeField(el);
    if (!sizeResult.valid) {
        $msg.addClass('fcim-show').html(sizeResult.message);
        try {
            SlatFence.syncStep2MaxFenceHeightDisabledState(fd.slug);
        } catch (eOff) {}
        try {
            updateCalculateButtonByStep2Completeness();
        } catch (e3) {}
        return;
    }

    try {
        SlatFence.onStep2SlatSizeChanged(fd, val);
    } catch (e2) {}

    try {
        updateCalculateButtonByStep2Completeness();
    } catch (e3) {}

    setTimeout(function() {
        try {
            step2TryAutoCalculateAfterDropdownChange({
                scrollToStep3: false,
                showNativeTooltip: false
            });
        } catch (eAc) {}
    }, 0);
}

//----------------------------------------------------------------------------------

var FC_STEP2_SLAT_SELECTS =
    '[data-section="2"] [name="slat_gap"], [data-section="2"] [name="slat_size"]';

/** Show or clear one slat select's Step 2 message from its own validator. */
function fcSyncStep2SlatSelectError(el) {
    if (!el) {
        return;
    }
    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    if (!fd || typeof SlatFence === 'undefined' || !SlatFence.isSlatLike(fd.slug)) {
        return;
    }

    var $msg = $(el).closest('.fc-input-container').find('.fc-input-msg').first();
    if (!$msg.length) {
        return;
    }

    var validator = el.name === 'slat_size' ? 'validateSlatSizeField' : 'validateSlatGapField';
    var result;
    try {
        result = SlatFence[validator](el);
    } catch (err) {
        result = { valid: !!($(el).val() || '').toString().trim() };
    }

    $msg.removeClass('fcim-show').html('');
    if (!result || !result.valid) {
        $msg.addClass('fcim-show').html(
            (result && result.message) ||
                (el.name === 'slat_size' ? 'Please select a slat size' : 'Please select a slat gap')
        );
    }
}

// Once Calculate has flagged these, the message sits over the control the user reached for. Clear
// it while they choose and put it back on close, which is also when a dropdown dismissed without a
// pick is still unanswered.
_doc.on('select2:opening focus', FC_STEP2_SLAT_SELECTS, fcStep2SlatSelectOpening);

function fcStep2SlatSelectOpening() {
    $(this).closest('.fc-input-container').find('.fc-input-msg').first().removeClass('fcim-show').html('');
}

_doc.on('select2:close blur', FC_STEP2_SLAT_SELECTS, fcStep2SlatSelectClosing);

function fcStep2SlatSelectClosing() {
    // select2:close lands before the change handler on a pick, so defer and let a real choice win.
    var el = this;
    setTimeout(function() {
        fcSyncStep2SlatSelectError(el);
    }, 0);
}

//----------------------------------------------------------------------------------

/**
 * Step 2 measurements that carry their own inline message: Fence Height (Slat / Slat Infill
 * `max_fence_height`, Barr's `fence_height`) and Overall Length, which Slat Infill labels
 * "Opening Width".
 */
var FC_STEP2_MEASURE_FIELDS =
    '[data-section="2"] [name="max_fence_height"], ' +
    '[data-section="2"] [name="fence_height"], ' +
    '.measurement-box-number';

/** Show or clear one measurement's Step 2 message from whichever rule owns that field. */
function fcSyncStep2MeasureFieldError(el) {
    if (!el || el.disabled) {
        return;
    }

    if ($(el).hasClass('measurement-box-number')) {
        // Overall Length also drives the Calculate button, so go through its own UI applier rather
        // than painting the message here and leaving the button out of step.
        if (typeof fcApplyOverallLengthValidationUi === 'function') {
            fcApplyOverallLengthValidationUi({ el: el, hideStep3: false });
        }
        return;
    }

    var $msg = $(el).closest('.fc-input-container').find('.fc-input-msg').first();
    if (!$msg.length) {
        return;
    }

    var result = { valid: true, message: '' };
    if (el.name === 'max_fence_height' && typeof SlatFence !== 'undefined') {
        try {
            result = SlatFence.validateMaxFenceHeightField(el);
        } catch (err) {
            result = { valid: !!String(el.value || '').trim(), message: 'Please enter the amount' };
        }
    } else {
        var raw = String(el.value || '').replace(/,/g, '').trim();
        var min = parseInt(el.getAttribute('data-min') || el.getAttribute('min') || '', 10);
        var max = parseInt(el.getAttribute('data-max') || el.getAttribute('max') || '', 10);
        var val = parseInt(raw, 10);
        if (!raw) {
            result = { valid: false, message: 'Please enter the amount' };
        } else if (Number.isFinite(min) && val < min) {
            result = { valid: false, message: ' Invalid ' + HELPER.number_format(min) + 'mm min' };
        } else if (Number.isFinite(max) && val > max) {
            result = { valid: false, message: ' Invalid ' + HELPER.number_format(max) + 'mm max' };
        }
    }

    $msg.removeClass('fcim-show').html('');
    if (!result || !result.valid) {
        $msg.addClass('fcim-show').html((result && result.message) || 'Invalid value');
    }
}

// Step 2 does not flag anything until Calculate is pressed, but once a message is up it sits over
// the field the user reached for, so clear it on focus and re-check on the way out.
_doc.on('focus', FC_STEP2_MEASURE_FIELDS, function() {
    $(this)
        .closest('.fc-input-container')
        .find('.fc-input-msg')
        .first()
        .removeClass('fcim-show')
        .html('');
});

_doc.on('blur', FC_STEP2_MEASURE_FIELDS, function() {
    fcSyncStep2MeasureFieldError(this);
});

// The Fence Height dropdown opens and closes without those two. select2:close lands before a pick's change, so defer.
_doc.on('select2:opening', '[data-section="2"] select[name="max_fence_height"]', function() {
    $(this).closest('.fc-input-container').find('.fc-input-msg').first().removeClass('fcim-show').html('');
});

_doc.on('select2:close', '[data-section="2"] select[name="max_fence_height"]', function() {
    var el = this;
    setTimeout(function() {
        fcSyncStep2MeasureFieldError(el);
    }, 0);
});

//----------------------------------------------------------------------------------

// Slat Fence: Max Fence Height — validate on input/blur; auto-calc on change/blur except Gate ONLY Step 2 height.
_doc.on('input blur change', '[name="max_fence_height"]', maxFenceHeightValidation);
_doc.on('input blur', '[name="gate_max_fence_height"]', gateMaxFenceHeightValidation);
// The Gate Height dropdown answers on its pick, which the drawer's select handler also saves at once.
_doc.on('change', 'select[name="gate_max_fence_height"]', gateMaxFenceHeightValidation);

function maxFenceHeightValidation(e) {
    var fd = getSelectedFenceData();
    if (!SlatFence.isSlatLike(fd?.slug)) return;

    // Use the actual field that fired the event (supports multiple sections/tabs).
    var el = e?.target || this;
    if (!el || el.name !== 'max_fence_height') return;

    if (el.disabled) {
        return;
    }

    var $wrap = $(el).closest('.fc-input-container');
    // Guard against duplicate tooltip nodes (pick first).
    var $msg = $wrap.find('.fc-input-msg').first();

    $msg.removeClass('fcim-show').html('');
    var maxHeightResult = SlatFence.validateMaxFenceHeightField(el);
    if (!maxHeightResult.valid) {
        $msg.addClass('fcim-show').html(maxHeightResult.message);
    }

    var panelCountEl = document.querySelector('[name="panel_count"]');
    var canCalculate = SlatFence.canAutoCalculateFromStep2({
        slug: fd?.slug,
        measurementEl: document.querySelector('.measurement-box-number'),
        panelCountEl: panelCountEl,
        maxHeightEl: el,
        validatePanelCountFn: function(panelEl) {
            return SlatFenceInfill.validatePanelCountField(panelEl).valid;
        }
    });

    SlatFence.syncCalculateButtonState({ canCalculate: canCalculate });

    var slatGateOnlyHeight =
        SlatFence.isMainSlatSlug(fd.slug) && SlatFence.isStep2GateOnlyActive(fd);

    // Fence Height: auto-calculate on change/blur — not while editing Gate ONLY Step 2 Gate Height.
    // A dropdown pick is calculated by the Step 2 select handler, Gate ONLY included: a pick is not half-typed.
    if (e && (e.type === 'change' || e.type === 'blur') && canCalculate && !slatGateOnlyHeight && el.tagName !== 'SELECT') {
        try {
            step2TryAutoCalculateAfterDropdownChange({
                scrollToStep3: false,
                showNativeTooltip: false
            });
        } catch (eAc) {}
    }
}

function gateMaxFenceHeightValidation(e) {
    var fd = getSelectedFenceData();
    if (!SlatFence.isMainSlatSlug(fd?.slug)) return;

    var el = e?.target || this;
    if (!el || el.name !== 'gate_max_fence_height') return;
    if (el.disabled) return;

    var $wrap = $(el).closest('.fc-input-container');
    var $msg = $wrap.find('.fc-input-msg').first();
    $msg.removeClass('fcim-show').html('');

    var maxHeightResult = SlatFence.validateMaxFenceHeightField(el);
    if (!maxHeightResult.valid) {
        $msg.addClass('fcim-show').html(maxHeightResult.message);
        try {
            SlatFence.syncGateModalCalculateButtonState();
        } catch (eBtnGh) {}
        return;
    }

    try {
        SlatFence.syncGateModalCalculateButtonState();
    } catch (eBtnGhOk) {}

    if (
        maxHeightResult.valid &&
        e &&
        (e.type === 'change' || e.type === 'blur') &&
        SlatFence.isStep2GateOnlyActive(fd)
    ) {
        try {
            SlatFence.mirrorGateModalHeightToStep2(fd);
        } catch (eMirModalH) {}
    }
}

//----------------------------------------------------------------------------------

// 'change' was never bound, so the auto-calculate below did not run and NEXT sent the previous count.
_doc.on('input blur change', '[name="panel_count"]', panelCountValidation);

function panelCountValidation(e) {
    var fd = getSelectedFenceData();
    if (!SlatFenceInfill.isPanelCountRequired(fd?.slug)) return true;

    var el = e?.target || this;
    if (!el || el.name !== 'panel_count') return true;

    var $wrap = $(el).closest('.fc-input-container');
    var $msg = $wrap.find('.fc-input-msg').first();
    $msg.removeClass('fcim-show').html('');

    var panelResult = SlatFenceInfill.validatePanelCountField(el);
    if (!panelResult.valid) {
        $msg.addClass('fcim-show').html(panelResult.message);
    }
    fcClearStep2NativeValidity(el);

    var canCalculate = SlatFence.canAutoCalculateFromStep2({
        slug: fd?.slug,
        measurementEl: document.querySelector('.measurement-box-number'),
        panelCountEl: el,
        maxHeightEl: document.querySelector('[name="max_fence_height"]'),
        validatePanelCountFn: function(panelEl) {
            return SlatFenceInfill.validatePanelCountField(panelEl).valid;
        }
    });

    SlatFence.syncCalculateButtonState({ canCalculate: canCalculate });

    // In the same tick, as Fence Height does: a tap on NEXT fires its click before a timer would run.
    if (e && e.type === 'change' && panelResult.valid && canCalculate) {
        try {
            step2TryAutoCalculateAfterDropdownChange({
                scrollToStep3: false,
                showNativeTooltip: false
            });
        } catch (eAc) {}
    }

    return panelResult.valid;
}

//----------------------------------------------------------------------------------

_doc.on('keyup', '.measurement-box-number', measurementBoxNumber);

function measurementBoxNumber() {
    var _this = $('.measurement-box-number');
    if (
        _this.prop('readonly') &&
        _this.closest('.fc-measurement-locked-gate-only').length
    ) {
        return;
    }

    if (typeof fcValidateOverallLengthMm === 'function') {
        var oalResult = fcValidateOverallLengthMm({ el: _this[0] });
        if (!oalResult.valid) {
            if (typeof fcApplyOverallLengthValidationUi === 'function') {
                fcApplyOverallLengthValidationUi({ el: _this[0], hideStep3: false });
            }
        } else {
            _this.closest('.fc-input-container').find('.fc-input-msg').removeClass('fcim-show').html('');
            try {
                updateCalculateButtonByStep2Completeness();
            } catch (eUp) {}
        }
    }

    try {
        var fd = getSelectedFenceData();
        if (fd?.slug === 'slat_fence_infill') {
            var panelCountEl = document.querySelector('[name="panel_count"]');
            if (panelCountEl) panelCountValidation({ target: panelCountEl });
        }

        var canCalculate = SlatFence.canAutoCalculateFromStep2({
            slug: fd?.slug,
            measurementEl: document.querySelector('.measurement-box-number'),
            panelCountEl: document.querySelector('[name="panel_count"]'),
            maxHeightEl: document.querySelector('[name="max_fence_height"]'),
            validatePanelCountFn: function(panelEl) {
                return SlatFenceInfill.validatePanelCountField(panelEl).valid;
            }
        });
        SlatFence.syncCalculateButtonState({ canCalculate: canCalculate });
    } catch (err) {}
}

//----------------------------------------------------------------------------------

// Slat Fence: auto-calculate when Width Dimension From changes,
// but only if Overall Length is filled and there are no validation errors.
_doc.on('change', '[name="width_dimension_from"]', widthDimensionFrom_change);

function widthDimensionFrom_change(e) {
    var fd = getSelectedFenceData();
    if (!SlatFence.isSlatLike(fd?.slug)) return;

    // Update validation state/tooltips first.
    try { measurementBoxNumber?.(); } catch (err) {}
    try {
        const maxHEl = document.querySelector('[name="max_fence_height"]');
        if (maxHEl) maxFenceHeightValidation?.call(maxHEl, { target: maxHEl });
    } catch (err) {}

    var canCalculate = SlatFence.canAutoCalculateFromStep2({
        slug: fd?.slug,
        measurementEl: document.querySelector('.measurement-box-number'),
        panelCountEl: document.querySelector('[name="panel_count"]'),
        maxHeightEl: document.querySelector('[name="max_fence_height"]'),
        validatePanelCountFn: function(panelEl) {
            return SlatFenceInfill.validatePanelCountField(panelEl).valid;
        }
    });

    if (canCalculate) {
        btnCalculate();
    }
}

/**
 * Barr Step 2: run Calculate when fence height and overall length are both set (no button click).
 */
function step2BarrTryAutoCalculateIfReady() {
    var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    if (!fd || typeof normalizeFenceStyleSlug !== 'function') {
        return;
    }
    if (normalizeFenceStyleSlug(fd.slug) !== 'barr') {
        return;
    }

    var section = document.querySelector('.js-fc-form-step[data-section="2"]');
    if (!section || !$(section).is(':visible')) {
        return;
    }

    var fh = section.querySelector('[name="fence_height"]');
    if (!fh || !String(fh.value || '').trim()) {
        return;
    }

    plannerTryAutoCalculateIfStep2Complete({
        scrollToStep3: false,
        showNativeTooltip: false
    });
}

_doc.on('change select2:select', '[data-section="2"] [name="fence_height"]', function() {
    if (typeof fcMarkStep2DomDirty === 'function') {
        fcMarkStep2DomDirty();
    }
    step2BarrTryAutoCalculateIfReady();
});

_doc.on('change', '.js-fc-form-step[data-section="2"] .measurement-box-number', function() {
    var fdChg = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
    var skipOalGoCustom =
        fdChg &&
        typeof SlatFence !== 'undefined' &&
        SlatFence.isStep2GateOnlyCustomGate(fdChg);
    if (!skipOalGoCustom) {
        try {
            updateOverAllLength();
        } catch (eOal) {}
    }
    step2BarrTryAutoCalculateIfReady();
});

/* ----------------------------------------------------------------
    [END] KEYUP EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] CHANGE EVENT
    ---------------------------------------------------------------- */

_doc.on('change', '.fencing-input-range input', fencingInputRange_input);

function fencingInputRange_input() {
    var _this = $(this),
        val = _this.val(),
        modal_key = $('.fencing-container').attr('data-key');

    var fd = getSelectedFenceData();

    _this.closest('.fencing-input-range').find('.fir-info span').text( val );

    if( modal_key == 'edit_spacing' ) {
        // Glass pool: this slider is Max Panel Spacing, a CAP - the gap the fence is actually
        // built to comes out of the solver and is usually smaller (2000mm at 50 builds 33.3mm).
        // Previewing the raw slider value slid every strip on a drag that changed nothing in the
        // result. The strips are set from the solved gap by fcApplyGlassPoolPanelSpacingWidths
        // on the render that follows, so for glass they only move when the answer moves. Tubular
        // styles space their posts at exactly this value, so their preview is accurate - keep it.
        if (!fd || !fd.data || fd.data.panel_group !== 'a') {
            var width = val/10;
            $('.fencing-panel-spacing-number').css({'width': width});
        }
    }

    if( modal_key == 'panel_options_custom' ) {

        var data = {
            'action': 'get-size',
            'name': fd.slug,
            'key': 'width',
            'value': val
        }

        $.ajax({
            url: 'ajax',
            type: "POST",
            data: data,
            headers: {},
            success: function(response) {
                try {
                    var info = JSON.parse(response);
                     _this.closest('.fencing-input-range').find('.fir-info-sub span').text(info.weight);
                } catch (err) {

                }
            }
        });

    }

}

//----------------------------------------------------------------------------------

_doc.on('change', '.fc-form-field select', fcFormField_select);

function fcFormField_select() {
    // Slat's cuts dropdown stores itself with no redraw (SlatFence.pickPostCuts()): this one would redraw the section.
    if ($(this).hasClass('fc-post-cuts')) {
        return;
    }
    var modal_key = $('.fencing-container').attr('data-key');
    FENCE.call('update_custom_fence', modal_key);
}

/* ----------------------------------------------------------------
    [END] CHANGE EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] RESIZE EVENT
    ---------------------------------------------------------------- */

// Initiate tab container scroll on window resize
_win.on('resize', function() {
    HELPER.tabContainerScroll();
});

//----------------------------------------------------------------------------------


// Tracks whether the spy is currently stuck. .sticky-roll used to be removed and re-added on
// every scroll tick, which restarts the CSS transitions the strip changes form with — they never
// got past their first frame, so sticking read as a cut. The class is toggled on state change
// only now; width and top still refresh every tick, since neither is transitioned.
var _fcStickyRollOn = false;
var _fcStickyReleaseTimer = null;

_win.on('scroll resize', function() {
    var spy = $('[data-spy="scroll"]'),
        target = spy.attr('data-target'),
        offset = spy.attr('data-offset'),
        screen = parseInt(spy.attr('data-screen')),
        $target = $(target);

    if (!spy.length || !target || !$target.length) {
        return;
    }

    var stick = $('body').innerWidth() >= screen && $(window).scrollTop() > $target.offset().top;

    if (stick) {
        // A release still pending means the strip is mid-transition back to its full height, so the
        // placeholder it already holds is the measurement to keep — taking a fresh one here reads
        // the strip part-grown and reserves a few px short, which is the jump this exists to stop.
        var releasing = _fcStickyReleaseTimer !== null;

        if (releasing) {
            clearTimeout(_fcStickyReleaseTimer);
            _fcStickyReleaseTimer = null;
        }

        // Measured while the strip is still in flow: position:fixed empties its container, and
        // without a placeholder everything below jumped up by the strip's own height the moment
        // it stuck. Only a spy that asks for it gets one — the plan page's Stock & Delivery panel
        // is a flex column beside the cart, where reserving would stretch the column instead.
        if (!_fcStickyRollOn && !releasing && spy.is('[data-sticky-reserve]')) {
            $target.css('min-height', spy.outerHeight());
        }
        spy.addClass('sticky-roll').css({ 'width': $target.width(), 'top': offset });
    } else if (_fcStickyRollOn) {
        spy.removeClass('sticky-roll').css({ 'width': '', 'top': '' });
        // The placeholder outlives the class by the length of the strip's transition. Back in flow
        // the strip is still at its compact height and eases up to its full one, so releasing on
        // the first frame would let the page below ride that 17px down with it — the jump the
        // placeholder is there to prevent, just slower.
        _fcStickyReleaseTimer = setTimeout(function() {
            _fcStickyReleaseTimer = null;
            $target.css('min-height', '');
        }, 260);
    }

    _fcStickyRollOn = stick;

});

_win.on('scroll', setAnimation);
function setAnimation() {

    $('[animation-type]').each(function(i, el) {

        var h = $(window).outerHeight(),
            target = $(el).offset().top,
            st = $(window).scrollTop() + h,
            type = $(el).attr('animation-type');

            if( target <= st ) {
                $(el).addClass(type);
            }

    });

}

/* ----------------------------------------------------------------
    [END] RESIZE EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] MOUSEDOWN EVENT
    ---------------------------------------------------------------- */

// https://stackoverflow.com/questions/19743228/scroll-the-page-on-drag-with-jquery
var cursordown = false;
var cursorypos = 0;
var cursorxpos = 0;
var _fcFenceDiagramScroll$ = null;

function fcFenceDiagramDragStart($scroll, e) {
    cursordown = true;
    _fcFenceDiagramScroll$ = $scroll;
    cursorxpos = $scroll.scrollLeft() + e.clientX;
    cursorypos = $scroll.scrollTop() + e.clientY;
}

function fcFenceDiagramDragEnd() {
    cursordown = false;
    _fcFenceDiagramScroll$ = null;
}

// Delegated: the project plan draws its sections' strips after this file has run, so a direct bind never reached them.
_doc.on('mousedown', '.fc-project-plan-hscroll, .fencing-display-result', function(e) {
    var $scroll = $(this);
    if ($scroll.hasClass('fencing-display-result') && $scroll.children('.fc-project-plan-hscroll').length) {
        return;
    }
    fcFenceDiagramDragStart($scroll, e);
}).on('mouseup mouseleave', '.fc-project-plan-hscroll, .fencing-display-result', fcFenceDiagramDragEnd);

$(document).on('mousemove', function(e) {
    if (!cursordown || !_fcFenceDiagramScroll$ || !_fcFenceDiagramScroll$.length) {
        return;
    }
    try {
        _fcFenceDiagramScroll$.scrollLeft(cursorxpos - e.clientX);
    } catch (err) {}
    try {
        _fcFenceDiagramScroll$.scrollTop(cursorypos - e.clientY);
    } catch (err2) {}
});

/* ----------------------------------------------------------------
    [END] MOUSEDOWN EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] MOUSEUP / TOUCH[END] EVENT
    ---------------------------------------------------------------- */

_doc.on('mouseup touchend', '.fc-project-plan-hscroll, .fencing-display-result', mu_fencingDisplayResult);

function mu_fencingDisplayResult(e) {
    var _this = $(this);
    _this.removeClass('grabbing');
    setTimeout(function() {
        _this.removeClass('grabbing is-grabbing');
    }, 200);

}

// A drag that left its strip is released outside it, out of reach of the handler above, which kept the grabbing cursor
// until the next press. 200ms: after md_fencingDisplayResult's own timer.
_doc.on('mouseup', function(e) {
    if ($(e.target).closest('.fc-project-plan-hscroll, .fencing-display-result').length) {
        return;
    }
    setTimeout(function() {
        $('.fc-project-plan-hscroll, .fencing-display-result').removeClass('grabbing is-grabbing');
    }, 200);
});

//----------------------------------------------------------------------------------

_doc.on('mousedown touchstart', '.fc-project-plan-hscroll, .fencing-display-result', md_fencingDisplayResult);

function md_fencingDisplayResult() {
    var _this = $(this);
    if (_this.hasClass('fencing-display-result') && _this.children('.fc-project-plan-hscroll').length) {
        return;
    }
    _this.addClass('is-grabbing');
    setTimeout(function() {
        if (!$('.fencing-modal').is(':visible')) {
            _this.addClass('grabbing').removeClass('is-grabbing');
        }
    }, 200);
}

/* ----------------------------------------------------------------
    [END] MOUSEUP / TOUCH[END] EVENT
    ---------------------------------------------------------------- */


/* ----------------------------------------------------------------
    [START] TIMEOUT
    ---------------------------------------------------------------- */

setTimeout(function() {
    loadClearForm();
}, 200);

//----------------------------------------------------------------------------------


/* ----------------------------------------------------------------
    [START] VALIDATE
    ---------------------------------------------------------------- */
// https://jqueryvalidation.org/validate/

$("#fc-planning-form").validate({
    // Step 2 + planner measurements use `.fc-input-msg` — not jQuery Validate labels.
    ignore:
        ':hidden, .measurement-box-number, [name="max_fence_height"], [name="panel_count"], [data-section="2"] input, [data-section="2"] select, [data-section="2"] textarea',
    rules: {
        email: {
            required: true,
            email: true
        },
        /* Anything Else is one question answered by either a tile or NIL, so the rule hangs off NIL
           and asks whether anything at all is chosen. */
        nothing_extra: {
            required: function() {
                return $('#submit-modal .fc-other-products input[name="extra[]"]:checked').length === 0;
            }
        },
    },
    messages: {
        timeframe: "Please select an option.",
        nothing_extra: "Please choose at least one option.",
    },
    /* A radio group has no single field to hang a message off, and jQuery Validate's default drops
       the label inside the first option - where the row's own flex rules stretch it into a red slab
       across the hint above. On the group box instead, where it straddles the top-right corner the
       way it does on a text field. Everything else keeps the default placement. */
    errorPlacement: function(error, element) {
        var $extras = element.closest('.fc-other-products');
        if ($extras.length) {
            error.appendTo($extras);
            return;
        }

        var type = (element.attr('type') || '').toLowerCase();
        if (type === 'radio' || type === 'checkbox') {
            // div only: pane 4 wraps each checkbox in a <label class="fc-form-check">, which is an
            // item and not a group, and appending there would bury the message inside one option.
            var $group = element.closest('div.fc-form-check');
            if ($group.length) {
                error.appendTo($group);
                return;
            }
        }
        error.insertAfter(element);
    },
    submitHandler: function(form) {
        var tab = $('#submit-modal .fc-form-plan:visible').attr('data-formtab'),
            move = $('#submit-modal .fc-download-footer-actions:visible').find('.fc-btn-next').attr('data-move');
        if (!move) {
            move = $('#submit-modal .fc-form-plan:visible').find('.fc-btn-next').attr('data-move');
        }
        history.pushState({}, '', `?tab=${HELPER.getSearchParams('tab')}&form=${move}`);

        if (tab == 4) {
            FCModal.close('#submit-modal');
            $('.fc-loader-overlay').show();
            if (typeof fcSetPlannerSubmitLoaderMessage === 'function') {
                fcSetPlannerSubmitLoaderMessage();
            }
            var submitStatus =
                typeof fcPlannerHasQuoteId === 'function' && fcPlannerHasQuoteId() ? 'update' : 'new';
            res = submit_fence_planner(submitStatus, { triggerEarlyWebhook: true });
        } else {
            $('#submit-modal .fc-form-plan').hide();
            $('#submit-modal .fc-download-footer-actions').hide();
            $('#submit-modal [data-formtab="' + move + '"]').show();
        }
    }
});

/* One message per failure mode: the static string could not tell the customer whether they had
   typed four digits, a landline or 0400 000 000. jQuery Validate calls the message argument with
   (param, element) when it is a function, so it re-reads the field and reports the actual reason. */
$.validator.addMethod(
    'phone-format',
    function(value, element) {
        return this.optional(element) || HELPER.validateAustralianMobile(value).valid;
    },
    function(params, element) {
        return HELPER.validateAustralianMobile($(element).val()).message;
    }
);

/* The field is digits-only on keypress, so the 0412 345 678 spacing has to be put in for the
   customer. The caret is restored by digit offset, not string offset - by character it slips a
   place every time an edit crosses one of the inserted spaces. */
_doc.on('input', '.input-mobile', fcFormatMobileInput);

// The project-plan form renders its value straight from the row, which is stored unspaced.
$(function() {
    $('.input-mobile').each(function() {
        if (this.value) {
            this.value = HELPER.formatAustralianMobileInput(this.value);
        }
    });
});

function fcFormatMobileInput() {
    var el = this,
        before = el.value,
        formatted = HELPER.formatAustralianMobileInput(before);

    if (formatted === before) {
        return;
    }

    var caret = el.selectionStart === null ? before.length : el.selectionStart,
        digitsBefore = before.slice(0, caret).replace(/[^0-9]/g, '').length,
        pos = 0,
        seen = 0;

    el.value = formatted;

    while (pos < formatted.length && seen < digitsBefore) {
        if (formatted.charAt(pos) >= '0' && formatted.charAt(pos) <= '9') {
            seen++;
        }
        pos++;
    }

    try {
        el.setSelectionRange(pos, pos);
    } catch (err) {}
}


// $('.input-mobile').inputmask('9999 999 999');

/* ----------------------------------------------------------------
    [END] [START] VALIDATE
    ---------------------------------------------------------------- */
