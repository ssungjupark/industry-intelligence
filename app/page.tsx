import Link from '@/lib/site-link';
import { CatalystAgenda } from '@/components/product/catalyst-agenda';
import { HomeBriefing } from '@/components/product/home-briefing';
import { HomeIndicators } from '@/components/product/home-indicators';
import { HomeInterest, HomeMarketStory } from '@/components/product/home-interest';
import { HomeMarketStrip } from '@/components/product/home-market-strip';
import { HomePublications } from '@/components/product/home-publications';
import { productCatalog, productData } from '@/lib/product-data';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const [data, catalog] = await Promise.all([productData(), productCatalog()]);

  return <>
    <header className="page-heading home-page-heading">
      <div>
        <h1>산업 인텔리전스</h1>
        <p className="page-subtitle">산업별 변화와 주요 기업의 공식 발표</p>
      </div>
      <form action="/search" role="search" aria-label="홈 검색" className="home-search">
        <label htmlFor="home-search-query" className="sr-only">산업·기업·자료 검색</label>
        <input id="home-search-query" name="q" type="search" placeholder="산업·기업·자료 검색" required maxLength={180}/>
        <button type="submit">검색</button>
      </form>
    </header>
    <HomeMarketStrip/>
    <HomeInterest/>
    <div className="home-overview">
      <HomePublications catalog={catalog} documents={data.documents}/>
      <aside className="home-context">
        <HomeMarketStory/>
        <HomeIndicators/>
      </aside>
    </div>
    <HomeBriefing industries={data.industries} companies={data.companies} documents={data.documents}/>
    <CatalystAgenda companies={data.members}/>
    {data.changes.length > 0 && (
      <nav className="home-search-link" aria-label="분석 기록">
        <Link href="/changes">지난 분석 보기 →</Link>
      </nav>
    )}
  </>;
}
