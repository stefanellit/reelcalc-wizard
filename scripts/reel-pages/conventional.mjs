// Page policy and editorial context only; all capacity math stays in the shared core.
export function isConventional(reel) {
  return /conventional|overhead/i.test(String(reel?.reelType || reel?.reel_type || ""));
}

export function isTwoSpeed(reel) {
  const raw = reel.raw || reel;
  return Number(raw.speed_count) === 2 || /two[ -]?speed|2[ -]?(?:spd|speed)|\bhigh\b.*\blow\b/i.test(
    [raw.gear_ratio, raw.model, raw.size_label, raw.sku].join(" ")
  ) || Object.keys(raw.retrieve_by_gear || {}).length > 1 || /\d(?:\.\d+)?(?::1)?\s*\/\s*\d/.test(String(raw.gear_ratio || ""));
}

export function verifiedRetrieves(reel) {
  const raw = reel.raw || reel;
  return Object.entries(raw.retrieve_by_gear || {}).flatMap(([gear, entry]) => {
    const value = Number(typeof entry === "object" ? entry?.inches_per_turn : entry);
    const verified = typeof entry === "object" ? entry?.verified === true : raw.retrieve_by_gear_verification_status === "verified";
    const source = typeof entry === "object" ? entry?.source_url : raw.retrieve_by_gear_source_url || raw.source_url;
    return value > 0 && Number.isFinite(value) && verified && /^https:\/\//.test(source || "")
      ? [{ gear, inches: value, sourceUrl: source }] : [];
  });
}

export function conventionalReferenceReady(reel) {
  const raw = reel.raw || reel;
  const provenance = raw.reference_diameter_provenance;
  const printed = raw.reference_from_printed_diameter === true && raw.manufacturer_capacity_ratings?.some(row =>
    row.reel_id === raw.id && row.calculation_eligible === true && row.normalized?.diameter_mm > 0 && row.normalized?.capacity_meters > 0
  );
  return raw.capacity_status === "ready" && !(raw.data_warnings || []).length &&
    (eligibleConventionalAnchors(reel).length > 0 || (Number(raw.capacity_yards) > 0 && Number(raw.rated_line_diameter_in) > 0 &&
    Boolean(printed || ["verified", "estimated"].includes(provenance) || (provenance?.status === "verified" && /^https:\/\//.test(provenance.source_url || "")))));
}

export function eligibleConventionalAnchors(reel) {
  const raw = reel.raw || reel;
  return (raw.manufacturer_capacity_ratings || []).filter(row => row && row.reel_id === raw.id &&
    ["mono", "braid"].includes(row.material) && row.calculation_eligible === true &&
    ["verified_source", "reviewed_physical_source"].includes(row.verification_status) &&
    Number.isFinite(row.normalized?.diameter_mm) && row.normalized.diameter_mm > 0 &&
    Number.isFinite(row.normalized?.capacity_meters) && row.normalized.capacity_meters > 0);
}

export function conventionalCapacityRows(reel, fallback) {
  const published = reel.raw?.published_capacity_ratings;
  if (!Array.isArray(published) || !published.length) return fallback;
  return published.filter(row => /^(mono|monofilament|braid)$/i.test(row.material) &&
    Number(row.length) > 0 && (Number(row.strengthLb) > 0 || Number(row.diameterMm) > 0) && /^(yd|m)$/.test(row.unit)
  ).map(row => ({
    type: /braid/i.test(row.material) ? "Braid" : "Monofilament",
    ratingLabel: row.diameterMm > 0 ? `${row.diameterMm} mm` : `${row.strengthLb} lb`,
    capacityLabel: `${row.length} ${row.unit === "m" ? "m" : "yards"}`,
    sourceUrl: row.sourceUrl || reel.sourceUrl
  }));
}

function list(values) {
  return values.length > 1 ? `${values.slice(0, -1).join(", ")} and ${values.at(-1)}` : values[0] || "";
}

export function conventionalContext(reel) {
  const raw = reel.raw || reel;
  const applications = Array.isArray(raw.applications) ? raw.applications : String(raw.applications || raw.reelcalc_use_case || "").split(",");
  return {
    applications: applications.filter(value => typeof value === "string").map(value => value.trim()).filter(Boolean),
    drag: /lever/i.test(raw.drag_system || "") ? "lever drag" : /star/i.test(raw.drag_system || "") ? "star drag" : "",
    levelwind: raw.levelwind === true ? "levelwind" : raw.levelwind === false ? "non-levelwind" : "",
    spool: /^(narrow|wide|standard)$/i.test(raw.spool_configuration || "") ? raw.spool_configuration.toLowerCase() : "",
    twoSpeed: isTwoSpeed(reel),
    retrieves: verifiedRetrieves(reel)
  };
}

export function conventionalDefaults() {
  return { catalog: "conventional", defaultMode: "capacity", mainLineLb: "", mainLineYards: "", mainLineDiameterIn: "", backingLb: "", backingDiameterIn: "" };
}

export function conventionalPageContent(reel, capacityRows) {
  const context = conventionalContext(reel);
  const uses = list(context.applications);
  const descriptor = [context.twoSpeed ? "two-speed" : Number(reel.raw.speed_count) === 1 ? "single-speed" : "", context.spool && `${context.spool}-spool`, context.levelwind].filter(Boolean).join(" ");
  const ratings = capacityRows.map(row => `${row.type.toLowerCase()} ${row.ratingLabel || `${row.lb} lb`} / ${row.capacityLabel || `${row.yards} yards`}`).join("; ");
  const firstRating = capacityRows[0];
  const anchorSummary = firstRating ? `${firstRating.ratingLabel || `${firstRating.lb} lb`} ${firstRating.type.toLowerCase()} / ${firstRating.capacityLabel || `${firstRating.yards} yards`}` : "the ratings listed below";
  const reserve = /freshwater|lake|walleye|salmon/i.test(uses) && !/offshore|saltwater|big.game/i.test(uses)
    ? "Allow for the distance behind the boat and the line you want left after a long run."
    : /jig|bottom|deep drop/i.test(uses)
      ? "Depth is only part of the line budget: current and the boat's drift can put more line out than the water depth, before allowing reserve for a fish."
      : /troll|big.game/i.test(uses)
        ? "Budget for the line already behind the boat as well as the reserve needed during a long run. A thick topshot uses spool space that would otherwise hold braid."
        : "Plan the working length and the line reserve separately before deciding how much backing to add.";
  const referenceReady = conventionalReferenceReady(reel);
  const verifiedMaterials = [...new Set(eligibleConventionalAnchors(reel).map(row => row.material))];
  const estimatedNote = "Pound-test labels do not specify line thickness. Where a manufacturer diameter is unavailable, ReelCalc estimates it before calculating how much of your chosen line will fit.";
  const referenceNote = verifiedMaterials.length
    ? [
      verifiedMaterials.includes("mono") ? `For mono, fluorocarbon and copolymer, the calculator starts with ${reel.brand}'s published mono diameter and length.` : "Mono, fluorocarbon and copolymer keep the existing pound-test-based estimate.",
      verifiedMaterials.includes("braid") ? `For braid, it starts with ${reel.brand}'s published braid diameter and length.` : "Braid keeps the existing pound-test-based estimate.",
      estimatedNote
    ].join(" ")
    : reel.raw.reference_diameter_provenance === "estimated"
    ? estimatedNote
    : referenceReady
    ? "The stored reference diameter has a cited source. Estimates still depend on the exact line diameter, winding tension and fill level."
    : "Published pound-test capacities do not specify line thickness. A usable diameter is not available for this record, so the published specifications are shown without a calculated capacity.";
  const rows = [
    { use: "Full spool capacity", setup: `Choose your line to estimate how much fits on the ${reel.sku} without backing. Check the fill level as you approach the estimate.` },
    { use: "Braid over monofilament backing", setup: "Choose both lines and the braid working length. The calculated mono goes underneath the braid; it is not a topshot." },
    { use: "Monofilament topshot over braid backing", setup: "Enter the intended mono topshot as the main line and choose braid as the backing. The result is the braid underneath that topshot, not a third layer." }
  ];
  return {
    conventional: true,
    referenceReady,
    recommendation: { conventional: true, useCases: context.applications, braidRange: "", monoRange: "", rows, quickAnswer: `Published capacity: ${anchorSummary}. Use the calculator for your line's diameter, either as a full spool or over backing. This rating is not a recommended line strength.` },
    intro: `The ${reel.displayName} (${reel.sku}) is a ${descriptor ? descriptor + " " : ""}conventional reel${context.drag ? ` with ${context.drag}` : ""}${uses ? ` for ${uses}` : ""}. One published reference is ${anchorSummary}. Choose your exact line below to estimate a full spool or a working section over backing.`,
    introVariant: "conventional-exact-model",
    introDetailMode: "verified-specifications",
    introFeatureNames: [],
    introEvidenceSource: reel.sourceUrl,
    introEvidenceKey: reel.id,
    who: `${uses ? `The ${reel.sku} is listed for ${uses}.` : `This page follows the exact ${reel.sku} rather than another size in the ${reel.model} family.`} ${context.spool ? `Keep its ${context.spool} spool configuration in mind when comparing nearby sizes.` : "Check the model code when comparing capacities; another size or generation may have a different spool."}`,
    calculatorHeading: reel.displayName,
    calculatorIntro: "Choose your main line to estimate a full spool, or enter the amount you want and select the backing beneath it. For a mono topshot over braid, choose mono as the main line and braid as the backing.",
    setupIntro: `${reserve} The two-layer calculation treats main line as the outer layer and backing as the inner layer. It does not model a third leader layer, hollow-core splices, wire or lead-core line.`,
    setupRows: rows,
    capacityIntro: `${reel.brand}'s published ${reel.sku} ratings are ${ratings}. ${referenceNote}`,
    specsIntro: `These specifications belong to ${reel.sku}${reel.raw.generation ? ` (${reel.raw.generation})` : ""}. Maximum drag is an upper specification, not an instruction to fish at that setting.${context.twoSpeed ? " Handle-turn estimates require a verified retrieve rate for the gear actually used; gear ratio alone is not inches per turn." : ""}`,
    faqBraid: `The ${reel.sku}'s capacity ratings tell you how much line fits, not which strength to fish. Match the braid to your rod, fishing method and drag setting, then check how much of that exact line fits. Leave enough line in reserve for the depth or distance you fish and a fish's run.`,
    faqCapacity: `${reel.displayName} has a published reference of ${anchorSummary}; the capacity table above includes the other published ratings. The diameter of the actual line, winding tension and fill level determine how closely your spool matches those figures.`,
    faqTopshot: "Yes, when a usable reference is available: select monofilament as the main line, enter the topshot length, and select braid as the backing. The result estimates the inner braid layer. Knots, splices and additional leader layers are not modeled.",
    sourceLinkLabel: `${reel.brand} manufacturer specifications`,
    seoTitle: `${reel.displayName} Line Capacity, Backing & Topshot - ReelCalc`,
    metaDescription: `${reel.displayName} (${reel.sku}) published mono and braid capacities, exact-model specs, and a calculator for full spool, backing and mono topshot planning.`
  };
}
