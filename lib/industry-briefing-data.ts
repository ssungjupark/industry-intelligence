import editions from '@/config/industry-briefings.json';
import { sourceLink } from './source-link';

type Reference = { url: string; label: string };
type Item = {
  date: string; company: string; title: string; summary: string; sourceUrl: string; sourceLabel: string;
  comparisons?: { label: string; value: string; baseline: string }[];
  references?: Reference[];
};
type Edition = { industrySlug: string; from: string; through: string; items: Item[] };
type DatedChange = { key: string; date: string; topic: string; content: string; headline: string; href: string; sourceUrl: string; sourceLabel: string };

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

export function homeChanges(industries: { slug: string; label: string }[], additions: DatedChange[], now = new Date()) {
  const { after, through } = recentPublicationWindow(now);
  const editorial = industries.flatMap(({ slug, label }) => (latestIndustryBriefing(slug)?.items ?? []).map((item,index) => ({
    key: item.sourceUrl, date: item.date, topic: label,
    content: sentences.segment(item.summary)[Symbol.iterator]().next().value?.segment.trim() || item.summary, headline: item.title,
    href: `/industries/${slug}#industry-briefing-item-${index+1}`, sourceUrl: item.sourceUrl, sourceLabel: item.sourceLabel,
  })));
  const unique = new Map<string, DatedChange>();
  for (const item of [...editorial, ...additions].sort((a, b) => b.date.localeCompare(a.date))) {
    const source = sourceLink(item.sourceUrl);
    if (item.date >= after && item.date <= through && source && !unique.has(source)) unique.set(source, item);
  }
  const all = [...unique.values()];
  const used = new Set<string>();
  const varied = all.filter(item => {
    if (used.has(item.topic)) return false;
    used.add(item.topic);
    return true;
  });
  return [...varied, ...all.filter(item => !varied.includes(item))].slice(0, 3).sort((a, b) => b.date.localeCompare(a.date));
}
