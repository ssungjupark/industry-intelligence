import type {ProductData} from '@/lib/product-data';
import {ChangeFeed} from './changes';
import {CompanyTable} from './company-table';
import {CatalystAgenda} from './catalyst-agenda';
import {SourceDocuments} from './source-documents';
import {PublicationTimeline} from './publication-timeline';
import {IndustryBriefing} from './industry-briefing';
import {IndustryPerformance} from './industry-performance';
import {getCompanyPerformance} from '@/lib/company-performance-catalog';
import {industryPerformanceGroups} from '@/lib/industry-performance';
import {recentPublicationWindow} from '@/lib/industry-briefing-data';

export function IndustryOverview({data,now=new Date()}:{data:ProductData;now?:Date}) {
 const {after,through}=recentPublicationWindow(now);
 const recent=data.changes.filter(change=>change.signal_date.slice(0,10)>=after&&change.signal_date.slice(0,10)<=through);
 const older=data.changes.filter(change=>change.signal_date.slice(0,10)<after);
 const comparisons=data.members.flatMap(({slug,name,metadata})=>{
  const series=getCompanyPerformance(slug);
  return series?[{slug,name:typeof metadata?.label==='string'?metadata.label:name,series}]:[];
 });
 const groups=industryPerformanceGroups(comparisons);
 const eligible=new Set(groups.flatMap(group=>group.rows.map(row=>row.slug)));
 const companies=comparisons.filter(company=>eligible.has(company.slug)).map(({slug,name})=>({slug,name}));
 return <>
  {groups.some(group=>group.rows.length>=2)&&<nav aria-label="산업 상세 바로가기" className="visitor-shortcuts"><a href="#industry-comparison">기업 실적 비교 ↓</a><a href="#official-documents">공식 발표·자료 ↓</a></nav>}
  <IndustryBriefing industrySlug={data.industry?.slug} documents={data.documents}/>
  <PublicationTimeline documents={data.documents} companies={data.companies}/>
  {recent.length>0&&<ChangeFeed changes={recent}/>}
  <IndustryPerformance groups={groups} companies={companies}/>
  <CompanyTable companies={data.members}/>
  <CatalystAgenda companies={data.members}/>
  <SourceDocuments context="industry" documents={data.documents} companies={data.companies} briefs={data.briefs}/>
  {older.length>0&&<details className="visitor-archive"><summary>지난 분석 {older.length}건</summary><ChangeFeed changes={older} title="과거 근거 확인 기록"/></details>}
 </>;
}
