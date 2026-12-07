import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const dayMs = 86_400_000;
const host = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user';
const topicsFile = new URL('../config/interest-topics.json', import.meta.url);
const outputFile = new URL('../config/home-interest.json', import.meta.url);

const day = time => new Date(time).toISOString().slice(0, 10);
const endpointDate = date => date.replaceAll('-', '') + '00';

function dailyViews(payload) {
  const days = new Map();
  for (const item of Array.isArray(payload?.items) ? payload.items : []) {
    if (item.project !== 'en.wikipedia' || item.agent !== 'user' || item.granularity !== 'daily' ||
      !/^\d{8}00$/.test(item.timestamp ?? '') || !Number.isSafeInteger(item.views) || item.views < 0) continue;
    const value = item.timestamp;
    days.set(`${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6,8)}`, item.views);
  }
  return days;
}

export function interestSnapshot(series, through) {
  const last = Date.parse(through);
  const articles = series.map(({ article, payload }) => ({ article, values: dailyViews(payload) }));
  for (let age = 0; age <= 4; age++) {
    const date = day(last - age * dayMs);
    const rows = articles.flatMap(({ article, values }) => {
      const views = values.get(date);
      const prior = Array.from({ length: 7 }, (_, index) => values.get(day(last - (age + index + 1) * dayMs)));
      if (views === undefined || prior.some(value => value === undefined)) return [];
      return [{ article, views, previousTotal: prior.reduce((sum, value) => sum + value, 0) }];
    });
    if (rows.length && rows.length >= Math.ceil(series.length * 0.75)) {
      const history = articles.map(({ article, values }) => ({
        article,
        days: [...values].filter(([when]) => when <= date).map(([date, views]) => ({ date, views })),
      }));
      return { date, rows, history };
    }
  }
  return null;
}

async function fetchTopic(article, from, through) {
  const url = `${host}/${encodeURIComponent(article)}/daily/${endpointDate(from)}/${endpointDate(through)}`;
  const response = await fetch(url, {
    headers: { 'User-Agent': 'IndustryIntelligence/1.0 (https://github.com/ssungjupark/industry-intelligence)' },
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error(`Wikimedia ${article}: HTTP ${response.status}`);
  return response.json();
}

export async function refreshInterest({ now = new Date(), dryRun = false } = {}) {
  const topics = JSON.parse((await readFile(topicsFile, 'utf8')).replace(/^\uFEFF/, ''));
  const through = day(now.getTime() - dayMs);
  const from = day(now.getTime() - 12 * dayMs);
  const rows = await Promise.all(topics.map(async ({ article }) => {
    try {
      return { article, payload: await fetchTopic(article, from, through) };
    } catch (error) {
      console.warn(error.message);
      return { article, payload: null };
    }
  }));
  const next = interestSnapshot(rows, through);
  if (!next) throw Error('Wikimedia did not provide a common observation day with sufficient coverage');
  const previous = JSON.parse((await readFile(outputFile, 'utf8')).replace(/^\uFEFF/, ''));
  const ranking = priorIsBetter(previous, next) ? previous : next;
  const merged = { ...ranking, history: mergeInterestHistory(previous.history, next.history, ranking.date) };
  if (!dryRun && JSON.stringify(previous) !== JSON.stringify(merged)) {
    await writeFile(outputFile, JSON.stringify(merged, null, 2) + '\n');
  }
  console.log(`Wikimedia interest: ${next.date}, ${next.rows.length}/${topics.length} topics`);
  return next;
}

export function mergeInterestHistory(previous = [], next = [], through) {
  const first = day(Date.parse(through) - 44 * dayMs);
  const articles = new Map();
  for (const entry of [...previous, ...next]) {
    if (!articles.has(entry.article)) articles.set(entry.article, new Map());
    const values = articles.get(entry.article);
    for (const { date, views } of entry.days) {
      if (date >= first && date <= through) values.set(date, views);
    }
  }
  return [...articles].flatMap(([article, values]) => values.size ? [{
    article,
    days: [...values].sort(([a], [b]) => a.localeCompare(b)).map(([date, views]) => ({ date, views })),
  }] : []);
}

function priorIsBetter(previous, next) {
  return previous.date > next.date || (previous.date === next.date && previous.rows.length > next.rows.length);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await refreshInterest({ dryRun: process.argv.includes('--dry-run') });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
