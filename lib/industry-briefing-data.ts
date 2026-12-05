import editions from '@/config/industry-briefings.json';
import { sourceLink } from './source-link';
import { officialDocumentKey } from './document-performance';

const categories = {
  outlook: { label: '전망 변경', priority: 3 },
  regulation: { label: '규제 결정', priority: 3 },
  investment: { label: '투자·계약', priority: 2 },
  capital: { label: '자본 배분', priority: 2 },
  capacity: { label: '생산·공급', priority: 2 },
  demand: { label: '수요·판매', priority: 2 },
  results: { label: '실적 변화', priority: 1 },
} as const;
type HomeCategory = keyof typeof categories;

type Reference = { url: string; label: string };
type Item = {
  date: string; company: string; title: string; summary: string; sourceUrl: string; sourceLabel: string;
  comparisons?: { label: string; value: string; baseline: string }[];
  references?: Reference[];
  homeCategory?: Exclude<HomeCategory, 'results'>;
};
type Edition = { industrySlug: string; from: string; through: string; items: Item[] };
type DatedChange = {
  key: string; date: string; topic: string; homeCategory: HomeCategory; content: string; headline: string;
  href: string; sourceUrl: string; sourceLabel: string; references?: Reference[];
};

const timeZone = 'Asia/Seoul';
const sentences = new Intl.Segmenter('ko', { granularity: 'sentence' });
export const publicationDay = (value: Date) => new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(value);
export function recentPublicationWindow(now: Date) {
  return { after: publicationDay(new Date(now.getTime() - 6 * 86_400_000)), through: publicationDay(now) };
}

export function latestIndustryBriefing(slug?: string) {
  return (editions as Edition[]).filter(edition => edition.industrySlug === slug).sort((a, b) => b.through.localeCompare(a.through))[0];
}

export function briefingForDocument(url: string | null) {
  const key = officialDocumentKey(url);
  if (!key) return null;
  const items = (editions as Edition[]).flatMap(edition => edition.items)
    .sort((a, b) => b.date.localeCompare(a.date));
  return items.find(item => officialDocumentKey(item.sourceUrl) === key)
    ?? items.find(item => item.references?.some(source => officialDocumentKey(source.url) === key))
    ?? null;
}

export function homeChanges(industries: { slug: string; label: string }[], additions: DatedChange[], now = new Date()) {
  const { after, through } = recentPublicationWindow(now);
  const editorial = industries.flatMap(({ slug, label }) => (latestIndustryBriefing(slug)?.items ?? []).flatMap((item, index) => {
    if (!item.homeCategory) return [];
    const summary = sentences.segment(item.summary)[Symbol.iterator]().next().value?.segment.trim() || item.summary;
    const figures = item.comparisons?.slice(0, 2).map(({ label, value, baseline }) => `${label} ${value} (${baseline})`) ?? [];
    const content = [summary, figures.join(' · ')].filter(Boolean).join(' ');
    return [{
      key: item.sourceUrl, date: item.date, topic: label, homeCategory: item.homeCategory,
      content, headline: item.title, href: `/industries/${slug}#industry-briefing-item-${index + 1}`,
      sourceUrl: item.sourceUrl, sourceLabel: item.sourceLabel, references: item.references,
    }];
  }));
  const unique = new Map<string, DatedChange>();
  const compare = (a: DatedChange, b: DatedChange) =>
    categories[b.homeCategory].priority - categories[a.homeCategory].priority || b.date.localeCompare(a.date);
  for (const item of [...editorial, ...additions].sort(compare)) {
    const source = sourceLink(item.sourceUrl);
    if (item.date >= after && item.date <= through && source && !unique.has(source)) unique.set(source, item);
  }
  const all = [...unique.values()];
  const topics = new Set<string>();
  const varied = all.filter(item => {
    if (topics.has(item.topic)) return false;
    topics.add(item.topic);
    return true;
  });
  return [...varied, ...all.filter(item => !varied.includes(item))].slice(0, 3).sort(compare)
    .map(item => ({ ...item, categoryLabel: categories[item.homeCategory].label, sources: [
      { url: item.sourceUrl, label: item.sourceLabel },
      ...(item.references ?? []),
    ].flatMap(({ url, label }) => {
      const href = sourceLink(url);
      return href ? [{ href, label }] : [];
    }).filter((source, index, links) => links.findIndex(link => link.href === source.href) === index) }));
}
