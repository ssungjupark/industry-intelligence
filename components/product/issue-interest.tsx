import snapshot from '@/config/home-interest.json';
import topics from '@/config/interest-topics.json';

const number = new Intl.NumberFormat('ko-KR');
const maxDays = 12;
type Snapshot = { history?: { article: string; days: { date: string; views: number }[] }[] };

export function IssueInterest({ articles }: { articles: string[] }) {
  const history = (snapshot as Snapshot).history ?? [];
  const rows = articles.flatMap(article => {
    const entry = history.find(row => row.article === article);
    if (!entry?.days.length) return [];
    return [{
      ...entry,
      label: topics.find(topic => topic.article === article)?.label ?? article,
      views: new Map(entry.days.map(day => [day.date, day.views])),
    }];
  });
  const dates = [...new Set(rows.flatMap(row => [...row.views.keys()]))].sort().slice(-maxDays);
  if (!dates.length) return null;
  const scale = Math.max(1, ...rows.flatMap(row => dates.map(date => row.views.get(date) ?? 0)));

  return (
    <section className="issue-interest" aria-labelledby="issue-interest-title">
      <h2 id="issue-interest-title">관심도 추이</h2>
      <p>일별 영어 위키백과 열람 수 · UTC</p>
      <ul className="issue-chart-legend">{rows.map(row => <li key={row.article}>{row.label}</li>)}</ul>
      <div className="issue-chart" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}>
        {dates.map((date, index) => (
          <div className="issue-chart-day" key={date}>
            <div className="issue-chart-bars">{rows.map(row => {
              const value = row.views.get(date);
              return <span key={row.article} title={value === undefined ? undefined : `${date} · ${row.label} ${number.format(value)}회`}
                style={{ height: value === undefined ? 0 : `${value / scale * 100}%` }}/>;
            })}</div>
            <small>{index === 0 || index === dates.length - 1 || index % 3 === 0 ? date.slice(5).replace('-', '.') : ''}</small>
          </div>
        ))}
      </div>
      <details>
        <summary>날짜별 수치 보기</summary>
        <table>
          <thead><tr><th scope="col">UTC 날짜</th>{rows.map(row => <th key={row.article} scope="col">{row.label}</th>)}</tr></thead>
          <tbody>{dates.map(date => (
            <tr key={date}>
              <th scope="row"><time dateTime={date}>{date}</time></th>
              {rows.map(row => {
                const value = row.views.get(date);
                return <td key={row.article}>{value === undefined ? '미집계' : number.format(value)}</td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </details>
      <a className="issue-chart-source" href="https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/concepts/page-views.html" target="_blank" rel="noopener noreferrer">위키미디어 집계 기준 ↗</a>
    </section>
  );
}
