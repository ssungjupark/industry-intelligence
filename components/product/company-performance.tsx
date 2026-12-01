'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  defaultPerformanceInterval,
  performanceCurrencies,
  performanceMetrics,
  performancePeriods,
  performanceValue,
  yearOverYear,
  type CompanyPerformance,
  type PerformanceInterval,
  type PerformanceMetric,
  type PerformancePeriod,
} from '@/lib/company-performance';
import { sourceLink } from '@/lib/source-link';
import { companyComparisonHref, comparisonPeriodKey, type IndustryComparisonLink } from '@/lib/industry-performance';
import styles from './company-performance.module.css';

const money = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
const exactMoney = new Intl.NumberFormat('ko-KR');
const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const intervals = { quarter: '분기', half: '반기', annual: '연간' } as const;
const marginUnit = '%';

function periodLabel(period: PerformancePeriod, interval: PerformanceInterval, fiscal: boolean) {
  const year = fiscal ? `FY${period.year}` : `${period.year}년`;
  if (interval === 'quarter') return `${year} ${period.part}분기`;
  return interval === 'half' ? `${year} ${period.part === 1 ? '상반기' : '하반기'}` : year;
}

export function CompanyPerformancePanel({ companySlug, data, comparisons, initialPeriod }: {
  companySlug: string; data: CompanyPerformance; comparisons: IndustryComparisonLink[];
  initialPeriod?: { interval: PerformanceInterval; key: number };
}) {
  const [interval, setInterval] = useState<PerformanceInterval>(() => initialPeriod?.interval ?? defaultPerformanceInterval(data));
  const [metric, setMetric] = useState<PerformanceMetric>('revenue');
  const [selectedKey, setSelectedKey] = useState(initialPeriod?.key);
  const periods = performancePeriods(data, interval);
  const latest = periods.findLast(period => period.data);
  const latestData = latest?.data;
  if (!latestData) return null;
  const selected = periods.find(period => period.key === selectedKey && period.data) ?? latest;
  const selectedData = selected.data ?? latestData;

  const supportedMetrics: PerformanceMetric[] = data.profile === 'banking'
    ? ['revenue', 'netIncome']
    : ['revenue', 'operatingProfit', 'operatingMargin'];
  if (data.profile !== 'banking' && latestData.operatingProfit === null) supportedMetrics.push('netIncome');
  const metrics = supportedMetrics.filter(field => periods.some(period => period.data && performanceValue(period.data, field) !== null));
  const summaryMetrics = metrics.filter(field => performanceValue(selectedData, field) !== null);
  const activeMetric = metrics.includes(metric) ? metric : 'revenue';
  const labelFor = (field: PerformanceMetric) => {
    if (field === 'revenue') return data.revenueLabel ?? (data.profile === 'banking' ? '순영업수익' : performanceMetrics.revenue);
    if (field === 'operatingProfit') return data.operatingProfitLabel ?? performanceMetrics.operatingProfit;
    if (field === 'operatingMargin' && data.operatingProfitLabel) return `${data.operatingProfitLabel}률`;
    return performanceMetrics[field];
  };
  const { unit: currencyUnit, exactUnit, divisor } = performanceCurrencies[data.currency];
  const fiscal = data.fiscalYearLabels ?? false;
  const priorYear = periods.find(period => period.key === selected.key - (interval === 'quarter' ? 4 : interval === 'half' ? 2 : 1))?.data;
  const chartValues = periods.map(period => period.data ? performanceValue(period.data, activeMetric) : null);
  const validValues = chartValues.filter((value): value is number => value !== null);
  const max = Math.max(0, ...validValues);
  const min = Math.min(0, ...validValues);
  const range = max - min || 1;
  const chartUnit = activeMetric === 'operatingMargin' ? marginUnit : currencyUnit;
  const selectedComparisonPeriod = comparisonPeriodKey(interval, selectedData.end);
  const availableIntervals = (['quarter', 'half', 'annual'] as const)
    .filter(option => performancePeriods(data, option).some(period => period.data));
  const displayValue = (value: number, field: PerformanceMetric) => field === 'operatingMargin'
    ? `${number.format(value)}%`
    : `${money.format(value / divisor)} ${currencyUnit}`;
  const chartAmount = (value: number) => activeMetric === 'operatingMargin' ? number.format(value) : money.format(value / divisor);
  const selectedValue = performanceValue(selectedData, activeMetric);
  const detailAmount = selectedValue === null ? '—' : activeMetric === 'operatingMargin'
    ? displayValue(selectedValue, activeMetric)
    : `${exactMoney.format(selectedValue)} ${exactUnit}`;
  const selectedReports = selectedData.report ? [selectedData.report] : selectedData.sources;
  const sources = new Map<string, string>();
  for (const row of selectedReports) {
    sources.set(row.sourceUrl, row.calculationBaseUrl ? '누적 실적 출처' : interval === 'half' ? '반기 실적 출처' : '공식 실적 원문');
    if (row.calculationBaseUrl && row.sourceUrl !== row.calculationBaseUrl) sources.set(row.calculationBaseUrl, '차감 기준 공시');
  }
  const calculated = selectedReports.some(row => row.calculationBaseUrl);

  return (
    <section className={styles.panel} aria-labelledby="company-performance-title">
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 id="company-performance-title">실적 추이</h2>
          <p>연결 실적 · {data.standard}</p>
        </div>
        <div className={styles.headerActions}>
          {availableIntervals.length > 1 && <div className={styles.switches} role="group" aria-label="실적 기간">
            {availableIntervals.map(option => (
              <button key={option} type="button" aria-pressed={interval === option} onClick={() => {
                setInterval(option);
                setSelectedKey(undefined);
              }}>{intervals[option]}</button>
            ))}
          </div>}
          {comparisons.map(({ slug, name, periods }) => {
            const period = selectedComparisonPeriod && periods.includes(selectedComparisonPeriod) ? selectedComparisonPeriod : periods[0];
            return <Link key={slug} className={styles.comparisonLink} href={companyComparisonHref(slug, companySlug, period)}>
              {comparisons.length === 1 ? '동종기업 비교' : `${name} 기업 비교`} →
            </Link>;
          })}
        </div>
      </header>

      <div className={styles.periodHeading}>
        {periodLabel(selected, interval, fiscal)}{selectedData.preliminary && ' · 잠정 발표 기준'}
      </div>
      <dl className={styles.summary} aria-live="polite" style={{ gridTemplateColumns: `repeat(${summaryMetrics.length}, minmax(0, 1fr))` }}>
        {summaryMetrics.map(field => {
          const value = performanceValue(selectedData, field);
          const change = priorYear ? yearOverYear(selectedData, priorYear, field) : null;
          return <div key={field}>
            <dt>{labelFor(field)}</dt>
            <dd>{value === null ? '—' : field === 'operatingMargin' ? displayValue(value, field) : <>
              {money.format(value / divisor)} <small className={styles.summaryUnit}>{currencyUnit}</small>
            </>}</dd>
            {change && <dd className={styles.change}>전년 동기 {change}</dd>}
          </div>;
        })}
      </dl>

      <div className={styles.chartHeader}>
        <div className={styles.switches} role="group" aria-label="그래프 지표">
          {metrics.map(field => (
            <button key={field} type="button" aria-pressed={activeMetric === field} onClick={() => setMetric(field)}>
              {labelFor(field)}
            </button>
          ))}
        </div>
        <span className={styles.unit}>{chartUnit}</span>
      </div>
      <div className={styles.chart} role="group" aria-label={`${intervals[interval]}별 ${labelFor(activeMetric)} 그래프`}>
        <div className={styles.axis} aria-hidden="true">
          <span>{chartAmount(max)}</span>
          <span>{chartAmount(min)}</span>
        </div>
        <div className={styles.chartBody}>
          <div className={styles.baseline} style={{ top: `${max / range * 100}%` }} aria-hidden="true" />
          <ol className={styles.columns}>
            {periods.map((period, index) => {
              const value = chartValues[index];
              const part = interval === 'quarter' ? `Q${period.part}` : interval === 'half' ? `H${period.part}` : '';
              const label = <>
                <span>{fiscal && <span className={styles.fiscalPrefix}>FY</span>}{String(period.year).slice(-2)}</span>
                {' '}<span className={styles.tickPart}>{part}</span>
              </>;
              const detailLabel = `${periodLabel(period, interval, fiscal)} ${value === null ? '자료 없음' : displayValue(value, activeMetric)}`;
              return <li key={period.key}>
                {period.data ? <button
                  type="button"
                  aria-pressed={period.key === selected.key}
                  aria-label={detailLabel}
                  title={detailLabel}
                  onClick={() => setSelectedKey(period.key)}
                >
                  {value !== null && <span className={styles.plot} aria-hidden="true">
                    <span className={styles.bar} style={{
                      top: `${(max - Math.max(0, value)) / range * 100}%`,
                      height: `${Math.abs(value) / range * 100}%`,
                    }} />
                  </span>}
                  <span className={styles.tick} aria-hidden="true">{label}</span>
                </button> : <span className={styles.tick} title={detailLabel}>{label}<span className={styles.visuallyHidden}> 자료 없음</span></span>}
              </li>;
            })}
          </ol>
        </div>
      </div>

      <div className={styles.details} aria-live="polite">
        <div>
          <strong>{periodLabel(selected, interval, fiscal)}</strong>
          <span>{labelFor(activeMetric)} {detailAmount}</span>
          <span className={styles.periodEnd}><time dateTime={selectedData.end}>{selectedData.end.replaceAll('-', '.')}</time> 종료{calculated && ' · 누적 공시 차감'}{interval === 'half' && !selectedData.report && ' · 분기 합산'}{selectedData.preliminary && ' · 잠정'}</span>
        </div>
        <div>
          {[...sources].map(([url, label]) => {
            const href = sourceLink(url);
            return href && <a key={url} href={href} target="_blank" rel="noopener noreferrer">
              {label} ↗
            </a>;
          })}
        </div>
      </div>
    </section>
  );
}
