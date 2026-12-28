(function(global) {
  "use strict";

  var COMMON_SPOOL_YARDS = [100, 125, 150, 200, 300, 500, 600, 1000, 1500, 3000, 5000];
  var MINIMUM_BUFFER_YARDS = 0;
  var PURCHASE_BUFFER_RATE = 0;

  function normalizedLineType(value) {
    var type = String(value || "line").toLowerCase();
    if (type.indexOf("braid") !== -1) return "braid";
    if (type.indexOf("mono") !== -1) return "monofilament";
    if (type.indexOf("fluoro") !== -1) return "fluorocarbon";
    if (type.indexOf("copoly") !== -1) return "copolymer";
    return "fishing line";
  }

  function searchLineType(value) {
    var type = normalizedLineType(value);
    if (type === "braid") return "braided fishing line";
    if (type === "monofilament") return "monofilament fishing line";
    if (type === "fluorocarbon") return "fluorocarbon fishing line";
    if (type === "copolymer") return "copolymer fishing line";
    return type;
  }

  function recommendedSpoolYards(requiredYards) {
    var required = Math.ceil(Number(requiredYards));
    if (!(required > 0) || required > 100000) return null;
    // Capacity results already include their practical uncertainty where needed.
    // Choose the smallest common spool that covers that result so a 142-yard
    // requirement sensibly points to a 150-yard spool instead of a bulk spool.
    var purchaseTarget = required;
    for (var index = 0; index < COMMON_SPOOL_YARDS.length; index += 1) {
      if (COMMON_SPOOL_YARDS[index] >= purchaseTarget) return COMMON_SPOOL_YARDS[index];
    }
    return Math.ceil(purchaseTarget / 500) * 500;
  }

  function allowedRetailerUrl(value, retailer) {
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
      return url.protocol === "https:" && allowed ? url : null;
    } catch (error) {
      return null;
    }
  }

  function buildSearchUrl(retailer, query) {
    var url = allowedRetailerUrl(retailer && retailer.searchUrl, retailer);
    if (!url) return "";
    url.searchParams.set(retailer.searchQueryParameter || "q", query);
    if (retailer.affiliateTag && retailer.affiliateTagParameter) {
      url.searchParams.set(retailer.affiliateTagParameter, retailer.affiliateTag);
    }
    return url.href;
  }

  function lineProductKey(line) {
    return [line && line.brand, line && line.model].map(function(value) {
      return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    }).join("|");
  }

  function mappedLineOffer(data, line, retailerId, retailer, spoolYards, selectedYards, requiredYards) {
    var exact = data.lines && line.id ? data.lines[line.id] : null;
    var product = data.lineProducts ? data.lineProducts[lineProductKey(line)] : null;
    var mapping = exact || product;
    var offer = mapping && mapping.offers ? mapping.offers[retailerId] : null;
    var lineOffer = offer && (offer.line || offer);
    if (!lineOffer) return null;
    // A verified Amazon child listing is for one strength AND one retail package.
    // Never let rounding a requested length pick a different variant.
    if (lineOffer.packages) {
      if (retailerId !== "amazon" || !exact || !retailer.affiliateTag ||
          line.diameter_source === "line_laboratory" || line.id === "manual-line" ||
          (selectedYards && selectedYards !== spoolYards) || requiredYards > spoolYards ||
          !Array.isArray(line.spool_sizes_yd) || line.spool_sizes_yd.map(Number).indexOf(spoolYards) < 0) return null;
      var pack = lineOffer.packages[String(spoolYards)];
      if (!pack || pack.verifiedExact !== true || pack.lineId !== line.id ||
          pack.brand !== line.brand || pack.model !== line.model || pack.lb !== Number(line.lb) ||
          !pack.variant || pack.type !== line.type || pack.scope !== (line.source_scope_label || "") ||
          pack.yards !== spoolYards || !/^B[A-Z0-9]{9}$/.test(pack.productId) ||
          (line.color && line.color !== pack.color)) return null;
      var metric = (line.retail_packages || []).find(function(item) { return Number(item.yards) === spoolYards; });
      if ((Number(metric && metric.meters) || 0) !== pack.meters ||
          (pack.meters && requiredYards * 0.9144 > pack.meters)) return null;
      var direct = allowedRetailerUrl("https://www.amazon.com/dp/" + pack.productId, retailer);
      if (!direct) return null;
      direct.searchParams.set(retailer.affiliateTagParameter || "tag", retailer.affiliateTag);
      return { url: direct.href, matchType: "exact", variant: pack.variant };
    }
    var url = allowedRetailerUrl(lineOffer.url, retailer);
    if (!url) return null;
    return {
      url: url.href,
      matchType: url.pathname === "/s" ? "generic_search" : (lineOffer.matchType || "product_family"),
      label: lineOffer.label || retailer.directLineLabel || retailer.directLabel ||
        "Check Current Price at " + (retailer.name || retailerId)
    };
  }

  function shoppingLabel(offer, line, spoolYards, includeScope) {
    var named = line.custom_line !== true && line.generic_recommendation !== true && line.brand && line.model;
    var identity = named ? [line.brand, line.model].join(" ") : normalizedLineType(line.type);
    var strength = Number(line.lb) > 0 ? Number(line.lb) + " lb" : "";
    var pack = (Array.isArray(line.retail_packages) ? line.retail_packages : []).find(function(item) {
      return Number(item.meters) > 0 && Math.abs(Number(item.yards) - Number(spoolYards)) < 0.000001;
    });
    var length = Number(spoolYards) > 0 ? (pack ? pack.meters + " m" : spoolYards + " yd") : "";
    var exact = offer.matchType === "exact" && offer.variant;
    var details = [identity, strength].filter(Boolean).join(" ") +
      (named && line.source_scope_label && (!exact || includeScope) ? " (" + line.source_scope_label + ")" : "") +
      (length ? " - " + length : "");
    if (exact) {
      return "View " + details + " - " + offer.variant + " on " + offer.retailerName;
    }
    return /search/.test(offer.matchType)
      ? "Search " + offer.retailerName + " for " + details
      : "View " + details + " options on " + offer.retailerName;
  }

  function buildRecommendedLineOffer(options) {
    var settings = options || {};
    var data = settings.affiliateData;
    var line = settings.line;
    var requiredYards = Number(settings.requiredYards);
    var selectedSpoolYards = Number(settings.spoolYards);
    // A hollow-core estimate is not a verified bulk purchase requirement.
    if (line && line.construction === "hollow-core" && !(selectedSpoolYards > 0)) return null;
    var spoolYards = selectedSpoolYards > 0 && selectedSpoolYards <= 100000
      ? Math.ceil(selectedSpoolYards)
      : recommendedSpoolYards(requiredYards);
    if (line && line.retail_spools_verified === true) {
      var verifiedSpools = (Array.isArray(line.spool_sizes_yd) ? line.spool_sizes_yd : []).map(Number)
        .filter(function(yards) { return Number.isFinite(yards) && yards > 0 && yards <= 100000; })
        .sort(function(a, b) { return a - b; });
      // Do not turn a generic package size into a claim about this exact product.
      spoolYards = selectedSpoolYards > 0
        ? (verifiedSpools.indexOf(selectedSpoolYards) >= 0 ? selectedSpoolYards : null)
        : (Number.isFinite(requiredYards) && requiredYards > 0
          ? verifiedSpools.find(function(yards) { return yards >= requiredYards; }) : null);
    }
    if (!data || !line || !(Number(line.lb) > 0) || !spoolYards) return null;
    var metricPackage = (Array.isArray(line.retail_packages) ? line.retail_packages : []).find(function(pack) {
      return Number(pack.meters) > 0 && Math.abs(Number(pack.yards) - selectedSpoolYards) < 0.000001;
    });
    if (metricPackage) spoolYards = Number(metricPackage.yards);

    var priority = Array.isArray(data.retailerPriority) ? data.retailerPriority : [];
    var strength = Number(line.lb);
    var strengthLabel = String(strength);
    var isActualProduct = line.custom_line !== true && line.generic_recommendation !== true && line.brand && line.model;
    var productName = isActualProduct
      ? String(line.brand).trim() + " " + String(line.model).trim()
      : "";
    var query = [
      productName,
      strengthLabel + " lb",
      searchLineType(line.type),
      metricPackage ? metricPackage.meters + " meter spool" : spoolYards + " yard spool"
    ].filter(Boolean).join(" ");

    for (var index = 0; index < priority.length; index += 1) {
      var retailerId = priority[index];
      var retailer = data.retailers && data.retailers[retailerId];
      if (!retailer) continue;
      var mapped = isActualProduct ? mappedLineOffer(data, line, retailerId, retailer, spoolYards, selectedSpoolYards, requiredYards) : null;
      var url = buildSearchUrl(retailer, query);
      if (!mapped && !url) continue;
      var result = {
        retailerId: retailerId,
        retailerName: retailer.name || retailerId,
        url: mapped ? mapped.url : url,
        matchType: mapped ? mapped.matchType : "generic_search",
        reminder: "Confirm the model, strength, and spool size on the retailer's page before buying. Search results may include other options.",
        disclosure: [data.genericDisclosure, retailer.disclosure].filter(Boolean).join(" "),
        query: query,
        requiredYards: requiredYards,
        suggestedSpoolYards: spoolYards,
        lineType: normalizedLineType(line.type),
        lineLb: strength,
        lineId: line.id || "",
        lineBrand: line.brand || "",
        lineModel: line.model || ""
      };
      if (mapped && mapped.variant) {
        result.variant = mapped.variant;
        result.reminder = "Confirm the model, strength, and spool size on the retailer's page before buying.";
      }
      result.label = shoppingLabel(result, line, spoolYards);
      return result;
    }
    return null;
  }

  global.ReelCalcAffiliateLinks = {
    COMMON_SPOOL_YARDS: COMMON_SPOOL_YARDS.slice(),
    MINIMUM_BUFFER_YARDS: MINIMUM_BUFFER_YARDS,
    PURCHASE_BUFFER_RATE: PURCHASE_BUFFER_RATE,
    normalizedLineType: normalizedLineType,
    shoppingLabel: shoppingLabel,
    lineProductKey: lineProductKey,
    recommendedSpoolYards: recommendedSpoolYards,
    buildRecommendedLineOffer: buildRecommendedLineOffer
  };
})(window);
