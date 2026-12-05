import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({ window: {}, document: { addEventListener() {} }, console, URL, URLSearchParams });
for (const file of ['js/calculator-core.js', 'js/recommendation-engine.js', 'js/wizard.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
}
const run = code => vm.runInContext(code, context);
run(`
  for (const name of ['manualReelYards', 'manualReelLb', 'manualReelRatingMode', 'manualLineLb', 'manualLineDiameter',
    'manualBackingLb', 'manualBackingDiameter', 'manualLineType', 'manualBackingType', 'mainLineYards', 'mainLineSlider',
    'manualReelCapacityLabel', 'manualReelStrengthLabel', 'lineLbLabel', 'manualLineStrengthLabel', 'manualLineDiameterLabel',
    'backingLbLabel', 'manualBackingStrengthLabel', 'manualBackingDiameterLabel', 'mainLineYardsLabel']) {
    el[name] = { value: '', textContent: '', setAttribute() {} };
  }
  populateLineFilters = function() {};
  populateBackingFilters = function() {};
  renderAll = updateUnitLabels;
  trackWizardEvent = function() {};
  state.useManualReel = state.useManualLine = state.useManualBacking = true;
  state.path = 'exact';
  state.lines = [];
`);
const snap = () => run(`({
  diameter: state.manualReel.rated_line_diameter_in, capacity: state.manualReel.capacity_yards,
  mode: state.manualReel.manual_reel_entry_mode, lb: state.manualReel.rated_line_lb,
  lineDiameter: state.manualLine.dia_in, lineLb: state.manualLine.lb,
  backingDiameter: state.manualBacking.dia_in, backingLb: state.manualBacking.lb,
  full: calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()),
  backing: calculateActualLineCalibratedBacking(getActiveReel(), getActiveMainLine(), 10, getBackingLine(), state.lines).backingYards
})`);
let cases = 0, switches = 0;
for (const category of ['spinning', 'baitcasting', 'conventional']) {
  for (const [unit, mode, values] of [
    ['metric', 'diameter', ['0.001', '0.180', '0.330', '0.900', '1.013744']],
    ['standard', 'diameter', ['0.007', '0.035433070866']],
    ['standard', 'strength', ['6', '15', '40', '80']],
    ['metric', 'strength', ['6.8', '31.7']]
  ]) for (const rating of values) {
    context.scenario = { category, unit, mode, rating };
    run(`
      for (const input of Object.values(el)) unitInputValues.delete(input);
      state.unitSystem = scenario.unit;
      state.reelCategory = scenario.category;
      state.manualReelRatingMode = scenario.mode;
      el.manualReelLb.value = scenario.rating;
      el.manualReelYards.value = '400.1234';
      el.manualLineType.value = 'Monofilament';
      el.manualLineLb.value = '30.123';
      el.manualLineDiameter.value = scenario.unit === 'metric' ? '0.600123' : '0.020123';
      el.manualBackingType.value = 'Braid';
      el.manualBackingLb.value = '50.123';
      el.manualBackingDiameter.value = scenario.unit === 'metric' ? '0.210123' : '0.008123';
      el.mainLineYards.value = '';
      updateManualReel(); updateManualLine(); updateManualBacking();
    `);
    const before = snap();
    for (let i = 0; i < 20; i++) {
      run(`switchUnitSystem(state.unitSystem === 'metric' ? 'standard' : 'metric')`);
      assert.deepEqual(snap(), before, `${category} ${unit} ${mode} ${rating} changed on switch ${i}`);
      switches++;
    }
    assert.equal(run('el.manualReelLb.value'), rating, 'Original entered text must return');
    assert.equal(run('el.manualReelYards.value'), '400.1234');
    assert.equal(run('el.mainLineYards.value'), '');
    cases++;
  }
}

// Editing a converted field replaces the cached value; clearing cannot resurrect it.
run(`state.unitSystem = 'metric'; state.manualReelRatingMode = 'diameter'; el.manualReelLb.value = '0.900'; updateManualReel(); switchUnitSystem('standard');`);
assert.match(run('el.manualReelStrengthLabel.textContent'), /diameter in/);
run(`el.manualReelLb.value = '0.040'; unitInputValues.delete(el.manualReelLb); updateManualReel(); switchUnitSystem('metric');`);
assert.equal(run('el.manualReelLb.value'), '1.016');
assert.equal(run('state.manualReel.rated_line_diameter_in'), 0.04);
run(`el.manualReelLb.value = ''; unitInputValues.delete(el.manualReelLb); updateManualReel(); switchUnitSystem('standard'); switchUnitSystem('metric');`);
assert.equal(run('state.manualReel'), null);
assert.equal(run('el.manualReelLb.value'), '');

// Unrelated edits must not replace a diameter with its rounded display value.
run(`el.manualReelLb.value = '0.900'; updateManualReel(); switchUnitSystem('standard'); el.manualReelYards.value = '600'; unitInputValues.delete(el.manualReelYards); updateManualReel();`);
assert.equal(run('state.manualReel.rated_line_diameter_in'), 0.9 / 25.4);
assert.equal(run('state.manualReel.capacity_yards'), 600);
run(`switchUnitSystem('metric');`);
assert.equal(run('el.manualReelLb.value'), '0.900');
assert.equal(run('state.manualReel.capacity_yards'), 600);
console.log(JSON.stringify({ passed: true, cases, switches, editsAndClearing: 'passed', unchangedCapacityAndBacking: true }));
