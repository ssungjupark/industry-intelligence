import { performancePeriods, performanceTimeline, performanceValue, yearOverYear, type CompanyPerformance, type PerformanceInterval, type PerformancePeriod } from './company-performance';
import { sourceLink } from './source-link';

const day = 86_400_000;
export const comparisonIntervals = { quarter: '분기', half: '반기', annual: '연간' } as const;

export type IndustryPerformanceRow = {
  slug: string; name: string; end: string; standard: string; revenueLabel: string; marginLabel: string;
  revenue: number; currency: CompanyPerformance['currency']; revenueChange: string | null; margin: number | null;
  sourceUrls: string[]; previousYearSourceUrls: string[]; preliminary: boolean; calculation: string | null;
};
export type IndustryPerformanceGroup = { key: string; month: string; interval: PerformanceInterval; rows: IndustryPerformanceRow[] };
export type IndustryComparisonLink = { slug: string; name: string; periods: string[] };

type PerformanceSource = Pick<NonNullable<PerformancePeriod['data']>['sources'][number], 'sourceUrl' | 'calculationBaseUrl'>;

function performanceSourceUrls(reports: PerformanceSource[]) {
  return [...new Set(reports.flatMap(row => [sourceLink(row.sourceUrl), sourceLink(row.calculationBaseUrl)]).filter((url): url is string => !!url))];
}

export function comparisonPeriodKey(interval: PerformanceInterval, end: string) {
  const date = new Date(`${end}T00:00:00Z`);
  const year = date.getUTCFullYear(), month = date.getUTCMonth();
  const closings = [Date.UTC(year, month + 1, 0), Date.UTC(year, month, 0)];
  const closest = closings.sort((a, b) => Math.abs(a - date.getTime()) - Math.abs(b - date.getTime()))[0];
  return Number.isFinite(closest) && Math.abs(closest - date.getTime()) <= 7 * day ? `${interval}:${new Date(closest).toISOString().slice(0, 7)}` : null;
}

export function companyComparisonHref(industrySlug: string, companySlug: string, period?: string) {
  const params = new URLSearchParams({ focus: companySlug });
  if (period) params.set('period', period);
  return `/industries/${encodeURIComponent(industrySlug)}?${params}#industry-comparison`;
}

export function companyPerformanceHref(companySlug: string, period?: string) {
  const query = period ? `?${new URLSearchParams({ period })}` : '';
  return `/companies/${encodeURIComponent(companySlug)}${query}#company-performance-title`;
}

export function savedCompanyPeriod(series: CompanyPerformance, requested?: string) {
  if (!requested) return undefined;
  for (const interval of Object.keys(comparisonIntervals) as PerformanceInterval[]) {
    if (!requested.startsWith(`${interval}:`)) continue;
    const period = performancePeriods(series, interval).find(item => item.data && comparisonPeriodKey(interval, item.data.end) === requested);
    if (period) return { interval, key: period.key };
  }
}

export function selectedComparisonCount(group: IndustryPerformanceGroup, selected: string[]) {
  return group.rows.filter(row => selected.includes(row.slug)).length;
}

export function comparisonSelection(
  groups: IndustryPerformanceGroup[],
  params: Pick<URLSearchParams, 'get'>,
) {
  const available = new Set(groups.flatMap(group => group.rows.map(row => row.slug)));
  const requested = params.get('compare');
  const seen = new Set<string>();
  const explicit = requested?.split(',', 4).map(slug => {
    if (!available.has(slug) || seen.has(slug)) return '';
    seen.add(slug);
    return slug;
  });
  const focus = params.get('focus');
  const period = params.get('period');
  const comparable = groups.filter(group => group.rows.length >= 2);
  const focusGroups = focus ? comparable.filter(group => group.rows.some(row => row.slug === focus)) : [];
  const focusedGroup = focusGroups.find(group => group.key === period) ?? focusGroups[0];
  const defaultGroup = focusedGroup ?? comparable[0];
  const defaults = defaultGroup?.rows.map(row => row.slug) ?? [];
  const suggested = focus && focusedGroup ? [focus, ...defaults.filter(slug => slug !== focus)] : defaults;
  const useExplicit = explicit && (seen.size > 0 || requested?.replaceAll(',', '') === '');
  const selected = (useExplicit ? explicit : suggested.slice(0, 3)).concat('', '', '', '').slice(0, 4);
  const eligible = comparable.filter(group => selectedComparisonCount(group, selected) >= 2);
  const preferred = useExplicit ? period : focusedGroup?.key ?? period;
  const active = eligible.find(group => group.key === preferred) ?? eligible[0];
  return { selected, active };
}

export function industryPerformanceGroups(companies: { slug: string; name: string; series: CompanyPerformance }[]) {
  const groups = new Map<string, IndustryPerformanceGroup>();
  const intervals: PerformanceInterval[] = ['quarter', 'half', 'annual'];
  for (const { slug, name, series } of companies) {
    for (const interval of intervals) {
      const { periods, previousYear } = performanceTimeline(series, interval);
      for (const { key, data } of periods) {
        if (!data || !Number.isFinite(data.revenue)) continue;
        const groupKey = comparisonPeriodKey(interval, data.end);
        if (!groupKey) continue;
        const prior = previousYear(key);
        const margin = performanceValue(data, 'operatingMargin');
        const reports = data.report ? [data.report] : data.sources;
        const sourceUrls = performanceSourceUrls(reports);
        if (!sourceUrls.length) continue;
        const priorUrls = prior ? performanceSourceUrls(prior.report ? [prior.report] : prior.sources) : [];
        const revenueChange = prior && priorUrls.length ? yearOverYear(data, prior, 'revenue') : null;
        const group = groups.get(groupKey) ?? { key: groupKey, month: groupKey.slice(interval.length + 1), interval, rows: [] };
        if (!group.rows.some(row => row.slug === slug)) group.rows.push({
          slug, name, end: data.end, standard: series.standard, preliminary: data.preliminary,
          revenueLabel: series.revenueLabel ?? (series.profile === 'banking' ? '순영업수익' : '매출'),
          marginLabel: series.operatingProfitLabel ?? '영업이익',
          revenue: data.revenue, currency: series.currency, revenueChange, margin, sourceUrls,
          previousYearSourceUrls: revenueChange === null ? [] : priorUrls.filter(url => !sourceUrls.includes(url)),
          calculation: reports.some(report => report.calculationBaseUrl) ? '누적 공시 차감' : interval === 'half' && !data.report ? '분기 합산' : null,
        });
        groups.set(groupKey, group);
      }
    }
  }
  return [...groups.values()].sort((a, b) => b.month.localeCompare(a.month) || intervals.indexOf(a.interval) - intervals.indexOf(b.interval));
}
