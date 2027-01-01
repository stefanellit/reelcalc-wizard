const DATA_PATHS = {
  reels: "data/reels.json?v=reels-ae50146",
  conventional: "data/conventional-guide-reels.json?v=reels-20261219",
  lines: "data/lines.json?v=next-batch-20261210",
  quality: "data/data-quality-report.json?v=2",
  reelAffiliates: "data/reel-affiliates.json?v=reels-ae50146"
};

const {
  YARDS_PER_METER,
  MM_PER_INCH,
  LB_PER_KG,
  monoDiameter,
  estimateMonoLbFromDiameter,
  publishedBraidCapacityOptions,
  calculatePublishedBraidCapacity,
  calculateBraidCapacityRange,
  calculateActualLineBraidCapacityRange,
  capacityBasisForActualLine,
  calculateFullSpoolCapacity: calculateCoreFullSpoolCapacity,
  calculateActualLineCalibratedBacking,
  calculateActualLineCalibratedBackingRange,
  calculateHandleTurns,
  isReelReady,
  isLineReady
} = window.ReelCalcCore;
const SIMILAR_DIAMETER_TOLERANCE_IN = 0.0015;
const DEFAULT_BACKING = {
  id: "default-backing",
  brand: "Generic",
  model: "Monofilament backing",
  type: "Monofilament",
  lb: 10,
  dia_in: 0.012,
  dia_mm: 0.305
};

const state = {
  reels: [],
  lines: [],
  quality: null,
  affiliateData: null,
  reelCategory: "spinning",
  reelFilters: { brand: "", model: "", size: "" },
  lineFilters: { brand: "", model: "", lb: "" },
  selectedReel: null,
  selectedLine: null,
  selectedSetup: null,
  recommendations: [],
  useManualReel: false,
  useManualLine: false,
  manualReel: null,
  manualReelRatingMode: "strength",
  manualReelRatingModeChosen: false,
  manualLine: null,
  path: "recommend",
  previousPath: "recommend",
  handleGear: "",
  backingMode: "none",
  backingFilters: { brand: "", model: "", lb: "" },
  backingLine: null,
  useManualBacking: false,
  manualBacking: null,
  desiredMainYards: 100,
  unitSystem: "standard",
  reelLabelMap: new Map(),
  lineLabelMap: new Map(),
  lineSource: "manufacturer",
  backingSource: "manufacturer",
  lineSourcesInitialized: false,
};

const el = {};
const unitInputValues = new WeakMap();

function byId(id) {
  return document.getElementById(id);
}

document.addEventListener("DOMContentLoaded", init);

async function init() {
  if (window.ReelCalcAnalytics && typeof window.ReelCalcAnalytics.startWizardSession === "function") {
    window.ReelCalcAnalytics.startWizardSession();
  }
  cacheElements();
  bindEvents();
  await loadData();
  if (window.ReelCalcCapacityPages) await window.ReelCalcCapacityPages.ready;
  populateReelFilters();
  var preloadedReel = applyReelPreloadFromUrl();
  populateLineFilters();
  var preloadedLine = applyLinePreloadFromUrl();
  populateBackingFilters();
  await initializeLineSources();
  state.lineSourcesInitialized = true;
  renderAll();
  trackWizardEvent("wizard_viewed", {
    page_type: "setup_wizard",
    reel_preloaded: Boolean(preloadedReel),
    line_preloaded: Boolean(preloadedLine)
  }, { onceKey: "wizard-view" });
  if (preloadedReel) trackSelectedReel("url_preload");
  if (preloadedLine) {
    trackSelectedLine(preloadedLine, "url_preload", "main_line");
    if (isConventionalSelection()) trackWizardCalculation("url_preload");
  }
  if (isConventionalSelection() && !preloadedLine && state.selectedLine && state.lineSource === "line_laboratory") {
    trackSelectedLine(state.selectedLine, "url_preload", "main_line");
    trackWizardCalculation("url_preload");
  }
}

function cacheElements() {
  [
    "dataStatus", "reelBrand", "reelModel", "reelSize",
    "manualReelToggle", "manualReelPanel", "manualReelYards", "manualReelLb", "manualReelRatingMode", "reelSummary",
    "pathPanel", "recommendPanel", "exactPanel", "fishingType", "priority", "recommendations",
    "lineBrand", "lineModel", "lineLb",
    "manualLineToggle", "manualLinePanel", "manualLineType", "manualLineLb", "manualLineDiameter", "lineSummary",
    "resultPanel", "capacityResult", "backingPanel", "backingFields", "backingBrand", "backingModel", "backingLb",
    "manualBackingToggle", "manualBackingPanel", "manualBackingType", "manualBackingLb", "manualBackingDiameter",
    "mainLineYards", "mainLineSlider", "backingResult", "similarPanel", "similarLines",
    "manualReelCapacityLabel", "manualReelStrengthLabel", "lineLbLabel",
    "manualLineStrengthLabel", "manualLineDiameterLabel", "backingLbLabel",
    "manualBackingStrengthLabel", "manualBackingDiameterLabel", "mainLineYardsLabel",
    "handleGear", "handleGearField", "conventionalBackingNote"
  ].forEach(function(id) {
    el[id] = byId(id);
  });
}

function bindEvents() {
  el.handleGear.addEventListener("change", function() {
    state.handleGear = el.handleGear.value;
    renderAll();
  });
  document.querySelectorAll("[data-unit]").forEach(function(button) {
    button.addEventListener("click", function() {
      switchUnitSystem(button.dataset.unit);
    });
  });

  document.querySelectorAll("[data-reel-category]").forEach(function(button) {
    button.addEventListener("click", function() {
      var nextCategory = button.dataset.reelCategory;
      if (!nextCategory || nextCategory === state.reelCategory) return;
      setReelCategory(nextCategory);
      state.reelFilters = { brand: "", model: "", size: "" };
      state.selectedReel = null;
      state.selectedSetup = null;
      populateReelFilters();
      resetDesiredMainLine();
      renderAll();
      trackWizardEvent("wizard_reel_type_selected", {
        page_type: "setup_wizard",
        reel_category: state.reelCategory
      });
    });
  });

  el.reelBrand.addEventListener("change", function() {
    state.reelFilters.brand = el.reelBrand.value;
    state.reelFilters.model = "";
    state.reelFilters.size = "";
    state.selectedReel = null;
    populateReelFilters();
    resolveReelFromFilters();
    resetDesiredMainLine();
    renderAll();
  });
  el.reelModel.addEventListener("change", function() {
    state.reelFilters.model = el.reelModel.value;
    state.reelFilters.size = "";
    state.selectedReel = null;
    populateReelFilters();
    resolveReelFromFilters();
    resetDesiredMainLine();
    renderAll();
  });
  el.reelSize.addEventListener("change", function() {
    state.reelFilters.size = el.reelSize.value;
    state.selectedReel = null;
    resolveReelFromFilters();
    resetDesiredMainLine();
    renderAll();
    if (state.selectedReel) trackSelectedReel("wizard_selector");
  });
  el.reelSummary.addEventListener("click", function(event) {
    var link = event.target.closest("[data-reel-affiliate-link]");
    if (!link) return;
    trackWizardEvent("reel_affiliate_clicked", {
      page_type: "setup_wizard",
      placement: "wizard_reel_summary",
      reel_id: link.dataset.reelId || "",
      retailer: link.dataset.retailer || "",
      match_type: link.dataset.matchType || ""
    });
  });
  el.capacityResult.addEventListener("click", function(event) {
    var link = event.target.closest("[data-line-affiliate-link]");
    if (!link) return;
    var setup = state.selectedSetup;
    var line = getActiveMainLine();
    var recommendationIndex = setup
      ? state.recommendations.findIndex(function(item) {
        return item === setup || (item.line && setup.line && item.line.id === setup.line.id && item.useCase === setup.useCase);
      })
      : -1;
    trackWizardEvent("line_affiliate_clicked", Object.assign({
      page_type: "setup_wizard",
      placement: isConventionalSelection() ? "wizard_exact_result" : "wizard_recommendation_result",
      affiliate_context: isConventionalSelection() ? "exact_line" : "generic_recommendation",
      retailer: link.dataset.retailer || "",
      match_type: link.dataset.matchType || "generic_search",
      required_line_yards: Number(link.dataset.requiredYards) || 0,
      suggested_spool_yards: Number(link.dataset.spoolYards) || 0,
      recommendation_rank: recommendationIndex >= 0 ? recommendationIndex + 1 : 0,
      recommendation_type: setup && setup.useCase ? setup.useCase : ""
    }, reelEventParameters(getActiveReel()), lineEventParameters(line)));
  });

  el.manualReelToggle.addEventListener("click", function() {
    state.useManualReel = !state.useManualReel;
    el.manualReelPanel.classList.toggle("hidden", !state.useManualReel);
    updateManualReel();
    resetDesiredMainLine();
    renderAll();
    trackWizardEvent("wizard_manual_mode_changed", {
      page_type: "setup_wizard",
      entry_type: "reel",
      enabled: state.useManualReel
    });
  });
  [el.manualReelYards, el.manualReelLb].forEach(function(input) {
    input.addEventListener("input", function() {
      unitInputValues.delete(input);
      state.useManualReel = true;
      el.manualReelPanel.classList.remove("hidden");
      updateManualReel();
      resetDesiredMainLine();
      renderAll();
    });
    input.addEventListener("change", function() {
      if (state.manualReel) trackSelectedReel("manual_entry");
    });
  });

  if (el.manualReelRatingMode) el.manualReelRatingMode.addEventListener("change", function() {
    state.manualReelRatingMode = el.manualReelRatingMode.value;
    state.manualReelRatingModeChosen = true;
    // A different rating type needs a new value, not a guessed conversion.
    el.manualReelLb.value = "";
    unitInputValues.delete(el.manualReelLb);
    updateManualReel();
    resetDesiredMainLine();
    renderAll();
  });

  document.querySelectorAll("[data-path]").forEach(function(button) {
    button.addEventListener("click", function() {
      state.path = isConventionalSelection() ? "exact" : button.dataset.path;
      if (state.path === "exact") {
        state.selectedSetup = null;
      }
      setActiveButtons("data-path", state.path);
      renderAll();
      trackWizardEvent("wizard_mode_selected", {
        page_type: "setup_wizard",
        wizard_mode: state.path
      });
    });
  });

  el.fishingType.addEventListener("change", function() {
    state.selectedSetup = null;
    renderAll();
    trackWizardEvent("wizard_technique_selected", Object.assign({
      page_type: "setup_wizard",
      fishing_use: el.fishingType.value,
      priority: el.priority.value
    }, reelEventParameters(getActiveReel())));
  });
  el.priority.addEventListener("change", function() {
    state.selectedSetup = null;
    renderAll();
    trackWizardEvent("wizard_priority_selected", Object.assign({
      page_type: "setup_wizard",
      fishing_use: el.fishingType.value,
      priority: el.priority.value
    }, reelEventParameters(getActiveReel())));
  });
  el.recommendations.addEventListener("click", function(event) {
    if (isConventionalSelection()) return;
    var button = event.target.closest("[data-setup-index]");
    if (!button) return;
    var setup = state.recommendations[Number(button.dataset.setupIndex)];
    if (!setup) return;
    state.selectedSetup = setup;
    state.path = "recommend";
    setActiveButtons("data-path", state.path);
    resetDesiredMainLine();
    renderAll();
    trackRecommendedSetup(setup, Number(button.dataset.setupIndex));
    scrollToMainResultAfterRender();
  });

  el.lineBrand.addEventListener("change", function() {
    state.lineFilters.brand = el.lineBrand.value;
    state.lineFilters.model = "";
    state.lineFilters.lb = "";
    state.selectedLine = null;
    state.useManualLine = false;
    populateLineFilters();
    resolveLineFromFilters();
    resetDesiredMainLine();
    renderAll();
  });
  el.lineModel.addEventListener("change", function() {
    state.lineFilters.model = el.lineModel.value;
    state.lineFilters.lb = "";
    state.selectedLine = null;
    state.useManualLine = false;
    populateLineFilters();
    resolveLineFromFilters();
    resetDesiredMainLine();
    renderAll();
  });
  el.lineLb.addEventListener("change", function() {
    state.lineFilters.lb = el.lineLb.value;
    state.selectedLine = null;
    state.useManualLine = false;
    resolveLineFromFilters();
    resetDesiredMainLine();
    renderAll();
    if (state.selectedLine) {
      trackSelectedLine(state.selectedLine, "exact_selector", "main_line");
      trackWizardCalculation("exact_line");
    }
  });

  el.manualLineToggle.addEventListener("click", function() {
    state.useManualLine = !state.useManualLine;
    if (state.useManualLine) state.selectedLine = null;
    el.manualLinePanel.classList.toggle("hidden", !state.useManualLine);
    updateManualLine();
    resetDesiredMainLine();
    renderAll();
    trackWizardEvent("wizard_manual_mode_changed", {
      page_type: "setup_wizard",
      entry_type: "line",
      enabled: state.useManualLine
    });
  });
  [el.manualLineType, el.manualLineLb, el.manualLineDiameter].forEach(function(input) {
    input.addEventListener("input", function() {
      unitInputValues.delete(input);
      state.useManualLine = true;
      state.selectedLine = null;
      el.manualLinePanel.classList.remove("hidden");
      updateManualLine();
      resetDesiredMainLine();
      renderAll();
    });
    input.addEventListener("change", function() {
      updateManualLine();
      resetDesiredMainLine();
      renderAll();
      if (state.manualLine) {
        trackSelectedLine(state.manualLine, "manual_entry", "main_line");
        trackWizardCalculation("manual_line");
      }
    });
  });

  document.querySelectorAll("[data-backing]").forEach(function(button) {
    button.addEventListener("click", function() {
      state.backingMode = button.dataset.backing;
      setActiveButtons("data-backing", state.backingMode);
      el.backingFields.classList.toggle("hidden", state.backingMode !== "yes");
      renderAll();
      trackWizardEvent("wizard_backing_mode_selected", Object.assign({
        page_type: "setup_wizard",
        backing_mode: state.backingMode
      }, reelEventParameters(getActiveReel())));
    });
  });
  el.backingBrand.addEventListener("change", function() {
    state.backingFilters.brand = el.backingBrand.value;
    state.backingFilters.model = "";
    state.backingFilters.lb = "";
    state.backingLine = null;
    state.useManualBacking = false;
    el.manualBackingPanel.classList.add("hidden");
    populateBackingFilters();
    resolveBackingFromFilters();
    renderAll();
  });
  el.backingModel.addEventListener("change", function() {
    state.backingFilters.model = el.backingModel.value;
    state.backingFilters.lb = "";
    state.backingLine = null;
    state.useManualBacking = false;
    el.manualBackingPanel.classList.add("hidden");
    populateBackingFilters();
    resolveBackingFromFilters();
    renderAll();
  });
  el.backingLb.addEventListener("change", function() {
    state.backingFilters.lb = el.backingLb.value;
    state.backingLine = null;
    state.useManualBacking = false;
    el.manualBackingPanel.classList.add("hidden");
    resolveBackingFromFilters();
    renderAll();
    if (state.backingLine) {
      trackSelectedLine(state.backingLine, "exact_selector", "backing");
      trackBackingCalculation("backing_line_selected");
    }
  });
  el.manualBackingToggle.addEventListener("click", function() {
    state.useManualBacking = !state.useManualBacking;
    if (state.useManualBacking) state.backingLine = null;
    el.manualBackingPanel.classList.toggle("hidden", !state.useManualBacking);
    updateManualBacking();
    renderAll();
    trackWizardEvent("wizard_manual_mode_changed", {
      page_type: "setup_wizard",
      entry_type: "backing",
      enabled: state.useManualBacking
    });
  });
  [el.manualBackingType, el.manualBackingLb, el.manualBackingDiameter].forEach(function(input) {
    input.addEventListener("input", function() {
      unitInputValues.delete(input);
      state.useManualBacking = true;
      state.backingLine = null;
      el.manualBackingPanel.classList.remove("hidden");
      updateManualBacking();
      renderAll();
    });
    input.addEventListener("change", function() {
      updateManualBacking();
      renderAll();
      if (state.manualBacking) {
        trackSelectedLine(state.manualBacking, "manual_entry", "backing");
        trackBackingCalculation("manual_backing");
      }
    });
  });
  el.mainLineYards.addEventListener("input", function() {
    var rawValue = el.mainLineYards.value.trim();
    if (rawValue === "") {
      state.desiredMainYards = null;
      renderAll();
      return;
    }
    var desiredDisplay = Number(rawValue);
    if (!Number.isFinite(desiredDisplay)) return;
    state.desiredMainYards = displayLengthToYards(desiredDisplay);
    el.mainLineSlider.value = String(clampSliderValue(desiredDisplay));
    renderAll();
  });
  el.mainLineYards.addEventListener("change", function() {
    if (!(Number(state.desiredMainYards) > 0)) {
      resetDesiredMainLine();
    }
    syncDesiredMainLineInputs();
    renderAll();
    trackBackingCalculation("main_line_length_changed");
  });
  el.mainLineSlider.addEventListener("input", function() {
    var desiredDisplay = Number(el.mainLineSlider.value);
    state.desiredMainYards = displayLengthToYards(desiredDisplay);
    el.mainLineYards.value = formatLengthInput(state.desiredMainYards);
    renderAll();
  });
}

async function loadData() {
  try {
    var conventionalController = new AbortController();
    var conventionalTimeout = setTimeout(function() { conventionalController.abort(); }, 5000);
    var conventionalRequest = fetch(DATA_PATHS.conventional, { signal: conventionalController.signal }).then(function(response) {
      if (!response.ok) throw new Error("Conventional catalog unavailable");
      return response.json();
    }).then(function(records) {
      if (!Array.isArray(records)) throw new Error("Invalid conventional catalog");
      return records.filter(function(reel) { return reel && reel.id && reelCategoryFor(reel) === "conventional"; });
    }).catch(function() {
      trackWizardEvent("reelcalc_data_error", { page_type: "setup_wizard", data_area: "conventional_catalog" }, { onceKey: "conventional-catalog" });
      return [];
    }).finally(function() { clearTimeout(conventionalTimeout); });
    var affiliateRequest = fetch(DATA_PATHS.reelAffiliates).then(function(response) {
      if (!response.ok) return null;
      return response.json();
    }).catch(function() {
      return null;
    });
    var responses = await Promise.all([
      fetch(DATA_PATHS.reels),
      fetch(DATA_PATHS.lines),
      fetch(DATA_PATHS.quality),
      affiliateRequest,
      conventionalRequest
    ]);
    responses.slice(0, 3).forEach(function(response) {
      if (!response.ok) throw new Error("Data request failed");
    });
    state.reels = await responses[0].json();
    var existingIds = new Set(state.reels.map(function(reel) { return reel.id; }));
    state.reels = state.reels.concat(responses[4].filter(function(reel) { return !existingIds.has(reel.id); }));
    state.lines = await responses[1].json();
    state.quality = await responses[2].json();
    state.affiliateData = responses[3] && responses[3].reels
      ? responses[3]
      : null;
    el.dataStatus.className = "data-pill";
    el.dataStatus.textContent = "Search " + formatCountBadge(state.reels.length) + " reels and " + formatCountBadge(state.lines.length) + " lines";
  } catch (error) {
    el.dataStatus.className = "data-pill error";
    el.dataStatus.textContent = "Data did not load. Run this from a local server.";
    trackWizardEvent("reelcalc_data_error", {
      page_type: "setup_wizard",
      data_area: "wizard_initial_load"
    }, { onceKey: "wizard-data-load" });
    console.error(error);
  }
}

function capacityPageReelReady(reel) {
  return !!(reel && !state.useManualReel && state.backingMode === "none" && window.ReelCalcCapacityPages?.enabled());
}

function renderAll() {
  if (isConventionalSelection()) {
    state.path = "exact";
    state.selectedSetup = null;
    state.recommendations = [];
  }
  var reel = getActiveReel();
  var line = getActiveMainLine();
  var reelReady = capacityPageReelReady(reel) || isReelReady(reel);
  var lineReady = reelReady && isLineReady(line);
  var reelStarted = reelReady || state.useManualReel;

  updateUnitLabels();
  updateManualToggleStates();
  el.pathPanel.classList.toggle("hidden", !reelStarted || isConventionalSelection());
  el.recommendPanel.classList.toggle("hidden", !reelStarted || state.path !== "recommend");
  el.exactPanel.classList.toggle("hidden", !reelStarted || state.path !== "exact");
  el.resultPanel.classList.toggle("hidden", !reelStarted);
  el.backingPanel.classList.toggle("hidden", !reelStarted);
  el.similarPanel.classList.toggle("hidden", !reelStarted);
  el.backingFields.classList.toggle("hidden", state.backingMode !== "yes" || !lineReady);
  setActiveButtons("data-unit", state.unitSystem);
  setActiveButtons("data-reel-category", state.reelCategory);
  setActiveButtons("data-path", state.path);
  setActiveButtons("data-backing", state.backingMode);
  renderConventionalControls();
  renderReelSummary();
  renderRecommendations();
  renderLineSummary();
  renderHollowCoreWarnings();
  if (window.ReelCalcSpool) {
    window.ReelCalcSpool.refresh(el.capacityResult,renderCapacityResult);
    window.ReelCalcSpool.refresh(el.backingResult,renderBackingResult);
  } else {
    renderCapacityResult();
    renderBackingResult();
  }
  renderSimilarLines();
  if (window.ReelCalcLineGuides) {
    window.ReelCalcLineGuides.showAfter(el.lineLb.closest("label"), state.path === "exact" && !state.useManualLine && state.lineSource === "manufacturer" ? state.selectedLine : null,
      { source: "setup_wizard", role: "main", reel: !state.useManualReel && reel ? reel.id : "" });
    window.ReelCalcLineGuides.showAfter(el.backingLb.closest("label"), state.backingMode === "yes" && !state.useManualBacking && state.backingSource === "manufacturer" ? state.backingLine : null,
      { source: "setup_wizard", role: "backing", reel: !state.useManualReel && reel ? reel.id : "" });
  }
}

function scrollToMainResultAfterRender() {
  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      var resultTarget = byId("reelcalc-main-result");
      if (!resultTarget) return;

      var header = document.querySelector("header") ||
        document.querySelector(".header") ||
        document.querySelector(".site-header") ||
        document.querySelector(".Header") ||
        document.querySelector("#header");
      var headerHeight = header ? header.getBoundingClientRect().height : 0;
      var isMobileViewport = window.matchMedia &&
        window.matchMedia("(max-width: 700px)").matches;
      var extraSpacing = isMobileViewport ? 96 : 20;
      var targetPosition = resultTarget.getBoundingClientRect().top +
        window.scrollY -
        headerHeight -
        extraSpacing;

      window.scrollTo({
        top: Math.max(targetPosition, 0),
        behavior: "smooth"
      });
    });
  });
}

function renderHollowCoreWarnings() {
  [
    { host: el.lineSummary, line: getActiveMainLine(), role: "main" },
    { host: el.backingLb.closest("label"), line: state.backingMode === "yes" ? getBackingLine() : null, role: "backing" }
  ].forEach(function(entry) {
    var id = "hollowCoreNotice-" + entry.role;
    var notice = byId(id);
    var message = window.ReelCalcCore.hollowCoreWarning(entry.line);
    if (!message) { if (notice) notice.remove(); return; }
    if (!notice) {
      notice = document.createElement("p");
      notice.id = id;
      notice.className = "empty-state warning-box";
      notice.dataset.hollowCoreWarning = entry.role;
      notice.setAttribute("role", "note");
      entry.host.after(notice);
    }
    notice.textContent = message;
  });
}

function setActiveButtons(dataName, value) {
  document.querySelectorAll("[" + dataName + "]").forEach(function(button) {
    button.classList.toggle("active", button.getAttribute(dataName) === value);
  });
}

function updateManualToggleStates() {
  updateManualToggle(el.manualReelToggle, state.useManualReel, "Enter reel manually");
  updateManualToggle(el.manualLineToggle, state.useManualLine, "Enter line manually");
  updateManualToggle(el.manualBackingToggle, state.useManualBacking, "Enter backing manually");
  el.manualReelPanel.classList.toggle("hidden", !state.useManualReel);
  el.manualLinePanel.classList.toggle("hidden", !state.useManualLine);
  el.manualBackingPanel.classList.toggle("hidden", !state.useManualBacking);
  setControlsDisabled(
    Array.from(document.querySelectorAll("[data-reel-category]")).concat([el.reelBrand, el.reelModel, el.reelSize]),
    state.useManualReel
  );
  setControlsDisabled([el.lineBrand, el.lineModel, el.lineLb], state.useManualLine);
  setControlsDisabled([el.backingBrand, el.backingModel, el.backingLb], state.useManualBacking);
}

function updateManualToggle(button, isActive, label) {
  button.classList.toggle("manual-active", isActive);
  button.setAttribute("aria-pressed", String(isActive));
  button.textContent = label + ": " + (isActive ? "On" : "Off");
}

function setControlsDisabled(controls, disabled) {
  controls.forEach(function(control) {
    if (!control) return;
    control.disabled = disabled;
    control.setAttribute("aria-disabled", String(disabled));
    var field = control.closest ? control.closest(".field") : null;
    if (field) field.classList.toggle("field-disabled", disabled);
  });
}

function switchUnitSystem(nextUnit) {
  if (!nextUnit || nextUnit === state.unitSystem) return;
  var previousUnit = state.unitSystem;
  if (!el.manualReelLb.value && !state.manualReelRatingModeChosen) {
    state.manualReelRatingMode = nextUnit === "metric" ? "diameter" : "strength";
  }
  convertDisplayedUnitInputs(previousUnit, nextUnit);
  state.unitSystem = nextUnit;
  updateManualReel();
  updateManualLine();
  updateManualBacking();
  populateLineFilters();
  populateBackingFilters();
  renderAll();
  trackWizardEvent("wizard_unit_changed", {
    page_type: "setup_wizard",
    unit_system: state.unitSystem
  });
}

function convertDisplayedUnitInputs(fromUnit, toUnit) {
  convertInputValue(el.manualReelYards, "length", toUnit, 0);
  convertInputValue(el.manualReelLb, state.manualReelRatingMode, toUnit,
    state.manualReelRatingMode === "diameter" ? (toUnit === "metric" ? 3 : 6) : (toUnit === "metric" ? 1 : 0));
  convertInputValue(el.manualLineLb, "strength", toUnit, toUnit === "metric" ? 1 : 0);
  convertInputValue(el.manualLineDiameter, "diameter", toUnit, toUnit === "metric" ? 3 : 4);
  convertInputValue(el.manualBackingLb, "strength", toUnit, toUnit === "metric" ? 1 : 0);
  convertInputValue(el.manualBackingDiameter, "diameter", toUnit, toUnit === "metric" ? 3 : 4);
  // The desired length already has its own full-precision value in state.
  convertInputValue(el.mainLineYards, "length", toUnit, 0);
}

function readUnitInput(input, quantity) {
  if (!input || input.value === "") {
    if (input) unitInputValues.delete(input);
    return 0;
  }
  var saved = unitInputValues.get(input);
  if (saved && saved.quantity === quantity && saved.unit === state.unitSystem && saved.display === input.value) {
    return saved.canonical;
  }
  var value = Number(input.value);
  var canonical = quantity === "diameter" ? displayDiameterToInches(value) :
    quantity === "strength" ? displayStrengthToLb(value) : displayLengthToYards(value);
  unitInputValues.set(input, { quantity: quantity, canonical: canonical,
    unit: state.unitSystem, display: input.value, originalUnit: state.unitSystem, originalDisplay: input.value });
  return canonical;
}

function convertInputValue(input, quantity, toUnit, digits) {
  if (!input || input.value === "") return;
  // Display rounding must never become the next calculation's input.
  var value = readUnitInput(input, quantity);
  if (!Number.isFinite(value)) return;
  var saved = unitInputValues.get(input);
  var displayed = toUnit === "standard" ? value : quantity === "diameter" ? value * MM_PER_INCH :
    quantity === "strength" ? value / LB_PER_KG : value / YARDS_PER_METER;
  input.value = saved.originalUnit === toUnit ? saved.originalDisplay : formatInputNumber(displayed, digits);
  if (displayed > 0 && Number(input.value) === 0) input.value = formatInputNumber(displayed, 8);
  saved.unit = toUnit;
  saved.display = input.value;
}

function convertLengthDisplay(value, fromUnit, toUnit) {
  if (fromUnit === toUnit) return value;
  return toUnit === "metric" ? value / YARDS_PER_METER : value * YARDS_PER_METER;
}

function convertStrengthDisplay(value, fromUnit, toUnit) {
  if (fromUnit === toUnit) return value;
  return toUnit === "metric" ? value / LB_PER_KG : value * LB_PER_KG;
}

function convertDiameterDisplay(value, fromUnit, toUnit) {
  if (fromUnit === toUnit) return value;
  return toUnit === "metric" ? value * MM_PER_INCH : value / MM_PER_INCH;
}

function updateUnitLabels() {
  var metric = isMetric();
  var reelDiameter = state.manualReelRatingMode === "diameter";
  if (el.manualReelRatingMode) el.manualReelRatingMode.value = state.manualReelRatingMode;
  el.manualReelCapacityLabel.textContent = metric ? "Rated capacity meters" : "Rated capacity yards";
  el.manualReelStrengthLabel.textContent = reelDiameter ? (metric ? "Rated line diameter mm" : "Rated line diameter in") : (metric ? "Rated line kg test" : "Rated line lb test");
  el.lineLbLabel.textContent = metric ? "Kg test" : "Lb test";
  el.manualLineStrengthLabel.textContent = metric ? "Line kg test" : "Line lb test";
  el.manualLineDiameterLabel.textContent = metric ? "Diameter mm" : "Diameter in";
  el.backingLbLabel.textContent = metric ? "Kg test" : "Lb test";
  el.manualBackingStrengthLabel.textContent = metric ? "Backing kg test" : "Backing lb test";
  el.manualBackingDiameterLabel.textContent = metric ? "Backing diameter mm" : "Backing diameter in";
  el.mainLineYardsLabel.textContent = metric ? "Desired main line meters" : "Desired main line yards";
  el.mainLineSlider.setAttribute("aria-label", metric ? "Desired main line meters" : "Desired main line yards");
  el.manualReelYards.placeholder = metric ? "150" : "165";
  el.manualReelLb.placeholder = reelDiameter ? (metric ? "0.305" : "0.012") : (metric ? "4.5" : "10");
  el.manualLineLb.placeholder = metric ? "6.8" : "15";
  el.manualLineDiameter.placeholder = metric ? "0.229" : "0.009";
  el.manualBackingDiameter.placeholder = metric ? "0.305" : "0.012";
  el.manualReelLb.min = reelDiameter ? (metric ? "0.001" : "0.000001") : (metric ? "0.1" : "1");
  el.manualReelLb.step = reelDiameter ? (metric ? "0.001" : "0.000001") : (metric ? "0.1" : "1");
  el.manualLineLb.step = metric ? "0.1" : "1";
  el.manualBackingLb.step = metric ? "0.1" : "1";
  el.manualLineDiameter.step = metric ? "0.001" : "0.0001";
  el.manualBackingDiameter.step = metric ? "0.001" : "0.0001";
}

function uniqueSorted(values) {
  return Array.from(new Set(values.filter(function(value) {
    return value !== null && value !== undefined && String(value).trim() !== "";
  }).map(String))).sort(function(a, b) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  });
}

function fillSelect(select, options, placeholder, selectedValue, formatOption) {
  var safeValue = selectedValue === undefined || selectedValue === null ? "" : String(selectedValue);
  select.innerHTML = "";
  var placeholderOption = document.createElement("option");
  placeholderOption.value = "";
  placeholderOption.textContent = placeholder;
  select.appendChild(placeholderOption);
  options.forEach(function(optionValue) {
    var option = document.createElement("option");
    option.value = String(optionValue);
    option.textContent = formatOption ? formatOption(optionValue) : String(optionValue);
    select.appendChild(option);
  });
  select.value = options.map(String).includes(safeValue) ? safeValue : "";
}

function populateReelFilters() {
  var brand = state.reelFilters.brand;
  var model = state.reelFilters.model;
  var size = state.reelFilters.size;
  var categoryPool = state.reels.filter(function(reel) {
    return reelCategoryFor(reel) === state.reelCategory;
  });
  var brands = uniqueSorted(categoryPool.map(function(reel) { return reel.brand; }));
  var modelPool = categoryPool.filter(function(reel) {
    return !brand || reel.brand === brand;
  });
  var models = uniqueSorted(modelPool.map(function(reel) { return reel.model; }));
  var sizePool = modelPool.filter(function(reel) {
    return !model || reel.model === model;
  });
  fillSelect(el.reelBrand, brands, "Select brand", brand);
  fillSelect(el.reelModel, models, "Select model", model, function(modelName) {
    if (!brand) return modelName;
    return formatReelModelOption(modelName, modelPool);
  });
  if (brand && model) {
    var exactReels = sizePool.slice().sort(function(a, b) {
      var sizeCompare = String(a.size_label || a.size_class || "").localeCompare(
        String(b.size_label || b.size_class || ""),
        undefined,
        { numeric: true, sensitivity: "base" }
      );
      if (sizeCompare) return sizeCompare;
      return String(a.sku || a.id).localeCompare(String(b.sku || b.id), undefined, { numeric: true, sensitivity: "base" });
    });
    fillSelect(el.reelSize, exactReels.map(function(reel) { return reel.id; }), "Select exact size", size, function(reelId) {
      var reel = exactReels.find(function(item) { return item.id === reelId; });
      return formatExactReelOption(reel, exactReels);
    });
  } else {
    var sizes = uniqueSorted(sizePool.map(function(reel) { return reel.size_label || reel.size_class; }));
    fillSelect(el.reelSize, sizes, "Select size", size, function(sizeLabel) {
      return formatReelSizeOption(sizeLabel, sizePool);
    });
  }
}

function formatReelModelOption(modelName, modelPool) {
  var reels = modelPool.filter(function(reel) {
    return reel.model === modelName;
  });
  if (!reels.length) return modelName;

  var missingCount = reels.filter(function(reel) {
    return !isReelReady(reel);
  }).length;
  if (!missingCount) return modelName;
  if (missingCount === reels.length) return modelName + " - manual capacity needed";
  return modelName + " - some sizes need manual capacity";
}

function formatReelSizeOption(sizeLabel, sizePool) {
  var reels = sizePool.filter(function(reel) {
    return (reel.size_label || reel.size_class) === sizeLabel;
  });
  if (!reels.length) return sizeLabel;
  return reels.some(function(reel) { return !isReelReady(reel); })
    ? sizeLabel + " - manual capacity needed"
    : sizeLabel;
}

function formatExactReelOption(reel, exactReels) {
  if (!reel) return "Unknown reel variant";
  var sizeLabel = reel.size_label || reel.size_class || reel.sku || "Unknown size";
  var sameSize = exactReels.filter(function(item) {
    return (item.size_label || item.size_class) === sizeLabel;
  });
  var label = sizeLabel;
  if (sameSize.length > 1) {
    label += " - " + (reel.sku || reel.id);
    if (reel.gear_ratio) label += " - " + reel.gear_ratio;
  }
  if (reel.finish_skus) label += " - " + Object.values(reel.finish_skus).join(" / ");
  if (!isReelReady(reel)) label += " - manual capacity needed";
  return label;
}

function resolveReelFromFilters() {
  var exactMatch = state.reels.find(function(reel) {
    return reel.id === state.reelFilters.size && reelCategoryFor(reel) === state.reelCategory;
  });
  if (exactMatch && exactMatch.brand === state.reelFilters.brand && exactMatch.model === state.reelFilters.model) {
    selectReel(exactMatch, false);
    return;
  }
  var matches = state.reels.filter(function(reel) {
    var reelSize = reel.size_label || reel.size_class;
    return reelCategoryFor(reel) === state.reelCategory &&
      (!state.reelFilters.brand || reel.brand === state.reelFilters.brand) &&
      (!state.reelFilters.model || reel.model === state.reelFilters.model) &&
      (!state.reelFilters.size || reelSize === state.reelFilters.size);
  });
  if (state.reelFilters.brand && state.reelFilters.model && state.reelFilters.size && matches.length) {
    selectReel(matches[0], false);
  } else if (matches.length === 1 && state.reelFilters.brand && state.reelFilters.model) {
    selectReel(matches[0], false);
  }
}

function selectReel(reel, updateSearch) {
  setReelCategory(reelCategoryFor(reel));
  state.selectedReel = reel;
  state.handleGear = "";
  if (el.handleGear) el.handleGear.value = "";
  state.useManualReel = false;
  state.manualReel = null;
  state.reelFilters.brand = reel.brand || "";
  state.reelFilters.model = reel.model || "";
  state.reelFilters.size = reel.id || "";
  populateReelFilters();
  if (!isReelReady(reel) && !window.ReelCalcCapacityPages?.enabled()) {
    state.useManualReel = true;
    el.manualReelPanel.classList.remove("hidden");
  } else {
    el.manualReelPanel.classList.add("hidden");
  }
}

function reelCategoryFor(reel) {
  if (/conventional|overhead/i.test(String(reel && (reel.reel_type || reel.reel_category) || ""))) return "conventional";
  return /baitcast|casting/.test(String(reel && reel.reel_type || "").toLowerCase())
    ? "baitcasting"
    : "spinning";
}

function isConventionalSelection() {
  return state.reelCategory === "conventional" || reelCategoryFor(getActiveReel()) === "conventional";
}

function setReelCategory(category) {
  if (category === state.reelCategory) return;
  var wasConventional = state.reelCategory === "conventional";
  if (category === "conventional") {
    state.previousPath = state.path;
    state.path = "exact";
    state.backingLine = null;
    state.backingFilters = { brand: "", model: "", lb: "" };
    state.useManualBacking = false;
    state.manualBacking = null;
    state.desiredMainYards = null;
    if (el.manualBackingLb) el.manualBackingLb.value = "";
    if (el.manualBackingDiameter) el.manualBackingDiameter.value = "";
  } else if (wasConventional) {
    state.path = state.previousPath || "recommend";
    if (el.manualBackingLb && !el.manualBackingLb.value) el.manualBackingLb.value = formatInputNumber(isMetric() ? DEFAULT_BACKING.lb / LB_PER_KG : DEFAULT_BACKING.lb, isMetric() ? 1 : 0);
    if (el.manualBackingDiameter && !el.manualBackingDiameter.value) el.manualBackingDiameter.value = formatInputNumber(isMetric() ? DEFAULT_BACKING.dia_in * MM_PER_INCH : DEFAULT_BACKING.dia_in, isMetric() ? 3 : 4);
  }
  state.reelCategory = category;
  state.handleGear = "";
  state.selectedSetup = null;
  state.recommendations = [];
  if (el.backingBrand) populateBackingFilters();
}

function renderConventionalControls() {
  var conventional = isConventionalSelection();
  var reel = getActiveReel();
  var line = getActiveMainLine();
  var topshot = conventional && line && /mono/i.test(line.type || "");
  var braidOnly = reel?.main_line_restriction === "PE braid only";
  if (el.conventionalBackingNote) el.conventionalBackingNote.classList.toggle("hidden", !conventional || braidOnly);
  var title = byId("backingTitle");
  if (title) title.textContent = conventional && !braidOnly ? "Backing and Topshot" : "Want to Use Backing?";
  if (topshot) el.mainLineYardsLabel.textContent = "Desired monofilament topshot " + lengthUnitLong();
  var twoSpeed = conventional && isTwoSpeedReel(reel);
  var verifiedGears = twoSpeed && reel.retrieve_by_gear_verification_status === "verified" &&
    Object.values(reel.retrieve_by_gear || {}).some(function(value) { return Number(value) > 0; });
  if (el.handleGearField) el.handleGearField.classList.toggle("hidden", !verifiedGears || state.useManualReel);
  if (el.handleGear && !twoSpeed) el.handleGear.value = "";
}

function applyReelPreloadFromUrl() {
  var requested = new URLSearchParams(window.location.search).get("reel");
  if (!requested) return null;

  var normalizedRequested = normalizeSearch(requested);
  var reel = state.reels.find(function(item) {
    return item.id === requested;
  }) || state.reels.find(function(item) {
    return normalizeSearch(item.id) === normalizedRequested ||
      normalizeSearch(item.sku) === normalizedRequested;
  }) || state.reels.find(function(item) {
    return Array.isArray(item.sku_aliases) && item.sku_aliases.some(function(alias) {
      return normalizeSearch(alias) === normalizedRequested;
    });
  });

  if (reel) {
    selectReel(reel, false);
    resetDesiredMainLine();
    return reel;
  }
  trackWizardEvent("wizard_reel_not_found", {
    page_type: "setup_wizard",
    selection_source: "url_preload"
  });
  return null;
}

function applyLinePreloadFromUrl() {
  var params = new URLSearchParams(window.location.search);
  if (params.get("lineSource") && params.get("lineSource") !== "manufacturer" ||
      String(params.get("line") || params.get("mainLine") || "").startsWith("line-laboratory:")) {
    state.path = "exact";
    setActiveButtons("data-path", state.path);
    return null;
  }
  var requested = params.get("line") || params.get("mainLine");
  if (!requested) return null;
  var line = state.lines.find(function(item) { return item.id === requested; });
  var requestedLb = params.get("lb");
  var strengthMatches = requestedLb === null || requestedLb === "" ||
    (Number.isFinite(Number(requestedLb)) && Number(requestedLb) > 0 &&
      Math.abs(Number(line && line.lb) - Number(requestedLb)) < 0.001);
  if (!line || !isLineReady(line) || !strengthMatches) {
    trackWizardEvent("wizard_line_not_found", {
      page_type: "setup_wizard", selection_source: "url_preload"
    });
    return null;
  }
  state.path = "exact";
  setActiveButtons("data-path", state.path);
  selectLine(line, false);
  var requestedMainYards = Number(params.get("mainYards"));
  if (Number.isFinite(requestedMainYards) && requestedMainYards > 0 && requestedMainYards <= 100000) {
    state.desiredMainYards = requestedMainYards;
  } else {
    resetDesiredMainLine();
  }
  return line;
}

function populateLineFilters() {
  var brand = state.lineFilters.brand;
  var model = state.lineFilters.model;
  var lb = state.lineFilters.lb;
  var brands = uniqueSorted(state.lines.map(function(line) { return line.brand; }));
  var modelPool = state.lines.filter(function(line) {
    return !brand || line.brand === brand;
  });
  var models = uniqueSorted(modelPool.map(function(line) { return line.model; }));
  var lbPool = modelPool.filter(function(line) {
    return !model || line.model === model;
  });
  var lbs = uniqueSorted(lbPool.map(function(line) { return line.lb; }));
  fillSelect(el.lineBrand, brands, "Select line brand", brand);
  fillSelect(el.lineModel, models, "Select line model", model);
  fillSelect(el.lineLb, lbs, isMetric() ? "Select kg test" : "Select lb test", lb, formatStrength);
}

function resolveLineFromFilters() {
  var matches = state.lines.filter(function(line) {
    return (!state.lineFilters.brand || line.brand === state.lineFilters.brand) &&
      (!state.lineFilters.model || line.model === state.lineFilters.model) &&
      (!state.lineFilters.lb || String(line.lb) === String(state.lineFilters.lb));
  });
  if (state.lineFilters.brand && state.lineFilters.model && state.lineFilters.lb && matches.length) {
    selectLine(matches[0], false);
  } else if (matches.length === 1 && state.lineFilters.brand && state.lineFilters.model) {
    selectLine(matches[0], false);
  }
}

async function initializeLineSources() {
  var sources = window.ReelCalcLineSources;
  if (!sources) {
    var incoming = new URLSearchParams(location.search);
    ["main", "backing"].forEach(function(role) {
      var source = incoming.get(role === "main" ? "lineSource" : "backingLineSource");
      var id = incoming.get(role === "main" ? "line" : "backingLine") || incoming.get(role === "main" ? "mainLine" : "backingLine");
      if ((source && source !== "manufacturer") || String(id || "").startsWith("line-laboratory:")) {
        if (role === "main") { state.lineSource = "unavailable"; state.selectedLine = null; }
        else { state.backingSource = "unavailable"; state.backingLine = null; }
        var notice = document.createElement("p");
        notice.textContent = "The laboratory selection could not load. Refresh this page, or remove the laboratory selection from the link to use manufacturer specifications.";
        (role === "main" ? el.exactPanel : el.backingFields).prepend(notice);
      }
    });
    return;
  }
  var catalog = await sources.load(state.lines);
  var requestedMain = sources.selection(location.search, "main");
  var requestedBacking = sources.selection(location.search, "backing");
  if (requestedMain.source !== "manufacturer" || requestedBacking.source !== "manufacturer") {
    var params = new URLSearchParams(location.search);
    state.backingMode = params.get("mode") === "capacity" ? "none" : requestedBacking.explicit || params.get("mode") === "backing" ? "yes" : "none";
    var yards = Number(params.get("mainYards"));
    if (Number.isFinite(yards) && yards > 0 && yards <= 100000) state.desiredMainYards = yards;
    if (requestedBacking.source === "manufacturer" && requestedBacking.id) {
      var backing = catalog.resolve("manufacturer", requestedBacking.id);
      if (backing) selectBackingLine(backing);
    }
  }
  ["main", "backing"].forEach(function(role) {
    var backing = role === "backing";
    var panel = backing ? el.backingFields : el.exactPanel;
    var grid = panel.querySelector(".form-grid");
    var parent = document.createElement("div");
    grid.before(parent);
    var manualPanel = backing ? el.manualBackingPanel : el.manualLinePanel;
    var toggle = backing ? el.manualBackingToggle : el.manualLineToggle;
    state[role + "SourcePicker"] = sources.mountPicker({
      catalog: catalog, parent: parent, role: role, selection: sources.selection(location.search, role),
      manufacturerFields: [grid, toggle.parentElement, manualPanel],
      onSourceChange: function(source) {
        if (backing) {
          state.backingSource = source; state.backingLine = null;
          state.useManualBacking = false; state.manualBacking = null;
          state.backingFilters = { brand: "", model: "", lb: "" };
          populateBackingFilters();
        } else {
          state.lineSource = source; state.selectedLine = null; state.selectedSetup = null;
          state.useManualLine = false; state.manualLine = null;
          state.lineFilters = { brand: "", model: "", lb: "" };
          state.path = "exact"; setActiveButtons("data-path", "exact");
          populateLineFilters();
        }
        manualPanel.classList.add("hidden");
        toggle.setAttribute("aria-pressed", "false");
        toggle.textContent = backing ? "Enter backing manually: Off" : "Enter line manually: Off";
        renderAll();
      },
      onSelect: function(line) {
        if (backing) state.backingLine = line;
        else state.selectedLine = line;
        renderAll();
        if (isConventionalSelection() && state.lineSourcesInitialized && line) {
          trackSelectedLine(line, "laboratory_selector", backing ? "backing" : "main_line");
          if (backing) trackBackingCalculation("laboratory_selector");
          else trackWizardCalculation("laboratory_selector");
        }
      }
    });
  });
  if (catalog.available) {
    var browse = document.createElement("button");
    browse.type = "button"; browse.className = "secondary-button";
    browse.textContent = "Search Line Laboratory tested lines";
    document.querySelector('[data-path="exact"]').parentElement.after(browse);
    browse.addEventListener("click", function() {
      state.mainSourcePicker.setSelection({ source: sources.SOURCE, id: "" });
      state.mainSourcePicker.element.querySelector('input[type="search"]').focus();
    });
  }
}

function selectLine(line, updateSearch) {
  if (state.lineSource !== "manufacturer" && state.mainSourcePicker) state.mainSourcePicker.reset();
  state.selectedLine = line;
  state.selectedSetup = null;
  state.useManualLine = false;
  state.manualLine = null;
  state.lineFilters.brand = line.brand || "";
  state.lineFilters.model = line.model || "";
  state.lineFilters.lb = String(line.lb || "");
  el.manualLinePanel.classList.add("hidden");
  populateLineFilters();
}

function isBackingLineOption(line) {
  var type = String(line.type || "").toLowerCase();
  return Number(line.dia_in) > 0 && (type.includes("braid") || type.includes("mono"));
}

function populateBackingFilters() {
  var brand = state.backingFilters.brand;
  var model = state.backingFilters.model;
  var lb = state.backingFilters.lb;
  var backingPool = state.lines.filter(isBackingLineOption);
  var brands = uniqueSorted(backingPool.map(function(line) { return line.brand; }));
  var modelPool = backingPool.filter(function(line) {
    return !brand || line.brand === brand;
  });
  var models = uniqueSorted(modelPool.map(function(line) { return line.model; }));
  var lbPool = modelPool.filter(function(line) {
    return !model || line.model === model;
  });
  var lbs = uniqueSorted(lbPool.map(function(line) { return line.lb; }));
  fillSelect(el.backingBrand, brands, "Select backing brand", brand);
  fillSelect(el.backingModel, models, "Select backing model", model);
  fillSelect(el.backingLb, lbs, isMetric() ? "Select kg test" : "Select lb test", lb, formatStrength);
}

function resolveBackingFromFilters() {
  var matches = state.lines.filter(function(line) {
    return isBackingLineOption(line) &&
      (!state.backingFilters.brand || line.brand === state.backingFilters.brand) &&
      (!state.backingFilters.model || line.model === state.backingFilters.model) &&
      (!state.backingFilters.lb || String(line.lb) === String(state.backingFilters.lb));
  });
  if (state.backingFilters.brand && state.backingFilters.model && state.backingFilters.lb && matches.length) {
    selectBackingLine(matches[0]);
  } else if (matches.length === 1 && state.backingFilters.brand && state.backingFilters.model) {
    selectBackingLine(matches[0]);
  }
}

function selectBackingLine(line) {
  if (state.backingSource !== "manufacturer" && state.backingSourcePicker) state.backingSourcePicker.reset();
  state.backingLine = line;
  state.useManualBacking = false;
  state.manualBacking = null;
  state.backingFilters.brand = line.brand || "";
  state.backingFilters.model = line.model || "";
  state.backingFilters.lb = String(line.lb || "");
  el.manualBackingPanel.classList.add("hidden");
  populateBackingFilters();
}

function updateManualReel() {
  var yards = readUnitInput(el.manualReelYards, "length");
  var lb;
  var diameter;
  var entryMode = state.manualReelRatingMode === "diameter" ? "metric-diameter" : "standard-strength";
  if (entryMode === "metric-diameter") {
    diameter = readUnitInput(el.manualReelLb, "diameter");
    lb = estimateMonoLbFromDiameter(diameter);
  } else {
    lb = readUnitInput(el.manualReelLb, "strength");
    diameter = monoDiameter(lb);
  }
  if (yards > 0 && lb > 0 && diameter > 0) {
    state.manualReel = {
      id: "manual-reel",
      reel_type: state.reelCategory,
      brand: "Manual",
      model: "Manual reel entry",
      sku: "",
      size_label: "",
      size_class: "",
      capacity_yards: yards,
      rated_line_lb: lb,
      rated_line_diameter_in: diameter,
      manual_reel_entry_mode: entryMode,
      capacity_note: formatManualReelCapacityNote(yards, lb, diameter, entryMode),
      capacity_status: "ready",
      data_warnings: [],
      source_url: "",
      search_text: "manual reel"
    };
  } else {
    state.manualReel = null;
  }
}

function updateManualLine() {
  var type = el.manualLineType.value;
  var lb = readUnitInput(el.manualLineLb, "strength");
  var diameter = readUnitInput(el.manualLineDiameter, "diameter");
  if (type && lb > 0 && diameter > 0) {
    state.manualLine = {
      id: "manual-line",
      brand: "Manual",
      model: "Manual line entry",
      type: type,
      lb: lb,
      dia_in: diameter,
      dia_mm: Number((diameter * MM_PER_INCH).toFixed(3)),
      source_note: "Manual entry"
    };
  } else {
    state.manualLine = null;
  }
}

function updateManualBacking() {
  var type = el.manualBackingType.value;
  var lb = readUnitInput(el.manualBackingLb, "strength");
  var diameter = readUnitInput(el.manualBackingDiameter, "diameter");
  if (type && lb > 0 && diameter > 0) {
    state.manualBacking = {
      id: "manual-backing",
      brand: "Manual",
      model: "Manual backing entry",
      type: type,
      lb: lb,
      dia_in: diameter,
      dia_mm: Number((diameter * MM_PER_INCH).toFixed(3))
    };
  } else {
    state.manualBacking = null;
  }
}

function getActiveReel() {
  if (state.useManualReel) return state.manualReel;
  return state.selectedReel;
}

function getActiveMainLine() {
  var line = state.path === "recommend" && !isConventionalSelection() ? (state.selectedSetup ? state.selectedSetup.line : null) :
    state.useManualLine ? state.manualLine : state.selectedLine;
  return incompatibleMainLine(getActiveReel(), line) ? null : line;
}

function incompatibleMainLine(reel, line) {
  return reel?.main_line_restriction === "PE braid only" && line && !/braid/i.test(line.type);
}

function getBackingLine() {
  if (isConventionalSelection()) return state.useManualBacking ? state.manualBacking : state.backingLine;
  var line = state.backingSource !== "manufacturer" ? state.backingLine :
    state.useManualBacking && state.manualBacking ? state.manualBacking : state.backingLine || DEFAULT_BACKING;
  return line;
}

function getVisibleReelWarnings(values) {
  if (!Array.isArray(values)) return [];
  return values.map(function(value) {
    return String(value || "")
      .replace(/source\/spec should be verified before public use\.?/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  }).filter(Boolean);
}

function formatPublishedBraidNote(reel) {
  var options = publishedBraidCapacityOptions(reel);
  if (!options.length) return String(reel && reel.braid_capacity_note || "");
  return options.map(function(option) {
    return formatNumber(option.lb, 0) + " lb / " + formatNumber(option.yards, 0) + " yd";
  }).join(", ");
}

function renderReelSummary() {
  var reel = getActiveReel();
  if (state.useManualReel && !state.manualReel) {
    el.reelSummary.className = "summary-strip selected-card warning-box";
    el.reelSummary.classList.remove("hidden");
    var selectedText = isMetric()
      ? "Manual reel entry is active. Enter rated capacity meters and rated line diameter in mm to calculate."
      : "Manual reel entry is active. Enter rated capacity yards and rated line lb test to calculate.";
    if (state.selectedReel) {
      selectedText = isReelReady(state.selectedReel)
        ? "Manual reel entry is active. Use the manual fields above to enter a printed reel capacity."
        : "This reel is missing required capacity data in the source file. Use the manual fields above to enter the printed reel capacity and calculate.";
    }
    el.reelSummary.textContent = selectedText;
    return;
  }
  if (!reel) {
    el.reelSummary.className = "summary-strip hidden";
    el.reelSummary.innerHTML = "";
    return;
  }
  var warnings = getVisibleReelWarnings(reel.data_warnings);
  var ready = isReelReady(reel);
  var html = "<div class=\"selected-card-head\">";
  html += "<div><span class=\"eyebrow\">Your reel</span><strong>" + escapeHtml(formatReelShort(reel)) + "</strong></div>";
  html += "</div>";
  html += "<div class=\"selected-card-grid\">";
  if (window.ReelCalcCapacityPages?.enabled() && state.backingMode === 'none' && !state.useManualReel) {
    var monoNote = reel.capacity_reference_type === 'braid' ? '' : reel.capacity_note;
    html += '<div><span>Published mono capacity</span><strong>' + escapeHtml(monoNote || 'Not listed') + '</strong></div>';
    if (reel.braid_capacity_note) html += '<div><span>Published braid capacity</span><strong>' + escapeHtml(formatPublishedBraidNote(reel)) + '</strong></div>';
  } else if (ready) {
    var manufacturerBasis = typeof window.ReelCalcCore.manufacturerDiameterBasis === "function"
      ? window.ReelCalcCore.manufacturerDiameterBasis(reel, getActiveMainLine()) : null;
    if (manufacturerBasis) {
      var original = manufacturerBasis.anchor.original;
      html += "<div><span>Verified " + (manufacturerBasis.material === "braid" ? "braid" : "mono/nylon") + " reference used</span><strong>" +
        escapeHtml(original.diameter.value + " " + original.diameter.unit + " / " + original.capacity.value + " " + original.capacity.unit) + "</strong></div>";
    } else {
      var hasVerifiedRating = (reel.manufacturer_capacity_ratings || []).some(function(rating) { return rating.calculation_eligible; });
      html += "<div><span>" + (hasVerifiedRating ? "Fallback rating" : "Rating used") + "</span><strong>" + formatReelRating(reel) + "</strong></div>";
      var diameterLabel = reel.capacity_reference_type === "braid"
          ? (reel.reference_from_printed_diameter === true ? "Printed braid diameter" : "Estimated braid diameter")
        : reel.id === "manual-reel" && reel.manual_reel_entry_mode !== "metric-diameter"
          ? "Estimated mono diameter"
          : reel.reference_diameter_provenance === "estimated" ? "Estimated mono diameter" : "Rated diameter";
      html += "<div><span>" + diameterLabel + "</span><strong>" + formatDiameterWithUnit(reel.rated_line_diameter_in) + "</strong></div>";
    }
    var capacityNote = reel.id === "manual-reel" ? formatManualReelCapacityNote(reel.capacity_yards, reel.rated_line_lb, reel.rated_line_diameter_in, reel.manual_reel_entry_mode) : reel.capacity_note;
    if (capacityNote) html += "<div><span>Printed capacity</span><strong>" + escapeHtml(capacityNote) + "</strong></div>";
    if (reel.braid_capacity_note) html += "<div><span>Braid capacity</span><strong>" + escapeHtml(formatPublishedBraidNote(reel)) + "</strong></div>";
  } else {
    html += "<div class=\"tiny-note\">This reel is missing required capacity data. Manual entry is required.</div>";
  }
  html += "</div>";
  if (warnings.length) html += "<div class=\"tiny-note\">Data note: " + escapeHtml(warnings.join(" ")) + "</div>";
  if (reel.main_line_restriction === "PE braid only") html += '<p class="tiny-note">Shimano specifies PE braid only. Choose braid for your main line.</p>';
  if (reel.finish_skus) html += '<p class="tiny-note">' + escapeHtml(Object.entries(reel.finish_skus).map(function(pair) { return pair.join(" "); }).join(" / ")) + '</p>';
  html += reelAffiliateHtml(reel);
  el.reelSummary.className = ready ? "summary-strip selected-card" : "summary-strip selected-card warning-box";
  el.reelSummary.classList.remove("hidden");
  el.reelSummary.innerHTML = html;
}

function reelAffiliateHtml(reel) {
  if (state.useManualReel || !reel || !reel.id) return "";
  var offer = resolvePreferredReelAffiliate(reel.id);
  if (!offer) return "";

  var html = "<div class=\"reel-affiliate-row\">";
  html += "<a class=\"reel-affiliate-button\" href=\"" + escapeHtml(offer.url) + "\" target=\"_blank\" rel=\"sponsored nofollow noopener\" data-reel-affiliate-link data-reel-id=\"" + escapeHtml(reel.id) + "\" data-retailer=\"" + escapeHtml(offer.retailerId) + "\" data-match-type=\"" + escapeHtml(offer.matchType) + "\">" + escapeHtml(offer.label) + "</a>";
  html += "<span class=\"reel-affiliate-disclosure\">" + escapeHtml(offer.disclosure) + "</span>";
  html += "</div>";
  return html;
}

function isAllowedRetailerUrl(value, retailer) {
  try {
    var url = new URL(String(value || ""));
    var host = url.hostname.toLowerCase();
    var allowedHosts = Array.isArray(retailer && retailer.allowedHosts)
      ? retailer.allowedHosts
      : [];
    var allowed = allowedHosts.some(function(allowedHost) {
      var expected = String(allowedHost || "").toLowerCase();
      return expected && (host === expected || host.endsWith("." + expected));
    });
    return url.protocol === "https:" && allowed ? url.href : "";
  } catch (error) {
    return "";
  }
}

function resolvePreferredReelAffiliate(reelId) {
  var data = state.affiliateData;
  var mapping = data && data.reels ? data.reels[reelId] : null;
  var priority = data && Array.isArray(data.retailerPriority)
    ? data.retailerPriority
    : [];
  if (!mapping) return null;

  for (var index = 0; index < priority.length; index += 1) {
    var retailerId = priority[index];
    var retailer = data.retailers && data.retailers[retailerId];
    var offer = mapping.offers && mapping.offers[retailerId]
      ? mapping.offers[retailerId].reel
      : null;
    var url = isAllowedRetailerUrl(offer && offer.url, retailer);
    if (!retailer || !offer || !url) continue;
    var isSearch = offer.matchType === "search";
    return {
      retailerId: retailerId,
      url: url,
      matchType: isSearch ? "search" : "exact",
      label: offer.label || (isSearch ? retailer.searchLabel : retailer.directLabel) ||
        "Check Current Price at " + (retailer.name || retailerId),
      disclosure: [data.genericDisclosure, retailer.disclosure].filter(Boolean).join(" ")
    };
  }
  return null;
}

function trackWizardEvent(name, parameters, options) {
  if (isConventionalSelection()) {
    parameters = Object.assign({ reel_category: "conventional" }, parameters);
    // Preserve selected identities within GA4's parameter budget.
    delete parameters.reel_size_class;
    delete parameters.recommendation_rank;
    delete parameters.recommendation_type;
    Object.keys(parameters).forEach(function(key) {
      if (parameters[key] === "" || parameters[key] == null) delete parameters[key];
    });
  }
  if (window.ReelCalcAnalytics && typeof window.ReelCalcAnalytics.track === "function") {
    window.ReelCalcAnalytics.track(name, parameters || {}, options || {});
    return;
  }
  window.ReelCalcAnalyticsQueue = window.ReelCalcAnalyticsQueue || [];
  window.ReelCalcAnalyticsQueue.push({
    name: name,
    parameters: parameters || {},
    options: options || {}
  });
}

function reelEventParameters(reel) {
  if (!reel) return {};
  return {
    reel_id: reel.id || "",
    reel_brand: reel.brand || "",
    reel_model: reel.model || "",
    reel_size: reel.size_label || reel.size_class || "",
    reel_size_class: reel.size_class || reel.size_label || "",
    capacity_status: isReelReady(reel) ? "ready" : "missing"
  };
}

function lineEventParameters(line) {
  if (!line) return {};
  var parameters = {
    line_id: line.id || "",
    line_brand: line.brand || "",
    line_model: line.model || "",
    line_type: genericLineType(line.type || "line"),
    line_lb: Number(line.lb) || 0,
    line_diameter_mm: Number(line.dia_in) > 0
      ? Number((Number(line.dia_in) * MM_PER_INCH).toFixed(3))
      : 0
  };
  if (isConventionalSelection()) parameters.line_source = line.diameter_source || (/^manual-/.test(line.id) ? "manual" : "manufacturer");
  return parameters;
}

function trackSelectedReel(selectionSource) {
  var reel = getActiveReel();
  if (!reel && isConventionalSelection() && state.selectedReel) reel = state.selectedReel;
  if (!reel) return;
  if (!isReelReady(reel)) trackWizardEvent("reelcalc_data_error", {
    page_type: "setup_wizard", data_area: "capacity_reference", reel_id: reel.id
  }, { onceKey: "missing-reference-" + reel.id });
  trackWizardEvent("wizard_reel_selected", Object.assign({
    page_type: "setup_wizard",
    selection_source: selectionSource,
    manual_entry: reel.id === "manual-reel"
  }, reelEventParameters(reel)));
}

function trackSelectedLine(line, selectionSource, lineRole) {
  if (!line) return;
  trackWizardEvent("wizard_line_selected", Object.assign({
    page_type: "setup_wizard",
    selection_source: selectionSource,
    line_role: lineRole,
    manual_entry: line.id === "manual-line" || line.id === "manual-backing"
  }, reelEventParameters(getActiveReel()), lineEventParameters(line)));
}

function trackWizardCalculation(selectionSource) {
  var reel = getActiveReel();
  var line = getActiveMainLine();
  if (!isReelReady(reel) || !isLineReady(line)) return;
  if (capacityPageReelReady(reel)) return; // The shared monitor counts only numeric new-engine completions.
  trackWizardEvent("wizard_calculation_completed", Object.assign({
    page_type: "setup_wizard",
    selection_source: selectionSource,
    wizard_mode: state.path,
    unit_system: state.unitSystem,
    fishing_use: state.path === "recommend" ? el.fishingType.value : "",
    priority: state.path === "recommend" ? el.priority.value : "",
    backing_used: state.backingMode === "yes"
  }, reelEventParameters(reel), lineEventParameters(line)));
}

function trackRecommendedSetup(setup, index) {
  if (!setup || !setup.line) return;
  var reel = getActiveReel();
  var params = Object.assign({
    page_type: "setup_wizard",
    selection_source: "recommendation",
    fishing_use: el.fishingType.value,
    priority: el.priority.value,
    recommendation_rank: index + 1,
    recommendation_type: setup.useCase || "",
    line_type: genericLineType(setup.line.type || "line"),
    line_lb: Number(setup.line.lb) || 0,
    line_diameter_mm: Number(setup.line.dia_in) > 0
      ? Number((Number(setup.line.dia_in) * MM_PER_INCH).toFixed(3))
      : 0
  }, reelEventParameters(reel));
  trackWizardEvent("wizard_setup_selected", params);
  trackWizardCalculation("recommendation");
}

function trackBackingCalculation(selectionSource) {
  var reel = getActiveReel();
  var mainLine = getActiveMainLine();
  var backing = getBackingLine();
  if (state.backingMode !== "yes" ||
      !isReelReady(reel) ||
      !isLineReady(mainLine) ||
      !isLineReady(backing) ||
      !(Number(state.desiredMainYards) > 0)) return;
  if (isConventionalSelection()) {
    var result = calculateActualLineCalibratedBacking(reel, mainLine, state.desiredMainYards, backing, state.lines);
    if (!result || result.overCapacity) return;
    trackWizardEvent("wizard_backing_calculated", {
      page_type: "setup_wizard", selection_source: selectionSource,
      reel_id: reel.id, reel_brand: reel.brand, reel_model: reel.model, reel_size: reel.size_label,
      main_line_id: mainLine.id, main_line_type: genericLineType(mainLine.type), main_line_lb: Number(mainLine.lb),
      main_line_source: mainLine.diameter_source || "manufacturer",
      backing_line_id: backing.id, backing_type: genericLineType(backing.type), backing_lb: Number(backing.lb),
      backing_source: backing.diameter_source || "manufacturer",
      desired_main_yards: Number(state.desiredMainYards.toFixed(1)),
      backing_yards: Number(result.backingYards.toFixed(1)), unit_system: state.unitSystem,
      setup_type: /mono/i.test(mainLine.type) && /braid/i.test(backing.type) ? "mono_topshot" : "backing_main_line"
    });
    return;
  }
  trackWizardEvent("wizard_backing_calculated", Object.assign({
    page_type: "setup_wizard",
    selection_source: selectionSource,
    unit_system: state.unitSystem,
    desired_main_yards: Number(state.desiredMainYards.toFixed(1)),
    main_line_type: genericLineType(mainLine.type || "line"),
    main_line_lb: Number(mainLine.lb) || 0,
    backing_line_id: backing.id || "",
    backing_type: genericLineType(backing.type || "line"),
    backing_lb: Number(backing.lb) || 0,
    backing_diameter_mm: Number(backing.dia_in) > 0
      ? Number((Number(backing.dia_in) * MM_PER_INCH).toFixed(3))
      : 0
  }, reelEventParameters(reel)));
}

function renderLineSummary() {
  if (state.path !== "exact") {
    el.lineSummary.className = "summary-strip hidden";
    el.lineSummary.innerHTML = "";
    return;
  }
  var line = getActiveMainLine();
  if (state.useManualLine && !state.manualLine) {
    el.lineSummary.className = "summary-strip selected-card warning-box";
    el.lineSummary.textContent = "Manual line entry is active. Enter line type, " + strengthUnit() + " test, and diameter (" + diameterUnit() + ") to calculate.";
    return;
  }
  if (!line) {
    el.lineSummary.className = "summary-strip hidden";
    el.lineSummary.innerHTML = "";
    return;
  }
  if (!isLineReady(line)) {
    el.lineSummary.className = "summary-strip selected-card warning-box";
    el.lineSummary.textContent = "This line is missing diameter data. Enter a manual diameter before calculating.";
    return;
  }
  el.lineSummary.className = "summary-strip selected-card";
  el.lineSummary.innerHTML = "<div class=\"selected-card-head\"><div><span class=\"eyebrow\">Your line</span><strong>" + escapeHtml(formatLineShort(line)) + "</strong></div></div><div class=\"selected-card-grid\"><div><span>Diameter</span><strong>" + formatDiameterWithUnit(line.dia_in) + "</strong></div></div>";
}

function renderRecommendations() {
  if (isConventionalSelection()) {
    state.recommendations = [];
    state.selectedSetup = null;
    el.recommendations.innerHTML = "";
    return;
  }
  if (state.path !== "recommend") return;
  var reel = getActiveReel();
  if (!reel || (!capacityPageReelReady(reel) && !isReelReady(reel))) {
    el.recommendations.innerHTML = "<div class=\"empty-state warning-box\">Choose a reel with capacity data, or enter manual reel specs, to get recommendations.</div>";
    state.recommendations = [];
    return;
  }
  if (!window.ReelCalcRecommendations) {
    el.recommendations.innerHTML = "<div class=\"empty-state warning-box\">Recommendation engine did not load. Refresh the page and try again.</div>";
    state.recommendations = [];
    return;
  }
  var compatibility = window.ReelCalcRecommendations.recommendationCompatibility
    ? window.ReelCalcRecommendations.recommendationCompatibility(reel, el.fishingType.value)
    : { recommend: true };
  if (compatibility && compatibility.recommend === false) {
    state.selectedSetup = null;
    state.recommendations = [];
    el.recommendations.innerHTML = "<div class=\"empty-state warning-box\">" + escapeHtml(compatibility.message) + "</div>";
    return;
  }
  state.recommendations = window.ReelCalcRecommendations.recommendSetups({
    reel: reel,
    capacityOnly: state.backingMode === "none" && !state.useManualReel,
    lines: state.lines,
    fishingType: el.fishingType.value,
    priority: el.priority.value,
    calculateFullSpoolCapacity: calculateFullSpoolCapacity
  }).filter(function(setup) {
    return setup.line && setup.line.dia_in;
  });
  if (!state.recommendations.length) {
    el.recommendations.innerHTML = "<div class=\"empty-state warning-box\">No matching line records were found for this recommendation set.</div>";
    return;
  }
  var topRecommendation = state.recommendations[0];
  var recommendationKey = [
    reel.id || "manual-reel",
    el.fishingType.value,
    el.priority.value
  ].join("|");
  trackWizardEvent("wizard_recommendation_generated", Object.assign({
    page_type: "setup_wizard",
    fishing_use: el.fishingType.value,
    priority: el.priority.value,
    recommendation_count: state.recommendations.length,
    top_line_type: genericLineType(topRecommendation.line.type || "line"),
    top_line_lb: Number(topRecommendation.line.lb) || 0,
    top_recommendation_type: topRecommendation.useCase || ""
  }, reelEventParameters(reel)), { onceKey: recommendationKey });
  el.recommendations.innerHTML = state.recommendations.map(function(setup, index) {
    var capacity = setup.capacityYards || calculateFullSpoolCapacity(reel, setup.line);
    var capacityRange = setup.capacityResult ? null : getBraidCapacityRange(reel, setup.line);
    var selected = state.selectedSetup && state.selectedSetup.title === setup.title && state.selectedSetup.line.id === setup.line.id;
    var isBestPick = index === 0;
    var html = "<article class=\"setup-card" + (isBestPick ? " best-pick" : "") + (selected ? " selected" : "") + "\">";
    html += "<div class=\"setup-card-head\"><h3>" + escapeHtml(setup.title) + "</h3>";
    if (isBestPick) html += "<span class=\"pill best\">Best Pick</span>";
    html += "</div>";
    html += "<p class=\"setup-headline\"><strong>" + escapeHtml(formatSetupHeadline(setup)) + "</strong></p>";
    html += "<div class=\"card-meta\">";
    html += "<span class=\"pill subtle\">" + formatDiameterWithUnit(setup.line.dia_in) + "</span>";
    html += "<span class=\"pill subtle\">" + (capacityRange ? formatLength(capacityRange.centerYards, 0) + " best est." : formatLength(capacity, 1) + " est.") + "</span>";
    html += "<span class=\"pill subtle\">" + escapeHtml(recommendationPurposeLabel(setup)) + "</span>";
    html += "</div>";
    html += "<p>" + escapeHtml(setup.explanation) + "</p>";
    if (setup.warnings && setup.warnings.length) {
      html += "<div class=\"setup-warning\"><strong>Warning:</strong> " + escapeHtml(setup.warnings.join(" ")) + "</div>";
    }
    if (setup.tradeoffs && setup.tradeoffs.length) {
      html += "<p class=\"tiny-note\"><strong>Keep in mind:</strong> " + escapeHtml(setup.tradeoffs.join(" ")) + "</p>";
    }
    var braidCapacityNote = setup.capacityResult ? window.ReelCalcCapacityPages.present(setup.capacityResult).explanation : braidCapacityRangeNote(reel, setup.line, capacityRange);
    if (braidCapacityNote) {
      html += "<p class=\"tiny-note\">" + escapeHtml(braidCapacityNote) + "</p>";
    } else {
      html += "<p class=\"tiny-note\">" + escapeHtml(setup.diameterNote || ("Estimate uses " + formatGenericLineShort(setup.line) + " diameter data.")) + " If you pick a specific line later, ReelCalc uses that line's listed diameter.</p>";
    }
    html += "<button class=\"use-button\" type=\"button\" data-setup-index=\"" + String(index) + "\">" + (selected ? "Selected" : "Use setup") + "</button>";
    html += "</article>";
    return html;
  }).join("");
}

function formatSetupHeadline(setup) {
  var line = setup.line;
  var main = formatStrength(line.lb) + " " + String(line.type || "line").toLowerCase();
  if (setup.capacityResult) main = formatLineShort(line);
  if (setup.leaderType && setup.leaderLb) {
    return main + " + " + formatStrength(setup.leaderLb) + " " + setup.leaderType.toLowerCase() + " leader";
  }
  return main;
}

function recommendationPurposeLabel(setup) {
  var labels = {
    "best-overall": "All-around",
    "casting-distance": "Longer casts",
    "finesse": "Finesse",
    "heavy-cover": "More power",
    "simple-mono": "Easy setup",
    "fluorocarbon": "Low visibility"
  };
  return labels[setup.useCase] || "Recommended";
}

function formatGenericLineShort(line) {
  if (!line) return "";
  var type = genericLineType(line.type);
  return [formatStrength(line.lb), type].filter(Boolean).join(" ");
}

function getPublishedBraidEstimate(reel, line) {
  return calculatePublishedBraidCapacity(reel, line);
}

function usesActualBraidCalibration(line) {
  return !!line && genericLineType(line.type) === "braid";
}

function getBraidCapacityRange(reel, line) {
  if (usesActualBraidCalibration(line)) {
    return calculateActualLineBraidCapacityRange(reel, line, state.lines) || calculateBraidCapacityRange(reel, line);
  }
  return calculateBraidCapacityRange(reel, line);
}

function calculateFullSpoolCapacity(reel, line) {
  if (usesActualBraidCalibration(line)) {
    var actualBasis = capacityBasisForActualLine(reel, line, state.lines);
    return actualBasis ? actualBasis.capacityYards : null;
  }
  return calculateCoreFullSpoolCapacity(reel, line, {
    usePublishedBraid: true
  });
}

function braidCapacityRangeNote(reel, line, range, includeRange) {
  if (!range) return "";
  if (range.referenceQuality === "manufacturer-diameter") {
    var manufacturerPrefix = includeRange === false ? "" : "Expected real-world range: " + formatCapacityRange(range, true) + ". ";
    return manufacturerPrefix + "This estimate scales the reel's verified braid diameter and capacity rating to your chosen line diameter. The range remains a planning allowance, not a measured accuracy guarantee.";
  }
  if (range.referenceQuality) {
    var actualPrefix = includeRange === false
      ? ""
      : "Expected real-world range: " + formatCapacityRange(range, true) + ". ";
    var diameterDescription = line && line.generic_recommendation === true
      ? "a typical diameter for this braid strength"
      : "the selected line's listed diameter";
    return actualPrefix + "This estimate combines the reel's published braid capacity with " + diameterDescription + ". The range allows for normal winding tension and fill-level differences.";
  }
  var estimate = range.publishedEstimate || getPublishedBraidEstimate(reel, line);
  var prefix = includeRange === false
    ? ""
    : "Expected real-world range: " + formatCapacityRange(range, true) + ". ";
  if (!estimate) {
    return prefix + "This estimate is wider because a matching published braid rating is unavailable. Braid thickness, winding tension, and fill level can change the final amount.";
  }
  if (estimate.method === "exact" && estimate.anchors.length) {
    return prefix + "Braid thickness, winding tension, and fill level can change the final amount.";
  }
  return prefix + "This estimate uses the reel's published braid ratings near " + formatStrength(estimate.targetLb) + ", so its range is wider.";
}

function genericLineType(typeValue) {
  var type = String(typeValue || "line").toLowerCase();
  if (type.includes("braid")) return "braid";
  if (type.includes("mono")) return "monofilament";
  if (type.includes("fluoro") && type.includes("leader")) return "fluorocarbon leader";
  if (type.includes("fluoro")) return "fluorocarbon";
  if (type.includes("copoly")) return "copolymer";
  return type;
}

function isTwoSpeedReel(reel) {
  return Boolean(reel && (Number(reel.speed_count) === 2 || reel.retrieve_by_gear || /two.speed|2.speed|high.*low/i.test(reel.gear_ratio || "")));
}

function getVerifiedHandleTurnReel() {
  if (state.useManualReel || !state.selectedReel) return null;
  var reel = state.selectedReel;
  if (isConventionalSelection() && isTwoSpeedReel(reel)) {
    var retrieve = reel.retrieve_by_gear && Number(reel.retrieve_by_gear[state.handleGear]);
    return reel.retrieve_by_gear_verification_status === "verified" && retrieve > 0
      ? Object.assign({}, reel, { line_retrieve_in: retrieve }) : null;
  }
  return reel.ipt_verification_status === "verified" && Number(reel.line_retrieve_in) > 0
    ? reel
    : null;
}

function formatIpt(ipt) {
  var value = Number(ipt);
  if (isMetric()) return formatNumber(value * MM_PER_INCH / 10, 1) + " cm per turn";
  return formatNumber(value, 1) + " in per turn";
}

function formatTurnEstimate(estimate) {
  if (!estimate) return "Unavailable";
  var html = "<strong>Approximately " + formatNumber(estimate.approximateTurns, 0) + " turns</strong>";
  html += "<span>Practical range: " + formatNumber(estimate.rangeMin, 0) + "-" + formatNumber(estimate.rangeMax, 0) + "</span>";
  return html;
}

function handleTurnEstimateHtml(parts) {
  if (isConventionalSelection() && !getVerifiedHandleTurnReel()) return "";
  var exactReel = getVerifiedHandleTurnReel();
  if (!exactReel) {
    return "<div class=\"handle-turn-unavailable\"><span class=\"estimate-flag\">ESTIMATE UNAVAILABLE</span><h3>Estimated Handle Turns</h3><p>Handle-turn estimate unavailable: a verified inches-per-turn specification has not yet been added for this exact reel variant.</p></div>";
  }

  var ipt = Number(exactReel.line_retrieve_in);
  var validParts = parts.filter(function(part) {
    return Number(part.yards) >= 0;
  });
  var totalYards = validParts.reduce(function(sum, part) {
    return sum + Number(part.yards);
  }, 0);
  var html = "<section class=\"handle-turn-estimate\" aria-label=\"Estimated handle turns\">";
  html += "<div class=\"handle-turn-heading\"><div><span class=\"estimate-flag\">ESTIMATED HANDLE TURNS ONLY</span><h3>Estimated Handle Turns" + (isConventionalSelection() && state.handleGear ? " (" + escapeHtml(state.handleGear) + " gear)" : "") + "</h3></div><span class=\"ipt-badge\">" + escapeHtml(formatIpt(ipt)) + "</span></div>";
  html += "<div class=\"handle-turn-grid\">";
  validParts.forEach(function(part) {
    var itemClass = part.kind === "backing" ? " backing" : " main-line";
    var itemTitle = part.kind === "backing" ? "Backing Handle Turns" : "Main-Line Handle Turns";
    html += "<div class=\"handle-turn-item" + itemClass + "\"><span class=\"handle-turn-block-title\">" + itemTitle + "</span><span class=\"handle-turn-line-label\">" + escapeHtml(part.label) + "</span>" + formatTurnEstimate(calculateHandleTurns(part.yards, ipt)) + "</div>";
  });
  if (validParts.length > 1) {
    html += "<div class=\"handle-turn-item total\"><span class=\"handle-turn-block-title\">Total Handle Turns</span><span class=\"handle-turn-line-label\">Backing + main line</span>" + formatTurnEstimate(calculateHandleTurns(totalYards, ipt)) + "</div>";
  }
  html += "</div>";
  html += "<div class=\"handle-turn-warning\"><strong>ESTIMATE ONLY</strong><p>Use this as a starting point. Line tension, packing, and spool fill can change the actual count. Watch the spool and stop at your preferred fill level.</p></div>";
  html += "</section>";
  return html;
}

function formatRetailSpoolLength(yards) {
  var value = Number(yards);
  if (!Number.isFinite(value)) return "";
  if (isMetric()) {
    return formatNumber(value / YARDS_PER_METER, 0) + " m (" + formatNumber(value, 0) + " yd)";
  }
  return formatNumber(value, 0) + " yd";
}

function conventionalShoppingRisk(reel, line, backingLine) {
  if (state.useManualReel) return null;
  var mainRisk = !state.useManualLine && state.lineSource === "manufacturer"
    ? window.ReelCalcCore.assessConventionalShoppingRisk(reel, line) : null;
  return mainRisk || (state.backingMode === "yes" && !state.useManualBacking && state.backingSource === "manufacturer"
    ? window.ReelCalcCore.assessConventionalShoppingRisk(reel, backingLine) : null);
}

function conventionalShoppingWarningHtml(reel, line, backingLine) {
  var risk = conventionalShoppingRisk(reel, line, backingLine);
  if (!risk) return "";
  var legacyMarker = reel.id === "shimano-tiagra-80wa-ti80wa" ? " data-tiagra-shopping-hold" : "";
  return '<div class="empty-state warning-box"' + legacyMarker + ' data-conventional-shopping-hold role="note"><strong>' + escapeHtml(risk.title) + '</strong>' +
    '<p>' + escapeHtml(risk.referenceMessage) + '</p><p>' + escapeHtml(risk.message) + '</p>' +
    '<p>' + escapeHtml(risk.shoppingMessage) + '</p><p>' + escapeHtml(risk.limitation) + '</p>' +
    '<p><a href="' + escapeHtml(risk.sourceUrl) + '" target="_blank" rel="noopener">' + escapeHtml(risk.sourceLabel) + '</a></p></div>';
}

function recommendationAffiliateHtml(line, fullCapacity, capacityRange) {
  if (conventionalShoppingRisk(getActiveReel(), line, state.backingMode === "yes" ? getBackingLine() : null)) return "";
  if (line && line.diameter_source === "line_laboratory") return "";
  if ((!isConventionalSelection() && (state.path !== "recommend" || !state.selectedSetup)) || !line ||
      !window.ReelCalcAffiliateLinks || !state.affiliateData) return "";

  var requiredYards = state.backingMode === "yes"
    ? Number(state.desiredMainYards)
    : Number(fullCapacity);
  if (!(requiredYards > 0)) return "";

  var offer = window.ReelCalcAffiliateLinks.buildRecommendedLineOffer({
    affiliateData: state.affiliateData,
    line: line.id === "manual-line" ? Object.assign({}, line, { custom_line: true }) : line,
    requiredYards: requiredYards
  });
  if (!offer) return "";

  var lineLabel = isConventionalSelection() ? formatLineShort(line) : formatGenericLineShort(line);
  var setupDescription = state.backingMode === "yes"
    ? "Your backing setup uses about " + formatLength(requiredYards, 0, true) + " of main line."
    : capacityRange
      ? "Best full-spool estimate: " + formatLength(capacityRange.centerYards, 0, true) + ". Expected range: " + formatCapacityRange(capacityRange, true) + "."
      : "A full spool is estimated to use about " + formatLength(requiredYards, 0, true) + ".";
  var buttonLabel = offer.label;
  var html = "<section class=\"line-affiliate-card\" aria-label=\"Shop the recommended main line\">";
  html += "<div class=\"line-affiliate-copy\"><span class=\"eyebrow\">Shop this main-line setup</span>";
  html += "<strong>Look for at least " + escapeHtml(formatRetailSpoolLength(offer.suggestedSpoolYards)) + " of " + escapeHtml(lineLabel) + "</strong>";
  html += "<p>" + escapeHtml(setupDescription) + " The suggested retail spool size includes a practical allowance for normal fill variation.</p></div>";
  html += "<a class=\"line-affiliate-button\" href=\"" + escapeHtml(offer.url) + "\" target=\"_blank\" rel=\"sponsored nofollow noopener\" data-line-affiliate-link data-retailer=\"" + escapeHtml(offer.retailerId) + "\" data-match-type=\"" + escapeHtml(offer.matchType) + "\" data-required-yards=\"" + escapeHtml(String(Number(requiredYards.toFixed(1)))) + "\" data-spool-yards=\"" + escapeHtml(String(offer.suggestedSpoolYards)) + "\">" + escapeHtml(buttonLabel) + "</a>";
  html += "<p class=\"muted\">" + escapeHtml(offer.reminder) + "</p>";
  html += "<span class=\"line-affiliate-disclosure\">" + escapeHtml(offer.disclosure) + "</span>";
  html += "</section>";
  return html;
}

function capacityRatingWarningHtml(reel, line, role, compact) {
  var assessment = window.ReelCalcCore.assessLineCapacityRatings
    ? window.ReelCalcCore.assessLineCapacityRatings(reel, line, state.lines) : null;
  if (!assessment || !assessment.warning) return "";
  if (compact) return '<details class="empty-state warning-box" data-capacity-rating-warning><summary>' + escapeHtml(assessment.title) +
    '</summary><p>' + escapeHtml(assessment.message) + '</p></details>';
  return '<div class="empty-state warning-box" data-capacity-rating-warning><strong>' + escapeHtml((role ? role + ": " : "") + assessment.title) +
    '</strong><p>' + escapeHtml(role ? assessment.backingMessage : assessment.message) + '</p></div>';
}

function wizardCapacity(reel, line) {
  if (!reel || !line || !window.ReelCalcCapacityPages) return null;
  return window.ReelCalcCapacityPages.resolve('wizard', {
    reel:reel, line:state.useManualLine && line.id === 'manual-line' ? Object.assign({}, line, {custom_line:true}) : line,
    backingMode:state.backingMode, useManualReel:state.useManualReel
  });
}

function renderCapacityResult() {
  var reel = getActiveReel();
  var line = getActiveMainLine();
  var resolved = wizardCapacity(reel, line);
  if (resolved) {
    var pages = window.ReelCalcCapacityPages;
    var view = pages.present(resolved, {unit:state.unitSystem});
    el.capacityResult.className = "";
    el.capacityResult.innerHTML = conventionalShoppingWarningHtml(reel, line) + pages.html(resolved, {unit:state.unitSystem}) +
      (view.numeric_available ? handleTurnEstimateHtml([{kind:"main-line", label:formatActiveLineShort(line), yards:resolved.capacity_yards}]) : "") +
      (view.affiliate_capacity_eligible ? recommendationAffiliateHtml(line, resolved.capacity_yards, null) : "");
    pages.record('wizard', resolved, line);
    if (view.numeric_available) window.ReelCalcSpool?.show(el.capacityResult, {
      surface:"wizard", reel, line, resolved, catalog:state.lines, mainYd:resolved.capacity_yards, unit:state.unitSystem
    });
    return;
  }
  if (state.useManualReel && !state.manualReel) {
    el.capacityResult.className = "empty-state warning-box";
    el.capacityResult.textContent = isMetric()
      ? "Enter the reel's rated capacity in meters and the rated line diameter in mm to calculate capacity."
      : "Enter the reel's rated capacity in yards and rated line lb test to calculate capacity.";
    return;
  }
  if (!reel) {
    el.capacityResult.className = "empty-state";
    el.capacityResult.textContent = "Choose a reel, or enter reel specs manually, to start calculating.";
    return;
  }
  if (!isReelReady(reel)) {
    el.capacityResult.className = "empty-state warning-box";
    el.capacityResult.textContent = "This reel is missing required capacity data. Enter rated capacity " + lengthUnitLong() + " and rated line " + strengthUnit() + " test to continue.";
    return;
  }
  if (!line) {
    el.capacityResult.className = "empty-state";
    el.capacityResult.textContent = state.path === "recommend" ? "Choose one of the recommended setups above." : "Choose a line from the database or enter line specs manually.";
    return;
  }
  if (!isLineReady(line)) {
    el.capacityResult.className = "empty-state warning-box";
    el.capacityResult.textContent = "The selected line is missing diameter data. Enter a manual line diameter before calculating.";
    return;
  }
  var capacity = calculateFullSpoolCapacity(reel, line);
  var capacityRange = getBraidCapacityRange(reel, line);
  var lineLabel = formatActiveLineShort(line);
  var braidCapacityNote = braidCapacityRangeNote(reel, line, capacityRange, false);
  var manufacturerBasis = typeof window.ReelCalcCore.manufacturerDiameterBasis === "function"
    ? window.ReelCalcCore.manufacturerDiameterBasis(reel, line) : null;
  var ratingNote = braidCapacityNote || (manufacturerBasis
    ? manufacturerBasis.label + ". Scaled to your chosen line diameter."
    : "Rated at " + formatReelRating(reel) + " line.");
  var html = "<div id=\"reelcalc-main-result\" class=\"result-box capacity-result\">";
  html += conventionalShoppingWarningHtml(reel, line);
  html += capacityRatingWarningHtml(reel, line);
  html += "<div class=\"capacity-hero\">";
  html += "<div><span class=\"eyebrow\">" + (capacityRange ? "Best full-spool estimate" : "Estimated full-spool capacity") + "</span><strong class=\"capacity-number\">" + formatNumber(yardsToDisplayLength(capacityRange ? capacityRange.centerYards : capacity), capacityRange ? 0 : 1) + "</strong><p>" + lengthUnitLong() + " of " + escapeHtml(lineLabel) + "</p>" + (capacityRange ? "<p class=\"capacity-range-note\"><strong>Expected real-world range:</strong> " + formatCapacityRange(capacityRange, true) + "</p>" : "") + "</div>";
  html += "</div>";
  html += "<div class=\"capacity-detail-grid\">";
  html += "<div class=\"capacity-detail-card\"><span>Reel used</span><strong>" + escapeHtml(formatReelShort(reel)) + "</strong><p>" + escapeHtml(ratingNote) + "</p></div>";
  html += "<div class=\"capacity-detail-card\"><span>Line used</span><strong>" + escapeHtml(lineLabel) + "</strong><p>Diameter: " + formatDiameterWithUnit(line.dia_in) + ".</p></div>";
  html += "</div>";
  if (capacityRange) {
    html += "<p class=\"capacity-spooling-note\"><strong>How to use the range:</strong> Start near the low end, wind under firm even tension, and watch the spool fill. Stop at the reel's recommended fill level rather than forcing on the upper amount.</p>";
  }
  html += recommendationAffiliateHtml(line, capacity, capacityRange);
  if (state.backingMode !== "yes") {
    html += handleTurnEstimateHtml([{ kind: "main-line", label: formatActiveLineShort(line), yards: capacity }]);
  }
  html += "</div>";
  el.capacityResult.className = "";
  el.capacityResult.innerHTML = html;
  if (state.backingMode !== "yes") window.ReelCalcSpool?.show(el.capacityResult, {
    surface:"wizard", reel, line, catalog:state.lines, range:capacityRange,
    mainYd:capacityRange?.centerYards ?? capacity, unit:state.unitSystem
  });
}

function renderBackingResult() {
  var reel = getActiveReel();
  var line = getActiveMainLine();
  var resolved = wizardCapacity(reel, line);
  if (resolved) {
    el.backingResult.className = "";
    el.backingResult.innerHTML = window.ReelCalcCapacityPages.html(resolved, {unit:state.unitSystem});
    return;
  }
  if (state.useManualReel && !state.manualReel) {
    el.backingResult.className = "empty-state";
    el.backingResult.textContent = "Backing results will appear after you enter the manual reel specs and choose a main line.";
    return;
  }
  if (!reel || !line || !isReelReady(reel) || !isLineReady(line)) {
    el.backingResult.className = "empty-state";
    el.backingResult.textContent = "Backing results will appear after you choose a reel and main line.";
    return;
  }
  var fullCapacity = calculateFullSpoolCapacity(reel, line);
  var fullCapacityRange = getBraidCapacityRange(reel, line);
  updateSliderBounds(fullCapacity);
  if (state.backingMode !== "yes") {
    el.backingResult.className = "";
    el.backingResult.innerHTML = "<div class=\"result-box\"><p><strong>No backing:</strong> best estimate " + formatLength(fullCapacityRange ? fullCapacityRange.centerYards : fullCapacity, fullCapacityRange ? 0 : 1, true) + " of " + escapeHtml(formatActiveLineShort(line)) + ".</p>" + (fullCapacityRange ? "<p><strong>Expected real-world range:</strong> " + formatCapacityRange(fullCapacityRange, true) + ".</p>" : "") + spoolBar(0, 100) + "<p class=\"tiny-note\">" + (fullCapacityRange ? "Start near the low end, wind under firm even tension, and stop at the reel's recommended fill level. The upper end is an allowance, not an amount that must fit." : "This is the estimated full-spool capacity of the selected main line.") + "</p></div>";
    return;
  }
  if (!(Number(state.desiredMainYards) > 0)) {
    el.backingResult.className = "empty-state";
    el.backingResult.textContent = "Enter the desired main line " + lengthUnitLong() + " to calculate backing.";
    return;
  }
  var backing = getBackingLine();
  if (!isLineReady(backing)) {
    el.backingResult.className = "empty-state";
    el.backingResult.textContent = isConventionalSelection()
      ? "Choose the backing line and strength, or enter its diameter. No backing line is assumed."
      : "Choose an available backing measurement. No manufacturer diameter will be substituted.";
    return;
  }
  var desired = Number(state.desiredMainYards) || 0;
  // Resolve both line references, including braid used underneath a mono/fluoro main line.
  var result = calculateActualLineCalibratedBacking(reel, line, desired, backing, state.lines);
  var backingRange = calculateActualLineCalibratedBackingRange(reel, line, desired, backing, state.lines);
  if (!result) {
    el.backingResult.className = "empty-state warning-box";
    el.backingResult.textContent = "ReelCalc could not establish a usable capacity reference for this backing setup.";
    return;
  }
  var html = "<div class=\"result-box" + (result.overCapacity ? " error-box" : "") + "\">";
  // A mainline hold is already explained in the capacity result above.
  if (!conventionalShoppingRisk(reel, line)) html += conventionalShoppingWarningHtml(reel, line, backing);
  html += capacityRatingWarningHtml(reel, line, "Main line") + capacityRatingWarningHtml(reel, backing, "Backing line");
  if (result.overCapacity) {
    html += "<p><strong>That is more line than this reel is estimated to hold.</strong> Use less main line or a thinner line.</p>";
  } else {
    html += "<p><strong>Best backing estimate:</strong> " + formatLength(result.backingYards, 1, true) + ".</p>";
    if (backingRange) html += "<p><strong>Expected real-world range:</strong> " + formatCapacityRange(backingRange, true) + ".</p>";
  }
  html += spoolBar(result.backingPercent, result.mainPercent);
  html += "<div class=\"result-grid\">";
  html += metricTile("Main line", formatLength(desired, 1) + " " + formatActiveLineShort(line));
  html += metricTile("Main diameter", formatDiameterWithUnit(line.dia_in));
  html += metricTile("Backing line", formatLength(result.backingYards, 1) + " " + formatLineShort(backing));
  html += metricTile("Backing diameter", formatDiameterWithUnit(backing.dia_in));
  html += "</div>";
  if (!result.overCapacity) {
    html += handleTurnEstimateHtml([
      { kind: "backing", label: formatLineShort(backing), yards: result.backingYards },
      { kind: "main-line", label: formatActiveLineShort(line), yards: desired }
    ]);
  }
  var backingNote = backing === DEFAULT_BACKING
    ? "No backing line selected yet, so this uses " + formatStrength(DEFAULT_BACKING.lb) + " monofilament at " + formatDiameterWithUnit(DEFAULT_BACKING.dia_in) + "."
    : "Backing calculation uses the selected backing specs.";
  var backingSequence = backingRange
    ? " Start with the best backing estimate, wind backing evenly, then add the planned main line under firm tension. Treat the range as an adjustment allowance and stop at the reel's recommended fill level."
    : " More main line uses more spool space and leaves less room for backing.";
  html += "<p class=\"tiny-note\">" + escapeHtml(backingNote + backingSequence) + "</p>";
  html += "</div>";
  el.backingResult.className = "";
  el.backingResult.innerHTML = html;
  if (!result.overCapacity && (!state.useManualBacking || state.manualBacking)) window.ReelCalcSpool?.show(el.backingResult, {
    surface:"wizard", reel, line, backing, unit:state.unitSystem, basis:result.basis,
    backingBasis:result.backingBasis, mainYd:desired, backYd:result.backingYards, fullYd:fullCapacity, backRange:backingRange
  });
}

function renderSimilarLines() {
  var reel = getActiveReel();
  var line = getActiveMainLine();
  if (state.useManualReel && !state.manualReel) {
    el.similarLines.className = "empty-state";
    el.similarLines.textContent = "Similar line options will appear after you enter the manual reel specs and choose a main line.";
    return;
  }
  if (!reel || !line || (!capacityPageReelReady(reel) && !isReelReady(reel)) || !isLineReady(line)) {
    el.similarLines.className = "empty-state";
    el.similarLines.textContent = "Similar line options will appear after a main line is selected.";
    return;
  }
  var groups = findSimilarDiameterLines(state.lines, line.dia_in, reel, line.id);
  if (reel.main_line_restriction === "PE braid only") {
    groups = groups.map(function(group) {
      return Object.assign({}, group, {lines: group.lines.filter(function(item) { return !incompatibleMainLine(reel, item); })});
    }).filter(function(group) { return group.lines.length; });
  }
  if (!groups.length) {
    el.similarLines.className = "empty-state";
    el.similarLines.textContent = "No similar-diameter line options were found within +/-" + formatDiameterWithUnit(SIMILAR_DIAMETER_TOLERANCE_IN) + ".";
    return;
  }
  var html = groups.map(function(group) {
    var block = "<section class=\"line-group\"><h3>" + escapeHtml(group.title) + "</h3><div class=\"line-group-grid\">";
    block += group.lines.map(function(item) {
      var resolved = wizardCapacity(reel, item);
      if (resolved) return '<article class="line-card"><h3>' + escapeHtml(formatLineShort(item)) + '</h3>' + window.ReelCalcCapacityPages.html(resolved, {unit:state.unitSystem}) + '</article>';
      var yards = calculateFullSpoolCapacity(reel, item);
      var capacityRange = getBraidCapacityRange(reel, item);
      var card = "<article class=\"line-card\">";
      card += "<h3>" + escapeHtml(item.brand) + "</h3>";
      card += "<p><strong>" + escapeHtml(item.model) + "</strong></p>";
      card += "<div class=\"card-meta\">";
      card += "<span class=\"pill subtle\">" + escapeHtml(item.type) + "</span>";
      card += "<span class=\"pill subtle\">" + formatStrength(item.lb) + "</span>";
      card += "<span class=\"pill subtle\">" + formatDiameterWithUnit(item.dia_in) + "</span>";
      card += "</div>";
      card += "<p>Estimated " + lengthUnitLong() + " on selected reel: <strong>" + (capacityRange ? formatCapacityRangeValue(capacityRange) : formatNumber(yardsToDisplayLength(yards), 1)) + "</strong></p>";
      card += capacityRatingWarningHtml(reel, item, null, true);
      card += "</article>";
      return card;
    }).join("");
    block += "</div></section>";
    return block;
  }).join("");
  el.similarLines.className = "";
  el.similarLines.innerHTML = html;
}

function findSimilarDiameterLines(lines, diameterIn, reel, excludeId) {
  var grouped = new Map();
  lines.filter(function(line) {
    return line.construction !== "hollow-core" && isLineReady(line) && line.id !== excludeId && Math.abs(Number(line.dia_in) - diameterIn) <= SIMILAR_DIAMETER_TOLERANCE_IN;
  }).sort(function(a, b) {
    return Math.abs(Number(a.dia_in) - diameterIn) - Math.abs(Number(b.dia_in) - diameterIn);
  }).forEach(function(line) {
    var group = similarGroupName(line.type);
    if (!grouped.has(group)) grouped.set(group, []);
    if (grouped.get(group).length < 5) grouped.get(group).push(line);
  });
  var order = ["Similar braid options", "Similar monofilament options", "Similar fluorocarbon options", "Other similar options"];
  return order.filter(function(title) { return grouped.has(title); }).map(function(title) {
    return { title: title, lines: grouped.get(title) };
  });
}

function similarGroupName(typeValue) {
  var type = String(typeValue || "").toLowerCase();
  if (type.includes("braid")) return "Similar braid options";
  if (type.includes("mono") || type.includes("copoly")) return "Similar monofilament options";
  if (type.includes("fluoro")) return "Similar fluorocarbon options";
  return "Other similar options";
}

function updateSliderBounds(fullCapacity) {
  var max = Math.max(1, Math.floor(yardsToDisplayLength(fullCapacity)));
  el.mainLineSlider.max = String(max);
  var isEditingMainLine = document.activeElement === el.mainLineYards;
  if (isEditingMainLine && !(Number(state.desiredMainYards) > 0)) {
    return;
  }
  var desiredDisplay = yardsToDisplayLength(Number(state.desiredMainYards) || 0);
  if (!isConventionalSelection() && (!state.desiredMainYards || state.desiredMainYards <= 0 || (!isEditingMainLine && desiredDisplay > max * 1.5))) {
    resetDesiredMainLine();
  }
  syncDesiredMainLineInputs({ preserveMainLineInput: isEditingMainLine });
}

function syncDesiredMainLineInputs(options) {
  var preserveInput = options && options.preserveMainLineInput;
  var desiredDisplay = yardsToDisplayLength(Number(state.desiredMainYards) || 1);
  if (!preserveInput) {
    el.mainLineYards.value = isConventionalSelection() && !(state.desiredMainYards > 0) ? "" : formatLengthInput(state.desiredMainYards);
  }
  el.mainLineSlider.value = String(clampSliderValue(desiredDisplay));
}

function resetDesiredMainLine() {
  if (isConventionalSelection()) {
    state.desiredMainYards = null;
    return;
  }
  var reel = getActiveReel();
  var line = getActiveMainLine();
  if (reel && line && isReelReady(reel) && isLineReady(line)) {
    var full = calculateFullSpoolCapacity(reel, line);
    state.desiredMainYards = Math.max(1, Math.min(150, Math.round(full * 0.65)));
  } else {
    state.desiredMainYards = 100;
  }
}

function clampSliderValue(value) {
  var min = Number(el.mainLineSlider.min) || 1;
  var max = Number(el.mainLineSlider.max) || 300;
  return Math.max(min, Math.min(max, Number(value) || min));
}

function spoolBar(backingPercent, mainPercent) {
  var backing = Math.max(0, Math.min(100, backingPercent));
  var main = Math.max(0, Math.min(100, mainPercent));
  if (backing + main > 100) {
    var total = backing + main;
    backing = backing / total * 100;
    main = main / total * 100;
  }
  var empty = Math.max(0, 100 - backing - main);
  var html = "<div class=\"spool-bar\" style=\"--backing-width: " + formatNumber(backing, 2) + "%; --main-width: " + formatNumber(main, 2) + "%; --empty-width: " + formatNumber(empty, 2) + "%\">";
  html += "<div class=\"spool-backing\" title=\"Backing\"></div>";
  html += "<div class=\"spool-main\" title=\"Main line\"></div>";
  html += "<div class=\"spool-empty\" title=\"Unused spool space\"></div>";
  html += "</div>";
  return html;
}

function metricTile(label, value) {
  return "<div class=\"metric-tile\"><span>" + escapeHtml(label) + "</span><strong>" + escapeHtml(value) + "</strong></div>";
}

function formatReelRating(reel) {
  if (reel && ((reel.id === "manual-reel" && reel.manual_reel_entry_mode === "metric-diameter") || reel.reference_from_printed_diameter === true)) {
    return formatLength(reel.capacity_yards, 0) + " / " + formatDiameterWithUnit(reel.rated_line_diameter_in) +
      (reel.reference_from_printed_diameter === true && reel.capacity_reference_type === "braid" ? " braid" : "");
  }
  var material = reel && reel.capacity_reference_type === "braid" ? " braid" : "";
  return formatLength(reel.capacity_yards, 0) + " / " + formatStrength(reel.rated_line_lb) + material;
}

function formatManualReelCapacityNote(yards, lb, diameter, entryMode) {
  if (entryMode === "metric-diameter") {
    return formatDiameterWithUnit(diameter) + " / " + formatLength(yards, 0) + " manual entry";
  }
  return formatStrength(lb) + " / " + formatLength(yards, 0) + " manual entry";
}

function formatReelLabel(reel) {
  var size = reel.size_label || reel.size_class || "";
  var sku = reel.sku ? " - " + reel.sku : "";
  return [reel.brand, reel.model, size].filter(Boolean).join(" ") + sku;
}

function formatReelShort(reel) {
  if (!reel) return "";
  if (reel.id === "manual-reel") return "Manual reel entry";
  return [reel.brand, reel.model, reel.size_label || reel.size_class].filter(Boolean).join(" ");
}

function formatLineLabel(line) {
  if (line.diameter_source === "line_laboratory") return window.ReelCalcLineSources.label(line) + " (Line Laboratory)";
  var type = line.construction === "hollow-core" && /\bbraid$/i.test(line.model || "") ? "" : line.type;
  return [line.brand, line.model, type, line.lb ? formatStrength(line.lb) : ""].filter(Boolean).join(" ") + (line.source_scope_label ? " (" + line.source_scope_label + ")" : "");
}

function formatLineShort(line) {
  if (!line) return "";
  if (line.id === "default-backing") return formatStrength(line.lb) + " " + String(line.type || "line").toLowerCase() + " backing";
  if (line.id === "manual-line") return line.type + " " + formatStrength(line.lb) + " manual line";
  if (line.id === "manual-backing") return line.type + " " + formatStrength(line.lb) + " manual backing";
  return formatLineLabel(line);
}

function formatActiveLineShort(line) {
  return state.path === "recommend" ? formatGenericLineShort(line) : formatLineShort(line);
}

function normalizeSearch(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9.]+/g, " ").trim();
}

function tokensMatch(text, query) {
  var normalizedText = normalizeSearch(text);
  var tokens = normalizeSearch(query).split(/\s+/).filter(Boolean);
  return tokens.every(function(token) {
    return normalizedText.includes(token);
  });
}

function isMetric() {
  return state.unitSystem === "metric";
}

function lengthUnit() {
  return isMetric() ? "m" : "yd";
}

function lengthUnitLong() {
  return isMetric() ? "meters" : "yards";
}

function strengthUnit() {
  return isMetric() ? "kg" : "lb";
}

function diameterUnit() {
  return isMetric() ? "mm" : "in";
}

function yardsToDisplayLength(yards) {
  var value = Number(yards);
  if (!Number.isFinite(value)) return value;
  return isMetric() ? value / YARDS_PER_METER : value;
}

function displayLengthToYards(value) {
  var number = Number(value);
  if (!Number.isFinite(number)) return number;
  return isMetric() ? number * YARDS_PER_METER : number;
}

function displayStrengthToLb(value) {
  var number = Number(value);
  if (!Number.isFinite(number)) return number;
  return isMetric() ? number * LB_PER_KG : number;
}

function displayDiameterToInches(value) {
  var number = Number(value);
  if (!Number.isFinite(number)) return number;
  return isMetric() ? number / MM_PER_INCH : number;
}

function formatLength(yards, digits, longUnit) {
  return formatNumber(yardsToDisplayLength(yards), digits) + " " + (longUnit ? lengthUnitLong() : lengthUnit());
}

function formatCapacityRangeValue(range) {
  if (!range) return "";
  var minimum = yardsToDisplayLength(range.minimumYards);
  var maximum = yardsToDisplayLength(range.maximumYards);
  return formatNumber(minimum, 0) + "-" + formatNumber(maximum, 0);
}

function formatCapacityRange(range, longUnit) {
  return formatCapacityRangeValue(range) + " " + (longUnit ? lengthUnitLong() : lengthUnit());
}

function formatLengthInput(yards) {
  return formatInputNumber(yardsToDisplayLength(yards), 0);
}

function formatStrength(lb) {
  var value = Number(lb);
  if (!Number.isFinite(value)) return "-- " + strengthUnit();
  if (isMetric()) return formatNumber(value / LB_PER_KG, 1) + " kg";
  return String(value) + " lb";
}

function formatDiameterWithUnit(inches) {
  var value = Number(inches);
  if (!Number.isFinite(value)) return "-- " + diameterUnit();
  if (isMetric()) return formatNumber(value * MM_PER_INCH, 3) + " mm";
  return formatDiameter(value) + " in";
}

function formatInputNumber(value, digits) {
  var number = Number(value);
  if (!Number.isFinite(number)) return "";
  return number.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

function formatCountBadge(count) {
  var number = Number(count);
  if (!Number.isFinite(number) || number < 100) return String(count || 0);
  return String(Math.floor(number / 50) * 50) + "+";
}

function formatNumber(value, digits) {
  var number = Number(value);
  if (!Number.isFinite(number)) return "--";
  return number.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function formatDiameter(value) {
  var number = Number(value);
  if (!Number.isFinite(number)) return "--";
  return number.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

function escapeHtml(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
