(function() {
  "use strict";

  if (typeof window !== "undefined" && typeof document !== "undefined" && document.currentScript?.src && !window.ReelCalcSpool && document.head?.appendChild) {
    const script = document.createElement("script");
    const queued = [];
    window.ReelCalcSpool = {queued, show(parent, data) {
      const marker = document.createElement("div");
      parent.appendChild(marker);
      if (queued.length < 40) queued.push([marker, data]);
    }};
    script.src = new URL("spool-feedback.js?v=spool-1",document.currentScript.src).href;
    script.onerror = () => { queued.length=0; window.ReelCalcSpool={show(){}}; };
    document.head.appendChild(script);
  }

  var loaderScript = document.currentScript;
  var scriptUrl = new URL(loaderScript.src, document.baseURI);
  var assetBase = loaderScript.dataset.assetBase
    ? new URL(loaderScript.dataset.assetBase, document.baseURI)
    : new URL("../", scriptUrl);
  var jsonCache = new Map();
  var scriptCache = new Map();

  function assetUrl(path) {
    return new URL(path, assetBase).href;
  }

  function loadScript(path, globalName) {
    if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
    var url = assetUrl(path);
    if (scriptCache.has(url)) return scriptCache.get(url);
    var promise = new Promise(function(resolve, reject) {
      var existing = Array.from(document.scripts).find(function(script) {
        return script.src === url;
      });
      var script = existing || document.createElement("script");
      function complete() {
        if (!globalName || window[globalName]) resolve(globalName ? window[globalName] : true);
        else reject(new Error(path + " loaded without " + globalName + "."));
      }
      script.addEventListener("load", complete, { once: true });
      script.addEventListener("error", function() {
        reject(new Error(path + " could not be loaded."));
      }, { once: true });
      if (!existing) {
        script.src = url;
        script.dataset.assetBase = assetBase.href;
        document.head.appendChild(script);
      }
    });
    scriptCache.set(url, promise);
    return promise;
  }

  function loadJson(url) {
    if (!jsonCache.has(url)) {
      jsonCache.set(url, fetch(url, { credentials: "omit" }).then(function(response) {
        if (!response.ok) throw new Error("Data returned HTTP " + response.status + ".");
        return response.json();
      }));
    }
    return jsonCache.get(url);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function displayName(reel) {
    return [reel.brand, reel.model, reel.size_label || reel.size_class].filter(Boolean).join(" ");
  }

  function isConventional(reel) {
    return /conventional|overhead/i.test(String(reel.reel_type || ""));
  }

  function isTwoSpeed(reel) {
    return Number(reel.speed_count) === 2 || /two[ -]?speed|2[ -]?(?:spd|speed)|\bhigh\b.*\blow\b/i.test(
      [reel.gear_ratio, reel.model, reel.size_label, reel.sku].join(" ")
    ) || Object.keys(reel.retrieve_by_gear || {}).length > 1 || /\d(?:\.\d+)?(?::1)?\s*\/\s*\d/.test(String(reel.gear_ratio || ""));
  }

  function verifiedRetrieves(reel) {
    return Object.entries(reel.retrieve_by_gear || {}).flatMap(function(pair) {
      var gear = pair[0], entry = pair[1];
      var value = Number(typeof entry === "object" ? entry && entry.inches_per_turn : entry);
      var verified = typeof entry === "object" ? entry && entry.verified === true : reel.retrieve_by_gear_verification_status === "verified";
      var source = typeof entry === "object" ? entry && entry.source_url : reel.retrieve_by_gear_source_url || reel.source_url;
      return value > 0 && Number.isFinite(value) && verified && /^https:\/\//.test(source || "") ? [{ gear: gear, inches: value }] : [];
    });
  }

  function conventionalReferenceReady(reel) {
    var provenance = reel.reference_diameter_provenance;
    var printed = reel.reference_from_printed_diameter === true && (reel.manufacturer_capacity_ratings || []).some(function(row) {
      return row.reel_id === reel.id && row.calculation_eligible === true && row.normalized?.diameter_mm > 0 && row.normalized?.capacity_meters > 0;
    });
    var anchors = (reel.manufacturer_capacity_ratings || []).some(function(row) {
      return row && row.reel_id === reel.id && ["mono", "braid"].includes(row.material) && row.calculation_eligible === true &&
        ["verified_source", "reviewed_physical_source"].includes(row.verification_status) &&
        Number.isFinite(row.normalized?.diameter_mm) && row.normalized.diameter_mm > 0 &&
        Number.isFinite(row.normalized?.capacity_meters) && row.normalized.capacity_meters > 0;
    });
    return reel.capacity_status === "ready" && !(reel.data_warnings || []).length &&
      (anchors || (Number(reel.capacity_yards) > 0 && Number(reel.rated_line_diameter_in) > 0 &&
      Boolean(printed || ["verified", "estimated"].includes(provenance) || (provenance?.status === "verified" && /^https:\/\//.test(provenance.source_url || "")))));
  }

  function renderLoadError(mount, message) {
    mount.innerHTML = '<div class="reelcalc-page-status" role="status">' + escapeHtml(message) + "</div>";
  }

  function defaultsForMount(mount, conventional) {
    if (conventional) return { mainLineLb: null, mainLineYards: null, mainLineDiameterIn: null, backingLb: null, backingDiameterIn: null, mainLineId: "", backingLineId: "" };
    return {
      mainLineLb: Number(mount.dataset.mainLineLb) || 15,
      mainLineYards: Number(mount.dataset.mainLineYards) || 150,
      mainLineDiameterIn: Number(mount.dataset.mainLineDiameterIn) || 0.008,
      backingLb: Number(mount.dataset.backingLb) || 10,
      backingDiameterIn: Number(mount.dataset.backingDiameterIn) || 0.012,
      mainLineId: mount.dataset.mainLineId || "",
      backingLineId: mount.dataset.backingLineId || ""
    };
  }

  function lineSelectorTemplate(role, title, material) {
    return `
      <div class="line-selector" data-role="${role}-selector">
        <div class="line-selector-head">
          <h3>${escapeHtml(title)}</h3>
          <div class="line-selector-actions">
            ${role === "backing" ? '<button type="button" class="no-backing-button" data-action="no-backing">I don\'t want to use backing</button>' : ""}
            <button type="button" class="text-button" data-action="toggle-custom" data-line-role="${role}" aria-pressed="false">My line isn't listed</button>
          </div>
        </div>
        <div class="material-tabs" role="group" aria-label="${escapeHtml(title)} type">
          <button type="button" data-action="material" data-line-role="${role}" data-material="Monofilament" class="material-button${material === "Monofilament" ? " active" : ""}">Mono</button>
          <button type="button" data-action="material" data-line-role="${role}" data-material="Fluorocarbon" class="material-button${material === "Fluorocarbon" ? " active" : ""}">Fluorocarbon</button>
          <button type="button" data-action="material" data-line-role="${role}" data-material="Copolymer" class="material-button${material === "Copolymer" ? " active" : ""}">Copolymer</button>
          <button type="button" data-action="material" data-line-role="${role}" data-material="Braid" class="material-button${material === "Braid" ? " active" : ""}">Braid</button>
        </div>
        <div data-role="${role}-database-fields">
          <label for="${role}-product">Brand / line</label>
          <select id="${role}-product" data-role="${role}-product"></select>
          <label for="${role}-strength">Strength</label>
          <select id="${role}-strength" data-role="${role}-strength"></select>
          <p class="selection-detail" data-role="${role}-detail"></p>
        </div>
        <div class="custom-fields hidden" data-role="${role}-custom-fields">
          <div class="field-grid">
            <div>
              <label for="${role}-custom-lb">Strength (<span data-role="strength-unit">lb</span>)</label>
              <input id="${role}-custom-lb" data-role="${role}-custom-lb" type="number" inputmode="decimal" min="0.1" step="0.1">
            </div>
            <div>
              <label for="${role}-custom-dia">Diameter (<span data-role="diameter-unit">in</span>)</label>
              <input id="${role}-custom-dia" data-role="${role}-custom-dia" type="number" inputmode="decimal" min="0.001" step="0.001">
            </div>
          </div>
          <p class="selection-detail">Use the published diameter for your exact line. Custom braid estimates may have a wider range.</p>
        </div>
      </div>`;
  }

  function hasPrintedBraidReference(reel) {
    return reel.capacity_reference_type === "braid" && reel.reference_from_printed_diameter === true;
  }

  function calculatorTemplate(reel, defaults) {
    var conventional = isConventional(reel);
    var gears = conventional && isTwoSpeed(reel) ? verifiedRetrieves(reel) : [];
    return `
      <style>
        :host{color:#1f2528;display:block;font-family:Arial,sans-serif;--green:#2f7d32;--green-dark:#256728;--blue:#24688f;--border:#d8dee2;--soft:#f4f7f6;--muted:#5e666a}*{box-sizing:border-box}.calculator{margin:18px auto;max-width:720px;padding:14px 0}.reel-name{color:var(--muted);font-size:13px;margin:0 0 10px;text-align:center}.starting-setup{background:#eef7ef;border-left:4px solid var(--green);border-radius:6px;font-size:13px;line-height:1.5;margin:0 0 14px;padding:11px 12px}.starting-setup .small-button{margin-left:6px}.toolbar{display:grid;gap:10px;margin-bottom:14px}.segmented{background:#f0f2f2;border:1px solid var(--border);border-radius:8px;display:grid;grid-template-columns:1fr 1fr;padding:3px}.segment-button,.material-button{background:transparent;border:0;border-radius:6px;color:#4f585c;cursor:pointer;font:inherit;font-size:13px;font-weight:800;min-height:42px;padding:8px}.segment-button.active,.material-button.active{background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.12);color:#1f2528}.mode-note{color:var(--muted);font-size:13px;margin:0;text-align:center}.guidance{align-items:center;background:#f2f7fa;border-left:4px solid var(--blue);display:flex;font-size:13px;gap:8px;line-height:1.45;margin:14px 0;padding:10px 12px}.info-button{background:transparent;border:1px solid #8a969b;border-radius:50%;color:#344247;cursor:pointer;flex:0 0 auto;font-size:12px;font-weight:800;height:22px;margin:0;padding:0;width:22px}.line-selector{border:1px solid var(--border);border-radius:8px;margin-top:14px;padding:14px}.main-selector{border-left:5px solid var(--green)}.backing-selector{border-left:5px solid #6d5b91}.line-selector-head{align-items:center;display:flex;gap:10px;justify-content:space-between}.line-selector-actions{align-items:center;display:flex;flex-wrap:wrap;gap:7px;justify-content:flex-end}.line-selector h3{font-size:16px;letter-spacing:0;margin:0}.text-button{background:transparent;border:0;color:#215e86;cursor:pointer;font-size:12px;font-weight:700;padding:5px;text-decoration:underline;text-underline-offset:3px}.text-button.active{color:#7a3f17}.no-backing-button{background:#f5f1f8;border:1px solid #8d7baa;border-radius:6px;color:#55456f;cursor:pointer;font-size:12px;font-weight:800;min-height:36px;padding:7px 10px}.no-backing-button:hover{background:#ebe4f1}.material-tabs{display:grid;gap:5px;grid-template-columns:repeat(4,minmax(0,1fr));margin:12px 0}.material-button{border:1px solid var(--border);min-width:0}.material-button.active{background:#e9f4ea;border-color:#80aa83;box-shadow:none;color:#1f5622}label{display:block;font-size:13px;font-weight:700;letter-spacing:0;margin:10px 0 4px}select,input{background:#fff;border:1px solid #bcc5c9;border-radius:6px;color:#111;font:inherit;min-height:44px;padding:8px;width:100%}select:focus,input:focus,button:focus-visible{outline:3px solid rgba(36,104,143,.2);outline-offset:1px}.selection-detail{color:var(--muted);font-size:12px;line-height:1.45;margin:7px 0 0}.field-grid{display:grid;gap:10px;grid-template-columns:1fr 1fr}.length-field{background:var(--soft);border-radius:8px;margin:12px 0 0;padding:12px}.calculate-button{background:var(--green);border:0;border-radius:7px;color:#fff;cursor:pointer;font-size:16px;font-weight:800;margin-top:16px;min-height:48px;padding:11px 16px;width:100%}.calculate-button:hover{background:var(--green-dark)}.advanced{border-top:1px solid var(--border);margin-top:16px;padding-top:12px}.advanced summary{color:var(--muted);cursor:pointer;font-size:13px;font-weight:700}.output{margin-top:18px;min-height:48px}.output:empty{display:none}.result{border:1px solid var(--border);border-radius:8px;overflow:hidden}.result-head{background:#edf6ee;border-left:6px solid var(--green);padding:16px}.result-kicker{color:#315c34;display:block;font-size:12px;font-weight:800;text-transform:uppercase}.result-number{color:#235e27;display:block;font-size:32px;font-weight:900;line-height:1.15;margin-top:4px}.result-subtitle{margin:5px 0 0}.basis{align-items:flex-start;background:#f5f7f8;display:flex;font-size:13px;gap:8px;padding:11px 14px}.setup-summary{display:grid;gap:1px;background:var(--border);grid-template-columns:1fr 1fr}.summary-item{background:#fff;padding:13px}.summary-item span{color:var(--muted);display:block;font-size:12px}.summary-item strong{display:block;font-size:14px;margin-top:3px}.practical-warning{background:#fff8e5;border-left:4px solid #ad7b00;color:#5f4607;font-size:13px;line-height:1.5;margin:12px 14px;padding:10px 12px}.result-note{color:var(--muted);font-size:12px;line-height:1.5;margin:0;padding:12px 14px}.affiliate-grid{border-top:1px solid var(--border);display:grid;gap:10px;padding:14px}.affiliate-card{background:#f7f8f8;border:1px solid var(--border);border-radius:7px;padding:12px}.affiliate-card strong{display:block;font-size:14px}.affiliate-card p{color:var(--muted);font-size:12px;margin:5px 0 10px}.affiliate-link{align-items:center;background:var(--green);border-radius:6px;color:#fff!important;display:inline-flex;font-size:13px;font-weight:800;min-height:40px;padding:9px 12px;text-decoration:none!important}.disclosure{color:var(--muted);display:block;font-size:10px;line-height:1.4;margin-top:8px}.savings{background:#eef7ef;border-left:4px solid var(--green);font-size:13px;line-height:1.5;margin:12px 14px;padding:10px 12px}.turns{border-top:1px solid var(--border);font-size:13px;line-height:1.6;padding:13px 14px}.error{background:#fff8e5;border:1px solid #d7a72f;border-radius:7px;color:#5f4607;padding:13px}.hidden{display:none!important}.modal-overlay{align-items:center;background:rgba(0,0,0,.6);display:none;inset:0;justify-content:center;position:fixed;z-index:9999}.modal{background:#fff;border-radius:8px;color:#1f2528;max-width:440px;padding:20px;width:90%}.modal h3{font-size:18px;margin:0 0 10px}.modal p{line-height:1.55;margin:0}.modal-close{background:#3e484c;border:0;border-radius:6px;color:#fff;cursor:pointer;font-weight:700;margin-top:18px;min-height:42px;width:100%}@media(max-width:520px){.calculator{padding:4px 0}.segment-button,.material-button{font-size:12px;padding:7px 4px}.material-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}.field-grid,.setup-summary{grid-template-columns:1fr}.result-number{font-size:29px}.line-selector-head{align-items:flex-start;flex-direction:column;gap:5px}.line-selector-actions{justify-content:flex-start;width:100%}.text-button{padding-left:0}.guidance{align-items:flex-start}}
      </style>
      <style>select,input{min-width:0}.calculator{overflow-wrap:anywhere}.segmented{grid-template-columns:repeat(2,minmax(0,1fr))}[hidden]{display:none!important}</style>
      <div class="calculator">
        <p class="reel-name">Pre-loaded for ${escapeHtml(displayName(reel))}</p>
        ${conventional ? "" : `<div class="starting-setup">
          <strong>Suggested starting setup:</strong> <span data-role="recommended-summary">${escapeHtml(defaults.mainLineLb)} lb braid, ${escapeHtml(defaults.mainLineYards)} yards, over ${escapeHtml(defaults.backingLb)} lb mono backing</span>. Using more backing can reduce how much premium line you need.
          <button type="button" class="text-button small-button" data-action="recommended">Use suggested setup</button>
        </div>`}
        <div class="toolbar">
          <div class="segmented" role="group" aria-label="Measurement units">
            <button type="button" class="segment-button active" data-action="unit" data-unit="standard">Standard</button>
            <button type="button" class="segment-button" data-action="unit" data-unit="metric">Metric</button>
          </div>
          <div class="segmented" role="group" aria-label="Calculator mode">
            <button type="button" class="segment-button active" data-action="mode" data-mode="backing">${conventional && !reel.main_line_restriction ? "Backing + Main Line / Topshot" : "Backing + Main Line"}</button>
            <button type="button" class="segment-button" data-action="mode" data-mode="capacity">${conventional ? "Full Spool Capacity" : "Capacity Only"}</button>
          </div>
          <p class="mode-note" data-role="mode-note">Choose your main-line amount, then ReelCalc calculates the backing.</p>
        </div>
        <div class="guidance">
          <span>Choose the line you plan to spool. ReelCalc automatically uses the appropriate mono or braid capacity rating for this reel.</span>
          <button type="button" class="info-button" data-action="capacity-info" aria-label="How ReelCalc chooses a capacity rating">i</button>
        </div>
        <div class="main-selector">${lineSelectorTemplate("main", "Main Line", "Braid")}</div>
        <div class="length-field" data-role="main-yards-wrap">
          <label for="main-yards"><span data-role="main-amount-label">Main line amount</span> (<span data-role="length-unit">yards</span>)</label>
          <input id="main-yards" data-role="main-yards" type="number" inputmode="decimal" min="1" step="1" value="${escapeHtml(defaults.mainLineYards)}">
        </div>
        <div class="backing-selector" data-role="backing-wrap">${lineSelectorTemplate("backing", "Backing Line", "Monofilament")}</div>
        <button type="button" class="calculate-button" data-action="calculate">Calculate My Setup</button>
        <details class="advanced" ${conventional && (isTwoSpeed(reel) ? !gears.length : reel.ipt_verification_status !== "verified" || !(Number(reel.line_retrieve_in) > 0)) ? "hidden" : ""}>
          <summary>Handle-turn estimate</summary>
          ${gears.length ? `<label for="retrieve-gear">Retrieve gear</label><select id="retrieve-gear" data-role="retrieve-gear"><option value="">Choose a verified gear</option>${gears.map(function(row) { return '<option value="' + escapeHtml(row.gear) + '">' + escapeHtml(row.gear) + ' gear</option>'; }).join("")}</select>` : ""}
          <label for="reel-ipt">Reel retrieve (<span data-role="ipt-unit">inches</span> per turn)</label>
          <input id="reel-ipt" data-role="reel-ipt" type="number" inputmode="decimal" step="0.1" placeholder="${conventional ? "Verified retrieve only" : "Optional"}" ${conventional ? "readonly" : ""}>
        </details>
        <div class="output" data-role="output" aria-live="polite"></div>
      </div>
      <div class="modal-overlay" data-role="modal-overlay">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="reelcalc-capacity-info-title">
          <h3 id="reelcalc-capacity-info-title">How ReelCalc Chooses Capacity</h3>
          <p>${hasPrintedBraidReference(reel)
            ? "This spool lists braid diameters and lengths only. Other materials use the braid reference as a fallback. The way the line packs can change the final fill."
            : "ReelCalc uses the reel's mono capacity for mono and fluorocarbon, and its published braid capacity for braid when available. Braid does not always convert accurately from a mono capacity rating."}</p>
          <button type="button" class="modal-close" data-action="modal-close">Close</button>
        </div>
      </div>`;
  }

  function mountCalculator(mount, reel, lines, affiliateData, services) {
    var core = services.core;
    var selector = services.selector;
    var affiliates = services.affiliates;
    var sources = window.ReelCalcLineSources;
    var sourcePickers = {};
    var conventional = isConventional(reel);
    var defaults = defaultsForMount(mount, conventional);
    var preload = selector.parsePreload(location.search);
    if (!preload.mode && mount.dataset.defaultMode === "capacity") preload.mode = "capacity";
    if (conventional && preload.mode !== "backing") preload.mode = "capacity";
    var shadow = mount.shadowRoot || mount.attachShadow({ mode: "open" });
    window.ReelCalcCapacityPages?.observe?.(shadow);
    shadow.innerHTML = calculatorTemplate(reel, defaults);
    if (reel.main_line_restriction === "PE braid only") {
      shadow.querySelectorAll('[data-action="material"][data-line-role="main"]').forEach(function(button) {
        button.hidden = button.disabled = button.dataset.material !== "Braid";
      });
    }
    var preparedLines = selector.prepareLines(lines);
    var state = {
      unit: "standard",
      mode: preload.mode === "capacity" ? "capacity" : "backing",
      main: { material: "Braid", custom: false, line: null, awaitingChoice: true },
      backing: { material: "Monofilament", custom: false, line: null, awaitingChoice: true },
      affiliateImpressions: new Set(),
      lastCapacityBasisKey: "",
      suggestedSetup: null
    };
    var PREMIUM_LINE_COST_LOW = 0.10;
    var PREMIUM_LINE_COST_HIGH = 0.16;
    var BACKING_COST_LOW = 0.01;
    var BACKING_COST_HIGH = 0.03;

    function q(role) {
      return shadow.querySelector('[data-role="' + role + '"]');
    }

    function qa(selectorValue) {
      return Array.from(shadow.querySelectorAll(selectorValue));
    }

    function emit(name, detail) {
      mount.dispatchEvent(new CustomEvent(name, {
        bubbles: true,
        composed: true,
        detail: Object.assign({
          reelId: reel.id,
          reelBrand: reel.brand || "",
          reelModel: reel.model || "",
          ...(conventional ? { reelCategory: "conventional" } : {}),
          reelSize: reel.size_label || reel.size_class || ""
        }, detail || {})
      }));
    }

    function formatNumber(value, digits) {
      return Number(value).toLocaleString(undefined, {
        minimumFractionDigits: 0,
        maximumFractionDigits: digits == null ? 1 : digits
      });
    }

    function inputNumber(value, digits) {
      return Number.isFinite(Number(value)) ? String(Number(Number(value).toFixed(digits == null ? 1 : digits))) : "";
    }

    function yardsToDisplay(yards) {
      return state.unit === "metric" ? core.yardsToMeters(yards) : Number(yards);
    }

    function displayToYards(value) {
      return state.unit === "metric" ? core.metersToYards(value) : Number(value);
    }

    function inchesToDisplay(inches) {
      return state.unit === "metric" ? core.inchesToMm(inches) : Number(inches);
    }

    function displayToInches(value) {
      return state.unit === "metric" ? core.mmToInches(value) : Number(value);
    }

    function lengthLabel(yards, digits) {
      return formatNumber(yardsToDisplay(yards), digits) + " " + (state.unit === "metric" ? "m" : "yd");
    }

    function rangeLabel(range) {
      return formatNumber(yardsToDisplay(range.minimumYards), 0) + "-" +
        formatNumber(yardsToDisplay(range.maximumYards), 0) + " " +
        (state.unit === "metric" ? "m" : "yd");
    }

    function strengthLabel(line) {
      return state.unit === "metric"
        ? formatNumber(core.lbToKg(line.lb), 1) + " kg"
        : String(Number(line.lb)) + " lb";
    }

    function lineLabel(line) {
      if (!line) return "";
      if (line.diameter_source === "line_laboratory") return sources.label(line) + " (Line Laboratory)";
      var product = line.custom_line
        ? "Custom " + selector.normalizedMaterial(line.type).toLowerCase()
        : [line.brand, line.model].filter(Boolean).join(" ");
      return product + " " + strengthLabel(line) + (line.source_scope_label ? " (" + line.source_scope_label + ")" : "");
    }

    function setActiveButtons(action, attribute, value) {
      qa('[data-action="' + action + '"]').forEach(function(button) {
        button.classList.toggle("active", button.dataset[attribute] === value);
      });
    }

    function optionsHtml(options, selectedValue, valueKey, labelFunction) {
      return options.map(function(option) {
        var value = option[valueKey];
        return '<option value="' + escapeHtml(value) + '"' + (value === selectedValue ? " selected" : "") + ">" +
          escapeHtml(labelFunction(option)) + "</option>";
      }).join("");
    }

    function setRoleLine(role, line) {
      state[role].line = line || null;
      if (!line) return;
      state[role].awaitingChoice = false;
      state[role].material = line.material || selector.normalizedMaterial(line.type);
      refreshRole(role, line.id);
    }

    function refreshRole(role, selectedLineId) {
      var roleState = state[role];
      if (roleState.source && roleState.source !== "manufacturer") return;
      var products = selector.productsFor(preparedLines, roleState.material);
      var current = selectedLineId
        ? preparedLines.find(function(line) { return line.id === selectedLineId; })
        : roleState.line;
      if (roleState.awaitingChoice && !selectedLineId) {
        current = null;
      } else if (!current || current.material !== roleState.material) {
        current = products.length
          ? selector.strengthsFor(preparedLines, products[0])[0]
          : null;
      }
      roleState.line = current;

      var currentProductKey = current ? selector.productKey(current) : "";
      q(role + "-product").innerHTML = '<option value="">Choose a line</option>' + optionsHtml(products, currentProductKey, "key", function(product) {
        return product.label;
      });
      var product = products.find(function(item) { return item.key === currentProductKey; }) || products[0];
      if (!currentProductKey) product = null;
      if (conventional && roleState.productKey && !current) {
        product = products.find(function(item) { return item.key === roleState.productKey; }) || null;
        q(role + "-product").value = product ? product.key : "";
      }
      var strengths = selector.strengthsFor(preparedLines, product);
      if (!strengths.some(function(line) { return current && line.id === current.id; })) current = conventional ? null : strengths[0] || null;
      roleState.line = current;
      q(role + "-strength").innerHTML = (strengths.length ? conventional ? '<option value="">Choose a strength</option>' : "" : '<option value="">Choose a line first</option>') + optionsHtml(strengths, current ? current.id : "", "id", function(line) {
        return strengthLabel(line);
      });
      q(role + "-strength").disabled = !strengths.length;
      q(role + "-detail").textContent = current
        ? "Published diameter: " + formatNumber(inchesToDisplay(current.dia_in), state.unit === "metric" ? 3 : 4) + " " + (state.unit === "metric" ? "mm" : "in") + (current.source_scope_label ? ". " + current.source_scope_label : "")
        : "Choose the exact line and strength you plan to spool.";
      qa('[data-action="material"][data-line-role="' + role + '"]').forEach(function(button) {
        button.classList.toggle("active", button.dataset.material === roleState.material);
      });
      renderGuideLinks();
    }

    function renderGuideLinks() {
      if (!window.ReelCalcLineGuides) return;
      ["main", "backing"].forEach(function(role) {
        window.ReelCalcLineGuides.showAfter(q(role + "-detail"), state[role].custom || state[role].source === "line_laboratory" ? null : state[role].line,
          { source: "reel_page", role: role, reel: reel.id });
      });
    }

    function currentLine(role) {
      var roleState = state[role];
      if (!roleState.custom) return roleState.line;
      var lbDisplay = Number(q(role + "-custom-lb").value);
      var diameterDisplay = Number(q(role + "-custom-dia").value);
      var lb = state.unit === "metric" ? core.kgToLb(lbDisplay) : lbDisplay;
      var diameter = displayToInches(diameterDisplay);
      if (!(lb > 0) || !(diameter > 0)) return null;
      return {
        id: "custom-" + role + "-line",
        brand: "Custom",
        model: roleState.material,
        type: roleState.material,
        material: roleState.material,
        lb: lb,
        dia_in: diameter,
        custom_line: true
      };
    }

    function toggleCustom(role) {
      var roleState = state[role];
      roleState.custom = !roleState.custom;
      var button = shadow.querySelector('[data-action="toggle-custom"][data-line-role="' + role + '"]');
      button.classList.toggle("active", roleState.custom);
      button.setAttribute("aria-pressed", String(roleState.custom));
      button.textContent = roleState.custom ? "Use line database" : "My line isn't listed";
      q(role + "-database-fields").classList.toggle("hidden", roleState.custom);
      q(role + "-custom-fields").classList.toggle("hidden", !roleState.custom);
      if (roleState.custom && !q(role + "-custom-lb").value) {
        var source = roleState.line;
        q(role + "-custom-lb").value = source
          ? inputNumber(state.unit === "metric" ? core.lbToKg(source.lb) : source.lb, 1)
          : "";
        q(role + "-custom-dia").value = source
          ? inputNumber(inchesToDisplay(source.dia_in), state.unit === "metric" ? 3 : 4)
          : "";
      }
      emit("reelcalc:custom-line-changed", { lineRole: role, enabled: roleState.custom });
      renderGuideLinks();
      updateSuggestedSummary();
      calculateIfReady("custom_line_toggle");
    }

    function updateMode() {
      var capacityOnly = state.mode === "capacity";
      var suggested = shadow.querySelector(".starting-setup");
      if (suggested) suggested.hidden = capacityOnly;
      q("backing-wrap").classList.toggle("hidden", capacityOnly);
      q("main-yards-wrap").classList.toggle("hidden", capacityOnly);
      q("mode-note").textContent = capacityOnly
        ? "Choose your exact line to see how much fits without backing."
        : "Choose your main-line amount, then ReelCalc calculates the backing.";
      setActiveButtons("mode", "mode", state.mode);
      if (conventional) updateConventionalLabels();
    }

    function topshotSetup() {
      return conventional && state.mode === "backing" && state.main.material === "Monofilament" && state.backing.material === "Braid";
    }

    function updateConventionalLabels() {
      var topshot = topshotSetup();
      q("main-selector").querySelector("h3").textContent = topshot ? "Monofilament Topshot (Outer Layer)" : "Main Line";
      q("backing-selector").querySelector("h3").textContent = topshot ? "Braid Backing (Inner Layer)" : "Backing Line (Inner Layer)";
      q("main-amount-label").textContent = topshot ? "Monofilament topshot amount" : "Main line amount";
      if (state.mode === "backing") q("mode-note").textContent = topshot
        ? "The result is the braid backing beneath your chosen monofilament topshot."
        : "Choose the outer main line, its working length, and the backing underneath. Allow for line reserve.";
    }

    function updateUnits(nextUnit) {
      if (nextUnit === state.unit) return;
      var toMetric = nextUnit === "metric";
      var mainYards = Number(q("main-yards").value);
      var ipt = Number(q("reel-ipt").value);
      if (mainYards > 0) q("main-yards").value = inputNumber(toMetric ? core.yardsToMeters(mainYards) : core.metersToYards(mainYards), 3);
      if (ipt > 0) q("reel-ipt").value = inputNumber(toMetric ? ipt * 2.54 : ipt / 2.54, 3);
      ["main", "backing"].forEach(function(role) {
        var lb = Number(q(role + "-custom-lb").value);
        var dia = Number(q(role + "-custom-dia").value);
        if (lb > 0) q(role + "-custom-lb").value = inputNumber(toMetric ? core.lbToKg(lb) : core.kgToLb(lb), 3);
        if (dia > 0) q(role + "-custom-dia").value = inputNumber(toMetric ? core.inchesToMm(dia) : core.mmToInches(dia), toMetric ? 5 : 6);
      });
      state.unit = nextUnit;
      qa('[data-role="length-unit"]').forEach(function(element) { element.textContent = toMetric ? "meters" : "yards"; });
      qa('[data-role="strength-unit"]').forEach(function(element) { element.textContent = toMetric ? "kg" : "lb"; });
      qa('[data-role="diameter-unit"]').forEach(function(element) { element.textContent = toMetric ? "mm" : "in"; });
      qa('[data-role="ipt-unit"]').forEach(function(element) { element.textContent = toMetric ? "centimeters" : "inches"; });
      ["main", "backing"].forEach(function(role) { refreshRole(role, state[role].line && state[role].line.id); });
      updateSuggestedSummary();
      setActiveButtons("unit", "unit", state.unit);
      calculate("unit_change", false);
    }

    function basisExplanation(basis, mainLine, range) {
      if (hasPrintedBraidReference(reel) && basis.type === "published-mono") {
        return "No mono rating is published for this spool. This estimate uses the printed braid reference and your line diameter.";
      }
      if (basis.type === "manufacturer-diameter") {
        return basis.label + ". ReelCalc scales that reference to your chosen line diameter; an exact diameter match is not required.";
      }
      if (basis.type === "published-braid-diameter") {
        var actualEstimate = basis.actualLineEstimate;
        if (actualEstimate && actualEstimate.referenceQuality === "published-pe-diameter") {
          return "The best estimate converts this reel's published PE-size capacity using the selected line's diameter. The range allows for normal braid and spooling variation.";
        }
        if (actualEstimate) {
          return "The best estimate combines this reel's published braid ratings with the selected line's listed diameter. The range allows for normal braid and spooling variation.";
        }
        return "The best estimate converts this reel's published braid ratings using typical verified braid diameters at those strengths. The range allows for line-to-line variation.";
      }
      if (basis.type === "published-braid") {
        var estimate = basis.publishedEstimate;
        if (estimate && estimate.method === "exact") {
          return "The best estimate uses this reel's matching published braid capacity. The range allows for differences in braid thickness, winding tension, and fill level.";
        }
        return "The best estimate uses this reel's published braid ratings near the selected strength. The range is wider because the strength is between published ratings.";
      }
      if (basis.fallback) {
        return "This reel does not provide a usable braid rating for " + strengthLabel(mainLine) + ". ReelCalc is estimating from the published mono capacity and the selected line diameter, so the range is wider.";
      }
      return basis.label + ". The selected line's stored diameter is used for the calculation.";
    }

    function handleTurnsHtml(mainYards, backingYards) {
      var iptDisplay = Number(q("reel-ipt").value);
      var ipt = state.unit === "metric" ? iptDisplay / 2.54 : iptDisplay;
      var gear = null;
      if (conventional) {
        if (isTwoSpeed(reel)) {
          gear = verifiedRetrieves(reel).find(function(row) { return row.gear === q("retrieve-gear")?.value; });
          if (!gear) return "";
          ipt = gear.inches;
        } else {
          if (reel.ipt_verification_status !== "verified") return "";
          ipt = Number(reel.line_retrieve_in);
        }
      }
      if (!(ipt > 0)) return "";
      var main = core.calculateHandleTurns(mainYards, ipt);
      if (!main) return "";
      var html = '<div class="turns"><strong>Estimated Handle Turns' + (gear ? ' (' + escapeHtml(gear.gear) + ' gear)' : '') + '</strong><br>';
      if (backingYards != null) {
        var backing = core.calculateHandleTurns(backingYards, ipt);
        html += "Backing: about " + formatNumber(backing.approximateTurns, 0) + " turns<br>";
        html += (topshotSetup() ? "Monofilament topshot: about " : "Main line: about ") + formatNumber(main.approximateTurns, 0) + " turns";
      } else {
        html += "Total line: about " + formatNumber(main.approximateTurns, 0) + " turns";
      }
      return html + '<p class="selection-detail">Use this as a starting point and watch the spool fill level.</p></div>';
    }

    function affiliateCard(line, requiredYards, role, planningYards) {
      var mainLine = currentLine("main");
      if (conventionalShoppingRisk(mainLine)) return "";
      // Backing quantity inherits the uncertainty of the hollow mainline's packing.
      if (role === "backing" && mainLine && mainLine.construction === "hollow-core") return "";
      if (line && line.diameter_source === "line_laboratory") return "";
      var purchaseYards = Number(planningYards) > Number(requiredYards)
        ? Number(planningYards)
        : Number(requiredYards);
      var offer = affiliates.buildRecommendedLineOffer({
        affiliateData: affiliateData,
        line: line,
        requiredYards: purchaseYards
      });
      if (!offer) return "";
      var impressionKey = [role, line.id, offer.suggestedSpoolYards].join("|");
      if (!state.affiliateImpressions.has(impressionKey)) {
        state.affiliateImpressions.add(impressionKey);
        emit("reelcalc:line-affiliate-impression", {
          lineRole: role,
          lineId: line.id || "",
          lineBrand: line.brand || "",
          lineModel: line.model || "",
          lineType: selector.normalizedMaterial(line.type),
          lineLb: Number(line.lb) || 0,
          retailer: offer.retailerId,
          matchType: offer.matchType,
          requiredLineYards: Number(requiredYards.toFixed(1)),
          planningLineYards: Number(purchaseYards.toFixed(1)),
          suggestedSpoolYards: offer.suggestedSpoolYards
        });
      }
      var roleLabel = role === "main" ? topshotSetup() ? "Monofilament topshot" : "Main line" : topshotSetup() ? "Braid backing" : "Backing";
      var amountText = purchaseYards > requiredYards + 0.05
        ? "Best estimate: " + lengthLabel(requiredYards, 1) + ". Plan for up to " + lengthLabel(purchaseYards, 1) + ". "
        : "Calculated amount: " + lengthLabel(requiredYards, 1) + ". ";
      return '<div class="affiliate-card"><strong>' + roleLabel + ': ' + escapeHtml(lineLabel(line)) + "</strong>" +
        "<p>" + escapeHtml(amountText) + "Suggested retail spool: " + escapeHtml(lengthLabel(offer.suggestedSpoolYards, 0)) + ".</p>" +
        '<a class="affiliate-link" href="' + escapeHtml(offer.url) + '" target="_blank" rel="sponsored nofollow noopener" data-affiliate-role="' + role + '" data-retailer="' + escapeHtml(offer.retailerId) + '" data-match-type="' + escapeHtml(offer.matchType) + '" data-line-id="' + escapeHtml(line.id || "") + '" data-required-yards="' + escapeHtml(requiredYards.toFixed(1)) + '" data-planning-yards="' + escapeHtml(purchaseYards.toFixed(1)) + '" data-spool-yards="' + escapeHtml(offer.suggestedSpoolYards) + '">' + escapeHtml(offer.label) + "</a>" +
        '<p>' + escapeHtml(offer.reminder) + '</p>' +
        '<span class="disclosure">' + escapeHtml(offer.disclosure) + "</span></div>";
    }

    function conventionalShoppingRisk(mainLine) {
      return core.assessConventionalShoppingRisk(reel, mainLine) ||
        (state.mode === "backing" ? core.assessConventionalShoppingRisk(reel, currentLine("backing")) : null);
    }

    function conventionalShoppingWarning(mainLine) {
      var risk = conventionalShoppingRisk(mainLine);
      if (!risk) return "";
      return '<div class="practical-warning" data-conventional-shopping-hold role="note"><strong>' + escapeHtml(risk.title) + '</strong>' +
        '<p>' + escapeHtml(risk.referenceMessage) + '</p><p>' + escapeHtml(risk.message) + '</p>' +
        '<p>' + escapeHtml(risk.shoppingMessage) + '</p><p>' + escapeHtml(risk.limitation) + '</p>' +
        '<p><a href="' + escapeHtml(risk.sourceUrl) + '" target="_blank" rel="noopener">' + escapeHtml(risk.sourceLabel) + '</a></p></div>';
    }

    function savingsHtml(mainLine, mainYards, backingYards, fullCapacity) {
      if (conventional) return "";
      var premiumAvoided = Math.max(0, fullCapacity - mainYards);
      var low = Math.max(0, premiumAvoided * PREMIUM_LINE_COST_LOW - backingYards * BACKING_COST_HIGH);
      var high = Math.max(low, premiumAvoided * PREMIUM_LINE_COST_HIGH - backingYards * BACKING_COST_LOW);
      var label = Math.floor(low) < 1
        ? "Up to about $" + Math.ceil(high)
        : "About $" + Math.floor(low) + "-$" + Math.ceil(high);
      return '<div class="savings"><strong>Estimated Line-Cost Savings: ' + label + "</strong><br>" +
        "Savings come from using lower-cost backing instead of filling the entire spool with premium line. " +
        "Estimate uses $0.10-$0.16 per yard for premium line and $0.01-$0.03 per yard for backing. Actual prices vary.</div>";
    }

    function recommendedMainYards(mainLine) {
      if (conventional) return Number(preload.mainLineYards) > 0 ? preload.mainLineYards : null;
      var requested = preload.mainLineYards || defaults.mainLineYards;
      if (preload.mainLineYards || state.mode !== "backing") return requested;
      var range = core.calculateActualLineBraidCapacityRange(reel, mainLine, preparedLines);
      var basis = core.capacityBasisForActualLine(reel, mainLine, preparedLines);
      var practicalCapacity = range ? range.minimumYards : (basis && basis.capacityYards);
      if (!(practicalCapacity > 0) || requested <= practicalCapacity * 0.9) return requested;
      var adjusted = Math.max(25, Math.round(practicalCapacity * 0.75 / 25) * 25);
      return Math.min(requested, adjusted);
    }

    function practicalLineWarning(mainLine) {
      if (conventional) return "";
      if (!/baitcast|casting/i.test(String(reel.reel_type || ""))) return "";
      var material = selector.normalizedMaterial(mainLine.type);
      var sourceRange = material === "Braid"
        ? reel.reelcalc_recommended_braid
        : reel.reelcalc_recommended_mono_fluoro;
      var values = String(sourceRange || "").match(/\d+(?:\.\d+)?/g);
      if (!values || !values.length) return "";
      var minimum = Number(values[0]);
      var maximum = Number(values[1] || values[0]);
      var strength = Number(mainLine.lb);
      if (!(strength > 0) || (strength >= minimum && strength <= maximum)) return "";
      var rangeLabel = minimum === maximum ? String(minimum) : minimum + "-" + maximum;
      var direction = strength < minimum ? "thinner" : "heavier";
      var extra = material === "Braid" && strength < minimum
        ? " Very thin braid can dig into a baitcaster spool under load."
        : "";
      return '<div class="practical-warning"><strong>Outside the usual starting range:</strong> This line is ' +
        direction + " than the practical " + rangeLabel + " lb " + material.toLowerCase() +
        " range for this reel. ReelCalc will still show the capacity math, but this is not a line recommendation." +
        extra + "</div>";
    }

    function genericSuggestedMainLine() {
      return {
        type: "Braid",
        lb: defaults.mainLineLb,
        dia_in: defaults.mainLineDiameterIn,
        generic_recommendation: true
      };
    }

    function renderHollowCoreWarnings() {
      ["main", "backing"].forEach(function(role) {
        var host = q(role + "-detail");
        var notice = host.parentNode.querySelector('[data-hollow-core-warning="' + role + '"]');
        var message = core.hollowCoreWarning(role === "backing" && state.mode !== "backing" ? null : currentLine(role));
        if (!message) { if (notice) notice.remove(); return; }
        if (!notice) {
          notice = document.createElement("p");
          notice.className = "practical-warning";
          notice.dataset.hollowCoreWarning = role;
          notice.setAttribute("role", "note");
          host.after(notice);
        }
        notice.textContent = message;
      });
    }

    function updateSuggestedSummary() {
      if (conventional) { updateConventionalLabels(); return; }
      var setup = state.suggestedSetup;
      var main = setup && setup.main;
      var backing = setup && setup.backing;
      var yards = setup && setup.yards > 0 ? setup.yards : defaults.mainLineYards;
      if (!main || !backing) {
        var mainStrength = state.unit === "metric"
          ? formatNumber(core.lbToKg(defaults.mainLineLb), 1) + " kg"
          : formatNumber(defaults.mainLineLb, 0) + " lb";
        var backingStrength = state.unit === "metric"
          ? formatNumber(core.lbToKg(defaults.backingLb), 1) + " kg"
          : formatNumber(defaults.backingLb, 0) + " lb";
        q("recommended-summary").textContent = mainStrength + " braid, " + lengthLabel(yards, 0) +
          ", over " + backingStrength + " mono backing";
        return;
      }
      q("recommended-summary").textContent = lineLabel(main) + ", " + lengthLabel(yards, 0) +
        ", over " + lineLabel(backing) + " backing";
    }

    function calculateIfReady(interactionSource) {
      renderHollowCoreWarnings();
      var main = currentLine("main");
      var backing = state.mode === "backing" ? currentLine("backing") : true;
      if (main && backing) calculate(interactionSource, false);
      else q("output").replaceChildren();
    }

    function calculate(interactionSource, userInitiated) {
      renderHollowCoreWarnings();
      var mainLine = currentLine("main");
      var backingLine = state.mode === "backing" ? currentLine("backing") : null;
      var output = q("output");
      const feedback = (details) => window.ReelCalcSpool?.show(output, {
        surface:mount.closest(".reelcalc-real-world-test") ? "test" : "reel", reel, line:mainLine,
        unit:state.unit, catalog:preparedLines, ...details
      });
      var pages = window.ReelCalcCapacityPages;
      if (reel.main_line_restriction === "PE braid only" && mainLine && !/braid/i.test(mainLine.type)) {
        output.textContent = "Shimano specifies PE braid only. Choose braid for your main line.";
        return;
      }
      var resolved = mainLine && pages && pages.resolve('reel_page', {reel:reel, line:mainLine, mode:state.mode});
      if (resolved) {
        var view = pages.present(resolved, {unit:state.unit});
        output.innerHTML = conventionalShoppingWarning(mainLine) + pages.html(resolved, {unit:state.unit}) +
          (view.numeric_available ? handleTurnsHtml(resolved.capacity_yards, null) : "") +
          (view.affiliate_capacity_eligible ? '<div class="affiliate-grid">' + affiliateCard(mainLine, resolved.capacity_yards, "main", resolved.capacity_yards) + '</div>' : "");
        pages.record('reel_page', resolved, mainLine, {onNumericComplete:function() {
          dispatchCompleted(interactionSource, true, mainLine, null, {type:resolved.material, fallback:resolved.state === 'compatibility_estimate'},
            {mainLineYards:resolved.capacity_yards, backingYards:0});
        }});
        if (view.numeric_available) feedback({resolved,mainYd:resolved.capacity_yards});
        return;
      }
      if (!mainLine || (state.mode === "backing" && !backingLine)) {
        output.innerHTML = '<div class="error">Choose lines with a usable diameter, or complete the custom-line fields.</div>';
        return;
      }
      if (conventional && !conventionalReferenceReady(reel)) {
        output.innerHTML = '<div class="error" role="status">A usable capacity reference has not been established for this reel. Published specifications remain available above; no backing or capacity estimate can be calculated from an unverified or missing diameter.</div>';
        emit("reelcalc:capacity-reference-missing", { mode: state.mode });
        return;
      }
      var basis = core.capacityBasisForActualLine(reel, mainLine, preparedLines);
      if (!basis) {
        output.innerHTML = '<div class="error">ReelCalc could not establish a usable capacity reference for this setup.</div>';
        if (conventional) emit("reelcalc:capacity-reference-missing", { mode: state.mode });
        return;
      }
      var braidRange = core.calculateActualLineBraidCapacityRange(reel, mainLine, preparedLines);
      var warningLines = [{ line: mainLine, role: "Main line" }];
      if (state.mode === "backing") warningLines.push({ line: backingLine, role: "Backing line" });
      var ratingWarning = conventionalShoppingWarning(mainLine) + warningLines.map(function(entry) {
        var assessment = core.assessLineCapacityRatings ? core.assessLineCapacityRatings(reel, entry.line, preparedLines) : null;
        var backingMode = state.mode === "backing";
        return assessment && assessment.warning
          ? '<div class="practical-warning" data-capacity-rating-warning><strong>' + escapeHtml((backingMode ? entry.role + ": " : "") + assessment.title) + '</strong><br>' + escapeHtml(backingMode ? assessment.backingMessage : assessment.message) + '</div>' : "";
      }).join("");
      if (conventional && reel.reference_diameter_provenance === "estimated") {
        var estimatedRoles = warningLines.filter(function(entry) {
          return core.capacityBasisForActualLine(reel, entry.line, preparedLines)?.type !== "manufacturer-diameter";
        }).map(function(entry) { return entry.role; });
        if (estimatedRoles.length) ratingWarning = '<div class="practical-warning" data-reference-provenance="estimated"><strong>' + escapeHtml(estimatedRoles.join(" and ")) + ': the reference diameter is estimated, not manufacturer-verified.</strong> Pound-test labels do not specify line thickness. Where a manufacturer diameter is unavailable, ReelCalc estimates it before calculating how much of your chosen line will fit. Watch the fill level while spooling.</div>' + ratingWarning;
      }
      var basisText = basisExplanation(basis, mainLine, braidRange);
      var capacityBasisKey = [basis.type, mainLine.id || "custom", mainLine.lb].join("|");
      if (capacityBasisKey !== state.lastCapacityBasisKey) {
        state.lastCapacityBasisKey = capacityBasisKey;
        emit("reelcalc:capacity-basis-selected", {
          capacityBasis: basis.type,
          lineType: selector.normalizedMaterial(mainLine.type),
          lineId: mainLine.id || "",
          fallbackUsed: basis.fallback
        });
      }

      if (state.mode === "capacity") {
        var capacityDisplay = braidRange ? lengthLabel(braidRange.centerYards, 0) : lengthLabel(basis.capacityYards, 1);
        var capacityRangeSummary = braidRange
          ? '<p class="result-subtitle"><strong>Expected real-world range:</strong> ' + escapeHtml(rangeLabel(braidRange)) + '</p>'
          : "";
        var capacityNote = braidRange
          ? "Start near the low end, wind the line under firm even tension, and watch the spool fill. Stop at the reel's recommended fill level rather than forcing on the upper amount."
          : hasPrintedBraidReference(reel)
          ? "Check the fill as you wind. Mono and braid can pack differently."
          : "This estimate uses the selected line's stored diameter and the reel's published mono capacity.";
        output.innerHTML = '<section class="result"><div class="result-head"><span class="result-kicker">' + (braidRange ? "Best full-spool estimate" : "Estimated full-spool capacity") + '</span><strong class="result-number">' + escapeHtml(capacityDisplay) + '</strong><p class="result-subtitle">of ' + escapeHtml(lineLabel(mainLine)) + '</p>' + capacityRangeSummary + '</div>' +
          '<div class="basis"><button type="button" class="info-button" data-action="capacity-info" aria-label="How ReelCalc chooses a capacity rating">i</button><span>' + escapeHtml(basisText) + '</span></div>' +
          '<div class="setup-summary"><div class="summary-item"><span>Reel</span><strong>' + escapeHtml(displayName(reel)) + '</strong></div><div class="summary-item"><span>Main line</span><strong>' + escapeHtml(lineLabel(mainLine)) + '</strong></div></div>' +
          ratingWarning + practicalLineWarning(mainLine) +
          '<p class="result-note">' + escapeHtml(capacityNote) + '</p>' +
          '<div class="affiliate-grid">' + affiliateCard(mainLine, braidRange ? braidRange.centerYards : basis.capacityYards, "main", braidRange ? braidRange.maximumYards : basis.capacityYards) + '</div>' +
          handleTurnsHtml(basis.capacityYards, null) + "</section>";
        feedback({basis,mainYd:braidRange?.centerYards ?? basis.capacityYards,range:braidRange});
        dispatchCompleted(interactionSource, userInitiated, mainLine, null, basis, {
          mainLineYards: basis.capacityYards,
          backingYards: 0
        });
        return;
      }

      var desiredDisplay = Number(q("main-yards").value);
      var desiredYards = displayToYards(desiredDisplay);
      if (!(desiredYards > 0) || !Number.isFinite(desiredYards)) {
        output.innerHTML = '<div class="error">Enter how much main line you want on the reel.</div>';
        return;
      }
      var result = core.calculateActualLineCalibratedBacking(reel, mainLine, desiredYards, backingLine, preparedLines);
      if (!result || result.overCapacity) {
        output.innerHTML = ratingWarning + '<div class="error">That main-line amount is greater than this reel is estimated to hold. Use less main line or choose a thinner line.</div>';
        return;
      }
      var backingRange = core.calculateActualLineCalibratedBackingRange(reel, mainLine, desiredYards, backingLine, preparedLines);
      var backingDisplay = lengthLabel(result.backingYards, 1);
      var backingRangeSummary = backingRange
        ? '<p class="result-subtitle"><strong>Expected real-world range:</strong> ' + escapeHtml(rangeLabel(backingRange)) + '</p>'
        : "";
      var backingNote = backingRange
        ? "Start with the best backing estimate, wind the backing evenly, then add your planned main line under firm tension. Treat the range as an adjustment allowance and stop at the reel's recommended fill level."
        : "";
      output.innerHTML = '<section class="result"><div class="result-head"><span class="result-kicker">' + (backingRange ? "Best backing estimate" : "Estimated backing needed") + '</span><strong class="result-number">' + escapeHtml(backingDisplay) + '</strong><p class="result-subtitle">of ' + escapeHtml(lineLabel(backingLine)) + '</p>' + backingRangeSummary + '</div>' +
        '<div class="basis"><button type="button" class="info-button" data-action="capacity-info" aria-label="How ReelCalc chooses a capacity rating">i</button><span>' + escapeHtml(basisText) + '</span></div>' +
        '<div class="setup-summary"><div class="summary-item"><span>' + (topshotSetup() ? "Monofilament topshot" : "Main line") + '</span><strong>' + escapeHtml(lineLabel(mainLine)) + " - " + escapeHtml(lengthLabel(desiredYards, 1)) + '</strong></div><div class="summary-item"><span>' + (topshotSetup() ? "Braid backing" : "Backing") + '</span><strong>' + escapeHtml(lineLabel(backingLine)) + " - " + escapeHtml(backingDisplay) + '</strong></div></div>' +
        ratingWarning + practicalLineWarning(mainLine) +
        (backingNote ? '<p class="result-note">' + escapeHtml(backingNote) + '</p>' : "") +
        savingsHtml(mainLine, desiredYards, result.backingYards, basis.capacityYards) +
        '<div class="affiliate-grid">' + affiliateCard(mainLine, desiredYards, "main", desiredYards) + affiliateCard(backingLine, result.backingYards, "backing", backingRange ? backingRange.maximumYards : result.backingYards) + '</div>' +
        handleTurnsHtml(desiredYards, result.backingYards) + "</section>";
      feedback({basis:result.basis,backingBasis:result.backingBasis,backing:backingLine,mainYd:desiredYards,
        backYd:result.backingYards,fullYd:basis.capacityYards,backRange:backingRange});
      dispatchCompleted(interactionSource, userInitiated, mainLine, backingLine, basis, {
        mainLineYards: desiredYards,
        backingYards: result.backingYards
      });
    }

    function dispatchCompleted(interactionSource, userInitiated, mainLine, backingLine, basis, values) {
      emit("reelcalc:calculation-completed", {
        interactionSource: interactionSource || "automatic",
        isUserInitiated: !!userInitiated,
        mode: state.mode,
        lineConfiguration: state.mode === "capacity" ? "full_spool" : topshotSetup() ? "braid_backing_mono_topshot" : "backing_main_line",
        unitSystem: state.unit,
        capacityBasis: basis.type,
        fallbackUsed: basis.fallback,
        mainLineId: mainLine.id || "",
        mainLineBrand: mainLine.brand || "",
        mainLineModel: mainLine.model || "",
        mainLineType: selector.normalizedMaterial(mainLine.type),
        mainLineLb: Number(mainLine.lb) || 0,
        mainLineYards: Number(values.mainLineYards.toFixed(1)),
        mainLineDiameterMm: Number((mainLine.dia_in * core.MM_PER_INCH).toFixed(3)),
        backingLineId: backingLine ? backingLine.id || "" : "",
        backingLineBrand: backingLine ? backingLine.brand || "" : "",
        backingLineModel: backingLine ? backingLine.model || "" : "",
        backingLineType: backingLine ? selector.normalizedMaterial(backingLine.type) : "",
        backingLineLb: backingLine ? Number(backingLine.lb) || 0 : 0,
        backingYards: Number(values.backingYards.toFixed(1)),
        backingDiameterMm: backingLine ? Number((backingLine.dia_in * core.MM_PER_INCH).toFixed(3)) : 0,
        customMainLine: !!mainLine.custom_line,
        customBackingLine: !!(backingLine && backingLine.custom_line)
      });
    }

    function useRecommendedSetup(userInitiated) {
      if (conventional && userInitiated) return;
      if (userInitiated) Object.keys(sourcePickers).forEach(function(role) { sourcePickers[role].reset(); });
      var main = selector.findLine(preparedLines, "", preload.mainLineId || defaults.mainLineId);
      var backing = selector.findLine(preparedLines, "", preload.backingLineId || defaults.backingLineId);
      if (!userInitiated && sources) {
        ["main", "backing"].forEach(function(role) {
          var requested = sources.selection(location.search, role);
          if (requested.source !== "manufacturer") state[role].source = requested.source;
        });
        if (state.main.source && state.main.source !== "manufacturer") main = null;
        if (state.backing.source && state.backing.source !== "manufacturer") backing = null;
      }
      if (main) setRoleLine("main", main); else refreshRole("main");
      if (backing) setRoleLine("backing", backing); else refreshRole("backing");
      state.mode = preload.mode === "capacity" ? "capacity" : "backing";
      if (conventional) {
        q("main-yards").value = Number(preload.mainLineYards) > 0 ? inputNumber(preload.mainLineYards, 3) : "";
        updateMode();
        if (main && (state.mode === "capacity" || backing)) calculate("initial", false);
        return;
      }
      var suggestedMainYards = recommendedMainYards(main || genericSuggestedMainLine());
      state.suggestedSetup = { main: main, backing: backing, yards: suggestedMainYards };
      q("main-yards").value = inputNumber(yardsToDisplay(suggestedMainYards), 1);
      updateSuggestedSummary();
      shadow.querySelector('[data-action="recommended"]').hidden = !(main && (state.mode === "capacity" || backing));
      updateMode();
      if (userInitiated) emit("reelcalc:recommended-setup-loaded", {
        mainLineId: main ? main.id : "",
        backingLineId: backing ? backing.id : "",
        mode: state.mode
      });
      if (main && (state.mode === "capacity" || backing)) {
        calculate(userInitiated ? "recommended_setup" : "initial", !!userInitiated);
      } else {
        q("output").replaceChildren();
      }
    }

    shadow.addEventListener("click", function(event) {
      var button = event.target.closest("[data-action]");
      if (button) {
        var action = button.dataset.action;
        if (action === "unit") updateUnits(button.dataset.unit);
        if (action === "mode") {
          state.mode = button.dataset.mode;
          updateMode();
          emit("reelcalc:calculator-mode-changed", { mode: state.mode });
          calculate("mode_change", true);
        }
        if (action === "no-backing") {
          state.mode = "capacity";
          updateMode();
          emit("reelcalc:calculator-mode-changed", { mode: state.mode, source: "backing_button" });
          calculate("no_backing_button", true);
        }
        if (action === "material") {
          var role = button.dataset.lineRole;
          state[role].material = button.dataset.material;
          state[role].line = null;
          state[role].productKey = "";
          state[role].awaitingChoice = true;
          refreshRole(role);
          emit("reelcalc:line-selection-changed", { lineRole: role, selectionStage: "type", lineType: state[role].material });
          updateSuggestedSummary();
          calculateIfReady("line_type_change");
        }
        if (action === "toggle-custom") toggleCustom(button.dataset.lineRole);
        if (action === "calculate") calculate("calculate_button", true);
        if (action === "recommended") useRecommendedSetup(true);
        if (action === "capacity-info") q("modal-overlay").style.display = "flex";
        if (action === "modal-close") q("modal-overlay").style.display = "none";
      }
      var link = event.target.closest("[data-affiliate-role]");
      if (link) {
        var roleName = link.dataset.affiliateRole;
        var clickedLine = currentLine(roleName);
        emit("reelcalc:line-affiliate-click", {
          lineRole: roleName,
          lineId: link.dataset.lineId || "",
          lineBrand: clickedLine ? clickedLine.brand || "" : "",
          lineModel: clickedLine ? clickedLine.model || "" : "",
          lineType: clickedLine ? selector.normalizedMaterial(clickedLine.type) : "",
          lineLb: clickedLine ? Number(clickedLine.lb) || 0 : 0,
          retailer: link.dataset.retailer || "",
          matchType: link.dataset.matchType || "",
          requiredLineYards: Number(link.dataset.requiredYards) || 0,
          suggestedSpoolYards: Number(link.dataset.spoolYards) || 0
        });
      }
    });

    shadow.addEventListener("input", function(event) {
      if (window.ReelCalcSpool && event.target.matches('input[data-role]')) {
        q("output").querySelectorAll("[data-spool-feedback]").forEach(node => node.remove());
      }
    });
    shadow.addEventListener("change", function(event) {
      var role;
      if (event.target.matches('[data-role$="-product"]')) {
        role = event.target.dataset.role.replace("-product", "");
        var product = selector.productsFor(preparedLines, state[role].material).find(function(item) {
          return item.key === event.target.value;
        });
        var productStrengths = selector.strengthsFor(preparedLines, product);
        var suggestedLb = role === "main" ? defaults.mainLineLb : defaults.backingLb;
        var nextLine = conventional ? null : productStrengths.slice().sort(function(a, b) {
          return Math.abs(a.lb - suggestedLb) - Math.abs(b.lb - suggestedLb) || a.lb - b.lb;
        })[0] || null;
        state[role].awaitingChoice = !nextLine;
        state[role].productKey = product ? product.key : "";
        state[role].line = nextLine;
        refreshRole(role, nextLine && nextLine.id);
        updateSuggestedSummary();
        emit("reelcalc:line-selection-changed", {
          lineRole: role,
          selectionStage: "product",
          lineId: nextLine ? nextLine.id : "",
          lineBrand: nextLine ? nextLine.brand : "",
          lineModel: nextLine ? nextLine.model : "",
          lineLb: nextLine ? nextLine.lb : 0,
          lineType: state[role].material
        });
        calculateIfReady("line_product_change");
      } else if (event.target.matches('[data-role$="-strength"]')) {
        role = event.target.dataset.role.replace("-strength", "");
        state[role].line = preparedLines.find(function(line) { return line.id === event.target.value; }) || null;
        state[role].awaitingChoice = !state[role].line;
        refreshRole(role, state[role].line && state[role].line.id);
        updateSuggestedSummary();
        emit("reelcalc:line-selection-changed", {
          lineRole: role,
          selectionStage: "strength",
          lineId: state[role].line ? state[role].line.id : "",
          lineBrand: state[role].line ? state[role].line.brand : "",
          lineModel: state[role].line ? state[role].line.model : "",
          lineType: state[role].material,
          lineLb: state[role].line ? state[role].line.lb : 0
        });
        calculateIfReady("line_strength_change");
      } else if (event.target.matches('[data-role="retrieve-gear"]')) {
        var selectedGear = verifiedRetrieves(reel).find(function(row) { return row.gear === event.target.value; });
        q("reel-ipt").value = selectedGear ? inputNumber(state.unit === "metric" ? selectedGear.inches * 2.54 : selectedGear.inches, 3) : "";
        calculateIfReady("retrieve_gear_change");
      } else if (event.target.matches("input")) {
        updateSuggestedSummary();
        calculateIfReady("input_change");
      }
    });

    q("modal-overlay").addEventListener("click", function(event) {
      if (event.target === q("modal-overlay")) q("modal-overlay").style.display = "none";
    });
    if (Number(reel.line_retrieve_in) > 0 && (!conventional || (!isTwoSpeed(reel) && reel.ipt_verification_status === "verified"))) q("reel-ipt").value = Number(reel.line_retrieve_in);
    useRecommendedSetup(false);
    if (sources && services.catalog) ["main", "backing"].forEach(function(role) {
      var container = q(role + "-selector");
      var parent = document.createElement("div");
      container.querySelector(".line-selector-head").after(parent);
      var customButton = container.querySelector('[data-action="toggle-custom"]');
      sourcePickers[role] = sources.mountPicker({
        catalog: services.catalog, parent: parent, role: role, selection: sources.selection(location.search, role),
        manufacturerFields: [container.querySelector(".material-tabs"), q(role + "-database-fields"), q(role + "-custom-fields"), customButton],
        onSourceChange: function(source) {
          state[role].source = source; state[role].custom = false;
          state[role].line = null; state[role].awaitingChoice = true;
          state[role].productKey = "";
          q(role + "-database-fields").classList.remove("hidden");
          q(role + "-custom-fields").classList.add("hidden");
          customButton.classList.remove("active"); customButton.setAttribute("aria-pressed", "false");
          customButton.textContent = "My line isn't listed";
          refreshRole(role); renderGuideLinks(); q("output").replaceChildren();
        },
        onSelect: function(line) {
          state[role].line = line;
          if (line) state[role].material = line.material;
          updateSuggestedSummary(); calculateIfReady("diameter_source_change");
        }
      });
    });
    setActiveButtons("unit", "unit", state.unit);
    updateMode();
    mount.dataset.reelcalcReady = "true";
    loadScript("js/line-guide-links.js?v=1", "ReelCalcLineGuides").then(renderGuideLinks).catch(function() {});
    emit("reelcalc:calculator-ready", {
      lineCount: preparedLines.length,
      validLineCount: preparedLines.length
    });
  }

  function initializeMount(mount) {
    if (mount.dataset.reelcalcReady === "true" || mount.dataset.reelcalcLoading === "true") return;
    var reelId = String(mount.dataset.reelId || "").trim();
    if (!reelId) {
      renderLoadError(mount, "This reel calculator is missing its ReelCalc reel ID.");
      return;
    }
    var reelsUrl = new URL(mount.dataset.reelsUrl || assetUrl("data/reels.json"), document.baseURI);
    reelsUrl.searchParams.set("v", "reels-ae50146");
    reelsUrl = reelsUrl.href;
    var linesUrl = mount.dataset.linesUrl ? new URL(mount.dataset.linesUrl, document.baseURI).href : assetUrl("data/lines.json?v=next-batch-20261210");
    var affiliatesUrl = mount.dataset.affiliatesUrl ? new URL(mount.dataset.affiliatesUrl, document.baseURI).href : assetUrl("data/reel-affiliates.json?v=reels-ae50146");

    // Auto-start and the page loader can both call initialize before data is ready.
    mount.dataset.reelcalcLoading = "true";
    Promise.all([
      loadScript("js/calculator-core.js?v=hollow-core-20261210", "ReelCalcCore"),
      loadScript("js/line-selector.js", "ReelCalcLineSelector"),
      loadScript("js/affiliate-links.js?v=amazon-20261227-b2", "ReelCalcAffiliateLinks"),
      loadJson(reelsUrl),
      loadJson(linesUrl),
      loadJson(affiliatesUrl)
    ]).then(async function(values) {
      await loadScript("js/capacity-page-bridge.js?v=monitoring-20260930", "ReelCalcCapacityPages").catch(function() {});
      if (window.ReelCalcCapacityPages) await window.ReelCalcCapacityPages.ready;
      var reels = values[3];
      var lines = values[4];
      var reel = Array.isArray(reels) ? reels.find(function(record) { return record.id === reelId; }) : null;
      if (!reel) {
        var conventionalUrl = mount.dataset.conventionalReelsUrl ? new URL(mount.dataset.conventionalReelsUrl, document.baseURI).href : assetUrl("data/conventional-guide-reels.json?v=reels-20261219");
        var conventionalReels = await loadJson(conventionalUrl).catch(function() { return []; });
        reel = Array.isArray(conventionalReels) ? conventionalReels.find(function(record) { return record.id === reelId && isConventional(record); }) : null;
      }
      if (!reel) throw new Error('ReelCalc could not find the reel record "' + reelId + '".');
      if (!isConventional(reel) && !values[0].isReelReady(reel) && !window.ReelCalcCapacityPages?.enabled()) throw new Error("This reel is missing required mono capacity data.");
      if (!Array.isArray(lines)) throw new Error("The central line database is unavailable.");
      var sources = await loadScript("js/line-sources.js?v=2", "ReelCalcLineSources").catch(function() { return null; });
      var catalog = sources ? await sources.load(lines, assetBase.href) : null;
      if (!sources && /line_laboratory|line-laboratory%3A|line-laboratory:/i.test(location.search)) throw new Error("The selected laboratory measurement is unavailable. Remove the laboratory selection to use manufacturer specifications.");
      mountCalculator(mount, reel, lines, values[5], {
        core: values[0],
        selector: values[1],
        affiliates: values[2],
        catalog: catalog
      });
      var introduction = mount.previousElementSibling;
      if (introduction && introduction.tagName === "P") {
        introduction.textContent = hasPrintedBraidReference(reel)
          ? "This reel lists braid capacity only. Choose a braid for a full spool or a shorter length over backing. For other materials, the calculator estimates from the braid rating."
          : reel.main_line_restriction === "PE braid only"
          ? "Shimano specifies PE braid only. Choose your braid for a full fill or enter your working length and select the backing beneath it. Check the actual fill before setting the counter."
          : isConventional(reel)
          ? "Choose your main line to estimate a full spool, or enter the amount you want and select the backing beneath it. For a mono topshot over braid, choose mono as the main line and braid as the backing."
          : "This calculator is pre-loaded for the exact reel shown on this page. Choose the actual line you plan to spool and ReelCalc automatically uses the appropriate published mono or braid capacity. In backing mode, the suggested main-line amount adjusts when needed to leave practical room for backing. The handle-turn estimate uses the reel's published retrieve when available.";
      }
    }).catch(function(error) {
      renderLoadError(mount, "The ReelCalc calculator could not load. " + error.message);
    }).finally(function() {
      delete mount.dataset.reelcalcLoading;
    });
  }

  function initializeAll() {
    document.querySelectorAll("[data-reelcalc-calculator]").forEach(initializeMount);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeAll, { once: true });
  } else {
    initializeAll();
  }

  window.ReelCalcReelPageCalculator = { initialize: initializeAll };
})();
