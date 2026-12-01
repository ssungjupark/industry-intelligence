import reviewedPerformance from '@/config/company-performance.json';
import secPerformance from '@/config/sec-company-performance.json';
import irPerformance from '@/config/ir-company-performance.json';
import { mergeCompanyPerformance, type CompanyPerformance } from './company-performance';
import { industryPerformanceGroups } from './industry-performance';

const series = new Map<string, CompanyPerformance>(Object.entries(secPerformance as Record<string, CompanyPerformance>));
for (const reviewed of [irPerformance, reviewedPerformance]) {
  for (const [slug, performance] of Object.entries(reviewed as Record<string, CompanyPerformance>)) {
    series.set(slug, mergeCompanyPerformance(series.get(slug), performance));
  }
}

export function getCompanyPerformance(slug: string) {
  return series.get(slug);
}

export function catalogIndustryComparison(members: { slug: string; name: string; metadata?: Record<string, unknown> }[]) {
  const withSeries = members.flatMap(({ slug, name, metadata }) => {
    const performance = getCompanyPerformance(slug);
    return performance ? [{ slug, name: typeof metadata?.label === 'string' ? metadata.label : name, series: performance }] : [];
  });
  const groups = industryPerformanceGroups(withSeries);
  const eligible = new Set(groups.flatMap(group => group.rows.map(row => row.slug)));
  const companies = withSeries.filter(company => eligible.has(company.slug)).map(({ slug, name }) => ({ slug, name }));
  return { groups, companies };
}
