import test from 'node:test';
import assert from 'node:assert/strict';
import { headers, serializeMatrix, typedRoundTrip, validateGuideRows } from './line-csv-validate.mjs';

function fixture() {
  const fields = { 'Product Type [Non Editable]': 'SERVICE', 'Product Page': 'lines',
    'Product URL': 'test-guide', Title: 'Test guide', Description: '<p>Test, "quoted"\nnext line</p>',
    SKU: 'RCL00001', Price: '0', 'On Sale': 'No', Stock: 'Unlimited', Tags: 'reelcalc-line-guide',
    Visible: 'No', 'Hosted Image URLs': 'https://example.com/image.jpg' };
  return [headers, headers.map(header => fields[header] ?? '')];
}

test('typed CSV roundtrip preserves Unicode, leading zeros, blanks and embedded newlines', async () => {
  const matrix = [['Text', 'Identifier', 'Zero', 'Blank'], ['caf\u00e9 \u65e5\u672c', '000123', '0', ''],
    ['<p title="a,b">line1\r\nline2</p>', '0.0100', '0', '']];
  for (const bom of [Buffer.alloc(0), Buffer.from([239, 187, 191])]) {
    const result = await typedRoundTrip(Buffer.concat([bom, Buffer.from(serializeMatrix(matrix), 'utf8')]), 'fixture');
    assert.deepEqual(result.matrix, matrix);
    assert.equal(result.exactByteRoundTripPassed, true);
  }
});

test('invalid UTF-8 is rejected rather than replaced', async () => {
  await assert.rejects(typedRoundTrip(Buffer.from([0xc3, 0x28]), 'invalid'), /encoded data|encoding/i);
});

test('hidden new service guide schema is accepted', () => {
  assert.equal(validateGuideRows(fixture(), 1, 'lines').length, 1);
});

test('public visibility, existing IDs and wrong headers are rejected', () => {
  for (const [column, value] of [[26, 'Yes'], [0, 'existing-id'], [1, 'existing-variant']]) {
    const matrix = fixture();
    matrix[1][column] = value;
    assert.throws(() => validateGuideRows(matrix, 1, 'lines'));
  }
  const matrix = structuredClone(fixture());
  [matrix[0][0], matrix[0][1]] = [matrix[0][1], matrix[0][0]];
  assert.throws(() => validateGuideRows(matrix, 1, 'lines'), /header text\/order/);
});

test('extra rows and duplicate SKUs or URLs are rejected', () => {
  const matrix = fixture();
  matrix.push([...matrix[1]]);
  assert.throws(() => validateGuideRows(matrix, 1, 'lines'), /wrong guide count/);
  assert.throws(() => validateGuideRows(matrix, 2, 'lines'), /duplicate/);
});
