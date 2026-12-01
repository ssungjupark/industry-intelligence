export type PerformanceMetric = 'revenue' | 'operatingProfit' | 'operatingMargin' | 'netIncome';
export type PerformanceInterval = 'quarter' | 'half' | 'annual';
type Snapshot = { revenue: number; operatingProfit: number | null; netIncome?: number | null };
type ReportedPeriod = Snapshot & {
  year: number;
  end: string;
  sourceUrl: string;
  calculationBaseUrl?: string;
  preliminary?: boolean;
};
type Quarter = ReportedPeriod & { quarter: 1 | 2 | 3 | 4 };
type Half = ReportedPeriod & { half: 1 | 2 };

export type CompanyPerformance = {
  currency: keyof typeof performanceCurrencies;
  standard: 'K-IFRS' | 'US GAAP' | 'IFRS' | 'TIFRS' | 'PRC GAAP';
  fiscalYearLabels?: boolean;
  profile?: 'banking';
  revenueLabel?: string;
  operatingProfitLabel?: string;
  quarters: Quarter[];
  reportedHalves?: Half[];
  reportedYears?: ReportedPeriod[];
};

export type PerformancePeriod = {
  key: number;
  year: number;
  part: number;
  data: (Snapshot & { sources: Quarter[]; report?: ReportedPeriod; end: string; preliminary: boolean }) | null;
};

export const performanceMetrics = {
  revenue: '매출',
  operatingProfit: '영업이익',
  operatingMargin: '영업이익률',
  netIncome: '순이익',
} satisfies Record<PerformanceMetric, string>;

export const performanceCurrencies = {
  KRW: { unit: '조 원', exactUnit: '백만 원', divisor: 1_000_000 },
  USD: { unit: '십억 달러', exactUnit: '백만 달러', divisor: 1000 },
  TWD: { unit: '십억 대만달러', exactUnit: '백만 대만달러', divisor: 1000 },
  JPY: { unit: '조 엔', exactUnit: '백만 엔', divisor: 1_000_000 },
  EUR: { unit: '십억 유로', exactUnit: '백만 유로', divisor: 1000 },
  GBP: { unit: '십억 파운드', exactUnit: '백만 파운드', divisor: 1000 },
  CHF: { unit: '십억 스위스프랑', exactUnit: '백만 스위스프랑', divisor: 1000 },
  DKK: { unit: '십억 덴마크크로네', exactUnit: '백만 덴마크크로네', divisor: 1000 },
  BRL: { unit: '십억 헤알', exactUnit: '백만 헤알', divisor: 1000 },
  CNY: { unit: '십억 위안', exactUnit: '백만 위안', divisor: 1000 },
  SAR: { unit: '십억 리얄', exactUnit: '백만 리얄', divisor: 1000 },
};

export function mergeCompanyPerformance(filings: CompanyPerformance | undefined, reviewed: CompanyPerformance): CompanyPerformance {
  if (!filings || filings.currency !== reviewed.currency || filings.standard !== reviewed.standard ||
      Boolean(filings.fiscalYearLabels) !== Boolean(reviewed.fiscalYearLabels) || filings.profile !== reviewed.profile ||
      filings.revenueLabel !== reviewed.revenueLabel || filings.operatingProfitLabel !== reviewed.operatingProfitLabel) return reviewed;
  return {
    ...reviewed,
    quarters: mergeReports(filings.quarters, reviewed.quarters),
    reportedHalves: mergeReports(filings.reportedHalves, reviewed.reportedHalves),
    reportedYears: mergeReports(filings.reportedYears, reviewed.reportedYears),
  };
}

function mergeReports<T extends ReportedPeriod>(filings: T[] = [], reviewed: T[] = []) {
  const reports = new Map(filings.map(row => [row.end, row]));
  for (const row of reviewed) reports.set(row.end, row);
  return [...reports.values()].sort((a, b) => a.end.localeCompare(b.end));
}

const displayedPeriods = { quarter: 8, half: 4, annual: 4 } as const;
const periodsPerYear = { quarter: 4, half: 2, annual: 1 } as const;

export function performancePeriods(series: CompanyPerformance, interval: PerformanceInterval) {
  return buildPeriods(series, interval, displayedPeriods[interval]);
}

export function performanceTimeline(series: CompanyPerformance, interval: PerformanceInterval) {
  const displayCount = displayedPeriods[interval];
  const priorOffset = periodsPerYear[interval];
  const history = buildPeriods(series, interval, displayCount + priorOffset);
  const byKey = new Map(history.map(period => [period.key, period.data]));
  return {
    periods: history.slice(-displayCount),
    previousYear: (key: number) => byKey.get(key - priorOffset) ?? null,
  };
}

function buildPeriods(series: CompanyPerformance, interval: PerformanceInterval, count: number): PerformancePeriod[] {
  if (interval === 'annual') {
    return [...(series.reportedYears ?? [])].sort((a, b) => a.year - b.year).slice(-count).map(report => ({
      key: report.year, year: report.year, part: 1,
      data: { ...report, report, sources: [], preliminary: report.preliminary ?? false },
    }));
  }
  const { quarters, reportedHalves = [] } = series;
  const byQuarter = new Map(quarters.map(row => [row.year * 4 + row.quarter - 1, row]));
  const byHalf = new Map(reportedHalves.map(row => [row.year * 2 + row.half - 1, row]));
  const quartersPerPeriod = interval === 'half' ? 2 : 1;
  const complete = interval === 'half'
    ? [...byHalf.keys(), ...[...byQuarter.keys()].filter(key => key % 2 === 1).map(key => Math.floor(key / 2))]
    : [...byQuarter.keys()];
  if (!complete.length) return [];
  const lastKey = Math.max(...complete);
  const firstKey = Math.max(Math.min(...complete), lastKey - count + 1);
  const periodsPerFiscalYear = periodsPerYear[interval];
  return Array.from({ length: Math.max(0, lastKey - firstKey + 1) }, (_, index) => {
    const key = firstKey + index;
    const rows = Array.from({ length: quartersPerPeriod }, (_, offset) => byQuarter.get(key * quartersPerPeriod + offset));
    const sources = rows.filter((row): row is Quarter => Boolean(row));
    const report = interval === 'half' ? byHalf.get(key) : undefined;
    return {
      key,
      year: Math.floor(key / periodsPerFiscalYear),
      part: key % periodsPerFiscalYear + 1,
      data: report ? { ...report, report, sources, preliminary: report.preliminary ?? false } : sources.length === quartersPerPeriod ? {
        revenue: sources.reduce((sum, row) => sum + row.revenue, 0),
        operatingProfit: totalMetric(sources, 'operatingProfit'),
        netIncome: totalMetric(sources, 'netIncome'),
        end: sources[sources.length - 1].end,
        sources,
        preliminary: sources.some(row => row.preliminary),
      } : null,
    };
  });
}

export function defaultPerformanceInterval(series: CompanyPerformance): PerformanceInterval {
  const lastQuarter = series.quarters.at(-1)?.end;
  const lastHalf = series.reportedHalves?.at(-1)?.end;
  const lastYear = series.reportedYears?.at(-1)?.end;
  if (lastYear && (!lastQuarter || lastYear > lastQuarter) && (!lastHalf || lastYear > lastHalf)) return 'annual';
  if (lastQuarter && (!lastHalf || lastQuarter >= lastHalf)) return 'quarter';
  return lastHalf ? 'half' : 'annual';
}

function totalMetric(sources: Snapshot[], metric: 'operatingProfit' | 'netIncome') {
  const values = sources.map(row => row[metric]);
  return values.every((value): value is number => typeof value === 'number')
    ? values.reduce((sum, value) => sum + value, 0)
    : null;
}

export function performanceValue(snapshot: Snapshot, metric: PerformanceMetric): number | null {
  if (metric !== 'operatingMargin') return snapshot[metric] ?? null;
  return snapshot.revenue > 0 && snapshot.operatingProfit !== null ? snapshot.operatingProfit / snapshot.revenue * 100 : null;
}

const signed = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

export function yearOverYear(current: Snapshot, previous: Snapshot, metric: PerformanceMetric): string | null {
  const value = performanceValue(current, metric);
  const baseline = performanceValue(previous, metric);
  if (value === null || baseline === null) return null;
  if (metric === 'operatingMargin') return `${signed.format(value - baseline)}%p`;
  if (metric !== 'revenue' && baseline < 0 && value > 0) return '흑자 전환';
  if (metric !== 'revenue' && baseline > 0 && value < 0) return '적자 전환';
  return baseline > 0 ? `${signed.format((value / baseline - 1) * 100)}%` : null;
}
