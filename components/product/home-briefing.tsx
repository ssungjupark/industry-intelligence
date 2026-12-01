import Link from "@/lib/site-link";
import { homeChanges, publicationDay } from '@/lib/industry-briefing-data';
import { getCompanyPerformance } from '@/lib/company-performance-catalog';
import { documentPerformance } from '@/lib/document-performance';
import type { Company, Industry } from '@/lib/product-data';
import type { ProductDocument } from '@/lib/product-selection';
import { sourceLink } from '@/lib/source-link';

export function HomeBriefing({ industries, companies, documents, now = new Date() }: {
  industries: Industry[]; companies: Company[]; documents: ProductDocument[]; now?: Date;
}) {
  const companiesById = new Map(companies.map(company => [company.id, company]));
  const additions = documents.flatMap(document => {
    if (!document.published_at) return [];
    const published = new Date(document.published_at);
    if (!Number.isFinite(published.getTime()) || (document.published_at.includes('T') && published > now)) return [];
    const company = companiesById.get(document.entity_id);
    if (!company) return [];
    const performance = documentPerformance(document, company, getCompanyPerformance(company.slug));
    if (!performance) return [];
    return [{
      key: document.id, date: publicationDay(published), topic: '실적 발표', headline: `${company.name} ${performance.period} 실적`,
      content: performance.sentence, href: `/documents/${document.id}`, sourceUrl: document.url!, sourceLabel: '공식 발표',
    }];
  });
  const items = homeChanges(industries.map(industry => ({
    slug: industry.slug, label: typeof industry.metadata?.label === 'string' ? industry.metadata.label : industry.name,
  })), additions, now);
  if (!items.length) return null;
  return <section className="visitor-briefing" aria-labelledby="home-briefing-title">
    <header className="visitor-heading"><h2 id="home-briefing-title">최근 7일 핵심 변화</h2></header>
    <ol className="visitor-stories">{items.map(item => (
      <li key={item.key}>
        <p className="visitor-meta"><time dateTime={item.date}>{item.date.slice(5).replace('-', '.')}</time><span>{item.topic}</span></p>
        <h3><Link href={item.href}>{item.headline}</Link></h3>
        <p className="visitor-story-text">{item.content}</p>
        <span className="visitor-source-links"><a href={sourceLink(item.sourceUrl)!} target="_blank" rel="noreferrer">{item.sourceLabel} ↗</a></span>
      </li>
    ))}</ol>
  </section>;
}
