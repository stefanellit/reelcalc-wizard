(function(global) {
  "use strict";

  if (global.ReelCalcComparisonData) return;

  function clean(value) {
    return String(value == null ? "" : value).trim();
  }

  function normalized(value) {
    return clean(value).toLowerCase();
  }

  function finiteNumber(value) {
    if (value == null || clean(value) === "") return null;
    var number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function trimNumber(value, decimals) {
    var number = Number(value);
    if (!Number.isFinite(number)) return "";
    return number.toFixed(decimals).replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");
  }

  function reelName(reel) {
    return [reel && reel.brand, reel && reel.model, reel && reel.size_label]
      .map(clean)
      .filter(Boolean)
      .join(" ");
  }

  function reelFamily(reel, page) {
    return clean(page && page.family) || clean(reel && reel.model);
  }

  function reelModel(reel) {
    return clean(reel && reel.sku) || clean(reel && reel.model);
  }

  function reelType(reel) {
    var type = clean(reel && reel.reel_type);
    if (/conventional|overhead/i.test(type)) return "conventional";
    return /baitcast/i.test(type) ? "baitcasting" : "spinning";
  }

  function mergeCatalogs(primary, conventional) {
    var ids = new Set(), skus = new Set();
    return [Array.isArray(primary) ? primary : [], Array.isArray(conventional) ? conventional : []]
      .flatMap(function(records, source) {
        return records.filter(function(reel) {
          if (!reel || !clean(reel.id) || (source && reelType(reel) !== "conventional")) return false;
          var sku = reel.sku ? normalized(reel.brand) + "|" + normalized(reel.sku) : "";
          if (ids.has(reel.id) || (source && sku && skus.has(sku))) return false;
          ids.add(reel.id);
          if (sku) skus.add(sku);
          return true;
        });
      });
  }

  function pageAvailable(page, location) {
    if (!page) return false;
    if (page.verifiedLive === true) return true;
    // Unpublished guides are opt-in, exact-ID previews on loopback only.
    if (!location || !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return false;
    var params = new URLSearchParams(location.search);
    return [params.get("reel1"), params.get("reel2")].includes(page.reelId);
  }

  function isTwoSpeed(reel) {
    return Number(reel.speed_count) === 2 || /two[ -]?speed|2[ -]?(?:spd|speed)|\bhigh\b.*\blow\b/i.test(
      [reel.gear_ratio, reel.model, reel.size_label, reel.sku].join(" ")
    ) || Object.keys(reel.retrieve_by_gear || {}).length > 1 || /\d\s*[:/]\s*\d.*\/.*\d/.test(String(reel.gear_ratio || ""));
  }

  function verifiedRetrieves(reel) {
    return Object.entries(reel.retrieve_by_gear || {}).flatMap(function(pair) {
      var gear = pair[0], entry = pair[1];
      if (!["high", "low"].includes(gear)) return [];
      var value = finiteNumber(typeof entry === "object" ? entry && entry.inches_per_turn : entry);
      var verified = typeof entry === "object" ? entry && entry.verified === true : reel.retrieve_by_gear_verification_status === "verified";
      var source = typeof entry === "object" ? entry && entry.source_url : reel.retrieve_by_gear_source_url || reel.source_url;
      return value > 0 && verified && /^https:\/\//.test(source || "") ? [{ gear: gear, inches: value }] : [];
    });
  }

  function conventionalReferenceReady(reel) {
    var provenance = reel.reference_diameter_provenance;
    var printed = reel.reference_from_printed_diameter === true && (reel.manufacturer_capacity_ratings || []).some(function(row) {
      return row.reel_id === reel.id && row.calculation_eligible === true && row.normalized?.diameter_mm > 0 && row.normalized?.capacity_meters > 0;
    });
    return reel.capacity_status === "ready" && !(reel.data_warnings || []).length &&
      Number(reel.capacity_yards) > 0 && Number(reel.rated_line_diameter_in) > 0 &&
      Boolean(printed || ["verified", "estimated"].includes(provenance) || (provenance?.status === "verified" && /^https:\/\//.test(provenance.source_url || "")));
  }

  function normalizedPairId(firstId, secondId) {
    var ids = [clean(firstId), clean(secondId)];
    if (!ids[0] || !ids[1] || ids[0] === ids[1]) return "";
    ids.sort();
    return ids[0] + "__vs__" + ids[1];
  }

  function reelParameters(prefix, reel, page) {
    var output = {};
    output[prefix + "_id"] = clean(reel && reel.id);
    output[prefix + "_brand"] = clean(reel && reel.brand);
    output[prefix + "_family"] = reelFamily(reel, page);
    output[prefix + "_model"] = reelModel(reel);
    output[prefix + "_size"] = clean(reel && reel.size_label);
    output[prefix + "_type"] = reelType(reel);
    return output;
  }

  function comparisonParameters(reelA, reelB, pageA, pageB, source) {
    var params = Object.assign(
      {},
      reelParameters("reel_1", reelA, pageA),
      reelParameters("reel_2", reelB, pageB)
    );
    params.comparison_pair_id = normalizedPairId(reelA && reelA.id, reelB && reelB.id);
    params.same_brand = String(normalized(reelA && reelA.brand) === normalized(reelB && reelB.brand));
    params.same_family = String(normalized(reelFamily(reelA, pageA)) === normalized(reelFamily(reelB, pageB)));
    params.same_size = String(normalized(reelA && reelA.size_label) === normalized(reelB && reelB.size_label));
    params.comparison_source = ["manual_selection", "shared_url", "other"].includes(source)
      ? source
      : "other";
    return params;
  }

  function selectorParameters(reel, page, position) {
    return {
      reel_id: clean(reel && reel.id),
      brand: clean(reel && reel.brand),
      family: reelFamily(reel, page),
      model: reelModel(reel),
      size: clean(reel && reel.size_label),
      reel_type: reelType(reel),
      selector_position: position === "left" ? "left" : "right"
    };
  }

  function comparisonSummary(reelA, reelB) {
    var nameA = reelName(reelA);
    var nameB = reelName(reelB);
    var sentences = [];
    var weightA = finiteNumber(reelA && reelA.weight_oz);
    var weightB = finiteNumber(reelB && reelB.weight_oz);
    var retrieveA = reelA && !isTwoSpeed(reelA) ? finiteNumber(reelA.line_retrieve_in) : null;
    var retrieveB = reelB && !isTwoSpeed(reelB) ? finiteNumber(reelB.line_retrieve_in) : null;
    var dragA = finiteNumber(reelA && reelA.max_drag_lb);
    var dragB = finiteNumber(reelB && reelB.max_drag_lb);

    if (weightA !== null && weightB !== null) {
      var weightDifference = Math.abs(weightA - weightB);
      if (weightDifference >= 0.1) {
        sentences.push(
          (weightA < weightB ? nameA : nameB) + " is " + trimNumber(weightDifference, 1) +
          " oz lighter than " + (weightA < weightB ? nameB : nameA) + "."
        );
      } else {
        sentences.push("Both reels have the same published weight.");
      }
    }

    if (retrieveA !== null && retrieveB !== null) {
      var retrieveDifference = Math.abs(retrieveA - retrieveB);
      if (retrieveDifference >= 1) {
        sentences.push(
          (retrieveA > retrieveB ? nameA : nameB) + " retrieves " + trimNumber(retrieveDifference, 1) +
          " in more line per handle turn."
        );
      } else if (sentences.length < 2) {
        sentences.push("Their published retrieve rates are within 1 inch per handle turn.");
      }
    }

    if (dragA !== null && dragB !== null && sentences.length < 3) {
      var dragDifference = Math.abs(dragA - dragB);
      if (dragDifference >= 0.5) {
        sentences.push(
          (dragA > dragB ? nameA : nameB) + " lists " + trimNumber(dragDifference, 1) +
          " lb more maximum drag."
        );
      } else if (sentences.length < 2) {
        sentences.push("Both reels list nearly the same maximum drag.");
      }
    }

    if (!sentences.length) {
      sentences.push("Use the verified specifications and line-capacity tables below to compare these exact reel models.");
    }
    return sentences.slice(0, 3).join(" ");
  }

  global.ReelCalcComparisonData = {
    reelName: reelName,
    normalizedPairId: normalizedPairId,
    reelFamily: reelFamily,
    reelModel: reelModel,
    reelType: reelType,
    mergeCatalogs: mergeCatalogs,
    pageAvailable: pageAvailable,
    isTwoSpeed: isTwoSpeed,
    verifiedRetrieves: verifiedRetrieves,
    conventionalReferenceReady: conventionalReferenceReady,
    reelParameters: reelParameters,
    comparisonParameters: comparisonParameters,
    selectorParameters: selectorParameters,
    comparisonSummary: comparisonSummary
  };
})(window);
