import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from 'esbuild';

const bundle = await build({ entryPoints: [fileURLToPath(new URL('../src/utils/promotionSchedule.ts', import.meta.url))], bundle: true, write: false, platform: 'node', format: 'cjs' });
const sandbox = { module: { exports: {} } };
vm.runInNewContext(bundle.outputFiles[0].text, sandbox);
const { isPromoExpired } = sandbox.module.exports;
const now = new Date(2026, 10, 11, 12, 30);

test('disabled campaigns and always-active opening-hour boundaries remain consistent', () => {
  assert.equal(isPromoExpired(null, now), false);
  assert.equal(isPromoExpired({ isActive: false }, now), true);
  assert.equal(isPromoExpired({ timeDepth: 'always', startHour: '12:30', endHour: '12:30' }, now), false);
  assert.equal(isPromoExpired({ timeDepth: 'always', startHour: '13:00' }, now), true);
});

test('recurrence skips only the year/quarter/month restrictions defined by its period', () => {
  assert.equal(isPromoExpired({ selectedYears: [2025] }, now), true);
  assert.equal(isPromoExpired({ isRecurring: true, recurringType: 'yearly', selectedYears: [2025] }, now), false);
  assert.equal(isPromoExpired({ isRecurring: true, recurringType: 'yearly', selectedQuarters: ['Q1'] }, now), true);
  assert.equal(isPromoExpired({ isRecurring: true, recurringType: 'quarterly', selectedQuarters: ['Q1'], selectedMonths: [1] }, now), true);
  assert.equal(isPromoExpired({ isRecurring: true, recurringType: 'monthly', selectedQuarters: ['Q1'], selectedMonths: [1] }, now), false);
});

test('day-of-month and weekday restrictions use the existing OR rule', () => {
  assert.equal(isPromoExpired({ selectedDays: [1], selectedWeekdays: ['Wed'] }, now), false);
  assert.equal(isPromoExpired({ selectedDays: [11], selectedWeekdays: ['Mon'] }, now), false);
  assert.equal(isPromoExpired({ selectedDays: [1], selectedWeekdays: ['Mon'] }, now), true);
  assert.equal(isPromoExpired({ selectedDays: [], selectedWeekdays: [] }, now), false);
});
