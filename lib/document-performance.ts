import bindings from '@/config/document-performance-sources.json';
import { performanceCurrencies, performanceValue, yearOverYear, type CompanyPerformance, type PerformanceInterval, type PerformanceMetric } from './company-performance';
import { eligibleDocument, type ProductDocument } from './product-selection';
import { isPublicationNotice } from './document-browse';
import { sourceLink } from './source-link';

export function officialDocumentKey(value: string | null | undefined) {
  const safe = sourceLink(value);
  if (!safe) return null;
  const url = new URL(safe);
  if (url.protocol !== 'https:') return null;
  for (const param of [...url.searchParams.keys()]) {
    if (/^(utm_.*|trk|gclid|fbclid|mc_eid)$/i.test(param)) url.searchParams.delete(param);
  }
  url.searchParams.sort();
  // An anchor can identify a specific release on a shared page. Ignore only PDF page selectors.
  if (/^#page=\d+$/.test(url.hash)) url.hash = '';
  const path = url.pathname.replace(/\/$/, '').replace(/%[\da-f]{2}/gi, part => part.toUpperCase());
  return `${url.origin}${path}${url.search}${url.hash}`;
}

type Binding = { company: string; url: string; end: string; interval: PerformanceInterval; sourceUrl: string };
type SummaryMetric = { key: PerformanceMetric; label: string; value: string; previousValue: string | null; comparison: string | null };
export type DocumentPerformanceSummary = {
  period: string; end: string; standard: string; preliminary: boolean; sentence: string;
  metrics: SummaryMetric[]; sourceUrl: string; previousSourceUrl: string | null; previousCalculationUrl: string | null;
};

const releaseBindings = new Map((bindings as Binding[]).map(binding => [officialDocumentKey(binding.url), binding]));
const moneyFormatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
const percentFormatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

export function documentPerformance(document: ProductDocument, company: { id: string; slug: string; name: string }, series?: CompanyPerformance): DocumentPerformanceSummary | null {
  if (!series || document.entity_id !== company.id || !eligibleDocument(document)) return null;
  const key = officialDocumentKey(document.url);
  if (!key) return null;
  const binding = releaseBindings.get(key);
  if (binding && binding.company !== company.slug) return null;
  if (isPublicationNotice(document)) return null;

  const rows = [
    ...series.quarters.map(row => ({ row, interval: 'quarter' as const, part: row.quarter })),
    ...(series.reportedHalves ?? []).map(row => ({ row, interval: 'half' as const, part: row.half })),
    ...(series.reportedYears ?? []).map(row => ({ row, interval: 'annual' as const, part: 1 })),
  ];
  const selected = rows.filter(({ row, interval }) => {
    if (row.calculationBaseUrl || (document.published_at && row.end > document.published_at.slice(0, 10))) return false;
    const source = officialDocumentKey(row.sourceUrl);
    return binding ? row.end === binding.end && interval === binding.interval && source === officialDocumentKey(binding.sourceUrl) : source === key;
  }).sort((a, b) => b.row.end.localeCompare(a.row.end))[0];
  if (!selected) return null;

  const { row, interval, part } = selected;
  const sourceUrl = sourceLink(row.sourceUrl);
  if (!sourceUrl) return null;
  const previous = rows.find(value => value.interval === interval && value.part === part && value.row.year === row.year - 1)?.row;
  const year = series.fiscalYearLabels ? `${row.year} 회계연도` : `${row.year}년`;
  const period = interval === 'quarter' ? `${year} ${part}분기` : interval === 'half' ? `${year} ${part === 1 ? '상반기' : '하반기'}` : `${year} 연간`;
  const revenue = series.revenueLabel ?? (series.profile === 'banking' ? '순영업수익' : '매출');
  const operating = series.operatingProfitLabel ?? '영업이익';
  const fields: [PerformanceMetric, string][] = [['revenue', revenue]];
  if (row.operatingProfit != null) fields.push(['operatingProfit', operating], ['operatingMargin', `${operating}률`]);
  else if (row.netIncome != null) fields.push(['netIncome', '순이익']);
  const currency = performanceCurrencies[series.currency];
  const format = (value: number, field: PerformanceMetric) => field === 'operatingMargin'
    ? `${percentFormatter.format(value)}%` : `${moneyFormatter.format(value / currency.divisor)} ${currency.unit}`;
  const metrics = fields.flatMap(([field, label]) => {
    const value = performanceValue(row, field);
    const previousValue = previous ? performanceValue(previous, field) : null;
    return value === null ? [] : [{
      key: field,
      label,
      value: format(value, field),
      previousValue: previousValue === null ? null : format(previousValue, field),
      comparison: previous ? yearOverYear(row, previous, field) : null,
    }];
  });
  return {
    period, end: row.end, standard: series.standard, preliminary: row.preliminary ?? false,
    sentence: `${company.name}의 ${period} ${metrics.slice(0, 2).map(metric => `${metric.label} ${metric.value}`).join(', ')}입니다.`,
    metrics, sourceUrl,
    previousSourceUrl: sourceLink(previous?.sourceUrl),
    previousCalculationUrl: sourceLink(previous?.calculationBaseUrl),
  };
}
