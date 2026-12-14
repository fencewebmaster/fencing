SlatFence = {

    /**
     * Fallback when fence.pack_qty is missing in fc_data (e.g. stale cache). Prefer PHP `pack_qty` in 4-SLAT / 5-SLAT-INFILL.
     */
    settings: {
        pack_qty_defaults: {
            'slat_spacer+5': 50,
            'slat_spacer+9': 50,
            'slat_spacer+12': 50,
            'slat_spacer+15': 50,
            'slat_spacer+20': 50,
            'slat_spacer+30': 50,
            /** QuickScreen screws, every Slat and Slat Infill job: QS-SCREWS-50PK. */
            'slat_gate+qsg_screws': 50,
            /** XPL-EP-*-2PK — pieces per retail pack (used for slat infill end-cap packs vs rail qty). */
            'sfs+end_caps': 2,
        },
        slat: {
            gate: 975 + 50 + 20 + 20,
            gate_space_left: 20,
            gate_space_right: 20,
            post: 50,
            minOnGate: 975 + 50 + 20 + 20 + 50, // 1115
            maxOnGate: 1165,
            minPanelWidthOnGate: 86,
            gate_post_gaps: 50 + 20 + 20,
            gate_posts_gaps: 50 + 20 + 20 + 50,
            // A double gate's latch gap moves to where its two leaves meet.
            gate_meeting_gap: 20,
            // Longest section: the 90 m the Step 2 guide states, which the box never enforced.
            maxOverall: 90000,
        }
    },

    /**
     * Slat / Slat Infill fence height ↔ row count (65mm reference table, rows 5–40).
     * Height (mm) for N rows: N × (slatMm + gapMm) − gapMm + endAllowanceMm
     * Row count from height: floor((heightMm + gapMm − endAllowanceMm) / (slatMm + gapMm))
     */
    slatHeightRowConfig: {
        minRows: 5,
        maxRows: 40,
        endAllowanceMm: 3,
        /** The number boxes' bounds (mm), Fence Height's and Gate Height's. A dropdown offers its whole list. */
        minHeightMm: 199,
        // GO's tallest screen. The 2,400 cap (Nov 2026) came off on request: where heights are listed, the list is the limit.
        maxHeightMm: 5800
    },

    //----------------------------------------------------------------------------------

    init: function(func, a, b, c, d, e, f) {
        HELPER.call_fence_func(this, func, a, b, c, d, e, f);
    },

    //----------------------------------------------------------------------------------

    test: function() {
        console.log('SLAT FENCE:', 'SlatFence.test()');
    },

    //----------------------------------------------------------------------------------

    getSetting: function(fence, key) {
        var f = fence === 'slat_fence' ? 'slat' : fence;
        return this.settings?.[f]?.[key];
    },

    //----------------------------------------------------------------------------------

    // A style's own Overall Length maximum (settings maxOverall), which outranks the planner-wide one. NaN = it has none.
    getOverallMaxMm: function(slug) {
        var own = this.getSetting(slug, 'maxOverall');
        if (own === undefined && typeof SlatFenceInfill !== 'undefined') {
            own = SlatFenceInfill.getSetting(slug, 'maxOverall');
        }
        return parseInt(own, 10);
    },

    //----------------------------------------------------------------------------------

    /** Main Slat style (not infill); `slat_fence` is legacy slug. */
    isMainSlatSlug: function(slug) {
        return slug === 'slat' || slug === 'slat_fence';
    },

    /**
     * Fence config `hide_post_value` (see writable/fences/*.php): omit post width on spacing + Centers UI.
     */
    shouldHidePostValue: function(slugOrInfo) {
        var slug =
            slugOrInfo && typeof slugOrInfo === 'object'
                ? slugOrInfo.slug || slugOrInfo.fence || slugOrInfo.style || ''
                : String(slugOrInfo || '');
        if (!slug && typeof getSelectedFenceData === 'function') {
            try {
                slug = getSelectedFenceData().slug || '';
            } catch (e) {}
        }
        var canon =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(slug)
                : String(slug);
        if (typeof fc_data === 'undefined') {
            return false;
        }
        var meta = fc_data[canon] || fc_data[slug] || null;
        return !!(meta && meta.hide_post_value);
    },

    /** Step 3 / project plan: no-post ends show (0), not default post width (50). */
    syncSlatNoPostSpacingLabels: function(scope) {
        var root = scope && scope.querySelectorAll ? scope : document;
        root.querySelectorAll('.fencing-panel-spacing-number.no-post > span:first-child').forEach(function(span) {
            span.textContent = '(0)';
        });
    },

    /**
     * Mirror no-post spacing label onto first/last panel Centers post markers (planner group b).
     */
    syncSlatNoPostEndCenterMarkers: function(scope) {
        var root = scope && scope.querySelectorAll ? scope : document;
        var $root = $(root);
        var $firstSpacing = $root.find('.fencing-panel-spacing-number').first();
        if ($firstSpacing.hasClass('no-post')) {
            var leftLbl = $firstSpacing.find('> span:first-child').text();
            var $firstPanel = $root.find('.fencing-panel-item.first-item').first();
            if (!$firstPanel.length) {
                $firstPanel = $root.find('.fencing-panel-item:not(.fencing-raked-panel)').first();
            }
            if ($firstPanel.length && leftLbl) {
                $firstPanel.find('.fc-start-c-p').text(leftLbl);
            }
            if (
                $firstPanel.length &&
                typeof ProjectPlan !== 'undefined' &&
                ProjectPlan.fixCentersWidthWithoutEndPost
            ) {
                ProjectPlan.fixCentersWidthWithoutEndPost($firstPanel);
            }
        }
        var $lastSpacing = $root.find('.fencing-panel-spacing-number').last();
        if ($lastSpacing.hasClass('no-post')) {
            var rightLbl = $lastSpacing.find('> span:first-child').text();
            var $lastPanel = $root.find('.fencing-panel-item.last-item').first();
            if (!$lastPanel.length) {
                $lastPanel = $root.find('.fencing-panel-item:not(.fencing-raked-panel)').last();
            }
            if ($lastPanel.length && rightLbl) {
                $lastPanel.find('.fc-end-c-p').text(rightLbl);
            }
            if (
                $lastPanel.length &&
                typeof ProjectPlan !== 'undefined' &&
                ProjectPlan.fixCentersWidthWithoutEndPost
            ) {
                ProjectPlan.fixCentersWidthWithoutEndPost($lastPanel);
            }
        }

        // Most callers reach this without fcSyncPlannerStep3PanelEnds, so parens land here too.
        if (typeof fcApplyEndLabelParens === 'function') {
            fcApplyEndLabelParens($root);
        }

        // The ends are marked by now: the gate's caption and Centres figure leave out a post that is not there.
        var self = this;
        root.querySelectorAll('.fencing-panel-gate').forEach(function(gateEl) {
            self.syncGateMeasure(gateEl);
        });
    },

    //----------------------------------------------------------------------------------

    /** Tag each section end set to the 135° turn; its post keeps the footing it is drawn with. */
    applySlatEndTurnTags: function($sectionRoot, controls, info) {
        if (!$sectionRoot || !$sectionRoot.length || !this.isMainSlatSlug(info?.slug)) {
            return;
        }
        $sectionRoot.find('.fc-post-turn-tag').remove();
        $sectionRoot.find('.panel-post.fc-post-turn').removeClass('fc-post-turn');
        this.slatEndTurnSides(controls).forEach(function(side) {
            $sectionRoot.find('.panel-post[data-key="' + side + '_side"]').first()
                .addClass('fc-post-turn')
                .append('<span class="fc-post-turn-tag" aria-hidden="true">135°</span>');
        });
    },

    /**
     * Older quotes saved "135 Degree Angle" as a post's footing. Under a definition with the Corner field that reads as
     * the default footing plus a 135° turn at that end (a middle post cannot turn). Returns the segment, or null if unchanged.
     */
    migrateLegacyTurnSegment: function(segment) {
        var def = typeof fc_data !== 'undefined' ? fc_data.slat : null;
        var hasCorner = (def?.settings?.left_side?.fields || []).some(function(field) {
            return field?.slug === 'post_angle';
        });
        var turnSlug = this.slatTurnSlug;
        if (!hasCorner || !turnSlug || !Array.isArray(segment)) {
            return null;
        }
        var footing = (def.settings.post_options?.fields?.[0]?.options || []).find(function(opt) {
            return opt?.default;
        })?.slug || 'opt-1';
        var changed = false;
        segment.forEach(function(row) {
            var settings = Array.isArray(row?.settings) ? row.settings : [];
            var post = settings.find(function(item) {
                return item?.key === 'post_option' && item.val === 'opt-5';
            });
            if (!post || !['post_options', 'left_side', 'right_side'].includes(row.control_key)) {
                return;
            }
            post.val = footing;
            changed = true;
            if (row.control_key === 'post_options') {
                return;
            }
            var angle = settings.find(function(item) {
                return item?.key === 'post_angle';
            });
            if (angle) {
                angle.val = turnSlug;
            } else {
                settings.push({ key: 'post_angle', val: turnSlug, tag: 'div', type: 'image_option' });
            }
        });
        return changed ? segment : null;
    },

    /** True when section `tab` is Slat and ends on its own post that turns 135°, so the next section starts from that post. */
    slatSectionEndsOnTurnPost: function(tab) {
        try {
            var row0 = JSON.parse(localStorage.getItem('custom_fence-' + tab) || '[]')[0];
            if (!row0 || !this.isMainSlatSlug(normalizeFenceStyleSlug(row0.fence || row0.style || ''))) {
                return false;
            }
            var controls = readCustomFenceSegment(tab, 'slat');
            var right = controls.find(function(row) {
                return row?.control_key === 'right_side';
            });
            var hasPost = !(right?.settings || []).some(function(item) {
                return item?.key === 'right_option' && String(item.val || '').includes('no-post');
            });
            return hasPost && this.slatEndTurnSides(controls).includes('right');
        } catch (e) {
            return false;
        }
    },

    /** A new section that follows a Slat section's 135° turn post shares it, so it starts with No Post (as Perforated corners do). */
    set_cutom_fence_data: function(opts) {
        var healed = this.healSharedTurnPost();
        // Read before the shared seed runs: it stamps this style's calculate value, which marks the section as not new.
        var tab = this.sharedTurnPostTab();
        FENCE.set_cutom_fence_data(opts);
        if (tab !== null) {
            this.seedSharedTurnPost(tab);
        } else if (healed) {
            this.afterSharedTurnHealed();
        }
    },

    /** The selected section if it is new to Slat, follows a Slat section's turn post and has no left side picked; else null. */
    sharedTurnPostTab: function() {
        try {
            var fd = getSelectedFenceData();
            var tab = parseInt(fd.tab, 10);
            if (!this.isMainSlatSlug(fd.slug) || !(tab > 0)) {
                return null;
            }
            // Calculated as Slat already: a saved or reloaded section keeps the ends it was quoted with.
            var calculated = fd.tabInfo?.[0]?.calculateValueByStyle?.slat;
            if (calculated !== undefined && calculated !== null && calculated !== '') {
                return null;
            }
            var picked = (fd.info || []).some(function(row) {
                return row?.control_key === 'left_side';
            });
            return !picked && this.slatSectionEndsOnTurnPost(tab - 1) ? tab : null;
        } catch (e) {
            return null;
        }
    },

    /** Store the row the Edit Left Side drawer writes for No Post, redraw, and tell the customer why. */
    seedSharedTurnPost: function(tab) {
        try {
            var segment = readCustomFenceSegment(tab, 'slat');
            var postRow = segment.find(function(row) {
                return row?.control_key === 'post_options';
            });
            var postOpt = postRow?.settings?.find(function(item) {
                return item?.key === 'post_option';
            })?.val || 'opt-1';

            // sharedTurn marks it as ours: the drawer rewrites the row without it, so a customer's own No Post is never undone.
            segment.push({
                id: 'slat',
                control_key: 'left_side',
                sharedTurn: true,
                settings: [
                    { key: 'left_option', val: 'no-post', tag: 'div', type: 'range_option' },
                    { key: 'post_option', val: postOpt, tag: 'div', type: 'image_option' },
                    { key: 'post_angle', val: 'straight', tag: 'div', type: 'image_option' }
                ]
            });
            localStorage.setItem('custom_fence-' + tab + '-slat', JSON.stringify(segment));

            FENCE.call('update_custom_fence_tab');

            if (typeof popupToast === 'function') {
                popupToast(
                    '135° turn',
                    '<b>Section ' + (tab + 1) + '</b> starts with <b>No Post</b>: it fixes to the 135° turn post at the end of Section ' +
                        tab + '. If this run stands on its own, choose <b>Yes Post</b> under <b>Edit Left Side</b>.',
                    'TURN'
                );
            }
        } catch (e) {}
    },

    /** The section before no longer ends on a turn post: drop the seeded No Post, so this section has its post back. */
    healSharedTurnPost: function() {
        try {
            var fd = getSelectedFenceData();
            var tab = parseInt(fd.tab, 10);
            if (!this.isMainSlatSlug(fd.slug) || !Number.isFinite(tab)) {
                return false;
            }
            var segment = readCustomFenceSegment(tab, 'slat');
            var seeded = segment.some(function(row) {
                return row?.control_key === 'left_side' && row.sharedTurn === true;
            });
            if (!seeded || (tab > 0 && this.slatSectionEndsOnTurnPost(tab - 1))) {
                return false;
            }
            localStorage.setItem('custom_fence-' + tab + '-slat', JSON.stringify(segment.filter(function(row) {
                return row?.control_key !== 'left_side';
            })));
            return true;
        } catch (e) {
            return false;
        }
    },

    /** The steps fcSelectPost runs when a customer changes a post end, then say why the post came back. */
    afterSharedTurnHealed: function() {
        try {
            var tab = parseInt(getSelectedFenceData().tab, 10);
            FENCE.call('updateOverallPosts');
            updateOverAllLength({ removePost: 1 });
            var fd = getSelectedFenceData();
            if (FENCE.isGateMinOalStyle(fd.slug)) {
                FENCE.syncGateOverallOnPostChange(fd, { persist: true });
            }
            btnCalculate();

            if (typeof popupToast === 'function') {
                popupToast(
                    '135° turn',
                    '<b>Section ' + (tab + 1) + '</b> starts with a post again: the section before it no longer ends on a 135° turn post.',
                    'TURN'
                );
            }
        } catch (e) {}
    },

    /** Centers label: `panelW` or `panelW + postW` depending on config. */
    formatPanelSizeCenterW: function(panelSizeMm, centerPointMm, slug) {
        var panel = parseInt(panelSizeMm, 10);
        if (!Number.isFinite(panel)) {
            panel = 0;
        }
        if (this.shouldHidePostValue(slug)) {
            return panel + 'W';
        }
        var cp = parseInt(centerPointMm, 10);
        if (!Number.isFinite(cp)) {
            cp = 0;
        }
        return panel + cp + 'W';
    },

    //----------------------------------------------------------------------------------

    isSlatLike: function(slug) {
        return slug === 'slat' || slug === 'slat_fence' || slug === 'slat_fence_infill';
    },

    /**
     * Slat main planner with Gate only (no fence panels) — BOM should follow slat-gates / products-slat-gate.csv.
     */
    isSlatGateOnly: function(context) {
        if (!this.isSlatLike(context?.tabInfo?.[0]?.fence)) {
            return false;
        }
        if (context?.tabInfo?.[0]?.fence === 'slat_fence_infill') {
            return false;
        }
        var gItem = (context?.fenceInfo || []).find(function(it) {
            return it?.control_key === 'gate';
        });
        return !!(gItem?.settings?.gateOnly);
    },

    /**
     * Main Slat planner: gate is shown without fence panels — posts/display use Gate Height, not Step 2 Fence Height.
     */
    isSlatGateOnlyPlanner: function(context, calc, info, containerEl) {
        if (!this.isMainSlatSlug(info?.slug || context?.tabInfo?.[0]?.fence || '')) {
            return false;
        }
        if (this.isSlatGateOnly(context)) {
            return true;
        }
        if (containerEl && containerEl.querySelector) {
            if (
                containerEl.querySelector('.fencing-panel-gate') &&
                !containerEl.querySelector(
                    '.fencing-panel-item:not(.fencing-panel-gate), .short-panel-item:not(.fencing-panel-gate)'
                )
            ) {
                return true;
            }
        }
        if (calc) {
            var fencePanelCount =
                (parseInt(calc?.long_panel?.count, 10) || 0) +
                (parseInt(calc?.short_panel?.count, 10) || 0) +
                (parseInt(calc?.even_panel?.count, 10) || 0) +
                (parseInt(calc?.full_panel?.count, 10) || 0);
            if ((parseInt(calc?.gate?.count, 10) || 0) > 0 && fencePanelCount < 1) {
                return true;
            }
        }
        return false;
    },

    isGateOnlyPlaceholderMm: function(val) {
        var n = parseInt(String(val != null ? val : '').replace(/,/g, ''), 10);
        return n === 9999;
    },

    /** Main Slat: Step 2 Gate ONLY is active (segment + tab storage). */
    isStep2GateOnlyActive: function(fd) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return false;
        }
        if (typeof fcIsPlannerGateOnlyActive === 'function') {
            return fcIsPlannerGateOnlyActive(fd);
        }
        return this.isSlatGateOnly(fd);
    },

    /** Main Slat: keep Add Gate + Gate Options enabled (default planner flow). */
    syncSlatGateAddAndOptionsEnabled: function(fd) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return;
        }
        var btnSel =
            typeof FENCES !== 'undefined' && FENCES.el && FENCES.el.btnGate
                ? FENCES.el.btnGate
                : '#btn-gate';
        $(btnSel)
            .add(
                $(
                    '.fencing-panel-controls .fencing-btn-modal[data-key="gate"], .fencing-panel-gate .fencing-btn-modal[data-key="gate"]'
                )
            )
            .prop('disabled', false)
            .removeAttr('aria-disabled')
            .removeClass('fc-slat-gate-requires-gate-only');
    },

    getStep2HeightFieldLabel: function(gateOnly) {
        return gateOnly ? 'Gate Height' : 'Fence Height';
    },

    /**
     * Gate ONLY on Step 2: treat max_fence_height as Gate Height and keep modal Gate Height.
     */
    syncStep2GateOnlyHeightMode: function(fd) {
        fd =
            fd ||
            (typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null);
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return;
        }

        var gateOnly = this.isStep2GateOnlyActive(fd);
        var el = this.getStep2MaxFenceHeightEl();
        var $wrap = el ? $(el).closest('.fc-step2-max-height-input, .fc-input-container') : $();
        var $label = $wrap.find('.fw-bold').first();

        if (gateOnly) {
            $wrap.addClass('fc-step2-height--gate-only');
            if ($label.length) {
                $label.text(this.getStep2HeightFieldLabel(true));
            }
            // The number box clears a height out of its range; the dropdown's list is the gate's too, so it keeps its pick.
            this.refreshMaxFenceHeightSelect({ resetHeightIfInvalid: !!el && el.tagName === 'INPUT' });
            var committed = this.getCommittedGateMaxFenceHeightMm(fd);
            if (el && committed && !(el.value || '').toString().trim()) {
                this.applyMaxFenceHeightValue(el, committed);
            }
            if (el && (el.value || '').toString().trim()) {
                this.syncStep2HeightToGateFields(fd);
                this.mirrorStep2HeightToGateModalInput();
            }
        } else {
            $wrap.removeClass('fc-step2-height--gate-only');
            if ($label.length) {
                $label.text(this.getStep2HeightFieldLabel(false));
            }
            this.refreshMaxFenceHeightSelect({ resetHeightIfInvalid: false });
        }
    },

    getCommittedGateMaxFenceHeightMm: function(fd) {
        var gateRow = (fd?.info || []).find(function(item) {
            return item && item.control_key === 'gate';
        });
        var fields = gateRow?.settings?.fields || [];
        for (var i = 0; i < fields.length; i++) {
            if (fields[i]?.key === 'gate_max_fence_height') {
                var n = parseInt(String(fields[i].val || '').replace(/,/g, ''), 10);
                if (Number.isFinite(n) && n > 0) {
                    return n;
                }
            }
        }
        return null;
    },

    //----------------------------------------------------------------------------------
    // Post Length (Post Options drawer): the stock post a section's posts come from, and whether one is cut into several.

    /** The post rule the cart bills by (FenceCatalogService::slatPostStockRule()); null on a page without it. */
    slatPostStockRule: function() {
        var rule = typeof fc_data !== 'undefined' && fc_data ? fc_data.slat?.post_stock : null;
        return rule && Array.isArray(rule.stocks) && rule.stocks.length && Array.isArray(rule.cuts) ? rule : null;
    },

    /** Whether this site offers the Cut posts on site switch (Fence Styles, Post Length); unset, every post is whole. */
    slatPostCutOffered: function() {
        return this.slatPostStockRule()?.cut_offered === true;
    },

    /** What a footing puts in the ground at a post height (mm): nothing for Base Plated and Wall Fix. */
    slatPostInGroundMm: function(postOption, heightMm) {
        var footing = (String(postOption || '').match(/^opt-\d+/) || [''])[0],
            rows = this.slatPostStockRule()?.in_ground?.[footing] || [];
        for (var i = 0; i < rows.length; i++) {
            if (rows[i][0] === null || heightMm <= rows[i][0]) {
                return rows[i][1];
            }
        }
        return 0;
    },

    /** One pick saved by a section's Post Options drawer (`post_option`, `post_cut`, `post_length`). */
    slatPostOptionsPick: function(fd, key) {
        var row = (fd?.info || []).find(function(item) {
            return item && item.control_key === 'post_options';
        });
        return (Array.isArray(row?.settings) ? row.settings : []).find(function(item) {
            return item && item.key === key;
        })?.val;
    },

    // A stored Post Length pick, "6000x4@1787": the stock post, the cuts chosen for it (0 = what it gets unasked) and
    // the fence height it was picked at (null on an older pick, which has none).
    slatPostLengthPick: function(val) {
        var parts = String(val === undefined || val === null ? '' : val).replace(/,/g, '').split('@'),
            post = parts[0].split('x');
        return {
            stock: parseInt(post[0], 10) || 0,
            pieces: parseInt(post[1], 10) || 0,
            height: parts.length > 1 ? parseInt(parts[1], 10) || 0 : null
        };
    },

    // The length a post needs, the post the rule gives it and what each stock post offers (pieces 0 = not on offer: too
    // short, or a capless length while cutting is off). As slatPostRulePick() and slatPostPiecesFromStock() bill it.
    slatPostLengthPlan: function(heightMm, postOption, picked, cutOn) {
        var rule = this.slatPostStockRule(),
            pick = picked && typeof picked === 'object' ? picked : { stock: parseInt(picked, 10) || 0, pieces: 0 };
        heightMm = parseInt(heightMm, 10);
        if (!rule || !Number.isFinite(heightMm) || heightMm <= 0) {
            return null;
        }
        var inGround = this.slatPostInGroundMm(postOption, heightMm),
            need = heightMm + inGround,
            cut = !!cutOn,
            // The cutting table; past it a whole post of the longest stock, also where even that is too short.
            cutBest = { stock: Math.max.apply(null, rule.stocks.map(function(row) { return row[0]; })), pieces: 1 };
        for (var i = 0; i < rule.cuts.length; i++) {
            if (need <= rule.cuts[i][0]) {
                cutBest = { stock: rule.cuts[i][1], pieces: rule.cuts[i][2] };
                break;
            }
        }
        // Cutting off: one whole post sold with its cap, the shortest that covers the need. Past the longest of them no
        // such post exists, so the table stands whichever way the switch is.
        var capped = rule.stocks.filter(function(row) {
                return row[2];
            }).map(function(row) {
                return row[0];
            }).sort(function(a, b) {
                return a - b;
            }),
            whole = capped.find(function(stock) {
                return need <= stock;
            }),
            best = cut || !whole ? cutBest : { stock: whole, pieces: 1 };
        var options = rule.stocks.map(function(row) {
            var fits = Math.floor(row[0] / need),
                option = { stock: row[0], pieces: 0, recommended: row[0] === best.stock, why: '', cuts: [] };
            if (option.recommended) {
                option.pieces = best.pieces;
            } else if (fits < 1) {
                option.why = 'short';
            } else if (cut) {
                option.pieces = Math.min(row[1], fits);
            } else if (row[2]) {
                option.pieces = 1;
            } else {
                option.why = 'cut';
            }
            // With cutting on the customer may choose any number of cuts that fits; `pieces` is what the post gets unasked.
            for (var cuts = 2; cut && option.pieces > 0 && cuts <= fits; cuts++) {
                option.cuts.push(cuts);
            }
            return option;
        });
        var own = options.find(function(option) {
                return option.stock === pick.stock && option.pieces > 0;
            }),
            // The number of cuts chosen for that post, where it is one on offer and not what the post gets anyway.
            ownPieces = own && own.cuts.indexOf(pick.pieces) !== -1 && pick.pieces !== own.pieces ? pick.pieces : 0,
            used = own || options.find(function(option) {
                return option.recommended;
            }) || best;
        if (ownPieces) {
            own.pieces = ownPieces;
        }

        return {
            height: heightMm,
            inGround: inGround,
            need: need,
            options: options,
            recommended: best.stock,
            picked: own ? own.stock : 0,
            pickedPieces: ownPieces,
            stock: used.stock,
            pieces: used.pieces,
            cut: cut,
            // No capped post covers the need: the switch has no say, and shows what the 6000 gets (cut in 2 if 2 fit).
            cutLocked: !whole,
            cutInEffect: whole ? cut : cutBest.pieces > 1,
            // What turning the switch on would give the rule's post, where that is a cut one.
            cutGain: !cut && whole && cutBest.pieces > 1 ? cutBest : null,
            wholeMax: capped.length ? capped[capped.length - 1] : 0
        };
    },

    // A saved section's plan: posts stand at its Fence Height, or its gate's where taller, on its Post Options footing.
    // The last three stand in for the saved picks while the drawer holds ones it has not saved yet.
    slatPostLengthPlanForSection: function(fd, postOption, pickedMm, cutOn) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return null;
        }
        var footings = fd.data?.settings?.post_options?.fields?.[0]?.options || [],
            footing = postOption || this.slatPostOptionsPick(fd, 'post_option') || footings.find(function(option) {
                return option?.default;
            })?.slug || 'opt-1',
            fenceMm = parseInt(
                String(
                    (typeof fcReadTabRowStep2Field === 'function'
                        ? fcReadTabRowStep2Field(fd.tabInfo?.[0], fd.slug, 'max_fence_height')
                        : this.getMaxFenceHeightValForStep2(fd.tabInfo?.[0], fd.slug)) || ''
                ).replace(/,/g, ''),
                10
            ) || 0,
            gateMm = this.getCommittedGateMaxFenceHeightMm(fd) || 0,
            // A pick is for the fence height it was made at: at any other height the recommended post stands.
            pick = this.slatPostLengthPick(pickedMm !== undefined ? pickedMm : this.slatPostOptionsPick(fd, 'post_length')),
            // A choice saved while the switch was offered is not read once the site stops offering it, as the cart bills.
            plan = this.slatPostLengthPlan(
                Math.max(fenceMm, gateMm),
                footing,
                pick.height === null || pick.height === fenceMm ? pick : 0,
                this.slatPostCutOffered() && (cutOn !== undefined ? cutOn : this.slatPostOptionsPick(fd, 'post_cut') === '1')
            );

        if (plan) {
            plan.fenceHeight = fenceMm;
            plan.footing = footing;
            plan.footingTitle = footings.find(function(option) {
                return option?.slug === footing;
            })?.title || 'this post option';
            // On Gate ONLY the Step 2 height is the gate's own.
            plan.gateSetsHeight = gateMm > fenceMm || !!fd.tabInfo?.[0]?.gateOnly || !!(fd.info || []).find(function(item) {
                return item && item.control_key === 'gate';
            })?.settings?.gateOnly;
        }
        return plan;
    },

    /** A Post Length tile's status lines: recommended or why it is off, then what a longer or cut post means. */
    postLengthTileStatusHtml: function(plan, option) {
        if (option.pieces < 1) {
            // No "Needs cutting" tag where the site does not offer the switch (asked for 1 Dec 2026): the tile is only
            // greyed there, and a tap on it still says why.
            if (option.why === 'cut' && !this.slatPostCutOffered()) {
                return '';
            }
            return '<span class="fc-option-tag fc-option-tag--off">' + (option.why === 'cut' ? 'Needs cutting' : 'Too short') + '</span>';
        }
        var spare = Math.floor(option.stock / option.pieces) - plan.need,
            line = option.pieces > 1
                ? 'Cut in ' + option.pieces + ' on site'
                : (!option.recommended && spare > 0 ? this.formatPostMm(spare) + ' extra' : '');

        // More than one cut on offer: a dropdown of them all, each with the length of its pieces, in place of the line.
        if (option.cuts.length > 1) {
            var mm = this.formatPostMm,
                shown = option.cuts.indexOf(option.pieces) < 0 ? option.cuts[0] : option.pieces;
            // Shut, it shows data-short (initPostCutsSelect2): the whole line did not fit a phone's 119px tile.
            line = '<span class="fc-post-cuts-wrap">' +
                '<select class="fc-post-cuts" data-stock="' + option.stock + '" aria-label="Pieces cut from each ' + option.stock + 'mm post">' +
                option.cuts.map(function(cuts) {
                    return '<option value="' + cuts + '" data-short="Cut in ' + cuts + '"' + (cuts === shown ? ' selected' : '') + '>Cut in ' +
                        cuts + ' · ' + mm(Math.floor(option.stock / cuts)) + '</option>';
                }).join('') + '</select></span>';
        } else if (line) {
            line = '<span class="fc-option-note' + (option.pieces > 1 ? '' : ' fc-option-note--extra') + '">' + line + '</span>';
        }
        return (option.recommended
            ? '<span class="fc-option-tag fc-option-tag--on"><span class="fc-option-tag__icon" aria-hidden="true">' +
                '<i class="fa-solid fa-thumbs-up"></i></span><span class="fc-option-tag__text">Recommended</span></span>'
            : '') + line;
    },

    formatPostMm: function(mm) {
        return Number(mm).toLocaleString('en-AU') + 'mm';
    },

    /** The Post Length card's note: the length the section's posts need, and the trim a longer whole post leaves. */
    postLengthNote: function(plan) {
        var mm = this.formatPostMm,
            spare = Math.floor(plan.stock / plan.pieces) - plan.need,
            why = mm(plan.height) + (plan.gateSetsHeight ? ' gate height' : ' fence height') + (plan.inGround
                ? ' plus ' + mm(plan.inGround) + ' in the ground for ' + plan.footingTitle + '.'
                : ', with nothing in the ground for ' + plan.footingTitle + '.');

        // A few mm over is the post simply fitting, not a job for the saw. A cut post is the switch's own line.
        return {
            title: 'Your posts need ' + mm(plan.need),
            why: why,
            body: why + (plan.pieces === 1 && spare >= 50 ? ' The ' + plan.stock + 'mm post leaves ' + mm(spare) + ' for you to trim on site.' : '')
        };
    },

    /** The Cut posts on site switch at the top of the Post Length card: a drawer field, so it is saved with the tiles. */
    postCutSwitchHtml: function() {
        return '<div class="fc-post-cut fc-form-field" name="post_cut" type="switch_option" value="">' +
            '<label class="fc-post-cut__row">' +
            '<span class="fc-post-cut__text">' +
            '<span class="fc-post-cut__title">Cut posts yourself on site</span>' +
            '<span class="fc-post-cut__line" id="fc-post-cut-line"></span>' +
            '</span>' +
            '<input type="checkbox" class="fc-post-cut__input" role="switch" aria-describedby="fc-post-cut-line">' +
            '<span class="fc-post-cut__track" aria-hidden="true"></span>' +
            '</label>' +
            '</div>';
    },

    // The line under the switch: what its state means for the post in effect on this section. Where posts are cut it
    // says the customer cuts them (asked for 30 Nov 2026): the supplier cuts nothing, and no line said so.
    postCutLine: function(plan) {
        if (plan.cutLocked) {
            return plan.cutInEffect
                ? 'Posts over ' + this.formatPostMm(plan.wholeMax) + ' are supplied as uncut ' + plan.stock + 'mm lengths for you to cut on site, ' +
                    plan.pieces + ' posts from each. You will need a saw.'
                : 'A post this long takes a whole ' + plan.stock + 'mm length, so there is nothing to cut.';
        }
        if (!plan.cut) {
            return 'Each post is supplied as one whole post.' + (plan.cutGain
                ? ' Turn this on only if you will cut posts yourself on site: each ' + plan.cutGain.stock + 'mm post then makes ' +
                    plan.cutGain.pieces + ' posts.'
                : '');
        }
        if (plan.pieces > 1) {
            return 'Posts are supplied uncut for you to cut on site. One ' + plan.stock + 'mm post makes ' + plan.pieces +
                ' posts for this fence, so you buy fewer. You will need a saw.';
        }
        var longer = plan.options.find(function(option) {
            return option.pieces > 1;
        });
        return 'The ' + plan.stock + 'mm post is used whole.' +
            (longer ? ' A ' + longer.stock + 'mm post would make ' + longer.pieces + ' posts.' : '');
    },

    // Stores the Post Options drawer's fields as update_custom_fence('post_options') does, footing first, without its redraw.
    savePostLengthPick: function() {
        var $fields = $('#fc-control-modal .fc-form-field'),
            fd = $fields.filter('[name="post_length"]').length && typeof getSelectedFenceData === 'function'
                ? getSelectedFenceData()
                : null;
        if (!fd || !this.isMainSlatSlug(fd.slug) || $fields.first().attr('name') !== 'post_option') {
            return;
        }
        var rows = (fd.info || []).filter(function(item) {
            return item && item.control_key !== 'post_options';
        });
        rows.push({
            id: fd.slug,
            control_key: 'post_options',
            settings: $fields.map(function() {
                var $field = $(this);
                return { key: $field.attr('name'), val: $field.attr('value'), tag: this.tagName.toLowerCase(), type: $field.attr('type') };
            }).get()
        });
        try {
            localStorage.setItem('custom_fence-' + fd.tab + '-' + fd.slug, JSON.stringify(rows));
        } catch (e) {}
    },

    /** A number of cuts was chosen under a tile: that post becomes the pick, cut that way, stored with no redraw. */
    pickPostCuts: function($select) {
        var self = this,
            $field = $select.closest('.fc-form-field[name="post_length"]'),
            stock = parseInt($select.attr('data-stock'), 10) || 0,
            cuts = parseInt($select.val(), 10) || 0;
        if (!$field.length || !stock || !cuts) {
            return;
        }
        $field.attr('value', stock + 'x' + cuts);
        // Select2 is still closing its list: the redraw waits for it, then the keyboard goes to the new dropdown.
        setTimeout(function() {
            self.syncPostLengthTiles($select);
            self.savePostLengthPick();
            var $new = $field.find('.fc-post-cuts[data-stock="' + stock + '"]'),
                select2 = $new.data('select2');
            (select2 ? select2.$selection : $new).trigger('focus');
        }, 0);
    },

    /** The cuts dropdowns as Step 2's Fence Height is drawn (fcInitStep2Select2), less the search box a list this short needs. */
    initPostCutsSelect2: function($field) {
        if (typeof $.fn.select2 !== 'function') {
            return;
        }
        var self = this,
            $parent = $field.closest('.fencing-modal-content');
        $field.find('select.fc-post-cuts').each(function() {
            var $s = $(this);
            // Out of the card, whose overflow would clip the list, and above the drawer's scroller, so Select2 places it right.
            $s.select2({
                theme: 'bootstrap-5',
                width: '100%',
                minimumResultsForSearch: Infinity,
                dropdownAutoWidth: true,
                dropdownParent: $parent.length ? $parent : $(document.body),
                templateSelection: function(item) {
                    return $(item.element).attr('data-short') || item.text;
                }
            }).on('select2:open', function() {
                // Select2 opens the list empty and fills it next: measured after that, before the page paints.
                Promise.resolve().then(function() {
                    self.fitPostCutsList($s);
                });
            });
            // Read with its post: Select2 labels the box by its shown text alone, the same "Cut in 2" under every tile.
            $s.data('select2').$selection.removeAttr('aria-labelledby')
                .attr('aria-label', $s.attr('aria-label') + ': ' + ($s.find('option:selected').attr('data-short') || ''));
            // An Escape that shut the open list stops there: the planner's own Escape (events.js) closes the drawer.
            $s.data('select2').$container.on('keydown', function(event) {
                if ((event.key === 'Escape' || event.key === 'Esc') && event.isDefaultPrevented()) {
                    event.stopPropagation();
                }
            });
        });
    },

    destroyPostCutsSelect2: function($field) {
        $field.find('select.fc-post-cuts').each(function() {
            if ($(this).data('select2')) {
                $(this).select2('destroy');
            }
        });
    },

    // The list, wider than the compact box, is centred under it and kept in the row: a phone's right-hand tile ran it off screen.
    // A margin, since Select2 rewrites the list's left on every scroll.
    fitPostCutsList: function($select) {
        var select2 = $select.data('select2'),
            list = select2 && select2.$dropdown && select2.$dropdown.find('.select2-dropdown')[0],
            box = select2 && select2.$selection && select2.$selection[0],
            row = $select.closest('.fc-form-field')[0];
        if (!list || !box || !row) {
            return;
        }
        list.style.marginLeft = '';
        var l = list.getBoundingClientRect(),
            b = box.getBoundingClientRect(),
            r = row.getBoundingClientRect(),
            shift = Math.max(Math.min((b.left + b.right - l.left - l.right) / 2, r.right - l.right), r.left - l.left);
        if (Math.round(shift)) {
            list.style.marginLeft = Math.round(shift) + 'px';
        }
    },

    // The switch is not offered: a choice saved while it was leaves the section's row. Kept, mergeSettings() would put it
    // ahead of the footing on the next footing pick, and the row's first setting is read as the footing.
    dropStoredPostCut: function(fd) {
        var isCut = function(item) {
                return item && item.key === 'post_cut';
            },
            rows = Array.isArray(fd?.info) ? fd.info : [],
            row = rows.find(function(item) {
                return item && item.control_key === 'post_options';
            });
        if (!Array.isArray(row?.settings) || !row.settings.some(isCut)) {
            return;
        }
        row.settings = row.settings.filter(function(item) {
            return !isCut(item);
        });
        try {
            localStorage.setItem('custom_fence-' + fd.tab + '-' + fd.slug, JSON.stringify(rows));
        } catch (e) {}
    },

    /** The switch was flipped: the tiles follow it, and both are stored with no redraw (nothing on the drawing moves). */
    togglePostCut: function($input) {
        $input.closest('.fc-form-field').attr('value', $input.prop('checked') ? '1' : '');
        this.syncPostLengthTiles($input);
        this.savePostLengthPick();
    },

    // Both Panel Options for the section on screen, from the planner's own calculation, while Even Size's rounded-up
    // panels build the run past the allowance (NJ8STZ: 11 x 2,219 = 25,009 for 25,000). Null otherwise.
    slatEvenOverPlan: function() {
        var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (!fd || !this.isMainSlatSlug(fd.slug) || typeof calculate_fences !== 'function') {
            return null;
        }
        var even = calculate_fences({ tab: fd.tab, item: fd.slug, panelOption: 'even' }) || {},
            overMm = parseInt(even.selected_values?.even_over_mm, 10) || 0,
            lengthMm = this.readSlatRawOverallMm(fd.tabInfo, fd.slug);
        if (!(overMm > this.slatEvenOverAllowanceMm) || !Number.isFinite(lengthMm)) {
            return null;
        }
        var full = calculate_fences({ tab: fd.tab, item: fd.slug, panelOption: 'full' }) || {},
            postMm = parseInt(FENCE.get(fd.slug, 'post'), 10) || 50,
            removedEnds = Math.round((parseInt(FENCE.minus_posts(fd.info || []), 10) || 0) / postMm),
            gates = parseInt(even.gate?.count, 10) || 0;
        var lay = function(calc) {
            var groups = [calc.long_panel, calc.short_panel].filter(function(g) {
                return g && parseInt(g.count, 10) > 0 && parseInt(g.length, 10) > 0;
            }).map(function(g) {
                return { count: parseInt(g.count, 10), width: parseInt(g.length, 10) };
            });
            var panels = groups.reduce(function(n, g) { return n + g.count; }, 0);
            return {
                groups: groups,
                mm: groups.reduce(function(mm, g) { return mm + g.count * g.width; }, 0),
                bays: panels + gates,
                posts: Math.max(0, panels + gates + 1 - removedEnds)
            };
        };
        var e = lay(even), f = lay(full);
        if (!e.groups.length || !f.groups.length) {
            return null;
        }
        // Full Size against the length from its difference with Even Size: the gate and the ends are the same in both.
        return { lengthMm: lengthMm, gates: gates, even: e, evenOverMm: overMm, full: f, fullOverMm: f.mm - e.mm + (f.bays - e.bays) * postMm + overMm };
    },

    // Panel Options drawer: while Even Size builds this run past its length, each tile shows a tag over what its option lays,
    // so the customer picks (asked for Nov 2026: one width on every Even panel, 1 or 2mm over unremarked). On open and after a pick.
    syncEvenOverNote: function() {
        var $field = $('#fc-control-modal .fc-form-field[name="panel_option"]');
        $field.find('.fc-even-over').remove();
        var plan = $field.length ? this.slatEvenOverPlan() : null;
        if (!plan) {
            return;
        }
        var mm = function(n) {
            return HELPER.number_format(n) + 'mm';
        };
        // A panel narrower than Full Size's own is cut on site.
        var stockMm = Math.max.apply(null, plan.full.groups.map(function(g) {
            return g.width;
        }));
        var row = function(key, value, cls) {
            return '<div class="fc-option-facts__row"><dt>' + key + '</dt><dd' + (cls ? ' class="' + cls + '"' : '') + '>' + value + '</dd></div>';
        };
        var show = function(slug, lay, overMm) {
            var $status = $field.find('.fc-select[data-slug="' + slug + '"]').nextAll('p').eq(1),
                panels = 0,
                cut = 0;
            if (!$status.length) {
                return;
            }
            var lines = lay.groups.map(function(g) {
                panels += g.count;
                cut += g.width < stockMm ? g.count : 0;
                return '<span>' + g.count + ' × ' + mm(g.width) + '</span>';
            });
            // One width is Even Size's point, and the second line keeps the rows level beside Full Size's two sizes.
            if (lines.length === 1) {
                lines.push('<span class="fc-option-facts__sub">all one width</span>');
            }
            $status.append(
                '<span class="fc-option-tag ' + (overMm ? 'fc-option-tag--over' : 'fc-option-tag--exact') + ' fc-even-over">' +
                '<span class="fc-option-tag__icon" aria-hidden="true"><i class="fa-solid ' + (overMm ? 'fa-exclamation' : 'fa-check') + '"></i></span>' +
                '<span class="fc-option-tag__text">' + (overMm > 0 ? mm(overMm) + ' over' : overMm < 0 ? mm(-overMm) + ' short' : 'Exact length') + '</span></span>'
            );
            $status.after(
                '<dl class="fc-option-facts fc-even-over">' +
                row('Length', mm(plan.lengthMm + overMm), overMm ? 'fc-option-facts__over' : 'fc-option-facts__exact') +
                row('Panels', lines.join('')) +
                row('Posts', lay.posts) +
                row('Cut', !cut ? 'None' : cut === panels && panels > 1 ? 'All ' + panels + ' panels' : cut + (cut === 1 ? ' panel' : ' panels')) +
                '</dl>'
            );
        };
        show('even', plan.even, plan.evenOverMm);
        show('full', plan.full, plan.fullOverMm);
    },

    // Post Options drawer: marks every Post Length tile for the section on screen, shows the post in effect as the pick
    // and sets the switch. `$clicked` is the tile or switch just used; the save follows, so the fields hold what is stored.
    syncPostLengthTiles: function($clicked) {
        var $field = $('#fc-control-modal .fc-form-field[name="post_length"]'),
            fd = $field.length && typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (!fd || !this.isMainSlatSlug(fd.slug) || !this.slatPostStockRule()) {
            return null;
        }
        // The drawer is rebuilt on every open, after its saved picks are put back: the switch joins it here with its own,
        // where the site offers it.
        var offered = this.slatPostCutOffered(),
            $cut = $('#fc-control-modal .fc-form-field[name="post_cut"]');
        if (!offered) {
            this.dropStoredPostCut(fd);
        } else if (!$cut.length) {
            $cut = $(this.postCutSwitchHtml()).attr('value', this.slatPostOptionsPick(fd, 'post_cut') === '1' ? '1' : '');
            $field.closest('.fencing-form-group').before($cut);
        }
        var self = this,
            tappedLength = !!$clicked && $clicked.closest('.fc-form-field').is($field),
            shownCuts = tappedLength && $clicked.hasClass('fc-select')
                ? parseInt($clicked.nextAll('p').find('.fc-post-cuts').val(), 10) || 0
                : 0;
        // A tap on a tile wrote only the post: it is picked cut the way its own dropdown shows.
        if (shownCuts) {
            $field.attr('value', $clicked.attr('data-slug') + 'x' + shownCuts);
        }
        var held = this.slatPostLengthPick($field.attr('value')).stock,
            plan = this.slatPostLengthPlanForSection(
                fd,
                $('#fc-control-modal .fc-form-field[name="post_option"]').attr('value'),
                $field.attr('value') || '',
                $cut.attr('value') === '1'
            );
        if (!plan) {
            return null;
        }
        // A tap on the recommended post, left on its usual number of cuts, follows the rule again: no pick is stored.
        var keep = tappedLength && held === plan.recommended && !plan.pickedPieces ? 0 : plan.picked,
            inEffect = keep || plan.recommended,
            mm = this.formatPostMm,
            tooShort = 'This section needs posts of ' + mm(plan.need) + ': ' + this.postLengthNote(plan).why;

        // Stored with the fence height it was picked at: resetPostLengthForNewHeight() drops it when that changes.
        $field.attr('value', keep
            ? keep + (plan.pickedPieces ? 'x' + plan.pickedPieces : '') + (plan.fenceHeight ? '@' + plan.fenceHeight : '')
            : '');
        this.destroyPostCutsSelect2($field);
        $field.find('.fc-select[data-slug]').each(function() {
            var $tile = $(this),
                option = plan.options.find(function(item) {
                    return String(item.stock) === String($tile.attr('data-slug'));
                });
            if (!option) {
                return;
            }
            var off = option.pieces < 1,
                needsCut = off && option.why === 'cut';
            $tile.toggleClass('fc-select--unavailable', off)
                .toggleClass('fc-selected', option.stock === inEffect)
                .attr('aria-disabled', off ? 'true' : null)
                .attr('data-unavailable-title', off ? option.stock + (needsCut ? 'mm posts need cutting' : 'mm posts are too short') : null)
                .attr('data-unavailable-note', off
                    ? (needsCut
                        ? (offered
                            ? 'Turn on "Cut posts yourself on site" to use a ' + option.stock + 'mm length for this section.'
                            : 'A ' + option.stock + 'mm length would have to be cut for this section, and its posts are supplied whole.')
                        : tooShort)
                    : null);
            $tile.nextAll('p').eq(1).html(self.postLengthTileStatusHtml(plan, option));
        });
        this.initPostCutsSelect2($field);

        var used = plan.options.find(function(option) {
                return option.stock === inEffect;
            }),
            shown = $.extend({}, plan, used ? { stock: used.stock, pieces: used.pieces } : {}),
            note = this.postLengthNote(shown),
            $note = $field.closest('.fencing-modal-area').find('.fencing-modal-notes .field-note').first();
        $note.children('label').html('<i class="fa-solid fa-circle-exclamation me-1"></i> ' + note.title);
        $note.find('.fc-modal-note-body').text(note.body);

        // The stored choice stays as it is where the switch is locked: it applies again once the fence allows it.
        $cut.toggleClass('fc-post-cut--locked', plan.cutLocked)
            .find('.fc-post-cut__input').prop('checked', plan.cutInEffect).prop('disabled', plan.cutLocked);
        $cut.find('.fc-post-cut__line').text(this.postCutLine(shown));

        // A footing or switch change took the customer's own post off offer: say so, since the pick moved without a tap on it.
        if ($clicked && !tappedLength && held && !plan.picked && typeof popupToast === 'function') {
            var lost = plan.options.find(function(option) {
                return option.stock === held;
            });
            popupToast(
                held + (lost?.why === 'cut' ? 'mm posts need cutting' : 'mm posts are too short now'),
                $('<i>').text(
                    (lost?.why === 'cut'
                        ? (offered ? '"Cut posts yourself on site" is off' : 'Posts are supplied whole')
                        : 'With ' + plan.footingTitle + ' this section needs posts of ' + mm(plan.need)) +
                    ', so Post Length is back on the recommended ' + plan.recommended + 'mm post.'
                ).html(),
                'POST-LEN'
            );
        }
        return plan;
    },

    // Calculate with a new slat size or gap: a saved gate height their list lacks goes back to the gate's default, the
    // fence height, as Fence Height went back to "Select height". Sites on number boxes are left alone.
    resetGateHeightForNewSlatSizeOrGap: function(fd) {
        if (!fd || !this.isMainSlatSlug(fd.slug) || !this.slatListedHeightsMap(fd.slug)) {
            return;
        }
        var saved = this.getCommittedGateMaxFenceHeightMm(fd);
        if (!saved || this.isStep2SlatSizeAndGapAsSaved(fd.tabInfo && fd.tabInfo[0], fd.slug)) {
            return;
        }
        var heights = this.getMaxFenceHeightOptions(
            this.resolveStep2SlatMmForHeight({}, fd.info || [], fd.data, fd.slug),
            this.resolveStep2GapMmForHeight({}, fd.info || [], fd.data),
            fd.slug
        );
        if (heights.indexOf(saved) === -1) {
            this.persistGateMaxFenceHeightToGateFields(fd.tab, fd.slug, '');
        }
    },

    syncStep2HeightToGateFields: function(fd) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return;
        }
        var el = this.getStep2MaxFenceHeightEl();
        if (!el || !this.validateMaxFenceHeightField(el).valid) {
            return;
        }
        var v = (el.value || '').toString().trim();
        if (!v) {
            return;
        }
        this.persistGateMaxFenceHeightToGateFields(fd.tab, fd.slug, v);
    },

    mirrorStep2HeightToGateModalInput: function() {
        var stepEl = this.getStep2MaxFenceHeightEl();
        var gateEl = this.getGateMaxFenceHeightEl();
        if (!stepEl || !gateEl) {
            return;
        }
        var v = (stepEl.value || '').toString().trim();
        if (!v || !this.validateMaxFenceHeightField(stepEl).valid) {
            return;
        }
        this.applyMaxFenceHeightValue(gateEl, v);
    },

    mirrorGateModalHeightToStep2: function(fd) {
        if (!fd || !this.isStep2GateOnlyActive(fd)) {
            return;
        }
        var gateEl = this.getGateMaxFenceHeightEl();
        var stepEl = this.getStep2MaxFenceHeightEl();
        if (!gateEl || !stepEl) {
            return;
        }
        var v = (gateEl.value || '').toString().trim();
        if (!v || !this.validateMaxFenceHeightField(gateEl).valid) {
            return;
        }
        this.applyMaxFenceHeightValue(stepEl, v);
        try {
            this.persistMaxFenceHeightFromStep2(fd.tab, fd.slug, v);
        } catch (ePs) {}
    },

    /**
     * Gate ONLY Step 2 Gate Height: persist + sync gate segment (run on Enter / Calculate only).
     */
    commitStep2GateHeightForGateOnly: function(fd) {
        if (!fd || !this.isStep2GateOnlyActive(fd)) {
            return false;
        }
        var el = this.getStep2MaxFenceHeightEl();
        if (!el || !this.validateMaxFenceHeightField(el).valid) {
            return false;
        }
        var v = (el.value || '').toString().trim();
        if (!v) {
            return false;
        }
        try {
            this.persistMaxFenceHeightFromStep2(fd.tab, fd.slug, v);
        } catch (ePs) {}
        this.syncStep2HeightToGateFields(fd);
        this.mirrorStep2HeightToGateModalInput();
        return true;
    },

    /** Gate Options: STD (not custom width). */
    isSlatStdGate: function(gate_data) {
        var row = gate_data?.[0]?.settings?.fields?.find(function(item) {
            return item?.key === 'use_std';
        });
        if (!row) {
            return true;
        }
        return row.val !== false && String(row.val).toLowerCase() !== 'false';
    },

    /** Step 2 Gate ONLY + custom gate (not STD). */
    isStep2GateOnlyCustomGate: function(fd) {
        if (!this.isStep2GateOnlyActive(fd)) {
            return false;
        }
        return this.isSlatCustomGateFd(fd);
    },

    /** Slat fence with a custom-width gate (not STD). */
    isSlatCustomGateFd: function(fd) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return false;
        }
        var gate_data = (fd.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        return gate_data.length > 0 && !this.isSlatStdGate(gate_data);
    },

    getGateOnlySideAdjustGapMm: function(fd) {
        var custom_fence = fd?.info || [];
        var info = fd?.data;
        var slug = fd?.slug;
        var adjustGap = 0;
        var left_side_width = HELPER.sideOptionValue('left', custom_fence, info);
        var right_side_width = HELPER.sideOptionValue('right', custom_fence, info);
        if (left_side_width >= 0 || right_side_width >= 0) {
            var post = FENCE.get(slug, 'post');
            var lw = left_side_width >= 0 ? post - left_side_width : 0;
            var rw = right_side_width >= 0 ? post - right_side_width : 0;
            adjustGap = lw + rw;
        }
        return adjustGap;
    },

    /**
     * Gate ONLY + custom: derive gate leaf width (mm) from Step 2 Overall Length display value.
     */
    deriveCustomGateLeafWidthFromOverallDisplayMm: function(fd, displayMm) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return null;
        }
        var raw = parseInt(String(displayMm != null ? displayMm : '').replace(/,/g, ''), 10);
        if (!Number.isFinite(raw) || raw <= 0 || this.isGateOnlyPlaceholderMm(raw)) {
            return null;
        }

        var effective = this.isStep2GateOnlyCustomGate(fd)
            ? raw
            : this.applyCalcOverallOffset(
                fd.slug,
                raw,
                fd.info || [],
                fd.tabInfo ? [fd.tabInfo[0]] : []
            );
        var fence_gate_posts_gaps = parseInt(FENCE.get(fd.slug, 'gate_posts_gaps'), 10);
        if (!Number.isFinite(fence_gate_posts_gaps)) {
            fence_gate_posts_gaps = 0;
        }
        var minusPosts = FENCE.minus_posts(fd.info || []);
        var totalOpening = effective - fence_gate_posts_gaps + minusPosts;
        if (!Number.isFinite(totalOpening) || totalOpening <= 0) {
            return null;
        }

        var gate_data = (fd.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        var isDouble = gate_data.length && this.isSlatDoubleGate(gate_data);
        var leaf = isDouble
            ? Math.round((totalOpening - this.getDoubleGateMeetingGapMm(fd.slug, gate_data)) / 2)
            : Math.round(totalOpening);
        return leaf > 0 ? leaf : null;
    },

    /**
     * Inverse of deriveCustomGateLeafWidthFromOverallDisplayMm — display OAL for a leaf width (single/double).
     */
    computeDisplayOverallFromGateLeafMm: function(fd, leafMm, opts) {
        opts = opts || {};
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return null;
        }
        var leaf = parseInt(leafMm, 10);
        if (!Number.isFinite(leaf) || leaf <= 0) {
            return null;
        }
        var gate_data = (fd.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        var isDouble =
            opts.isDouble != null
                ? !!opts.isDouble
                : gate_data.length && this.isSlatDoubleGate(gate_data);
        var meetingGap = parseInt(this.getSetting(fd.slug, 'gate_meeting_gap'), 10) || 0;
        var totalOpening = isDouble ? leaf * 2 + meetingGap : leaf;
        var fence_gate_posts_gaps = parseInt(FENCE.get(fd.slug, 'gate_posts_gaps'), 10);
        if (!Number.isFinite(fence_gate_posts_gaps)) {
            fence_gate_posts_gaps = 0;
        }
        var minusPosts = FENCE.minus_posts(fd.info || []);
        var effective = totalOpening + fence_gate_posts_gaps - minusPosts;
        if (!Number.isFinite(effective) || effective <= 0) {
            return null;
        }
        // Gate minimum overall is the outside fence length (leaf + posts/gaps), not center-line display offset.
        return effective;
    },

    clampCustomGateLeafWidthMm: function(fd, leafMm) {
        var w = parseInt(leafMm, 10);
        if (!Number.isFinite(w) || w <= 0) {
            return null;
        }

        var minW = 300;
        var maxW = 2100;
        var widthEl = document.querySelector('.custom-gate [name="width"]');
        if (widthEl) {
            var dMin = parseInt(widthEl.getAttribute('data-min') || '', 10);
            var dMax = parseInt(widthEl.getAttribute('data-max') || '', 10);
            if (Number.isFinite(dMin) && dMin > 0) {
                minW = dMin;
            }
            if (Number.isFinite(dMax) && dMax > 0) {
                maxW = dMax;
            }
        }

        try {
            if (typeof getSelectedFenceData === 'function' && typeof fc_data !== 'undefined') {
                var panelOpts = fd?.data?.settings?.panel_options;
                if (panelOpts) {
                    var limits = this.getCustomGateLimits({
                        slug: fd.slug,
                        panelOptionsData: panelOpts.fields?.[0]?.options?.[0] || {},
                        fenceHeight: '',
                        maxFenceHeight: this.getMaxFenceHeightValForStep2(fd.tabInfo?.[0], fd.slug),
                        tabInfo: fd.tabInfo,
                        fenceInfo: fd.info,
                        postWidth: FENCE.get(fd.slug, 'post')
                    });
                    if (Number.isFinite(limits.maxWidth) && limits.maxWidth > 0) {
                        maxW = limits.maxWidth;
                    }
                }
            }
        } catch (eLim) {}

        return Math.max(minW, Math.min(maxW, w));
    },

    persistCustomGateLeafWidth: function(fd, leafMm) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return;
        }
        var w = parseInt(leafMm, 10);
        if (!Number.isFinite(w) || w <= 0) {
            return;
        }

        var gateRows = (fd.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        if (gateRows[0]?.settings) {
            gateRows[0].settings.size = w;
            gateRows[0].settings.gateOnly = true;
            if (!Array.isArray(gateRows[0].settings.fields)) {
                gateRows[0].settings.fields = [];
            }
            var useStdRow = gateRows[0].settings.fields.find(function(f) {
                return f?.key === 'use_std';
            });
            if (useStdRow) {
                useStdRow.val = false;
            } else {
                gateRows[0].settings.fields.push({
                    key: 'use_std',
                    val: false,
                    tag: 'input',
                    type: 'checkbox'
                });
            }
        }

        var widthEl = document.querySelector('.custom-gate [name="width"]');
        if (widthEl) {
            widthEl.value = String(w);
            widthEl.removeAttribute('readonly');
        }

        try {
            var key = 'custom_fence-' + fd.tab + '-' + fd.slug;
            var cf = JSON.parse(localStorage.getItem(key) || 'null');
            if (Array.isArray(cf)) {
                for (var i = 0; i < cf.length; i++) {
                    if (cf[i].control_key !== 'gate' || !cf[i].settings) {
                        continue;
                    }
                    cf[i].settings.size = w;
                    cf[i].settings.gateOnly = true;
                    if (!Array.isArray(cf[i].settings.fields)) {
                        cf[i].settings.fields = [];
                    }
                    var hasUseStd = false;
                    for (var j = 0; j < cf[i].settings.fields.length; j++) {
                        if (cf[i].settings.fields[j]?.key === 'use_std') {
                            cf[i].settings.fields[j].val = false;
                            hasUseStd = true;
                        }
                    }
                    if (!hasUseStd) {
                        cf[i].settings.fields.push({
                            key: 'use_std',
                            val: false,
                            tag: 'input',
                            type: 'checkbox'
                        });
                    }
                }
                localStorage.setItem(key, JSON.stringify(cf));
            }
        } catch (eStore) {}

        try {
            updateGateOnly(true);
        } catch (eGo) {}
    },

    /**
     * Gate ONLY + custom: apply Overall Length → custom gate width on Calculate / Enter only.
     * Clamps to min/max; if clamped, Step 2 Overall Length is set to the achievable span.
     */
    commitStep2GateOnlyCustomFromOverall: function(fd) {
        fd =
            fd ||
            (typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null);
        if (!fd || !this.isStep2GateOnlyCustomGate(fd)) {
            return false;
        }

        var $box =
            typeof FENCES !== 'undefined' && FENCES.el
                ? $(FENCES.el.measurementBoxNumber)
                : $('.measurement-box-number');
        var display = $box.val();
        var leafRaw = this.deriveCustomGateLeafWidthFromOverallDisplayMm(fd, display);
        if (!leafRaw) {
            return false;
        }
        var leaf = this.clampCustomGateLeafWidthMm(fd, leafRaw);
        if (!leaf) {
            return false;
        }

        this.persistCustomGateLeafWidth(fd, leaf);

        var dispCommit = String(display || '').replace(/,/g, '').trim();
        if (leaf !== leafRaw) {
            var dispOv = this.computeDisplayOverallFromGateLeafMm(fd, leaf, {
                isDouble: this.resolveGateTypeIsDouble(fd)
            });
            if (dispOv != null && Number.isFinite(dispOv)) {
                $box.val(dispOv);
                $box.attr('data-last', String(dispOv));
                // Past the widest gate: say so, or a typed 3,000 silently became 2,140.
                if (leaf < leafRaw && typeof popupToast === 'function') {
                    popupToast(
                        FENCE.settings.message.oal_changed,
                        FENCE.settings.message.max_gate_only.replace(/{{overall}}/gi, dispOv),
                        'GO-MAX'
                    );
                }
            }
        } else if (dispCommit) {
            $box.attr('data-last', dispCommit);
        }

        try {
            FENCE.call('update_custom_fence_gate');
        } catch (eUpd) {}
        try {
            updateGateOnly(true);
        } catch (eGo) {}
        try {
            if (typeof checkGateOnly === 'function') {
                checkGateOnly();
            }
        } catch (eChk) {}

        return true;
    },

    /** Gate ONLY + STD: a length typed past the standard gate's sizes a custom gate, up to the widest gate + its spacing (Nov 2026). */
    promoteStep2GateOnlyStdFromOverall: function(fd) {
        if (!fd || !this.shouldLockStep2OverallForStdGateOnly(fd)) {
            return false;
        }
        var $box =
            typeof FENCES !== 'undefined' && FENCES.el
                ? $(FENCES.el.measurementBoxNumber)
                : $('.measurement-box-number');
        var typed = parseInt(String($box.val() || '').replace(/,/g, ''), 10);
        var last = parseInt(String($box.attr('data-last') || '').replace(/,/g, ''), 10);
        var stdRun = this.computeSlatGateOnlyStdOverallDisplayMm(fd);
        // Typed since the last write only: a box a post change left behind equals data-last and goes back to the gate run.
        if (
            !Number.isFinite(typed) || this.isGateOnlyPlaceholderMm(typed) ||
            !Number.isFinite(stdRun) || typed <= stdRun ||
            !Number.isFinite(last) || typed <= last
        ) {
            return false;
        }
        var gate_data = (fd.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        this.persistCustomGateLeafWidth(fd, this.resolveStdGateLeafWidthNominalMm(fd.slug, gate_data));
        this.commitStep2GateOnlyCustomFromOverall(
            typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : fd
        );
        return true;
    },

    /** Leaf width (mm) from gate modal input or persisted gate segment. */
    resolveCustomGateLeafWidthMm: function(fd, opts) {
        opts = opts || {};
        var leaf = null;
        var widthEl = document.querySelector('.custom-gate [name="width"]');
        if (widthEl && opts.preferModal !== false) {
            var raw = String(widthEl.value || '').replace(/,/g, '').trim();
            if (raw) {
                var v = parseInt(raw, 10);
                if (Number.isFinite(v) && v > 0) {
                    if (opts.allowUnvalidated) {
                        leaf = v;
                    } else {
                        var vr = this.validateGateModalCustomWidthField(widthEl);
                        if (vr.valid) {
                            leaf = v;
                        }
                    }
                }
            }
        }
        if (!leaf) {
            var gate_data = (fd?.info || []).filter(function(item) {
                return item && item.control_key === 'gate';
            });
            var stored = parseInt(
                String(gate_data[0]?.settings?.size || '').replace(/,/g, ''),
                10
            );
            if (Number.isFinite(stored) && stored > 0) {
                leaf = stored;
            }
        }
        return Number.isFinite(leaf) && leaf > 0 ? leaf : null;
    },

    /** Gate type from open gate modal, else persisted gate fields. */
    resolveGateTypeIsDouble: function(fd) {
        var gtField = document.querySelector(
            '.fencing-container[data-key="gate"] .fc-form-field[name="gate_type"], #fc-control-modal .fc-form-field[name="gate_type"]'
        );
        if (gtField) {
            var slug = String(gtField.getAttribute('value') || '').trim();
            if (slug === 'double') {
                return true;
            }
            if (slug === 'single') {
                return false;
            }
        }
        var gate_data = (fd?.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        return gate_data.length > 0 && this.isSlatDoubleGate(gate_data);
    },

    /**
     * Gate ONLY + custom: set Step 2 Overall Length from custom gate leaf width (single = leaf, double = 2× leaf).
     */
    syncStep2OverallFromCustomGateWidth: function(fd, opts) {
        opts = opts || {};
        fd =
            fd ||
            (typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null);
        if (!fd || !this.isSlatCustomGateFd(fd)) {
            return false;
        }

        var leaf = this.resolveCustomGateLeafWidthMm(fd, opts);
        if (!leaf) {
            return false;
        }

        var isDouble = this.resolveGateTypeIsDouble(fd);
        var disp = this.computeDisplayOverallFromGateLeafMm(fd, leaf, { isDouble: isDouble });
        if (disp == null || !Number.isFinite(disp) || disp <= 0) {
            return false;
        }

        var $box =
            typeof FENCES !== 'undefined' && FENCES.el
                ? $(FENCES.el.measurementBoxNumber)
                : $('.measurement-box-number');
        if (!$box.length) {
            return false;
        }

        var gateOnly = this.isStep2GateOnlyCustomGate(fd);
        if (!gateOnly) {
            // On the typed line: a Centre-line box took the outside figure and read 50mm over the run.
            disp = this.outsideToTypedLineMm(fd, disp);
        }
        var curDisplay = parseInt(String($box.val() || '').replace(/,/g, ''), 10);
        if (!gateOnly) {
            if (opts.postChange) {
                if (Number.isFinite(curDisplay) && (curDisplay === disp || curDisplay > disp)) {
                    return false;
                }
            } else if (Number.isFinite(curDisplay) && curDisplay >= disp) {
                return false;
            }
        }

        $box.val(disp);
        $box.attr('data-last', String(disp));
        $box.prop('readonly', false).removeAttr('aria-disabled');
        $box.closest('.fc-input-container').removeClass('fc-measurement-locked-gate-only');

        if (opts.persist && typeof fcPersistStep2Immediate === 'function') {
            try {
                fcPersistStep2Immediate({ force: true });
            } catch (ePs) {}
        }

        if (gateOnly) {
            try {
                updateGateOnly(true);
            } catch (eGo) {}
        }

        return true;
    },

    /** Step 2 Gate ONLY + STD gate. No longer a lock (Nov 2026): an empty or 9999 length resolves to the gate's. */
    shouldLockStep2OverallForStdGateOnly: function(fd) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return false;
        }
        if (typeof fcIsPlannerGateOnlyActive === 'function' && !fcIsPlannerGateOnlyActive(fd)) {
            return false;
        }
        var gate_data = (fd.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        if (!gate_data.length) {
            return false;
        }
        return this.isSlatStdGate(gate_data);
    },

    /**
     * Nominal STD gate leaf (mm) from gate modal / persisted gate — never calc layout width (C8 / center-line adjusted).
     */
    resolveStdGateLeafWidthNominalMm: function(slug, gate_data) {
        var g = gate_data?.[0]?.settings;
        if (g && g.size != null && String(g.size) !== '') {
            var n = parseInt(String(g.size).replace(/,/g, ''), 10);
            if (Number.isFinite(n) && n > 0) {
                return n;
            }
        }
        var gw = g?.fields?.find(function(item) {
            return item && item.key === 'gate_width';
        })?.val;
        if (gw != null && String(gw) !== '') {
            var n2 = parseInt(String(gw).replace(/,/g, ''), 10);
            if (Number.isFinite(n2) && n2 > 0) {
                return n2;
            }
        }
        try {
            var def = parseInt(
                String(
                    typeof fc_data !== 'undefined' && fc_data[slug]
                        ? fc_data[slug]?.settings?.gate?.size?.width
                        : ''
                ).replace(/,/g, ''),
                10
            );
            if (Number.isFinite(def) && def > 0) {
                return def;
            }
        } catch (eDef) {}
        return 975;
    },

    /**
     * STD gate minimum outside Overall Length (mm): opening + left post + right post + gate gaps.
     * E.g. 975 + 50 + 50 + 20 + 20 = 1115. Not calc C8 (925+90=1015 with center-line gate width).
     */
    getSlatStdGateMinOverallPhysicalMm: function(fd, calc) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return null;
        }
        return FENCE.getStdGateMinOverallPhysicalMm(fd);
    },

    /**
     * Effective overall (mm) for calc / min-OAL — gate opening + posts/gaps − removed end posts only.
     */
    computeSlatGateOnlyStdOverallEffectiveMm: function(fd) {
        return this.getSlatStdGateMinOverallPhysicalMm(fd, null);
    },

    /** Step 2 display value for Gate ONLY + STD — physical outside length (975 + posts + gaps = 1115). */
    computeSlatGateOnlyStdOverallDisplayMm: function(fd) {
        return this.computeSlatGateOnlyStdOverallEffectiveMm(fd);
    },

    /** Slat fence with a standard-width gate (not custom). */
    isSlatStdGateFd: function(fd) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return false;
        }
        var gate_data = (fd.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        return gate_data.length > 0 && this.isSlatStdGate(gate_data);
    },

    /**
     * Fence + STD gate (or Gate ONLY + STD): set Step 2 Overall Length to gate minimum when below min.
     */
    syncStep2OverallFromStdGateWidth: function(fd, opts) {
        if (!fd || !this.isSlatStdGateFd(fd)) {
            return false;
        }
        return FENCE.syncOverallFromStdGateWidth(fd, opts);
    },

    /**
     * After left/right end post yes/no changes: refresh Step 2 min Overall Length (STD or custom gate).
     */
    syncSlatGateOverallOnPostChange: function(fd, opts) {
        if (!fd || !this.isMainSlatSlug(fd.slug)) {
            return false;
        }
        return FENCE.syncGateOverallOnPostChange(fd, opts);
    },

    /**
     * Gate ONLY + STD: fill an empty or legacy 9999 box with the gate's length.
     * Never locks it (Nov 2026): a typed length goes through updateOverAllLength like any style's.
     */
    syncStep2GateOnlyOverallField: function(fd, opts) {
        opts = opts || {};
        fd =
            fd ||
            (typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null);
        var $box =
            typeof FENCES !== 'undefined' && FENCES.el
                ? $(FENCES.el.measurementBoxNumber)
                : $('.measurement-box-number');
        if (!$box.length) {
            return;
        }

        var stdGateOnly = fd && this.shouldLockStep2OverallForStdGateOnly(fd);
        var $ic = $box.closest('.fc-input-container');

        $box.prop('readonly', false).removeAttr('aria-disabled');
        $ic.removeClass('fc-measurement-locked-gate-only');

        if (stdGateOnly) {
            var disp = this.computeSlatGateOnlyStdOverallDisplayMm(fd);
            var cur = parseInt(String($box.val() || '').replace(/,/g, ''), 10);
            if (Number.isFinite(disp) && disp > 0) {
                if (!Number.isFinite(cur) || cur <= 0 || this.isGateOnlyPlaceholderMm(cur)) {
                    $box.val(disp);
                    $box.attr('data-last', String(disp));
                }
            } else if (this.isGateOnlyPlaceholderMm(cur)) {
                var prev = $box.attr('data-prev-gate-only-mbn');
                var prevN = parseInt(String(prev || '').replace(/,/g, ''), 10);
                if (Number.isFinite(prevN) && prevN > 0 && !this.isGateOnlyPlaceholderMm(prevN)) {
                    $box.val(prevN);
                    $box.attr('data-last', String(prevN));
                }
            }
        } else {
            var cur2 = parseInt(String($box.val() || '').replace(/,/g, ''), 10);
            if (this.isGateOnlyPlaceholderMm(cur2)) {
                var prev2 = $box.attr('data-prev-gate-only-mbn');
                var prevN2 = parseInt(String(prev2 || '').replace(/,/g, ''), 10);
                if (Number.isFinite(prevN2) && prevN2 > 0) {
                    $box.val(prevN2);
                    $box.attr('data-last', String(prevN2));
                }
            }
        }

        if (opts.persist && typeof fcPersistStep2Immediate === 'function') {
            try {
                fcPersistStep2Immediate({ force: true });
            } catch (ePs) {}
        }
    },

    hasSlatPlannerGate: function(context, calc, containerEl) {
        if (containerEl && containerEl.querySelector && containerEl.querySelector('.fencing-panel-gate')) {
            return true;
        }
        if (calc && (parseInt(calc.gate?.count, 10) || 0) > 0) {
            return true;
        }
        var rows = context?.fenceInfo || [];
        for (var i = 0; i < rows.length; i++) {
            if (rows[i] && rows[i].control_key === 'gate') {
                return true;
            }
        }
        return false;
    },

    /** Post / display height (mm): gate-only uses gate height; otherwise default fence height. */
    resolveSlatPostHeightMm: function(context, calc, info, containerEl, fenceHeightMm, gateHeightMm) {
        var fenceHm =
            fenceHeightMm !== null && Number.isFinite(fenceHeightMm) && fenceHeightMm > 0
                ? fenceHeightMm
                : null;
        var gateHm =
            gateHeightMm !== null && Number.isFinite(gateHeightMm) && gateHeightMm > 0
                ? gateHeightMm
                : fenceHm;
        if (this.isSlatGateOnlyPlanner(context, calc, info, containerEl) && gateHm) {
            return gateHm;
        }
        return fenceHm;
    },

    /**
     * Planner uses `.fencing-panel-items`; project plan uses `.fc-result` (no panel-items wrapper).
     */
    resolveSlatScaleWrapper: function(rootEl, $scope) {
        if (rootEl && rootEl.closest) {
            var fromDom =
                rootEl.closest('.fencing-panel-items') || rootEl.closest('.fc-result');
            if (fromDom) {
                return fromDom;
            }
        }
        if ($scope && $scope.length) {
            var $wrap = $scope.closest('.fencing-panel-items');
            if ($wrap.length) {
                return $wrap.get(0);
            }
            $wrap = $scope.closest('.fc-result');
            if ($wrap.length) {
                return $wrap.get(0);
            }
        }
        return null;
    },

    /** jQuery collection of slat scale wrappers within scope (planner + project plan). */
    $slatScaleWrappersInScope: function($scope) {
        if (!$scope || !$scope.length) {
            return $('.fencing-panel-items');
        }
        return $scope
            .closest('.fencing-panel-items')
            .add($scope.closest('.fc-result'))
            .add($scope.filter('.fencing-panel-items'))
            .add($scope.filter('.fc-result'));
    },

    /** Posts flanking the gate (same nodes as `near_gate_spacing`). */
    isSlatGateAdjacentPost: function(postEl, containerEl) {
        if (!postEl || !containerEl) {
            return false;
        }
        if (postEl.classList && postEl.classList.contains('near-gate')) {
            return true;
        }
        var gate = containerEl.querySelector('.fencing-panel-gate');
        if (!gate) {
            return false;
        }
        var isNode = function(node) {
            return node && node === postEl;
        };
        if (gate.classList.contains('panel-gate-left')) {
            return (
                isNode(gate.nextElementSibling) ||
                isNode(gate.nextElementSibling && gate.nextElementSibling.nextElementSibling) ||
                isNode(gate.previousElementSibling) ||
                isNode(
                    gate.previousElementSibling &&
                        gate.previousElementSibling.previousElementSibling
                )
            );
        }
        if (gate.classList.contains('panel-gate-right')) {
            return (
                isNode(gate.nextElementSibling) ||
                isNode(gate.nextElementSibling && gate.nextElementSibling.nextElementSibling) ||
                isNode(gate.previousElementSibling) ||
                isNode(
                    gate.previousElementSibling &&
                        gate.previousElementSibling.previousElementSibling
                )
            );
        }
        return false;
    },

    /** Gate-flanking post with no fence panel on its other side: it carries the gate alone (gate at the end of a run). */
    isSlatGateOnlyPost: function(postEl, containerEl) {
        if (!this.isSlatGateAdjacentPost(postEl, containerEl)) {
            return false;
        }
        var holdsPanel = function(node, step) {
            while (node && !node.classList.contains('fencing-panel-item') && !node.classList.contains('panel-post')) {
                node = node[step];
            }
            return !!node && node.classList.contains('fencing-panel-item') && !node.classList.contains('fencing-panel-gate');
        };
        return !holdsPanel(postEl.previousElementSibling, 'previousElementSibling') &&
            !holdsPanel(postEl.nextElementSibling, 'nextElementSibling');
    },

    /** Step 3 draws the gate at an end of the run with a post there (not a No Post end), the post holding the gate alone. */
    slatGateHasEndPost: function() {
        var self = this;
        return Array.prototype.some.call(document.querySelectorAll('.fencing-panel-container[data-type="slat"]'), function(el) {
            return Array.prototype.some.call(el.querySelectorAll('.panel-post:not(.no-post)'), function(postEl) {
                return self.isSlatGateOnlyPost(postEl, el);
            });
        });
    },

    //----------------------------------------------------------------------------------


    /**
     * Slat count for one section, read only from Step 2 storage (`custom_fence-{i}`).
     *
     * Deliberately storage-only: the live readers (`resolveSlatFenceHeightMm`, `getGapMm`,
     * `slatInfillEffectivePanelCount`) fall back to the global document, which belongs to whichever
     * tab is currently rendered. Pooling needs every section to see the same inputs no matter which
     * tab is being rebuilt, so this never touches the DOM.
     *
     * Besides the slat count it also carries the section's FSQ metre quantities so
     * pooledSlatMetreQtyForSection() can round them once per job: `slatM` (cut slat metres —
     * fence and raked panels only) and `sfsM` (side-frame metres over the SFS-framed panels, cut
     * at panel height − getSfsLengthDeductionMm()). `spacerSlats` leaves the gate out and `gate`
     * holds its own quantities (computeSlatQsgGateBom), as the old form keeps them apart. `csrMm` is the
     * centre support rail cut for the section: the panel height per rail.
     *
     * @return {{style: string, gapKey: (number|null), sizeKey: (number|null), slats: number,
     *           slatM: number, sfsM: number, spacerSlats: number, csrMm: number, gate: (Object|null)}}
     */
    slatSectionSlatCountFromStorage: function(sectionIndex) {
        var out = { style: '', gapKey: null, sizeKey: null, slats: 0, slatM: 0, sfsM: 0, spacerSlats: 0, csrMm: 0, gate: null };

        var tabRow0 = null;
        try {
            var raw = localStorage.getItem('custom_fence-' + sectionIndex);
            var parsed = raw ? JSON.parse(raw) : null;
            tabRow0 = parsed && parsed[0] ? parsed[0] : null;
        } catch (e) {}
        if (!tabRow0) return out;

        var rawStyle = tabRow0.fence || tabRow0.style || '';
        var style =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(rawStyle)
                : String(rawStyle);
        if (!this.isSlatLike(style)) return out;
        out.style = style;

        if (typeof fcReadTabRowStep2Field !== 'function') return out;
        var read = function(name) {
            return fcReadTabRowStep2Field(tabRow0, style, name);
        };

        var gapRaw = read('slat_gap');
        var gapPitch = this.gapSlugToPitchMm(gapRaw, style);
        if (!Number.isFinite(gapPitch)) return out;
        out.gapKey = this.gapMmToSpacerCatalogKey(parseFloat(gapRaw));

        var sizePitch = parseFloat(read('slat_size'));
        if (!Number.isFinite(sizePitch) || sizePitch <= 0) {
            sizePitch = 65.3;
        }
        out.sizeKey = sizePitch >= 80 ? 90 : 65;

        var heightMm = parseInt(String(read('max_fence_height')).replace(/,/g, ''), 10);
        if (!Number.isFinite(heightMm) || heightMm <= 0) return out;

        var rows = this.countSlatPanelRowsFromMaxHeightMm(heightMm, sizePitch, gapPitch, style);
        if (rows < 1) return out;

        var slatDeduct = this.getSlatLengthDeductionMm(style);
        var sfsLenMm = Math.max(
            0,
            this.computeSlatPanelHeightMmFromMaxHeight(heightMm, sizePitch, gapPitch, style) -
                this.getSfsLengthDeductionMm(style, gapPitch)
        );
        var csrLenMm = Math.max(0, this.computeSlatPanelHeightMmFromMaxHeight(heightMm, sizePitch, gapPitch, style) || 0);
        var cutM = 0;
        var addCutM = function(count, len) {
            count = parseInt(count, 10) || 0;
            len = parseFloat(len) || 0;
            if (count > 0 && len > slatDeduct) {
                cutM += (count * (len - slatDeduct) * rows) / 1000;
            }
        };

        var panels = 0;
        if (style === 'slat_fence_infill') {
            panels = parseInt(String(read('panel_count')), 10) || 0;
            if (panels >= 1) {
                var openW = NaN;
                if (typeof fcReadCalculateValueForStyle === 'function') {
                    openW = parseInt(
                        String(fcReadCalculateValueForStyle(tabRow0, style)).replace(/,/g, ''),
                        10
                    );
                }
                addCutM(panels, openW);
                out.sfsM = (2 * panels * sfsLenMm) / 1000;
                out.spacerSlats = rows * panels;
                out.csrMm = this.slatCentreRailPanelCount(style, null, panels, openW) * csrLenMm;
            }
        } else {
            // Held to the section's saved length: see readSlatRawOverallMm().
            var calc = null;
            this.slatReadingSavedSection = true;
            try {
                if (typeof calculate_fences === 'function') {
                    calc = calculate_fences({ tab: sectionIndex, item: style });
                }
            } catch (e2) {}
            this.slatReadingSavedSection = false;
            var framedPanels = this.slatPanelCountFromCalc(calc);
            panels = framedPanels;
            addCutM(calc?.long_panel?.count, calc?.long_panel?.length);
            addCutM(calc?.short_panel?.count, calc?.short_panel?.length);
            if (calc?.left_raked?.width) {
                panels += 1;
                addCutM(1, calc.left_raked.width);
            }
            if (calc?.right_raked?.width) {
                panels += 1;
                addCutM(1, calc.right_raked.width);
            }
            out.spacerSlats = rows * panels;
            if (typeof readCustomFenceSegment === 'function') {
                out.gate = this.slatGateBomFromControls(style, readCustomFenceSegment(sectionIndex, style), tabRow0, calc);
            }
            out.csrMm = this.slatCentreRailPanelCount(style, calc, 0) * csrLenMm;
            if (calc?.gate?.count && calc?.gate?.width) {
                panels += Math.max(1, parseInt(calc.gate.count, 10) || 1);
            }
            out.sfsM = (2 * framedPanels * sfsLenMm) / 1000;
        }
        if (panels < 1) return out;

        out.slatM = cutM;
        out.slats = rows * panels;
        return out;
    },


    //----------------------------------------------------------------------------------

    getStep2MeasurementCopy: function(slug) {
        if (typeof SlatFenceInfill !== 'undefined' && SlatFenceInfill.isActive(slug)) {
            return SlatFenceInfill.getStep2MeasurementCopy();
        }

        return {
            title: 'Enter your measurements',
            measurementLabel: 'Overall Length',
            noteTitle: 'Overall Length',
            noteCopy: 'Ensure your overall length includes the posts each end. NOTE: "Panel & Post Options" below will deduct based on options selected.',
            overallLabel: 'Overall'
        };
    },

    //----------------------------------------------------------------------------------

    applyStep2MeasurementCopy: function(slug) {
        var copy = this.getStep2MeasurementCopy(slug);
        $('.js-step-2-title').text(copy.title);
        $('.js-step-2-measurement-label').text(copy.measurementLabel);
        $('.js-step-2-note-title').text(copy.noteTitle);
        $('.js-step-2-note-copy').html(copy.noteCopy);
        $('.js-overall-label').text(copy.overallLabel);
    },

    //----------------------------------------------------------------------------------

    /** Convert a slat_gap option slug to gap mm (Step 2 select + segment storage). */
    gapSlugToMm: function(slug, info) {
        if (slug === undefined || slug === null || String(slug).trim() === '') {
            return null;
        }

        var options = info?.settings?.edit_spacing?.fields?.[0]?.options || [];
        var selectedOpt = options.find(function(item) {
            return String(item?.slug) === String(slug);
        });

        var slugGap = parseFloat(selectedOpt?.slug);
        if (Number.isFinite(slugGap) && slugGap >= 0) {
            return slugGap;
        }

        var title = selectedOpt?.title;
        if (typeof title === 'string') {
            var match = title.match(/(\d+)/);
            if (match) {
                return parseInt(match[1], 10);
            }
        }

        var n = parseFloat(slug);
        if (Number.isFinite(n) && n >= 0) {
            return n;
        }

        return null;
    },

    /** Catalog slug suffix for slat_spacer+{n} (matches products.csv). */
    gapMmToSpacerCatalogKey: function(gapMm) {
        var g = Math.round(Number(gapMm));
        if (!Number.isFinite(g) || g < 0) {
            return null;
        }
        return g;
    },

    // Runs fn with the Step 2 readers held to a saved section (its tab row), not the form on screen, which is one section's
    // only: the Fence Summary showed every other Slat section at the on-screen section's height, gap, slat size and length.
    withSavedSection: function(tabRow0, fn) {
        var wasReading = this.slatReadingSavedSection;
        var wasRow = this.slatSavedTabRow0;
        this.slatReadingSavedSection = true;
        this.slatSavedTabRow0 = tabRow0 || null;
        try {
            return fn();
        } finally {
            this.slatReadingSavedSection = wasReading;
            this.slatSavedTabRow0 = wasRow;
        }
    },

    /** Live Step 2 `[name="slat_gap"]` → gap mm (used when refreshing fence height options). */
    getStep2SlatGapMm: function(info) {
        if (this.slatReadingSavedSection) {
            return null;
        }
        var el = document.querySelector('[data-section="2"] [name="slat_gap"]');
        if (!el || !this.validateSlatGapField(el).valid) {
            return null;
        }
        return this.gapSlugToMm(el.value, info);
    },

    /** Live Step 2 `[name="slat_size"]` → 65 or 90 mm face size. */
    getStep2SlatSizeMm: function() {
        if (this.slatReadingSavedSection) {
            return null;
        }
        var el = document.querySelector('[data-section="2"] [name="slat_size"]');
        if (!el || !this.validateSlatSizeField(el).valid) {
            return null;
        }
        var n = parseFloat(el.value);
        if (!Number.isFinite(n)) {
            return null;
        }
        return n >= 80 ? 90 : 65;
    },

    getGapMm: function(custom_fence, info) {
        var step2Mm = this.getStep2SlatGapMm(info);
        if (Number.isFinite(step2Mm)) {
            return step2Mm;
        }

        var editSpacing = custom_fence?.find?.(function(item) {
            return item?.control_key === 'edit_spacing';
        });
        var selected = editSpacing?.settings?.find?.(function(item) {
            return item?.key === 'slat_gap';
        })?.val;

        var options = info?.settings?.edit_spacing?.fields?.[0]?.options || [];
        var selectedOpt = selected
            ? options.find(function(item) { return String(item?.slug) === String(selected); })
            : options.find(function(item) { return item?.default; });

        var fromSlug = this.gapSlugToMm(selectedOpt?.slug, info);
        if (Number.isFinite(fromSlug)) {
            return fromSlug;
        }

        var n = parseFloat(selected || '');
        if (Number.isFinite(n) && n >= 0) {
            return n;
        }

        return 9;
    },

    getSlatHeightRowLimits: function() {
        var cfg = this.slatHeightRowConfig || {};
        var minRows = parseInt(cfg.minRows, 10);
        var maxRows = parseInt(cfg.maxRows, 10);
        if (!Number.isFinite(minRows) || minRows < 1) {
            minRows = 5;
        }
        if (!Number.isFinite(maxRows) || maxRows < minRows) {
            maxRows = 40;
        }
        return { minRows: minRows, maxRows: maxRows };
    },

    getSlatHeightEndAllowanceMm: function() {
        var cfg = this.slatHeightRowConfig || {};
        var n = parseInt(cfg.endAllowanceMm, 10);
        return Number.isFinite(n) ? n : 3;
    },


    /** Raw slat gap slug from Step 2 or segment storage (for pitch math). */
    getSlatGapSlugRaw: function(custom_fence, info) {
        var el = this.slatReadingSavedSection ? null : document.querySelector('[data-section="2"] [name="slat_gap"]');
        if (el && el.value !== undefined && el.value !== null && String(el.value).trim() !== '') {
            return String(el.value).trim();
        }
        var editSpacing = (custom_fence || []).find(function(item) {
            return item && item.control_key === 'edit_spacing';
        });
        var selected = editSpacing?.settings?.find(function(item) {
            return item && item.key === 'slat_gap';
        })?.val;
        if (selected !== undefined && selected !== null && String(selected).trim() !== '') {
            return String(selected).trim();
        }
        var options = info?.settings?.edit_spacing?.fields?.[0]?.options || [];
        var def = options.find(function(item) {
            return item && item.default;
        });
        if (def && def.slug !== undefined && def.slug !== null && String(def.slug).trim() !== '') {
            return String(def.slug).trim();
        }
        return '';
    },

    /** Slat size pitch mm from option slug (65.3 / 90.3) for panel row/height formulas (M7). */
    getSlatSizePitchMm: function(custom_fence, tabRow0, slugNorm) {
        var slugVal = '';
        try {
            slugVal = this.getSlatSizeValForStep2(custom_fence, tabRow0, slugNorm) || '';
        } catch (e) {}
        var n = parseFloat(String(slugVal).trim());
        if (Number.isFinite(n) && n > 0) {
            return n;
        }
        return 65.3;
    },

    /**
     * Slat Planner V6 pitch inputs for panel height / row count (F80/F81).
     * BOM/cart still uses integer getSizeMm / getGapMm separately.
     */
    resolveSlatPanelPitchInputs: function(context, slug) {
        context = context || {};
        var slugNorm =
            slug && typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(slug)
                : String(
                      slug ||
                          context.tabInfo?.[0]?.fence ||
                          context.tabInfo?.[0]?.style ||
                          ''
                  );
        var fenceInfo = context.fenceInfo || [];
        var tabRow0 = context.tabInfo && context.tabInfo[0] ? context.tabInfo[0] : null;
        var infoMeta = null;
        try {
            if (typeof fc_data !== 'undefined' && slugNorm && fc_data[slugNorm]) {
                infoMeta = fc_data[slugNorm];
            }
        } catch (eInfo) {}
        var sizePitch = this.getSlatSizePitchMm(fenceInfo, tabRow0, slugNorm);
        var gapSlugRaw = this.getSlatGapSlugRaw(fenceInfo, infoMeta);
        var gapPitch = this.gapSlugToPitchMm(gapSlugRaw, slugNorm);
        if (!Number.isFinite(gapPitch)) {
            gapPitch = this.gapSlugToPitchMm(String(this.getGapMm(fenceInfo, infoMeta)), slugNorm);
        }
        if (!Number.isFinite(gapPitch)) {
            gapPitch = 9.3;
        }
        return {
            sizePitch: sizePitch,
            gapPitch: gapPitch
        };
    },


    /**
     * @deprecated Use resolveSlatPanelPitchInputs — kept for callers expecting gap/size ints.
     */
    resolveSlatPanelHeightInputs: function(context, slug) {
        var pitch = this.resolveSlatPanelPitchInputs(context, slug);
        return {
            slatGap: pitch.gapPitch,
            slatSize: pitch.sizePitch,
            sizePitch: pitch.sizePitch,
            gapPitch: pitch.gapPitch
        };
    },

    /**
     * Calculated panel height (mm) for Step 3 labels / visuals — not the Step 2 max height.
     */
    resolveSlatPanelHeightMm: function(context, calc, opts) {
        opts = opts || {};
        context = context || {};
        var slug =
            context.tabInfo?.[0]?.fence ||
            context.tabInfo?.[0]?.style ||
            (typeof getSelectedFenceData === 'function' ? getSelectedFenceData().slug : '');
        var maxH =
            opts.forGate && this.isMainSlatSlug(slug)
                ? this.resolveGateSlatHeightMm(context, calc)
                : this.resolveSlatFenceHeightMm(context, calc);
        if (!Number.isFinite(maxH) || maxH <= 0) {
            return 0;
        }
        var pitch = this.resolveSlatPanelPitchInputs(context, slug);
        return this.computeSlatPanelHeightMmFromMaxHeight(maxH, pitch.sizePitch, pitch.gapPitch, slug);
    },

    /** Gate Options modal: the Gate Height number box's min/max (mm). The fence's since Nov 2026; it stopped at 2,240. */
    getGateModalFenceHeightBoundsMm: function() {
        return this.getStep2FenceHeightBoundsMm();
    },

    enableGateModalHeightQtyButtons: function() {
        $('.custom-gate .fc-gate-modal-max-height .fencing-qty-btn').removeClass('disabled');
    },

    validateGateModalCustomWidthField: function(el) {
        if (!el || el.name !== 'width') {
            return { valid: true, message: '' };
        }
        if (el.disabled || el.readOnly) {
            return { valid: true, message: '' };
        }
        var raw = String(el.value || '').trim();
        if (!raw) {
            return { valid: false, message: 'Please enter the amount' };
        }
        var val = parseInt(raw.replace(/,/g, ''), 10);
        if (!Number.isFinite(val) || val <= 0) {
            return { valid: false, message: 'Invalid value' };
        }
        var min = parseInt(el.getAttribute('data-min') || '', 10);
        var max = parseInt(el.getAttribute('data-max') || '', 10);
        if (Number.isFinite(min) && val < min) {
            return {
                valid: false,
                message: ' Invalid ' + HELPER.number_format(min) + 'mm min'
            };
        }
        if (Number.isFinite(max) && val > max) {
            return {
                valid: false,
                message: ' Invalid ' + HELPER.number_format(max) + 'mm max'
            };
        }
        return { valid: true, message: '' };
    },

    /**
     * Slat Gate Options: Calculate enabled when Gate Height is valid and (STD or valid Custom width).
     */
    canSubmitGateModalCalculate: function() {
        if (typeof getSelectedFenceData !== 'function') {
            return false;
        }
        var fd = getSelectedFenceData();
        if (!this.isMainSlatSlug(fd.slug)) {
            return true;
        }

        var ghEl = this.getGateMaxFenceHeightEl();
        if (ghEl && !ghEl.disabled) {
            if (!this.validateMaxFenceHeightField(ghEl).valid) {
                return false;
            }
        }

        var useStdEl = document.querySelector('.custom-gate [name="use_std"]');
        if (useStdEl && useStdEl.checked) {
            return true;
        }

        var widthEl = document.querySelector('.custom-gate [name="width"]');
        if (!widthEl) {
            return false;
        }
        return this.validateGateModalCustomWidthField(widthEl).valid;
    },

    syncGateModalCalculateButtonState: function() {
        if (typeof getSelectedFenceData !== 'function') {
            return;
        }
        var fd = getSelectedFenceData();
        if (!this.isMainSlatSlug(fd.slug)) {
            return;
        }

        var $btn = $('.custom-gate .fc-gate-modal-calculate-btn');
        if (!$btn.length) {
            return;
        }

        var can = this.canSubmitGateModalCalculate();
        if (can) {
            $btn.removeAttr('disabled')
                .removeClass('disabled btn-light')
                .addClass('btn-dark');
        } else {
            $btn.attr('disabled', 'disabled')
                .removeClass('btn-dark')
                .addClass('btn-light disabled');
        }
    },

    //----------------------------------------------------------------------------------

    /** Step 2 numeric Fence Height min/max (mm). */
    getStep2FenceHeightBoundsMm: function() {
        var cfg = this.slatHeightRowConfig || {};
        var min = parseInt(cfg.minHeightMm, 10);
        var max = parseInt(cfg.maxHeightMm, 10);
        if (!Number.isFinite(min) || min < 1) {
            min = 199;
        }
        if (!Number.isFinite(max) || max < min) {
            max = 5800;
        }
        return { min: min, max: max };
    },

    /**
     * Fence height (mm) for a given slat row count, face size, and gap (65mm table: 5 rows @ 5mm gap = 348mm).
     */
    computeFenceHeightMmFromRowCount: function(rowCount, slatSizeMm, gapMm) {
        var n = Math.round(Number(rowCount));
        var s = Number(slatSizeMm);
        var g = Number(gapMm);
        var pitch = s + g;
        if (!Number.isFinite(n) || n < 1 || !Number.isFinite(pitch) || pitch <= 0 || !Number.isFinite(g) || g < 0) {
            return null;
        }
        return Math.round(n * pitch - g + this.getSlatHeightEndAllowanceMm());
    },

    /**
     * Slat row count from fence height (inverse of computeFenceHeightMmFromRowCount).
     */
    countSlatRowsFromHeightMm: function(maxHMm, slatSizeMm, gapMm) {
        var h = Number(maxHMm);
        var s = Number(slatSizeMm);
        var g = Number(gapMm);
        var pitch = s + g;
        var allowance = this.getSlatHeightEndAllowanceMm();
        if (!Number.isFinite(h) || h <= 0 || !Number.isFinite(pitch) || pitch <= 0 || !Number.isFinite(g) || g < 0) {
            return 0;
        }
        var rows = Math.floor((h + g - allowance) / pitch);
        return rows < 1 ? 0 : rows;
    },

    /**
     * Planner label only: whole mm from titles like "12mm" or numeric slugs (incl. legacy 9.3).
     */
    getGapDisplayLabelMm: function(custom_fence, info) {
        var editSpacing = custom_fence?.find?.(function(item) {
            return item?.control_key === 'edit_spacing';
        });
        var selected = editSpacing?.settings?.find?.(function(item) {
            return item?.key === 'slat_gap';
        })?.val;

        var options = info?.settings?.edit_spacing?.fields?.[0]?.options || [];
        var selectedOpt = selected
            ? options.find(function(item) { return String(item?.slug) === String(selected); })
            : options.find(function(item) { return item?.default; });

        var title = selectedOpt?.title;
        if (typeof title === 'string') {
            var tm = title.match(/(\d+)\s*mm/i);
            if (tm) return tm[1];
        }

        var slugGap = parseFloat(selectedOpt?.slug);
        if (Number.isFinite(slugGap) && slugGap >= 0) {
            return String(Math.round(slugGap));
        }

        return '9';
    },

    //----------------------------------------------------------------------------------

    /** Step 2 `[name="slat_gap"]` value: saved fields, then segment `edit_spacing` (only if style never saved). */
    getSlatGapValForStep2: function(custom_fence, tabRow0, slugNorm) {
        var restored = [];
        if (typeof fcStep2RestoreFieldsForStyle === 'function' && tabRow0) {
            restored = fcStep2RestoreFieldsForStyle(tabRow0, slugNorm) || [];
        }
        var hasStyleSnapshot =
            tabRow0 &&
            tabRow0.fieldsByStyle &&
            Object.prototype.hasOwnProperty.call(tabRow0.fieldsByStyle, slugNorm);
        for (var i = 0; i < restored.length; i++) {
            if (restored[i] && restored[i].name === 'slat_gap') {
                var rv = restored[i].value;
                if (rv !== undefined && rv !== null && String(rv) !== '') {
                    return String(rv);
                }
                if (hasStyleSnapshot) {
                    return '';
                }
            }
        }
        if (hasStyleSnapshot) {
            return '';
        }

        var editSpacing = (custom_fence || []).find(function(item) {
            return item && item.control_key === 'edit_spacing';
        });
        if (!editSpacing || !editSpacing.settings) {
            return '';
        }

        var byKey = editSpacing.settings.find(function(item) {
            return item && item.key === 'slat_gap';
        });
        if (byKey && byKey.val !== undefined && byKey.val !== null && String(byKey.val) !== '') {
            return String(byKey.val);
        }

        var legacy = editSpacing.settings[0];
        if (legacy && legacy.val !== undefined && legacy.val !== null && String(legacy.val) !== '') {
            return String(legacy.val);
        }

        return '';
    },

    //----------------------------------------------------------------------------------

    /** Write Step 2 slat gap into `custom_fence-{tab}-{slug}` (`edit_spacing` / `slat_gap`). */
    persistSlatGapFromStep2: function(tab, slug, val) {
        if (!this.isSlatLike(slug)) {
            return;
        }
        if (tab === undefined || tab === null) {
            return;
        }

        var slugNorm =
            typeof normalizeFenceStyleSlug === 'function' ? normalizeFenceStyleSlug(slug) : String(slug || '');
        var rawVal = val !== undefined && val !== null ? String(val).trim() : '';
        var itemKey = 'custom_fence-' + tab + '-' + slugNorm;
        var cf = [];
        try {
            cf = typeof readCustomFenceSegment === 'function'
                ? readCustomFenceSegment(tab, slugNorm)
                : JSON.parse(localStorage.getItem(itemKey) || '[]');
        } catch (e) {
            cf = [];
        }
        if (!Array.isArray(cf)) {
            cf = [];
        }

        var settings = rawVal ? [{ key: 'slat_gap', val: rawVal }] : [];
        var filtered = cf.filter(function(item) {
            return item && item.control_key !== 'edit_spacing';
        });

        if (rawVal) {
            filtered.push({
                id: slugNorm,
                control_key: 'edit_spacing',
                settings: settings
            });
        }

        try {
            localStorage.setItem(itemKey, JSON.stringify(filtered));
        } catch (e2) {}
    },

    //----------------------------------------------------------------------------------

    /**
     * Ordered gap rows for Step 2 (placeholder first). Avoids object-key iteration putting "" last after "0","5",…
     */
    buildSlatGapSelectOptions: function(info) {
        var rows = [{ value: '', label: 'Select Gap' }];
        var opts = info?.settings?.edit_spacing?.fields?.[0]?.options || [];
        for (var oi = 0; oi < opts.length; oi++) {
            var opt = opts[oi];
            if (!opt || opt.slug === undefined || opt.slug === null) {
                continue;
            }
            rows.push({
                value: String(opt.slug),
                label: opt.title || String(opt.slug) + 'mm'
            });
        }
        return rows;
    },

    populateSlatGapStep2Select: function(rows) {
        var $sel = $('[data-section="2"] [name="slat_gap"]');
        if (!$sel.length || !rows || !rows.length) {
            return;
        }
        $sel.empty();
        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            if (!row) {
                continue;
            }
            $sel.append(
                $('<option>', {
                    value: row.value != null ? String(row.value) : '',
                    text: row.label || ''
                })
            );
        }
    },

    ensureStep2SlatSelectRow: function() {
        var $field = $('[data-section="2"] .step-2_field');
        var $gap = $('[data-section="2"] [name="slat_gap"]').closest('.fc-input-container');
        var $size = $('[data-section="2"] [name="slat_size"]').closest('.fc-input-container');
        if (!$field.length || (!$gap.length && !$size.length)) {
            return;
        }
        var $row = $field.children('.fc-step2-slat-select-row');
        if (!$row.length) {
            $row = $('<div class="row fc-step2-slat-select-row g-2 align-items-start mb-2"></div>');
            $field.prepend($row);
        }
        if ($size.length) {
            $size.removeClass('mb-2').addClass('col-md-6 col-6');
            $row.append($size);
        }
        if ($gap.length) {
            $gap.removeClass('mb-2').addClass('col-md-6 col-6');
            $row.append($gap);
        }
    },

    /** Restore Step 2 height/pair slots before fence fields are rebuilt. */
    resetStep2SlatFieldLayout: function() {
        var $section = $('[data-section="2"]');
        var $field = $section.find('.step-2_field');
        var $row = $section.find('.fc-step2-slat-height-row');
        if (!$row.length) {
            return;
        }

        var $heightSlot = $row.find('.fc-step2-height-slot');
        var $pairSlot = $row.find('.fc-step2-pair-slot');

        $heightSlot.children('.fc-input-container').appendTo($field);
        $pairSlot.children('.fc-input-container').appendTo($field);

        var $gateInPair = $pairSlot.children('.fc-step2-gate-only');
        if ($gateInPair.length) {
            $gateInPair.insertAfter($row);
        }

        $heightSlot.empty();
        $pairSlot.empty();
        $row.addClass('d-none');
        this.syncStep2BlocksSpacingBeforeOverall();
    },

    /**
     * Step 2 left column: margin below the last field block before Overall Length (e.g. Gate ONLY alone).
     */
    syncStep2BlocksSpacingBeforeOverall: function() {
        var $col = $('[data-section="2"] .fencing-section--step2 .col-lg-5').first();
        if (!$col.length) {
            return;
        }

        $col.children('.step-2_field, .fc-step2-slat-height-row, .fc-step2-gate-only').removeClass(
            'fc-step2-spacer-before-overall'
        );

        var $visible = $col.children().filter(function() {
            var $el = $(this);
            if ($el.hasClass('fc-input-container')) {
                return false;
            }
            if ($el.hasClass('step-label') || $el.hasClass('fencing-content-title')) {
                return false;
            }
            if ($el.hasClass('step-2_field')) {
                return $el.children().length > 0;
            }
            if ($el.hasClass('fc-step2-slat-height-row')) {
                return !$el.hasClass('d-none');
            }
            if ($el.hasClass('fc-step2-gate-only')) {
                return !$el.hasClass('d-none');
            }
            return false;
        });

        if ($visible.length) {
            $visible.last().addClass('fc-step2-spacer-before-overall');
        }
    },

    /**
     * Mark height row when only one column is filled (extra space before Overall Length).
     */
    syncStep2HeightRowSlotCount: function($row, $heightSlot, $pairSlot) {
        if (!$row || !$row.length) {
            return;
        }
        var count = 0;
        if ($heightSlot && $heightSlot.children().length) {
            count += 1;
        }
        if ($pairSlot && $pairSlot.children().length) {
            count += 1;
        }
        $row.toggleClass('fc-step2-row--single', count === 1);
        $row.toggleClass('fc-step2-row--double', count >= 2);
    },

    /**
     * Barr: Fence Height + Gate ONLY in one row (two columns).
     */
    ensureStep2BarrHeightGateRow: function() {
        var $section = $('[data-section="2"]');
        var $field = $section.find('.step-2_field');
        var $row = $section.find('.fc-step2-slat-height-row');
        if (!$row.length || !$field.length) {
            return;
        }

        var $heightSlot = $row.find('.fc-step2-height-slot');
        var $pairSlot = $row.find('.fc-step2-pair-slot');
        var $height = $section.find('[name="fence_height"]').closest('.fc-input-container');
        var $pair = $section.find('.fc-step2-gate-only');

        if (!$height.length || !$pair.length || $pair.hasClass('d-none')) {
            this.resetStep2SlatFieldLayout();
            return;
        }

        this.moveStep2HeightPairIntoRow($height, $pair, $heightSlot, $pairSlot, {
            pairIsInfill: false
        });
        $row.removeClass('d-none');

        if ($section.is(':visible')) {
            this.reinitStep2SlatSelect2($section.find('[name="fence_height"]'));
        }

        this.syncStep2HeightRowSlotCount($row, $heightSlot, $pairSlot);
        this.syncStep2BlocksSpacingBeforeOverall();
    },

    /**
     * Step 2 two-column row: height field (left) + gate only or panel count (right).
     * Slat Infill: Fence Height | Number of Panels.
     * Slat: Fence Height | Gate ONLY.
     * Barr: Fence Height | Gate ONLY.
     */
    ensureStep2SlatHeightPairRow: function(slug) {
        var slugNorm =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(slug || '')
                : String(slug || '');

        if (slugNorm === 'barr') {
            this.ensureStep2BarrHeightGateRow();
            return;
        }

        var $section = $('[data-section="2"]');
        var $field = $section.find('.step-2_field');
        var $row = $section.find('.fc-step2-slat-height-row');
        if (!$row.length || !$field.length) {
            return;
        }

        var $heightSlot = $row.find('.fc-step2-height-slot');
        var $pairSlot = $row.find('.fc-step2-pair-slot');
        var $height = $section.find('[name="max_fence_height"]').closest('.fc-input-container');
        var isInfill = slugNorm === 'slat_fence_infill';
        var isMainSlat = slugNorm === 'slat' || slugNorm === 'slat_fence';

        if (!this.isSlatLike(slugNorm) || !$height.length) {
            this.resetStep2SlatFieldLayout();
            return;
        }

        var $pair = null;
        if (isInfill) {
            $pair = $section.find('[name="panel_count"]').closest('.fc-input-container');
            if (!$pair.length) {
                this.resetStep2SlatFieldLayout();
                return;
            }
        } else if (isMainSlat) {
            $pair = $section.find('.fc-step2-gate-only');
            if (!$pair.length || $pair.hasClass('d-none')) {
                this.resetStep2SlatFieldLayout();
                return;
            }
        } else {
            this.resetStep2SlatFieldLayout();
            return;
        }

        this.moveStep2HeightPairIntoRow($height, $pair, $heightSlot, $pairSlot, {
            pairIsInfill: isInfill
        });
        $row.removeClass('d-none');
        this.syncStep2HeightRowSlotCount($row, $heightSlot, $pairSlot);
        this.syncStep2BlocksSpacingBeforeOverall();
    },

    /** Move height + right column (gate only or panel count) into the Step 2 pair row slots. */
    moveStep2HeightPairIntoRow: function($height, $pair, $heightSlot, $pairSlot, opts) {
        opts = opts || {};
        var pairIsInfill = !!opts.pairIsInfill;

        var heightNeedsMove = !$height.parent().is($heightSlot);
        var pairNeedsMove = !$pair.parent().is($pairSlot);

        if (heightNeedsMove || pairNeedsMove) {
            var $selects = $height.find('select');
            if ($pair && $pair.find) {
                $selects = $selects.add($pair.find('select'));
            }
            if (typeof fcDestroyStep2Select2 === 'function') {
                fcDestroyStep2Select2($selects);
            }
        }

        if (heightNeedsMove) {
            $height.removeClass('mb-2').addClass('mb-0 w-100');
            $heightSlot.empty().append($height);
        }

        if (pairNeedsMove) {
            $pairSlot.empty();
            if (pairIsInfill) {
                $pair.removeClass('mb-2').addClass('mb-0 w-100');
                $pairSlot.append($pair);
            } else {
                $pairSlot.append($pair);
            }
        }
    },

    /** Destroy/rebuild Step 2 Select2 widgets (safe after DOM layout moves). */
    reinitStep2SlatSelect2: function($selects) {
        var $section = $('[data-section="2"]');
        if (!$section.length) {
            return;
        }

        var $targets =
            $selects && $selects.length
                ? $selects
                : $section.find('[name="slat_gap"], [name="slat_size"], select[name="max_fence_height"]');

        if (typeof fcDestroyStep2Select2 === 'function') {
            fcDestroyStep2Select2($targets);
        }

        if (!$section.is(':visible')) {
            return;
        }

        if (typeof fcInitStep2Select2 === 'function') {
            fcInitStep2Select2($targets);
        }
    },

    /**
     * Step 2 is often hidden during `extra_fields()`; init Select2 after it is shown.
     */
    scheduleStep2SlatSelect2AfterVisible: function(slug, tabRow0, opts) {
        opts = opts || {};
        var self = this;
        var fdThen = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;

        function run() {
            self.reinitStep2SlatSelect2();
            // The delayed run can land on another section: restoring this one's height there had the next save
            // write it over that section's own, so plans with mixed heights swapped them.
            var fdNow = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
            var moved = !!(fdThen && fdNow && (fdNow.tab !== fdThen.tab || fdNow.slug !== fdThen.slug));
            if (!opts.skipRestore && !moved) {
                self.restoreStep2MaxFenceHeightAfterStep2Init(slug, tabRow0);
            }
        }

        var $section = $('[data-section="2"]');
        if ($section.length && $section.is(':visible')) {
            run();
            return;
        }

        setTimeout(run, 280);
    },

    buildSlatSizeSelectOptions: function(info) {
        var formEntry = (info?.form || []).find(function(f) {
            return f && f.slug === 'slat_size';
        });
        if (formEntry && Array.isArray(formEntry.slat_size_rows) && formEntry.slat_size_rows.length) {
            return formEntry.slat_size_rows;
        }

        var rows = [{ value: '', label: 'Select Slat Size' }];
        var fields = info?.settings?.panel_options?.fields || [];
        var sizeField = null;
        for (var fi = 0; fi < fields.length; fi++) {
            if (fields[fi] && fields[fi].slug === 'slat_size') {
                sizeField = fields[fi];
                break;
            }
        }
        var opts = sizeField?.options || [];
        for (var oi = 0; oi < opts.length; oi++) {
            var opt = opts[oi];
            if (!opt || opt.slug === undefined || opt.slug === null) {
                continue;
            }
            rows.push({
                value: String(opt.slug),
                label: opt.title || String(opt.slug) + 'mm'
            });
        }
        return rows;
    },

    populateSlatSizeStep2Select: function(rows) {
        var $sel = $('[data-section="2"] [name="slat_size"]');
        if (!$sel.length || !rows || !rows.length) {
            return;
        }
        $sel.empty();
        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            if (!row) {
                continue;
            }
            $sel.append(
                $('<option>', {
                    value: row.value != null ? String(row.value) : '',
                    text: row.label || ''
                })
            );
        }
    },

    getSlatSizeValForStep2: function(custom_fence, tabRow0, slugNorm) {
        var restored = [];
        if (typeof fcStep2RestoreFieldsForStyle === 'function' && tabRow0) {
            restored = fcStep2RestoreFieldsForStyle(tabRow0, slugNorm) || [];
        }
        var hasStyleSnapshot =
            tabRow0 &&
            tabRow0.fieldsByStyle &&
            Object.prototype.hasOwnProperty.call(tabRow0.fieldsByStyle, slugNorm);
        for (var i = 0; i < restored.length; i++) {
            if (restored[i] && restored[i].name === 'slat_size') {
                var rv = restored[i].value;
                if (rv !== undefined && rv !== null && String(rv) !== '') {
                    return String(rv);
                }
                if (hasStyleSnapshot) {
                    return '';
                }
            }
        }
        if (hasStyleSnapshot) {
            return '';
        }

        var panelOpts = (custom_fence || []).find(function(item) {
            return item && item.control_key === 'panel_options';
        });
        if (panelOpts && panelOpts.settings) {
            var byKey = panelOpts.settings.find(function(item) {
                return item && item.key === 'slat_size';
            });
            if (byKey && byKey.val !== undefined && byKey.val !== null && String(byKey.val) !== '') {
                return String(byKey.val);
            }
        }

        return '';
    },

    persistSlatSizeFromStep2: function(tab, slug, val) {
        if (!this.isSlatLike(slug)) {
            return;
        }
        if (tab === undefined || tab === null) {
            return;
        }

        var slugNorm =
            typeof normalizeFenceStyleSlug === 'function' ? normalizeFenceStyleSlug(slug) : String(slug || '');
        var rawVal = val !== undefined && val !== null ? String(val).trim() : '';
        var itemKey = 'custom_fence-' + tab + '-' + slugNorm;
        var cf = [];
        try {
            cf =
                typeof readCustomFenceSegment === 'function'
                    ? readCustomFenceSegment(tab, slugNorm)
                    : JSON.parse(localStorage.getItem(itemKey) || '[]');
        } catch (e) {
            cf = [];
        }
        if (!Array.isArray(cf)) {
            cf = [];
        }

        var panelRow = cf.find(function(item) {
            return item && item.control_key === 'panel_options';
        });
        var settings = panelRow && Array.isArray(panelRow.settings) ? panelRow.settings.slice() : [];
        settings = settings.filter(function(item) {
            return item && item.key !== 'slat_size';
        });

        if (rawVal) {
            settings.push({ key: 'slat_size', val: rawVal });
        }

        var filtered = cf.filter(function(item) {
            return item && item.control_key !== 'panel_options';
        });

        if (settings.length) {
            filtered.push({
                id: slugNorm,
                control_key: 'panel_options',
                settings: settings
            });
        }

        try {
            localStorage.setItem(itemKey, JSON.stringify(filtered));
        } catch (e2) {}
    },

    /** Saved Step 2 max_fence_height from `fieldsByStyle` (survives page reload). */
    getMaxFenceHeightValForStep2: function(tabRow0, slug) {
        if (!tabRow0) {
            return '';
        }
        var restored = [];
        if (typeof fcStep2RestoreFieldsForStyle === 'function') {
            restored = fcStep2RestoreFieldsForStyle(tabRow0, slug) || [];
        } else if (tabRow0.fields && tabRow0.fields.length) {
            restored = tabRow0.fields;
        }
        for (var i = 0; i < restored.length; i++) {
            if (restored[i] && restored[i].name === 'max_fence_height') {
                var rv = restored[i].value;
                if (rv !== undefined && rv !== null && String(rv) !== '') {
                    return String(rv);
                }
            }
        }
        return '';
    },

    getStep2MaxFenceHeightEl: function() {
        return document.querySelector('[data-section="2"] [name="max_fence_height"]');
    },

    /** Apply a height (mm) to a Fence Height or Gate Height control (number box or dropdown). */
    applyMaxFenceHeightValue: function(el, preservedMm) {
        if (!el) {
            return false;
        }
        if (el.tagName === 'INPUT') {
            var n = parseInt(preservedMm, 10);
            if (!Number.isFinite(n) || n <= 0) {
                return false;
            }
            el.value = String(n);
            return true;
        }
        if (el.tagName === 'SELECT') {
            return this.applyMaxFenceHeightSelectValue(el, preservedMm);
        }
        return false;
    },

    /** Apply a saved height (mm) to the Step 2 select, adding an option when needed. */
    applyMaxFenceHeightSelectValue: function(el, preservedMm) {
        if (!el || el.tagName !== 'SELECT') {
            return false;
        }
        var preserved = parseInt(preservedMm, 10);
        if (!Number.isFinite(preserved) || preserved <= 0) {
            return false;
        }

        var found = false;
        for (var i = 0; i < el.options.length; i++) {
            if (el.options[i].value === String(preserved)) {
                found = true;
                break;
            }
        }
        if (!found) {
            // A height typed before the list (an older quote) goes in among the listed ones, in order.
            var $opt = $('<option>', { value: String(preserved), text: preserved + 'mm' });
            var $taller = $(el)
                .children('option')
                .filter(function() {
                    return parseInt(this.value, 10) > preserved;
                })
                .first();
            if ($taller.length) {
                $opt.insertBefore($taller);
            } else {
                $(el).append($opt);
            }
        }
        el.value = String(preserved);
        if ($(el).data('select2')) {
            $(el).trigger('change.select2');
        }
        return true;
    },

    /**
     * After Step 2 markup + Select2 init (and height/panel row layout), re-apply saved Fence Height.
     */
    restoreStep2MaxFenceHeightAfterStep2Init: function(slug, tabRow0) {
        if (!this.isSlatLike(slug)) {
            return;
        }

        var el = this.getStep2MaxFenceHeightEl();
        if (!el) {
            return;
        }

        var saved = this.getMaxFenceHeightValForStep2(tabRow0, slug);
        if (!saved) {
            return;
        }

        if (el.tagName === 'INPUT') {
            this.refreshStep2MaxFenceHeightBounds({});
            el = this.getStep2MaxFenceHeightEl();
            if (!el) {
                return;
            }
            this.applyMaxFenceHeightValue(el, saved);
            return;
        }

        if (el.disabled || el.tagName !== 'SELECT') {
            return;
        }

        if (!this.isStep2SlatGapAndSizeReady() || !this.isStep2SlatSizeAndGapAsSaved(tabRow0, slug)) {
            return;
        }

        if (el.options.length <= 1) {
            // Never the default reset here: it cleared a saved height that is not on the list.
            this.refreshMaxFenceHeightSelect({ resetHeightIfInvalid: false });
            el = this.getStep2MaxFenceHeightEl();
            if (!el || el.disabled) {
                return;
            }
        }

        if (!this.applyMaxFenceHeightSelectValue(el, parseInt(saved, 10))) {
            return;
        }

        this.reinitStep2SlatSelect2($(el));
    },

    /** Persist Fence Height (mm) to tab `fieldsByStyle` (Slat / Slat Infill). */
    persistMaxFenceHeightFromStep2: function(tab, slug, val) {
        if (!this.isSlatLike(slug)) {
            return;
        }
        if (tab === undefined || tab === null) {
            return;
        }

        var slugNorm =
            typeof normalizeFenceStyleSlug === 'function' ? normalizeFenceStyleSlug(slug) : String(slug || '');
        var rawVal = val !== undefined && val !== null ? String(val).trim() : '';

        var tabInfo = [];
        try {
            var raw = localStorage.getItem('custom_fence-' + tab);
            tabInfo = raw ? JSON.parse(raw) : [];
        } catch (e) {
            tabInfo = [];
        }
        if (!tabInfo[0]) {
            return;
        }

        tabInfo[0].fieldsByStyle = tabInfo[0].fieldsByStyle || {};
        var fields = tabInfo[0].fieldsByStyle[slugNorm];
        fields = Array.isArray(fields) ? fields.slice() : [];

        fields = fields.filter(function(item) {
            return item && item.name !== 'max_fence_height';
        });
        if (rawVal) {
            fields.push({ name: 'max_fence_height', value: rawVal });
        }

        tabInfo[0].fieldsByStyle[slugNorm] = fields;

        var activeSlug =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(tabInfo[0].style || '')
                : String(tabInfo[0].style || '');
        if (activeSlug === slugNorm) {
            tabInfo[0].fields = fields;
        }

        try {
            localStorage.setItem('custom_fence-' + tab, JSON.stringify(tabInfo));
        } catch (e2) {}

        this.resetPostLengthForNewHeight(tab, slugNorm, rawVal);
    },

    // A Post Length pick belongs to the fence height it was made at: a new height puts the section back on the recommended
    // post (asked for Nov 2026). Every saved height passes persistMaxFenceHeightFromStep2(), so the pick is dropped here.
    resetPostLengthForNewHeight: function(tab, slug, heightVal) {
        var heightMm = parseInt(String(heightVal || '').replace(/,/g, ''), 10);
        if (!this.isMainSlatSlug(slug) || !Number.isFinite(heightMm) || heightMm <= 0) {
            return;
        }
        var key = 'custom_fence-' + tab + '-' + slug,
            rows = [];
        try {
            rows = JSON.parse(localStorage.getItem(key) || '[]');
        } catch (e) {}
        var row = (Array.isArray(rows) ? rows : []).find(function(item) {
                return item && item.control_key === 'post_options';
            }),
            saved = (Array.isArray(row?.settings) ? row.settings : []).find(function(item) {
                return item && item.key === 'post_length';
            }),
            pick = this.slatPostLengthPick(saved?.val);
        if (!pick.stock || pick.height === heightMm) {
            return;
        }
        saved.val = '';
        try {
            localStorage.setItem(key, JSON.stringify(rows));
        } catch (e2) {
            return;
        }
        // A pick from before picks carried their height cannot be told from a changed one: it goes without a word.
        if (pick.height !== null && typeof popupToast === 'function') {
            popupToast(
                'Post Length reset',
                'The fence height changed, so this section is back on the recommended post. You can pick another in Post Options.',
                'POST-LEN'
            );
        }
    },

    hydrateStep2SlatSizeSelect: function(slug, tabRow0, custom_fence, info, opts) {
        opts = opts || {};
        if (!this.isSlatLike(slug)) {
            return;
        }

        var rows = this.buildSlatSizeSelectOptions(info);
        this.populateSlatSizeStep2Select(rows);

        var val = opts.skipValues ? '' : this.getSlatSizeValForStep2(custom_fence, tabRow0, slug);
        $('[data-section="2"] [name="slat_size"]').val(val !== undefined && val !== null ? String(val) : '');
    },

    hydrateStep2SlatSelects: function(slug, tabRow0, custom_fence, info, opts) {
        opts = opts || {};
        if (!this.isSlatLike(slug)) {
            return;
        }
        this.hydrateStep2SlatGapSelect(slug, tabRow0, custom_fence, info, opts);
        this.hydrateStep2SlatSizeSelect(slug, tabRow0, custom_fence, info, opts);
        this.ensureStep2SlatSelectRow();
        // Layout row before enabling height + Select2 (moving a Select2 node breaks clicks).
        this.ensureStep2SlatHeightPairRow(slug);
        this.syncStep2MaxFenceHeightDisabledState(slug);
        this.reinitStep2SlatSelect2();
    },

    // True while Step 2 shows the section's saved slat size and gap. The saved height is one of that pair's heights:
    // put back under a size or gap changed since, it came up as a height their list does not have.
    isStep2SlatSizeAndGapAsSaved: function(tabRow0, slug) {
        if (!tabRow0 || typeof fcReadTabRowStep2Field !== 'function') {
            return true;
        }
        return ['slat_size', 'slat_gap'].every(function(name) {
            var el = document.querySelector('[data-section="2"] [name="' + name + '"]');
            var saved = fcReadTabRowStep2Field(tabRow0, slug, name);
            return !el || !saved || String(el.value) === String(saved);
        });
    },

    /** True when Step 2 slat gap and slat size both have a selection (not placeholder). */
    isStep2SlatGapAndSizeReady: function() {
        var gapEl = document.querySelector('[data-section="2"] [name="slat_gap"]');
        var sizeEl = document.querySelector('[data-section="2"] [name="slat_size"]');
        if (!gapEl && !sizeEl) {
            return true;
        }
        if (gapEl && !this.validateSlatGapField(gapEl).valid) {
            return false;
        }
        if (sizeEl && !this.validateSlatSizeField(sizeEl).valid) {
            return false;
        }
        return true;
    },

    /**
     * Ensure the Fence Height select has a "Select height" placeholder and it is visibly selected.
     */
    seedMaxFenceHeightPlaceholder: function(el, opts) {
        opts = opts || {};
        el = el || document.querySelector('[data-section="2"] [name="max_fence_height"]');
        if (!el || el.tagName !== 'SELECT') {
            return;
        }

        var hasPlaceholder = false;
        for (var i = 0; i < el.options.length; i++) {
            if (el.options[i].value === '') {
                hasPlaceholder = true;
                break;
            }
        }
        if (!hasPlaceholder) {
            var $ph = $('<option>', { value: '', text: 'Select height' });
            if (el.options.length) {
                $(el).prepend($ph);
            } else {
                $(el).append($ph);
            }
        }

        var current = (el.value || '').toString().trim();
        if (opts.force || current === '') {
            for (var j = 0; j < el.options.length; j++) {
                if (el.options[j].value === '') {
                    el.selectedIndex = j;
                    el.value = '';
                    break;
                }
            }
        }
    },

    /**
     * Step 2 Fence Height: always enabled (numeric input). Updates min/max from slat gap + size matrix.
     */
    syncStep2MaxFenceHeightDisabledState: function(slug, opts) {
        opts = opts || {};
        if (!this.isSlatLike(slug)) {
            return;
        }

        var el = this.getStep2MaxFenceHeightEl();
        if (!el) {
            return;
        }

        var $wrap = $(el).closest('.fc-input-container');

        if (el.tagName === 'INPUT') {
            el.disabled = false;
            el.removeAttribute('aria-disabled');
            $wrap.removeClass('fc-step2-field--disabled');
            if (!opts.skipRefresh) {
                this.refreshStep2MaxFenceHeightBounds({
                    gapSlug: opts.gapSlug,
                    sizeSlug: opts.sizeSlug,
                    resetHeightIfInvalid: opts.resetHeightIfInvalid
                });
            }
            this.notifyStep2MaxFenceHeightChanged(el);
        } else if (el.tagName === 'SELECT') {
            var ready = this.isStep2SlatGapAndSizeReady();
            if (!ready) {
                el.disabled = true;
                el.setAttribute('aria-disabled', 'true');
                $wrap.addClass('fc-step2-field--disabled');
                if (typeof fcDestroyStep2Select2 === 'function') {
                    fcDestroyStep2Select2($(el));
                }
                $(el).empty();
                el.removeAttribute('data-fc-heights');
                this.seedMaxFenceHeightPlaceholder(el, { force: true });
                $wrap.find('.fc-input-msg').removeClass('fcim-show').html('');
                // Drawn as its neighbours are while it waits for a slat size and gap.
                this.reinitStep2SlatSelect2($(el));
            } else {
                el.disabled = false;
                el.removeAttribute('aria-disabled');
                $wrap.removeClass('fc-step2-field--disabled');
                if (!opts.skipRefresh) {
                    this.refreshMaxFenceHeightSelect({ resetHeightIfInvalid: false });
                    this.ensureMaxFenceHeightPlaceholderOrValidOption(el);
                }
                this.notifyStep2MaxFenceHeightChanged(el);
            }
        }

        try {
            if (typeof updateCalculateButtonByStep2Completeness === 'function') {
                updateCalculateButtonByStep2Completeness();
            }
        } catch (eBtn) {}
    },

    /** After gap/size change: refresh height options + validation (original modal-save behaviour). */
    notifyStep2MaxFenceHeightChanged: function(el) {
        el = el || document.querySelector('[data-section="2"] [name="max_fence_height"]');
        if (!el || el.disabled) {
            return;
        }
        try {
            if (typeof maxFenceHeightValidation === 'function') {
                maxFenceHeightValidation.call(el, { target: el });
            }
        } catch (eVal) {}
    },

    validateSlatSizeField: function(el) {
        if (!el) {
            return { valid: false, message: 'Please select a slat size' };
        }
        var raw = String(el.value || '').trim();
        if (!raw) {
            return { valid: false, message: 'Please select a slat size' };
        }
        return { valid: true, message: '' };
    },

    //----------------------------------------------------------------------------------

    hydrateStep2SlatGapSelect: function(slug, tabRow0, custom_fence, info, opts) {
        opts = opts || {};
        if (!this.isSlatLike(slug)) {
            return;
        }

        var rows = this.buildSlatGapSelectOptions(info);
        this.populateSlatGapStep2Select(rows);

        var val = opts.skipValues ? '' : this.getSlatGapValForStep2(custom_fence, tabRow0, slug);
        $('[data-section="2"] [name="slat_gap"]').val(val !== undefined && val !== null ? String(val) : '');
    },

    //----------------------------------------------------------------------------------

    validateSlatGapField: function(el) {
        if (!el) {
            return { valid: false, message: 'Please select a slat gap' };
        }
        var raw = String(el.value || '').trim();
        if (!raw) {
            return { valid: false, message: 'Please select a slat gap' };
        }
        return { valid: true, message: '' };
    },

    //----------------------------------------------------------------------------------

    mmToPx: function(mm) {
        var baseMargin = FENCE.get('item', 'base_margin') || 0.1;
        return Math.max(1, Math.round(mm * baseMargin));
    },

    /**
     * First line of panel size label on Step 3 / project plan: calculated slat panel height (e.g. 2458H).
     */
    getPanelLabelFenceHeightLineHtml: function(slug, calc, opts) {
        opts = opts || {};
        if (!this.isSlatLike(slug)) return '';
        var context = opts.context || {};
        var h = Math.round(
            Number(
                this.resolveSlatPanelHeightMm(context, calc, {
                    forGate: !!(opts.forGate && this.isMainSlatSlug(slug))
                })
            )
        );
        if (!Number.isFinite(h) || h <= 0) return '';
        return '<span class="fc-panel-fence-height">' + String(h) + 'H</span><br>';
    },

    //----------------------------------------------------------------------------------

    getGateMaxFenceHeightEl: function() {
        return document.querySelector(
            '.fc-gate-modal-max-height [name="gate_max_fence_height"], .custom-gate [name="gate_max_fence_height"]'
        );
    },

    /**
     * Gate panel height (mm) from committed gate segment fields only (not live modal typing).
     * Falls back to Step 2 fence height when unset.
     */
    resolveGateSlatHeightMm: function(context, calc) {
        context = context || {};

        var fd = {
            slug: context.tabInfo?.[0]?.fence || context.tabInfo?.[0]?.style || '',
            info: context.fenceInfo || [],
            tabInfo: context.tabInfo
        };
        if (this.isMainSlatSlug(fd.slug) && this.isStep2GateOnlyActive(fd)) {
            var gateRowGo = (context.fenceInfo || []).find(function(item) {
                return item && item.control_key === 'gate';
            });
            var fieldsGo = gateRowGo?.settings?.fields || [];
            for (var ggi = 0; ggi < fieldsGo.length; ggi++) {
                if (fieldsGo[ggi]?.key === 'gate_max_fence_height') {
                    var ggv = parseInt(String(fieldsGo[ggi].val || '').replace(/,/g, ''), 10);
                    if (Number.isFinite(ggv) && ggv > 0) {
                        return ggv;
                    }
                }
            }
            var savedStep2 = parseInt(
                String(this.getMaxFenceHeightValForStep2(context.tabInfo?.[0], fd.slug) || '').replace(/,/g, ''),
                10
            );
            if (Number.isFinite(savedStep2) && savedStep2 > 0) {
                return savedStep2;
            }
        }

        var gateRow = (context.fenceInfo || []).find(function(item) {
            return item && item.control_key === 'gate';
        });
        var fields = gateRow?.settings?.fields || [];
        for (var gi = 0; gi < fields.length; gi++) {
            if (fields[gi]?.key === 'gate_max_fence_height') {
                var gv = parseInt(String(fields[gi].val || '').replace(/,/g, ''), 10);
                if (Number.isFinite(gv) && gv > 0) {
                    return gv;
                }
            }
        }

        return this.resolveSlatFenceHeightMm(context, calc);
    },

    persistGateMaxFenceHeightToGateFields: function(tab, slug, rawVal) {
        if (tab === undefined || tab === null || !slug) {
            return;
        }
        var val = rawVal === undefined || rawVal === null ? '' : String(rawVal).trim();
        try {
            var key = 'custom_fence-' + tab + '-' + slug;
            var cf = JSON.parse(localStorage.getItem(key) || 'null');
            if (!Array.isArray(cf)) {
                return;
            }
            for (var i = 0; i < cf.length; i++) {
                if (cf[i].control_key !== 'gate' || !cf[i].settings) {
                    continue;
                }
                if (!Array.isArray(cf[i].settings.fields)) {
                    cf[i].settings.fields = [];
                }
                var found = false;
                for (var j = 0; j < cf[i].settings.fields.length; j++) {
                    if (cf[i].settings.fields[j]?.key === 'gate_max_fence_height') {
                        cf[i].settings.fields[j].val = val;
                        cf[i].settings.fields[j].tag = 'input';
                        found = true;
                        break;
                    }
                }
                if (!found && val !== '') {
                    cf[i].settings.fields.push({
                        key: 'gate_max_fence_height',
                        tag: 'input',
                        val: val
                    });
                }
            }
            localStorage.setItem(key, JSON.stringify(cf));
        } catch (eStore) {}
    },

    refreshGateModalMaxFenceHeightBounds: function(opts) {
        opts = opts || {};
        if (typeof getSelectedFenceData !== 'function') {
            return;
        }
        var fd = getSelectedFenceData();
        if (!this.isMainSlatSlug(fd.slug)) {
            return;
        }
        var el = this.getGateMaxFenceHeightEl();
        if (!el || el.tagName !== 'INPUT') {
            return;
        }
        var bounds = this.getGateModalFenceHeightBoundsMm();
        el.setAttribute('data-min', String(bounds.min));
        el.setAttribute('data-max', String(bounds.max));
    },

    syncGateModalMaxFenceHeightVisibility: function() {
        var row = document.querySelector('.fc-gate-modal-gate-only-height-row');
        var col = document.querySelector('.fc-gate-modal-max-height');
        if (!row && !col) {
            return;
        }
        // Main Slat always shows Gate Height in the modal (including Step 2 Gate ONLY).
        var show = false;
        if (typeof getSelectedFenceData === 'function') {
            var fd = getSelectedFenceData();
            show = this.isMainSlatSlug(fd.slug);
        }
        if (col) {
            col.style.display = show ? '' : 'none';
        }
        var goCol = row ? row.querySelector('.select-gate_only')?.closest('.col-sm-6') : null;
        if (goCol) {
            goCol.classList.toggle('col-sm-12', !show);
            goCol.classList.toggle('col-sm-6', show);
        }
        if (!show) {
            var el = this.getGateMaxFenceHeightEl();
            if (el) {
                el.value = '';
            }
        }
    },

    hydrateGateModalMaxFenceHeight: function() {
        if (typeof getSelectedFenceData !== 'function') {
            return;
        }
        var fd = getSelectedFenceData();
        if (!this.isMainSlatSlug(fd.slug)) {
            return;
        }
        var el = this.getGateMaxFenceHeightEl();
        if (!el) {
            return;
        }
        el = this.ensureGateModalHeightSelect(fd, el);
        this.refreshGateModalMaxFenceHeightBounds({});

        var saved = '';
        var gateRow = (fd.info || []).find(function(item) {
            return item && item.control_key === 'gate';
        });
        var fields = gateRow?.settings?.fields || [];
        for (var i = 0; i < fields.length; i++) {
            if (fields[i]?.key === 'gate_max_fence_height' && fields[i].val !== undefined && fields[i].val !== '') {
                saved = String(fields[i].val);
                break;
            }
        }
        if (!saved && this.isStep2GateOnlyActive(fd)) {
            var step2Mm = this.getMaxFenceHeightMm();
            if (Number.isFinite(step2Mm) && step2Mm > 0) {
                saved = String(step2Mm);
            }
        }
        if (!saved) {
            saved = this.getMaxFenceHeightValForStep2(fd.tabInfo?.[0], fd.slug) || '';
        }
        if (saved) {
            var n = parseInt(saved, 10);
            var bounds = this.getGateModalFenceHeightBoundsMm();
            if (Number.isFinite(n) && n > 0) {
                // Only the number box keeps to a range: held to it, a listed height over it became an item of its own.
                if (el.tagName === 'INPUT') {
                    n = Math.min(Math.max(n, bounds.min), bounds.max);
                }
                this.applyMaxFenceHeightValue(el, n);
            }
        }

        this.enableGateModalHeightQtyButtons();
        this.syncGateModalCalculateButtonState();
        this.syncGateAlignField();
    },

    /** Gate Alignment (asked for Nov 2026): Bottom keeps a gate of another height on the fence's ground line, Top lines it up at the top. */
    resolveGateAlign: function(context) {
        var gateRow = ((context && context.fenceInfo) || []).find(function(item) {
            return item && item.control_key === 'gate';
        });
        var row = (gateRow?.settings?.fields || []).find(function(field) {
            return field && field.key === 'gate_align';
        });
        return row && row.val === 'top' ? 'top' : 'bottom';
    },

    gateAlignFieldHtml: function() {
        var pick = function(val, word, rest) {
            return '<div class="col-md-4 col-12 px-1">' +
                '<div class="fc-select-2 fc-select-left fc-gate-modal-field fc-gate-align__pick w-100" data-val="' + val +
                '" role="radio" aria-checked="false" tabindex="0"><p class="mb-0"><strong>' + word + '</strong> ' + rest + '</p></div></div>';
        };
        return '<div class="fc-form-field fc-gate-align mb-2" name="gate_align" type="choice_option" value="bottom" role="radiogroup" ' +
            'aria-label="Gate alignment"><div class="fw-bold small mb-1">Gate Alignment</div>' +
            '<div class="row g-2">' + pick('bottom', 'BOTTOM', 'Aligned') + pick('top', 'TOP', 'Aligned') + pick('same', 'SAME', 'Height') +
            '</div><p class="fc-gate-align__note mb-0"></p></div>';
    },

    // Under Gate Height while the gate's height differs from the fence's; hidden, both gate writers carry its value. SAME Height
    // (asked for Nov 2026) is no value: it gives the gate the fence's height and stays picked until the gate's height moves off it.
    syncGateAlignField: function() {
        var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null,
            $row = $('#fc-control-modal .fc-gate-modal-gate-only-height-row');
        if (!fd || !this.isMainSlatSlug(fd.slug) || !$row.length) {
            return;
        }
        var $field = $('#fc-control-modal .fc-form-field[name="gate_align"]');
        if (!$field.length) {
            $field = $(this.gateAlignFieldHtml()).attr('value', this.resolveGateAlign({ fenceInfo: fd.info || [] }));
            $row.after($field);
        }
        var gateMm = parseInt(String($('#fc-control-modal [name="gate_max_fence_height"]').val() || '').replace(/,/g, ''), 10),
            fenceMm = this.readStep2MaxFenceHeightMm({ lenient: true }),
            gateOnly = this.isStep2GateOnlyActive(fd) || $('#fc-control-modal [name="gate_only"]').prop('checked'),
            diff = Number.isFinite(gateMm) && Number.isFinite(fenceMm) ? gateMm - fenceMm : 0,
            align = $field.attr('value') === 'top' ? 'top' : 'bottom',
            mm = this.formatPostMm(Math.abs(diff));
        if (diff !== 0) {
            $field.attr('data-same', null).attr('data-gate-was', gateMm);
        }
        var on = $field.attr('data-same') === '1' ? 'same' : align;
        $field.toggle(!gateOnly && (diff !== 0 || on === 'same'));
        $field.find('.fc-gate-align__pick').each(function() {
            var picked = $(this).attr('data-val') === on;
            $(this).toggleClass('fc-selected', picked).attr('aria-checked', picked ? 'true' : 'false');
        });
        $field.find('.fc-gate-align__note').text(on === 'same'
            ? 'The gate now takes the fence\'s height, ' + this.formatPostMm(fenceMm) + ', and follows it. Bottom or Top puts it back to ' +
                this.formatPostMm(parseInt($field.attr('data-gate-was'), 10)) + '.'
            : diff > 0
            ? (align === 'top'
                ? 'The gate lines up with the fence top and reaches ' + mm + ' lower, for ground that drops at the gate.'
                : 'Gate and fence stand on one ground line, and the gate rises ' + mm + ' above the fence.')
            : (align === 'top'
                ? (this.slatGateHasEndPost()
                    ? 'The gate lines up with the fence top, and its end post stands ' + mm + ' higher, for ground that rises at the gate.'
                    : 'The gate lines up with the fence top, which leaves ' + mm + ' more gap under it.')
                : 'Gate and fence stand on one ground line, and the gate\'s top sits ' + mm + ' below the fence.'));
    },

    // Hinge Position is a single gate's (asked for Dec 2026): a double hangs a leaf off each post. Hidden, the gate save carries it.
    syncGateHingeField: function() {
        var $field = $('#fc-control-modal .fc-form-field[name="gate_hinge_side"]');
        if (!$field.length) {
            return;
        }
        var fd = typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        $field.closest('.fencing-modal-area').toggle(!this.resolveGateTypeIsDouble(fd));
    },

    /** A Gate Alignment tile was picked: stored with the gate's fields and the fence redrawn, as a Gate Height pick is. */
    pickGateAlign: function($pick) {
        var $field = $pick.closest('.fc-form-field[name="gate_align"]'),
            val = $pick.attr('data-val'),
            el = this.getGateMaxFenceHeightEl();
        if (!$field.length) {
            return;
        }
        // SAME Height puts the fence's height in Gate Height; Bottom or Top straight after it put back the height it replaced.
        var heightMm = val === 'same'
            ? this.readStep2MaxFenceHeightMm({ lenient: true })
            : ($field.attr('data-same') === '1' ? parseInt($field.attr('data-gate-was'), 10) : NaN);
        $field.attr('data-same', val === 'same' ? '1' : null);
        if (val !== 'same') {
            $field.attr('value', val === 'top' ? 'top' : 'bottom');
        }
        if (el && heightMm > 0 && this.applyMaxFenceHeightValue(el, heightMm)) {
            $(el).closest('.fc-input-container').find('.fc-input-msg').first().removeClass('fcim-show').html('');
            this.syncGateModalCalculateButtonState();
        }
        this.syncGateAlignField();
        FENCE.call('update_custom_fence', 'gate');
        // That save stored the fence's height as the gate's own: cleared, the gate follows the fence as an untouched gate does.
        var fd = val === 'same' && typeof getSelectedFenceData === 'function' ? getSelectedFenceData() : null;
        if (fd) {
            this.persistGateMaxFenceHeightToGateFields(fd.tab, fd.slug, '');
        }
    },

    // The Summary's gate line for the choice: only where the gate's height differs from the fence's, as on the drawing.
    gateAlignSummaryLine: function(context, calc) {
        var fenceMm = this.resolveSlatFenceHeightMm(context, calc),
            gateMm = this.resolveGateSlatHeightMm(context, calc);
        if (!(fenceMm > 0) || !(gateMm > 0) || fenceMm === gateMm) {
            return '';
        }
        return 'Alignment: ' + (this.resolveGateAlign(context) === 'top' ? 'Top' : 'Bottom');
    },

    // Gate Height as a dropdown where the Slat settings list GO's heights: the fence's own list, all of it.
    ensureGateModalHeightSelect: function(fd, el) {
        if (!this.slatListedHeightsMap(fd && fd.slug)) {
            return el;
        }
        if (el.tagName !== 'SELECT') {
            var $select = $('<select>', {
                name: 'gate_max_fence_height',
                class: 'form-select fc-gate-max-fence-height-select fc-form-field'
            });
            $(el).closest('.fencing-measurement-box').replaceWith($select);
            el = $select[0];
        }
        var gapMm = this.resolveStep2GapMmForHeight({}, fd.info || [], fd.data);
        var slatMm = this.resolveStep2SlatMmForHeight({}, fd.info || [], fd.data, fd.slug);
        var heights = this.getMaxFenceHeightOptions(slatMm, gapMm, fd.slug);
        $(el).empty().append($('<option>', { value: '', text: 'Select height' }));
        heights.forEach(function(h) {
            $(el).append($('<option>', { value: String(h), text: h + 'mm' }));
        });
        return el;
    },

    /**
     * Read Step 2 Fence Height (mm). `lenient` skips disabled/validation gates (Step 3 display + cart).
     */
    readStep2MaxFenceHeightMm: function(opts) {
        opts = opts || {};
        // A saved section is being read (withSavedSection): the box on screen holds another section's height.
        if (this.slatReadingSavedSection) {
            return null;
        }
        var el = this.getStep2MaxFenceHeightEl();
        if (!el) {
            return null;
        }
        if (!opts.lenient && el.disabled) {
            return null;
        }
        if (!opts.lenient) {
            if (el.tagName === 'INPUT' && !this.validateMaxFenceHeightField(el).valid) {
                return null;
            }
            if (el.tagName === 'SELECT' && !this.validateMaxFenceHeightField(el).valid) {
                return null;
            }
        }

        var n = parseInt(String(el.value || '').replace(/,/g, ''), 10);
        return Number.isFinite(n) && n > 0 ? n : null;
    },

    getMaxFenceHeightMm: function() {
        return this.readStep2MaxFenceHeightMm({ lenient: false });
    },

    /**
     * Fence height (mm) for slat row / BOM math — one source for Step 3 labels and cart.
     * Live Step 2 input → calculate_fences height → saved tab fields.
     */
    resolveSlatFenceHeightMm: function(context, calc) {
        context = context || {};

        try {
            var dom = this.readStep2MaxFenceHeightMm({ lenient: true });
            if (Number.isFinite(dom) && dom > 0) {
                return dom;
            }
        } catch (eDom) {}

        var fromCalc = parseInt(String(calc?.fence_size?.height ?? '').replace(/,/g, ''), 10);
        if (Number.isFinite(fromCalc) && fromCalc > 0) {
            return fromCalc;
        }

        try {
            var tab0 = context.tabInfo?.[0];
            if (tab0 && typeof fcReadTabRowStep2Field === 'function') {
                var slugNorm =
                    tab0.fence ||
                    tab0.style ||
                    (typeof getSelectedFenceData === 'function' ? getSelectedFenceData().slug : '');
                var fromStore = parseInt(
                    String(fcReadTabRowStep2Field(tab0, slugNorm, 'max_fence_height') || '').replace(
                        /,/g,
                        ''
                    ),
                    10
                );
                if (Number.isFinite(fromStore) && fromStore > 0) {
                    return fromStore;
                }
            }
        } catch (eStore) {}

        var fromCtx = parseInt(String(this.getContextFieldValue(context, 'max_fence_height', '')), 10);
        if (Number.isFinite(fromCtx) && fromCtx > 0) {
            return fromCtx;
        }

        try {
            var tabRow = context.tabInfo?.[0];
            if (tabRow) {
                var resolved = this.resolveCalcFenceHeights([tabRow]);
                var h = parseInt(String(resolved?.maxFenceHeight || '').replace(/,/g, ''), 10);
                if (Number.isFinite(h) && h > 0) {
                    return h;
                }
            }
        } catch (eTab) {}

        return 0;
    },

    /**
     * Heights (mm) on offer for a slat size + gap, shortest first: the style's listed heights (slatHeightOptionsMm), which
     * for Slat Infill are its own list before Slat's. The fence's and the gate's dropdown alike, with no top.
     */
    getMaxFenceHeightOptions: function(slatMm, gapMm, fenceSlug) {
        var g = Number(gapMm);
        if (!Number.isFinite(g) || g < 0) {
            return [];
        }
        var gapPitch = this.gapSlugToPitchMm(String(g));
        return this.slatHeightOptionsMm(
            Math.round(Number(slatMm)) >= 80 ? 90.3 : 65.3,
            Number.isFinite(gapPitch) ? gapPitch : g,
            fenceSlug
        );
    },

    /**
     * Set min/max (mm) on Fence Height numeric input from slat gap + slat size matrix (no preset option list).
     */
    refreshStep2MaxFenceHeightBounds: function(opts) {
        opts = opts || {};
        var fd = getSelectedFenceData();
        if (!this.isSlatLike(fd.slug)) {
            return;
        }

        var el = this.getStep2MaxFenceHeightEl();
        if (!el || el.tagName !== 'INPUT') {
            return;
        }

        var bounds;
        if (this.isMainSlatSlug(fd.slug) && this.isStep2GateOnlyActive(fd)) {
            bounds = this.getGateModalFenceHeightBoundsMm();
        } else {
            var custom_fence = fd.info || [];
            var info = fd.data;

            var gapMm = this.resolveStep2GapMmForHeight(opts, custom_fence, info);
            var slatMm = this.resolveStep2SlatMmForHeight(opts, custom_fence, info, fd.slug);

            bounds = this.getStep2FenceHeightBoundsMm();
        }
        el.setAttribute('data-min', String(bounds.min));
        el.setAttribute('data-max', String(bounds.max));

        if (opts.resetHeightIfInvalid !== false) {
            var cur = parseInt(el.value, 10);
            var minB = parseInt(el.getAttribute('data-min') || '', 10);
            var maxB = parseInt(el.getAttribute('data-max') || '', 10);
            if (
                Number.isFinite(cur) &&
                ((Number.isFinite(minB) && cur < minB) || (Number.isFinite(maxB) && cur > maxB))
            ) {
                el.value = '';
                try {
                    this.persistMaxFenceHeightFromStep2(fd.tab, fd.slug, '');
                } catch (eClr) {}
            }
        }

        try {
            var toPersist = (el.value || '').toString().trim();
            if (toPersist) {
                this.persistMaxFenceHeightFromStep2(fd.tab, fd.slug, toPersist);
            }
        } catch (ePersist) {}
    },

    resolveStep2GapMmForHeight: function(opts, custom_fence, info) {
        var gapMm = null;
        if (opts.gapSlug !== undefined && opts.gapSlug !== null && String(opts.gapSlug).trim() !== '') {
            gapMm = this.gapSlugToMm(opts.gapSlug, info);
        }
        if (!Number.isFinite(gapMm)) {
            gapMm = this.getStep2SlatGapMm(info);
        }
        if (!Number.isFinite(gapMm)) {
            gapMm = this.getGapMm(custom_fence, info);
        }
        return gapMm;
    },

    resolveStep2SlatMmForHeight: function(opts, custom_fence, info, slug) {
        var slatMm = null;
        if (opts.sizeSlug !== undefined && opts.sizeSlug !== null && String(opts.sizeSlug).trim() !== '') {
            var sizeN = parseFloat(opts.sizeSlug);
            if (Number.isFinite(sizeN)) {
                slatMm = sizeN >= 80 ? 90 : 65;
            }
        }
        if (!Number.isFinite(slatMm)) {
            slatMm = this.getStep2SlatSizeMm();
        }
        if (!Number.isFinite(slatMm)) {
            slatMm = this.getSizeMm(custom_fence, 65, slug);
        }
        return slatMm;
    },

    /**
     * Fill the Fence Height dropdown from Step 2 slat gap + slat size (the number box only gets its bounds).
     * @param {object} [opts] — optional `gapSlug`, `sizeSlug` (from change handler); `resetHeightIfInvalid` clears a height the new list lacks.
     */
    refreshMaxFenceHeightSelect: function(opts) {
        opts = opts || {};
        var fd = getSelectedFenceData();
        if (!this.isSlatLike(fd.slug)) return;

        var el = this.getStep2MaxFenceHeightEl();
        if (!el) {
            return;
        }

        if (el.tagName === 'INPUT') {
            this.refreshStep2MaxFenceHeightBounds(opts);
            return;
        }

        if (el.tagName !== 'SELECT' || el.disabled) return;

        if (!this.isStep2SlatGapAndSizeReady()) {
            return;
        }

        var custom_fence = fd.info || [];
        var info = fd.data;

        var gapMm = this.resolveStep2GapMmForHeight(opts, custom_fence, info);
        var slatMm = this.resolveStep2SlatMmForHeight(opts, custom_fence, info, fd.slug);

        var heights = this.getMaxFenceHeightOptions(slatMm, gapMm, fd.slug);

        var preserved = parseInt(el.value, 10);
        var savedMm = this.isStep2SlatSizeAndGapAsSaved(fd.tabInfo && fd.tabInfo[0], fd.slug)
            ? parseInt(this.getMaxFenceHeightValForStep2(fd.tabInfo && fd.tabInfo[0], fd.slug), 10)
            : NaN;
        if (!Number.isFinite(preserved)) {
            preserved = savedMm;
        }

        // Same list and a listed height already picked: left alone, a rebuild takes the keyboard focus off the dropdown.
        var listKey = [slatMm, gapMm].join('|');
        var rebuild = el.getAttribute('data-fc-heights') !== listKey || heights.indexOf(parseInt(el.value, 10)) === -1;

        if (rebuild) {
            $(el).empty();
            $(el).append($('<option>', { value: '', text: 'Select height' }));
            heights.forEach(function(h) {
                $(el).append($('<option>', { value: String(h), text: h + 'mm' }));
            });
            el.setAttribute('data-fc-heights', listKey);

            // The section's saved height under its saved size and gap stays, listed or not: picking the same gap
            // again dropped an older quote's typed height.
            var resetInvalid = opts.resetHeightIfInvalid !== false && preserved !== savedMm;
            var hasHeight = Number.isFinite(preserved) && preserved > 0;
            if (hasHeight && heights.indexOf(preserved) !== -1) {
                el.value = String(preserved);
            } else if (hasHeight && !resetInvalid) {
                // A height that is not on the list (typed on an older quote) is its own item until another is picked.
                this.applyMaxFenceHeightSelectValue(el, preserved);
            } else {
                // A new slat size or gap leaves the saved height with its saved size and gap until Calculate.
                this.seedMaxFenceHeightPlaceholder(el, { force: true });
            }
        }

        try {
            var toPersist = (el.value || '').toString().trim();
            if (toPersist) {
                this.persistMaxFenceHeightFromStep2(fd.tab, fd.slug, toPersist);
            }
        } catch (ePersistRefresh) {}

        if (rebuild) {
            this.reinitStep2SlatSelect2($(el));
        }
    },

    /** Step 2: Slat Gap changed — refresh Fence Height option list for the new gap. */
    onStep2SlatGapChanged: function(fd, gapSlug) {
        if (!fd || !this.isSlatLike(fd.slug)) {
            return;
        }
        this.syncStep2MaxFenceHeightDisabledState(fd.slug, {
            skipRefresh: true,
            gapSlug: gapSlug,
            resetHeightIfInvalid: true
        });
        this.refreshMaxFenceHeightSelect({
            gapSlug: gapSlug,
            resetHeightIfInvalid: true
        });
        this.notifyStep2MaxFenceHeightChanged();
    },

    /** Step 2: Slat Size changed — refresh Fence Height min/max for the new size. */
    onStep2SlatSizeChanged: function(fd, sizeSlug) {
        if (!fd || !this.isSlatLike(fd.slug)) {
            return;
        }
        this.syncStep2MaxFenceHeightDisabledState(fd.slug, {
            skipRefresh: true,
            sizeSlug: sizeSlug,
            resetHeightIfInvalid: true
        });
        this.refreshMaxFenceHeightSelect({
            sizeSlug: sizeSlug,
            resetHeightIfInvalid: true
        });
        this.notifyStep2MaxFenceHeightChanged();
    },

    /**
     * After reload / restore, keep "Select height" selected unless the current value matches an option.
     */
    ensureMaxFenceHeightPlaceholderOrValidOption: function(el) {
        el = el || document.querySelector('[data-section="2"] [name="max_fence_height"]');
        if (!el || el.tagName !== 'SELECT') return;

        var current = (el.value || '').toString().trim();
        if (current === '') {
            this.seedMaxFenceHeightPlaceholder(el, { force: true });
            return;
        }

        var ok = false;
        for (var i = 0; i < el.options.length; i++) {
            var opt = el.options[i];
            if (opt.value === current && opt.value !== '') {
                ok = true;
                break;
            }
        }

        if (!ok) {
            this.seedMaxFenceHeightPlaceholder(el, { force: true });
        }
    },

    //----------------------------------------------------------------------------------

    getSizeMm: function(custom_fence, fallback, slug) {
        var defaultVal = Number.isFinite(parseFloat(fallback)) ? parseFloat(fallback) : 65;

        var domSize = this.getStep2SlatSizeMm();
        if (Number.isFinite(domSize)) {
            return domSize;
        }

        var slugNorm =
            slug && typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(slug)
                : String(slug || 'slat');

        try {
            // The selected tab is the one on screen, so a saved section brings its own row (withSavedSection).
            var fd = !this.slatReadingSavedSection && typeof getSelectedFenceData === 'function' ? getSelectedFenceData(slugNorm) : null;
            var tabRow0 = this.slatReadingSavedSection ? this.slatSavedTabRow0 : fd?.tabInfo?.[0];
            var step2Val = this.getSlatSizeValForStep2(custom_fence || fd?.info || [], tabRow0, slugNorm);
            if (step2Val) {
                var fromStep2 = parseFloat(step2Val);
                if (Number.isFinite(fromStep2)) {
                    return fromStep2 >= 80 ? 90 : 65;
                }
            }
        } catch (eStep2) {}

        var panelOpt = custom_fence?.find?.(function(item) {
            return item?.control_key === 'panel_options';
        });
        var raw = panelOpt?.settings?.find?.(function(item) {
            return item?.key === 'slat_size';
        })?.val;

        var n = parseFloat(raw || '');
        if (Number.isFinite(n)) return n >= 80 ? 90 : 65;

        return defaultVal;
    },

    //----------------------------------------------------------------------------------

    getWidthDimensionOffset: function(fd) {
        var slug = fd?.slug;
        if (!this.isSlatLike(slug)) return 0;

        var wdf = '';
        try {
            var panelOpts = fd?.info?.find(function(item) {
                return item.control_key === 'panel_options';
            });
            var stored = panelOpts?.settings?.find(function(item) {
                return item?.key === 'width_dimension_from';
            })?.val;
            if (stored !== undefined && stored !== null && stored !== '') {
                wdf = String(stored);
            }
        } catch (err) {}

        if (!wdf) {
            wdf = $('[name="width_dimension_from"]:checked').val() || $('[name="width_dimension_from"]').val() || '';
        }

        if (!wdf && fd?.tabInfo?.[0]?.fields) {
            var found = fd.tabInfo[0].fields.find(function(item) {
                return item?.name === 'width_dimension_from';
            });
            wdf = found?.value;
        }

        var offset = parseInt(wdf, 10);
        if (!Number.isFinite(offset)) {
            // Keep in sync with the "Width Dimension From" field default (Outside Width).
            offset = -2;
        }

        var postW = parseInt(FENCE.get(slug, 'post'), 10);
        if (Number.isFinite(postW) && Math.abs(offset) <= 5) {
            offset = offset * postW;
        }

        return offset;
    },

    /**
     * An outside-to-outside length on the line the customer types to: Outside Width (the default)
     * as is, Centre-line Width half a post less at each end that has a post. The gate minimums
     * (getStdGateMinOverallPhysicalMm, computeDisplayOverallFromGateLeafMm) are outside to outside,
     * and written straight into a Centre-line box they read 50mm longer than the gate run they stand for.
     */
    outsideToTypedLineMm: function(fd, outsideMm) {
        var mm = parseInt(outsideMm, 10);
        if (!Number.isFinite(mm) || !fd || !this.isSlatLike(fd.slug)) {
            return outsideMm;
        }
        var postW = parseInt(FENCE.get(fd.slug, 'post'), 10);
        var offset = this.getWidthDimensionOffset(fd);
        if (!Number.isFinite(postW) || !Number.isFinite(offset)) {
            return outsideMm;
        }
        // A No Post end has no centre to measure to: two No Post ends set a 1,015 gate run to 965.
        var postEnds = 2 - Math.round((parseInt(FENCE.minus_posts(fd.info || []), 10) || 0) / postW);
        return mm - ((2 * postW + offset) * Math.max(0, postEnds)) / 2;
    },

    //----------------------------------------------------------------------------------

    getDisplayOverallLength: function(slug, calculatedOverall, widthDimensionOffset) {
        if (this.isSlatLike(slug)) {
            return parseInt(calculatedOverall, 10) - parseInt(widthDimensionOffset || 0, 10);
        }
        return calculatedOverall;
    },

    //----------------------------------------------------------------------------------

    getHeightKeyFromMax: function(maxHeight) {
        var h = parseInt(maxHeight, 10);
        if (!Number.isFinite(h) || h <= 0) return 1200;
        if (h <= 1100) return 1000;
        if (h <= 1500) return 1200;
        return 1800;
    },

    /**
     * Main Slat only: stock post length tier (mm) from Step 2 Fence Height.
     * Tiers: <=1800, <=2400, else 6000 (products.csv slat_post+50x50_* rows; no 50x50 post is made in 2700).
     */
    getSlatPostHeightTierMm: function(fenceHeightMm) {
        var h = parseInt(fenceHeightMm, 10);
        if (!Number.isFinite(h) || h <= 0) {
            return 2400;
        }
        if (h <= 1800) {
            return 1800;
        }
        if (h <= 2400) {
            return 2400;
        }
        return 6000;
    },

    /** Main Slat only: catalog slug for 50×50 post from Fence Height (mm). */
    getSlatPostCatalogSlugFromFenceHeightMm: function(fenceHeightMm) {
        var tier = this.getSlatPostHeightTierMm(fenceHeightMm);
        return 'slat_post+50x50_' + tier;
    },

    /** Resolve Fence Height (mm) then post catalog slug (main Slat planner sections only). */
    resolveSlatPostCatalogSlug: function(context, calc) {
        if (!this.isMainSlatSlug(context?.tabInfo?.[0]?.fence || context?.tabInfo?.[0]?.style || '')) {
            return '';
        }
        var fenceHm = this.resolveSlatFenceHeightMm(context, calc);
        var gateHm = this.resolveGateSlatHeightMm(context, calc);
        var heightMm = this.resolveSlatPostHeightMm(context, calc, { slug: context?.tabInfo?.[0]?.fence }, null, fenceHm, gateHm);
        return this.getSlatPostCatalogSlugFromFenceHeightMm(heightMm);
    },

    //----------------------------------------------------------------------------------

    resolveCalcFenceHeights: function(custom_fence_tab) {
        var domMaxH = this.readStep2MaxFenceHeightMm({ lenient: true });
        var maxHeight = Number.isFinite(domMaxH) && domMaxH > 0 ? domMaxH : '';

        var tab0 = custom_fence_tab?.[0];
        if (!maxHeight && tab0 && typeof fcReadTabRowStep2Field === 'function') {
            var slugNorm = tab0.fence || tab0.style || '';
            var stored = fcReadTabRowStep2Field(tab0, slugNorm, 'max_fence_height');
            if (stored) {
                maxHeight = stored;
            }
        }

        if (!maxHeight) {
            var filteredMaxHeight = tab0?.fields?.filter(function(item) {
            return item.name == 'max_fence_height';
        });
        var savedMaxHeight = filteredMaxHeight?.[0]?.value || '';
            maxHeight = savedMaxHeight || '';
        }

        var fenceHeightKey = this.getHeightKeyFromMax(maxHeight);
        var panelWidthHeightKey = fenceHeightKey === 1000 ? 1200 : fenceHeightKey;

        return {
            maxFenceHeight: maxHeight,
            fenceHeight: fenceHeightKey,
            panelWidthHeightKey: panelWidthHeightKey
        };
    },

    //----------------------------------------------------------------------------------

    getCustomGateLimits: function(args = {}) {
        var slug = args.slug;
        var panelOptionsData = args.panelOptionsData || {};
        var fenceHeight = args.fenceHeight;
        var maxFenceHeight = args.maxFenceHeight;
        var tabInfo = args.tabInfo || [];
        var postWidth = parseInt(args.postWidth, 10);

        var panelOpts = panelOptionsData?.size?.width_based_height;
        var fallbackWidth = panelOptionsData?.size?.width ?? panelOptionsData?.size?.default ?? 0;
        var maxWidth = 0;

        if (panelOpts && fenceHeight && panelOpts[fenceHeight] !== undefined) {
            maxWidth = parseInt(panelOpts[fenceHeight], 10) - postWidth;
        } else {
            maxWidth = parseInt(fallbackWidth, 10) - postWidth;
        }

        if (!Number.isFinite(maxWidth) || maxWidth <= 0) {
            maxWidth = 0;
        }

        if (this.isSlatLike(slug)) {
            var maxHEl = this.isMainSlatSlug(slug)
                ? this.getGateMaxFenceHeightEl() || this.getStep2MaxFenceHeightEl()
                : this.getStep2MaxFenceHeightEl();
            var maxInvalid = maxHEl && !this.validateMaxFenceHeightField(maxHEl).valid;
            if (maxInvalid) {
                var gateFields = tabInfo?.[0]?.fields || [];
                var gateRow = (args.fenceInfo || []).find(function(item) {
                    return item?.control_key === 'gate';
                });
                var savedGateH = gateRow?.settings?.fields?.find(function(item) {
                    return item?.key === 'gate_max_fence_height';
                })?.val;
                var prev =
                    savedGateH ||
                    gateFields.find(function(item) {
                        return item?.name === 'gate_max_fence_height';
                    })?.value ||
                    gateFields.find(function(item) {
                    return item?.name === 'max_fence_height';
                })?.value;
                maxFenceHeight = prev || '';
            } else if (maxHEl && maxHEl.value) {
                maxFenceHeight = maxHEl.value;
            }
        }

        if ((!fenceHeight || fenceHeight === 'undefined') && maxFenceHeight && panelOpts) {
            var h = parseInt(maxFenceHeight, 10);
            var key = 1200;
            if (Number.isFinite(h)) {
                key = this.isSlatLike(slug) ? (h <= 1500 ? 1200 : 1800) : (h <= 1100 ? 1000 : (h <= 1500 ? 1200 : 1800));
            }

            if (panelOpts[key] !== undefined) {
                maxWidth = parseInt(panelOpts[key], 10) - postWidth;
            }
        }

        if (this.isSlatLike(slug)) {
            maxWidth = 2100;
        }

        maxWidth = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : 0;
        return {
            maxWidth: maxWidth,
            maxLength: String(maxWidth).length
        };
    },

    //----------------------------------------------------------------------------------

    validateMaxFenceHeightField: function(el) {
        var isGateHeight = el && el.name === 'gate_max_fence_height';
        var isFenceHeight = el && el.name === 'max_fence_height';
        if (!el || (!isFenceHeight && !isGateHeight)) {
            return { valid: true, message: '' };
        }

        if (el.disabled) {
            return { valid: false, message: '' };
        }

        if (el.tagName === 'SELECT') {
            var v = (el.value || '').toString().trim();
            if (!v) {
                return {
                    valid: false,
                    message: isGateHeight ? 'Please select gate height' : 'Please select a fence height'
                };
            }
            return { valid: true, message: '' };
        }

        var raw = (el.value || '').toString().trim();
        if (!raw) {
            return {
                valid: false,
                message: isGateHeight ? 'Please enter gate height' : 'Please enter fence height'
            };
        }

        var val = parseInt(raw, 10);
        if (!Number.isFinite(val) || val <= 0) {
            return { valid: false, message: 'Invalid value' };
        }

        var min = parseInt(el.getAttribute('data-min') || '', 10);
        var max = parseInt(el.getAttribute('data-max') || '', 10);
        if (Number.isFinite(min) && val < min) {
            return {
                valid: false,
                message: ' Invalid ' + (typeof HELPER !== 'undefined' ? HELPER.number_format(min) : min) + 'mm min'
            };
        }
        if (Number.isFinite(max) && val > max) {
            return {
                valid: false,
                message: ' Invalid ' + (typeof HELPER !== 'undefined' ? HELPER.number_format(max) : max) + 'mm max'
            };
        }

        return { valid: true, message: '' };
    },

    //----------------------------------------------------------------------------------

    getMeasurementValidation: function(measurementEl) {
        if (!measurementEl) return false;

        var raw = (measurementEl.value || '').toString().trim();
        var min = parseInt(measurementEl.getAttribute('data-min') || '', 10);
        var max = parseInt(measurementEl.getAttribute('data-max') || '', 10);
        var val = parseInt(raw || '', 10);

        if (!raw || !Number.isFinite(val)) return false;
        if (Number.isFinite(min) && val < min) return false;
        if (Number.isFinite(max) && val > max) return false;
        return true;
    },

    //----------------------------------------------------------------------------------

    canAutoCalculateFromStep2: function(args = {}) {
        var slug = args.slug;
        var measurementEl = args.measurementEl;
        var panelCountEl = args.panelCountEl;
        var maxHeightEl = args.maxHeightEl;
        var validatePanelCountFn = args.validatePanelCountFn;

        if (!this.getMeasurementValidation(measurementEl)) return false;

        if (this.isSlatLike(slug) && maxHeightEl) {
            var maxHeightResult = this.validateMaxFenceHeightField(maxHeightEl);
            if (!maxHeightResult.valid) return false;
        }

        var slatGapEl = document.querySelector('[data-section="2"] [name="slat_gap"]');
        if (this.isSlatLike(slug) && slatGapEl) {
            if (!this.validateSlatGapField(slatGapEl).valid) return false;
        }

        var slatSizeEl = document.querySelector('[data-section="2"] [name="slat_size"]');
        if (this.isSlatLike(slug) && slatSizeEl) {
            if (!this.validateSlatSizeField(slatSizeEl).valid) return false;
        }

        if (typeof SlatFenceInfill !== 'undefined' && SlatFenceInfill.isPanelCountRequired(slug)) {
            var panelOk = SlatFenceInfill.getStep2AutoCalculateGuard({
                slug: slug,
                panelCountEl: panelCountEl,
                validatePanelCountFn: validatePanelCountFn
            });
            if (!panelOk) return false;
        }

        return true;
    },

    //----------------------------------------------------------------------------------

    syncCalculateButtonState: function(args = {}) {
        var canCalculate = !!args.canCalculate;
        // Step 2 never greys Calculate out now; callers still read the flag for their own gating.
        if (typeof fcEnableStep2CalculateButton === 'function') {
            fcEnableStep2CalculateButton();
        }

        return canCalculate;
    },

    //----------------------------------------------------------------------------------

    normalizeStep2FieldsBeforeSave: function(args = {}) {
        var slug = args.slug;
        var prevFields = args.prevFields || [];
        var nextFields = args.nextFields || [];
        var maxHeightEl = args.maxHeightEl;

        if (!this.isSlatLike(slug)) {
            return nextFields;
        }

        var maxBad = maxHeightEl && !this.validateMaxFenceHeightField(maxHeightEl).valid;
        if (maxBad) {
            // Do not default to 1200 or carry Barr `fence_height` — drop invalid / empty height.
            nextFields = nextFields.filter(function(item) {
                return !item || item.name !== 'max_fence_height';
            });
        }

        return nextFields;
    },

    //----------------------------------------------------------------------------------

    getCalcWidthDimensionOffset: function(slug, custom_fence, custom_fence_tab) {
        if (!this.isMainSlatSlug(slug)) return 0;

        var wdfRaw = '';
        var activeKey = $('.fencing-container').attr('data-key');
        if (activeKey === 'panel_options') {
            wdfRaw = $('.fc-form-field[name="width_dimension_from"]:visible').attr('value') || wdfRaw;
        }

        if (!wdfRaw) {
            var panelOpts = custom_fence.find(function(item) {
                return item.control_key === 'panel_options';
            });
            var stored = panelOpts?.settings?.find(function(item) {
                return item?.key === 'width_dimension_from';
            })?.val;
            wdfRaw = (stored !== undefined && stored !== null) ? String(stored) : wdfRaw;
        }

        if (!wdfRaw) {
            var legacy = $('[name="width_dimension_from"]:checked').val();
            if (legacy === undefined || legacy === null || legacy === '') {
                legacy = $('[name="width_dimension_from"]').val();
            }
            wdfRaw = legacy || wdfRaw;
        }

        var widthDimensionFrom = parseInt(wdfRaw, 10);
        var filteredWdf = custom_fence_tab?.[0]?.fields?.filter(function(item) {
            return item.name == 'width_dimension_from';
        });
        var savedWdf = filteredWdf?.[0]?.value || '';
        widthDimensionFrom = Number.isFinite(widthDimensionFrom) ? widthDimensionFrom : parseInt(savedWdf, 10);

        if (!Number.isFinite(widthDimensionFrom)) {
            // Keep in sync with the "Width Dimension From" field default (Outside Width).
            widthDimensionFrom = -2;
        }

        var postW = parseInt(FENCE.get(slug, 'post'), 10);
        var offsetMm = widthDimensionFrom;
        if (Number.isFinite(postW) && Math.abs(widthDimensionFrom) <= 5) {
            offsetMm = widthDimensionFrom * postW;
        }

        return offsetMm;
    },

    //----------------------------------------------------------------------------------

    applyCalcOverallOffset: function(slug, overallWidth, custom_fence, custom_fence_tab) {
        if (!this.isMainSlatSlug(slug)) return parseInt(overallWidth, 10);
        var offset = this.getCalcWidthDimensionOffset(slug, custom_fence, custom_fence_tab);
        return parseInt(overallWidth, 10) + parseInt(offset, 10);
    },

    //----------------------------------------------------------------------------------

    isSlatDoubleGate: function(gate_data) {
        return (
            gate_data?.[0]?.settings?.fields?.find(function(item) {
                return item?.key === 'gate_type';
            })?.val === 'double'
        );
    },

    /**
     * One gate leaf width from Gate modal (`settings.size` / `gate_width`), not calc layout width.
     */
    getGateLeafWidthMm: function(slug, gate_data, calc) {
        var g = gate_data?.[0]?.settings;
        if (g && g.size != null && String(g.size) !== '') {
            var n = parseInt(String(g.size).replace(/,/g, ''), 10);
            if (Number.isFinite(n) && n > 0) {
                return n;
            }
        }
        var gw = g?.fields?.find(function(item) {
            return item.key === 'gate_width';
        })?.val;
        if (gw != null && String(gw) !== '') {
            var n2 = parseInt(String(gw).replace(/,/g, ''), 10);
            if (Number.isFinite(n2) && n2 > 0) {
                return n2;
            }
        }
        var fb = parseInt(calc?.gate?.width, 10);
        if (!Number.isFinite(fb) || fb <= 0) {
            return 0;
        }
        if (this.isMainSlatSlug(slug) && this.isSlatDoubleGate(gate_data)) {
            return Math.round((fb - this.getDoubleGateMeetingGapMm(slug, gate_data)) / 2);
        }
        return fb;
    },

    /** Gap (mm) between a double gate's two leaves, where the latch is; 0 for a single gate. */
    getDoubleGateMeetingGapMm: function(slug, gate_data) {
        if (!this.isMainSlatSlug(slug) || !this.isSlatDoubleGate(gate_data)) {
            return 0;
        }
        var gap = parseInt(this.getSetting(slug, 'gate_meeting_gap'), 10);
        return Number.isFinite(gap) && gap >= 0 ? gap : 20;
    },

    /**
     * Total gate opening width: single = leaf width; double = both leaves and the gap where they meet (975 + 20 + 975).
     */
    getGateOpeningWidthMm: function(slug, gate_data, calc) {
        var leaf = this.getGateLeafWidthMm(slug, gate_data, calc);
        if (!Number.isFinite(leaf) || leaf <= 0) {
            return 0;
        }
        if (this.isMainSlatSlug(slug) && this.isSlatDoubleGate(gate_data)) {
            return leaf * 2 + this.getDoubleGateMeetingGapMm(slug, gate_data);
        }
        return leaf;
    },

    /**
     * Width shown on gate labels and used for min overall-length checks (total opening).
     */
    getGateDisplayWidthMm: function(slug, gate_data, calc) {
        return this.getGateOpeningWidthMm(slug, gate_data, calc);
    },

    /**
     * Gate span for calc.js: the leaf as entered, or a double's opening. Width Dimension From is display only:
     * taking posts off here shrank a STD 975 gate to 875 once the drawer saved, adding a panel and post to the run.
     */
    getCalcGateSpanMm: function(slug, leafWidthMm, gate_data, post_panel) {
        var leaf = parseInt(leafWidthMm, 10);
        if (!this.isMainSlatSlug(slug) || !Number.isFinite(leaf)) {
            return leafWidthMm;
        }
        if (this.isSlatDoubleGate(gate_data)) {
            return leaf * 2 + this.getDoubleGateMeetingGapMm(slug, gate_data);
        }
        return leaf;
    },

    /** calc.js C8 — gate opening span plus hinge/latch gaps (not end posts). */
    getSlatGateCalcC8Mm: function(slug, gate_data, post_panel) {
        if (!this.isMainSlatSlug(slug) || !gate_data || !gate_data.length) {
            return 0;
        }
        var gateSize = parseInt(String(gate_data[0]?.settings?.size || '').replace(/,/g, ''), 10);
        if (!Number.isFinite(gateSize) || gateSize <= 0) {
            return 0;
        }
        var gatePostGaps = parseInt(FENCE.get(slug, 'gate_post_gaps'), 10) || 0;
        return this.getCalcGateSpanMm(slug, gateSize, gate_data, post_panel) + gatePostGaps;
    },

    /** Styles whose gate drawer has the Centre button: main Slat, then Flat Top, Barr and Premium Perforated (asked for Dec 2026). */
    offersCentreGate: function(slug) {
        return this.isMainSlatSlug(slug) || ['flat_top', 'barr', 'perforated_pool'].includes(slug);
    },

    /** The customer pressed Centre on this gate. */
    isGateCentred: function(slug, gate_data) {
        return this.offersCentreGate(slug) && gate_data?.[0]?.settings?.centred === true;
    },

    /** Panel a centred gate follows, from the panels actually laid; null when it isn't centred. */
    getCentredGatePlacement: function(slug, gate_data, panelCount) {
        if (!this.isGateCentred(slug, gate_data) || !(panelCount > 0)) {
            return null;
        }
        return Math.ceil(panelCount / 2) - 1;
    },

    /** Centre button: Even panels only (Full lays stock bays), not already centred, room for a panel each side. */
    canCentreGate: function(fd) {
        var gate_data = (fd?.info || []).filter(function(item) {
            return item && item.control_key === 'gate';
        });
        if (!gate_data.length || !this.offersCentreGate(fd.slug) || this.isGateCentred(fd.slug, gate_data)) {
            return false;
        }
        var calc = calculate_fences();
        if (String(calc?.selected_values?.panel_option || '').includes('full')) {
            return false;
        }
        var count = this.slatPanelCountFromCalc(calc);
        if (count !== 1) {
            return count > 1;
        }
        return this.centredGatePanelQty(fd.slug, 1, calc.long_panel.length, FENCE.get(fd.slug, 'post'), 0) === 2;
    },

    /** Moves that change a centred run's panel count: pressing Centre, or any move off it. */
    isCentreGateMove: function(slug, gate_data, move) {
        if (!this.offersCentreGate(slug)) {
            return false;
        }
        return move === 'centre' ||
            (this.isGateCentred(slug, gate_data) && ['first', 'left', 'right', 'last'].includes(move));
    },

    /** Stored, not moved in the drawing: the count changes too, and a bay from the old count may not exist on the new run. */
    persistCentreGateMove: function(fd, move, panelCount) {
        var cf = readCustomFenceSegment(fd.tab, fd.slug);
        var row = (Array.isArray(cf) ? cf : []).find(function(item) {
            return item && item.control_key === 'gate';
        });
        if (!row) {
            return;
        }
        var key = 'custom_fence-' + fd.tab + '-' + fd.slug;
        row.settings = row.settings || {};
        if (move === 'centre') {
            row.settings.centred = true;
        } else {
            delete row.settings.centred;
        }
        localStorage.setItem(key, JSON.stringify(cf));

        var from = Math.ceil(panelCount / 2) - 1;
        var count = this.slatPanelCountFromCalc(calculate_fences());
        var placement = {
            centre: Math.ceil(count / 2) - 1,
            first: -1,
            left: from - 1,
            right: Math.min(from + 1, count - 1),
            last: count - 1
        }[move];
        row.settings.placement = placement;
        row.settings.position = placement < 0 ? 'first' : placement >= count - 1 ? 'last' : 'middle';
        localStorage.setItem(key, JSON.stringify(cf));
    },

    /** Remaining infill span (mm) after gate + raked — uses effective overall (display + width-dimension offset). */
    getSlatInfillSpanMm: function(slug, rawDisplayMm, gateSpanC8, rakedLeft, rakedRight, custom_fence, custom_fence_tab) {
        if (!this.isMainSlatSlug(slug)) {
            return parseInt(rawDisplayMm, 10);
        }
        var raw = parseInt(String(rawDisplayMm != null ? rawDisplayMm : '').replace(/,/g, ''), 10);
        if (!Number.isFinite(raw)) {
            return NaN;
        }
        var offset = this.getCalcWidthDimensionOffset(slug, custom_fence, custom_fence_tab);
        var c8 = parseInt(gateSpanC8, 10) || 0;
        var c9 = parseInt(rakedLeft, 10) || 0;
        var c10 = parseInt(rakedRight, 10) || 0;
        return raw + offset - c8 - c9 - c10;
    },

    getSlatGateMinOverallDisplayMm: function(fd, gate_data, calc) {
        if (!fd || !this.isMainSlatSlug(fd.slug) || !gate_data || !gate_data.length) {
            return null;
        }
        if (this.isSlatStdGate(gate_data)) {
            return this.computeSlatGateOnlyStdOverallEffectiveMm(fd);
        }
        var leaf = this.getGateLeafWidthMm(fd.slug, gate_data, calc);
        if (!Number.isFinite(leaf) || leaf <= 0) {
            return null;
        }
        return this.computeDisplayOverallFromGateLeafMm(fd, leaf, {
            isDouble: this.isSlatDoubleGate(gate_data)
        });
    },

    /**
     * True when Step 2 overall is within the gate footprint (single/double, with/without end posts) —
     * no infill panels or gate off-cut tiles should be added.
     */
    isWithinGateOnlyOverallRange: function(
        slug,
        gate_data,
        custom_fence,
        custom_fence_tab,
        gateSpanC8,
        rakedLeft,
        rakedRight,
        calc
    ) {
        if (!this.isMainSlatSlug(slug) || !gate_data || !gate_data.length) {
            return false;
        }

        var rawSlatOv = this.readSlatRawOverallMm(custom_fence_tab, slug);
        if (!Number.isFinite(rawSlatOv)) {
            return false;
        }

        var infillSpan = this.getSlatInfillSpanMm(
            slug,
            rawSlatOv,
            gateSpanC8,
            rakedLeft,
            rakedRight,
            custom_fence,
            custom_fence_tab
        );
        var minPanelOnGate = parseInt(FENCE.get(slug, 'minPanelWidthOnGate'), 10) || 86;
        if (!Number.isFinite(infillSpan) || infillSpan < minPanelOnGate) {
            return true;
        }

        var fd = {
            slug: slug,
            info: custom_fence,
            tabInfo: custom_fence_tab,
            data: typeof fc_data !== 'undefined' ? fc_data[slug] : null
        };
        var minDisp = this.getSlatGateMinOverallDisplayMm(fd, gate_data, calc);
        return Number.isFinite(minDisp) && rawSlatOv <= minDisp;
    },

    //----------------------------------------------------------------------------------

    // Device pixels per CSS px where `el` is drawn: the screen's scaling times the zoom set on the drawing.
    slatDeviceScale: function(el) {
        var scale = window.devicePixelRatio || 1;
        for (var node = el; node && node.nodeType === 1; node = node.parentElement) {
            var zoom = parseFloat(window.getComputedStyle(node).zoom);
            if (Number.isFinite(zoom) && zoom > 0) {
                scale *= zoom;
            }
        }
        return scale;
    },

    // Slat height (px) at which `rows` slats and their gaps fill a panel, a gate's rows between its two rails: slats rounded
    // up to 7px drew 21 rows in a panel labelled Rows: 24 (Nov 2026). `devicePx` is one device pixel in CSS px.
    slatFitPx: function(rows, heightPx, framePx, gapPx, betweenRails, devicePx) {
        var inner = heightPx - framePx;
        // Odd fractions on purpose: an edge landing exactly on a pixel's centre is drawn either side of it, so a 1px gap came
        // out 2px or none. A panel runs just under half a pixel over, as its box snaps to whole pixels.
        var px = betweenRails
            ? (inner - gapPx - 0.0129 * devicePx) / (rows + 2) - gapPx
            : (inner + 0.4871 * devicePx - (rows - 1) * gapPx) / rows;
        return rows > 0 && Number.isFinite(px) && px > 0 ? px : null;
    },

    // Top and bottom frame lines (px) of the element the slats are painted on; they are not part of the slat stack.
    slatFramePx: function(el) {
        var style = el ? window.getComputedStyle(el) : null;
        var px = style ? parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth) : NaN;
        return Number.isFinite(px) ? px : 4;
    },

    // Sizes a run's gaps and slats for the pixels it is drawn on now: gaps of whole device pixels, each Rows count filling
    // its panel. applyGapPattern() leaves the counts on `fcSlatFit`; a zoom or another screen scaling runs this again.
    fitSlatRows: function(el) {
        var fit = el && el.fcSlatFit;
        if (!fit || !this.isSlatLike(el.getAttribute('data-type'))) {
            return;
        }

        var self = this;
        var scale = this.slatDeviceScale(el);
        var gapPx = Math.max(1, Math.round(fit.gapPx * scale)) / scale;
        var size = function(item, paintedEl, betweenRails) {
            return item
                ? self.slatFitPx(item.rows, item.heightPx, self.slatFramePx(paintedEl), gapPx, betweenRails, 1 / scale)
                : null;
        };

        var fencePx = size(fit.fence, fit.fence && fit.fence.el, false);
        // Zoomed far out, whole-pixel gaps leave the slats under two pixels or no room at all: the plain gap then, and the
        // panel reads as one face.
        if (fit.fence && !(fencePx * scale >= 2)) {
            gapPx = fit.gapPx;
            fencePx = size(fit.fence, fit.fence.el, false);
        }

        el.style.setProperty('--fc-slat-gap-px', gapPx + 'px');
        el.style.setProperty('--fc-slat-size-px', (fencePx || fit.slatPx) + 'px');
        el.style.setProperty('--fc-slat-device-px', (1 / scale) + 'px');
        el.querySelectorAll('.fencing-panel-gate').forEach(function(gateEl) {
            var gatePx = size(gateEl.fcSlatFit, gateEl.querySelector('.fc-slat-gate__leaf') || gateEl, true);
            if (gatePx) {
                gateEl.style.setProperty('--fc-slat-size-px', gatePx + 'px');
            } else {
                gateEl.style.removeProperty('--fc-slat-size-px');
            }
        });
    },

    // Every slat run on the page, after a zoom or a change of screen scaling left its fit made for other pixels.
    refitSlatRows: function() {
        var self = this;
        document.querySelectorAll('.fencing-panel-container').forEach(function(el) {
            self.fitSlatRows(el);
        });
    },

    //----------------------------------------------------------------------------------

    applyGapPattern: function(custom_fence, info, container, calc, extraCtx) {
        if (!this.isSlatLike(info?.slug)) return;

        extraCtx = extraCtx || {};

        var mm = this.getGapMm(custom_fence, info);
        var gapDisp = this.getGapDisplayLabelMm(custom_fence, info);
        // 0mm gap: force a 1px visual divider so individual slats stay visible in the planner.
        // Cart / BOM math reads the real "0" slug separately, so quantities are unaffected.
        var gapPx = mm <= 0 ? 1 : this.mmToPx(mm);
        var centerPoint = FENCE.get(info?.slug, 'post') ?? 25;

        var postOpt = custom_fence?.find?.(function(item) {
            return item?.control_key === 'post_options';
        })?.settings?.find?.(function(item) {
            return item?.key === 'post_option';
        })?.val;

        if (!postOpt) {
            postOpt = info?.settings?.post_options?.fields?.[0]?.options?.find?.(function(item) {
                return item?.default;
            })?.slug;
        }

        var slatNoBuryPost = (postOpt === 'opt-3' || postOpt === 'opt-5');
        // Slat draws Cement In (opt-2) and Core Drilled (opt-4) sitting on the surface, the same way
        // Base Plated (opt-1) is - style-v2.css puts their surface line at the foot of the post too.
        // So they take opt-1's trim as well: on the old 10px they stood 10px taller than opt-1 once
        // that line moved down, which read as a different post rather than a different footing. Kept
        // to the main slat slug, because the style-v2.css rules that move the line are Slat-only -
        // Slat Infill still buries these two and keeps the 10px.
        var slatSurfaceFootedPost =
            this.isMainSlatSlug(info?.slug) && (postOpt === 'opt-2' || postOpt === 'opt-4');
        var slatReducePostHeightPx =
            (postOpt === 'opt-1' || slatSurfaceFootedPost)
                ? 20
                : ((postOpt === 'opt-2' || postOpt === 'opt-4') ? 10 : 0);
        var ctx = { fenceInfo: custom_fence };
        if (extraCtx.tabInfo) {
            ctx.tabInfo = extraCtx.tabInfo;
        }
        var fenceHeightMm = this.resolveSlatFenceHeightMm(ctx, calc);
        var gateHeightMm = this.isMainSlatSlug(info?.slug)
            ? this.resolveGateSlatHeightMm(ctx, calc)
            : fenceHeightMm;
        if (!Number.isFinite(fenceHeightMm) || fenceHeightMm <= 0) {
            fenceHeightMm = null;
        }
        if (!Number.isFinite(gateHeightMm) || gateHeightMm <= 0) {
            gateHeightMm = fenceHeightMm;
        }
        var slatSizeMm = this.getSizeMm(custom_fence, 65, info?.slug);
        var slatPx = Math.max(2, this.mmToPx(slatSizeMm));
        var panelPitch = this.resolveSlatPanelPitchInputs(ctx, info?.slug);
        var fencePanelHeightMm =
            fenceHeightMm !== null
                ? this.computeSlatPanelHeightMmFromMaxHeight(
                      fenceHeightMm,
                      panelPitch.sizePitch,
                      panelPitch.gapPitch,
                      info?.slug
                  )
                : fenceHeightMm;
        var gatePanelHeightMm =
            gateHeightMm !== null
                ? this.computeSlatPanelHeightMmFromMaxHeight(
                      gateHeightMm,
                      panelPitch.sizePitch,
                      panelPitch.gapPitch,
                      info?.slug
                  )
                : fencePanelHeightMm;
        var postBuryMm = slatNoBuryPost ? 0 : 300;
        var postBuryPx = this.mmToPx(postBuryMm);

        var self = this;

        var applyGapSizeVars = function(targetEl) {
            if (!targetEl || !targetEl.style) {
                return;
            }
            targetEl.style.setProperty('--fc-slat-gap-px', gapPx + 'px');
            targetEl.style.setProperty('--fc-slat-size-px', slatPx + 'px');
            // What fitSlatRows() starts from: the plain gap and slat; the labels below add the fence's row count.
            targetEl.fcSlatFit = { gapPx: gapPx, slatPx: slatPx, fence: null };
        };

        var clearHeightVars = function(targetEl) {
            if (!targetEl || !targetEl.style) {
                return;
            }
            targetEl.style.removeProperty('--fc-slat-post-bury-px');
            targetEl.style.removeProperty('--fc-slat-post-height-px');
            targetEl.style.removeProperty('--fc-slat-post-above-px');
        };

        var applyHeightVars = function(targetEl, maxHeightMm) {
            if (!targetEl || !targetEl.style) {
                return null;
            }

            var heightPx =
                maxHeightMm !== null && Number.isFinite(maxHeightMm) && maxHeightMm > 0
                    ? self.mmToPx(maxHeightMm)
                    : null;

            if (heightPx === null) {
                clearHeightVars(targetEl);
                return null;
            }

            targetEl.style.setProperty('--fc-slat-post-bury-px', postBuryPx + 'px');
            var totalPostPx = Math.max(0, (heightPx + postBuryPx) - slatReducePostHeightPx);
            targetEl.style.setProperty('--fc-slat-post-height-px', totalPostPx + 'px');
            targetEl.style.setProperty('--fc-slat-post-above-px', heightPx + 'px');
            return heightPx;
        };

        var syncDisplayWrapper = function(rootEl, fenceMm, gateMm, alignTop) {
            var panelItemsEl = self.resolveSlatScaleWrapper(rootEl, null);
            var displayEl =
                rootEl?.closest?.('.fencing-display-result') ||
                rootEl?.closest?.('.fc-project-plan-hscroll') ||
                (rootEl?.querySelector ? rootEl.querySelector('.fencing-display-result') : null);

            var fenceDisplayMm =
                fenceMm !== null && Number.isFinite(fenceMm) ? fenceMm : 0;
            var gateDisplayMm = gateMm !== null && Number.isFinite(gateMm) ? gateMm : 0;
            var displayMm = Math.max(fenceDisplayMm, gateDisplayMm);
            var gateTallerThanFence = gateDisplayMm > fenceDisplayMm;

            var clearProjectPlanSlatScrollHeight = function(rootEl) {
                if (!rootEl || !rootEl.closest) {
                    return;
                }
                var hscrollEl = rootEl.closest('.fc-project-plan-hscroll');
                if (hscrollEl) {
                    hscrollEl.classList.remove('fc-slat-scale');
                    hscrollEl.style.removeProperty('min-height');
                    hscrollEl.style.removeProperty('--fc-slat-hscroll-min-height-px');
                }
            };

            if (!panelItemsEl?.style || displayMm <= 0) {
                if (panelItemsEl?.style) {
                    panelItemsEl.classList.remove('fc-slat-scale');
                    panelItemsEl.classList.remove('fc-slat-align-top');
                    panelItemsEl.classList.remove('fc-slat-align-bottom');
                    panelItemsEl.style.removeProperty('--fc-slat-display-height-px');
                    panelItemsEl.style.removeProperty('--fc-slat-display-pad-top-px');
                    panelItemsEl.style.removeProperty('--fc-slat-display-pad-bottom-px');
                }
                if (displayEl?.classList) {
                    displayEl.classList.remove('fc-slat-scale');
                }
                clearProjectPlanSlatScrollHeight(rootEl);
                return;
            }

            var isProjectPlanPage = !!rootEl?.closest?.('.fc-project-plan-page');
            var isPlannerStep3 = !!rootEl?.closest?.('.fc-planner-page .fencing-display-result');
            var fenceBodyPx = self.mmToPx(displayMm) + postBuryPx;
            var postFootMarginPx = 30;
            var centersPadPx = 88;
            var plannerCentersPadPx = 40;
            // Planner Step 3 `.fencing-panel-container` uses padding-top: 15px inside the scroll strip.
            var plannerContainerPadTopPx = 15;
            var displayHeightPx;
            var padBottomPx;
            var extraTopPx = 0;

            if (isProjectPlanPage) {
                displayHeightPx = fenceBodyPx + postFootMarginPx + centersPadPx;
                padBottomPx = centersPadPx;
            } else if (isPlannerStep3) {
                // Match non-slat Step 3: label room on `.fencing-panel-container` (CSS), not panel-items padding.
                var postHeightPx = Math.max(
                    0,
                    self.mmToPx(displayMm) + postBuryPx - slatReducePostHeightPx
                );
                displayHeightPx =
                    postHeightPx +
                    postFootMarginPx +
                    plannerContainerPadTopPx +
                    plannerCentersPadPx;
                padBottomPx = 0;
            } else {
                displayHeightPx = fenceBodyPx + postFootMarginPx + (slatNoBuryPost ? 40 : 120);
                padBottomPx = postBuryPx;
            }

            panelItemsEl.classList.add('fc-slat-scale');
            panelItemsEl.classList.toggle('fc-slat-align-top', gateTallerThanFence && alignTop);
            panelItemsEl.classList.toggle('fc-slat-align-bottom', !(gateTallerThanFence && alignTop));
            if (isPlannerStep3) {
                panelItemsEl.style.removeProperty('--fc-slat-display-height-px');
            } else {
                panelItemsEl.style.setProperty('--fc-slat-display-height-px', displayHeightPx + 'px');
            }
            panelItemsEl.style.setProperty('--fc-slat-display-pad-top-px', extraTopPx + 'px');
            panelItemsEl.style.setProperty('--fc-slat-display-pad-bottom-px', padBottomPx + 'px');
            if (displayEl?.classList) {
                displayEl.classList.add('fc-slat-scale');
            }

            // hscroll overflow-x:auto clips vertically — min-height matches scaled run (planner Step 3 + project plan).
            var hscrollEl = rootEl?.closest?.('.fc-project-plan-hscroll');
            if ((isProjectPlanPage || isPlannerStep3) && hscrollEl?.style) {
                hscrollEl.classList.add('fc-slat-scale');
                hscrollEl.style.setProperty('--fc-slat-hscroll-min-height-px', displayHeightPx + 'px');
                hscrollEl.style.minHeight = displayHeightPx + 'px';
            }
        };

        var applyLabelToEl = function(el) {
            if (!el || !el.querySelectorAll) return;

            var scale = FENCE.get('item', 'base_margin') || 0.1;

            el.querySelectorAll('.fencing-panel-item').forEach(function(panelEl) {
                var label = panelEl.querySelector(':scope > .fc-slat-gap-label');
                if (!label) {
                    label = document.createElement('div');
                    label.className = 'fc-slat-gap-label';
                    panelEl.appendChild(label);
                }

                var labelHeightMm = fenceHeightMm;
                if (
                    gateHeightMm !== null &&
                    panelEl.closest &&
                    panelEl.closest('.fencing-panel-gate')
                ) {
                    labelHeightMm = gateHeightMm;
                }

                var rows =
                    labelHeightMm !== null &&
                    Number.isFinite(labelHeightMm) &&
                    Number.isFinite(panelPitch.sizePitch) &&
                    Number.isFinite(panelPitch.gapPitch)
                        ? SlatFence.countSlatPanelRowsFromMaxHeightMm(
                              labelHeightMm,
                              panelPitch.sizePitch,
                              panelPitch.gapPitch,
                              info?.slug
                          )
                        : null;
                if (rows !== null && panelEl.closest && panelEl.closest('.fencing-panel-gate')) {
                    var gateRows = SlatFence.slatGateRowsForDisplay(info?.slug, custom_fence, extraCtx.tabInfo?.[0], calc, labelHeightMm, panelPitch.sizePitch, mm);
                    rows = gateRows === null ? rows : gateRows;
                }

                label.innerHTML = rows !== null
                    ? 'Gap: ' + gapDisp + 'mm<br>Size: ' + slatSizeMm + 'mm<br>Rows: ' + rows
                    : 'Gap: ' + gapDisp + 'mm<br>Size: ' + slatSizeMm + 'mm';

                // The picture draws the label's own count: fitSlatRows() sizes the fence's slats on the run, a gate's on the gate.
                var isGate = panelEl.classList.contains('fencing-panel-gate');
                if (isGate) {
                    panelEl.fcSlatFit = { rows: rows, heightPx: gatePanelHeightMm * scale };
                } else if (el.fcSlatFit && !el.fcSlatFit.fence) {
                    el.fcSlatFit.fence = { rows: rows, heightPx: fencePanelHeightMm * scale, el: panelEl };
                }

                if (!isGate) {
                    self.syncPanelCentreRail(panelEl, info?.slug);
                }
            });

            self.fitSlatRows(el);

            var hidePostValue = SlatFence.shouldHidePostValue(info);
            if (hidePostValue) {
                el.classList.add('fc-hide-post-value');
            } else {
                el.classList.remove('fc-hide-post-value');
            }
            el.querySelectorAll('.fencing-panel-spacing-number > span:first-child').forEach(function(span) {
                var spacingEl = span.closest('.fencing-panel-spacing-number');
                if (hidePostValue) {
                    span.textContent = '';
                } else if (spacingEl && spacingEl.classList.contains('no-post')) {
                    span.textContent = '(0)';
                } else {
                span.textContent = String(centerPoint);
                }
            });
            if (hidePostValue) {
                el.querySelectorAll('.fencing-panel-item').forEach(function(panelEl) {
                    var $fcp = $(panelEl).find('.fc-first-c-p');
                    if ($fcp.length && typeof ProjectPlan !== 'undefined' && ProjectPlan.fixCentersWidthWithoutEndPost) {
                        ProjectPlan.fixCentersWidthWithoutEndPost($(panelEl));
                    }
                });
            } else if (self.isSlatLike(info)) {
                SlatFence.syncSlatNoPostSpacingLabels(el);
                SlatFence.syncSlatNoPostEndCenterMarkers(el);
            }
        };

        var applyFenceAndGateHeights = function(el) {
            if (!el) {
                return;
            }

            applyGapSizeVars(el);

            var gateOnlyPlanner = self.isSlatGateOnlyPlanner(ctx, calc, info, el);
            var defaultPostHeightMm = self.resolveSlatPostHeightMm(
                ctx,
                calc,
                info,
                el,
                fenceHeightMm,
                gateHeightMm
            );
            var gateTallerThanFence =
                !gateOnlyPlanner &&
                self.isMainSlatSlug(info?.slug) &&
                gateHeightMm !== null &&
                fenceHeightMm !== null &&
                Number.isFinite(gateHeightMm) &&
                Number.isFinite(fenceHeightMm) &&
                gateHeightMm > fenceHeightMm;
            var gateShorterThanFence =
                !gateOnlyPlanner &&
                self.isMainSlatSlug(info?.slug) &&
                gateHeightMm !== null &&
                fenceHeightMm !== null &&
                Number.isFinite(gateHeightMm) &&
                Number.isFinite(fenceHeightMm) &&
                gateHeightMm < fenceHeightMm;
            var syncFenceMm = gateOnlyPlanner ? defaultPostHeightMm : fenceHeightMm;
            var syncGateMm = gateHeightMm;
            var alignTop = self.resolveGateAlign(ctx) === 'top';

            if (el.querySelectorAll) {
                el.querySelectorAll('.fencing-panel-item:not(.fencing-panel-gate)').forEach(function(panelEl) {
                    applyHeightVars(panelEl, fencePanelHeightMm);
                });
                el.querySelectorAll('.panel-post').forEach(function(postEl) {
                    var postMm = defaultPostHeightMm;
                    var dropPx = 0;
                    if (gateTallerThanFence) {
                        var nearGate = self.isSlatGateAdjacentPost(postEl, el);
                        postMm = nearGate ? gatePanelHeightMm : fencePanelHeightMm;
                        // Bottom Aligned: the fence's own posts drop with its panels, so the run keeps one ground line.
                        if (!nearGate && !alignTop) {
                            dropPx = Math.max(0, self.mmToPx(gatePanelHeightMm) - self.mmToPx(fencePanelHeightMm));
                        }
                    } else if (gateShorterThanFence && self.isSlatGateOnlyPost(postEl, el)) {
                        // Holds the gate alone, so it stops at Gate Height (beside a 2,240 gate it stood 5,000 tall): on the same ground
                        // line, or Top Aligned from the fence top, standing higher for ground that rises at the gate (asked for Nov 2026).
                        postMm = gateHeightMm;
                        if (!alignTop) {
                            dropPx = Math.max(0, self.mmToPx(defaultPostHeightMm) - self.mmToPx(gateHeightMm));
                        }
                    }
                    applyHeightVars(postEl, postMm);
                    postEl.style.marginTop = dropPx > 0 ? dropPx + 'px' : '';
                });
                el.querySelectorAll('.fencing-panel-item.fencing-panel-gate').forEach(function(gateEl) {
                    applyHeightVars(gateEl, gatePanelHeightMm);
                });
            }

            syncDisplayWrapper(el, syncFenceMm, syncGateMm, alignTop && !gateOnlyPlanner);
        };

        if (!container) {
            document.querySelectorAll('.fencing-panel-container[data-type="slat"], .fencing-panel-container[data-type="slat_fence_infill"]')
                .forEach(function(el) {
                    applyFenceAndGateHeights(el);
                    applyLabelToEl(el);
                });
            return;
        }

        if (typeof container === 'string') {
            document.querySelectorAll(container).forEach(function(el) {
                applyFenceAndGateHeights(el);
                applyLabelToEl(el);
            });
            return;
        }

        applyFenceAndGateHeights(container);
        applyLabelToEl(container);
    },

    //----------------------------------------------------------------------------------

    resolveDisplayFenceHeightMm: function(slug, calc, fd) {
        if (!this.isSlatLike(slug)) {
            return parseInt(calc?.fence_size?.height, 10);
        }
        var h = this.resolveSlatFenceHeightMm(fd || {}, calc);
        if (Number.isFinite(h) && h > 0) {
            return h;
        }
        return parseInt(calc?.fence_size?.height, 10);
    },

    /**
     * Step 3 / project plan inline panel heights: fence panels use calculated panel height;
     * gate panels use calculated gate panel height on main Slat only.
     */
    applySlatPanelInlineHeights: function(slug, calc, context, opts) {
        opts = opts || {};
        if (!this.isSlatLike(slug) || !calc) {
            return;
        }

        var baseMargin = FENCE.get('item', 'base_margin') || 0.1;
        context = context || {};

        var maxFenceMm = this.resolveSlatFenceHeightMm(context, calc);
        if (!Number.isFinite(maxFenceMm) || maxFenceMm <= 0) {
            maxFenceMm = parseInt(String(calc?.fence_size?.height || '').replace(/,/g, ''), 10);
        }
        if (!Number.isFinite(maxFenceMm) || maxFenceMm <= 0) {
            return;
        }

        var fencePanelMm = this.resolveSlatPanelHeightMm(context, calc);
        if (!Number.isFinite(fencePanelMm) || fencePanelMm <= 0) {
            fencePanelMm = maxFenceMm;
        }

        var fencePx =
            opts.fenceHeightPx != null && Number.isFinite(opts.fenceHeightPx)
                ? opts.fenceHeightPx
                : fencePanelMm * baseMargin;

        var $scope = opts.$root ? $(opts.$root) : $(document);
        var $fencePanels = $scope.find(
            '.fencing-panel-item:not(.fencing-panel-gate), .short-panel-item'
        );
        var $fenceOffcuts = $scope.find('.fencing-offcut:not(.gate-offcut) .offcut-body');

        $fencePanels.css({ height: fencePx });
        $fenceOffcuts.css({ height: fencePx });

        var gateMaxMm = this.isMainSlatSlug(slug) ? this.resolveGateSlatHeightMm(context, calc) : maxFenceMm;
        if (!Number.isFinite(gateMaxMm) || gateMaxMm <= 0) {
            gateMaxMm = maxFenceMm;
        }

        var gatePanelMm = this.resolveSlatPanelHeightMm(context, calc, { forGate: true });
        if (!Number.isFinite(gatePanelMm) || gatePanelMm <= 0) {
            gatePanelMm = gateMaxMm;
        }

        var gatePx =
            opts.gateHeightPx != null && Number.isFinite(opts.gateHeightPx)
                ? opts.gateHeightPx
                : gatePanelMm * baseMargin;

        var gateOnlyPlanner = this.isSlatGateOnlyPlanner(
            context,
            calc,
            { slug: slug },
            $scope.find('.fencing-panel-container[data-type="slat"]').get(0) || null
        );
        var gateTallerThanFence = gateMaxMm > maxFenceMm;
        var alignTop = !gateOnlyPlanner && this.isMainSlatSlug(slug) && this.resolveGateAlign(context) === 'top';
        var $panelItems = this.$slatScaleWrappersInScope($scope);
        if ($panelItems.length) {
            $panelItems.toggleClass('fc-slat-align-top', gateTallerThanFence && alignTop);
            $panelItems.toggleClass('fc-slat-align-bottom', !(gateTallerThanFence && alignTop));
        }
        var gateMarginTop =
            gateOnlyPlanner || gateTallerThanFence || alignTop ? 0 : Math.max(0, Math.round(fencePx - gatePx));
        $scope.find('.fencing-panel-item.fencing-panel-gate').css({
            height: gatePx,
            marginTop: gateMarginTop > 0 ? gateMarginTop + 'px' : ''
        });
        if (gateTallerThanFence) {
            // Bottom Aligned: the fence's panels drop by the difference and stand on the gate's ground line.
            var panelDrop = alignTop || gateOnlyPlanner ? 0 : Math.max(0, Math.round(gatePx - fencePx));
            $scope.find('.fencing-panel-item:not(.fencing-panel-gate), .short-panel-item').css({
                marginTop: panelDrop > 0 ? panelDrop + 'px' : ''
            });
        }
        $scope.find('.fencing-offcut.gate-offcut .offcut-body').css({ height: gatePx });
    },

    //----------------------------------------------------------------------------------

    applyLegacyPostHeightAdjustments: function(slug, fenceHeightPx) {
        if (this.isSlatLike(slug)) return;

        $('.panel-post.opt-1').css({ 'height': fenceHeightPx + 25 });
        $('.panel-post.opt-2').css({ 'height': fenceHeightPx + 35 });
    },

    //----------------------------------------------------------------------------------

    resetSlatDisplayScaling: function(scope) {
        var $scope = scope && scope.length ? $(scope) : null;
        var clearSlatScrollStrip = function($el) {
            if (!$el || !$el.length) {
                return;
            }
            $el.removeClass('fc-slat-scale').each(function() {
                this.style?.removeProperty?.('min-height');
                this.style?.removeProperty?.('--fc-slat-hscroll-min-height-px');
            });
        };
        var clearSlatWrappers = function($el) {
            if (!$el || !$el.length) {
                return;
            }
            $el
                .removeClass('fc-slat-scale fc-slat-align-top fc-slat-align-bottom')
            .each(function() {
                this.style?.removeProperty?.('--fc-slat-display-height-px');
                this.style?.removeProperty?.('--fc-slat-display-pad-top-px');
                this.style?.removeProperty?.('--fc-slat-display-pad-bottom-px');
            });
        };

        // Planner Step 3 reuses one diagram strip across section tabs — always clear slat sizing.
        clearSlatScrollStrip($('.fc-planner-page .fencing-display-result .fc-project-plan-hscroll'));
        $('.fc-planner-page .fencing-display-result').removeClass('fc-slat-scale');
        clearSlatWrappers($('.fc-planner-page .fencing-display-result .fencing-panel-items'));

        var $display = $scope
            ? $scope
                  .closest('.fencing-display-result')
                  .add($scope.closest('.fc-project-plan-hscroll'))
                  .add($scope.filter('.fencing-display-result'))
            : $(typeof FENCES !== 'undefined' && FENCES.el ? FENCES.el.fencingDisplayResult : '.fencing-display-result');
        $display.removeClass('fc-slat-scale');
        clearSlatScrollStrip($scope ? $scope.closest('.fc-project-plan-hscroll') : $());

        var $items = $scope ? this.$slatScaleWrappersInScope($scope) : $('.fencing-panel-items');
        clearSlatWrappers($items);
    },

    //----------------------------------------------------------------------------------

    applyGapPatternIfNeeded: function(slug, custom_fence, info, calc, extraCtx) {
        if (!this.isSlatLike(slug)) return;
        this.applyGapPattern(custom_fence, info, FENCES.el.fencingPanelContainer, calc, extraCtx);
    },

    /**
     * Planner / project plan: slat panel + post heights from Fence Height (gap pattern + inline panels).
     */
    applySlatFenceDisplayHeights: function(slug, calc, context, $scope) {
        if (!this.isSlatLike(slug) || !calc) {
            return;
        }
        context = context || {};
        var $root = $scope && $scope.length ? $($scope) : $(FENCES.el.fencingPanelContainer);
        if (!$root.length) {
            $root = $('.fencing-panel-container').first();
        }

        this.resetSlatDisplayScaling($root);

        var $container = $root.filter('.fencing-panel-container');
        if (!$container.length) {
            $container = $root.find('.fencing-panel-container').first();
        }
        if (!$container.length) {
            $container = $root.closest('.fencing-panel-container');
        }
        if (!$container.length) {
            $container = $(FENCES.el.fencingPanelContainer).first();
        }

        var containerEl = $container.get(0);
        if (!containerEl) {
            containerEl =
                typeof FENCES !== 'undefined' && FENCES.el
                    ? FENCES.el.fencingPanelContainer
                    : '.fencing-panel-container';
        }

        var info =
            (typeof fc_data !== 'undefined' && fc_data[slug]) ||
            (typeof getSelectedFenceData === 'function' ? getSelectedFenceData().data : null);
        if (info && !info.slug) {
            info = Object.assign({}, info, { slug: slug });
        }

        var custom_fence = context.fenceInfo || context.info || [];

        // Clear tubular inline post heights when reusing group-b markup (Slat Infill).
        if ($container.length) {
            $container.find('.panel-post').css({ height: '', minHeight: '' });
        }

        this.applyGapPattern(custom_fence, info, containerEl, calc, context);
        this.applySlatPanelInlineHeights(slug, calc, context, { $root: $container.length ? $container : $root });
    },

    //----------------------------------------------------------------------------------

    getGatePanelSizeCenter: function(slug, gate_size, center_point, gate_data) {
        // Post centres whichever way the gate is dimensioned. This figure used to follow Width Dimension From, so the
        // plan's Centres line read the gate's outside-of-posts width (1,115 for 1,065) beside the panels' centres.
        return (gate_size + 20 + 20 + center_point) + 'W';
    },

    //----------------------------------------------------------------------------------

    /** `$gate` is the planner's gate unless given (the project plan passes its section's). */
    applyGateLabel: function(slug, gate_data, calc, panel_unit, panel_name, $gate) {
        if (!this.isMainSlatSlug(slug)) return;
        // A plan section with no gate passes an empty set: the fallback relabelled every gate on the page with its height.
        if ($gate && !$gate.length) return;
        $gate = $gate && $gate.length ? $gate : $(FENCES.el.fencingPanelGate);

        var gateTypeSlug = gate_data?.[0]?.settings?.fields?.find(function(item) {
            return item.key === 'gate_type';
        })?.val || 'single';

        var displayGateWidthMm = this.getGateOpeningWidthMm(slug, gate_data, calc);
        if (!Number.isFinite(displayGateWidthMm) || displayGateWidthMm <= 0) {
            displayGateWidthMm = 0;
        }

        var gateHeightMm = this.resolveGateSlatHeightMm({ fenceInfo: gate_data ? [gate_data[0]] : [] }, calc);
        var gateHeightLine =
            Number.isFinite(gateHeightMm) && gateHeightMm > 0
                ? String(Math.round(gateHeightMm)) + 'H<br>'
                : '';

        // The opening stays first: panel-dimensions.js reads the first "…W", then "…mm", for the width line over the gate.
        var labelHtml = 'Single<br>' + gateHeightLine + '<span class="fc-gate-width">' + displayGateWidthMm + panel_unit + '<br></span> ' + panel_name;

        // A double labels each leaf. Its opening is written in W, or the leaves' own "…W" would win that read.
        if (gateTypeSlug === 'double') {
            var leafMm = this.getGateLeafWidthMm(slug, gate_data, calc);
            var leafSize = [
                gateHeightMm > 0 ? Math.round(gateHeightMm) + 'H' : '',
                leafMm > 0 ? leafMm + 'W' : ''
            ].filter(Boolean).join(' × ');
            labelHtml = '<span class="fc-gate-width">' + displayGateWidthMm + 'W </span>' + ['Left', 'Right'].map(function(side) {
                return '<span class="fc-slat-gate-label fc-slat-gate-label--' + side.toLowerCase() + '">' +
                    side + ' Gate<br>' + leafSize + '<br>' + panel_name +
                '</span>';
            }).join('');
        }

        $gate.find('.fencing-panel-item-size').html(labelHtml);

        $gate.find('.double-gate').remove();
        if (gateTypeSlug === 'double') {
            $gate.append('<div class="double-gate"></div>');
        }

        // A double's meeting gap gets a figure like the hinge-side ones: 20 | 20 | 20 (requested Nov 2026).
        $gate.children('.fc-gate-middle-spacing').remove();
        var meetMm = this.getDoubleGateMeetingGapMm(slug, gate_data);
        if (meetMm > 0) {
            $gate.append('<span class="fc-gate-spacing fc-gate-middle-spacing">' + meetMm + '</span>');
        }

        this.renderGateLeaves($gate, slug, gate_data, calc);
    },

    /**
     * Gate drawn to scale as the QuickScreen gate is built: slats between the side frames of each leaf, a 65 or 90 rail
     * as the top and bottom member of every leaf, and a double's leaves the latch gap apart.
     */
    renderGateLeaves: function($gate, slug, gate_data, calc) {
        $gate = $($gate);
        $gate.children('.fc-slat-gate').remove();
        $gate.removeClass('fc-slat-gate-drawn fc-slat-gate--double fc-slat-gate--narrow fc-slat-gate--centre-line');
        if (!$gate.length || !this.isMainSlatSlug(slug)) {
            return;
        }

        var spanMm = this.getGateOpeningWidthMm(slug, gate_data, calc);
        if (!Number.isFinite(spanMm) || spanMm <= 0) {
            return;
        }
        var isDouble = this.isSlatDoubleGate(gate_data);
        var scale = parseFloat(FENCE.get('item', 'base_margin')) || 0.1;
        var meetPx = this.getDoubleGateMeetingGapMm(slug, gate_data) * scale;
        var rails = '<span class="fc-slat-gate__rail fc-slat-gate__rail--top"></span><span class="fc-slat-gate__rail fc-slat-gate__rail--bot"></span>';
        var leaf = '<span class="fc-slat-gate__leaf">' + rails + '</span>';

        // Width Dimension From, as the drawer card draws it: the opening measured over the gate posts' outer faces or centres.
        var wdf = parseInt((gate_data?.[0]?.settings?.fields || []).find(function(item) {
            return item && item.key === 'width_dimension_from';
        })?.val, 10);
        var centreLine = wdf === -1;
        var postMm = parseInt(FENCE.get(slug, 'post'), 10) || 50;
        var measure =
            '<span class="fc-slat-gate-measure">' +
                '<span class="fc-slat-gate-measure__figure"></span><span class="fc-slat-gate-measure__ref"></span>' +
            '</span>';
        // Its figures wait for the posts: the ends are marked No Post after the gate is drawn (syncGateMeasure).
        var gauge = {
            spanMm: spanMm,
            gapLeftMm: parseInt(FENCE.get(slug, 'gate_space_left'), 10) || 0,
            gapRightMm: parseInt(FENCE.get(slug, 'gate_space_right'), 10) || 0,
            postMm: postMm,
            centreLine: centreLine,
            scale: scale,
            centresMm: parseInt(this.getGatePanelSizeCenter(slug, parseInt(calc?.gate?.width, 10) || 0, postMm, gate_data), 10)
        };
        var self = this;

        // First child, so the label and the hinge/latch overlay paint over the leaves.
        $gate
            .css({ width: spanMm * scale + 'px', maxWidth: spanMm * scale + 'px' })
            .addClass('fc-slat-gate-drawn')
            .toggleClass('fc-slat-gate--double', isDouble)
            // Under a STD 975 leaf, its label can't clear the latch at mid height (style.css).
            .toggleClass('fc-slat-gate--narrow', isDouble && (spanMm * scale - meetPx) / 2 < 97)
            .toggleClass('fc-slat-gate--centre-line', centreLine)
            .prepend(
                '<span class="fc-slat-gate" aria-hidden="true" style="--fc-slat-gate-meet-px: ' + meetPx + 'px">' +
                    leaf + (isDouble ? leaf : '') + measure +
                '</span>'
            )
            .each(function() {
                this.fcGateMeasure = gauge;
                self.syncGateMeasure(this);
            });
    },

    // Counts the posts that stand beside the gate: a No Post end still added its 50mm (4,340 "outside of posts" on a 4,240 run).
    // Fills the Step 3 caption and the project plan's Centres figure for the gate, which read 4,290W between two "(0)" posts.
    syncGateMeasure: function(gateEl) {
        var m = gateEl && gateEl.fcGateMeasure,
            line = m && gateEl.querySelector('.fc-slat-gate-measure');
        if (!line) {
            return;
        }
        var stands = function(step) {
            var node = gateEl[step];
            while (node && !node.classList.contains('panel-post') && !node.classList.contains('fencing-panel-item')) {
                node = node[step];
            }
            return !!node && node.classList.contains('panel-post') && !node.classList.contains('no-post');
        };
        var left = stands('previousElementSibling') ? 1 : 0,
            right = stands('nextElementSibling') ? 1 : 0,
            reachMm = m.centreLine ? m.postMm / 2 : m.postMm,
            refs = m.centreLine
                ? ['Opening Width', 'From Post Centre', 'Post Centres']
                : ['Opening Width', 'Outside Of Post', 'Outside Of Posts'];
        line.style.left = -(m.gapLeftMm + left * reachMm) * m.scale + 'px';
        line.style.right = -(m.gapRightMm + right * reachMm) * m.scale + 'px';
        line.querySelector('.fc-slat-gate-measure__figure').textContent =
            Math.round(m.spanMm + m.gapLeftMm + m.gapRightMm + (left + right) * reachMm).toLocaleString('en-AU');
        line.querySelector('.fc-slat-gate-measure__ref').textContent = refs[left + right];
        var centres = gateEl.querySelector('.fc-panel-size-center');
        if (centres && Number.isFinite(m.centresMm)) {
            centres.textContent = Math.round(m.centresMm - (2 - left - right) * m.postMm / 2) + 'W';
        }
    },

    /** A panel or Infill opening the cart bills a centre support rail for gets it drawn, spaced evenly across its width. */
    syncPanelCentreRail: function(panelEl, fenceSlug) {
        var scale = parseFloat(FENCE.get('item', 'base_margin')) || 0.1;
        var widthMm = Math.round((parseFloat(panelEl.getAttribute('data-width')) || 0) / scale);
        if (!widthMm) {
            widthMm = parseInt(String(panelEl.querySelector('.fc-panel-size')?.textContent || '').replace(/[^0-9]/g, ''), 10) || 0;
        }
        var wants = panelEl.classList.contains('panel-item') ? this.centreRailsForWidth(fenceSlug, widthMm) : 0;

        var rails = Array.from(panelEl.querySelectorAll(':scope > .fc-slat-csr'));
        while (rails.length > wants) {
            rails.pop().remove();
        }
        while (rails.length < wants) {
            var rail = document.createElement('span');
            rail.className = 'fc-slat-csr';
            rail.setAttribute('aria-hidden', 'true');
            panelEl.appendChild(rail);
            rails.push(rail);
        }
        rails.forEach(function(el, i) {
            el.style.left = ((i + 1) * 100) / (wants + 1) + '%';
        });
    },

    //----------------------------------------------------------------------------------

    applyRefreshGateLabel: function(fd, calc) {
        var slug = fd?.slug;
        if (!this.isMainSlatSlug(slug)) return;
        if (!$(FENCES.el.fencingPanelGate).length) return;

        var panel_unit = FENCES.defaultValues.unit;
        var custom_fence = fd?.info || [];

        var gate_data = custom_fence.filter(function(item) {
            return item.control_key == 'gate';
        });

        var gate_hinge_type = gate_data[0]?.settings?.fields?.find(function(item) {
            return item.key == 'gate_hinge_type';
        });

        var panel_name = 'GATE';
        if (gate_hinge_type) {
            panel_name = gate_hinge_type?.val == 'opt-1' ? 'STD GATE' : 'SC GATE';
        } else {
            panel_name = 'SC GATE';
        }

        this.applyGateLabel(slug, gate_data, calc, panel_unit, panel_name);

        var center_point = FENCE.get(slug, 'post');
        var physW = parseInt(calc?.gate?.width, 10);
        var panel_size_center = this.getGatePanelSizeCenter(
            slug,
            Number.isFinite(physW) ? physW : 0,
            center_point,
            gate_data
        );
        $(FENCES.el.fencingPanelGate).find('.fc-panel-size-center').text(panel_size_center);
    },

    //----------------------------------------------------------------------------------

    shouldApplyPostSpacingOverride: function(slug) {
        return !this.isSlatLike(slug);
    },

    //----------------------------------------------------------------------------------

    getContextFieldValue: function(context, name, defVal = '') {
        var fields = context?.tabInfo?.[0]?.fields || [];
        for (let i = 0; i < fields.length; i++) {
            if (fields[i]?.name === name) {
                var v = fields[i]?.value;
                if (v !== undefined && v !== null && v !== '') return v;
            }
        }
        return defVal;
    },

    //----------------------------------------------------------------------------------

    getFenceSettingValue: function(context, controlKey, key, defVal = '') {
        var arr = context?.fenceInfo || [];
        var found = arr.find(function(item) {
            return item?.control_key === controlKey;
        });
        var settings = found?.settings;
        if (!Array.isArray(settings)) return defVal;
        var s = settings.find(function(item) {
            return item?.key === key;
        });
        var v = s?.val;
        return (v !== undefined && v !== null && v !== '') ? v : defVal;
    },

    //----------------------------------------------------------------------------------

    isGateAccessorySlug: function(slug) {
        var s = String(slug || '');
        return s === 'gate+kit' || s === 'gate+hinges' || s === 'gate+latch';
    },

    hasConfiguredGate: function(array, gate_data) {
        if (Array.isArray(gate_data) && gate_data.length) {
            return true;
        }
        return (array || []).some(function(item) {
            var s = String(item?.slug || '');
            if (this.isGateAccessorySlug(s)) {
                return false;
            }
            return /^(gate\+(?:converter\+)?(1000|1200|1800)|gate(\+1)?)$/.test(s);
        }, this);
    },

    /**
     * Barr / flat_top / slat: gate+kit with every gate; normalize gate+1 → gate+{height} on project-plan.
     */
    ensureGateKitLine: function(array, gate_data, fenceHeight, isSTDGate) {
        array = array || [];
        if (!Array.isArray(gate_data) || !gate_data.length) {
            return array;
        }

        if (!array.some(function(item) { return item?.slug === 'gate+kit'; })) {
            array.push({ slug: 'gate+kit', qty: 1 });
        }

        if (isSTDGate && fenceHeight) {
            var stdSlug = 'gate+' + fenceHeight;
            var hasStd = array.some(function(item) { return item?.slug === stdSlug; });
            if (!hasStd) {
                array = array.filter(function(item) {
                    var s = item?.slug;
                    return s !== 'gate' && s !== 'gate+1';
                });
                array.push({ slug: stdSlug, qty: 1 });
            }
        }

        return array;
    },

    /**
     * Barr @ 1000mm fence height: gate opening requires gate+converter+1000 (standard or custom).
     */
    ensureBarrGateConverter1000: function(array, gateKit2Template) {
        array = array || [];
        if (!gateKit2Template?.slug) {
            return array;
        }
        var converterSlug = gateKit2Template.slug + '+1000';
        if (!array.some(function(item) { return item?.slug === converterSlug; })) {
            array.push({
                slug: converterSlug,
                qty: parseInt(gateKit2Template.qty, 10) || 1
            });
        }
        return array;
    },

    applyGateKitConditions: function(array, context, gateKit2Template) {
        var fence = context?.tabInfo?.[0]?.fence;
        if ($.inArray(fence, ['barr', 'flat_top', 'slat', 'slat_fence', 'slat_fence_infill']) === -1) {
            return array;
        }

        var fenceInfo = context?.fenceInfo || [];
        var gate_data = fenceInfo.filter(function(item) {
            return item.control_key == 'gate';
        });

        if (!this.hasConfiguredGate(array, gate_data)) {
            return array;
        }

        // STD unless use_std is explicitly false (missing field = standard gate).
        var isSTDGate =
            typeof FENCE !== 'undefined' && typeof FENCE.isStdGate === 'function'
                ? FENCE.isStdGate(gate_data)
                : this.isSlatStdGate(gate_data);

        var fenceHeight = '';
        if (this.isSlatLike(fence)) {
            var maxH = this.getContextFieldValue(context, 'max_fence_height', '');
            fenceHeight = this.getHeightKeyFromMax(maxH);
        } else {
            fenceHeight = parseInt(this.getContextFieldValue(context, 'fence_height', ''), 10);
            if (isNaN(fenceHeight) || !fenceHeight) {
                fenceHeight = parseInt(context?.calc?.fence_size?.height, 10);
            }
            fenceHeight = !isNaN(fenceHeight) && fenceHeight ? fenceHeight : '';
        }

        if (isSTDGate) {
            array = this.ensureGateKitLine(array, gate_data, fenceHeight, true);
        } else if (!gateKit2Template?.slug) {
            array = this.ensureGateKitLine(array, gate_data, fenceHeight, false);
        } else {
            var converterSlug = [gateKit2Template.slug, fenceHeight].filter(Boolean).join('+');
            var hasConverter = array.some(function(item) { return item?.slug === converterSlug; });
            if (!hasConverter) {
                array.push({ ...gateKit2Template, slug: converterSlug });
            }

            var stdGateSlug = fenceHeight ? 'gate+' + fenceHeight : '';
            array = array.filter(function(item) {
                var slug = String(item?.slug || '');
                if (this.isGateAccessorySlug(slug)) {
                    return true;
                }
                return slug !== 'gate' && slug !== stdGateSlug;
            }, this);

            array = this.ensureGateKitLine(array, gate_data, fenceHeight, false);
        }

        if (fence === 'barr' && fenceHeight === 1000) {
            array = this.ensureBarrGateConverter1000(array, gateKit2Template);
        }

        return array;
    },

    //----------------------------------------------------------------------------------

    /**
     * Sums planner cart lines panel_post+raked_post by opt-1..5 (matches 4-SLAT.php post option slugs).
     */
    aggregatePostOptQtyFromCart: function(array, context) {
        var byOpt = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        var total = 0;
        var re = /^(?:panel_post|raked_post)\+opt-(\d+)/;
        (array || []).forEach(function(item) {
            var slug = item?.slug || '';
            var m = re.exec(slug);
            if (!m) return;
            var n = parseInt(m[1], 10);
            if (!n || n < 1 || n > 5) return;
            // A Slat Gate ONLY post is optional but still planned: grout, adapters and the summary count it.
            var q = parseInt(item.optional ? item.suggested_qty : item.qty, 10) || 0;
            if (q <= 0) return;
            byOpt[n] += q;
            total += q;
        });

        // Gate Options modal: First/Second post (opt-1…opt-5) — not on data-cart-key lines.
        try {
            var rawFence = context?.tabInfo?.[0]?.fence || '';
            var canon =
                typeof normalizeFenceStyleSlug === 'function'
                    ? normalizeFenceStyleSlug(rawFence)
                    : rawFence;
            if (canon === 'slat_fence') {
                canon = 'slat';
            }
            if (context && canon === 'slat') {
                var fenceInfo = context.fenceInfo || [];
                var gateItem = fenceInfo.find(function(it) {
                    return it?.control_key === 'gate';
                });
                var fields = gateItem?.settings?.fields || [];
                ['gate_first_post', 'gate_second_post'].forEach(function(key) {
                    var f = fields.find(function(x) {
                        return x?.key === key;
                    });
                    var val = f?.val;
                    if (!val) return;
                    var mm = /^opt-(\d)$/.exec(String(val));
                    if (!mm) return;
                    var num = parseInt(mm[1], 10);
                    if (num < 1 || num > 5) return;
                    byOpt[num] += 1;
                    total += 1;
                });
            }
        } catch (eGateOpt) {}

        return { byOpt: byOpt, total: total };
    },

    /**
     * Panel count from calculate_fences() — matches form F326-style "panel QTY" for SFS (F239 / F238).
     */
    slatPanelCountFromCalc: function(calc) {
        if (!calc) return 0;
        var lp = calc.long_panel?.count || 0;
        var sp = calc.short_panel?.count || 0;
        return lp + sp;
    },

    /**
     * Slat fence catalog row from `4-SLAT.php` (via `fc_data` in planner.php).
     */
    resolveSlatCatalogInfo: function(info) {
        var src = info || {};
        if (
            (parseInt(src.max_panel_span_mm, 10) > 0) ||
            (parseInt(src.max_panel_width_mm, 10) > 0)
        ) {
            return src;
        }
        if (typeof fc_data !== 'undefined') {
            return fc_data.slat || fc_data.slat_fence || src;
        }
        return src;
    },

    /**
     * Slat Planner V6 F141: span divisor for panel qty — floor(overall / span) + 1 (F82 + 1).
     * Value from `4-SLAT.php` → `max_panel_span_mm`.
     */
    getMaxPanelSpanMmFromInfo: function(info) {
        var cfg = this.resolveSlatCatalogInfo(info);
        var v = parseInt(cfg.max_panel_span_mm, 10);
        return (Number.isFinite(v) && v > 0) ? v : NaN;
    },


    /**
     * Raw Step 2 overall (measurement box) before width-dimension offset — used for Slat panel layout.
     */
    readSlatRawOverallMm: function(custom_fence_tab, slug) {
        var stored = NaN;
        if (typeof fcReadCalculateValueForStyle === 'function' && custom_fence_tab && custom_fence_tab[0]) {
            stored = parseInt(fcReadCalculateValueForStyle(custom_fence_tab[0], slug), 10);
        }
        // Pooling asks about other sections, and the box only holds the one on screen: a job billed every section at its length.
        if (this.slatReadingSavedSection && Number.isFinite(stored)) {
            return stored;
        }
        var rawOv = parseInt(String($('.measurement-box-number').val() || '').replace(/,/g, ''), 10);
        if (!Number.isFinite(rawOv)) {
            rawOv = stored;
        }
        return Number.isFinite(rawOv) ? rawOv : NaN;
    },

    /**
     * Slat infill: SFS / slat BOM must use the real panel tally (No# Of Panels + cart), not only
     * `calculate_fences()` when it can diverge, and not only visible `.panel-item` rows (preview hides
     * extras behind an "X more panels" tile).
     */
    slatInfillEffectivePanelCount: function(context, calc) {
        var fromCtx = parseInt(String(this.getContextFieldValue(context, 'panel_count', '')), 10);
        if (Number.isFinite(fromCtx) && fromCtx > 0) return fromCtx;

        try {
            if (typeof $ !== 'undefined') {
                var jq = $('[name="panel_count"]');
                if (jq.length) {
                    var live = parseInt(String(jq.val()), 10);
                    if (Number.isFinite(live) && live > 0) return live;
                }
            }
        } catch (e) {}

        try {
            var rendered = document.querySelectorAll('.panel-item:not(.fencing-raked-panel)');
            var nRendered = rendered ? rendered.length : 0;
            var hiddenExtra = 0;
            var banner = document.querySelector('.infill-hidden-panels .text-uppercase');
            if (banner && banner.textContent) {
                var txt = banner.textContent.replace(/\u00a0/g, ' ').trim();
                var mm = /^([\d,\s]+)\s+more\s+panels/i.exec(txt);
                if (mm) {
                    hiddenExtra = parseInt(String(mm[1]).replace(/[, ]+/g, ''), 10) || 0;
                }
            }
            var domTotal = nRendered + hiddenExtra;
            if (domTotal > 0) return domTotal;
        } catch (e2) {}

        return this.slatPanelCountFromCalc(calc);
    },

    /**
     * Gate posts that are "Base Plated" for glue F421 (gate side). Uses Gate Options First/Second post
     * when set; otherwise the options of the posts the gate hangs off.
     */
    countGateBasePlatedPostsForGlue: function(calc, context) {
        var n = calc?.gate?.count;
        if (!(n > 0)) return 0;
        try {
            var fenceInfo = context?.fenceInfo || [];
            var gateItem = fenceInfo.find(function(it) {
                return it?.control_key === 'gate';
            });
            var fields = gateItem?.settings?.fields || [];
            var gf = fields.find(function(x) {
                return x.key === 'gate_first_post';
            })?.val;
            var gs = fields.find(function(x) {
                return x.key === 'gate_second_post';
            })?.val;
            if (gf || gs) {
                var c = 0;
                if (gf === 'opt-1') c++;
                if (gs === 'opt-1') c++;
                return c;
            }
            // Was a flat 2, so a Cement In gate got suggested glue and its posts lost their rods.
            return this.slatGatePostOptions(fenceInfo, gateItem, context?.tabInfo?.[0]).filter(function(opt) {
                return opt === 'opt-1';
            }).length;
        } catch (e) {}
        return 0;
    },

    /**
     * Extra BOM lines from slat-fence-app.html / FSQ_FORM_140003302026 sku_lines:
     * - S-120ROD: F422+F240+F342 (base-plated + wall-fix fence posts; F422 = gate wall-fix in Gates mode)
     * - SOUD-CA1400: F421+F241 with F421=F420/4, F241=ceil(F240/4); F240 = base-plated fence posts only
     * - GROUT: F423+F344 (cement-in fence + gate cement)
     * - XPL-EP: F239+F523 → F239 = 4 end caps per panel (2 side frames × 2 ends), ordered as
     *   ceil(4 × panelCount / pack_qty[sfs+end_caps]); pack is 2PK, so 2 packs per panel
     * - XPL-6000-SF: F238+F524 = 2×panelCount×(panel height − getSfsLengthDeductionMm())/1000
     *   metres, rounded once on the job total (pooled via pooledSlatMetreQtyForSection)
     */
    applySlatFormulaFixings: function(array, context, calc, addOrInc) {
        var fenceKind = context?.tabInfo?.[0]?.fence;
        // FSQ infill tab: matrix forces "No Post" — no S-120ROD, cement glue, or slat_post lines (slat-fence-app.html).
        var isSlatInfill = fenceKind === 'slat_fence_infill';

        // Rods, glue and concrete are optional add-ons (like Barr's base_plate+dynabolts) unless the style's Accessories
        // setting says otherwise: listed with a suggested qty, out of the cart total until "Add to cart".
        var acc = FENCES.cartItems;
        var accessory = function(key, slug, fallback, units) {
            var rule = acc.accessoryRule(context, key, fallback);
            acc.addAccessory(array, slug, rule, acc.accessoryQty(rule, units));
        };

        var postAgg = this.aggregatePostOptQtyFromCart(array, context);
        var byOpt = postAgg.byOpt;
        // FSQ M63 num 1 = Base Plated, 2 = Cement In, 3 = Wall Fix (see form MCQ 63 export).
        var gateBasePosts = this.countGateBasePlatedPostsForGlue(calc, context);
        // A gate's base-plated posts bill their plates but no rods (F763 = F422 + F240 + F342), so they count apart.
        var baseFencePosts = Math.max(0, (byOpt[1] || 0) - gateBasePosts);
        var wallFixFencePosts = byOpt[3] || 0;
        var cementPosts = byOpt[2] || 0;
        var coreDrilledPosts = byOpt[4] || 0;
        var turns = this.slatTurnCount(context?.fenceInfo, array);
        var threadRodPosts = baseFencePosts + wallFixFencePosts;

        if (!isSlatInfill) {
            if (threadRodPosts > 0) {
                accessory('thread_rods', 'slat_fixings+thread_rods', { status: 'optional', qty: 1, per: 1 }, threadRodPosts);
            }

            // FSQ: F241 = ceil(F240/4), F421 = F420/4, SOUD qty = round(F421+F241) (integerQty uses Math.round).
            var f240 = baseFencePosts;
            var f241 = f240 === 0 ? 0 : Math.ceil(f240 / 4);
            var f420 = gateBasePosts;
            var f421 = f420 === 0 ? 0 : f420 / 4;
            // Flat 1 suggested, not the computed tube count (owner's call); glueTubes still gates the pair.
            var glueTubes = Math.round(f421 + f241);
            // A lone gate post rounded to none: Gate ONLY with one end No Post listed a plate set with nothing to fix it down.
            if (!glueTubes && f420 > 0) {
                glueTubes = 1;
            }
            if (glueTubes > 0) {
                accessory('glue', 'slat_fixings+glue_tube', { status: 'optional', qty: 1 });
                accessory('glue_gun', 'slat_fixings+glue_gun', { status: 'optional', qty: 1 });
            }

            if (cementPosts > 0) {
                accessory('cement', 'slat_fixings+cement', { status: 'optional', qty: 1, per: 1 }, cementPosts);
            }

            // Billed, not suggested: a wall-fixed post's nut is tightened through a front access hole that needs a plug.
            if (wallFixFencePosts > 0) {
                addOrInc('slat_post+hole_plugs', wallFixFencePosts);
            }
        }

        var fenceHm = this.resolveSlatFenceHeightMm(context, calc);
        if (!Number.isFinite(fenceHm) || fenceHm <= 0) {
            fenceHm = parseInt(String(calc?.fence_size?.height || ''), 10) || 1800;
        }

        // Billed per job: core-drilled holes need grout, and each 135° turn the adapter the next panel fixes to.
        if (!isSlatInfill && (coreDrilledPosts > 0 || turns > 0)) {
            var groutRule = acc.accessoryRule(context, 'grout', { status: 'included', qty: 1, per: this.postsPerGroutBag });
            var postOptionLines = this.pooledSlatPostOptionLinesForSection(
                context?.tabIndex,
                coreDrilledPosts,
                turns,
                fenceHm,
                groutRule
            );
            acc.addAccessory(array, 'slat_fixings+grout', groutRule, postOptionLines.grout);
            addOrInc('slat_post+135_adapter', postOptionLines.adapters);
        }

        var panelCountFence = this.slatPanelCountFromCalc(calc);
        if (isSlatInfill) {
            var infillPanels = this.slatInfillEffectivePanelCount(context, calc);
            if (infillPanels > 0) panelCountFence = infillPanels;
        }
        // Fence panels only: the old form never frames a gate in SFS (F238, F239).
        var panelCount = panelCountFence;
        if (panelCount > 0) {
            // Side frames are cut at the panel height − the 3mm cap (the Quickscreen sheet; FSQ F238/F524 took 6), not the
            // entered fence height, and round the metres ONCE on the job total — so fence rails pool across
            // sections (same largest-remainder split as spacer packs).
            var pitchForSfs = this.resolveSlatPanelPitchInputs(context, fenceKind);
            var sfsLenMm = Math.max(
                0,
                this.computeSlatPanelHeightMmFromMaxHeight(
                    fenceHm,
                    pitchForSfs.sizePitch,
                    pitchForSfs.gapPitch,
                    fenceKind
                ) - this.getSfsLengthDeductionMm(fenceKind, pitchForSfs.gapPitch)
            );
            var railFenceQty = 0;
            if (panelCountFence > 0 && sfsLenMm > 0) {
                var railFenceM = (2 * panelCountFence * sfsLenMm) / 1000;
                var styleNormForRail =
                    typeof normalizeFenceStyleSlug === 'function'
                        ? normalizeFenceStyleSlug(fenceKind)
                        : fenceKind;
                // 0 dp: the old form's side-frame subtotals (F238, F524) already display as
                // whole metres, so rounding again at the cart line changes nothing here — unlike
                // the cut-slat line, whose subtotal carries a decimal.
                var pooledRailQty = this.pooledSlatMetreQtyForSection(
                    context?.tabIndex,
                    styleNormForRail,
                    'sfsM',
                    null,
                    0
                );
                railFenceQty =
                    pooledRailQty === null
                        ? this.slatBilledMetres(styleNormForRail, Math.round(railFenceM * 1000), railFenceM)
                        : pooledRailQty;
            }
            var railQty = railFenceQty;

            // End caps close both ends of the two side frames on every panel — 4 pieces per panel —
            // ordered in packs (XPL-EP-*-2PK = 2 pieces). Same rule for Slat and Slat Infill; the old
            // infill rule derived packs from rail metres, so caps scaled with height instead of panels.
            var endCapPieces = 4 * panelCount;
            var endCapPacks = this.ceilPackQuantity(
                endCapPieces,
                this.getPackItemsForSlug(fenceKind, 'sfs+end_caps')
            );
            if (endCapPacks > 0) {
                addOrInc('sfs+end_caps', endCapPacks);
            }
            if (railQty > 0) {
                addOrInc('sfs+rail', railQty);
            }
        }

        return array;
    },

    //----------------------------------------------------------------------------------

    // Width that takes a centre support rail; the cart and the Step 3 drawing both read it.
    centreRailMinPanelMm: 2000,

    // A Slat Infill opening this wide takes a second rail, as GO's CTS order form has it.
    centreRailTwoMinOpeningMm: 4000,

    // Rails one panel or opening of this width takes.
    centreRailsForWidth: function(fenceSlug, widthMm) {
        if (!(widthMm >= this.centreRailMinPanelMm)) {
            return 0;
        }
        return fenceSlug === 'slat_fence_infill' && widthMm >= this.centreRailTwoMinOpeningMm ? 2 : 1;
    },

    /**
     * Centre support rail (products.csv `centre_support_rail`), CTS by the metre since Nov 2026: rails the panel's height,
     * as many a panel or opening as centreRailsForWidth() gives, metres rounded up once per job. Slat gates take none (requested Nov 2026).
     */
    getCentreSupportRailCartQty: function(context, calc) {
        var fenceSlug = context?.tabInfo?.[0]?.fence || '';
        if (!this.isSlatLike(fenceSlug) || !calc) {
            return 0;
        }

        var pitch = this.resolveSlatPanelPitchInputs(context, fenceSlug);
        var panelHm = this.computeSlatPanelHeightMmFromMaxHeight(
            this.resolveSlatFenceHeightMm(context, calc),
            pitch.sizePitch,
            pitch.gapPitch,
            fenceSlug
        );
        var panels = this.slatCentreRailPanelCount(
            fenceSlug,
            calc,
            fenceSlug === 'slat_fence_infill' ? this.slatCentreRailInfillCount(context, calc) : 0
        );
        var mm = panels * Math.max(0, panelHm || 0);
        if (!(mm > 0)) {
            return 0;
        }

        var styleNorm = typeof normalizeFenceStyleSlug === 'function' ? normalizeFenceStyleSlug(fenceSlug) : fenceSlug;
        var pooled = this.pooledSlatCentreRailMetresForSection(context?.tabIndex, styleNorm);
        return pooled === null ? Math.ceil(mm / 1000 - 1e-9) : pooled;
    },

    // Openings a Slat Infill section bills rails for: the effective count, else the calc's.
    slatCentreRailInfillCount: function(context, calc) {
        return this.slatInfillEffectivePanelCount(context, calc) || parseInt(calc?.long_panel?.count, 10) || 0;
    },

    // Centre support rails the section's panels or Infill openings take. Storage passes Infill's count and width, no calc.
    slatCentreRailPanelCount: function(fenceSlug, calc, infillCount, infillWidthMm) {
        var self = this;
        var panelMinMm = this.centreRailMinPanelMm;
        var qty = 0;

        var addWidePanels = function(widthMm, count) {
            var w = parseInt(widthMm, 10);
            var n = parseInt(count, 10) || 0;
            if (Number.isFinite(w) && n > 0) {
                qty += n * self.centreRailsForWidth(fenceSlug, w);
            }
        };

        if (fenceSlug === 'slat_fence_infill') {
            addWidePanels(infillWidthMm || calc?.long_panel?.length || calc?.even_panel?.length, infillCount);
        } else {
            // Main Slat publishes even_panel on both options, so Full billed rails off a layout it never
            // drew; and in the else full_panel IS long_panel (calc.js), so it counted those bays twice.
            var panelOption = String(calc?.selected_values?.panel_option || '');
            if ((parseInt(calc?.even_panel?.count, 10) || 0) > 0 && panelOption.indexOf('full') === -1) {
                addWidePanels(calc?.even_panel?.length, calc?.even_panel?.count);
            } else {
                addWidePanels(calc?.long_panel?.length, calc?.long_panel?.count);
                addWidePanels(calc?.short_panel?.length, calc?.short_panel?.count);
            }
            if ((parseInt(calc?.left_raked?.width, 10) || 0) >= panelMinMm) {
                qty += 1;
            }
            if ((parseInt(calc?.right_raked?.width, 10) || 0) >= panelMinMm) {
                qty += 1;
            }
        }

        return qty;
    },

    applyCartConditions: function(array, context) {
        if (!this.isSlatLike(context?.tabInfo?.[0]?.fence)) {
            return array;
        }

        var fenceSlug = context?.tabInfo?.[0]?.fence || '';
        var slatSize = this.getSizeMm(context?.fenceInfo || [], 65, fenceSlug);

        var infoMeta =
            (typeof fc_data !== 'undefined' && context?.tabInfo?.[0]?.fence && fc_data[context.tabInfo[0].fence])
                ? fc_data[context.tabInfo[0].fence]
                : null;
        var slatGap = this.getGapMm(context?.fenceInfo || [], infoMeta);
        var panelPitch = this.resolveSlatPanelPitchInputs(context, fenceSlug);

        if (!Number.isFinite(slatSize) || !Number.isFinite(slatGap)) {
            return array;
        }

        var calc = context?.calc || calculate_fences();
        if (!calc) return array;

        var isSlatInfillOpenings = fenceSlug === 'slat_fence_infill';

        // Slat rows from height: fence panels use Step 2 Fence Height; gate panels use Gate Height (modal).
        var fenceHm = this.resolveSlatFenceHeightMm(context, calc);
        var gateHm = this.isMainSlatSlug(fenceSlug) ? this.resolveGateSlatHeightMm(context, calc) : fenceHm;
        var rowCountFence = this.countSlatPanelRowsFromMaxHeightMm(
            fenceHm,
            panelPitch.sizePitch,
            panelPitch.gapPitch,
            fenceSlug
        );
        var rowCountGate =
            gateHm !== fenceHm
                ? this.countSlatPanelRowsFromMaxHeightMm(
                      gateHm,
                      panelPitch.sizePitch,
                      panelPitch.gapPitch,
                      fenceSlug
                  )
                : rowCountFence;
        if (rowCountFence < 1 && rowCountGate < 1) {
            return array;
        }

        var panelCountFence = 0;

        if (isSlatInfillOpenings) {
            panelCountFence = this.slatInfillEffectivePanelCount(context, calc);
        } else {
            panelCountFence = this.slatPanelCountFromCalc(calc);
            if (calc.left_raked?.width) {
                panelCountFence += 1;
            }
            if (calc.right_raked?.width) {
                panelCountFence += 1;
            }
        }

        var sizeKey = slatSize >= 80 ? 90 : 65;
        var gapKey = this.gapMmToSpacerCatalogKey(slatGap);
        if (gapKey === null) {
            return array;
        }

        /** Row × panel lines — replace on each recalc (never accumulate). */
        var isRowPanelDerivedSlug = function(slug) {
            var s = String(slug || '');
            // qsg_spacer was the spacer line 12-24 Nov 2026: a cart saved then must lose it, or spacers bill twice.
            return /^slat\+(65|90)$/.test(s) || /^slat_spacer\+/.test(s) || /^slat_gate\+qsg_spacer_/.test(s);
        };
        array = (array || []).filter(function(item) {
            return !isRowPanelDerivedSlug(item?.slug);
        });

        var setQty = function(slug, qty) {
            qty = parseInt(qty, 10);
            if (!slug || !qty || qty <= 0) {
                return;
            }
            var found = array.find(function(item) {
                return item?.slug === slug;
            });
            if (found) {
                found.qty = qty;
            } else {
                array.push({ slug: slug, qty: qty });
            }
        };

        var addOrInc = function(slug, qty) {
            qty = parseInt(qty, 10);
            if (!qty || qty <= 0) return;
            var found = array.find(function(item) {
                return item?.slug === slug;
            });
            if (found) {
                found.qty += qty;
            } else {
                array.push({ slug: slug, qty: qty });
            }
        };

        var styleNorm =
            typeof normalizeFenceStyleSlug === 'function'
                ? normalizeFenceStyleSlug(fenceSlug)
                : fenceSlug;

        var slatPiecesFence =
            rowCountFence > 0 && panelCountFence > 0 ? rowCountFence * panelCountFence : 0;
        var gate = isSlatInfillOpenings
            ? null
            : this.slatGateBomFromControls(styleNorm, context?.fenceInfo, context?.tabInfo?.[0], calc);
        var gateLines = gate ? this.slatQsgGateLinesForSection(context?.tabIndex, gate) : null;

        // FSQ sells fence slats by the METRE of cut slat, not by piece: F214/F5 sum
        // (panel width − getSlatLengthDeductionMm()) × rows over the panels, and the colour line
        // (F575) rounds the job total — so the metres pool across sections like spacer packs do.
        // The subtotal is rounded to the old form's display precision first (see
        // slat_metre_rounding_dp): F575 re-reads F214's already-rounded text, so 18.472 m is
        // 18.5 by the time the cart line rounds it, and ships 19 rather than 18.
        // Gate slats join the same line (F404). Was rows x gates, which overwrote the fence's metres on 90mm.
        var slatDeduct = this.getSlatLengthDeductionMm(fenceSlug);
        var slatMetreDp = this.getSlatMetreRoundingDp(fenceSlug);
        var slatMSection = 0;
        if (rowCountFence > 0) {
            var addCutM = function(count, len) {
                count = parseInt(count, 10) || 0;
                len = parseFloat(len) || 0;
                if (count > 0 && len > slatDeduct) {
                    slatMSection += (count * (len - slatDeduct) * rowCountFence) / 1000;
                }
            };
            if (isSlatInfillOpenings) {
                addCutM(panelCountFence, calc?.long_panel?.length);
            } else {
                addCutM(calc?.long_panel?.count, calc?.long_panel?.length);
                addCutM(calc?.short_panel?.count, calc?.short_panel?.length);
                if (calc?.left_raked?.width) addCutM(1, calc.left_raked.width);
                if (calc?.right_raked?.width) addCutM(1, calc.right_raked.width);
            }
        }
        var slatQty = 0;
        var gateSlatMm = gate ? gate.slatMm : 0;
        if (slatMSection > 0 || gateSlatMm > 0) {
            var pooledSlatQty = this.pooledSlatCutQtyForSection(
                context?.tabIndex,
                styleNorm,
                sizeKey,
                slatMetreDp
            );
            slatQty =
                pooledSlatQty === null
                    ? this.slatCutLineMetres(styleNorm, gateSlatMm, slatMSection, slatMetreDp)
                    : pooledSlatQty;
        }
        if (slatQty > 0) {
            setQty('slat+' + sizeKey, slatQty);
        }

        // FSQ consumes spacers_per_slat (2) spacers per fence slat (F235/F522), ordered in packs.
        // Pooled across sections — see pooledSlatSpacerPacksForSection() — so the CEILING is
        // taken once for the whole job. Slat, Slat Infill and the gates share one line, slat_spacer+{gap} again (asked for Nov 2026).
        var spacerSlug = 'slat_spacer+' + gapKey;
        var fenceSlugForPack = context?.tabInfo?.[0]?.fence || 'slat';
        var itemsPerPack = this.getPackItemsForSlug(fenceSlugForPack, spacerSlug);
        var spacerPacks = 0;
        if (gapKey > 0) {
            var pooledPacks = this.pooledSlatSpacerPacksForSection(
                context?.tabIndex,
                styleNorm,
                gapKey,
                itemsPerPack
            );
            var perSlat = this.getSpacersPerSlat(fenceSlug);
            spacerPacks =
                pooledPacks === null
                    ? this.slatSpacerPacksFromTotals(
                          {
                              fence: isSlatInfillOpenings ? 0 : slatPiecesFence * perSlat,
                              infill: isSlatInfillOpenings ? slatPiecesFence * perSlat : 0,
                              gateSpacers: gate ? gate.spacers : 0
                          },
                          itemsPerPack
                      )
                    : pooledPacks;
        }
        if (spacerPacks > 0) {
            setQty(spacerSlug, spacerPacks);
        }

        // QuickScreen 16mm screws: one pack per job for its Slat and Slat Infill panels and gates (Nov 2026).
        var screwRule = FENCES.cartItems.accessoryRule(context, 'screws', { status: 'included', qty: 1 });
        var screwPacks = this.pooledSlatQsScrewPacksForSection(context?.tabIndex);
        if (screwPacks === null) {
            screwPacks = slatPiecesFence > 0 || (gate && gate.screws > 0) ? 1 : 0;
        }
        FENCES.cartItems.addAccessory(array, 'slat_gate+qsg_screws', screwRule, screwPacks * screwRule.qty);

        if (gateLines) {
            this.applySlatQsgGateLines(addOrInc, gateLines, gate);
        }

        this.applySlatFormulaFixings(array, context, calc, addOrInc);

        array = (array || []).filter(function(item) {
            return item?.slug !== 'centre_support_rail';
        });
        var centreRailQty = this.getCentreSupportRailCartQty(context, calc);
        if (centreRailQty > 0) {
            setQty('centre_support_rail', centreRailQty);
        }

        // Slat Gate ONLY posts, with their base plate sets and covers, are optional (requested Nov 2026).
        // Last, so glue and grout still count the posts.
        if (this.isSlatGateOnlyPlanner(context, calc)) {
            array.forEach(function(item) {
                var lineQty = parseInt(item?.qty, 10) || 0;
                if (/^(panel_post\+|slat_post\+base_plate_(kit|cover)$)/.test(String(item?.slug || '')) && lineQty > 0) {
                    item.optional = true;
                    item.suggested_qty = lineQty;
                    item.qty = 0;
                }
            });
        }

        return array;
    },

    /** Rebuild cart BOM for the active section after height/panel layout changes. */
    syncSlatCartForTab: function(tabIdx) {
        if (typeof fcRefreshPlannerCartForTab === 'function') {
            fcRefreshPlannerCartForTab(tabIdx);
        }
    },

    // A QuickScreen gate's lines (computeSlatQsgGateBom): the kit by the metre and the pack, the rail and joiner in the slat's
    // size, plus the hardware kept from before; a double has 1 latch + 1 drop bolt. Spacers and screws go on the fence's lines.
    applySlatQsgGateLines: function(addOrInc, lines, gate) {
        var size = gate.is90 ? '90' : '65';
        addOrInc('slat_gate+qsg_side_frame', lines.sideFrames);
        addOrInc('slat_gate+qsg_rail_' + size, gate.is90 ? lines.rails90 : lines.rails65);
        addOrInc('slat_gate+qsg_infill', lines.infill);
        addOrInc('slat_gate+qsg_cover', lines.covers);
        addOrInc('slat_gate+qsg_joiner_' + size, gate.is90 ? lines.joiners90 : lines.joiners65);
        addOrInc('slat_gate+qsg_cap', lines.caps);
        addOrInc('slat_gate+hinge_truclose', lines.hinges);
        addOrInc('slat_gate+latch_deluxe', lines.latches);
        addOrInc('slat_gate+handle', lines.handles);
        addOrInc('slat_gate+drop_bolt', lines.dropBolts);
    },

    //----------------------------------------------------------------------------------

};

// A browser zoom or another screen changes the pixels the slat rows were fitted to. The planner's own zoom refits by
// itself (HELPER.zooming); the project plan's full-screen zoom fires this resize.
window.addEventListener('resize', function() {
    SlatFence.refitSlatRows();
});

// The calculation half of this module lives in fences/calc/slat_fence.js and is attached onto
// SlatFence after all fences/*.js load. If that file goes missing the planner would fail
// SILENTLY — HELPER.call_fence_func swallows exceptions and unknown cart slugs are dropped
// without warning — so fail loudly here instead. The check must run on DOMContentLoaded, not
// setTimeout(0): a macrotask queued from this (deferred) script can run BEFORE a later deferred
// script executes, which made the guard report a false failure on every load. The spec runs all
// deferred scripts before DOMContentLoaded, so that is the earliest safe point.
(function () {
    var checkCalcModule = function () {
        var required = [
            'ceilPackQuantity', 'getPackItemsForSlug', 'getSlatConfigNumber',
            'getSlatGapPitchConfigMm', 'getSlatLengthDeductionMm', 'getSfsLengthDeductionMm',
            'getSpacersPerSlat', 'getSlatMetreRoundingDp', 'applySlatMetreRoundingDp',
            'allocatePooledPacks', 'pooledSlatSpacerPacksForSection', 'pooledSlatMetreQtyForSection',
            'pooledSlatCutQtyForSection', 'slatSpacerPacksFromTotals', 'slatBilledMetres', 'slatCutLineMetres',
            'slatGatePostOptions', 'slatGateRunCountAdjustMm', 'slatGateBomFromControls', 'slatGateBomFromValues',
            'slatGateRowsForDisplay', 'computeSlatQsgGateBom', 'slatQsgGateLinesForSection', 'pooledSlatQsScrewPacksForSection',
            'getSlatPanelEndAllowanceMm', 'isSlatQuickscreenGapPitch', 'gapSlugToPitchMm', 'countSlatPanelRowsFromMaxHeightMm',
            'computeSlatPanelHeightMmFromMaxHeight', 'computeSlatBottomGapMm',
            'countEvenPanelsFromOverallSpan', 'getRemovedEndPostsMm', 'computeSlatTotalPostsMm',
            'computeSlatPanelSpanMm', 'computeSlatEvenPanelWidthMm', 'computeSlatEvenOverMm'
        ];
        var missing = required.filter(function (name) {
            return typeof SlatFence[name] !== 'function';
        });
        if (missing.length) {
            console.error(
                'SlatFence calc module not loaded (public/assets/js/frontend/fences/calc/slat_fence.js) — ' +
                'slat quantities WILL be wrong. Missing: ' + missing.join(', ')
            );
        }
    };
    // Deferred scripts run while readyState is already 'interactive' — DOMContentLoaded has NOT
    // fired yet at that point — so only 'complete' means it is safe to check immediately.
    if (document.readyState === 'complete') {
        checkCalcModule();
    } else {
        document.addEventListener('DOMContentLoaded', checkCalcModule);
    }
}());
