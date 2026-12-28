(function (global) {
  "use strict";
  if (global.ReelCalcSpool && !global.ReelCalcSpool.queued) return;
  const queued = global.ReelCalcSpool?.queued || [];
  const receiver = "https://script.google.com/macros/s/AKfycbzL3tf6kRvFdXMx2RlxjB_Vb_IBeGJxSTQdddkKZ5ILLhIasxlKjP5m0T4DdbYVc1qO/exec";
  const probe = false;
  const local = ["localhost","127.0.0.1"].includes(location.hostname);
  if (!receiver && !local && !document.currentScript.hasAttribute("data-sheet-preview")) return;
  const asset = new URL(document.currentScript.src || "https://localhost/");
  const service = new URL(document.currentScript.dataset.service || "/", asset);
  const storageKey = "reelcalc.spool-plans.v1";
  let sessionId;
  function clientKey() {
    if (sessionId) return sessionId;
    const key = "reelcalc.spool-anon." + new Date().toISOString().slice(0,10);
    const value = crypto.randomUUID();
    try {
      const prior = JSON.parse(localStorage.getItem("reelcalc.spool-anon") || "null");
      if (prior?.key === key && typeof prior.value === "string") return sessionId=prior.value;
      localStorage.setItem("reelcalc.spool-anon", JSON.stringify({key,value}));
    } catch {}
    return sessionId=value;
  }
  async function sendToSheet(body) {
    const res = await fetch(receiver,{method:"POST",credentials:"omit",referrerPolicy:"no-referrer",
      headers:{"Content-Type":"text/plain;charset=UTF-8"},
      body:JSON.stringify({v:1,probe,client:clientKey(),item:JSON.parse(body)}),
      signal:AbortSignal.timeout(20000)});
    if (!res.ok) throw Error("unconfirmed");
    const receipt=await res.json();
    return {ok:receipt.status===201 || receipt.status===200,status:receipt.status,json:()=>receipt};
  }
  const labels = { right: "Filled just right", room: "Still had room", early: "Filled before expected" };
  const number = x => Number(x) > 0 && Number.isFinite(Number(x)) ? Number(x) : null;
  const ready = new Map();
  const pending = new Set();
  const receipts = new Set();
  const regular = (v, unit) => Number((v * (unit === "m" ? 0.9144 : 1)).toFixed(1));
  const unitText = (value, unit) => regular(value, unit).toLocaleString("en-US") + " " + unit;
  const trim = (...parts) => parts.filter(Boolean).join(" ").trim();
  const manual = id => !id || /^(manual|custom)(-|$)/.test(id);
  function lineData(line) {
    const id = manual(line.id) ? null : line.id;
    const source = line.peEstimate ? "PE estimate" : !id ? "manual" :
      line.generic_recommendation || /^generic-/.test(id) ? "generic estimate" :
      id === "default-backing" ? "default" :
      line.diameter_source || (id.startsWith("line-laboratory:") ? "line_laboratory" : "catalog");
    const name = id ? trim(line.brand, line.model) || id : line.peEstimate ? "PE " + line.pe : "Manual";
    const lab=source==="line_laboratory";
    return { id, name, material: line.type || line.material || "unspecified", lb: number(line.lb),
      diameterIn: number(line.dia_in), listedMm: id ? number(lab ? line.quoted_diameter_mm : line.dia_mm) : null,
      measuredMm: lab ? number(line.dia_mm) : null, source, pe: number(line.pe) };
  }
  function anchor(a, source) {
    const n = a.normalized || a;
    return { id: a.anchor_id || a.id || null, yards: number(n.capacity_yards || n.capacityYards || n.yards || n.capacity_meters / 0.9144),
      diameterIn: number(n.referenceDiameterIn || n.diameter_mm / 25.4), lb: number(n.strengthLb || n.lb),
      pe: number(n.peSize), source: a.quality || source, material: a.type || a.material || null };
  }
  function reference(reel, line, data, basis, rating, resolved) {
    if (rating) return { method: rating.peSize ? "pe-table" : rating.diameterAssumed || rating.diameterProvided === false ? "manual-strength" : "manual-diameter",
      anchors: [anchor(rating, rating.peSize ? "PE estimate" : rating.diameterAssumed || rating.diameterProvided === false ? "assumed" : "entered")] };
    if (resolved?.anchors_used?.length) return { method: resolved.route, anchors: resolved.anchors_used.map(a => anchor(a, "verified")) };
    const b = basis || global.ReelCalcCore?.capacityBasisForActualLine(reel, line, data.catalog);
    const anchors = b?.anchor ? [anchor(b.anchor, b.anchor.verification_status || "manufacturer")] :
      b?.publishedEstimate?.anchors?.length ? b.publishedEstimate.anchors.map(a => ({...anchor(a, "published"),material:"braid"})) :
      [{ id:null, yards:number(reel.capacity_yards), lb:reel.manual_reel_entry_mode === "metric-diameter" ? null : number(reel.rated_line_lb),
        diameterIn:number(reel.rated_line_diameter_in), pe:null, material:"mono",
        source:reel.manual_reel_entry_mode === "metric-diameter" ? "entered" : reel.manual_reel_entry_mode ? "assumed" : reel.reference_diameter_provenance || "reel reference" }];
    return { method: resolved?.route || reel.manual_reel_entry_mode || b?.type || "catalog", anchors };
  }
  function interval(range, unit, surface) {
    if (!range || !Number.isFinite(range.minimumYards) || !Number.isFinite(range.maximumYards)) return null;
    return { lowYd:range.minimumYards, highYd:range.maximumYards,
      displayed:[range.minimumYards,range.maximumYards].map(n => surface==="line" && n<100 ?
        Number(n.toFixed(1)) : Math.round(n * (unit === "m" ? 0.9144 : 1))) };
  }
  function snapshot(d) {
    const {reel, line, backing, resolved} = d;
    if (!line || !reel || !number(d.mainYd) || !number(line.dia_in) || (resolved && !resolved.numeric_available) ||
        (backing && (!number(backing.dia_in) || !Number.isFinite(d.backYd) || d.backYd < 0))) return null;
    const unit = d.unit === "metric" || d.unit === "m" ? "m" : "yd";
    const catalogReel = reel.id && !manual(reel.id) && !reel.manualRating;
    const rating = d.rating || reel.manualRating;
    return { surface:d.surface, side:d.side || null, unit, mode:backing ? "backing" : "capacity",
      version:d.version || global.ReelCalcCore?.ENGINE_VERSION || "unknown", dataVersion:resolved?.data_version || null,
      reel:{ id:catalogReel ? reel.id : null, name:catalogReel ? trim(reel.brand,reel.model,reel.size_label) : "Manual reel" },
      main:lineData(line), backing:backing ? lineData(backing) : null,
      reference:reference(reel,line,d,d.basis,rating,resolved),
      backingReference:backing ? reference(reel,backing,d,d.backingBasis,d.backRating || rating,null) : null,
      predicted:{ mainYd:d.mainYd, backingYd:backing ? d.backYd : null, fullYd:number(d.fullYd) || (!backing ? d.mainYd : null),
        mainRange:interval(d.range,unit,d.surface), backingRange:interval(d.backRange,unit,d.surface) },
      inputs:d.inputs || null };
  }

  function read() {
    try {
      const plans = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(plans) ? plans.filter(p => p?.key && p.snapshot?.predicted && p.snapshot.reel && p.snapshot.main) : [];
    } catch { return []; }
  }
  function storePlan(plan, remove) {
    const old = read().filter(item => item.key !== plan.key);
    if (!remove && old.length >= 30) throw Error("full");
    localStorage.setItem(storageKey,JSON.stringify(remove ? old : [plan,...old]));
  }
  function title(s) {
    const part = (l,yd) => trim(l.name, l.lb ? l.lb + " lb" : l.pe ? "" :
      (l.diameterIn * 25.4).toFixed(3) + " mm", unitText(yd,s.unit));
    return trim(s.side && s.side + ":",s.reel.name) + " / " + part(s.main,s.predicted.mainYd) +
      (s.backing ? " + " + part(s.backing,s.predicted.backingYd) + " backing" : "");
  }
  function card(parent, plan, savedView, privatePreview) {
    const s = plan.snapshot;
    const host = document.createElement("div");
    host.dataset.spoolFeedback = plan.key;
    host.style.cssText = "display:block;min-width:0;width:100%;grid-column:1/-1;clear:both";
    const root = host.attachShadow({mode:"open"});
    const $ = x => root.querySelector(x);
    root.innerHTML = `<link rel="stylesheet"><form>
      <div class="header"><div><strong>How did your spool-up go?</strong><p>Help ReelCalc improve its real-world accuracy.</p></div></div>
      <p class="plan"></p>
      <div class="choices" role="group" aria-label="Final spool fill">${Object.entries(labels).map(([key,text]) =>
        '<button type="button" aria-pressed="false" data-outcome="'+key+'">'+text+'</button>').join("")}</div>
      <div class="details" hidden>
        <p>Optional: How much line actually went on?</p>
        <div class="lengths"><label>Main line (<span></span>)<input name="main" type="number" step="any" inputmode="decimal" min="0.01" max="1000000"></label>
        <label>Backing (<span></span>)<input name="backing" type="number" step="any" inputmode="decimal" min="0" max="1000000"></label></div>
        <label>How did you get those lengths?<select name="quality"><option value="estimate">I estimated</option><option value="measured">I measured</option></select></label>
        <label>Note (optional)<textarea maxlength="280" rows="2" placeholder="Line tension, fill level, or anything unusual"></textarea></label>
        <small>Send this setup and your feedback privately to ReelCalc. Please leave out contact details.</small>
        <button class="submit" type="submit">Submit feedback</button>
      </div>
      <div class="actions"><button type="button" class="save"></button><a target="_top">Saved setups</a></div>
      <div role="status" aria-live="polite"></div>
    </form>`;
    if (privatePreview) {
      const style = document.createElement("style");
      style.textContent = privatePreview.css;
      $('link').replaceWith(style);
      $('.actions').hidden = true;
    } else $('link').href = new URL("spool-feedback.css?v=spool-1",asset);
    $('.plan').textContent = title(s);
    $('.plan').hidden = !savedView && !s.side;
    if(receiver){
      $('a').href = "#saved-spool-ups";
      $('a').onclick = event=>{event.preventDefault(); showSaved(host);};
      $('a').hidden = !read().length;
      $('small').textContent = "Your setup, lengths and note go to ReelCalc’s private Google Sheet. Please leave out personal details and links.";
    } else $('a').href = new URL("spool-ups",service);
    if(savedView) $('a').hidden = true;
    const status = $('[role=status]');
    const save = $('.save');
    save.textContent = savedView ? "Remove saved setup" : "Save for later";
    const form = $('form');
    // Some calculators replace their result on field blur, before the click arrives.
    form.addEventListener("mousedown", e => {
      if (e.target.matches("button[data-outcome], button.save") && !root.activeElement) e.preventDefault();
    });
    const fields = form.elements;
    const value = name => fields.namedItem(name).value;
    const length = name => value(name) === "" ? null : Number(value(name));
    root.querySelectorAll('span').forEach(node => node.textContent = s.unit);
    fields.namedItem('backing').closest("label").hidden = !s.backing;
    let choice = "";
    function choose(key) {
      choice = key;
      root.querySelectorAll("[data-outcome]").forEach(b => b.setAttribute("aria-pressed",String(key === b.dataset.outcome)));
      $(".details").hidden = !choice;
      status.textContent = "";
    }
    root.querySelectorAll("[data-outcome]").forEach(b => b.onclick = () => choose(b.dataset.outcome));
    if (plan.draft) {
      choose(plan.draft.outcome);
      for (const name of ["main","backing","quality"]) fields.namedItem(name).value = plan.draft[name] ?? "";
      $("textarea").value = plan.draft.note || "";
    }
    function draft() {
      return {outcome:choice, main:length("main"), backing:length("backing"), quality:value("quality"), note:$("textarea").value.trim()};
    }
    save.onclick = () => {
      try {
        if (savedView) {
          storePlan(plan,true);
          host.remove();
          if (!parent.children.length) {
            if(receiver) {parent.remove();savedControl();}
            else parent.textContent = "No setups saved on this device.";
          }
        } else {
          const saved = {key:plan.key,snapshot:s,draft:draft()};
          storePlan(saved,false);
          status.textContent = receiver ? "Saved on this browser. Return to this calculator and open Saved setups after spooling." : "Saved on this browser only. Return through Saved setups after spooling.";
          if(receiver) savedControl();
          save.textContent = "Update saved setup";
          $('a').hidden = false;
        }
      } catch (e) { status.textContent = e.message === "full" ? "Remove an older saved setup first." : "Could not save on this device. Check browser storage."; }
    };
    function done() {
      form.querySelectorAll("div:not([role=status])").forEach(n => n.hidden = true);
      $('.plan').hidden = false;
      status.textContent = "Feedback submitted. Thanks for helping ReelCalc!";
    }
    function receipt(e) { if (e.detail === plan.key) done(); }
    host.addEventListener("spool-saved",receipt);
    form.onsubmit = async e => {
      e.preventDefault();
      if (!choice || pending.has(plan.key) || receipts.has(plan.key) || !form.reportValidity()) return;
      const feedback = draft();
      if (feedback.quality === "measured" && feedback.main == null && feedback.backing == null) {
        status.textContent = "Enter a measured length or choose an estimate."; return;
      }
      if (feedback.main == null && feedback.backing == null) feedback.quality = "outcome";
      pending.add(plan.key);
      for (const control of fields) control.disabled = true;
      status.textContent = "Saving feedback...";
      try {
        const body = JSON.stringify({key:plan.key,snapshot:s,feedback});
        const res = privatePreview ? await privatePreview.submit(body) : receiver ? await sendToSheet(body) :
          await fetch(new URL("api/spool-ups",service), { method:"POST", headers:{"Content-Type":"application/json"},
            body, signal:AbortSignal.timeout(12000) });
        if (res.status === 409) throw Error("conflict");
        if (res.status === 429) throw Error("limit");
        if (res.status === 422) throw Error("invalid");
        if (!res.ok || (await res.json()).saved !== plan.key) throw Error("unconfirmed");
        receipts.add(plan.key);
        if (!privatePreview) try { storePlan(plan,true); if(receiver) savedControl(); } catch {}
        done();
        for (const item of ready.values()) if (item.host?.isConnected) item.host.dispatchEvent(new CustomEvent("spool-saved",{detail:plan.key}));
      } catch (e) {
        status.textContent = e.message === "limit" ? "Please try later. You can save on this device." :
          e.message === "invalid" ? "Not saved. Check your lengths and remove links or contact info from the note." :
          e.message === "conflict" ? "This setup already has feedback. No new report was saved." :
          privatePreview ? "Save not confirmed. Please retry." : "Save not confirmed. Retry or save on this device for later.";
      } finally {
        pending.delete(plan.key);
        for (const control of fields) control.disabled = false;
      }
    };
    if (receipts.has(plan.key)) done();
    parent.appendChild(host);
    return host;
  }
  // A blur/change in the Wizard can rerender the estimate mid-click. Keep the
  // adjacent form mounted when that render reproduces the same calculation.
  const slots = new WeakMap();
  function refresh(parent,render) {
    const slot = slots.get(parent) || {node:document.createElement("div")};
    slots.set(parent,slot);
    slot.current = false;
    render();
    if (!slot.current) slot.node.remove();
  }
  function show(parent,d) {
    try {
      const s = snapshot(d);
      if (!s || !parent) return;
      const key = JSON.stringify(s);
      const plan = ready.get(key) || read().find(p => JSON.stringify(p.snapshot) === key) ||
        {key:crypto.randomUUID(),snapshot:s};
      if (ready.size >= 50 && !ready.has(key)) ready.delete(ready.keys().next().value);
      ready.set(key,plan);
      const slot=slots.get(parent);
      if (slot) {
        slot.current=true;
        if (slot.node.previousElementSibling!==parent) parent.after(slot.node);
        if (plan.host && plan.host.parentNode===slot.node) return;
        slot.node.replaceChildren();
        parent=slot.node;
      }
      if (!plan.host || plan.host.isConnected && plan.host.parentNode !== parent) plan.host = card(parent,plan,false);
      else parent.appendChild(plan.host);
    } catch (err) { console.warn("Spool-up form unavailable",err.message); }
  }
  global.ReelCalcSpool = {show,refresh};
  if (document.currentScript.hasAttribute("data-sheet-preview")) {
    global.ReelCalcSpool.preview = (parent,plan,adapter) => card(parent,plan,true,adapter);
    return;
  }
  function showSaved(origin) {
    let panel=document.querySelector("[data-rc-saved-list]");
    if(panel){panel.remove();return;}
    const parent=document.querySelector("[data-rc-saved-toggle]") || origin;
    panel=document.createElement("section");
    panel.dataset.rcSavedList="";
    panel.style.cssText="grid-column:1/-1;min-width:0;width:100%;max-width:760px;margin:0 auto;padding:0 12px;box-sizing:border-box";
    const plans=read();
    if(!plans.length) panel.textContent="No saved setups in this browser.";
    for(const plan of plans) card(panel,plan,true);
    parent.after(panel);
    panel.scrollIntoView({block:"nearest"});
  }
  function savedControl() {
    const existing=document.querySelector("[data-rc-saved-toggle]");
    if (!read().length) { existing?.remove();return; }
    if (existing || !document.body) return;
    document.querySelector("[data-rc-saved-list]")?.remove();
    const button=document.createElement("button");
    button.dataset.rcSavedToggle="";
    button.type="button";
    button.textContent="Saved setups";
    button.style.cssText="display:block;grid-column:1/-1;margin:10px auto;padding:10px 14px;color:#09655b;background:#f4faf8;border:1px solid #bdd6d2;border-radius:6px;font:600 14px system-ui;cursor:pointer";
    button.onclick=()=>showSaved(button);
    const mount=document.querySelector("[data-reelcalc-calculator],#reelcalc-homepage-calculator-app,[data-reelcalc-line-page]");
    // A reel calculator renders in a shadow root. Children of its host are invisible.
    if(mount)mount.before(button);
    else (document.querySelector(".calculator-container,main") || document.body).prepend(button);
  }
  // The standalone Squarespace PE block has no JS module. Observe only its finished
  // display; never run a second estimate or change its canonical unit conversions.
  function watchPE() {
    const reel=document.getElementById("reelPe"), working=document.getElementById("workingPe");
    const output=working?.closest(".calculator-container")?.querySelector("#output");
    if(!reel || !output || typeof getPEDiameterIn!=="function" || typeof canonicalInputs==="undefined")return;
    const yards=text=>Number(text?.match(/(\d+(?:\.\d+)?) yards/)?.[1]);
    function update() {
      if (output.querySelector("[data-spool-feedback]"))return;
      const text=output.textContent;
      const capacity=text.startsWith("Capacity Only Result");
      if(capacity!==isCapacityOnly || (!capacity && !text.startsWith("You need:")))return;
      const mainYd=capacity?yards(text):canonicalInputs.workingYards;
      const backYd=capacity?null:yards(text.split("Backing:")[1]);
      const fullYd=capacity?mainYd:yards(text.split("Estimated full spool amount with PE ")[1]);
      if(!mainYd || !(fullYd>0) || (!capacity && !Number.isFinite(backYd)))return;
      show(output,{surface:"pe",version:"pe-squarespace-v1",reel:{},unit:isMetric?"m":"yd",
        rating:{peSize:Number(reel.value),capacityYards:canonicalInputs.reelYards,referenceDiameterIn:getPEDiameterIn(reel.value),type:"PE"},
        line:{...document.querySelector("[data-spool-preload]")?.spoolLine,peEstimate:true,pe:Number(working.value),type:"Braid",dia_in:getPEDiameterIn(working.value)},
        backing:capacity?null:{type:"unspecified",dia_in:canonicalInputs.backingDiaIn},mainYd,backYd,fullYd,
        inputs:{reelLength:Number(document.getElementById("reelLength").value),iptInches:canonicalInputs.iptInches}});
    }
    new MutationObserver(update).observe(output,{childList:true});
    update();
  }
  function initSaved(){
    watchPE();
    if(receiver){savedControl();return;}
    const saved = document.querySelector("[data-spool-saved]");
    if (saved) {
      const plans = read();
      if (!plans.length) saved.textContent = "No setups saved on this device.";
      for (const p of plans) card(saved,p,true);
    } else if (read().length) {
      const link = document.createElement("a");
      link.href = new URL("spool-ups",service);
      link.target = "_top";
      link.textContent = "View saved spool-ups";
      link.style.cssText = "display:block;margin:12px auto;text-align:center;color:#09655b;font:bold 14px system-ui";
      document.body.prepend(link);
    }
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",initSaved,{once:true});
  else initSaved();
  for(const [marker,d] of queued) if(marker.isConnected) show(marker,d);
})(window);
