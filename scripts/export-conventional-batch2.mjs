import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reportFile = path.join(root, 'outputs/conventional-expansion-2026-12-05-batch2/build-report.json');
const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
const matrix = JSON.parse(fs.readFileSync(path.join(root, report.importMatrixPath), 'utf8'));
const delivery = path.dirname(report.csvPath);
const runtime = process.env.CODEX_ARTIFACT_MODULES || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules';
const modules = path.join(delivery, 'node_modules');
fs.mkdirSync(delivery, { recursive: true });
if (!fs.existsSync(modules)) fs.symlinkSync(runtime, modules, 'junction');
const { Workbook } = await import(pathToFileURL(path.join(modules, '@oai/artifact-tool/dist/artifact_tool.mjs')).href);
const workbook = Workbook.create();
const sheet = workbook.worksheets.add('Squarespace import');
const range = sheet.getRangeByIndexes(0, 0, matrix.length, matrix[0].length);
range.values = matrix;
workbook.recalculate();
const values = range.values;
assert.deepEqual(values, matrix, 'Spreadsheet values differ from checked import matrix');
assert.equal(matrix.length - 1, report.newReels);
const columns = Object.fromEntries(matrix[0].map((name, index) => [name, index]));
for (const row of matrix.slice(1)) {
  assert.equal(row[columns.Visible], 'No');
  assert.equal(row[columns['Product ID [Non Editable]']], '');
  assert.equal(row[columns['Variant ID [Non Editable]']], '');
  assert.equal(row[columns['Product Type [Non Editable]']], 'SERVICE');
  assert.equal(row[columns.Tags], 'reelcalc-reel-guide');
}
// Keep the existing Squarespace CSV contract: all quoted fields and CRLF records.
const csv = values.map(row => row.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n';
const roundTrip = await Workbook.fromCSV(csv, { sheetName: 'Reimport check' });
assert.deepEqual(roundTrip.worksheets.getItemAt(0).getRangeByIndexes(0, 0, matrix.length, matrix[0].length).values, matrix, 'CSV round trip changed values');
fs.writeFileSync(report.csvPath, csv, 'utf8');
fs.writeFileSync(path.join(delivery, 'import-validation.json'), JSON.stringify({ rows: report.newReels, columns: matrix[0].length, hidden: true, noProductIds: true, spreadsheetRoundTrip: true, csvPath: report.csvPath }, null, 2) + '\n');
console.log(JSON.stringify({ rows: report.newReels, csvPath: report.csvPath, roundTrip: 'passed' }));
