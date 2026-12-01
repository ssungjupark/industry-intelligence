'use client';

import Link from "@/lib/site-link";
import { useId, useState } from 'react';
import { comparisonIntervals, type IndustryPerformanceGroup } from '@/lib/industry-performance';

const percent = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const groupLabel = (group: IndustryPerformanceGroup) => `${group.month.replace('-', '.')} 결산 · ${comparisonIntervals[group.interval]}`;
const countSelected = (group: IndustryPerformanceGroup, selected: string[]) => group.rows.filter(row => selected.includes(row.slug)).length;

export function IndustryPerformance({ groups, companies }: {
  groups: IndustryPerformanceGroup[]; companies: { slug: string; name: string }[];
}) {
  const titleId = useId();
  const firstGroup = groups.find(group => group.rows.length >= 2);
  const [selected, setSelected] = useState(() => [...(firstGroup?.rows.slice(0, 3).map(row => row.slug) ?? []), '', '', '', ''].slice(0, 4));
  const [period, setPeriod] = useState('');
  if (!firstGroup) return null;

  const relevant = groups.filter(group => countSelected(group, selected) > 0);
  const active = relevant.find(group => group.key === period) ?? relevant.find(group => countSelected(group, selected) >= 2);
  const rows = new Map(active?.rows.map(row => [row.slug, row]));
  return (
    <section id="industry-comparison" className="visitor-comparison" aria-labelledby={titleId}>
      <header className="visitor-heading"><h2 id={titleId}>기업 실적 비교</h2></header>
      <div className="visitor-comparison-controls">
        {selected.map((slug, index) => <label key={index}>기업 {index + 1}
          <select value={slug} onChange={event => {
            const value = event.target.value;
            setSelected(selection => selection.map((id, position) => position === index ? value : id));
            setPeriod('');
          }}>
            <option value="">기업 선택</option>
            {companies.map(company => <option key={company.slug} value={company.slug} disabled={company.slug !== slug && selected.includes(company.slug)}>{company.name}</option>)}
          </select>
        </label>)}
        <label>비교 기간<select value={active?.key ?? ''} onChange={event => setPeriod(event.target.value)}>
          <option value="" disabled>같은 결산월 실적을 선택하세요</option>
          {relevant.map(group => <option key={group.key} value={group.key} disabled={countSelected(group, selected) < 2}>
            {groupLabel(group)} · {countSelected(group, selected)}개
          </option>)}
        </select></label>
      </div>
      {active && countSelected(active, selected) >= 2 ? <>
        <p className="visitor-note">결산일이 월말 전후 7일 이내인 실적을 같은 결산월로 묶습니다. 회사별 결산일과 지표의 기준을 확인할 수 있습니다.</p>
        <div className="product-table-scroll">
          <table className="product-table">
            <thead><tr><th scope="col">기업</th><th scope="col">수익 전년 동기</th><th scope="col">영업이익률</th><th scope="col">결산일·기준</th><th scope="col">출처</th></tr></thead>
            <tbody>{selected.filter(Boolean).map(slug => {
              const row = rows.get(slug);
              return (
                <tr key={slug}>
                  <th scope="row"><Link href={`/companies/${slug}#company-performance-title`}>{companies.find(company => company.slug === slug)?.name}</Link></th>
                  {row ? <>
                    <td>{row.revenueChange ?? '—'}<small>{row.revenueLabel}</small></td>
                    <td>{row.margin === null ? '—' : `${percent.format(row.margin)}%`}{row.margin !== null && row.marginLabel !== '영업이익' && <small>{row.marginLabel} 기준</small>}</td>
                    <td><time dateTime={row.end}>{row.end}</time><small>{[row.standard, row.calculation, row.preliminary && '잠정'].filter(Boolean).join(' · ')}</small></td>
                    <td className="visitor-source-links">{row.sourceUrls.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`${row.name} 공시 ${index + 1} (새 탭)`}>공시{row.sourceUrls.length > 1 ? ` ${index + 1}` : ''} ↗</a>)}</td>
                  </> : <td colSpan={4}>선택한 기간에 확인된 실적이 없습니다.</td>}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </> : <p className="visitor-note" role="status">같은 결산월에 비교할 수 있는 기업을 두 곳 이상 선택하세요.</p>}
    </section>
  );
}
