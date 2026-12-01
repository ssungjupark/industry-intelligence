'use client';

import Link from "@/lib/site-link";
import { useSearchParams } from 'next/navigation';
import { useId, useState } from 'react';
import { performanceCurrencies } from '@/lib/company-performance';
import { companyPerformanceHref, comparisonIntervals, comparisonSelection, selectedComparisonCount, type IndustryPerformanceGroup } from '@/lib/industry-performance';

const percent = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
const groupLabel = (group: IndustryPerformanceGroup) => `${group.month.replace('-', '.')} 결산 · ${comparisonIntervals[group.interval]}`;

function comparisonUrl(selection: string[], period?: string) {
  const next = new URL(window.location.href);
  next.searchParams.delete('focus');
  next.searchParams.set('compare', selection.join(','));
  if (period) next.searchParams.set('period', period);
  else next.searchParams.delete('period');
  next.hash = 'industry-comparison';
  return next;
}

export function IndustryPerformance({ groups, companies }: {
  groups: IndustryPerformanceGroup[]; companies: { slug: string; name: string }[];
}) {
  const titleId = useId();
  const params = useSearchParams();
  const [share, setShare] = useState<{ url: string; copied: boolean; selection: string }>();
  if (!groups.some(group => group.rows.length >= 2)) return null;

  const { selected, active } = comparisonSelection(groups, params);
  const selectionKey = `${selected.join(',')}:${active?.key ?? ''}`;
  const relevant = groups.filter(group => selectedComparisonCount(group, selected) > 0);
  const rows = new Map(active?.rows.map(row => [row.slug, row]));

  function currentComparison() {
    const params = new URLSearchParams(window.location.search);
    return comparisonSelection(groups, params);
  }

  function updateComparison(selection: string[], period?: string) {
    setShare(undefined);
    const next = comparisonUrl(selection, period);
    if (next.href !== window.location.href) window.history.pushState(null, '', next);
  }

  async function copyComparison() {
    const current = currentComparison();
    const url = comparisonUrl(current.selected, current.active?.key).href;
    const selection = `${current.selected.join(',')}:${current.active?.key ?? ''}`;
    try {
      await navigator.clipboard.writeText(url);
      setShare({ url, copied: true, selection });
    } catch {
      setShare({ url, copied: false, selection });
    }
  }

  return (
    <section id="industry-comparison" className="visitor-comparison" aria-labelledby={titleId}>
      <header className="visitor-heading">
        <h2 id={titleId}>기업 실적 비교</h2>
        {active && <button className="visitor-share" type="button" onClick={copyComparison}>비교 링크 복사</button>}
      </header>
      {share?.selection === selectionKey && <p className="visitor-note" role="status">
        {share.copied && '비교 링크를 복사했습니다. '}
        <a href={share.url} target="_blank" rel="noreferrer">공유 링크 열기 ↗</a>
      </p>}
      <div className="visitor-comparison-controls">
        {selected.map((slug, index) => <label key={index}>기업 {index + 1}
          <select value={slug} onChange={event => {
            const value = event.target.value;
            const current = currentComparison();
            if (value && current.selected.some((id, position) => position !== index && id === value)) return;
            const selection = current.selected.map((id, position) => position === index ? value : id);
            const keepPeriod = current.active && selectedComparisonCount(current.active, selection) >= 2;
            updateComparison(selection, keepPeriod ? current.active.key : undefined);
          }}>
            <option value="">기업 선택</option>
            {companies.map(company => <option key={company.slug} value={company.slug} disabled={company.slug !== slug && selected.includes(company.slug)}>{company.name}</option>)}
          </select>
        </label>)}
        <label>비교 기간<select value={active?.key ?? ''} onChange={event => updateComparison(currentComparison().selected, event.target.value)}>
          <option value="" disabled>같은 결산월 실적을 선택하세요</option>
          {relevant.map(group => <option key={group.key} value={group.key} disabled={selectedComparisonCount(group, selected) < 2}>
            {groupLabel(group)} · {selectedComparisonCount(group, selected)}개
          </option>)}
        </select></label>
      </div>
      {active ? <>
        <p className="visitor-note">결산일이 월말 전후 7일 이내인 실적을 같은 결산월로 묶습니다. 회사별 결산일과 지표의 기준을 확인할 수 있습니다.</p>
        <div className="product-table-scroll">
          <table className="product-table">
            <thead><tr><th scope="col">기업</th><th scope="col">매출·수익</th><th scope="col">전년 동기 증감률</th><th scope="col">영업이익률</th><th scope="col">결산일·기준</th><th scope="col">출처</th></tr></thead>
            <tbody>{selected.filter(Boolean).map(slug => {
              const row = rows.get(slug);
              const currency = row && performanceCurrencies[row.currency];
              return (
                <tr key={slug}>
                  <th scope="row"><Link href={companyPerformanceHref(slug, row ? active.key : undefined)}>{companies.find(company => company.slug === slug)?.name}</Link></th>
                  {row && currency ? <>
                    <td title={`${money.format(row.revenue)} ${currency.exactUnit}`}>
                      {money.format(row.revenue / currency.divisor)} {currency.unit}
                      {row.revenueLabel !== '매출' && <small>{row.revenueLabel}</small>}
                    </td>
                    <td>{row.revenueChange ?? <small>비교 자료 없음</small>}</td>
                    <td>{row.margin === null ? '—' : `${percent.format(row.margin)}%`}{row.margin !== null && row.marginLabel !== '영업이익' && <small>{row.marginLabel} 기준</small>}</td>
                    <td><time dateTime={row.end}>{row.end}</time><small>{[row.standard, row.calculation, row.preliminary && '잠정'].filter(Boolean).join(' · ')}</small></td>
                    <td className="visitor-source-links">
                      {row.sourceUrls.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`${row.name} 공시 ${index + 1} (새 탭)`}>공시{row.sourceUrls.length > 1 ? ` ${index + 1}` : ''} ↗</a>)}
                      {row.previousYearSourceUrls.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`${row.name} 전년 동기 공시 ${index + 1} (새 탭)`}>전년 공시{row.previousYearSourceUrls.length > 1 ? ` ${index + 1}` : ''} ↗</a>)}
                    </td>
                  </> : <td colSpan={5}>선택한 기간에 확인된 실적이 없습니다.</td>}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </> : <p className="visitor-note" role="status">같은 결산월에 비교할 수 있는 기업을 두 곳 이상 선택하세요.</p>}
    </section>
  );
}
