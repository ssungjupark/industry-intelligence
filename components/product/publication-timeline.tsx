import Link from '@/lib/site-link';
import type { Company } from '@/lib/product-data';
import type { ProductDocument } from '@/lib/product-selection';
import { recentPublications, documentPublicationLabel, publicationDay } from '@/lib/document-browse';
import { displayDocumentTitle } from '@/lib/document-relevance';

export function PublicationRows({ rows, companies, showCompany = true }: {
  rows: ProductDocument[];
  companies: Company[];
  showCompany?: boolean;
}) {
  return (
    <div className={showCompany ? 'publication-timeline' : 'publication-timeline publication-timeline-company'}>
      {rows.map(document => {
        const company = showCompany ? companies.find(company => company.id === document.entity_id) : undefined;
        return (
          <article className="publication-row" key={document.id}>
            <time dateTime={document.published_at!}>{publicationDay(document.published_at)}</time>
            <Link href={`/documents/${document.id}`} className="publication-headline">{displayDocumentTitle(document.title)}</Link>
            {company && <Link className="publication-company" href={`/companies/${company.slug}`}>{company.name}</Link>}
            <span className="publication-type">{documentPublicationLabel(document)}</span>
            {document.parsed_at && <span className="publication-readable">원문 읽기</span>}
          </article>
        );
      })}
    </div>
  );
}

export function PublicationTimeline({
  documents, companies, title = '주요 공식 발표', archiveHref = '#official-documents', limit, showCompany = true, preferredIds,
}: {
  documents: ProductDocument[];
  companies: Company[];
  title?: string;
  archiveHref?: string;
  limit?: number;
  showCompany?: boolean;
  preferredIds?: string[];
}) {
  const rows = recentPublications(documents, companies, limit, preferredIds);
  if (!rows.length) return null;
  const latest = documents.map(document => document.published_at).filter((value): value is string => !!value).sort().at(-1);

  return (
    <section className="product-section publication-section">
      <div className="section-title">
        <h2>{title}</h2>
        {showCompany && latest && <span className="publication-latest">최신 발표 {publicationDay(latest)}</span>}
        <Link href={archiveHref}>전체 자료 ↗</Link>
      </div>
      <PublicationRows rows={rows} companies={companies} showCompany={showCompany}/>
    </section>
  );
}
