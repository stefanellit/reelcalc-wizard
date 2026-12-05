import { featureSentence } from "./features.mjs";
import { braidFaqAdvice } from "./braid-faq.mjs";
import { isConventional, isTwoSpeed, verifiedRetrieves, conventionalContext, conventionalPageContent, eligibleConventionalAnchors } from "./conventional.mjs";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function absoluteAsset(assetBase, path) {
  return `${String(assetBase).replace(/\/+$/, "")}/${String(path).replace(/^\/+/, "")}`;
}

const SIZE_GUIDE_RESOURCES = {
  2500: {
    label: "What Line Should I Put on a 2500 Spinning Reel?",
    path: "/blog/what-line-should-i-put-on-a-2500-spinning-reel"
  },
  3000: {
    label: "What Line Should I Put on a 3000 Spinning Reel?",
    path: "/blog/what-line-should-i-put-on-a-3000-spinning-reel"
  },
  4000: {
    label: "What Line Should I Put on a 4000 Spinning Reel?",
    path: "/blog/what-line-should-i-put-on-a-4000-spinning-reel"
  }
};

function resourcesForReel(reel, resources) {
  const size = Number(reel.recommendationSizeClass) ||
    Number(String(reel.sizeClass || "").match(/\d+/)?.[0] || 0);
  const baitcaster = isBaitcaster(reel);
  const conventional = isConventional(reel);
  const sizeGuide = baitcaster || conventional ? null : SIZE_GUIDE_RESOURCES[size];
  if (conventional) return [{ label: "Fishing Line Setup Guides", path: "/fishing-line-setup-guides" },
    ...resources.filter(resource => !["/conventional-reels", "/fishing-line-setup-guides"].includes(resource.path) && !/spinning|baitcast/i.test(`${resource.label} ${resource.path}`)).slice(0, 5)];
  const applicableResources = baitcaster
    ? resources.filter((resource) => !/spinning reel/i.test(String(resource.label || "")))
    : resources;
  return [...(sizeGuide ? [sizeGuide] : []), ...applicableResources.slice(0, 6)];
}

function isBaitcaster(reel) {
  if (isConventional(reel)) return false;
  return /baitcast|casting/.test(String(reel?.reelType || reel?.reel_type || "").toLowerCase());
}

function baitcasterFrameDescriptor(reel) {
  const reelClass = String(reel?.baitcasterClass || reel?.raw?.baitcaster_class || "standard").toLowerCase();
  const labels = {
    bfs: "bait-finesse",
    finesse: "finesse-oriented",
    standard: "standard low-profile",
    power: "power-class",
    deep_spool: "deep-spool",
    heavy_duty: "heavy-duty",
    saltwater_low_profile: "saltwater low-profile",
    round_casting: "round-frame"
  };
  return labels[reelClass] || "low-profile";
}

function formatCapacities(rows) {
  return rows.map((row) =>
    `${row.ratingLabel || `${row.lb} lb`} / ${row.capacityLabel || `${row.yards} yards`}`
  ).join(", ");
}

function formatGearRatio(value) {
  const ratio = String(value || "").trim();
  if (!ratio) return "";
  return /:\d+$/.test(ratio) ? ratio : `${ratio}:1`;
}

function naturalList(values) {
  const items = values.filter(Boolean);
  if (items.length <= 1) return items[0] || "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function humanizeReelType(value) {
  const normalized = String(value || "").toLowerCase().replace(/[_-]+/g, " ");
  if (normalized.includes("baitcast")) return "baitcasting reel";
  if (normalized.includes("inshore")) return "inshore spinning reel";
  if (normalized.includes("rear drag")) return "rear-drag spinning reel";
  if (normalized.includes("saltwater") || normalized === "sw spinning") {
    return "saltwater spinning reel";
  }
  if (normalized.includes("freshwater")) {
    return "freshwater spinning reel";
  }
  if (normalized.includes("spinning") || normalized.includes("front drag")) return "spinning reel";
  return "fishing reel";
}

function reelTypeLabelFor(reel, recommendation) {
  const uses = recommendation.useCases.join(" ").toLowerCase();
  const saltwater = /inshore|surf|saltwater|offshore|redfish|speckled trout|tarpon|cobia/.test(uses);
  const freshwater = /bass|walleye|trout|salmon|pike|catfish|panfish|freshwater/.test(uses);
  const label = humanizeReelType(reel.reelType);
  if (saltwater && freshwater) return label.replace(/^(?:freshwater|saltwater)\s+/, "");
  return saltwater ? label.replace(/^freshwater\s+/, "") : label;
}

function numericArticle(value) {
  return /^(?:8|11|18)/.test(String(value || "").trim()) ? "an" : "a";
}

function introProfile(reel, recommendation) {
  const publishedSize = Number(String(reel.sizeClass || "").match(/\d+/)?.[0] || 0);
  const size = Number(reel.recommendationSizeClass) || publishedSize;
  const uses = recommendation.useCases.join(" ").toLowerCase();

  if (isBaitcaster(reel)) {
    if (/bait finesse|bfs/.test(uses)) return "finesse";
    if (/swimbait|heavy cover|frog|big bait|flipping|pitching/.test(uses)) return "heavy";
    if (/inshore|saltwater|coastal/.test(uses)) return "inshore";
    return "freshwater";
  }

  if (size <= 1000 || (size <= 1500 && /ultralight|panfish|creek/.test(uses))) {
    return "ultralight";
  }
  if (recommendation.heavyDuty && /offshore|big saltwater|shark|tuna|large saltwater/.test(uses)) {
    return "offshore";
  }
  if (recommendation.heavyDuty && /surf|pier|heavy bait/.test(uses)) {
    return "surf";
  }
  if (recommendation.heavyDuty && /inshore|saltwater|redfish|speckled trout|tarpon|cobia/.test(uses)) {
    return "big-inshore";
  }
  if (size >= 4000 && /salmon/.test(uses)) return "salmon";
  if (/inshore|saltwater|redfish|speckled trout|tarpon|cobia/.test(uses)) return "inshore";
  if (size >= 3000 && /catfish|carp/.test(uses)) return "catfish";
  if (/pike|muskie|musky/.test(uses)) return "pike";
  if (size <= 2500 && /trout|panfish|finesse|light/.test(uses)) return "finesse";
  if (/bass|walleye|freshwater/.test(uses)) return "freshwater";
  if (recommendation.heavyDuty) return "heavy";
  if (size >= 5000) return "large";
  return "general";
}

function baitcasterRetrieveGuidance(reel) {
  const gearRatio = Number(String(reel.gearRatio || "").match(/\d+(?:\.\d+)?/)?.[0] || 0);
  if (gearRatio > 0 && gearRatio <= 6.4) {
    return `Its ${reel.retrieveIn}-inch pickup favors controlled cadence with crankbaits and steady moving presentations.`;
  }
  if (gearRatio > 0 && gearRatio <= 7.6) {
    return `Its ${reel.retrieveIn}-inch pickup is the versatile middle ground for jigs, soft plastics, topwater, and moving baits.`;
  }
  if (gearRatio > 7.6) {
    return `Its ${reel.retrieveIn}-inch pickup gathers slack quickly after pitches, frog strikes, and casts toward cover.`;
  }
  return "";
}

export function buildIntro(reel, recommendation, featureProfile) {
  const reelTypeLabel = reelTypeLabelFor(reel, recommendation);
  const sizeDescriptor = isBaitcaster(reel)
    ? baitcasterFrameDescriptor(reel)
    : `${reel.sizeClass}-size`;
  const sizeArticle = numericArticle(sizeDescriptor);
  const opener = `The ${reel.displayName} (${reel.sku}) is ${sizeArticle} ${sizeDescriptor} ${reelTypeLabel}.`;
  const observations = {
    ultralight: "For small lures, start with line that suits your rod and check its diameter as well as its pound test.",
    finesse: "For a finesse setup, match your line to the rod, lighter lures, and cover you're fishing.",
    freshwater: "Start with the lures and cover you fish most when choosing your line.",
    inshore: "Match your main line and leader to the fish and structure you expect to encounter.",
    "big-inshore": "Heavier line takes up more spool space, so allow enough length for the structure and fish you're targeting.",
    pike: "Choose your main line and leader for the lures and fish you're targeting, with enough line left for a run.",
    catfish: "When you're setting up for bait fishing, allow for the distance to your bait and the extra line you want left on the spool.",
    salmon: "For fishing in current, allow enough line for your cast or drift with some left for a fish's run.",
    surf: "For surf or pier fishing, allow enough line for your cast with some left for a fish's run.",
    offshore: "Allow enough main line for the depth you're fishing and the runs you expect from the fish you're targeting.",
    heavy: "With heavier line, check how much will fit and leave enough length for the fishing you plan to do.",
    large: "Choose your line for the fishing you do, rather than assuming a larger reel needs heavier line.",
    general: "Match your line to your rod and the fishing you do, then check its diameter before buying a spool."
  };
  const profile = introProfile(reel, recommendation);
  const setupOptions = [
    "Use the line suggestions and preloaded calculator below to plan a full spool of main line or a shorter length over optional backing.",
    "The calculator below is set up for this exact reel: estimate a full spool of your chosen main line, or add backing underneath a shorter amount.",
    "Explore line options below, then use this reel's preloaded calculator for either a full spool of main line or a setup with backing underneath.",
    "Fill the spool with main line, or use backing under the amount you want to fish. The preloaded calculator below helps estimate either setup for this reel."
  ];
  // Keep copy choices stable across builds and independent of catalog ordering.
  const copyKey = `${reel.brand}|${reel.model}|${reel.sku}`;
  const optionIndex = [...copyKey].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % setupOptions.length;

  const approvedIntroTerms = (featureProfile?.terms || []).slice(0, 2);
  const verifiedFeatureSentence = featureSentence({ ...featureProfile, terms: approvedIntroTerms });
  const verifiedSpecificationSentence = Object.keys(reel.unavailableSpecs || {}).length
    ? `Its published monofilament reference is ${reel.ratedLineLb} lb / ${reel.capacityYards} yards.`
    : `It weighs ${reel.weightOz} oz, brings in ${reel.retrieveIn} inches of line with each handle turn, and has a listed maximum drag of ${reel.maxDragLb} lb.`;
  const marketSentence = /^(?:JP|JDM|Japan)$/i.test(String(reel.marketRegion || ""))
    ? `This page follows the exact Japanese-market ${reel.sku} specifications rather than a similarly named U.S. model.`
    : "";
  const detailMode = verifiedFeatureSentence ? "verified-features" : "verified-specifications";
  return {
    text: [
      opener,
      marketSentence,
      verifiedFeatureSentence || verifiedSpecificationSentence,
      observations[profile],
      setupOptions[optionIndex]
    ].filter(Boolean).join(" "),
    variant: `${profile}-angler-${verifiedFeatureSentence ? `t${approvedIntroTerms.length}` : "spec"}-choice${optionIndex + 1}`,
    detailMode,
    featureNames: approvedIntroTerms.map((term) => term.name),
    evidenceSource: featureProfile?.sourceUrl || reel.sourceUrl,
    evidenceKey: featureProfile?.key || `${reel.brand}|${reel.model}`
  };
}

function tableRows(rows, cells) {
  return rows.map((row) =>
    `<tr>${cells.map((cell) => `<td>${escapeHtml(cell(row))}</td>`).join("")}</tr>`
  ).join("\n");
}

function linkList(items) {
  return items.map((item) =>
    `<li><a href="${escapeHtml(item.path)}">${escapeHtml(item.label)}</a></li>`
  ).join("\n");
}

export function buildPageModel({
  reel,
  page,
  registry,
  recommendation,
  calculatorDefaults,
  capacityRows,
  related,
  featureProfile
}) {
  const exactName = reel.displayName;
  const baitcaster = isBaitcaster(reel);
  const conventional = isConventional(reel);
  const pageName = baitcaster || conventional ? exactName : `${reel.brand} ${reel.model} ${reel.sizeClass}`;
  const wizardUrl = `${registry.wizardPath}?reel=${encodeURIComponent(reel.id)}`;
  const comparisonUrl = `${registry.comparisonPath || "/reel-comparison"}?reel1=${encodeURIComponent(reel.id)}`;
  const monoText = formatCapacities(capacityRows.filter((row) => row.type === "Monofilament"));
  const braidText = formatCapacities(capacityRows.filter((row) => row.type !== "Monofilament"));
  const capacityIntro = monoText
    ? `${reel.brand} lists the monofilament capacities as ${monoText}.${braidText ? ` The published braid ratings are ${braidText}.` : ""} These factory ratings establish the spool's baseline, while the calculator adjusts the estimate for the diameter of the line you select.`
    : `${reel.brand} publishes braid capacity for this exact model as ${braidText}. No monofilament capacity is listed in the cited specification, so ReelCalc keeps the published braid rating as the calculator's verified baseline instead of inventing a mono rating.`;
  const faqCapacity = monoText
    ? `The reel is published at ${monoText}.${braidText ? ` Its listed braid ratings are ${braidText}.` : ""} Actual capacity can vary with the diameter of the exact line selected.`
    : `The cited specification publishes ${braidText} for this exact reel. Actual capacity can vary with the diameter of the exact braid selected.`;
  const heavyDuty = recommendation.heavyDuty;
  const gearRatio = formatGearRatio(reel.gearRatio);
  const reelTypeLabel = reelTypeLabelFor(reel, recommendation);
  const introModel = buildIntro(reel, recommendation, featureProfile);

  const model = {
    reel,
    page,
    registry,
    recommendation,
    calculatorDefaults,
    capacityRows,
    realWorldTest: page.realWorldTest || null,
    related: related.map((item) => ({
      label: `${item.reel.brand} ${item.reel.model} ${item.reel.size_label || item.reel.size_class} Line Capacity & Setup Guide`,
      path: item.path,
      reelId: item.reelId
    })),
    resources: resourcesForReel(reel, registry.resources),
    pageTitle: `${exactName} Line Capacity & Reel Setup Guide`,
    suggestedUrl: `${registry.siteBaseUrl}${page.path}`,
    seoTitle: `${pageName} Line Capacity, Specs & Best Line - ReelCalc`,
    metaDescription: `${pageName} line capacity, specifications, recommended line sizes, backing guidance, and a pre-loaded ReelCalc spool calculator.`,
    wizardUrl,
    comparisonUrl,
    sourceLinkLabel: /official/i.test(String(reel.sourceName || ""))
      ? `${reel.brand}'s official ${/^(?:JP|JDM|Japan)$/i.test(String(reel.marketRegion || "")) ? "Japanese" : "U.S."} product specifications`
      : (reel.sourceName || "the published product specifications"),
    monoText,
    braidText,
    intro: introModel.text,
    introVariant: introModel.variant,
    introDetailMode: introModel.detailMode,
    introFeatureNames: introModel.featureNames,
    introEvidenceSource: introModel.evidenceSource,
    introEvidenceKey: introModel.evidenceKey,
    who: baitcaster
      ? `This baitcaster makes the most sense for anglers fishing ${naturalList(recommendation.useCases)}. Its spool holds practical casting-line amounts without the bulk of a deep conventional reel. Use ${recommendation.monoRange} for a straightforward main line, or ${recommendation.braidRange} when you want more strength for the same diameter and can manage braid carefully on the spool.`
      : heavyDuty
      ? `This reel makes the most sense for anglers fishing ${naturalList(recommendation.useCases)}. Its deep spool is designed around heavy line and substantial reserve, so ${recommendation.braidRange} over monofilament backing is usually more practical than filling the entire spool with premium braid. Anglers who prefer a straight-line setup can use the published ${recommendation.monoRange} range.`
      : `This reel makes the most sense for anglers fishing ${naturalList(recommendation.useCases)}. Its published capacity gives you room to choose between a simple ${recommendation.monoRange} setup or a thinner ${recommendation.braidRange} setup with a leader. That flexibility is useful when the same reel may see light presentations one day and stronger fish or mixed cover the next.`,
    calculatorIntro: `This calculator is pre-loaded for the exact ${reel.displayName}. Choose the actual line you plan to spool and ReelCalc automatically uses the appropriate published mono or braid capacity. In backing mode, the suggested main-line amount adjusts when needed to leave practical room for backing. ${reel.retrieveIn > 0 ? `The ${reel.retrieveIn}-inch retrieve is also loaded for the handle-turn estimate.` : 'A verified retrieve rate is not available, so no handle-turn estimate is preloaded.'}`,
    setupIntro: baitcaster
      ? `A practical starting point for the ${exactName} is ${recommendation.primarySetup}. A short mono base can prevent braid from slipping and can reduce how much premium line is needed, but this compact spool does not require a large backing layer. Since two lines with the same pound-test label can have different diameters, use the listed diameter of the exact line whenever it is available.`
      : `A practical starting point for the ${exactName} is ${recommendation.primarySetup}. Backing lets you put the useful amount of working line on top without filling the entire spool with premium line. Since two lines with the same pound-test label can have different diameters, use the listed diameter of the exact line whenever it is available.`,
    capacityIntro,
    specsIntro: Object.keys(reel.unavailableSpecs || {}).length
      ? `Published specifications are shown below. Unconfirmed specifications are labeled rather than estimated; they are not needed for the line-capacity calculation.`
      : baitcaster
      ? `The ${exactName} uses a ${gearRatio} gear ratio. ${baitcasterRetrieveGuidance(reel)} It weighs ${reel.weightOz} oz and has a published maximum drag of ${reel.maxDragLb} lb. Maximum drag is the reel's upper rating, not a suggestion to fish every setup at that setting.`
      : heavyDuty
      ? `The ${exactName} uses a ${gearRatio} gear ratio and retrieves ${reel.retrieveIn} inches per handle turn. It weighs ${reel.weightOz} oz and has a published maximum drag of ${reel.maxDragLb} lb, reflecting its focus on capacity and pulling power rather than light-tackle handling. Maximum drag is the reel's upper rating, not a suggestion to fish every setup at that setting.`
      : `The ${exactName} uses a ${gearRatio} gear ratio and retrieves ${reel.retrieveIn} inches per handle turn, which helps pick up slack without making the reel oversized for its intended uses. It weighs ${reel.weightOz} oz and has a published maximum drag of ${reel.maxDragLb} lb. Maximum drag is the reel's upper rating, not a suggestion to fish every setup at that setting.`,
    faqBraid: braidFaqAdvice(reel, recommendation).text,
    faqCapacity
  };
  return conventional ? { ...model, ...conventionalPageContent(reel, capacityRows) } : model;
}

export function renderSquarespaceBlock(model, assetBase) {
  const { reel, recommendation, capacityRows } = model;
  const conventional = isConventional(reel);
  const context = conventional ? conventionalContext(reel) : null;
  const relatedLinks = model.related.length
    ? `<ul class="reelcalc-link-list">${linkList(model.related)}</ul>`
    : "<p>No verified related reel-page links are registered yet.</p>";
  const resourceLinks = `<ul class="reelcalc-link-list">${linkList(model.resources)}</ul>`;
  const realWorldTestSection = model.realWorldTest
    ? `
  <section class="reelcalc-page-section reelcalc-real-world-test-callout" data-section="real-world-test" data-test-id="${escapeHtml(model.realWorldTest.testId || "")}">
    <div class="reelcalc-page-content reelcalc-page-content--narrow">
      <h2>${escapeHtml(model.realWorldTest.heading)}</h2>
      <p>${escapeHtml(model.realWorldTest.summary)}</p>
      <a class="reelcalc-page-button reelcalc-page-button--secondary" data-link-placement="reel_page_after_calculator" href="${escapeHtml(model.realWorldTest.path)}">${escapeHtml(model.realWorldTest.linkLabel)}</a>
    </div>
  </section>
`
    : "";
  const setupRows = tableRows(model.setupRows || recommendation.rows, [
    (row) => row.use,
    (row) => row.setup
  ]);
  const capacityTableRows = tableRows(capacityRows, [
    (row) => row.type,
    (row) => row.ratingLabel || `${row.lb} lb`,
    (row) => row.capacityLabel || `${row.yards} yards`
  ]);
  const specs = [
    ["Exact model", reel.sku],
    ["Reel size", reel.sizeLabel],
    ...(isBaitcaster(reel) ? [["Retrieve hand", reel.retrieveHand || "Not specified"]] : []),
    ...(conventional ? [
      ["Reel category", "Conventional"],
      ["Drag system", context.drag || "Not verified"],
      ["Levelwind", context.levelwind || "Not verified"],
      ["Spool configuration", context.spool || "Not specified"],
      ["Retrieve hand", reel.retrieveHand || "Not specified"],
      ...(reel.raw.generation ? [["Generation", reel.raw.generation]] : [])
    ] : []),
    ["Gear ratio", conventional ? reel.gearRatio || "Not verified" : formatGearRatio(reel.gearRatio)],
    ["Line retrieve", conventional && isTwoSpeed(reel)
      ? verifiedRetrieves(reel).map(row => `${row.gear}: ${row.inches} inches per crank`).join("; ") || "Gear-specific retrieve not verified"
      : reel.retrieveIn > 0 ? `${reel.retrieveIn} inches per crank` : reel.unavailableSpecs?.line_retrieve_in || "Not verified"],
    ["Weight", reel.weightOz > 0 ? `${reel.weightOz} oz` : reel.unavailableSpecs?.weight_oz || "Not verified"],
    ["Maximum drag", reel.maxDragLb > 0 ? `${reel.maxDragLb} lb` : reel.unavailableSpecs?.max_drag_lb || "Not verified"],
    ["Bearings", reel.bearings || "Not verified"],
    ["Mono capacity", model.monoText || "Not published in the trusted record"],
    ["Braid capacity", model.braidText || "Not published in the trusted record"]
  ];
  const specsRows = specs.map(([label, value]) =>
    `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`
  ).join("\n");
  const cssUrl = absoluteAsset(assetBase, conventional ? "css/reel-page.css?v=conventional-pages-20261205" : "css/reel-page.css?v=4");
  const calculatorUrl = absoluteAsset(assetBase, "js/reel-page-calculator.js" + (conventional ? "?v=conventional-pages-20261205" : ""));
  const runtimeUrl = absoluteAsset(assetBase, conventional ? "js/reel-page-runtime.js?v=conventional-pages-20261205" : "js/reel-page-runtime.js?v=3");
  const diameterSources = conventional ? [...new Set(eligibleConventionalAnchors(reel).map(row => row.source_url).filter(url => /^https:\/\//.test(url || "")))] : [];
  const diameterSourceLinks = diameterSources.map(url => ` <a href="${escapeHtml(url)}" rel="nofollow noopener" target="_blank">Manufacturer diameter-and-length ratings</a>.`).join("");

  const structuredData = conventional ? `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": model.suggestedUrl, url: model.suggestedUrl, name: model.pageTitle, description: model.metaDescription },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${model.registry.siteBaseUrl}/` },
        { "@type": "ListItem", position: 2, name: "Fishing Line Setup Guides", item: `${model.registry.siteBaseUrl}/fishing-line-setup-guides` },
        { "@type": "ListItem", position: 3, name: reel.displayName, item: model.suggestedUrl }
      ] },
      { "@type": "FAQPage", mainEntity: [
        [`How Much Line Does the ${reel.displayName} Hold?`, model.faqCapacity],
        ["Can I calculate braid backing under a monofilament topshot?", model.faqTopshot]
      ].map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) }
    ]
  }).replace(/</g, "\\u003c")}</script>` : "";
  const block = `<!-- ReelCalc generated reel page: ${escapeHtml(reel.id)} -->
<link rel="stylesheet" href="${escapeHtml(cssUrl)}">
<article
  class="reelcalc-reel-page"
  data-reel-id="${escapeHtml(reel.id)}"
  ${conventional ? `data-reel-category="conventional" data-reel-brand="${escapeHtml(reel.brand)}" data-reel-model="${escapeHtml(reel.model)}" data-reel-size="${escapeHtml(reel.sizeLabel)}"` : ""}
  data-capacity-yards="${escapeHtml(reel.capacityYards)}"
  data-rated-line-lb="${escapeHtml(reel.ratedLineLb)}">
  <section class="reelcalc-page-section" data-section="introduction">
    <div class="reelcalc-page-content">
      ${conventional ? `<nav class="reelcalc-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> &gt; <a href="/fishing-line-setup-guides">Setup Guides</a> &gt; <span aria-current="page">${escapeHtml(reel.displayName)}</span></nav>` : ""}
      <img
        class="reelcalc-product-image"
        src="${escapeHtml(model.page.imageUrl)}"
        alt="${escapeHtml(model.page.imageAlt)}"
        width="481"
        height="481"
        referrerpolicy="no-referrer"
        loading="eager">
      <p class="reelcalc-page-kicker">ReelCalc Reel Setup Guide</p>
      <h1>${escapeHtml(model.pageTitle)}</h1>
      <p class="reelcalc-page-summary">${escapeHtml(model.intro)}</p>
    </div>
  </section>

  <section class="reelcalc-page-section" data-section="quick-answer">
    <div class="reelcalc-page-content reelcalc-page-content--narrow">
      <h2>Quick Answer: ${conventional ? "Line Capacity for" : "Best Line for"} the ${escapeHtml(reel.displayName)}</h2>
      <div class="reelcalc-page-quick-answer">
        ${conventional ? "" : `<p><strong>Best overall range:</strong> ${escapeHtml(recommendation.braidRange)}</p>
        <p><strong>Simple alternative:</strong> ${escapeHtml(recommendation.monoRange)}</p>`}
        <p>${escapeHtml([recommendation.quickAnswer, model.page.quickAnswerNote].filter(Boolean).join(" "))}</p>
      </div>
      <p><a href="${escapeHtml(model.wizardUrl)}">Open this exact reel in the Reel Setup Wizard.</a></p>
    </div>
  </section>

  <section class="reelcalc-page-section" data-section="who-is-this-reel-for">
    <div class="reelcalc-page-content reelcalc-page-content--narrow">
      <h2>Who Is the ${escapeHtml(reel.displayName)} For?</h2>
      <p>${escapeHtml(model.who)}</p>
    </div>
  </section>

  <section class="reelcalc-page-section" data-section="calculator">
    <div class="reelcalc-page-content">
      <h2>Use the Pre-Loaded ${escapeHtml(model.calculatorHeading || (isBaitcaster(reel) ? reel.displayName : `${reel.model} ${reel.sizeClass}`))} ReelCalc Calculator</h2>
      <p>${escapeHtml(model.calculatorIntro)}</p>
      <div
        data-reelcalc-calculator
        data-reel-id="${escapeHtml(reel.id)}"
        ${conventional ? `data-reel-category="conventional" data-default-mode="capacity" data-reels-url="${escapeHtml(absoluteAsset(assetBase, "data/conventional-guide-reels.json"))}"` : ""}
        data-main-line-lb="${escapeHtml(model.calculatorDefaults.mainLineLb)}"
        data-main-line-yards="${escapeHtml(model.calculatorDefaults.mainLineYards)}"
        data-main-line-diameter-in="${escapeHtml(model.calculatorDefaults.mainLineDiameterIn)}"
        data-backing-lb="${escapeHtml(model.calculatorDefaults.backingLb)}"
        data-backing-diameter-in="${escapeHtml(model.calculatorDefaults.backingDiameterIn)}"
      ></div>
    </div>
  </section>
${realWorldTestSection}

  <section class="reelcalc-page-section" data-section="best-line-setup">
    <div class="reelcalc-page-content">
      <h2>${conventional ? "Line Setup Planning" : "Best Line Setup"} for the ${escapeHtml(reel.displayName)}</h2>
      <p>${escapeHtml(model.setupIntro)}</p>
      <div class="reelcalc-table-wrap">
        <table>
          <thead><tr><th>${conventional ? "Configuration" : "Fishing Use"}</th><th>${conventional ? "Line Planning" : "Suggested Line Setup"}</th></tr></thead>
          <tbody>${setupRows}</tbody>
        </table>
      </div>
      <div
        class="reelcalc-affiliate-area"
        data-reelcalc-affiliates
        data-affiliate-kind="line"
        data-reel-id="${escapeHtml(reel.id)}"
        hidden></div>
    </div>
  </section>

  <section class="reelcalc-page-section" data-section="line-capacity">
    <div class="reelcalc-page-content">
      <h2>${escapeHtml(reel.displayName)} Line Capacity</h2>
      <p>${escapeHtml(model.capacityIntro)}</p>
      <div class="reelcalc-table-wrap">
        <table>
          <thead><tr><th>Line Type</th><th>Line Rating</th><th>Capacity</th></tr></thead>
          <tbody>${capacityTableRows}</tbody>
        </table>
      </div>
    </div>
  </section>

  <section class="reelcalc-page-section" data-section="specifications">
    <div class="reelcalc-page-content">
      <h2>${escapeHtml(reel.displayName)} Specs</h2>
      <p>${escapeHtml(model.specsIntro)}</p>
      <div class="reelcalc-table-wrap">
        <table>
          <thead><tr><th>Specification</th><th>${escapeHtml(reel.displayName)}</th></tr></thead>
          <tbody>${specsRows}</tbody>
        </table>
      </div>
      <p class="reelcalc-source-note">Specifications checked against <a href="${escapeHtml(reel.sourceUrl)}" rel="nofollow noopener" target="_blank">${escapeHtml(model.sourceLinkLabel)}</a>.${diameterSourceLinks}</p>
      <div
        class="reelcalc-affiliate-area"
        data-reelcalc-affiliates
        data-affiliate-kind="reel"
        data-reel-id="${escapeHtml(reel.id)}"
        hidden></div>
    </div>
  </section>

  <section class="reelcalc-page-section" data-section="faqs">
    <div class="reelcalc-page-content reelcalc-page-content--narrow">
      <h2>${escapeHtml(reel.displayName)} FAQs</h2>
      <h3>${conventional ? "How Should I Choose Braid for" : "What Size Braid Is Best for"} the ${escapeHtml(reel.displayName)}?</h3>
      <p>${escapeHtml(model.faqBraid)}</p>
      <h3>How Much Line Does the ${escapeHtml(reel.displayName)} Hold?</h3>
      <p>${escapeHtml(model.faqCapacity)}</p>
      ${conventional ? `<h3>Can I calculate braid backing under a monofilament topshot?</h3><p>${escapeHtml(model.faqTopshot)}</p>` : ""}
    </div>
  </section>

  <section class="reelcalc-page-section" data-section="related-resources">
    <div class="reelcalc-page-content">
      <h2>Related Reel Pages and ReelCalc Resources</h2>
      <h3>${conventional ? "More Conventional Reel Guides" : "Compare Similar Reels"}</h3>
      ${relatedLinks}
      <h3>Helpful Resources</h3>
      ${resourceLinks}
    </div>
  </section>

  <section class="reelcalc-page-section reelcalc-page-cta" data-section="wizard-cta">
    <div class="reelcalc-page-content">
      <h2>Build Your ${escapeHtml(reel.displayName)} Line Setup</h2>
      <p>${conventional ? "Open the Reel Setup Wizard with this exact reel selected for line capacity and two-layer backing calculations." : "Open the Reel Setup Wizard with this exact reel already selected for a guided line and backing recommendation."}</p>
      <div class="reelcalc-page-actions">
        <a class="reelcalc-page-button" href="${escapeHtml(model.wizardUrl)}">Open This Reel in the Setup Wizard</a>
        <a class="reelcalc-page-button reelcalc-page-button--secondary reelcalc-comparison-link" data-reel-id="${escapeHtml(reel.id)}" data-link-placement="page_cta" href="${escapeHtml(model.comparisonUrl)}">Compare This Reel</a>
      </div>
    </div>
  </section>
</article>
${structuredData}
<script src="${escapeHtml(calculatorUrl)}"></script>
<script src="${escapeHtml(runtimeUrl)}"></script>`;
  return conventional ? block.replace(/^[\t ]+(?=\r?$)/gm, "") : block;
}

export function renderPreviewDocument(model, block) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(model.pageTitle)} - Local Preview</title>
  <meta name="description" content="${escapeHtml(model.metaDescription)}">
  ${model.conventional ? `<link rel="canonical" href="${escapeHtml(model.suggestedUrl)}">` : ""}
  <style>
    body { margin: 0; padding: 34px 0; font-family: Arial, sans-serif; color: #1f2528; }
  </style>
</head>
<body>
${block}
</body>
</html>`;
}
