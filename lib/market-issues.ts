import stories from '@/config/market-stories.json';
import { publicationDay } from './industry-briefing-data';

export const issuePaths = stories.map(({ slug }) => ({ slug }));

export function marketIssue(slug: string, now = new Date()) {
  const today = publicationDay(now);
  const story = stories.find(story => story.slug === slug && story.date <= today);
  if (!story) return null;
  const timeline = story.timeline.filter(event => event.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  return { ...story, timeline, updated: timeline[0]?.date ?? story.date };
}

export function latestMarketIssue(now = new Date()) {
  const after = publicationDay(new Date(now.getTime() - 6 * 86_400_000));
  return issuePaths.flatMap(({ slug }) => {
    const issue = marketIssue(slug, now);
    return issue && issue.updated >= after ? [issue] : [];
  }).sort((a, b) => b.updated.localeCompare(a.updated))[0] ?? null;
}

export function issueHref(slug: string) {
  return `/issues/${slug}`;
}
