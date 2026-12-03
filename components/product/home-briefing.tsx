import Link from "@/lib/site-link";
import { homeChanges, publicationDay, recentPublicationWindow } from '@/lib/industry-briefing-data';
import { getCompanyPerformance } from '@/lib/company-performance-catalog';
import { documentPerformance } from '@/lib/document-performance';
import type { Company, Industry } from '@/lib/product-data';
import type { ProductDocument } from '@/lib/product-selection';

export function HomeBriefing({ industries, companies, documents, now = new Date() }: {
  industries: Industry[]; companies: Company[]; documents: ProductDocument[]; now?: Date;
}) {
  const { after, through } = recentPublicationWindow(now);
  const companiesById = new Map(companies.map(company => [company.id, company]));
  const additions = documents.flatMap((document): Parameters<typeof homeChanges>[1] => {
    if (!document.published_at) return [];
    const published = new Date(document.published_at);
    if (!Number.isFinite(published.getTime()) || (document.published_at.includes('T') && published > now)) return [];
    const date = publicationDay(published);
    if (date < after || date > through) return [];
    const company = companiesById.get(document.entity_id);
    if (!company) return [];
    const performance = documentPerformance(document, company, getCompanyPerformance(company.slug));
    if (!performance) return [];
    const revenue = performance.metrics.find(metric => metric.key === 'revenue');
    if (!revenue?.comparison) return [];
    const change = Number(revenue.comparison.replace(/[% ,]/g, '').replace('−', '-'));
    if (!Number.isFinite(change) || Math.abs(change) < 10) return [];
    return [{
      key: document.id, date, topic: company.name, homeCategory: 'results',
      headline: `${company.name} ${revenue.label}, 전년 동기 대비 ${revenue.comparison}`,
      content: `${performance.period} ${revenue.label} ${revenue.value}`, href: `/documents/${document.id}`,
      sourceUrl: performance.sourceUrl, sourceLabel: '공식 실적 자료',
    }];
  });
  const items = homeChanges(industries.map(industry => ({
    slug: industry.slug, label: typeof industry.metadata?.label === 'string' ? industry.metadata.label : industry.name,
  })), additions, now);
  if (!items.length) return null;
  return (
    <section className="home-briefing" aria-labelledby="home-briefing-title">
      <header className="visitor-heading">
        <h2 id="home-briefing-title">이번 주 브리핑</h2>
        <span className="visitor-note">
          <time dateTime={after}>{after.slice(5).replace('-', '.')}</time>–<time dateTime={through}>{through.slice(5).replace('-', '.')}</time>
        </span>
      </header>
      <ol className="home-briefing-list">
        {items.map(item => (
          <li key={item.key}>
            <div className="home-briefing-meta">
              <time dateTime={item.date}>{item.date.slice(5).replace('-', '.')}</time>
              <span>{item.topic}</span>
            </div>
            <div className="home-briefing-body">
              <h3><span className="home-briefing-category">{item.categoryLabel}</span><Link href={item.href}>{item.headline}</Link></h3>
              <p>{item.content}</p>
            </div>
            <span className="visitor-source-links">
              <a href={item.sources[0].href} target="_blank" rel="noopener noreferrer" aria-label={`${item.sources[0].label} (새 탭)`}>
                공식 자료 <span aria-hidden="true">↗</span>
              </a>
              {item.sources.length > 1 && <Link href={item.href}>출처 {item.sources.length}개</Link>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
