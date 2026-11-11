import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

async function load(relative) {
  const bundle = await build({ entryPoints: [fileURLToPath(new URL(relative, import.meta.url))], bundle: true, write: false, platform: 'node', format: 'cjs' });
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(bundle.outputFiles[0].text, sandbox);
  return sandbox.module.exports;
}
const text = await load('../src/utils/text.ts');
const { parsePrometheus } = await load('../src/utils/prometheus.ts');
const { readQueryNumber, readQueryList } = await load('../src/utils/searchParams.ts');

test('digit grouping preserves decimal, signed and long text displays', () => {
  const samples = ['', '0', '-1234567', '1234567.1234', '001234567', 'abc123456', '123456abc', 'A123456B', undefined];
  for (let digits = 1; digits < 200; digits++) samples.push('1'.repeat(digits));
  for (const sample of samples) assert.equal(text.formatThousands(sample), `${sample ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, ','), String(sample));
});

test('email validation preserves accepted shapes and handles long invalid domains', () => {
  const samples = ['a@b.c', 'a@b.', 'a@.b', 'a@@b.c', 'a b@c.d', 'a@b..c', 'a@b.c.d', '', 'x@' + 'a'.repeat(200000)];
  for (const sample of samples) assert.equal(text.isEmailAddress(sample), /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sample), sample.slice(0, 50));
});

test('scalar labels reject object coercion and trimming handles large slash inputs', () => {
  assert.equal(text.scalarText({ title: 'unexpected record' }), '');
  assert.equal(text.scalarText(0), '0');
  assert.equal(text.scalarText(false), 'false');
  assert.equal(text.trimTrailingSlashes('https://example.test/' + '/'.repeat(200000)), 'https://example.test');
  assert.equal(text.trimEdgeCharacter('___report___', '_'), 'report');
});

test('URL filters preserve zeroes, empty values and legacy single-value aliases', () => {
  const params = new URLSearchParams('zero=0&blank=&space=+&bad=invalid&maSites=1101,+1102,,&storeId=legacy&orderId=R1');
  assert.equal(readQueryNumber(params, 'zero'), 0);
  assert.equal(readQueryNumber(params, 'blank'), undefined);
  assert.equal(readQueryNumber(params, 'space'), 0);
  assert.equal(readQueryNumber(params, 'missing'), undefined);
  assert.ok(Number.isNaN(readQueryNumber(params, 'bad')));
  assert.deepEqual(Array.from(readQueryList(params, 'maSites', 'storeId')), ['1101', '1102']);
  assert.deepEqual(Array.from(readQueryList(params, 'soCTus', 'orderId')), ['R1']);
  params.set('maSites', ' , ');
  assert.deepEqual(Array.from(readQueryList(params, 'maSites', 'storeId')), []);
});

test('monitoring samples preserve labels, escaped text, exponents and timestamps', () => {
  const input = '# HELP ignored\nrequests_total{method="GET",path="a\\\"b",message="one\\ntwo"} 12 12345\nlatency_sum -1.5e+2\nratio .25\nnot_finite NaN\nother +Inf\nbad 0x10\nbad 1.2.3\nbad 4 invalid_timestamp';
  assert.deepEqual(JSON.parse(JSON.stringify(parsePrometheus(input))), [
    { name: 'requests_total', labels: { method: 'GET', path: 'a"b', message: 'one\ntwo' }, value: 12 },
    { name: 'latency_sum', labels: {}, value: -150 },
    { name: 'ratio', labels: {}, value: 0.25 },
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(parsePrometheus('metric{label="' + '\\'.repeat(200000) + '"} invalid'))), []);
});
