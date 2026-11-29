export type PerformanceMetric = 'revenue' | 'operatingProfit' | 'operatingMargin';
export type PerformanceInterval = 'quarter' | 'half';
type Snapshot = { revenue: number; operatingProfit: number };
type ReportedPeriod = Snapshot & {
  year: number;
  end: string;
  sourceUrl: string;
  preliminary?: boolean;
};
type Quarter = ReportedPeriod & { quarter: 1 | 2 | 3 | 4 };
type Half = ReportedPeriod & { half: 1 | 2 };

export type CompanyPerformance = {
  currency: keyof typeof performanceCurrencies;
  standard: 'K-IFRS' | 'US GAAP' | 'IFRS' | 'TIFRS';
  fiscalYearLabels?: boolean;
  quarters: Quarter[];
  reportedHalves?: Half[];
};

export type PerformancePeriod = {
  key: number;
  year: number;
  part: number;
  data: (Snapshot & { sources: Quarter[]; report?: Half; end: string; preliminary: boolean }) | null;
};

export const performanceMetrics = {
  revenue: '매출',
  operatingProfit: '영업이익',
  operatingMargin: '영업이익률',
} satisfies Record<PerformanceMetric, string>;

export const performanceCurrencies = {
  KRW: { unit: '조 원', exactUnit: '백만 원', divisor: 1_000_000 },
  USD: { unit: '십억 달러', exactUnit: '백만 달러', divisor: 1000 },
  TWD: { unit: '십억 대만달러', exactUnit: '백만 대만달러', divisor: 1000 },
  JPY: { unit: '조 엔', exactUnit: '백만 엔', divisor: 1_000_000 },
};

export function performancePeriods(series: CompanyPerformance, interval: PerformanceInterval): PerformancePeriod[] {
  const { quarters, reportedHalves = [] } = series;
  if (!quarters.length) return [];
  const byQuarter = new Map(quarters.map(row => [row.year * 4 + row.quarter - 1, row]));
  const byHalf = new Map(reportedHalves.map(row => [row.year * 2 + row.half - 1, row]));
  const first = Math.min(...byQuarter.keys());
  const last = Math.max(...byQuarter.keys());
  const quartersPerPeriod = interval === 'half' ? 2 : 1;
  const periodsPerYear = 4 / quartersPerPeriod;
  const lastKey = Math.floor((last + 1) / quartersPerPeriod) - 1;
  const firstKey = Math.max(Math.floor(first / quartersPerPeriod), lastKey - 8 / quartersPerPeriod + 1);
  return Array.from({ length: Math.max(0, lastKey - firstKey + 1) }, (_, index) => {
    const key = firstKey + index;
    const rows = Array.from({ length: quartersPerPeriod }, (_, offset) => byQuarter.get(key * quartersPerPeriod + offset));
    const sources = rows.filter((row): row is Quarter => Boolean(row));
    const report = interval === 'half' ? byHalf.get(key) : undefined;
    return {
      key,
      year: Math.floor(key / periodsPerYear),
      part: key % periodsPerYear + 1,
      data: report ? { ...report, report, sources, preliminary: report.preliminary ?? false } : sources.length === quartersPerPeriod ? {
        revenue: sources.reduce((sum, row) => sum + row.revenue, 0),
        operatingProfit: sources.reduce((sum, row) => sum + row.operatingProfit, 0),
        end: sources[sources.length - 1].end,
        sources,
        preliminary: sources.some(row => row.preliminary),
      } : null,
    };
  });
}

export function performanceValue(snapshot: Snapshot, metric: PerformanceMetric): number | null {
  if (metric !== 'operatingMargin') return snapshot[metric];
  return snapshot.revenue > 0 ? snapshot.operatingProfit / snapshot.revenue * 100 : null;
}

const signed = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

export function yearOverYear(current: Snapshot, previous: Snapshot, metric: PerformanceMetric): string | null {
  const value = performanceValue(current, metric);
  const baseline = performanceValue(previous, metric);
  if (value === null || baseline === null) return null;
  if (metric === 'operatingMargin') return `${signed.format(value - baseline)}%p`;
  if (metric === 'operatingProfit' && baseline < 0 && value > 0) return '흑자 전환';
  if (metric === 'operatingProfit' && baseline > 0 && value < 0) return '적자 전환';
  return baseline > 0 ? `${signed.format((value / baseline - 1) * 100)}%` : null;
}
