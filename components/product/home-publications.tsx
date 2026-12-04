import { PublicationRows } from './publication-timeline';
import { HomePublicationExplorer, type PublicationScope } from './home-publication-explorer';
import { isPublicationNotice, recentPublications, publicationDay } from '@/lib/document-browse';
import { documentRelevance, type DocumentRelevanceRules } from '@/lib/document-relevance';
import { officialDocumentKey } from '@/lib/document-performance';
import { latestIndustryBriefing } from '@/lib/industry-briefing-data';
import { archiveDateRange, archiveHref } from '@/lib/publication-archive';
import type { productCatalog } from '@/lib/product-data';
import type { ProductDocument } from '@/lib/product-selection';

export function HomePublications({ catalog, documents, now = new Date() }: {
  catalog: Awaited<ReturnType<typeof productCatalog>>;
  documents: ProductDocument[];
  now?: Date;
}) {
  const { companies, industries, mappings } = catalog;
  const { from, to } = archiveDateRange({ period: '30', from: '', to: '' }, now);
  const recent = documents.filter(document => {
    const published = document.published_at;
    if (!published || !Number.isFinite(Date.parse(published)) || isPublicationNotice(document)) return false;
    if (published.includes('T') && Date.parse(published) > now.getTime()) return false;
    const date = publicationDay(published)!;
    return date >= from && date <= to;
  });

  const scope = (key: string, label: string, candidates: ProductDocument[]): PublicationScope => {
    const rows = recentPublications(candidates, companies, 5);
    return {
      key,
      label,
      archive: archiveHref({ industry: key }),
      rows: rows.length ? <PublicationRows rows={rows} companies={companies}/> : null,
    };
  };

  const memberIds = new Map<string, Set<string>>();
  for (const { industry_id, entity_id } of mappings) {
    if (!memberIds.has(industry_id)) memberIds.set(industry_id, new Set());
    memberIds.get(industry_id)!.add(entity_id);
  }

  const industryScopes = industries.map(industry => {
    const label = typeof industry.metadata?.label === 'string' ? industry.metadata.label : industry.name;
    const members = memberIds.get(industry.id);
    const rules = industry.metadata?.documentRelevance as DocumentRelevanceRules | undefined;
    const classified = !!rules?.terms?.some(term => typeof term === 'string' && term.trim());
    const briefingSources = new Set((latestIndustryBriefing(industry.slug)?.items ?? [])
      .flatMap(item => [item.sourceUrl, ...(item.references ?? []).map(reference => reference.url)])
      .map(officialDocumentKey).filter((key): key is string => !!key));
    const candidates = recent.filter(document => {
      if (!members?.has(document.entity_id)) return false;
      if (!classified || documentRelevance(document, industry.metadata).status === 'relevant') return true;
      const key = officialDocumentKey(document.url);
      return !!key && briefingSources.has(key);
    });
    return scope(industry.slug, label, candidates);
  }).sort((a, b) => a.label.localeCompare(b.label, 'ko'));

  return <HomePublicationExplorer scopes={[scope('', '전체', recent), ...industryScopes]}/>;
}
