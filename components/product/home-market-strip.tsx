const markets = [
  { symbol: 'AMEX:EWY', label: '한국 주식 ETF (EWY)' },
  { symbol: 'AMEX:SPY', label: 'S&P 500 ETF (SPY)' },
  { symbol: 'FX_IDC:USDKRW', label: '원·달러 환율' },
  { symbol: 'TVC:USOIL', label: 'WTI 유가 (CFD)' },
];

// A data document keeps the widget script off the app's origin while the nested quote frame can use its own origin.
function quoteFrameUrl(symbol: string) {
  const settings = JSON.stringify({ symbol, width: '100%', isTransparent: true, colorTheme: 'light', locale: 'kr' });
  const document = '<!doctype html><html lang="ko"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<style>body{margin:0;font:12px system-ui,sans-serif;color:#526173}.quote-status{margin:16px 8px}</style>' +
    '<div class="tradingview-widget-container">' +
    '<div class="tradingview-widget-container__widget"><p class="quote-status" role="status">시세 불러오는 중…</p></div>' +
    '<script async src="https://s3.tradingview.com/external-embedding/embed-widget-single-quote.js" type="text/javascript" ' +
    'onerror="document.querySelector(&quot;.quote-status&quot;).textContent=&quot;시세를 불러오지 못했습니다.&quot;">' +
    settings + '</script></div></html>';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(document);
}

export function HomeMarketStrip() {
  return (
    <section className="market-strip" aria-label="시장 시세">
      <ul className="market-strip-items">
        {markets.map(({ symbol, label }) => (
          <li key={symbol}>
            <h2>{label}</h2>
            <iframe
              title={label + ' 시세와 등락률'}
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
              src={quoteFrameUrl(symbol)}
            />
          </li>
        ))}
      </ul>
      <p className="market-strip-source">
        <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">시세 제공 TradingView ↗</a>
        <span>거래소에 따라 시세가 지연될 수 있습니다.</span>
      </p>
    </section>
  );
}
