import assert from 'node:assert/strict';

export const batch = 'offshore-hollow-core-2026-12-10';
export const article = {
  label: 'Best Line Setup for Conventional Reels: Braid, Mono and Topshots',
  url: 'https://www.reelcalc.com/blog/best-line-setup-for-conventional-reels',
  publishedDate: '2026-12-07',
  checkedAt: '2026-12-10',
  verification: 'Opened the live article from the live /blog index; matched its title and Dec 7 date.',
  discoveryUrl: 'https://www.reelcalc.com/blog'
};

// Identity aliases are not evidence of specifications or permission to publish.
export const families = [
  { id: 'cortland-c16', brand: 'Cortland', models: ['C16 Super Braid', 'C16', 'C-16 Super Braid'],
    name: 'Cortland C16 Super Braid', shortName: 'C16', hosts: ['cortlandline.com'],
    focus: 'Leave room for the topshot, not just the braid',
    summary: 'Cortland C16 is a 16-carrier hollow braid for a conventional offshore setup with a spliced connection. If you are putting mono or fluorocarbon above it, plan that topshot first: it takes up space that would otherwise hold braid. Use the diameter chart and your exact reel to estimate the braid underneath.',
    distinction: 'C16 is not C12, and separate wind-on leader material is not a main-line spool.' },
  { id: 'cortland-c12', brand: 'Cortland', models: ['C12 Super Braid', 'C12', 'C-12 Super Braid'],
    name: 'Cortland C12 Super Braid', shortName: 'C12', hosts: ['cortlandline.com'],
    focus: 'C12 and C16 are not the same line',
    summary: 'Cortland C12 uses a 12-carrier hollow construction. Its 60 and 80 lb listed diameters differ from C16 at those strengths, so changing families can change the estimated fill even when the pound test stays the same. Start with the C12 strength you intend to fish, then allow for your topshot and reserve braid.',
    distinction: 'Do not borrow C16 diameters, package lengths or carrier counts for C12.' },
  { id: 'seaguar-threadlock', brand: 'Seaguar', models: ['Threadlock', 'Threadlock Hollow Core', 'Threadlock Hollow Core Braid'],
    name: 'Seaguar Threadlock', shortName: 'Threadlock', hosts: ['seaguar.com'],
    focus: 'Plan the Threadlock and topshot together',
    summary: 'Seaguar Threadlock is a 16-strand hollow braid offered here in 600- and 2,500-yard packages. That is the amount on the retail spool, not the amount your reel needs. Choose your strength for the tackle and fishing, then use the listed diameter to estimate a full braid fill or the reserve below a mono topshot.',
    distinction: 'Threadlock is a separate family from Seaguar solid braids and fluorocarbon leader material.' },
  { id: 'diamond-generation-3-hollow-core', brand: 'Diamond', brands: ['Diamond Fishing Products'], models: ['Generation 3 Hollow Core', 'Generation 3 Hollow Core Braid', 'Diamond Generation 3 Hollow Core Braid', 'Generation III Hollow Core', 'Generation 3'],
    name: 'Diamond Generation 3 Hollow Core', shortName: 'Generation 3 Hollow Core', hosts: ['diamondfishing.com'],
    focus: 'Match the Generation 3 strength and package',
    summary: 'Diamond Generation 3 uses a 16-carrier hollow construction for spliced offshore line systems. The 30 and 40 lb versions have a different package and color selection from the heavier strengths. Check the chart for the line you are actually buying, then plan the working topshot and braid reserve for your conventional reel.',
    distinction: 'Keep Generation 3 hollow-core records separate from earlier generations and solid-core Diamond lines.' },
  { id: 'fins-hollow-core', brand: 'FINS', models: ['Hollow Core', 'Hollow Core Braid', 'Hollow Core Fishing Braid'],
    name: 'FINS Hollow Core', shortName: 'FINS Hollow Core', hosts: ['finsfishing.com'],
    focus: 'Choose the working length before the bulk spool',
    summary: 'FINS Hollow Core spans 60 through 300 lb in this chart, with Yellow, White and Metered versions. The 250 and 300 lb lines do not have the same package choices as the lighter strengths. Plan the braid and topshot around the reel and fishing depth first, then compare the available packages.',
    distinction: 'Do not transfer specifications from other FINS constructions or assume every color has every package length.' },
  { id: 'tuf-line-guides-choice-hollow', brand: 'TUF-Line', models: ["Guide's Choice Hollow", "Guide's Choice", "Guide's Choice Hollow Core", 'Guides Choice Hollow', 'Guides Choice'],
    name: "TUF-Line Guide's Choice Hollow", shortName: "Guide's Choice Hollow", hosts: ['mustad-fishing.com', 'tuf-line.com'],
    focus: 'Check the exact Guide\'s Choice package',
    summary: 'TUF-Line Guide\'s Choice Hollow can be used in a conventional braid-and-topshot system, but its package choices need a close look. The verified US listing pairs 150 lb with a 300-yard package, while the other strengths shown here have 2,500-yard packages. Use the exact strength and diameter, not a neighboring package label, to plan your fill.',
    distinction: 'Do not mix regional package lists, solid TUF-Line braids or an unverified hollow-core strength.' }
];

const key = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function familyFor(row) {
  if (!row || typeof row !== 'object') return undefined;
  return families.find(f => [f.brand, ...(f.brands || [])].some(brand => key(brand) === key(row.brand)) && f.models.some(model => key(model) === key(row.model)));
}

export function manufacturerUrl(value, family) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      family.hosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host));
  } catch { return false; }
}

const numericText = value => typeof value === 'string' && /^\d*\.?\d+$/.test(value) && Number(value) > 0;
export function validateRow(row, family, manufacturerAssets = [], reviewedPackageSources = []) {
  assert(family && familyFor(row)?.id === family.id, 'Unrecognized family identity');
  assert(/^[a-z0-9][a-z0-9-]+$/.test(row.id), 'Missing stable catalog line ID');
  assert(row.type === 'Braid' && row.construction === 'hollow-core' && row.role === 'mainline', 'Not verified hollow-core main line');
  assert(Number.isFinite(row.lb) && row.lb > 0 && Number.isFinite(row.dia_in) && row.dia_in > 0 && Number.isFinite(row.dia_mm) && row.dia_mm > 0, 'Missing numeric specification');
  assert(typeof row.source_scope_label === 'string' && row.source_scope_label.trim(), 'Explicit source scope required');
  assert(row.diameter_source === 'manufacturer', 'Manufacturer diameter evidence required');
  assert(manufacturerUrl(row.product_source_url, family), 'Missing manufacturer product URL');
  assert(manufacturerUrl(row.diameter_source_url, family) || manufacturerAssets.includes(row.diameter_source_url), 'Missing reviewed manufacturer diameter URL');
  const raw = row.published_diameter || {};
  assert(numericText(raw.inches) || numericText(raw.millimeters), 'Raw printed diameter strings required');
  if (raw.inches != null) assert(numericText(raw.inches) && Number(raw.inches) === row.dia_in, 'Printed inches disagree with calculation diameter');
  if (raw.millimeters != null) assert(numericText(raw.millimeters) && Number(raw.millimeters) === row.dia_mm, 'Printed millimeters disagree with catalog diameter');
  assert(['published-pair', 'published-inches', 'published-mm'].includes(row.diameter_basis), 'Explicit supported diameter basis required');
  if (row.diameter_basis === 'published-pair') assert(numericText(raw.inches) && numericText(raw.millimeters), 'Published pair requires both printed values');
  if (row.diameter_basis === 'published-inches') assert(numericText(raw.inches), 'Missing published inches');
  if (row.diameter_basis === 'published-mm') assert(numericText(raw.millimeters), 'Missing published millimeters');
  if (row.diameter_basis === 'published-mm') assert(Math.abs(row.dia_in - row.dia_mm / 25.4) <= 0.000001, 'Unexplained millimeter-to-inch conversion');
  if (row.diameter_basis === 'published-inches') assert(Math.abs(row.dia_mm - row.dia_in * 25.4) <= 0.00051, 'Unexplained inch-to-millimeter conversion');
  if (row.diameter_basis === 'published-pair') {
    const rounding = value => 10 ** -(value.split('.')[1]?.length || 0) / 2;
    assert(Math.abs(row.dia_in * 25.4 - row.dia_mm) <= rounding(raw.inches) * 25.4 + rounding(raw.millimeters) + 1e-9, 'Printed pair exceeds its rounding precision');
  }
  assert(row.retail_spools_verified === true && row.spool_sizes_yd?.length && row.retail_packages?.length, 'Strength-specific verified packages required');
  assert(row.spool_sizes_yd.every(n => Number.isFinite(n) && n > 0), 'Invalid package length');
  assert(new Set(row.spool_sizes_yd).size === row.spool_sizes_yd.length, 'Duplicate package length');
  for (const pack of row.retail_packages) {
    assert(Number.isFinite(pack.yards) && row.spool_sizes_yd.includes(pack.yards), 'Package missing from strength list');
    assert(manufacturerUrl(pack.source_url, family) || reviewedPackageSources.includes(pack.source_url), 'Package needs reviewed exact-source evidence');
    assert(new URL(pack.source_url).protocol === 'https:', 'Package source must use HTTPS');
    if (pack.meters != null) assert(Number.isFinite(pack.meters) && pack.meters > 0, 'Invalid printed metric package');
  }
  assert(row.spool_sizes_yd.every(yards => row.retail_packages.some(pack => pack.yards === yards)), 'Package evidence missing for a length');
  assert(row.recommendation_eligible === false && (row.calibration_eligible === false || row.reference_calibration_eligible === false) &&
    row.calibration_eligible !== true && row.reference_calibration_eligible !== true, 'Specialist eligibility flags must be explicit');
  return row;
}

export function packageLabel(pack) {
  return pack.meters ? `${pack.meters} m (about ${pack.yards} yd)` : `${pack.yards} yd`;
}

export const reelIds = ['penn-international-visx-50-int50visx', 'shimano-tiagra-50wa-ti50wa', 'okuma-makaira-lever-drag-20ii-mk-20ii'];
export function relatedReels(registry) {
  return reelIds.flatMap(id => {
    const page = registry.pages.find(item => item.reelId === id && item.verifiedLive === true);
    if (!page || !/^\/reel-pages\/p\/[a-z0-9-]+$/.test(page.path)) return [];
    const r = page.directoryReel;
    if (!r || !/conventional/.test(r.reel_type)) return [];
    return [{ reelId: id, label: [r.brand, r.model, r.size_label].join(' '), url: 'https://www.reelcalc.com' + page.path,
      verification: 'data/reel-pages.json verifiedLive=true; exact conventional model. Not a line-pairing recommendation.' }];
  });
}

export function createProduct(family, rows, image, catalog, reelLinks) {
  assert(rows.length, 'No verified rows');
  assert(rows.every(row => row.brand === rows[0].brand && row.model === rows[0].model), 'Native family identity must be consistent');
  const scopes = [...new Set(rows.map(row => row.source_scope_label).filter(Boolean))];
  const scope = scopes.length === 1 ? scopes[0] : 'Strength-specific colors and packages; see the exact package evidence below';
  const counts = [...new Set(rows.map(row => row.strands).filter(Number.isInteger))];
  const construction = rows.every(row => Number.isInteger(row.strands)) && counts.length === 1
    ? `${counts[0]}-carrier hollow-core braid` : 'Hollow-core braid (carrier count not verified)';
  const sources = [...new Set(rows.flatMap(row => [row.product_source_url, row.diameter_source_url]))].map(url => ({
    label: `${family.brand} manufacturer specifications`, url,
    note: 'Reviewed printed diameters and product identity; exact package variants are linked in the package table. Manufacturer-listed, not independently measured.'
  }));
  sources.push({ label: `${family.brand} manufacturer product image`, url: image.sourceUrl,
    note: 'Image URL retained from manufacturer evidence. Representative product photograph, not proof of every strength or package.' });
  const selected = rows.find(row => row.lb === 80) || rows[0];
  const title = `${family.name} Diameter Chart & Topshot Guide`;
  return {
    presentation: 'gold', role: 'mainline', slug: `${family.id}-diameter-capacity-guide`,
    brand: rows[0].brand, model: rows[0].model, lineType: 'Braid', shortName: family.shortName,
    h1: family.name, seoTitle: title, metaDescription: `Compare verified ${family.shortName} hollow-core diameters and strength-specific packages. Plan conventional reel capacity, braid backing and topshot space.`,
    defaultLineId: selected.id, defaultSpoolYards: null, defaultBackingLineId: null, defaultMode: 'capacity', defaultReelType: 'conventional',
    excludedLineIds: catalog.filter(row => row.brand === rows[0].brand && row.model === rows[0].model && !rows.some(r => r.id === row.id)).map(row => row.id),
    eyebrow: 'Offshore hollow-core line guide', construction,
    quickSummary: family.summary,
    suitabilityTitle: family.focus,
    suitabilitySummary: 'Consider hollow-core braid when your conventional offshore outfit calls for a serviceable braid-to-topshot system. Trolling, live-bait fishing and deep-water presentations place different demands on working line and reserve; choose for the rod, drag, depth and connection, not capacity alone. These are setup considerations, not tested product performance claims.',
    strengthGuide: [
      `${family.name} strengths in this chart: ${rows.map(row => row.lb).join(', ')} lb. Check the strength-specific package table for colors and lengths.`,
      'Choose strength around the rod, working drag, terminal system and expected load before estimating volume. A reel size or maximum-drag specification is not a recommended braid strength.',
      'Allow for fishing depth, line angle, the working topshot, runs and connection maintenance. Reserve that may leave the reel during a fight must be suitable line, not merely inexpensive filler.',
      family.distinction
    ],
    spoolingGuide: [
      { title: 'Hollow-core is a construction, not a packing factor', text: `${construction}. Follow the line maker's connection guidance for the exact braid and leader. Do not infer splice strength, insertion length or a capacity multiplier from carrier count.` },
      { title: 'Backing and topshot occupy different positions', text: 'Braid reserve below a mono topshot is different from mono arbor backing below working braid. Both line diameters and the planned working length matter; subtracting topshot yards from full-braid yards does not give the remaining braid capacity.', url: article.url, linkText: article.label },
      { title: 'Secure and check the connection', text: 'Use compatible needles and the manufacturer-specified splice or loop method. Check the finished connection through rod guides and any levelwind, and have an experienced offshore rigger verify unfamiliar connections. This guide does not specify splice dimensions or promise full rated connection strength.' },
      { title: 'Stop at the actual fill level', text: 'Use the reel maker\'s attachment and fill guidance with controlled tension and even line lay. Hollow braid packing and compression can change actual yardage; no physical fill test or hollow-core packing calibration is claimed.' },
      { title: 'A package is not a purchase prescription', text: 'The chart lists reviewed package configurations, not current retailer stock. Decide the working and reserve lengths first. Uncertain capacity is not a basis for an automatic bulk-spool purchase; verify the fill and package before ordering.' }
    ],
    chartCaption: 'Manufacturer-listed diameters; separately verified strength-specific packages. Raw printed precision is preserved; stock is not implied.',
    chartNote: `${scope || 'Reviewed hollow-core records only'}. Printed inches and millimeters are shown as supplied by the manufacturer, including trailing zeros. If a unit was not printed it is labeled as a conversion, not a second published measurement.`,
    sourceNote: 'Prepared from the dated evidence listed below. Published specifications are not independent measurements. No PE size, strength-equivalent diameter, or hollow-core packing adjustment has been invented.',
    reviewNote: 'Specification-based offshore planning guidance, not a hands-on test. Capacity estimates do not validate drag settings, connection strength or safe working loads.',
    imageUrl: image.url, imageAlt: image.alt, imageCaption: 'Manufacturer product photograph; pictured packages may differ from the selected specification.',
    localImagePath: null, sources, exampleSetups: [],
    faqs: [
      { question: `Which ${family.shortName} diameter should I use?`, answer: 'Use the exact strength and source scope in the chart. Raw printed values are retained. Calculations use the catalog inch diameter, including an explicit conversion only where the manufacturer printed millimeters alone.' },
      { question: 'Can I use this braid below a mono topshot?', answer: 'Plan the braid reserve and topshot together using each actual diameter and a compatible connection. The topshot takes spool volume; this is not a simple subtraction of equal yardages. Follow the line and reel manufacturers\' rigging instructions.' },
      { question: 'Does a listed package size mean I should buy it?', answer: 'No. A package is a verified configuration for that strength, not a required quantity or a stock guarantee. Retailer searches may return different products; confirm model, construction, strength, color and length.' },
      { question: `Is ${family.shortName} interchangeable with another hollow braid?`, answer: `${family.distinction} Similar pound-test labels do not establish equal diameter, splice compatibility or packing behavior.` }
    ],
    offshore: { familyId: family.id, draftOnly: true, scope, verifiedLineIds: rows.map(row => row.id),
      relatedReels: reelLinks, article, imageEvidence: image,
      packageSelection: 'explicit-user-selection-only', automaticBulkQuantity: false,
      calculatorContract: { engine: 'js/line-page-engine.js', core: 'js/calculator-core.js', warning: 'ReelCalcCore.hollowCoreWarning(line)',
        productFetch: 'data/line-page-products.json', defaultLineIsRecommendation: false,
        validation: 'Shared runtime supports conventional selectors, hollow mainline/backing, warnings and explicit package selection; see the local regression reports.' } }
  };
}
