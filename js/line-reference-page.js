(function (global) {
  "use strict";
  function mount(root) {
    if (root.dataset.linePageReady === "true") return true;
    var form = root.querySelector("[data-reference-form]");
    if (!form || !global.ReelCalcCore) return false;
    var fields = Object.fromEntries(["size", "diameter", "length", "diamUnit", "lengthUnit"].map(function (name) { return [name, form.elements.namedItem(name)]; }));
    var output = form.querySelector("output");
    function compute() {
      var selected = fields.size.selectedOptions[0];
      var dia = Number(fields.diameter.value), length = Number(fields.length.value);
      if (!form.checkValidity() || !selected || !(dia > 0) || !(length > 0)) {
        output.textContent = "Enter a positive printed diameter and its matching length.";
        return;
      }
      var inches = function(value, unit) { return unit === "mm" ? global.ReelCalcCore.mmToInches(value) : value; };
      var yards = fields.lengthUnit.value === "m" ? length / 0.9144 : length;
      var result = global.ReelCalcCore.capacityFromRating({capacityYards: yards, referenceDiameterIn: inches(dia, fields.diamUnit.value)}, inches(Number(selected.dataset.diameter), selected.dataset.unit));
      if (!(result > 0) || !Number.isFinite(result)) { output.textContent = "Check the printed rating."; return; }
      output.textContent = "Estimated full capacity: " + new Intl.NumberFormat("en-US", {maximumFractionDigits: 1}).format(fields.lengthUnit.value === "m" ? result * 0.9144 : result) + " " + fields.lengthUnit.value + " (no backing). Stop at the recommended fill level.";
    }
    form.addEventListener("submit", function(event) { event.preventDefault(); compute(); });
    form.querySelector('button[type="submit"]').disabled = false;
    form.addEventListener("input", function() { if (fields.diameter.value && fields.length.value) compute(); else output.textContent = "Enter the rating printed on your reel."; });
    root.dataset.linePageReady = "true";
    return true;
  }
  global.ReelCalcLineReferences = {mount: mount};
  var root = document.querySelector('[data-line-role="diameter-reference"]');
  if (root) mount(root);
})(window);
