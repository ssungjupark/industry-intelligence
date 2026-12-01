import Link from "@/lib/site-link";
import type { DocumentPerformanceSummary } from '@/lib/document-performance';

export function DocumentPerformance({ data, companySlug }: { data: DocumentPerformanceSummary; companySlug: string }) {
  return (
    <section className="visitor-report" aria-labelledby="document-performance-title">
      <header className="visitor-heading"><h2 id="document-performance-title">이번 실적 한눈에</h2></header>
      <p className="visitor-meta">{data.period} · <time dateTime={data.end}>{data.end}</time> 종료 · {data.standard}{data.preliminary && ' · 잠정'}</p>
      <p className="visitor-story-text">{data.sentence}</p>
      <dl className="visitor-metrics">{data.metrics.map(metric => <div key={metric.key}>
        <dt>{metric.label}</dt><dd>{metric.value}</dd>
        {metric.comparison && <dd className="visitor-note">전년 동기 {metric.comparison}</dd>}
      </div>)}</dl>
      <p className="visitor-source-links">
        <a href={data.sourceUrl} target="_blank" rel="noreferrer">수치 출처 ↗</a>
        <Link href={`/companies/${companySlug}#company-performance-title`}>기업 실적 추이 →</Link>
      </p>
    </section>
  );
}
