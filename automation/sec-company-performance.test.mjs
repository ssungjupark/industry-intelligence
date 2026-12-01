import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceSecPerformance, secCompanyTargets, secPerformance } from './sec-company-performance.mjs';

const fact = (start, end, val, form, filed, number) =>
  ({ start, end, val: val * 1e6, form, filed, accn: `0000123456-26-${String(number).padStart(6, '0')}` });
const tag = rows => ({ units: { USD: rows } });
const filing = facts => ({ cik: 123456, facts: { 'us-gaap': facts } });
const publishDate = '2026-11-30';

test('SEC collection includes new registrations and retains existing identity overrides', () => {
  const result = secCompanyTargets([
    { slug: 'existing', country: 'KR', ticker: '000000' },
  ], { existing: { cik: '0000012345' } }, [
    { slug: 'existing', country: 'KR', ticker: '000000', sec: { profile: 'banking' } },
    { slug: 'new-us', country: 'US', ticker: 'NEW' },
    { slug: 'new-kr', country: 'KR', ticker: '111111' },
  ]);
  assert.deepEqual(result, [
    { slug: 'existing', override: { cik: '0000012345', profile: 'banking' }, ticker: null },
    { slug: 'new-us', override: {}, ticker: 'NEW' },
  ]);
});

test('SEC refresh keeps an extra year of quarters for the oldest visible growth comparison', () => {
  const quarters = Array.from({ length: 13 }, (_, index) => {
    const year = 2023 + Math.floor(index / 4);
    const quarter = index % 4 + 1;
    return {
      year, quarter, end: new Date(Date.UTC(year, quarter * 3, 0)).toISOString().slice(0, 10),
      revenue: 100 + index, operatingProfit: 20,
      sourceUrl: `https://www.sec.gov/Archives/quarter-${index}`,
    };
  });
  const incoming = { currency: 'USD', standard: 'US GAAP', quarters };
  const previous = { ...incoming, quarters: quarters.slice(-9) };
  assert.deepEqual(advanceSecPerformance(previous, incoming).quarters, quarters.slice(-12));
});

test('SEC series uses fiscal intervals, preserves the two Q4 source filings, and ignores a future filing', () => {
  const revenue = [
    fact('2024-07-01', '2025-06-30', 100, '10-K', '2025-07-30', 1),
    fact('2025-07-01', '2025-09-30', 28, '10-Q', '2025-10-28', 2),
    fact('2025-07-01', '2025-12-31', 59, '10-Q', '2026-01-28', 3),
    fact('2025-07-01', '2026-03-31', 91, '10-Q', '2026-04-28', 4),
    fact('2025-07-01', '2026-06-30', 126, '10-K', '2026-07-30', 5),
    fact('2026-07-01', '2026-09-30', 40, '10-Q', '2026-10-28', 6),
    fact('2026-07-01', '2026-09-30', 999, '10-Q/A', '2026-12-01', 9),
  ];
  const exactProfit = revenue.map(row => ({ ...row, val: row.val * 0.25 }));
  const fake = { ...exactProfit[5], accn: revenue[6].accn, val: 9e12 };
  const chart = secPerformance(filing({ Revenues: tag(revenue), OperatingIncomeLoss: tag([...exactProfit, fake]) }), publishDate);
  assert.equal(chart.fiscalYearLabels, true);
  const q4 = chart.quarters.find(row => row.year === 2026 && row.quarter === 4);
  assert.equal(q4.revenue, 35);
  assert.match(q4.sourceUrl, /000005-index\.htm$/);
  assert.match(q4.calculationBaseUrl, /000004-index\.htm$/);
  assert.deepEqual(chart.quarters.at(-1), {
    year: 2027, quarter: 1, end: '2026-09-30', revenue: 40, operatingProfit: 10,
    sourceUrl: 'https://www.sec.gov/Archives/edgar/data/123456/000012345626000006/0000123456-26-000006-index.htm',
  });
});

test('bank data uses net interest plus noninterest when a matching consolidated total is not tagged', () => {
  const interest = [
    fact('2024-01-01', '2024-12-31', 80, '10-K', '2025-02-21', 1),
    fact('2025-01-01', '2025-12-31', 90, '10-K', '2026-02-20', 2),
  ];
  const revenues = interest.map(row => ({ ...row, val: row.val * 0.5 }));
  const net = interest.map(row => ({ ...row, val: row.val * 0.19 }));
  const result = secPerformance(filing({
    InterestIncomeExpenseNet: tag(interest), NoninterestIncome: tag(revenues), NetIncomeLoss: tag(net),
  }), publishDate, 'banking');
  assert.equal(result.profile, 'banking');
  assert.equal(result.quarters.length, 0);
  assert.equal(result.reportedYears.at(-1).revenue, 135);
  assert.equal(result.reportedYears.at(-1).operatingProfit, null);
  assert.equal(result.reportedYears.at(-1).netIncome, 17.1);
});

const chartPoint = (quarter, end, revenue, operatingProfit, sourceUrl = 'https://www.sec.gov/old') =>
  ({ year: 2026, quarter, end, revenue, operatingProfit, sourceUrl });
const series = (...quarters) => ({ currency: 'USD', standard: 'US GAAP', fiscalYearLabels: false, quarters, reportedHalves: [] });

test('the automatic refresh preserves periods, complete metrics and original citations on partial or duplicate results', () => {
  const first = chartPoint(1, '2026-03-31', 100, 10);
  const second = chartPoint(2, '2026-06-30', 110, 11);
  const saved = series(first, second);
  const duplicate = { ...first, sourceUrl: 'https://www.sec.gov/comparative-statement' };
  const incomplete = { ...second, revenue: 150, operatingProfit: null };
  assert.strictEqual(advanceSecPerformance(saved, series(duplicate, incomplete)), saved);
  assert.strictEqual(advanceSecPerformance(saved, { ...series(), currency: 'EUR' }), saved);
  assert.strictEqual(advanceSecPerformance(saved, null), saved);
  const third = chartPoint(3, '2026-09-30', 130, 13, 'https://www.sec.gov/new');
  const updated = advanceSecPerformance(saved, series(incomplete, third));
  assert.deepEqual(updated.quarters, [first, second, third]);
  assert.strictEqual(advanceSecPerformance(updated, series(incomplete, third)), updated);
});

test('a complete revision or a directly reported quarter can replace the same saved period', () => {
  const first = chartPoint(1, '2026-03-31', 100, 10);
  const derived = { ...chartPoint(2, '2026-06-30', 110, 11), calculationBaseUrl: 'https://www.sec.gov/base' };
  const corrected = { ...first, revenue: 102, sourceUrl: 'https://www.sec.gov/revised' };
  const direct = chartPoint(2, '2026-06-30', 110, 11, 'https://www.sec.gov/direct');
  const saved = series(first, derived);
  assert.deepEqual(advanceSecPerformance(saved, series(corrected, direct)).quarters, [corrected, direct]);
  const unaligned = { ...corrected, end: '2026-03-30' };
  assert.strictEqual(advanceSecPerformance(saved, series(unaligned)), saved);
});
