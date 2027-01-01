(function() {
  "use strict";

  var loaderScript = document.currentScript;
  if (!loaderScript || !loaderScript.src) return;

  var scriptUrl = new URL(loaderScript.src, document.baseURI);
  var assetBase = loaderScript.dataset.assetBase
    ? new URL(loaderScript.dataset.assetBase, document.baseURI)
    : new URL("../", scriptUrl);
  var guideTags = [
    "tag-reelcalc-reel-guide",
    "tag-reelcalc-baitcaster-guide",
    "tag-reelcalc-import-test"
  ];

  function assetUrl(relativePath) {
    return new URL(relativePath, assetBase).href;
  }

  function isConventionalEntry(entry) {
    return entry && entry.calculator && entry.calculator.catalog === "conventional";
  }

  function loadStylesheet(conventional) {
    var href = assetUrl(conventional ? "css/reel-page.css?v=conventional-pages-20261205" : "css/reel-page.css?v=5");
    var existing = document.querySelector('link[data-reelcalc-reel-page-css]');
    if (existing) {
      if (conventional) existing.href = href;
      return;
    }
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.reelcalcReelPageCss = "true";
    document.head.appendChild(link);
  }

  function loadScript(relativePath, globalName) {
    if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
    var src = assetUrl(relativePath);
    var existing = Array.from(document.scripts).find(function(script) {
      return script.src === src;
    });
    if (existing) {
      return new Promise(function(resolve, reject) {
        existing.addEventListener("load", function() {
          resolve(globalName ? window[globalName] : true);
        }, { once: true });
        existing.addEventListener("error", reject, { once: true });
      });
    }

    return new Promise(function(resolve, reject) {
      var script = document.createElement("script");
      script.src = src;
      script.dataset.assetBase = assetBase.href;
      script.onload = function() {
        resolve(globalName ? window[globalName] : true);
      };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function initializeAnalyticsBridge() {
    if (document.documentElement.dataset.reelcalcAnalyticsBridge === "true") return;
    document.documentElement.dataset.reelcalcAnalyticsBridge = "true";
    var allowedEvents = new Set([
      "reelcalc_page_view",
      "reel_comparison_opened",
      "reelcalc_capacity_decision",
      "reelcalc_capacity_failure",
      "reelcalc_capacity_interaction",
      "reel_comparison_capacity_completed",
      "wizard_viewed",
      "wizard_reel_selected",
      "wizard_line_selected",
      "wizard_technique_selected",
      "wizard_priority_selected",
      "wizard_recommendation_generated",
      "wizard_setup_selected",
      "wizard_calculation_completed",
      "wizard_backing_mode_selected",
      "wizard_backing_calculated",
      "wizard_manual_mode_changed",
      "wizard_mode_selected",
      "wizard_unit_changed",
      "wizard_reel_not_found",
      "reel_affiliate_clicked",
      "reel_line_selected",
      "reel_line_type_selected",
      "homepage_calculator_view",
      "homepage_calculator_calculation_complete",
      "reel_capacity_basis_selected",
      "reel_braid_capacity_fallback",
      "reel_calculator_mode_selected",
      "reel_recommended_setup_loaded",
      "reel_custom_line_changed",
      "line_affiliate_impression",
      "line_affiliate_clicked",
      "reelcalc_data_error"
    ]);
    var allowedParameters = new Set([
      "wizard_session_id", "page_type", "reel_preloaded", "placement",
      "reel_id", "reel_brand", "reel_model", "reel_size", "reel_size_class",
      "capacity_status", "retailer", "match_type", "selection_source",
      "manual_entry", "entry_type", "enabled", "wizard_mode", "fishing_use",
      "priority", "recommendation_count", "recommendation_rank",
      "recommendation_type", "top_recommendation_type", "top_line_type",
      "top_line_lb", "line_role", "line_id", "line_brand", "line_model",
      "line_type", "line_lb", "line_diameter_mm", "unit_system",
      "backing_used", "backing_mode", "desired_main_yards", "main_line_type",
      "main_line_lb", "backing_line_id", "backing_type", "backing_lb",
      "backing_diameter_mm", "data_area", "affiliate_context",
      "required_line_yards", "suggested_spool_yards", "selection_stage",
      "calculator_mode", "interaction_source", "capacity_basis", "fallback_used",
      "main_line_id", "main_line_brand", "main_line_model", "main_line_yards",
      "main_line_diameter_mm", "backing_line_brand", "backing_line_model",
      "backing_line_type", "backing_line_lb", "backing_yards",
      "custom_main_line", "custom_backing_line", "link_placement",
      "surface", "capacity_route", "capacity_state", "selected_line_diameter",
      "verified_anchor_count", "range_state", "review_state", "source_tier",
      "numeric_available", "engine_status", "failure_code", "monitoring_version",
      "calculation_origin", "capacity_action_id", "result_count", "numeric_result_count",
      "hold_result_count", "unavailable_result_count", "failure_count", "material",
      "calculator_version", "setup_mode", "main_rating_source", "backing_rating_source",
      "rating_fallback_used", "printed_rating_diameter_used", "handle_turns_available"
    ]);

    window.addEventListener("message", function(event) {
      if (event.origin !== "https://stefanellit.github.io") return;
      var data = event.data;
      if (!data || data.source !== "reelcalc-analytics" || !allowedEvents.has(data.name)) return;
      var parameters = {};
      Object.keys(data.parameters || {}).forEach(function(key) {
        if (allowedParameters.has(key)) parameters[key] = data.parameters[key];
      });
      if (window.ReelCalcAnalytics && typeof window.ReelCalcAnalytics.track === "function") {
        window.ReelCalcAnalytics.track(data.name, parameters);
      } else {
        window.ReelCalcAnalyticsQueue = window.ReelCalcAnalyticsQueue || [];
        window.ReelCalcAnalyticsQueue.push({
          name: data.name,
          parameters: parameters,
          options: {}
        });
      }
    });
  }

  function sectionKey(content, index, conventional) {
    if (index === 0) return "introduction";
    var heading = content.querySelector("h2");
    var text = heading ? heading.textContent.trim().toLowerCase() : "";
    if (text.indexOf("quick answer:") === 0) return "quick-answer";
    if (text.indexOf("who is the") === 0) return "who-is-this-reel-for";
    if (text.indexOf("use the pre-loaded") === 0) return "calculator";
    if (text.indexOf("real-world") === 0) return "real-world-test";
    if (text.indexOf("best line setup") === 0) return "best-line-setup";
    if (conventional && text.indexOf("line setup planning") === 0) return "best-line-setup";
    if (text.indexOf("line capacity") >= 0) return "line-capacity";
    if (/ specs$/.test(text)) return "specifications";
    if (/ faqs$/.test(text)) return "faqs";
    if (text.indexOf("related reel pages") === 0) return "related-resources";
    if (text.indexOf("build your") === 0) return "cta";
    return "content";
  }

  function emptyDivIn(content) {
    return Array.from(content.children).find(function(child) {
      return child.tagName === "DIV" &&
        !child.textContent.trim() &&
        !child.querySelector("img, table, a, input, button");
    }) || null;
  }

  function replaceRelatedLinkList(content, headingText, links) {
    if (!Array.isArray(links) || !links.length) return;
    var heading = Array.from(content.querySelectorAll("h3")).find(function(candidate) {
      return candidate.textContent.trim().toLowerCase() === headingText;
    });
    if (!heading) return;

    var list = heading.nextElementSibling;
    if (!list || list.tagName !== "UL") {
      list = document.createElement("ul");
      heading.insertAdjacentElement("afterend", list);
    }
    list.classList.add("reelcalc-link-list");
    list.replaceChildren();

    links.forEach(function(link) {
      if (!link || !link.path || !link.label) return;
      var item = document.createElement("li");
      var anchor = document.createElement("a");
      anchor.href = link.path;
      anchor.textContent = link.label;
      item.appendChild(anchor);
      list.appendChild(item);
    });
  }

  function prependHelpfulResource(content, link) {
    if (!link || !link.path || !link.label) return;
    var heading = Array.from(content.querySelectorAll("h3")).find(function(candidate) {
      return candidate.textContent.trim().toLowerCase() === "helpful resources";
    });
    if (!heading) return;

    var list = heading.nextElementSibling;
    if (!list || list.tagName !== "UL") {
      list = document.createElement("ul");
      heading.insertAdjacentElement("afterend", list);
    }
    list.classList.add("reelcalc-link-list");
    if (Array.from(list.querySelectorAll("a")).some(function(anchor) {
      return anchor.getAttribute("href") === link.path;
    })) return;

    var item = document.createElement("li");
    var anchor = document.createElement("a");
    anchor.href = link.path;
    anchor.textContent = link.label;
    item.appendChild(anchor);
    list.insertBefore(item, list.firstChild);
  }

  function updateRelatedResourceLinks(description, entry) {
    var section = description.querySelector('[data-section="related-resources"]');
    if (!section) return;
    var content = section.querySelector(".reelcalc-page-content") || section;
    replaceRelatedLinkList(content, "compare similar reels", entry.related);
    if (isConventionalEntry(entry)) {
      replaceRelatedLinkList(content, "more conventional reel guides", entry.related);
      Array.from(content.querySelectorAll("h3")).forEach(function(heading) {
        if (heading.textContent.trim().toLowerCase() === "compare similar reels") heading.textContent = "More Conventional Reel Guides";
      });
    }
    prependHelpfulResource(content, entry.sizeGuide);
    if (isConventionalEntry(entry)) prependHelpfulResource(content, {
      label: "Fishing Line Setup Guides", path: "/fishing-line-setup-guides"
    });
  }

  function insertRealWorldTest(description, entry) {
    var test = entry.realWorldTest;
    if (!test || !test.path || !test.heading || !test.summary || !test.linkLabel) return;
    if (description.querySelector('[data-section="real-world-test"]')) return;

    var calculator = description.querySelector('[data-section="calculator"]');
    if (!calculator) return;

    var section = document.createElement("section");
    section.className = "reelcalc-page-section reelcalc-real-world-test-callout";
    section.dataset.section = "real-world-test";
    if (test.testId) section.dataset.testId = test.testId;

    var content = document.createElement("div");
    content.className = "reelcalc-page-content reelcalc-page-content--narrow";
    var heading = document.createElement("h2");
    heading.textContent = test.heading;
    var summary = document.createElement("p");
    summary.textContent = test.summary;
    var link = document.createElement("a");
    link.className = "reelcalc-page-button reelcalc-page-button--secondary";
    link.href = test.path;
    link.textContent = test.linkLabel;
    link.dataset.linkPlacement = "reel_page_after_calculator";

    content.append(heading, summary, link);
    section.appendChild(content);
    calculator.insertAdjacentElement("afterend", section);
  }

  function updateExactPageContent(description, entry) {
    var content = entry.content;
    if (!content) return;
    var conventional = isConventionalEntry(entry);

    function firstParagraph(sectionName) {
      var section = description.querySelector('[data-section="' + sectionName + '"]');
      return section ? section.querySelector("p") : null;
    }

    if (conventional) {
      var quick = description.querySelector('[data-section="quick-answer"]');
      var quickHeading = quick && quick.querySelector("h2");
      var answer = quick && quick.querySelector("h2 + div");
      if (quickHeading) quickHeading.textContent = quickHeading.textContent.replace(/^Quick Answer: Best Line for /i, "Quick Answer: Line Capacity for ");
      if (answer && typeof content.quickAnswer === "string" && content.quickAnswer.trim()) {
        var paragraph = document.createElement("p");
        paragraph.textContent = content.quickAnswer;
        answer.replaceChildren(paragraph);
      }
      var calculatorIntro = firstParagraph("calculator");
      if (calculatorIntro && content.calculatorIntro) calculatorIntro.textContent = content.calculatorIntro;
    }

    var who = firstParagraph("who-is-this-reel-for");
    if (who && content.who) who.textContent = content.who;

    var setup = description.querySelector('[data-section="best-line-setup"]');
    if (setup) {
      var setupIntro = setup.querySelector("p");
      if (setupIntro && content.setupIntro) setupIntro.textContent = content.setupIntro;
      var setupBody = setup.querySelector("table tbody");
      if (setupBody && Array.isArray(content.setupRows)) {
        setupBody.replaceChildren();
        content.setupRows.forEach(function(row) {
          var tr = document.createElement("tr");
          var use = document.createElement("td");
          var line = document.createElement("td");
          use.textContent = row.use || "";
          line.textContent = row.setup || "";
          tr.append(use, line);
          setupBody.appendChild(tr);
        });
      }
    }

    var capacity = description.querySelector('[data-section="line-capacity"]');
    if (capacity) {
      var capacityIntro = capacity.querySelector("p");
      if (capacityIntro && content.capacityIntro) capacityIntro.textContent = content.capacityIntro;
      var capacityBody = capacity.querySelector("table tbody");
      if (capacityBody && Array.isArray(content.capacityRows)) {
        capacityBody.replaceChildren();
        content.capacityRows.forEach(function(row) {
          var tr = document.createElement("tr");
          [
            row.type || "",
            row.ratingLabel || (row.lb ? row.lb + " lb" : ""),
            row.capacityLabel || (row.yards ? row.yards + " yards" : "")
          ].forEach(function(value) {
            var td = document.createElement("td");
            td.textContent = value;
            tr.appendChild(td);
          });
          capacityBody.appendChild(tr);
        });
      }
    }

    var specs = firstParagraph("specifications");
    if (specs && content.specsIntro) specs.textContent = content.specsIntro;
    var specsSection = description.querySelector('[data-section="specifications"]');
    if (specsSection) {
      Array.from(specsSection.querySelectorAll("table tbody tr")).forEach(function(row) {
        var cells = row.querySelectorAll("td");
        if (cells.length < 2) return;
        var label = cells[0].textContent.trim().toLowerCase();
        if (label === "mono capacity" && content.monoText) cells[1].textContent = content.monoText;
        if (label === "braid capacity" && content.braidText) cells[1].textContent = content.braidText;
      });
    }

    var faqSection = description.querySelector('[data-section="faqs"]');
    if (faqSection) {
      Array.from(faqSection.querySelectorAll("h3")).forEach(function(heading) {
        var question = heading.textContent.trim().toLowerCase();
        var text = question.indexOf("how much line does") === 0 ? content.faqCapacity
          : question.indexOf("what size braid is best for") === 0 ? content.faqBraid
          : conventional && question.indexOf("how should i choose braid for") === 0 ? content.faqBraid
          : conventional && question.indexOf("can i calculate braid backing under a monofilament topshot") === 0 ? content.faqTopshot : null;
        if (conventional) heading.textContent = heading.textContent.replace(/^What Size Braid Is Best for /i, "How Should I Choose Braid for ");
        if (!text) return;
        var answer = heading.nextElementSibling;
        if (answer && answer.tagName === "P") answer.textContent = text;
      });
    }
  }

  // Keep the provider's oEmbed thumbnail and its original product link together.
  function showPhotoPreview(image, preview, intro) {
    var link = document.createElement("a");
    link.className = "reelcalc-photo-preview";
    link.href = preview.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer nofollow";
    image.replaceWith(link);

    function showGalleryLink() {
      link.textContent = preview.label;
      if (intro) intro.appendChild(link);
    }
    if (!preview.thumbnail) {
      showGalleryLink();
      return;
    }
    var photo = document.createElement("img");
    photo.className = "reelcalc-product-image";
    photo.alt = preview.alt;
    photo.decoding = "async";
    photo.referrerPolicy = "no-referrer";
    photo.addEventListener("error", showGalleryLink, { once: true });
    link.appendChild(photo);
    link.appendChild(document.createTextNode(preview.caption));
    photo.src = preview.thumbnail;
  }

  function decorateDescription(description, entry) {
    if (description.dataset.reelcalcEnhanced === "true") return;
    description.dataset.reelcalcEnhanced = "true";
    description.dataset.reelId = entry.reelId;
    description.classList.add("reelcalc-reel-page");
    var conventional = isConventionalEntry(entry);
    if (conventional) {
      description.dataset.reelCategory = "conventional";
      var breadcrumb = description.querySelector('nav[aria-label="Breadcrumb"]');
      if (breadcrumb) breadcrumb.classList.add("reelcalc-breadcrumb");
    }

    var rawSections = Array.from(description.children).filter(function(child) {
      return child.tagName === "DIV";
    });

    rawSections.forEach(function(content, index) {
      var key = sectionKey(content, index, conventional);
      var section = document.createElement("section");
      section.className = "reelcalc-page-section";
      section.dataset.section = key;
      description.insertBefore(section, content);
      section.appendChild(content);
      content.classList.add("reelcalc-page-content");
      if (["quick-answer", "who-is-this-reel-for", "faqs"].includes(key)) {
        content.classList.add("reelcalc-page-content--narrow");
      }

      content.querySelectorAll("table").forEach(function(table) {
        if (table.parentElement) table.parentElement.classList.add("reelcalc-table-wrap");
      });
      content.querySelectorAll("ul").forEach(function(list) {
        list.classList.add("reelcalc-link-list");
      });

      if (key === "quick-answer") {
        var answer = content.querySelector("h2 + div");
        if (answer) answer.classList.add("reelcalc-page-quick-answer");
      }
      if (key === "calculator") {
        var calculator = emptyDivIn(content);
        if (calculator) {
          calculator.dataset.reelcalcCalculator = "true";
          calculator.dataset.reelId = entry.reelId;
          // Restore the exact-line mode and catalog removed by the CSV importer.
          if (conventional) {
            calculator.dataset.reelsUrl = assetUrl("data/conventional-guide-reels.json");
            calculator.dataset.reelCategory = "conventional";
            calculator.dataset.defaultMode = "capacity";
          }
          calculator.dataset.mainLineLb = entry.calculator.mainLineLb;
          calculator.dataset.mainLineYards = entry.calculator.mainLineYards;
          calculator.dataset.mainLineDiameterIn = entry.calculator.mainLineDiameterIn;
          calculator.dataset.backingLb = entry.calculator.backingLb;
          calculator.dataset.backingDiameterIn = entry.calculator.backingDiameterIn;
        }
      }
      if (key === "best-line-setup" || key === "specifications") {
        var affiliate = emptyDivIn(content);
        if (affiliate) {
          affiliate.classList.add("reelcalc-affiliate-area");
          affiliate.dataset.reelcalcAffiliates = "true";
          affiliate.dataset.affiliateKind = key === "specifications" ? "reel" : "line";
          affiliate.dataset.reelId = entry.reelId;
          affiliate.hidden = true;
        }
      }
      if (key === "specifications") {
        Array.from(content.querySelectorAll("p")).forEach(function(paragraph) {
          if (paragraph.textContent.trim().indexOf("Specifications checked against") === 0) {
            paragraph.classList.add("reelcalc-source-note");
          }
        });
      }
      if (key === "cta") {
        content.classList.add("reelcalc-page-cta");
        var button = content.querySelector('a[href*="reelcalc-wizard"]');
        if (button) button.classList.add("reelcalc-page-button");
      }
    });

    insertRealWorldTest(description, entry);

    var image = description.querySelector("img");
    var firstContent = description.querySelector('[data-section="introduction"] .reelcalc-page-content');
    if (image && entry.photoPreview) {
      showPhotoPreview(image, entry.photoPreview, firstContent);
    } else if (image) {
      image.classList.add("reelcalc-product-image");
    }
    if (firstContent) {
      var paragraphs = firstContent.querySelectorAll("p");
      if (paragraphs[0]) paragraphs[0].classList.add("reelcalc-page-kicker");
      if (paragraphs[1]) {
        paragraphs[1].classList.add("reelcalc-page-summary");
        if (entry.intro) paragraphs[1].textContent = entry.intro;
      }
    }
    updateExactPageContent(description, entry);
  }

  function showLoadError(detail, message) {
    var descriptions = detail.querySelectorAll(".product-description");
    descriptions.forEach(function(description) {
      var box = document.createElement("div");
      box.className = "reelcalc-page-status";
      box.textContent = message;
      description.prepend(box);
    });
  }

  function setMeta(attribute, key, content) {
    if (!content) return;
    var selector = `meta[${attribute}="${key}"]`;
    var elements = Array.from(document.querySelectorAll(selector));
    if (!elements.length) {
      var meta = document.createElement("meta");
      meta.setAttribute(attribute, key);
      document.head.appendChild(meta);
      elements.push(meta);
    }
    elements.forEach(function(meta) {
      meta.content = content;
    });
  }

  function setCanonical(canonicalUrl) {
    var links = Array.from(document.querySelectorAll('link[rel="canonical"]'));
    if (!links.length) {
      var link = document.createElement("link");
      link.rel = "canonical";
      document.head.appendChild(link);
      links.push(link);
    }
    links.forEach(function(link) {
      link.href = canonicalUrl;
    });
  }

  function removeSquarespaceProductMetadata() {
    document.querySelectorAll('meta[property^="product:"], meta[name^="product:"]').forEach(function(meta) {
      meta.remove();
    });
    document.querySelectorAll('script[type="application/ld+json"]').forEach(function(script) {
      try {
        var value = JSON.parse(script.textContent);
        var nodes = Array.isArray(value) ? value : [value];
        var hasProduct = nodes.some(function(node) {
          if (!node || typeof node !== "object") return false;
          if (node["@type"] === "Product") return true;
          return Array.isArray(node["@graph"]) && node["@graph"].some(function(child) {
            return child && child["@type"] === "Product";
          });
        });
        if (hasProduct) script.remove();
      } catch (error) {
        // Leave unrelated structured data alone if Squarespace uses a non-JSON block.
      }
    });
  }

  function setStructuredData(id, value) {
    var current = document.getElementById(id);
    if (!current) {
      current = document.createElement("script");
      current.id = id;
      current.type = "application/ld+json";
      document.head.appendChild(current);
    }
    current.textContent = JSON.stringify(value);
  }

  function applyGuideStructuredData(entry, canonicalUrl) {
    removeSquarespaceProductMetadata();
    var breadcrumbs = [
      {
        "@type": "ListItem",
        position: 1,
        name: "ReelCalc",
        item: "https://www.reelcalc.com/"
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Fishing Line Setup Guides",
        item: "https://www.reelcalc.com/fishing-line-setup-guides"
      },
      {
        "@type": "ListItem",
        position: 3,
        name: entry.pageTitle,
        item: canonicalUrl
      }
    ];
    if (isConventionalEntry(entry)) {
      breadcrumbs[0].name = "Home";
      breadcrumbs[1].name = "Fishing Line Setup Guides";
      breadcrumbs[1].item = "https://www.reelcalc.com/fishing-line-setup-guides";
      breadcrumbs[2].name = entry.pageTitle.replace(/ Line Capacity & Reel Setup Guide$/, "");
    }
    var article = {
      "@type": "Article",
      "@id": `${canonicalUrl}#article`,
      headline: entry.pageTitle,
      description: entry.metaDescription,
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": canonicalUrl
      },
      author: {
        "@type": "Organization",
        name: "ReelCalc",
        url: "https://www.reelcalc.com/"
      },
      publisher: {
        "@type": "Organization",
        name: "ReelCalc",
        url: "https://www.reelcalc.com/"
      }
    };
    if (entry.imageUrl) article.image = [entry.imageUrl];
    setStructuredData("reelcalc-guide-structured-data", {
      "@context": "https://schema.org",
      "@graph": [
        article,
        {
          "@type": "BreadcrumbList",
          "@id": `${canonicalUrl}#breadcrumbs`,
          itemListElement: breadcrumbs
        }
      ]
    });
  }

  function applyPageMetadata(entry) {
    var canonicalUrl = new URL(entry.canonicalPath, "https://www.reelcalc.com").href;
    if (entry.seoTitle) document.title = entry.seoTitle;
    setMeta("name", "description", entry.metaDescription);
    setMeta("property", "og:type", "article");
    setMeta("property", "og:title", entry.seoTitle || entry.pageTitle);
    setMeta("property", "og:description", entry.metaDescription);
    setMeta("property", "og:url", canonicalUrl);
    setMeta("property", "og:image", entry.imageUrl);
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", entry.seoTitle || entry.pageTitle);
    setMeta("name", "twitter:description", entry.metaDescription);
    setMeta("name", "twitter:image", entry.imageUrl);
    setCanonical(canonicalUrl);
    applyGuideStructuredData(entry, canonicalUrl);
  }

  function initializeCollectionPage() {
    var path = location.pathname.replace(/\/+$/, "") || "/";
    if (path !== "/reel-pages") return false;

    document.body.classList.add("reelcalc-reel-collection");
    loadStylesheet();
    var collectionTitle = "Fishing Reel Line Capacity & Setup Guides | ReelCalc";
    var collectionDescription = "Browse verified fishing reel line capacities, recommended braid and mono sizes, backing guidance, and pre-loaded ReelCalc calculators for hundreds of reels.";
    var collectionUrl = "https://www.reelcalc.com/reel-pages";
    document.title = collectionTitle;
    setMeta("name", "description", collectionDescription);
    setMeta("property", "og:type", "website");
    setMeta("property", "og:title", collectionTitle);
    setMeta("property", "og:description", collectionDescription);
    setMeta("property", "og:url", collectionUrl);
    setMeta("name", "twitter:card", "summary");
    setMeta("name", "twitter:title", collectionTitle);
    setMeta("name", "twitter:description", collectionDescription);
    setCanonical(collectionUrl);
    setStructuredData("reelcalc-collection-structured-data", {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: collectionTitle.replace(" | ReelCalc", ""),
      description: collectionDescription,
      url: collectionUrl,
      isPartOf: {
        "@type": "WebSite",
        name: "ReelCalc",
        url: "https://www.reelcalc.com/"
      }
    });

    var heading = document.querySelector("main h1");
    if (heading) heading.textContent = "Fishing Reel Line Capacity & Setup Guides";

    var paragraphs = Array.from(document.querySelectorAll("main p"));
    var introduction = paragraphs.find(function(paragraph) {
      return paragraph.textContent.trim().indexOf("Discover the latest additions") === 0;
    });
    if (introduction) {
      introduction.classList.add("reelcalc-collection-introduction");
      introduction.textContent = "Choose your exact reel to see its published capacity, recommended line setup, backing guidance, and pre-loaded ReelCalc calculator.";
      var directoryLink = document.createElement("a");
      directoryLink.className = "reelcalc-collection-directory-link";
      directoryLink.href = "/fishing-line-setup-guides";
      directoryLink.textContent = "Browse the organized guide directory";
      introduction.insertAdjacentElement("afterend", directoryLink);
    }

    return true;
  }

  function initialize() {
    initializeAnalyticsBridge();
    if (document.getElementById("reelPe") && document.getElementById("workingPe")) {
      loadScript("js/spool-feedback.js?v=spool-2", "ReelCalcSpool").catch(function() {});
    }
    if (document.getElementById("reelcalc-line-database") ||
        document.getElementById("reelcalc-pe-line-database") ||
        new URLSearchParams(location.search).has("rcSource")) {
      loadScript("js/line-database-tools.js?v=spool-1", "ReelCalcLineTools").then(function(tools) {
        if (tools && tools.initialize) tools.initialize();
      }).catch(function(error) {
        console.warn("ReelCalc line tool links could not load.", error);
      });
    }
    loadScript("js/analytics.js", "ReelCalcAnalytics").then(function(analytics) {
      if (analytics && analytics.instrumentLineDatabase) {
        analytics.instrumentLineDatabase();
      }
    }).catch(function() {
      // Analytics is optional and must never block page content.
    });

    if (initializeCollectionPage()) return;

    // Line guides use the same sitewide installation, but a separate page renderer.
    var lineDetail = document.querySelector(".product-detail.tag-reelcalc-line-guide, .ProductItem.tag-reelcalc-line-guide");
    if (lineDetail || /^\/lines(?:\/|$)/.test(location.pathname) ||
        location.pathname.replace(/\/+$/, "") === "/fishing-line-setup-guides") {
      if (lineDetail) lineDetail.classList.add("reelcalc-imported-line-guide");
      if (!document.querySelector("link[data-line-guide-host-css]")) {
        var lineStyle = document.createElement("link");
        lineStyle.rel = "stylesheet";
        lineStyle.href = assetUrl("css/squarespace-line-page.css?v=4");
        lineStyle.dataset.lineGuideHostCss = "true";
        document.head.appendChild(lineStyle);
      }
      loadScript("js/squarespace-line-page-loader.js?v=5", "ReelCalcSquarespaceLinePages").then(function(pages) {
        return pages.initialize({ base: assetBase.href, slug: loaderScript.dataset.pageSlug });
      }).catch(function(error) {
        console.warn("ReelCalc line guide could not load. The imported guide remains available.", error);
      });
      return;
    }

    var detail = document.querySelector(".product-detail");
    if (!detail || !guideTags.some(function(tag) { return detail.classList.contains(tag); })) return;

    detail.classList.add("reelcalc-imported-guide");
    loadStylesheet();

    var slug = loaderScript.dataset.pageSlug ||
      decodeURIComponent(location.pathname.split("/").filter(Boolean).pop() || "");
    fetch(assetUrl("data/reel-page-embeds.json?v=22-photos-36"), { credentials: "omit" })
      .then(function(response) {
        if (!response.ok) throw new Error("Reel page mapping returned HTTP " + response.status + ".");
        return response.json();
      })
      .then(function(manifest) {
        var canonicalSlug = manifest.aliases && manifest.aliases[slug]
          ? manifest.aliases[slug]
          : slug;
        var entry = manifest.pages && manifest.pages[canonicalSlug];
        if (!entry) throw new Error("No verified ReelCalc page mapping exists for this URL.");
        var conventional = isConventionalEntry(entry);
        if (conventional) loadStylesheet(true);

        applyPageMetadata(entry);

        detail.querySelectorAll(".product-description").forEach(function(description) {
          decorateDescription(description, entry);
          updateRelatedResourceLinks(description, entry);
        });

        return Promise.all([
          loadScript("js/reel-page-calculator.js?v=reels-ae50146", "ReelCalcReelPageCalculator"),
          loadScript("js/reel-page-runtime.js?v=reels-ae50146", "ReelCalcReelPageRuntime")
        ]).then(function(services) {
          if (services[0] && services[0].initialize) services[0].initialize();
          if (services[1] && services[1].initialize) services[1].initialize();
        });
      })
      .catch(function(error) {
        showLoadError(detail, "This ReelCalc guide could not finish loading. " + error.message);
      });
  }

  initializeAnalyticsBridge();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();
