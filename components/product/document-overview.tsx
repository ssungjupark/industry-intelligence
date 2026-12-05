import type { ReactNode } from 'react';
import Link from '@/lib/site-link';
import { EvidenceDrawer } from './evidence-drawer';
import type { DocumentBrief } from '@/lib/document-brief';
import type { DocumentPerformanceSummary } from '@/lib/document-performance';
import type { briefingForDocument } from '@/lib/industry-briefing-data';
import { sourceLink } from '@/lib/source-link';

type OverviewMetric = { name: ReactNode; value: string; baseline: string; key: string };
const sentences = new Intl.Segmenter('ko', { granularity: 'sentence' });

export function DocumentOverview({ brief, performance, editorial, companySlug, source }: {
  brief: DocumentBrief;
  performance: DocumentPerformanceSummary | null;
  editorial: ReturnType<typeof briefingForDocument>;
  companySlug?: string;
  source: string | null;
}) {
  const summary = editorial?.summary || brief.summary || performance?.sentence;
  const excerpt = summary ? [...sentences.segment(summary)].slice(0, 2).map(part => part.segment).join('').trim() : '';
  const numberRows: OverviewMetric[] = editorial?.comparisons?.length
    ? editorial.comparisons.map(row => ({ key: row.label, name: row.label, value: row.value, baseline: row.baseline }))
    : performance?.metrics.length
      ? performance.metrics.map(row => ({
          key: row.key, name: row.label, value: row.value,
          baseline: row.previousValue ? `전년 동기 ${row.previousValue}${row.comparison ? ` · ${row.comparison}` : ''}` : '',
        }))
      : brief.metrics.map(row => ({
          key: row.id,
          name: <EvidenceDrawer kind="metric" id={row.id}>{row.name}<span className="citation-hint"> 근거 ↗</span></EvidenceDrawer>,
          value: [row.value_text, row.unit].filter(Boolean).join(' '),
          baseline: [row.period, row.change_text].filter(Boolean).join(' · '),
        }));

  if (!summary && !numberRows.length) return null;
  const references = new Map<string, string>();
  const addSource = (value: string | null | undefined, label: string) => {
    const href = sourceLink(value);
    if (href && !references.has(href)) references.set(href, label);
  };
  if (editorial) {
    addSource(editorial.sourceUrl, editorial.sourceLabel);
    editorial.references?.forEach(item => addSource(item.url, item.label));
  }
  if (!editorial?.comparisons?.length && performance) {
    addSource(performance.sourceUrl, '이번 실적 자료');
    addSource(performance.previousSourceUrl, '전년 동기 자료');
    addSource(performance.previousCalculationUrl, '전년 동기 산출 근거');
  }
  if (!references.size) addSource(source, '공식 원문');

  return (
    <section className="visitor-report document-overview" aria-labelledby="document-overview-title">
      <header className="visitor-heading">
        <h2 id="document-overview-title">발표 한눈에</h2>
        {summary && <span className="visitor-note">{editorial ? '공식 발표 요약' : brief.summary ? 'AI 한국어 요약' : '공식 수치 요약'}</span>}
      </header>
      {excerpt && <p className="document-overview-summary">{excerpt}</p>}
      {summary && excerpt !== summary.trim() && (
        <details className="document-overview-summary-full">
          <summary>요약 전체 보기</summary>
          <p>{summary}</p>
        </details>
      )}
      {performance && !editorial?.comparisons?.length && (
        <p className="visitor-meta">{performance.period} · <time dateTime={performance.end}>{performance.end}</time> 종료 · {performance.standard}{performance.preliminary && ' · 잠정'}</p>
      )}
      {!!numberRows.length && (
        <dl className="visitor-metrics">
          {numberRows.slice(0, 3).map(row => (
            <div key={row.key}>
              <dt>{row.name}</dt>
              <dd>{row.value}</dd>
              {row.baseline && <dd className="visitor-note">{row.baseline}</dd>}
            </div>
          ))}
        </dl>
      )}
      <p className="visitor-source-links">
        {[...references].map(([href, label]) => <a key={href} href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}
        {performance && companySlug && <Link href={`/companies/${companySlug}#company-performance-title`}>기업 실적 추이 →</Link>}
      </p>
    </section>
  );
}
