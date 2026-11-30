import test from 'node:test';
import assert from 'node:assert/strict';
import { secPerformance } from './sec-company-performance.mjs';

const fact = (start, end, val, form, filed, number) =>
  ({ start, end, val: val * 1e6, form, filed, accn: `0000123456-26-${String(number).padStart(6, '0')}` });
const tag = rows => ({ units: { USD: rows } });
const filing = facts => ({ cik: 123456, facts: { 'us-gaap': facts } });
const publishDate = '2026-11-30';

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
