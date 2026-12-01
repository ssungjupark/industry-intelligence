import reviewedPerformance from '@/config/company-performance.json';
import secPerformance from '@/config/sec-company-performance.json';
import irPerformance from '@/config/ir-company-performance.json';
import { mergeCompanyPerformance, type CompanyPerformance } from './company-performance';

const series = new Map<string, CompanyPerformance>(Object.entries(secPerformance as Record<string, CompanyPerformance>));
for (const reviewed of [irPerformance, reviewedPerformance]) {
  for (const [slug, performance] of Object.entries(reviewed as Record<string, CompanyPerformance>)) {
    series.set(slug, mergeCompanyPerformance(series.get(slug), performance));
  }
}

export function getCompanyPerformance(slug: string) {
  return series.get(slug);
}
