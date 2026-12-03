import type { ReactNode } from 'react';
import indicators from '@/config/home-indicators.json';

type MarketItem = {
  id: string;
  label: string;
  source: string;
  url: string;
  detail: string;
  icon: ReactNode;
  unit?: string;
};

// Icons from Lucide (lucide.dev).
// Copyright (c) 2026 Lucide Icons and Contributors
// Permission to use, copy, modify, and/or distribute this software for any purpose
// with or without fee is hereby granted, provided that the above copyright notice
// and this permission notice appear in all copies.
// THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
// REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
// AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
// INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
// LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
// OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
// PERFORMANCE OF THIS SOFTWARE.
const markets: MarketItem[] = [
  {
    id: 'kospi', label: '코스피', source: '한국거래소',
    url: 'https://data.krx.co.kr/contents/MDC/MAIN/main/index.cmd?locale=ko',
    detail: '종가 보기',
    icon: <><path d="M10 18v-7"/><path d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="M3 22h18"/><path d="M6 18v-7"/></>,
  },
  {
    id: 'sp500', label: 'S&P 500', source: 'S&P DJI · FRED',
    url: 'https://fred.stlouisfed.org/series/SP500',
    detail: '종가 보기',
    icon: <><path d="M12 16v5"/><path d="M16 14.639V21"/><path d="M20 10.656V21"/><path d="m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15"/><path d="M4 18.463V21"/><path d="M8 14.656V21"/></>,
  },
  {
    id: 'usd-krw', label: '원·달러 환율', source: '미 연준 · FRED',
    url: 'https://fred.stlouisfed.org/series/DEXKOUS',
    detail: '뉴욕 정오', unit: '원',
    icon: <><rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></>,
  },
  {
    id: 'wti-spot', label: 'WTI 유가', source: '미 EIA · FRED',
    url: 'https://fred.stlouisfed.org/series/DCOILWTICO',
    detail: '현물', unit: '달러/배럴',
    icon: <><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5"/><path d="M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16"/><path d="M2 21h13"/><path d="M3 9h11"/></>,
  },
];

const quoteFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
const changeFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

export function HomeMarketStrip() {
  return (
    <section className="market-strip" aria-label="시장지표">
      <ul className="market-strip-items">
        {markets.map(market => {
          const quote = indicators.find(row => row.scope === 'market' && row.id === market.id);
          return (
            <li key={market.id}>
              <a className={market.id} href={market.url} target="_blank" rel="noopener noreferrer">
                <span className="market-strip-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{market.icon}</svg>
                </span>
                <span className="market-strip-copy">
                  <span className="market-strip-label">{market.label}</span>
                  {quote ? <>
                    <span className="market-strip-reading">
                      <strong>{quoteFormat.format(quote.value)}</strong><small>{market.unit}</small>
                      {quote.change !== null && (
                        <span className="market-strip-change" data-direction={Math.sign(quote.change)}>
                          <span className="sr-only">직전 관측값 대비 </span>{changeFormat.format(quote.change)}%
                        </span>
                      )}
                    </span>
                    <span className="market-strip-meta"><time dateTime={quote.period}>{quote.period.slice(5).replace('-', '.')}</time> {market.detail} · {market.source}</span>
                  </> : <span className="market-strip-meta">{market.source} · {market.unit ? '자료 보기' : market.detail} <span aria-hidden="true">↗</span></span>}
                </span>
                <span className="sr-only"> (새 탭)</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
