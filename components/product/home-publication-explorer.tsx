'use client';

import { useState, type ReactNode } from 'react';
import Link from '@/lib/site-link';

export type PublicationScope = {
  key: string;
  label: string;
  archive: string;
  rows: ReactNode;
};

export function HomePublicationExplorer({ scopes }: { scopes: PublicationScope[] }) {
  const [activeKey, setActiveKey] = useState('');
  const active = scopes.find(scope => scope.key === activeKey) ?? scopes[0];

  return (
    <section className="product-section publication-section home-publication-explorer" aria-labelledby="home-publication-title">
      <header className="section-title">
        <h2 id="home-publication-title">산업별 최신 발표</h2>
        <span className="home-publication-window">최근 30일</span>
        <Link href="/industries">전체 산업 보기 →</Link>
      </header>
      <div className="home-publication-filters" role="group" aria-label="발표를 볼 산업">
        {scopes.map(scope => (
          <button
            key={scope.key}
            type="button"
            aria-pressed={scope.key === active.key}
            aria-controls="home-publication-results"
            onClick={() => setActiveKey(scope.key)}
          >
            {scope.label}
          </button>
        ))}
      </div>
      <div id="home-publication-results" aria-label={active.key ? active.label + ' 최신 발표' : '전체 최신 발표'}>
        <p className="sr-only" role="status">{active.label} · {active.rows ? '최근 30일 공식 발표' : '최근 30일 공식 발표 없음'}</p>
        {active.rows ?? <p className="empty-state home-publication-empty">최근 30일에 해당하는 공식 발표가 없습니다.</p>}
        <nav className="home-publication-links" aria-label="발표 더 보기">
          {active.key && <Link href={`/industries/${active.key}`}>{active.label} 살펴보기 →</Link>}
          <Link href={active.archive}>{active.key ? '소속 기업 자료 전체' : '공식 발표 전체'} →</Link>
        </nav>
      </div>
    </section>
  );
}
