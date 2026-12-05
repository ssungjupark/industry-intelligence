import Link from "@/lib/site-link";
import {notFound} from "next/navigation";
import {documentDetail} from "@/lib/document-detail";
import {productCatalog,readRows} from "@/lib/product-data";
import {isUuid} from "@/lib/api-validation";
import {sourceLink} from "@/lib/source-link";
import {DocumentReading} from "@/components/product/document-reading";
import {DocumentOverview} from "@/components/product/document-overview";
import {briefingForDocument} from "@/lib/industry-briefing-data";
import {getCompanyPerformance} from "@/lib/company-performance-catalog";
import {documentPerformance} from "@/lib/document-performance";
import {updated} from "@/components/product/format";
export const revalidate=3600;
export async function generateStaticParams(){
 const documents=await readRows<{id:string}>("documents",{},undefined,undefined,"id");
 return documents.map(({id})=>({id}));
}
export default async function DocumentPage({params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!isUuid(id))notFound();
 const data=await documentDetail(id);if(!data)notFound();
 const catalog=await productCatalog();const company=catalog.companies.find(c=>c.id===data.document.entity_id);
 const performance=company?documentPerformance(data.document,company,getCompanyPerformance(company.slug)):null;
 const editorial=briefingForDocument(data.document.url);
 return <><header className="page-heading document-heading"><div>{company&&<Link className="breadcrumb" href={`/companies/${company.slug}`}>{company.name}</Link>}<h1>{data.brief.headline||data.document.title}</h1>{data.brief.headline&&<p className="original-title">{data.document.title}</p>}<div className="document-byline">{data.document.published_at&&<time>발표 {updated(data.document.published_at)}</time>}<a href={sourceLink(data.document.url)!} target="_blank" rel="noreferrer">공식 원문 ↗</a></div></div></header>
  <DocumentOverview brief={data.brief} performance={performance} editorial={editorial} companySlug={company?.slug} source={data.document.url}/>
  <DocumentReading {...data} hasOverview={!!(editorial || performance || data.brief.summary || data.brief.metrics.length)}/>
 </>;
}
