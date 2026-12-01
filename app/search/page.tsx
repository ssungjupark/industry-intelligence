import Link from "@/lib/site-link";
import {productData} from '@/lib/product-data';
import {ChangeFeed} from '@/components/product/changes';
import {SourceDocuments} from '@/components/product/source-documents';
import {PublicationArchive} from '@/components/product/publication-archive';
import {archiveHref,searchParam,type SearchParams} from '@/lib/publication-archive';
import {earningsCompanyQuery,productSearch} from '@/lib/product-search';
import {getCompanyPerformance} from '@/lib/company-performance-catalog';
export const dynamic='force-dynamic';
export default async function Search({searchParams}:{searchParams:Promise<SearchParams>}){
 const params=await searchParams;
 if(searchParam(params,'archive')==='1')return <PublicationArchive params={params}/>;
 const q=searchParam(params,'q').slice(0,180),term=q.trim();
 const data=term?await productData():null;
 const matches=productSearch(term);
 const industries=data?.industries.filter(i=>matches(i.name,i.metadata?.label))??[];
 const companies=data?.companies.filter(c=>matches(c.name,c.ticker,c.metadata?.label))??[];
 const changes=data?.changes.filter(c=>matches(c.title,c.topic,...c.companies))??[];
 const focused=earningsCompanyQuery(term);
 const matchesCompany=focused?productSearch(focused):null;
 const earnings=matchesCompany?data?.companies.filter(c=>matchesCompany(c.name,c.ticker,c.metadata?.label)&&getCompanyPerformance(c.slug)).slice(0,3)??[]:[];
 return <><header className="page-heading"><h1>검색</h1><Link className="search-archive-link" href={archiveHref({q:term})}>공식 발표 모아보기 →</Link></header><form className="search-form" action="/search"><input name="q" defaultValue={q} placeholder="산업·기업·공식자료 제목 검색" aria-label="산업·기업·공식자료 검색"/><button>검색</button></form>
  {!term&&<p className="search-intro">산업명, 기업명, 공식자료 제목으로 찾아보세요.</p>}
  {!!earnings.length&&<nav className="visitor-search-shortcuts" aria-label="기업 실적 바로가기">
   {earnings.map(c=><Link key={c.id} href={`/companies/${c.slug}#company-performance-title`}>{c.name} 실적 추이 →</Link>)}
  </nav>}
  {term&&<>
   {!!industries.length&&<section className="product-section"><h2>산업 <span className="section-count">{industries.length}</span></h2><div className="search-results">{industries.map(i=><Link key={i.id} href={`/industries/${i.slug}`}>{typeof i.metadata?.label==='string'?i.metadata.label:i.name}<small>{i.name}</small></Link>)}</div></section>}
   {!!companies.length&&<section className="product-section"><h2>기업 <span className="section-count">{companies.length}</span></h2><div className="search-results">{companies.map(c=><Link key={c.id} href={`/companies/${c.slug}`}>{c.name}<small>{c.ticker}</small></Link>)}</div></section>}
   {!!changes.length&&<ChangeFeed title="근거가 확인된 변화" changes={changes} limit={20}/>}
  </>}
  {data&&<SourceDocuments key={q} context="search" documents={data.documents} companies={data.companies} briefs={data.briefs} initialQuery={q}/>}
 </>;
}
