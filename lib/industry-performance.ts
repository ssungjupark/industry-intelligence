import { performancePeriods, performanceValue, yearOverYear, type CompanyPerformance, type PerformanceInterval } from './company-performance';
import { sourceLink } from './source-link';

const day = 86_400_000;
export const comparisonIntervals = { quarter: '분기', half: '반기', annual: '연간' } as const;

export type IndustryPerformanceRow = {
  slug: string; name: string; end: string; standard: string; revenueLabel: string; marginLabel: string;
  revenueChange: string | null; margin: number | null; sourceUrls: string[]; preliminary: boolean; calculation: string | null;
};
export type IndustryPerformanceGroup = { key: string; month: string; interval: PerformanceInterval; rows: IndustryPerformanceRow[] };

function closingMonth(end: string) {
  const date = new Date(`${end}T00:00:00Z`);
  const year = date.getUTCFullYear(), month = date.getUTCMonth();
  const closings = [Date.UTC(year, month + 1, 0), Date.UTC(year, month, 0)];
  const closest = closings.sort((a, b) => Math.abs(a - date.getTime()) - Math.abs(b - date.getTime()))[0];
  return Number.isFinite(closest) && Math.abs(closest - date.getTime()) <= 7 * day ? new Date(closest).toISOString().slice(0, 7) : null;
}

export function industryPerformanceGroups(companies: { slug: string; name: string; series: CompanyPerformance }[]) {
  const groups = new Map<string, IndustryPerformanceGroup>();
  const intervals: PerformanceInterval[] = ['quarter', 'half', 'annual'];
  for (const { slug, name, series } of companies) {
    for (const interval of intervals) {
      const periods = performancePeriods(series, interval);
      const length = interval === 'quarter' ? 4 : interval === 'half' ? 2 : 1;
      for (const { key, data } of periods) {
        if (!data) continue;
        const month = closingMonth(data.end);
        if (!month) continue;
        const prior = periods.find(period => period.key === key - length)?.data;
        const margin = performanceValue(data, 'operatingMargin');
        const revenueChange = prior ? yearOverYear(data, prior, 'revenue') : null;
        if (margin === null && revenueChange === null) continue;
        const reports = data.report ? [data.report] : data.sources;
        const sourceUrls = [...new Set(reports.flatMap(row => [sourceLink(row.sourceUrl), sourceLink(row.calculationBaseUrl)]).filter((url): url is string => !!url))];
        if (!sourceUrls.length) continue;
        const groupKey = `${interval}:${month}`;
        const group = groups.get(groupKey) ?? { key: groupKey, month, interval, rows: [] };
        if (!group.rows.some(row => row.slug === slug)) group.rows.push({
          slug, name, end: data.end, standard: series.standard, preliminary: data.preliminary,
          revenueLabel: series.revenueLabel ?? (series.profile === 'banking' ? '순영업수익' : '매출'),
          marginLabel: series.operatingProfitLabel ?? '영업이익',
          revenueChange, margin, sourceUrls,
          calculation: reports.some(report => report.calculationBaseUrl) ? '누적 공시 차감' : interval === 'half' && !data.report ? '분기 합산' : null,
        });
        groups.set(groupKey, group);
      }
    }
  }
  return [...groups.values()].sort((a, b) => b.month.localeCompare(a.month) || intervals.indexOf(a.interval) - intervals.indexOf(b.interval));
}
