import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from '@/lib/site-link';
import { issuePaths, marketIssue } from '@/lib/market-issues';
import { sourceLink } from '@/lib/source-link';
import { IssueInterest } from '@/components/product/issue-interest';

type IssuePageProps = { params: Promise<{ slug: string }> };
export const revalidate = 3600;

export function generateStaticParams() {
  return issuePaths;
}

export async function generateMetadata({ params }: IssuePageProps): Promise<Metadata> {
  const issue = marketIssue((await params).slug);
  return issue ? { title: issue.title, description: issue.summary } : {};
}

export default async function IssuePage({ params }: IssuePageProps) {
  const issue = marketIssue((await params).slug);
  if (!issue) notFound();

  return (
    <article className="market-issue">
      <header className="issue-heading">
        <Link className="breadcrumb" href="/#market-story-title">홈 / 시장 이슈</Link>
        <h1>{issue.title}</h1>
        <p>{issue.summary}</p>
        <div className="issue-heading-meta">
          <span>최근 업데이트 <time dateTime={issue.updated}>{issue.updated}</time></span>
          <nav aria-label="관련 기업과 산업">
            {issue.related.map(link => <Link key={link.href} href={link.href}>{link.label} →</Link>)}
          </nav>
        </div>
      </header>

      <div className="issue-layout">
        <section className="issue-timeline" aria-labelledby="issue-timeline-title">
          <h2 id="issue-timeline-title">날짜별 전개</h2>
          <ol>
            {issue.timeline.map(event => (
              <li key={event.date + event.title}>
                <time dateTime={event.date}>{event.date}</time>
                <div>
                  <h3><span className="issue-event-kind" data-kind={event.kind}>{event.kind}</span>{event.title}</h3>
                  <p>{event.summary}</p>
                  <div className="visitor-source-links">{event.sources.map(source => {
                    const href = sourceLink(source.url);
                    return href && <a key={href} href={href} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>;
                  })}</div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <aside className="issue-context">
          <IssueInterest articles={issue.interestArticles}/>
          {issue.background.length > 0 && (
            <section className="issue-background" aria-labelledby="issue-background-title">
              <h2 id="issue-background-title">관련 공식 발표</h2>
              <ul>{issue.background.map(source => {
                const href = sourceLink(source.url);
                return href && (
                  <li key={href}>
                    <time dateTime={source.date}>{source.date}</time>
                    <a href={href} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>
                  </li>
                );
              })}</ul>
            </section>
          )}
        </aside>
      </div>
    </article>
  );
}
