import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { readCompanyOnboarding } from './company-onboarding.mjs';

const SEC_HEADERS = {
  'user-agent': 'Industry Intelligence Research (https://industry-intelligence-nine.vercel.app/)',
  accept: 'application/json',
};
const DAY = 86_400_000;
const MILLION = 1_000_000;
const ACCESSION = /^\d{10}-\d{2}-\d{6}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FILINGS = /^(?:10-[KQ]|20-F|40-F|6-K)(?:\/A)?$/;
const CURRENCIES = ['USD', 'EUR', 'JPY', 'DKK', 'CHF', 'BRL', 'GBP', 'TWD', 'KRW'];
const QUARTER_HISTORY = 12;
const HALF_HISTORY = 6;
const YEAR_HISTORY = 5;
const PERIODS = [['quarters', 'quarter', QUARTER_HISTORY], ['reportedHalves', 'half', HALF_HISTORY], ['reportedYears', null, YEAR_HISTORY]];
const CONCEPTS = {
  'us-gaap': {
    revenue: ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet', 'RevenueFromContractWithCustomerIncludingAssessedTax'],
    banking: ['RevenuesNetOfInterestExpense'],
    operating: ['OperatingIncomeLoss'],
    net: ['NetIncomeLoss', 'ProfitLoss'],
  },
  'ifrs-full': {
    revenue: ['Revenue', 'RevenueFromContractsWithCustomers'],
    banking: [],
    operating: ['ProfitLossFromOperatingActivities'],
    net: ['ProfitLossAttributableToOwnersOfParent', 'ProfitLoss'],
  },
};

const dateNumber = value => Date.parse(value + 'T00:00:00Z') / DAY;
const dayAfter = value => new Date((dateNumber(value) + 1) * DAY).toISOString().slice(0, 10);
const length = (start, end) => dateNumber(end) - dateNumber(start) + 1;
const isDuration = (row, min, max) => length(row.start, row.end) >= min && length(row.start, row.end) <= max;
const filingUrl = (cik, accn) => `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accn.replaceAll('-', '')}/${accn}-index.htm`;

function collectFacts(taxonomy, names, currency, asOf, cutoff) {
  const facts = new Map();
  for (const name of names) {
    for (const row of taxonomy[name]?.units?.[currency] ?? []) {
      if (!DATE.test(row.start) || !DATE.test(row.end) || !DATE.test(row.filed) || !ACCESSION.test(row.accn) ||
          !FILINGS.test(row.form) || row.filed > asOf || row.end < cutoff || row.filed < row.end || !Number.isFinite(row.val)) continue;
      const key = `${row.start}/${row.end}/${row.accn}`;
      if (!facts.has(key)) facts.set(key, row);
    }
  }
  return facts;
}

function observations(taxonomy, concepts, currency, asOf, profile) {
  const cutoff = `${Number(asOf.slice(0, 4)) - 4}-01-01`;
  const revenue = collectFacts(taxonomy, profile === 'banking' ? concepts.banking : concepts.revenue, currency, asOf, cutoff);
  if (profile === 'banking') {
    const interest = collectFacts(taxonomy, ['InterestIncomeExpenseNet'], currency, asOf, cutoff);
    const other = collectFacts(taxonomy, ['NoninterestIncome'], currency, asOf, cutoff);
    for (const [key, row] of interest) {
      const noninterest = other.get(key);
      if (!revenue.has(key) && noninterest) revenue.set(key, { ...row, val: row.val + noninterest.val });
    }
  }
  const profit = collectFacts(taxonomy, profile === 'banking' ? concepts.net : concepts.operating, currency, asOf, cutoff);
  const net = collectFacts(taxonomy, concepts.net, currency, asOf, cutoff);
  return [...revenue].filter(([, row]) => row.val > 0).map(([key, row]) => ({
    ...row,
    revenue: row.val,
    profit: profit.get(key)?.val ?? null,
    net: net.get(key)?.val ?? null,
  })).sort((a, b) => b.filed.localeCompare(a.filed) || b.accn.localeCompare(a.accn));
}

function newest(rows, start, min, max, expectedEnd) {
  const eligible = rows.filter(row => row.start === start && isDuration(row, min, max) && (!expectedEnd || row.end === expectedEnd));
  if (!eligible.length) return undefined;
  // Keep reported start/end and prefer a statement containing both metrics for that exact window.
  const end = eligible[0].end;
  return eligible.find(row => row.end === end && row.profit !== null) ?? eligible[0];
}

function derive(end, base) {
  if (!end || !base || end.start !== base.start || end.revenue <= base.revenue || end.end <= base.end) return undefined;
  return {
    ...end,
    start: dayAfter(base.end),
    revenue: end.revenue - base.revenue,
    profit: end.profit === null || base.profit === null ? null : end.profit - base.profit,
    net: end.net === null || base.net === null ? null : end.net - base.net,
    baseAccession: base.accn,
    baseCik: base.filingCik,
  };
}

function periodCollection(rows, cik, profile) {
  const annual = new Map();
  for (const row of rows) {
    if (!/^(10-K|20-F|40-F)(?:\/A)?$/.test(row.form) || !isDuration(row, 350, 380)) continue;
    const existing = annual.get(row.end);
    if (!existing || (existing.profit === null && row.profit !== null && row.start === existing.start)) annual.set(row.end, row);
  }
  const years = [...annual.values()].sort((a, b) => a.end.localeCompare(b.end)).slice(-YEAR_HISTORY);
  if (!years.length) return { quarters: [], reportedHalves: [], reportedYears: [] };
  const lastAnnual = years.at(-1);
  const periods = [...years.map(row => ({ year: Number(row.end.slice(0, 4)), start: row.start, full: row })),
    { year: Number(lastAnnual.end.slice(0, 4)) + 1, start: dayAfter(lastAnnual.end), full: null }];
  const quarters = [];
  const reportedHalves = [];
  const point = (row, position) => ({
    ...position,
    end: row.end,
    revenue: row.revenue / MILLION,
    operatingProfit: profile === 'banking' ? null : row.profit === null ? null : row.profit / MILLION,
    ...(row.net === null ? {} : { netIncome: row.net / MILLION }),
    sourceUrl: filingUrl(row.filingCik ?? cik, row.accn),
    ...(row.baseAccession ? { calculationBaseUrl: filingUrl(row.baseCik ?? cik, row.baseAccession) } : {}),
  });
  for (const { year, start, full } of periods) {
    const annualStartRows = rows.filter(row => row.start === start);
    const first = newest(annualStartRows, start, 78, 108);
    const half = newest(annualStartRows, start, 165, 198);
    const nine = newest(annualStartRows, start, 252, 290);
    const second = first && (newest(rows, dayAfter(first.end), 78, 108, half?.end) ?? derive(half, first));
    const secondEnd = half?.end ?? second?.end;
    const third = secondEnd && (newest(rows, dayAfter(secondEnd), 78, 108, nine?.end) ?? derive(nine, half));
    const thirdEnd = nine?.end ?? third?.end;
    const fourth = full && thirdEnd && (newest(rows, dayAfter(thirdEnd), 78, 108, full.end) ?? derive(full, nine));
    for (const [i, row] of [first, second, third, fourth].entries()) {
      if (row && isDuration(row, 78, 108)) quarters.push(point(row, { year, quarter: i + 1 }));
    }
    if (half) reportedHalves.push(point(half, { year, half: 1 }));
    const halfTwo = full && half && (newest(rows, dayAfter(half.end), 165, 198, full.end) ?? derive(full, half));
    if (halfTwo && isDuration(halfTwo, 165, 198)) reportedHalves.push(point(halfTwo, { year, half: 2 }));
  }
  const reportedYears = years.map(row => point(row, { year: Number(row.end.slice(0, 4)) }));
  return { quarters: quarters.slice(-QUARTER_HISTORY), reportedHalves: reportedHalves.slice(-HALF_HISTORY), reportedYears, fiscalYearLabels: !lastAnnual.end.endsWith('-12-31') };
}

export function secPerformance(document, asOf, profile = 'operating') {
  if (!Number.isInteger(Number(document?.cik)) || Number(document.cik) < 1 || !DATE.test(asOf)) return null;
  const results = [];
  for (const [taxonomy, concepts] of Object.entries(CONCEPTS)) {
    const facts = document.facts?.[taxonomy];
    if (!facts) continue;
    for (const currency of CURRENCIES) {
      const rows = observations(facts, concepts, currency, asOf, profile);
      if (!rows.length) continue;
      const series = periodCollection(rows, document.cik, profile);
      const count = Math.max(series.quarters.length, series.reportedHalves.length, series.reportedYears.length);
      if (count < 2) continue;
      const latest = [...series.quarters, ...series.reportedHalves, ...series.reportedYears].map(row => row.end).sort().at(-1);
      results.push({ currency, taxonomy, count, latest, ...series });
    }
  }
  results.sort((a, b) => b.latest.localeCompare(a.latest) || b.count - a.count);
  const result = results[0];
  if (!result || length(result.latest, asOf) > 495) return null;
  const quarterly = result.quarters.length >= 2;
  const halfYearly = result.reportedHalves.length >= 2;
  return {
    currency: result.currency,
    standard: result.taxonomy === 'us-gaap' ? 'US GAAP' : 'IFRS',
    fiscalYearLabels: result.fiscalYearLabels,
    ...(profile === 'banking' ? { profile } : {}),
    quarters: quarterly ? result.quarters : [],
    reportedHalves: halfYearly ? result.reportedHalves : [],
    ...(!quarterly && !halfYearly ? { reportedYears: result.reportedYears } : {}),
  };
}

export function advanceSecPerformance(previous, incoming) {
  if (!previous || !incoming) return incoming ?? previous;
  if (previous.currency !== incoming.currency || previous.standard !== incoming.standard ||
      Boolean(previous.fiscalYearLabels) !== Boolean(incoming.fiscalYearLabels) || previous.profile !== incoming.profile) return previous;

  const updated = { ...previous };
  for (const [field, part, limit] of PERIODS) {
    if (!incoming[field]?.length) continue;
    const key = row => part ? `${row.year}-${row[part]}` : row.year;
    const existing = previous[field] ?? [];
    const periods = new Map(existing.map(row => [key(row), row]));
    const lastExisting = existing.at(-1)?.end;
    for (const row of incoming[field]) {
      const saved = periods.get(key(row));
      if (saved) {
        // Keep the original evidence for the same values and don't drop previously verified metrics.
        if (saved.end !== row.end ||
            (saved.operatingProfit != null && row.operatingProfit == null) ||
            (saved.netIncome != null && row.netIncome == null)) continue;
        const hasRevision = saved.revenue !== row.revenue || saved.operatingProfit !== row.operatingProfit ||
          saved.netIncome !== row.netIncome || (saved.calculationBaseUrl && !row.calculationBaseUrl);
        if (!hasRevision) continue;
      } else if (row.end <= (lastExisting ?? '') && existing.some(item => item.end === row.end)) {
        continue;
      }
      periods.set(key(row), row);
    }
    const rows = [...periods.values()].sort((a, b) => a.end.localeCompare(b.end)).slice(-limit);
    if (rows.length !== existing.length || rows.some((row, index) => row !== existing[index])) updated[field] = rows;
  }
  return Object.keys(updated).some(field => updated[field] !== previous[field]) ? updated : previous;
}

function withPredecessor(current, previous) {
  const facts = structuredClone(current.facts);
  for (const [ns, taxonomy] of Object.entries(previous.facts ?? {})) {
    const combined = facts[ns] ??= {};
    for (const [concept, fact] of Object.entries(taxonomy)) {
      const entry = combined[concept] ??= { ...fact, units: {} };
      for (const [unit, rows] of Object.entries(fact.units)) {
        const live = entry.units[unit] ?? [];
        const known = new Set(live.map(row => row.accn));
        entry.units[unit] = live.concat(rows.filter(row => !known.has(row.accn)).map(row => ({ ...row, filingCik: previous.cik })));
      }
    }
  }
  return { ...current, facts };
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: SEC_HEADERS, redirect: 'error', signal: AbortSignal.timeout(12000) });
  if (response.ok) return await response.json();
  await response.body?.cancel();
  throw new Error(`SEC HTTP ${response.status}`);
}

async function readCompanies(json) {
  try {
    return (await json('config/catalog.json')).companies;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const companies = new Map();
  for (const name of ['official-catalog', 'coverage-wave', 'korea-coverage']) {
    try {
      const { tables } = await json(`data/${name}.json`);
      for (const entity of tables.entities) {
        if (entity.entity_type === 'company') companies.set(entity.slug, entity);
      }
    } catch (error) {
      if (error.code !== 'ENOENT' || name === 'official-catalog') throw error;
    }
  }
  return [...companies.values()];
}

export function secCompanyTargets(companies, overrides, onboarding) {
  const entities = new Map(companies.map(company => [company.slug, company]));
  const onboardingBySlug = new Map(onboarding.map(company => [company.slug, company]));
  for (const [slug, company] of onboardingBySlug) entities.set(slug, company);
  return [...entities.values()].flatMap(({ slug, country, ticker }) => {
    const override = { ...overrides[slug], ...onboardingBySlug.get(slug)?.sec };
    const secTicker = override.ticker ?? (country === 'US' ? ticker : null);
    return override.cik || secTicker ? [{ slug, override, ticker: secTicker }] : [];
  });
}

async function main() {
  const local = process.argv.includes('--from-cache');
  const dryRun = process.argv.includes('--dry-run');
  const asOf = process.argv.find(a => a.startsWith('--as-of='))?.slice(8) ?? new Date().toISOString().slice(0, 10);
  if (!DATE.test(asOf)) throw new Error('Expected --as-of=YYYY-MM-DD');
  const dir = resolve('artifacts/company-facts-cache');
  const json = async path => JSON.parse(await readFile(path, 'utf8'));
  const [companies, overrides, previous, onboarding] = await Promise.all([
    readCompanies(json),
    json('config/sec-performance-sources.json'),
    json('config/sec-company-performance.json').catch(error => {
      if (error.code === 'ENOENT') return {};
      throw error;
    }),
    readCompanyOnboarding(),
  ]);
  const generated = { ...previous };
  const eligible = secCompanyTargets(companies, overrides, onboarding);
  let identities;
  if (!local && eligible.some(({ override }) => !override?.cik)) {
    try {
      identities = new Map(Object.values(await fetchJson('https://www.sec.gov/files/company_tickers.json')).map(row => [row.ticker, row]));
    } catch (error) {
      console.warn(`SEC ticker lookup unavailable: ${error.message}. Configured CIKs will still be checked.`);
    }
  }
  const result = { updated: [], unchanged: [], missing: [], errors: [] };
  if (!local && !dryRun) await mkdir(dir, { recursive: true });
  let consecutiveErrors = 0;
  for (const { slug, override, ticker } of eligible) {
    const identity = identities?.get(ticker);
    const cik = override?.cik ?? (identity && String(identity.cik_str).padStart(10, '0'));
    if (!local && !/^\d{10}$/.test(cik ?? '')) {
      result.errors.push([slug, 'EDGAR issuer identifier unavailable']);
      continue;
    }
    try {
      const path = join(dir, slug + '.json');
      let facts = local ? await json(path) : await fetchJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`);
      if (cik && Number(facts.cik) !== Number(cik)) throw Error('EDGAR company identifier mismatch');
      if (!local) {
        if (!dryRun) await writeFile(path, JSON.stringify(facts));
      }
      if (override?.previousCik) {
        const predecessorPath = join(dir, slug + '-predecessor.json');
        if (!local) await delay(250);
        const previous = local ? await json(predecessorPath) : await fetchJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${override.previousCik}.json`);
        if (Number(previous.cik) !== Number(override.previousCik)) throw Error('EDGAR predecessor identifier mismatch');
        if (!local && !dryRun) await writeFile(predecessorPath, JSON.stringify(previous));
        facts = withPredecessor(facts, previous);
      }
      const performance = secPerformance(facts, asOf, override?.profile);
      if (performance) {
        const saved = previous[slug];
        const updated = advanceSecPerformance(saved, performance);
        generated[slug] = updated;
        (saved === updated ? result.unchanged : result.updated).push(slug);
      } else result.missing.push(slug);
      consecutiveErrors = 0;
    } catch (error) {
      // Leave a previously published series in place if the official service is temporarily unavailable.
      result.errors.push([slug, error.message]);
      if (!local && ++consecutiveErrors >= 5) break;
    }
    if (!local) await delay(250);
  }
  console.log(JSON.stringify(result));
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY,
      `\n### SEC financial results\n\n- Updated: ${result.updated.length}\n- Unchanged: ${result.unchanged.length}\n- No comparable data: ${result.missing.length}\n- Collection errors: ${result.errors.length}\n`);
  }
  if (!result.updated.length && !result.unchanged.length) throw Error('No SEC performance could be verified');
  if (!dryRun && result.updated.length) {
    const output = 'config/sec-company-performance.json';
    const pending = `${output}.${process.pid}.tmp`;
    try {
      await writeFile(pending, JSON.stringify(generated, null, 2) + '\n');
      await rename(pending, output);
    } finally {
      await rm(pending, { force: true });
    }
  }
  if (consecutiveErrors >= 5) throw Error('SEC collection stopped after five consecutive errors');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
