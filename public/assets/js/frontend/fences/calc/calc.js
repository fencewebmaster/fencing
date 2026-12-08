// Returns the value of a multi-option field for a given control_key and slug from custom_fence data
const get_field_multi_option_value = (custom_fence, info, control_key, slug) => {
    const custom_fence_data = custom_fence.filter(item => item.control_key == control_key);
    const settings = custom_fence_data[0]?.settings.filter(item => item.key == slug);
    return settings?.[0] ? settings[0] : settings;
};

//----------------------------------------------------------------------------------

// Returns the options data for a given control_key from custom_fence and info
const get_field_options = (custom_fence, info, control_key, field_slug = null) => {
    const custom_fence_data = custom_fence.filter(item => item.control_key == control_key);
    const infoCopy = JSON.parse(JSON.stringify(info));
    const fields = infoCopy?.settings?.[control_key]?.fields || [];
    let field = field_slug ? fields.find(item => item?.slug == field_slug) : null;
    if (!field) {
        field = fields.find(item => Array.isArray(item?.options));
    }
    if (!field) {
        return [];
    }

    const field_options = field.options || [];
    const selected_val = custom_fence_data[0]?.settings?.find(item => item?.key == (field_slug || field.slug))?.val
        ?? custom_fence_data[0]?.settings?.[0]?.val;
    let options_data = field_options.filter(item => item.slug == selected_val);

    if (!options_data.length) {
        options_data = field_options.filter(item => item.default);
    }

    return options_data;
};

//----------------------------------------------------------------------------------

// Returns all field options for a given control_key from custom_fence and info
const get_field_multi_options = (custom_fence, info, control_key) => {
    const custom_fence_data = custom_fence.filter(item => item.control_key == control_key);
    const field_options = info['settings'][control_key]['fields'];
    return field_options;
};

//----------------------------------------------------------------------------------

// Returns the field data from custom_fence by slug (supports "+" in slug)
const get_field_by_slug = (custom_fence, slug) => {
    const custom_fence_data = custom_fence.filter(item => {
        if(item.slug.includes('+')) {
            return item.slug.includes(slug);
        }
        return item.slug == slug;
    });
    return custom_fence_data?.[0] ? custom_fence_data[0] : custom_fence_data;
};

//----------------------------------------------------------------------------------

/*
 * The fence calculation engine.
 * - Reads user selections and configuration from localStorage and DOM
 * - Calculates panel counts, lengths, gate and raked panel sizes, spacing, and posts
 * - Handles different panel groups (e.g., glass, offcut logic)
 * - calculate() returns a structured data object with all calculated values
 *
 * Class bodies run in strict mode: every assignment in these methods must target a
 * declared variable, and helper state moves through explicit input/return objects
 * (never instance state - calculate() runs per section and must not leak values
 * from one call into the next).
 */
class FenceCalculator {

    // --- Public API ---

    calculate(data) {
        // --------------------------------------------------
        // 1. Initialization and input extraction
        // --------------------------------------------------
        // i: selected fence item slug
        // tab: selected tab index
        // custom_fence: user customizations for this tab/item
        // custom_fence_tab: user customizations for this tab
        let rawItem = data?.item != null ? data?.item : $('.fencing-style-item.fsi-selected').attr('data-slug');
        let tab = data?.tab != null ? data?.tab : $('.fencing-tab.fencing-tab-selected').index();
        let i = normalizeFenceStyleSlug(rawItem);
        let custom_fence = readCustomFenceSegment(tab, rawItem);
        let custom_fence_tab = localStorage.getItem('custom_fence-' + tab);
        custom_fence_tab = custom_fence_tab ? JSON.parse(custom_fence_tab) : [];
        // Panel Options' note asks what the other Panel Option would lay: the section's own pick stays as saved.
        if (data?.panelOption) {
            custom_fence = this._withPanelOption(custom_fence, data.panelOption);
        }

        if (!i) return;

        let info = fc_data[i];
        // --------------------------------------------------
        // 2. Fence style detection
        // --------------------------------------------------
        const style = this._detectStyle(i, info);

        // --------------------------------------------------
        // 3. Shared input resolution (C3-C10, heights, panels, gate, raked)
        // --------------------------------------------------
        // --- Inputs (C3-C10) ---
        /*
            C3  = 11000;  // overall width
            C5  = 2450;   // panel options
            C6  = 0;      // post options
            C8  = 1060;   // add gate
            C9  = 1250;   // add raked panel left
            C10 = 1250;   // add raked panel right

            C4 (edit left side) and C7 (edit right side) are gone: both were declared 0 and never
            assigned, so the five values derived from them (C15, D24, E22, E23, E24) were each
            written once and never read. End-side adjustments come from FENCE.minus_posts() and
            HELPER.sideOptionValue() instead.
        */

        // --- Variable declarations for calculation ---
        let C3 = 0, C5 = 0, C6 = 0, C8 = 0, C9 = 0, C10 = 0;
        let left_raked_panel_height = 0;
        let left_raked_panel_width = 0;
        let right_raked_panel_height = 0;
        let right_raked_panel_width = 0;
        let short_panel_count = 0;
        let short_panel_length = 0;
        let _short_panel_length = 0;
        let offcut_gate_panel_length = 0;
        let offcut_gate_panel_count = 0;
        let left_raked_count = 0;
        let right_raked_count = 0;
        let gate_hinge_panel_count = 0;
        let gate_hinge_panel_width = 0;

        // --- Get configuration values from helpers and info ---
        const gate_post_gaps = FENCE.get(i, 'gate_post_gaps');
        const post_panel = FENCE.get(i, 'post');
        const no_post = -post_panel;
        // --- Fence heights (slat family via SlatFence; others from stored/DOM fields) ---
        let { fence_height, max_fence_height, panel_width_height_key } =
            this._resolveFenceHeights({ i, info, style, custom_fence_tab });

        // --- Main input: overall width (C3) and panel count ---
        let panel_count;
        ({ C3, panel_count } = this._resolveOverallWidth({ i, info, style, custom_fence, custom_fence_tab, C3 }));

        // --- Panel options: panel width (C5) and defaults ---
        let panel_options_data, max_panel_spacing, default_panel_width;
        ({ C5, panel_options_data, max_panel_spacing, default_panel_width } =
            this._resolvePanelWidth({ i, info, style, custom_fence, C3, fence_height, panel_width_height_key }));

        // The real ceiling on a panel's physical length for the option AND height selected, used
        // wherever a panel width is capped or re-laid. `default_panel_width` (catalog `size.default`)
        // is not it for Barr: Barr's panel options carry `width_based_height`, so the true per-panel
        // span (C5 - post) moves with fence height while `default` sits fixed at the 1200H value.
        // Off that height, capping against `default_panel_width` let a redistributed or repaired
        // panel come out wider than the height can physically build (an 1800H "2053W" panel whose
        // real maximum is 1969mm). C5 - post_panel is exactly `default_panel_width` for Flat Top
        // (the two are defined to coincide there), so this changes nothing for the styles where the
        // catalog value was already correct.
        const max_panel_width_mm =
            Number.isFinite(C5) && Number.isFinite(post_panel) && C5 - post_panel > 0
                ? Math.round(C5 - post_panel)
                : default_panel_width;

        C6 = 0; // post options

        // --- Gate inputs: span (C8), offcut gate panel, hinge/swing/placement meta ---
        let gate_data, gate_hinge_panel, gate_placement, gate_position, gate_swing, gateOnly;
        ({ gate_data, C8, offcut_gate_panel_length, offcut_gate_panel_count,
           gate_hinge_panel, gate_placement, gate_position, gate_swing, gateOnly
        } = this._resolveGateInputs({ i, info, custom_fence, post_panel, gate_post_gaps, C5,
            C8, offcut_gate_panel_length, offcut_gate_panel_count }));

        let full_panel_count = 0;
        let full_panel_length = 0;
        let even_panel_count = 0;
        let even_panel_length = 0;
        // Even panels before the width is rounded to a whole millimetre - see 'length_exact' below.
        let long_panel_length_exact = 0;
        let long_panel_count = 0;
        let long_panel_length = 0;
        let offcut_panel_count = 0;
        let offcut_panel_length = 0;
        let _offcut_panel_length = 0;

        let gate_count = 0;
        let gate_length = 0;
        let gate_width = 0;
        let extra_panel_count = 0;
        let leftover_span = 0;
        let slat_even_over_mm = 0;


        // --- Raked panels: left/right are symmetric, resolved per side ---
        const leftRaked = this._resolveRakedSide(custom_fence, info, 'left_side', 'left_raked', post_panel);
        C9 = leftRaked.width;
        left_raked_panel_height = leftRaked.height;
        left_raked_panel_width = leftRaked.panel_width;
        const rightRaked = this._resolveRakedSide(custom_fence, info, 'right_side', 'right_raked', post_panel);
        C10 = rightRaked.width;
        right_raked_panel_height = rightRaked.height;
        right_raked_panel_width = rightRaked.panel_width;

        // --------------------------------------------------
        // 4. Style-specific panel layout - first dispatch point
        //    (infill / shared even-full panel family; glass runs at the
        //    second dispatch point below because it needs the side widths)
        // --------------------------------------------------
        if (style.isInfill) {
            // Infill panel layout lives in fences/calc/slat_fence_infill.js: no computed
            // geometry, just the entered opening times the user's panel count, everything
            // else zeroed. The keys match these locals by name.
            ({
                full_panel_count, full_panel_length,
                even_panel_count, even_panel_length,
                long_panel_count, long_panel_length,
                offcut_panel_count, offcut_panel_length,
                gate_count, gate_length, gate_width,
                gate_hinge_panel_count, gate_hinge_panel_width,
                left_raked_panel_height, left_raked_panel_width,
                right_raked_panel_height, right_raked_panel_width
            } = SlatFenceInfill.calculatePanels({
                panelCount: panel_count,
                openingWidthMm: C3
            }));
        } else {
            // Panel layout for Flat Top / Barr / main Slat lives in _calculatePanelLayout() —
            // a verbatim move of the former branch body. State goes in and comes back by name;
            // values the layout does not touch on a given path return unchanged.
            ({
                full_panel_count,
            full_panel_length,
            even_panel_count,
            even_panel_length,
            long_panel_count,
            long_panel_length,
            long_panel_length_exact,
            short_panel_count,
            short_panel_length,
            offcut_panel_count,
            offcut_panel_length,
            offcut_gate_panel_count,
            offcut_gate_panel_length,
            gate_count,
            gate_width,
            gate_length,
            gate_hinge_panel_count,
            gate_hinge_panel_width,
            _short_panel_length,
            _offcut_panel_length,
            extra_panel_count,
            leftover_span,
            slat_even_over_mm
            } = this._calculatePanelLayout({
                i,
            info,
            custom_fence,
            custom_fence_tab,
            gate_data,
            gateOnly,
            panel_options_data,
            gate_hinge_panel,
            gate_swing,
            gate_post_gaps,
            post_panel,
            C3,
            C5,
            C8,
            C9,
            C10,
                full_panel_count,
            full_panel_length,
            even_panel_count,
            even_panel_length,
            long_panel_count,
            long_panel_length,
            short_panel_count,
            short_panel_length,
            offcut_panel_count,
            offcut_panel_length,
            offcut_gate_panel_count,
            offcut_gate_panel_length,
            gate_count,
            gate_width,
            gate_length,
            gate_hinge_panel_count,
            gate_hinge_panel_width,
            _short_panel_length,
            _offcut_panel_length,
            extra_panel_count
            }));
        }


        // --------------------------------------------------
        // 5. Common adjustments (all styles except noted)
        // --------------------------------------------------

        // Post removal (Barr-style; Slat main uses fixed post layout from overall width).
        const removed_posts_mm = FENCE.minus_posts(custom_fence);
        let no_post_capped_mm = 0;
        ({
            full_panel_length, even_panel_length, long_panel_length, long_panel_length_exact,
            short_panel_length, offcut_panel_length, short_panel_count,
            capped_mm: no_post_capped_mm
        } = this._applyPostRemovalAdjustment({
            removedPostsMm: removed_posts_mm,
            skip: style.isMainSlat,
            default_panel_width: max_panel_width_mm,
            long_panel_count, short_panel_count, long_panel_length_exact,
            full_panel_length, even_panel_length, long_panel_length,
            short_panel_length, offcut_panel_length,
            _short_panel_length, _offcut_panel_length
        }));

        // Full-panel plans whose remainder cannot be built, re-laid as equal panels.
        ({
            long_panel_count, long_panel_length,
            short_panel_count, short_panel_length,
            offcut_panel_count, offcut_panel_length
        } = this._repairFullPanelPlan({
            style, panel_options_data, post_panel, default_panel_width: max_panel_width_mm,
            leftover_span, _short_panel_length,
            // Main Slat's C14 already carries the width a No Post end frees, so handing the repair the
            // same width again counted it twice: 2,200 with one No Post end came out 2,250.
            removed_posts_mm: style.isMainSlat ? 0 : removed_posts_mm,
            long_panel_count, long_panel_length,
            short_panel_count, short_panel_length,
            offcut_panel_count, offcut_panel_length
        }));


        // --- Offcut logic for panel group 'b' ---
        // Fence config `offcut.panel` / `offcut.gate` (e.g. 4-SLAT.php) toggle **display** of offcut tiles only.
        // Do not zero gate_count / panels — that would remove the real gate or bays from the diagram.
        if( style.isPanelGroupB ) {
            if( info.offcut && info.offcut.panel === false ) {
                offcut_panel_count = 0;
            }
            if( info.offcut && info.offcut.gate === false ) {
                offcut_gate_panel_count = 0;
                offcut_gate_panel_length = 0;
            }
        }

        /* RC BUG - 061725
        if( long_panel_length && long_panel_count == 0 ) {
            long_panel_count = 1;
        }
        */

        // --- Side width calculations ---
        const left_side_width = HELPER.sideOptionValue('left', custom_fence, info, true);
        const right_side_width = HELPER.sideOptionValue('right', custom_fence, info, true);
        let left_side_width_d = HELPER.sideOptionValue('left', custom_fence, info);
        let right_side_width_d = HELPER.sideOptionValue('right', custom_fence, info);

        // Default spacing/message used in UI.
        // - For panel_group 'b' (Flat Top, Barr, Slat, etc) this is the panel spacing input (or default 50).
        // - For panel_group 'a' (Glass Pool) this will be overwritten by the solver result below.
        let spacing_width = max_panel_spacing;
        let msg = '';
        // Verified alternative overall lengths from the glass solver on failure - carried on
        // selected_values so the UI can auto-adjust instead of showing the raw error.
        let closest_lengths = null;
        // Panel-to-panel clamp outcome from the glass solver (GlassPoolCalc.clampResult);
        // stays null for every other style and for gate-only glass.
        let clamp = null;

        // --------------------------------------------------
        // 6. Style-specific panel layout - second dispatch point (glass solver)
        // --------------------------------------------------
        // Glass Pool: use the glass solver ONLY for glass pool fences with actual panel runs.
        // Gate-only mode has no infill panels to solve; running the solver still subtracts the gate
        // from overall and looks for regular panels, which fails and surfaces a bogus "no solutions" error.
        // Running this for other fence types can override counts/hinge widths and cause "no solutions" errors to leak.
        if (style.isGlass && !gateOnly) {
            // Glass panel layout lives in fences/calc/glass_pool.js — the solver glue around
            // calculateGlassFencing(). Gate-only stays excluded here: the solver would subtract
            // the gate and hunt for regular panels that don't exist, surfacing a bogus
            // "no solutions" error. The keys match these locals by name.
            // data.clampEnforce is the planner's dry run ("what gap would the clamp minimum
            // give?") - it enforces without the customer's stored acceptance and never renders.
            const clampRequest = (typeof GlassPool.clampRequest === 'function')
                ? GlassPool.clampRequest(custom_fence, info, { forceEnforce: data?.clampEnforce === true })
                : null;
            ({
                spacing_width, msg, closest_lengths, clamp,
                long_panel_count, long_panel_length,
                short_panel_count, short_panel_length,
                gate_hinge_panel_count, gate_hinge_panel_width
            } = GlassPool.calculatePanels({
                slug: i,
                info: info,
                customFence: custom_fence,
                gateData: gate_data,
                gateOnly: gateOnly,
                overallLengthMm: C3,
                gateCount: gate_count,
                gateWidthMm: gate_width,
                gateHingePanelWidthMm: gate_hinge_panel_width,
                leftRakedWidthMm: left_raked_panel_width,
                rightRakedWidthMm: right_raked_panel_width,
                leftSideWidthD: left_side_width_d,
                rightSideWidthD: right_side_width_d,
                defaultPanelSizeMm: C5,
                panelGapMm: max_panel_spacing,
                clamp: clampRequest
            }));

            // The glass solver sets its own panel widths on a 50mm increment; the even-panel
            // figure computed further up does not describe them, so drop it rather than leave a
            // stale fraction on the result for someone to trust later.
            long_panel_length_exact = 0;
        }

        // --------------------------------------------------
        // 7. Final normalization (gate-only and glass count zeroing)
        // --------------------------------------------------
        // --- Gate only logic ---
        if( gateOnly ) {
            short_panel_count = long_panel_count = even_panel_count = 0;
            // The off-cut tile is per panel cut down, and a gate-only section cuts none. Zeroed with
            // the counts so a stale "PANEL OFF-CUT 6x135W" cannot outlive the panels it came from.
            offcut_panel_count = 0;
            offcut_panel_length = 0;
        }
        if( style.isGlass ) {
             offcut_panel_count = 0;
        }
        // A panel the drawing will not show (zero or negative width: a gate run with no room beside
        // it) leaves no off-cut either - a "PANEL OFF-CUT 1x2410W" tile stood beside a bare gate run.
        if (long_panel_count > 0 && !(long_panel_length > 0)) {
            long_panel_count = 0;
            offcut_panel_count = 0;
            offcut_panel_length = 0;
        }
        // The mirror, main Slat only: a Full run shorter than one bay lays no full panel, and the Fence
        // Summary read the unused stock width as the panel size (2,450W beside the 2,100 bay drawn).
        if (style.isMainSlat && long_panel_length > 0 && !(long_panel_count > 0)) {
            long_panel_length = 0;
        }
        // A zero-width off-cut is no off-cut: the tile already needed both, but the Fence Summary printed the
        // bare count ("Offcut Panels: 1") for an uncut stock panel - a 2,500 Even run, or where the No Post fit lands.
        if (offcut_panel_count > 0 && !(offcut_panel_length > 0)) {
            offcut_panel_count = 0;
        }

        // --------------------------------------------------
        // 8. Result object construction and return
        // --------------------------------------------------
        const fence_height_visual = style.isSlatLike ? max_fence_height : fence_height;
        // Even only: Full panels re-lay a capped run in _repairFullPanelPlan, so nothing is lost there.
        const no_post_shortfall =
            style.isPanelGroupB && !style.isMainSlat && !style.isInfill &&
            (panel_options_data?.slug?.includes('even') || panel_options_data?.slug === undefined)
                ? HELPER.isNaNtoZero(no_post_capped_mm)
                : 0;
        const dataObj = {
            'fence_size': {
                'width': '',
                'height': HELPER.isNaNtoZero(fence_height_visual),
            },
            'full_panel': {
                'count': HELPER.isNaNtoZero(full_panel_count),
                'length': HELPER.isNaNtoZero(full_panel_length)
            },
            'even_panel': {
                'count': HELPER.isNaNtoZero(even_panel_count),
                'length': HELPER.isNaNtoZero(even_panel_length)
            },
            'long_panel': {
                'count': HELPER.isNaNtoZero(long_panel_count),
                'length': HELPER.isNaNtoZero(long_panel_length),
                // Even panels divide the run into equal widths, but the width is a whole
                // millimetre and the division rarely is. Printing the same rounded width on every
                // panel pushes the run past the ordered length by up to half a millimetre a panel,
                // so the diagram spreads the difference instead. Zero when there is nothing to
                // spread (full-size panels, infill, slat) - deliberately not isNaNtoZero(), which
                // would round away the very fraction this carries.
                'length_exact': Number.isFinite(long_panel_length_exact) && long_panel_length_exact > 0
                    ? long_panel_length_exact
                    : 0
            },
            'short_panel': {
                'count': HELPER.isNaNtoZero(short_panel_count),
                'length': HELPER.isNaNtoZero(short_panel_length)
            },
            'offcut_panel': {
                'count': HELPER.isNaNtoZero(offcut_panel_count),
                'length': HELPER.isNaNtoZero(offcut_panel_length)
            },
            'offcut_gate_panel': {
                'count': HELPER.isNaNtoZero(offcut_gate_panel_count),
                'length': HELPER.isNaNtoZero(offcut_gate_panel_length)
            },
            'gate': {
                'count': HELPER.isNaNtoZero(gate_count),
                'width': HELPER.isNaNtoZero(gate_width),
                'length': HELPER.isNaNtoZero(gate_length)
            },
            'gate_hinge_panel': {
                'count': HELPER.isNaNtoZero(gate_hinge_panel_count),
                'width': HELPER.isNaNtoZero(gate_hinge_panel_width)
            },
            'left_raked': {
                'height': HELPER.isNaNtoZero(left_raked_panel_height),
                'width': HELPER.isNaNtoZero(left_raked_panel_width),
            },
            'right_raked': {
                'height': HELPER.isNaNtoZero(right_raked_panel_height),
                'width': HELPER.isNaNtoZero(right_raked_panel_width),
            },
            'selected_values': {
                'panel_option': panel_options_data?.slug,
                'spacing': HELPER.isNaNtoZero(Math.round(spacing_width)), // .toFixed(2).replace(".00", "")
                // The glass solver's gap is rarely whole (37.2857mm and the like). Keep the exact
                // figure too so the diagram can spread the rounding across its gap labels instead
                // of losing up to half a millimetre on every one of them. Deliberately not
                // isNaNtoZero() - that helper rounds, which is the very thing this value exists to
                // avoid - so guard against NaN/Infinity without touching the fraction.
                'spacing_exact': Number.isFinite(spacing_width) && spacing_width > 0 ? spacing_width : 0,
                'message' : msg,
                'closest_lengths' : closest_lengths || null,
                // Same inert object for every non-glass style and for gate-only glass, so
                // consumers never have to null-check the key.
                'clamp': clamp || { selected: false, enforce: false, status: 'none', size: null, slug: '', gapMm: 0 },
                // Millimetres the run falls short of the entered length once No Post ends hand
                // their width to Even panels already at stock: a 2,500 wall-to-wall run of 2400W
                // panels covers 2,400. The panels are right as laid; the planner lowers Overall
                // Length by this instead (fcApplyNoPostFitLength). 0 for every other case.
                'no_post_shortfall': no_post_shortfall,
                // Main Slat Even only: mm the rounded-up panels build the run past its length. 0 for everything else.
                'even_over_mm': HELPER.isNaNtoZero(slat_even_over_mm),
                ...(style.isSlatLike ? { fence_height_key: fence_height } : {}),
            }
        };

        // console.log(dataObj);

        return dataObj;
    }

    // --- Style detection ---

    /**
     * One style-detection read. The same question was previously asked five different ways
     * (slug equality, panel_group letters, SlatFence.isMainSlatSlug / isSlatLike) scattered
     * through the function, which made adding a style a hunt across idioms. Optional-chained
     * and typeof-guarded so a missing catalog entry or module reads as "not that style"
     * instead of throwing mid-calculation.
     */
    _detectStyle(i, info) {
        return {
            isInfill: i === 'slat_fence_infill',
            isGlass: info?.panel_group == 'a',
            isPanelGroupB: info?.panel_group == 'b',
            isMainSlat: typeof SlatFence !== 'undefined' && SlatFence.isMainSlatSlug(i),
            isSlatLike: typeof SlatFence !== 'undefined' && SlatFence.isSlatLike(i)
        };
    }

    // --- Shared input resolution ---

    /**
     * Fence height resolution. Slat-family styles delegate to SlatFence (height comes from the
     * slat size/gap tab state); other styles read the stored step-2 field with DOM fallbacks
     * because the field may not be rendered yet on first calculation. Verbatim move out of
     * calculate_fences().
     */
    _resolveFenceHeights(input) {
        let { i, info, style, custom_fence_tab } = input;
        let fence_height = '';
        let max_fence_height = '';
        let panel_width_height_key = '';
        // --- Fence height selection logic ---
        if (info?.form) {
            if (style.isSlatLike) {
                const slatHeights = SlatFence.resolveCalcFenceHeights(custom_fence_tab);
                max_fence_height = slatHeights.maxFenceHeight;
                fence_height = slatHeights.fenceHeight;
                panel_width_height_key = slatHeights.panelWidthHeightKey;
            } else {
                var fhStored =
                    typeof fcReadTabRowStep2Field === 'function' && custom_fence_tab[0]
                        ? fcReadTabRowStep2Field(custom_fence_tab[0], i, 'fence_height')
                        : '';
                fence_height = parseInt(fhStored, 10);
                if (!Number.isFinite(fence_height)) {
                    fence_height = parseInt($('[data-section="2"] [name="fence_height"]').val(), 10);
                }
                if (!Number.isFinite(fence_height)) {
                    fence_height = parseInt($('[name="fence_height"]').val(), 10);
                }
                const filtered_fence_height = custom_fence_tab[0]?.fields?.filter(item => item.name == 'fence_height');
                let filtered_fence_height_value = '';
                if (filtered_fence_height && filtered_fence_height[0]) {
                    filtered_fence_height_value = filtered_fence_height[0]?.value;
                }
                if (!Number.isFinite(fence_height) && filtered_fence_height_value) {
                    fence_height = parseInt(filtered_fence_height_value, 10);
                }
                panel_width_height_key = fence_height;
            }
        }
        return { fence_height, max_fence_height, panel_width_height_key };
    }

    /**
     * Overall width (C3) and panel count. Stored calculate-value first, DOM measurement box as
     * fallback; Slat STD gate-only jobs lock C3 to the gate-derived effective width; the final
     * SlatFence offset accounts for removed end posts. Verbatim move out of calculate_fences();
     * C3 passes through so paths that do not write it keep the incoming value.
     */
    _resolveOverallWidth(input) {
        let { i, info, style, custom_fence, custom_fence_tab, C3 } = input;
        if (typeof fcReadCalculateValueForStyle === 'function' && custom_fence_tab[0]) {
            var cvStyle = fcReadCalculateValueForStyle(custom_fence_tab[0], i);
            if (cvStyle !== '' && cvStyle !== null && cvStyle !== undefined) {
                C3 = parseInt(String(cvStyle).replace(/,/g, ''), 10);
            }
        }
        if (!Number.isFinite(C3) || C3 <= 0) {
            C3 = parseInt($('.measurement-box-number').val(), 10);
        }

        if (
            style.isMainSlat &&
            (!Number.isFinite(C3) || C3 <= 0 || C3 === 9999)
        ) {
            var fdGoCalc = {
                slug: i,
                info: custom_fence,
                data: info,
                tabInfo: custom_fence_tab
            };
            if (SlatFence.shouldLockStep2OverallForStdGateOnly(fdGoCalc)) {
                var effGo = SlatFence.computeSlatGateOnlyStdOverallEffectiveMm(fdGoCalc);
                if (Number.isFinite(effGo) && effGo > 0) {
                    C3 = effGo;
                }
            }
        }

        let panel_count = parseInt($('[name="panel_count"]').val(), 10);
        const filtered_panel_count = custom_fence_tab[0]?.fields?.filter(item => item.name == 'panel_count');
        const filtered_panel_count_value = filtered_panel_count?.[0]?.value;
        panel_count = Number.isFinite(panel_count) ? panel_count : parseInt(filtered_panel_count_value, 10);
        if (!Number.isFinite(panel_count)) {
            panel_count = parseInt(info?.panel_count, 10);
        }

        C3 = SlatFence.applyCalcOverallOffset(i, C3, custom_fence, custom_fence_tab);
        return { C3, panel_count };
    }

    // A copy of the section's settings with another Panel Option picked; nothing is written back.
    _withPanelOption(custom_fence, slug) {
        const pick = { key: 'panel_option', val: slug, tag: 'div', type: 'image_option' };
        let found = false;
        const rows = (custom_fence || []).map((row) => {
            if (!row || row.control_key !== 'panel_options') {
                return row;
            }
            found = true;
            const settings = (Array.isArray(row.settings) ? row.settings : []).map((item) =>
                item && item.key === 'panel_option' ? Object.assign({}, item, { val: slug }) : item
            );
            if (!settings.some((item) => item && item.key === 'panel_option')) {
                settings.unshift(pick);
            }
            return Object.assign({}, row, { settings: settings });
        });
        if (!found) {
            rows.push({ control_key: 'panel_options', settings: [pick] });
        }
        return rows;
    }

    /**
     * Panel option resolution: the selected panel width (C5), its option record, spacing cap and
     * stock default width. Infill synthesizes an "even" option sized to the opening; glass reads
     * size.default instead of size.width; width-based-height tables and the custom width override
     * apply last. Verbatim move out of calculate_fences().
     */
    _resolvePanelWidth(input) {
        let { i, info, style, custom_fence, C3, fence_height, panel_width_height_key } = input;
        let C5;
        let panel_options_data = get_field_options(custom_fence, info, 'panel_options', 'panel_option');

        const edit_spacing = custom_fence.filter(item => item.control_key == 'edit_spacing');
        // `edit_spacing` is a glass-only spacing input in the existing planner. Slat Fence uses an
        // Edit Spacing button for slat gap, so keep panel spacing default for non-glass fences.
        const max_panel_spacing = (i === 'glass_pool' && edit_spacing.length) ? parseInt(edit_spacing[0].settings[0].val) : 50;

        // --- Panel width selection logic ---
        if (Array.isArray(panel_options_data)) {
            panel_options_data = panel_options_data[0];
        }

        if (!panel_options_data && style.isInfill) {
            panel_options_data = {
                slug: 'even',
                size: {
                    default: C3,
                    width: C3,
                }
            };
        }

        C5 = panel_options_data?.size?.width; // panel options
        if (C5 == undefined) {

            panel_options_data = info.settings.panel_options.fields[0].options.filter(function(item) {
                return item.default;
            });

            if (Array.isArray(panel_options_data)) {
                panel_options_data = panel_options_data[0];
            }

            C5 = panel_options_data.size?.width;
        }

        if( style.isGlass ) {
    	    C5 = panel_options_data?.size?.default;
    	    if (C5 === undefined) {
    	        panel_options_data = info.settings.panel_options.fields[0].options.filter(item => item.default);
    	        if (Array.isArray(panel_options_data)) {
    	            panel_options_data = panel_options_data[0];
    	        }
    	        C5 = panel_options_data.size?.default;
    	    }
    	}

        const default_panel_width = panel_options_data?.size?.default;

        // --- Handle width-based height for panels ---
        // Main Slat's panel_options block was copied from 2-BARR.php and still carries Barr's height
        // table, which drew the Full bay 1,944 wide at 1800H; Slat's pitch is its own panel span.
        if (style.isMainSlat) {
            const slatPanelPitch = SlatFence.getMaxPanelSpanMmFromInfo(info);
            if (Number.isFinite(slatPanelPitch) && slatPanelPitch > 0) {
                C5 = slatPanelPitch;
            }
        } else if (panel_options_data?.size?.width_based_height) {
            const panel_opts = panel_options_data?.size?.width_based_height;
            C5 = panel_opts?.[panel_width_height_key || fence_height];
        }

        // --- Custom panel width override ---
        const panel_options_custom = custom_fence.filter(item => item.control_key == 'panel_options_custom');
        if(panel_options_custom.length) {
            C5 = panel_options_custom[0]?.settings?.[0].val;
        }
        return { C5, panel_options_data, max_panel_spacing, default_panel_width };
    }

    /**
     * Gate input resolution: the gate span (C8) from the entered size plus post gaps (STD sizes
     * fall back to the catalog width), the leftover offcut gate panel a custom gate produces, and
     * the hinge/swing/placement metadata read off the gate control. Verbatim move out of
     * calculate_fences(); C8 and the offcut pair pass through so no-gate jobs keep their zeros.
     */
    _resolveGateInputs(input) {
        let { i, info, custom_fence, post_panel, gate_post_gaps, C5,
              C8, offcut_gate_panel_length, offcut_gate_panel_count } = input;
        const gate_data = custom_fence.filter(item => item.control_key == 'gate');
        if (gate_data.length) {
            if (gate_data[0]?.settings.size) {
                let gateSize = parseInt(gate_data[0]?.settings.size, 10);

                // Slat Fence: Gate Options "Width Dimension From" applies to gate width input.
                // - Center-line (-1): subtract 1x post width from entered measurement to get gate panel width.
                // - Outside (-2): subtract 2x post width.
                gateSize = SlatFence.getCalcGateSpanMm(i, gateSize, gate_data, post_panel);

                C8 = gateSize + gate_post_gaps;
                offcut_gate_panel_length = (C5 - post_panel) - C8 + gate_post_gaps;
                offcut_gate_panel_count = 0;
                const isCustomGate = gate_data[0]?.settings?.fields?.filter(item => item.key == 'use_std' && item.val == false);
                if (isCustomGate[0]) {
                    offcut_gate_panel_count = 1;
                }

            } else {
                C8 = parseInt(info.settings.gate.size.width) + post_panel + 20 + 20;
            }
        }
        let gate_hinge_panel = gate_data[0]?.settings?.fields.find(item => item.key == 'gate_hinge_panel_width');
        let gate_placement = gate_data[0]?.settings?.placement;
        let gate_position = gate_data[0]?.settings?.position;
        let gate_swing = gate_data[0]?.settings?.fields.find(item => item.key == 'gate_hinge_position');
        let gateOnly = gate_data[0]?.settings?.gateOnly;
        return { gate_data, C8, offcut_gate_panel_length, offcut_gate_panel_count,
                 gate_hinge_panel, gate_placement, gate_position, gate_swing, gateOnly };
    }

    /**
     * One raked-side lookup (left_side/left_raked or right_side/right_raked): the selected raked
     * option's width and height, and the panel width net of one post. The left and right blocks in
     * calculate_fences() were a copy-pasted pair; this is that block with only the side literals
     * parameterized. Width stays 0 when no raked option is selected.
     *
     * `postPanelMm` is the style's own post width (FENCE.get(slug, 'post')), not a literal 50 - the
     * raw catalog width (e.g. 1250 for "1300H - 300 Step-Up") is the step-up's full footprint
     * including one post, and only Flat Top and Slat happen to have a 50mm post. Barr's is 25mm;
     * subtracting 50 there quietly dropped 25mm from the diagram and the overall-length total
     * (BR-02). The raw `width` above (assigned to C9/C10) is unaffected - that arithmetic already
     * used the true footprint, so the diagram was 25mm short of what the length math accounted for.
     * Not user-reachable today: Barr's step-up field is hidden (class: 'd-none' in 2-BARR.php), so
     * no live order was affected - fixed to stop it waiting for the day that field is turned on.
     */
    _resolveRakedSide(custom_fence, info, sideKey, rakedSlug, postPanelMm) {
        let width = 0;
        let step_up_panels = get_field_multi_options(custom_fence, info, sideKey);
        step_up_panels = get_field_by_slug(step_up_panels, rakedSlug);
        let step_up_panels_data = get_field_multi_option_value(custom_fence, info, sideKey, rakedSlug);
        step_up_panels = get_field_by_slug(step_up_panels.options, step_up_panels_data?.val);
        if (step_up_panels.length != 0) {
            width = step_up_panels?.size?.width;
        }
        const height = step_up_panels?.size?.height;
        const post = Number.isFinite(postPanelMm) ? postPanelMm : 50;
        const panel_width = isNaN(width - post) ? 0 : width - post;
        return { width, height, panel_width };
    }

    // --- Common adjustments ---

    /**
     * Removed-end-post redistribution for the even/full panel family (Barr, Flat Top): the width
     * freed by a "no post" end is shared across the panels, capped back at the stock panel width,
     * with the short panel recomputed from its pre-adjustment backup when the cap bites. Main Slat
     * skips this - its layout already accounts for removed posts via the overall-width offset.
     * Verbatim move out of calculate_fences(); state goes in and comes back by name, so values are
     * untouched when the adjustment does not apply.
     */
    _applyPostRemovalAdjustment(input) {
        let {
            removedPostsMm, skip, default_panel_width,
            long_panel_count, short_panel_count, long_panel_length_exact,
            full_panel_length, even_panel_length, long_panel_length,
            short_panel_length, offcut_panel_length,
            _short_panel_length, _offcut_panel_length
        } = input;
        const _post = removedPostsMm;
        // Width the stock-width cap below could not keep. The freed end-post width is shared over
        // the panels, and capping a panel back to stock silently drops its share — the run then
        // measures short of the entered length. Reported as capped_mm rather than fixed here, so
        // this stays the verbatim redistribution it was: _repairFullPanelPlan puts it back for Full
        // panels by re-laying the bays, and for Even panels the planner lowers Overall Length by it
        // instead (selected_values.no_post_shortfall).
        let capped_mm = 0;
        if( _post && !skip ) {
            const divided_post = _post/(long_panel_count + short_panel_count);
            // An Even run has no short panel to absorb the share, so its off-cut is what the drawn panel leaves of
            // the stock width (the two added up before the share): rounding the off-cut's own share landed it 1mm
            // over the stock whenever the share ended in .5 (8,000 left No Post: 4x1951W beside 4x450W).
            const even_stock_width = offcut_panel_length + long_panel_length;
            // The share goes onto the unrounded Even width, and that width is what the renderer spreads
            // (long_panel_length_exact): rounded twice (the pitch, then the share) every panel printed up to
            // 1mm out with nothing to absorb it - 9,000 left No Post drew 4 x 2,201 = 9,004 - and the
            // spread, still holding the pre-share width, either stood down (its 1mm test failed) or, on
            // runs whose share was under 1mm, laid the panels as if the end post were there and lost the
            // freed width altogether (200,000 drew 199,950).
            const has_exact = Number.isFinite(long_panel_length_exact) && long_panel_length_exact > 0;
            const long_exact = (has_exact ? long_panel_length_exact : long_panel_length) + divided_post;
            full_panel_length = HELPER.isNaNtoZero(Math.round(full_panel_length + divided_post));
            even_panel_length = HELPER.isNaNtoZero(Math.round(even_panel_length + divided_post));
            long_panel_length = HELPER.isNaNtoZero(Math.round(long_exact));
            if (has_exact) {
                long_panel_length_exact = long_exact;
            }
            // Only a run with a short panel (Full Size) gives it a share: on an Even run the share made a
            // 25mm short panel out of nothing, and the branch below then took the whole freed width off
            // every off-cut (2,501 with a No Post end: 2x1174W for 2x1199W; 12,000 both ends: no tile).
            if (short_panel_count > 0) {
                short_panel_length = HELPER.isNaNtoZero(Math.round(short_panel_length + divided_post));
                offcut_panel_length = HELPER.isNaNtoZero(Math.round(offcut_panel_length - divided_post));
            } else {
                offcut_panel_length = HELPER.isNaNtoZero(even_stock_width - long_panel_length);
            }
            // Recalculate if any post is removed
            // The cap and its shortfall are measured from the unrounded width: rounded, an exact fit (9,800
            // left No Post: 4 x 2,400) read 1mm over and was lowered to 9,796, while 7,302 both ends read as
            // stock and stayed 2mm longer than the panels cover.
            const over_stock_mm = Math.max(0, Math.round((long_exact - default_panel_width) * long_panel_count));
            if(long_panel_length > default_panel_width || over_stock_mm > 0) {
                capped_mm = over_stock_mm;
                long_panel_length = Math.round(default_panel_width);
                if (has_exact) {
                    long_panel_length_exact = long_panel_length;
                }
            }
            if(short_panel_length > default_panel_width) {
                short_panel_length = HELPER.isNaNtoZero(Math.round(default_panel_width));                  
            } else {
                if(short_panel_length > 0) {
                    const divided_post = _post/short_panel_count;
                    short_panel_length = HELPER.isNaNtoZero(Math.round(_short_panel_length + divided_post));                             
                    offcut_panel_length = HELPER.isNaNtoZero(Math.round(_offcut_panel_length - _post));
                }
            }
            if(short_panel_length == 0) {
                short_panel_count = 0;
            }
        }
        return {
            full_panel_length, even_panel_length, long_panel_length, long_panel_length_exact,
            short_panel_length, offcut_panel_length, short_panel_count,
            capped_mm
        };
    }

    /**
     * Re-lay a "Full Size Panels" run whose remainder panel cannot actually be built.
     *
     * The option is k stock panels plus one cut-down remainder, and three bands in every panel
     * pitch have no valid remainder:
     *
     *   - the leftover lands on or under one post width, so there is no room for another bay and
     *     E19 falls to zero: the remainder was dropped and the run came out up to 50mm short of
     *     the entered length, with no off-cut tile and no message;
     *   - it lands just above, and a 10mm sliver was quoted and billed as a whole stock panel;
     *   - both end posts were removed and _applyPostRemovalAdjustment pushed the remainder past
     *     the stock width, so the panel drawn could not be cut from the panel on the invoice, or
     *     capped it back to stock and dropped the freed width that no longer fitted.
     *
     * They are the same defect and repair the same way: hold the block width — the panels plus the
     * posts between them, plus whatever the old plan lost — and spread it over the fewest bays that
     * can hold it without exceeding stock. Panel count and total are exact by construction, so the
     * run still measures what the customer entered.
     *
     * Only ever narrows panels. Where the result would itself be unbuildable (below the minimum,
     * or still over stock) the plan is left exactly as it was rather than swapped for something no
     * better, and the even-panel option, which has none of these bands, remains available.
     * An option with `size.stretch` (Premium Perforated: the frame is cut to fit) may widen each panel
     * by up to that much instead, so a few millimetres no longer buy another panel and post.
     */
    _repairFullPanelPlan(input) {
        let {
            style, panel_options_data, post_panel, default_panel_width,
            leftover_span, removed_posts_mm, _short_panel_length,
            long_panel_count, long_panel_length,
            short_panel_count, short_panel_length,
            offcut_panel_count, offcut_panel_length
        } = input;

        const unchanged = {
            long_panel_count, long_panel_length,
            short_panel_count, short_panel_length,
            offcut_panel_count, offcut_panel_length
        };

        const slug = panel_options_data?.slug;
        const isFullOption = typeof slug === 'string' && slug.includes('full');
        // Main Slat is in now that its Full plan is the generic one: it was excluded while that plan's
        // count came from the Even span rule, so the repair could only conserve the wrong length.
        if (!isFullOption || !style.isPanelGroupB || style.isGlass) {
            return unchanged;
        }

        const stock = Math.round(default_panel_width);
        const stretch = Math.max(0, Math.round(Number(panel_options_data?.size?.stretch) || 0));
        const cap = stock + stretch;
        const post = Math.round(post_panel);
        const minPanel = parseInt(FENCE.get('item', 'min_panel_width'), 10) || 86;
        if (!(stock > 0) || !(post > 0)) {
            return unchanged;
        }

        const widths = [];
        for (let n = 0; n < long_panel_count; n++) widths.push(Math.round(long_panel_length));
        for (let n = 0; n < short_panel_count; n++) widths.push(Math.round(short_panel_length));
        // No bay at all beside a step-up or gate: with both ends No Post the dropped leftover (0 < D19 <= post) and the
        // freed posts still make one panel (Full, two step-ups: 2,586-2,600 drew the 2,450 step-ups alone).
        const lost = Math.round(leftover_span);
        const lone = lost - post + Math.round(removed_posts_mm);
        if (!widths.length && lost > 0 && lost <= post && lone >= minPanel && lone <= cap) {
            return {
                long_panel_count: 1, long_panel_length: lone,
                short_panel_count: 0, short_panel_length: 0,
                offcut_panel_count: lone < stock ? 1 : 0, offcut_panel_length: lone < stock ? stock - lone : 0
            };
        }
        if (!widths.length || widths.some(w => !Number.isFinite(w) || w <= 0)) {
            return unchanged;
        }

        // Only the leftover small enough to have been dropped: anything larger became its own bay.
        // Rounded before the comparison, not after — D19 is a ratio scaled back up, so a leftover of
        // exactly one post width arrives as 50.00000000000005 and an untouched `<= post` misses it.
        const leftover = Number.isFinite(leftover_span) ? Math.round(leftover_span) : 0;
        const dropped = leftover > 0 && leftover <= post ? leftover : 0;
        const removed = Number.isFinite(removed_posts_mm) && removed_posts_mm > 0
            ? Math.round(removed_posts_mm)
            : 0;

        // What the run of panels and the posts between them has to span, taken from the layout
        // before the post-removal redistribution touched it: stock panels, the remainder as first
        // computed, the posts between them, the leftover that was dropped, and the width freed by
        // each removed end post. This is the number the run must measure.
        const blockWidth =
            long_panel_count * stock +
            short_panel_count * Math.round(_short_panel_length || 0) +
            post * (widths.length - 1) +
            dropped +
            removed;

        // The plan as it stands. A mismatch means the redistribution capped a panel back to stock
        // and dropped the difference, which is the same shortfall by another route.
        const planWidth = widths.reduce((a, b) => a + b, 0) + post * (widths.length - 1);

        // Fewest bays that can hold it without any panel exceeding stock (plus any stretch) — never
        // fewer than the plan already had, so a sliver is re-spread across the bays it is already using.
        const minBays = Math.ceil((blockWidth + post) / (cap + post));
        // With a stretch the fewest bays win outright, so a short end panel is folded into the others too.
        const fewerBays = stretch > 0 && minBays < widths.length;

        const tooNarrow = widths.some(w => w < minPanel);
        const overStock = widths.some(w => w > stock);
        if (blockWidth === planWidth && !tooNarrow && !overStock && !fewerBays) {
            return unchanged;
        }

        const count = stretch > 0 ? minBays : Math.max(widths.length, minBays);
        const panelTotal = blockWidth - post * (count - 1);
        if (!(panelTotal > 0) || !(count >= 1) || !Number.isFinite(count)) {
            return unchanged;
        }

        const base = Math.floor(panelTotal / count);
        const extra = panelTotal - base * count; // 0..count-1 spare mm, all onto one panel
        // Where one panel would pass a stretch's cap they go one per panel instead.
        const spread = stretch > 0 && base + extra > cap;
        if (base < minPanel || base > cap || (!spread && base + extra > cap)) {
            return unchanged;
        }

        if (spread && extra > 0) {
            long_panel_count = count - extra;
            long_panel_length = base;
            short_panel_count = extra;
            short_panel_length = base + 1;
        } else if (extra > 0) {
            long_panel_count = count - 1;
            long_panel_length = base;
            short_panel_count = 1;
            short_panel_length = base + extra;
        } else {
            long_panel_count = count;
            long_panel_length = base;
            short_panel_count = 0;
            short_panel_length = 0;
        }

        // Every panel is now cut down, so each one leaves an off-cut, as the even option reports.
        offcut_panel_count = count;
        offcut_panel_length = stock - base;
        if (offcut_panel_length <= 0) {
            offcut_panel_count = 0;
            offcut_panel_length = 0;
        }

        return {
            long_panel_count, long_panel_length,
            short_panel_count, short_panel_length,
            offcut_panel_count, offcut_panel_length
        };
    }

    // --- Panel layout (even/full panel family) ---

    /**
     * Panel layout for the "even/full panels between posts" fence family — Flat Top, Barr and
     * main Slat (panel_group 'b'), split out of calculate_fences() in fences/calc/calc.js. Slat Infill
     * and Glass Pool have their own modules under fences/calc/.
     *
     * The body is a verbatim move of calc.js's former else-branch: it destructures the caller's
     * working state into same-named locals, so every reference resolves unchanged, and returns
     * the full state so values it only writes on some paths keep their incoming value on the
     * others. calculate() above remains
     * the only caller and still owns the returned plan's shape.
     */
    _calculatePanelLayout(input) {
        let {
            i,
            info,
            custom_fence,
            custom_fence_tab,
            gate_data,
            gateOnly,
            panel_options_data,
            gate_hinge_panel,
            gate_swing,
            gate_post_gaps,
            post_panel,
            C3,
            C5,
            C8,
            C9,
            C10,
            full_panel_count,
            full_panel_length,
            even_panel_count,
            even_panel_length,
            long_panel_count,
            long_panel_length,
            short_panel_count,
            short_panel_length,
            offcut_panel_count,
            offcut_panel_length,
            offcut_gate_panel_count,
            offcut_gate_panel_length,
            gate_count,
            gate_width,
            gate_length,
            gate_hinge_panel_count,
            gate_hinge_panel_width,
            _short_panel_length,
            _offcut_panel_length,
            extra_panel_count
        } = input;

            const spanOverall = C3 - C8 - C9 - C10;
            let C14 = spanOverall - post_panel;
            let C16 = Math.ceil(C14 / C5);
            let C17 = C16;
            let C18 = Math.floor(C14 / C5);

            // Main Slat: panel count from the length as typed, widths from the effective infill span; skip panels inside gate footprint.
            if (
                typeof SlatFence !== 'undefined' &&
                SlatFence.isMainSlatSlug(i) &&
                !gateOnly
            ) {
                const rawSlatOv = SlatFence.readSlatRawOverallMm(custom_fence_tab, i);
                const withinGateOnly =
                    gate_data.length &&
                    SlatFence.isWithinGateOnlyOverallRange(
                        i,
                        gate_data,
                        custom_fence,
                        custom_fence_tab,
                        C8,
                        C9,
                        C10,
                        null
                    );
                const slatSpan = Number.isFinite(rawSlatOv)
                    ? SlatFence.getSlatInfillSpanMm(i, rawSlatOv, C8, C9, C10, custom_fence, custom_fence_tab)
                    : spanOverall;
                const slatRemovedPosts = SlatFence.getRemovedEndPostsMm(custom_fence);

                if (withinGateOnly) {
                    C16 = 0;
                    C17 = 0;
                    C18 = 0;
                    C14 = 0;
                } else if (Number.isFinite(slatSpan) && slatSpan > 0) {
                    if (panel_options_data?.slug?.includes('full')) {
                        // Full lays stock-pitch bays plus one cut remainder, so handing it Even's bay count
                        // left C18 and the remainder D19 describing different runs (300mm drew a 1,944 bay).
                        // slatSpan has both end posts removed by the Width Dimension From offset, so add one
                        // back to restore this family's C14 = run - post contract (true for any C5).
                        C14 = slatSpan + slatRemovedPosts + post_panel;
                        C16 = Math.ceil(C14 / C5);
                        C17 = C16;
                        C18 = Math.floor(C14 / C5);
                    } else {
                        const slatMaxSpan = SlatFence.getMaxPanelSpanMmFromInfo(info);
                        // Count before the Width Dimension From offset, as the old planner does: after it, 2,500mm got 1 panel, not 2.
                        const slatTypedSpan =
                            slatSpan -
                            SlatFence.getCalcWidthDimensionOffset(i, custom_fence, custom_fence_tab) +
                            SlatFence.slatGateRunCountAdjustMm(i, gate_data, custom_fence, custom_fence_tab);
                        const slatRunQty = SlatFence.countEvenPanelsFromOverallSpan(slatTypedSpan, slatMaxSpan, info);
                        const slatPanelQty = SlatFence.isGateCentred(i, gate_data)
                            ? SlatFence.centredGatePanelQty(i, slatRunQty, slatSpan, post_panel, slatRemovedPosts)
                            : slatRunQty;
                        C16 = slatPanelQty;
                        C17 = slatPanelQty;
                        C18 = slatPanelQty;
                        // slatSpan already excludes both end posts (Width Dimension From offset).
                        C14 = SlatFence.computeSlatPanelSpanMm(
                            slatSpan,
                            slatPanelQty,
                            post_panel,
                            slatRemovedPosts
                        );
                    }
                }
            }

            // Centre on a style laid by the plain rule (Flat Top, Barr, Perforated): an even count, half each side of the gate.
            if (
                typeof SlatFence !== 'undefined' &&
                !SlatFence.isMainSlatSlug(i) &&
                !gateOnly &&
                C17 > 0 &&
                SlatFence.isGateCentred(i, gate_data) &&
                !panel_options_data?.slug?.includes('full')
            ) {
                // C14 still holds one end post; the helper takes the run between the two end posts.
                C17 = SlatFence.centredGatePanelQty(i, C17, C14 - post_panel, post_panel, 0);
                C16 = C17;
            }

            let C21 = C8 > 0 ? 1 : 0;
            let D17 = Math.round(C14 / C17);
            let D18 = C5;
            // The leftover beyond the whole bays, as a subtraction rather than a divide-and-multiply-back:
            // a true 51 arrived as 50.999999999999936, and E19 < 1 below then dropped a genuine 1mm bay
            // together with the post beside it (a 12,301 Full Top run drew 12,250).
            let D19 = C14 - C18 * D18; // E19
            let D21 = C8;
            let D22 = C9 > 0 ? 1 : 0;
            let D23 = C10 > 0 ? 1 : 0;
            let E17 = D17 - post_panel;
            // D17 rounds the pitch; keep the unrounded width too so the renderer can reconcile.
            let E17_exact = C17 ? (C14 / C17) - post_panel : 0;
            let E18 = D18 - post_panel;
            let E19 = D19 < post_panel ? 0 : D19 - post_panel; // E19
            let E21 = D21 - post_panel;
            let C19 = E19 < 1 ? 0 : 1;

            // C20 = C19;
            let C20 = (panel_options_data?.slug?.includes('even') || panel_options_data?.slug === undefined) ? C17 : C19;

            // D20 = D19 < post_panel ? 0 : E18 - E19;
            // A 0mm bay before the No Post share is still a bay: `E17 ?` read it as none and dropped the off-cut (1,350, both ends No Post).
            let D20 = panel_options_data?.slug?.includes('even') ? (Number.isFinite(E17) ? E18 - E17 : 0) : (D19 < post_panel ? 0 : E18 - E19);


            // Outputs
            full_panel_count = isNaN(C18) ? 0 : C18;
            full_panel_length = isNaN(E18) ? 0 : E18;

            even_panel_count = isNaN(C17) ? 0 : C17;
            even_panel_length = isNaN(E17) ? 0 : E17;

            // How far main Slat's rounded-up Even panels build the run past its length (Panel Options' note).
            let slat_even_over_mm = 0;

            // Slat Fence (main style): ceil((overall − totalPosts) / N) — includes no-post end adjustments.
            if (
                typeof SlatFence !== 'undefined' &&
                SlatFence.isMainSlatSlug(i) &&
                (panel_options_data?.slug?.includes('even') || panel_options_data?.slug === undefined) &&
                !gateOnly &&
                even_panel_count > 0 &&
                !(
                    gate_data.length &&
                    SlatFence.isWithinGateOnlyOverallRange(
                        i,
                        gate_data,
                        custom_fence,
                        custom_fence_tab,
                        C8,
                        C9,
                        C10,
                        null
                    )
                )
            ) {
                const rawSlatOv = SlatFence.readSlatRawOverallMm(custom_fence_tab, i);
                const slatRemovedPosts = SlatFence.getRemovedEndPostsMm(custom_fence);
                if (Number.isFinite(rawSlatOv)) {
                    const slatSpan = SlatFence.getSlatInfillSpanMm(
                        i,
                        rawSlatOv,
                        C8,
                        C9,
                        C10,
                        custom_fence,
                        custom_fence_tab
                    );
                    even_panel_length = SlatFence.computeSlatEvenPanelWidthMm(
                        slatSpan,
                        even_panel_count,
                        post_panel,
                        slatRemovedPosts
                    );
                    slat_even_over_mm = SlatFence.computeSlatEvenOverMm(
                        slatSpan,
                        even_panel_count,
                        post_panel,
                        slatRemovedPosts
                    );
                }
            }

            if( !gateOnly && gate_hinge_panel ) {
                gate_hinge_panel_count = 1;
                gate_hinge_panel_width = parseInt(gate_hinge_panel.val);
            }

            gate_count = isNaN(C21) ? 0 : C21;
            gate_length = isNaN(D21) ? 0 : parseInt(D21) - gate_post_gaps;
            gate_width = parseInt(gate_length);

            // Update even panel if there's a hinge panel
            if( gate_swing?.val?.includes('right')  || gate_swing?.val?.includes('left') ) {
                const even_panel_length_orig = even_panel_length;
                even_panel_length = even_panel_length + ((even_panel_length - gate_hinge_panel_width) / (even_panel_count-1) );
                if (even_panel_length > C5) {
                    even_panel_length = ((even_panel_length_orig * even_panel_count) - gate_hinge_panel_width) / even_panel_count;
                    extra_panel_count = 1;
                }
                if( isNaN(even_panel_length) ) {
                    even_panel_length = gate_hinge_panel_width;
                }
            }

            // Stays 0 for full-size panels, so the diagram's spread is a no-op on that path.
            let long_panel_length_exact = 0;

            if (panel_options_data?.slug?.includes('even') || panel_options_data?.slug === undefined) {
                long_panel_count = even_panel_count + extra_panel_count;
                long_panel_length = Math.round(even_panel_length);
                // Only when the plain even width came through untouched. The slat override and the
                // hinge-panel adjustment above both rewrite even_panel_length on their own terms,
                // and an extra panel changes the count the width was derived from - in any of those
                // cases hand back the rounded width so the spread below is a no-op.
                long_panel_length_exact =
                    even_panel_length === E17 && extra_panel_count === 0 ? E17_exact : long_panel_length;
            } else {
                long_panel_count = full_panel_count + extra_panel_count;
                long_panel_length = Math.round(full_panel_length);
                short_panel_count = isNaN(C19) ? 0 : C19;
                short_panel_length = isNaN(E19) ? 0 : Math.round(E19);
                _short_panel_length = short_panel_length;
            }

            offcut_panel_count = C20;
            offcut_panel_length = isNaN(D20) ? 0 : Math.round(D20);
            _offcut_panel_length = offcut_panel_length;

            if (
                typeof SlatFence !== 'undefined' &&
                SlatFence.isMainSlatSlug(i) &&
                gate_data.length &&
                SlatFence.isWithinGateOnlyOverallRange(
                    i,
                    gate_data,
                    custom_fence,
                    custom_fence_tab,
                    C8,
                    C9,
                    C10,
                    null
                )
            ) {
                offcut_gate_panel_count = 0;
                offcut_gate_panel_length = 0;
                offcut_panel_count = 0;
                offcut_panel_length = 0;
                _offcut_panel_length = 0;
            }

        return {
            full_panel_count,
            full_panel_length,
            even_panel_count,
            even_panel_length,
            long_panel_count,
            long_panel_length,
            long_panel_length_exact,
            short_panel_count,
            short_panel_length,
            offcut_panel_count,
            offcut_panel_length,
            offcut_gate_panel_count,
            offcut_gate_panel_length,
            gate_count,
            gate_width,
            gate_length,
            gate_hinge_panel_count,
            gate_hinge_panel_width,
            _short_panel_length,
            _offcut_panel_length,
            extra_panel_count,
            slat_even_over_mm,
            // D19 is the span left over after the last full panel. Once it drops to a post width
            // or less there is no room for another bay, E19 goes to zero and the remainder is
            // dropped — _repairFullPanelPlan needs it to put those millimetres back.
            leftover_span: isNaN(D19) ? 0 : D19
        };
    }
}

// --------------------------------------------------
// Singleton + compatibility wrapper
// --------------------------------------------------
// Every existing caller (z_fence.js render/update methods, cart-items.js,
// fc-planner-summary.js, p2.js, slat_fence.js) invokes the global calculate_fences(),
// several behind typeof-function guards - the hoisted wrapper preserves that contract.
const fenceCalculator = new FenceCalculator();

function calculate_fences(data) {
    return fenceCalculator.calculate(data);
}
