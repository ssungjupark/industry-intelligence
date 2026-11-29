'use client';

import { useState } from 'react';
import {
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
import styles from './company-performance.module.css';

const metrics = ['revenue', 'operatingProfit', 'operatingMargin'] as const;
const money = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
const exactMoney = new Intl.NumberFormat('ko-KR');
const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const intervals = { quarter: '분기', half: '반기' } as const;
const marginUnit = '%';

function periodLabel(period: PerformancePeriod, interval: PerformanceInterval, fiscal: boolean) {
  const year = fiscal ? `FY${period.year}` : `${period.year}년`;
  return interval === 'quarter' ? `${year} ${period.part}분기` : `${year} ${period.part === 1 ? '상반기' : '하반기'}`;
}

export function CompanyPerformancePanel({ data }: { data: CompanyPerformance }) {
  const [interval, setInterval] = useState<PerformanceInterval>('quarter');
  const [metric, setMetric] = useState<PerformanceMetric>('revenue');
  const [selectedKey, setSelectedKey] = useState<number>();
  const periods = performancePeriods(data, interval);
  const latest = periods.findLast(period => period.data);
  const latestData = latest?.data;
  if (!latestData) return null;

  const currencyUnit = data.currency === 'KRW' ? '조 원' : '십억 달러';
  const divisor = data.currency === 'KRW' ? 1_000_000 : 1000;
  const fiscal = data.fiscalYearLabels ?? false;
  const priorYear = periods.find(period => period.key === latest.key - (interval === 'quarter' ? 4 : 2))?.data;
  const chartValues = periods.map(period => period.data ? performanceValue(period.data, metric) : null);
  const validValues = chartValues.filter((value): value is number => value !== null);
  const max = Math.max(0, ...validValues);
  const min = Math.min(0, ...validValues);
  const range = max - min || 1;
  const chartUnit = metric === 'operatingMargin' ? marginUnit : currencyUnit;
  const selected = periods.find(period => period.key === selectedKey && period.data) ?? latest;
  const selectedData = selected.data ?? latestData;
  const showHalf = performancePeriods(data, 'half').some(period => period.data);
  const displayValue = (value: number, field: PerformanceMetric) => field === 'operatingMargin'
    ? `${number.format(value)}%`
    : `${money.format(value / divisor)} ${currencyUnit}`;
  const chartAmount = (value: number) => metric === 'operatingMargin' ? number.format(value) : money.format(value / divisor);
  const selectedValue = performanceValue(selectedData, metric);
  const exactUnit = data.currency === 'KRW' ? '백만 원' : '백만 달러';
  const detailAmount = selectedValue === null ? '—' : metric === 'operatingMargin'
    ? displayValue(selectedValue, metric)
    : `${exactMoney.format(selectedValue)} ${exactUnit}`;
  const selectedSources = selectedData.report
    ? [{ url: selectedData.report.sourceUrl, label: '공식 반기 실적' }]
    : selectedData.sources.map(quarter => ({
      url: quarter.sourceUrl,
      label: interval === 'quarter' ? '공식 실적 원문' : `${quarter.quarter}분기 실적 출처`,
    }));

  return (
    <section className={styles.panel} aria-labelledby="company-performance-title">
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 id="company-performance-title">실적 추이</h2>
          <p>연결 실적 · {data.standard}</p>
        </div>
        {showHalf && <div className={styles.switches} role="group" aria-label="실적 기간">
          {(['quarter', 'half'] as const).map(option => (
            <button key={option} type="button" aria-pressed={interval === option} onClick={() => {
              setInterval(option);
              setSelectedKey(undefined);
            }}>{intervals[option]}</button>
          ))}
        </div>}
      </header>

      <div className={styles.periodHeading}>
        {periodLabel(latest, interval, fiscal)}{latestData.preliminary && ' · 잠정 발표 기준'}
      </div>
      <dl className={styles.summary}>
        {metrics.map(field => {
          const value = performanceValue(latestData, field);
          const change = priorYear ? yearOverYear(latestData, priorYear, field) : null;
          return <div key={field}>
            <dt>{performanceMetrics[field]}</dt>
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
            <button key={field} type="button" aria-pressed={metric === field} onClick={() => setMetric(field)}>
              {performanceMetrics[field]}
            </button>
          ))}
        </div>
        <span className={styles.unit}>{chartUnit}</span>
      </div>
      <div className={styles.chart} role="group" aria-label={`${intervals[interval]}별 ${performanceMetrics[metric]} 그래프`}>
        <div className={styles.axis} aria-hidden="true">
          <span>{chartAmount(max)}</span>
          <span>{chartAmount(min)}</span>
        </div>
        <div className={styles.chartBody}>
          <div className={styles.baseline} style={{ top: `${max / range * 100}%` }} aria-hidden="true" />
          <ol className={styles.columns}>
            {periods.map((period, index) => {
              const value = chartValues[index];
              const part = interval === 'quarter' ? `Q${period.part}` : `H${period.part}`;
              const label = <>
                <span>{fiscal && <span className={styles.fiscalPrefix}>FY</span>}{String(period.year).slice(-2)}</span>
                {' '}<span className={styles.tickPart}>{part}</span>
              </>;
              const detailLabel = `${periodLabel(period, interval, fiscal)} ${value === null ? '자료 없음' : displayValue(value, metric)}`;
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
          <span>{performanceMetrics[metric]} {detailAmount}</span>
          <span className={styles.periodEnd}><time dateTime={selectedData.end}>{selectedData.end.replaceAll('-', '.')}</time> 종료{interval === 'half' && !selectedData.report && ' · 분기 합산'}{selectedData.preliminary && ' · 잠정'}</span>
        </div>
        <div>
          {selectedSources.map(({ url, label }) => {
            const href = sourceLink(url);
            return href && <a key={label} href={href} target="_blank" rel="noopener noreferrer">
              {label} ↗
            </a>;
          })}
        </div>
      </div>
    </section>
  );
}
