import Link from '@/lib/site-link';
import snapshot from '@/config/home-interest.json';
import topics from '@/config/interest-topics.json';
import { issueHref, latestMarketIssue } from '@/lib/market-issues';

const number = new Intl.NumberFormat('ko-KR');
const dayMs = 86_400_000;
const methodology = 'https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/concepts/page-views.html';

export function HomeInterest({ now = new Date() }: { now?: Date }) {
  const age = Date.parse(now.toISOString().slice(0, 10)) - Date.parse(snapshot.date);
  if (!Number.isFinite(age) || age < 0 || age > 4 * dayMs) return null;
  const issue = latestMarketIssue(now);
  const tracked = topics.flatMap(topic => {
    const row = snapshot.rows.find(row => row.article === topic.article);
    if (!row) return [];
    const change = row.previousTotal > 0 ? (row.views * 7 / row.previousTotal - 1) * 100 : null;
    return [{ ...topic, ...row, change }];
  });
  const rising = tracked.filter(row => row.views >= 500 && row.previousTotal >= 700 && (row.change ?? 0) >= 10)
    .sort((a, b) => b.change! - a.change! || b.views - a.views);
  const ranked = (rising.length ? rising : tracked.toSorted((a, b) => b.views - a.views)).slice(0, 4);
  if (!ranked.length) return null;

  return (
    <section className="home-interest" aria-labelledby="home-interest-title">
      <header className="section-title">
        <h2 id="home-interest-title">{rising.length ? '관심이 늘어난 주제' : '많이 본 주제'}</h2>
        <p className="home-interest-source">
          <time dateTime={snapshot.date}>{snapshot.date.slice(5).replace('-', '.')}</time> UTC · 영어 위키백과 · {tracked.length}개 추적 주제
          {' · '}<a href={methodology} target="_blank" rel="noopener noreferrer">집계 기준 ↗</a>
        </p>
      </header>
      <ol className="home-interest-list">
        {ranked.map((row, index) => (
          <li key={row.article}>
            <Link className="home-interest-card" href={issue?.interestArticles.includes(row.article) ? issueHref(issue.slug) : row.href}>
              <span className="home-interest-rank" aria-hidden="true">{index + 1}</span>
              <strong>{row.label}</strong>
              {row.change !== null && row.change >= 10 && <span className="home-interest-rise">+{number.format(Math.round(row.change))}%</span>}
              <small>{number.format(row.views)}회 열람</small>
            </Link>
          </li>
        ))}
      </ol>
      {rising.length > 0 && <p className="home-interest-method">관측일 열람 수를 직전 7일의 하루 평균과 비교</p>}
    </section>
  );
}

export function HomeMarketStory({ now = new Date() }: { now?: Date }) {
  const story = latestMarketIssue(now);
  if (!story) return null;
  const href = issueHref(story.slug);
  return (
    <section className="home-market-story" aria-labelledby="market-story-title">
      <header className="section-title">
        <h2 id="market-story-title">시장 이슈</h2>
        <time dateTime={story.updated}>{story.updated.slice(5).replace('-', '.')}</time>
      </header>
      <article>
        <h3><Link href={href}>{story.title}</Link></h3>
        <p>{story.summary}</p>
        <div className="visitor-source-links"><Link href={href}>이슈 전개와 출처 보기 →</Link></div>
      </article>
    </section>
  );
}
