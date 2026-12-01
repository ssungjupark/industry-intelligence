import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {officialUrl,fetchOfficial,discoverHtml,discoverSource,discoverXmlList,selectSources,stableId,refresh,pdfHeaderMetadata,secFilingDocument,parseOfficial} from './refresh-official.mjs';
import {applyCompanyOnboarding,validateCompanyOnboarding} from './company-onboarding.mjs';
import {discoverSecSubmissions,secSubmissionsSource} from './sec-submissions.mjs';

const source={id:'sample-newsroom',entityName:'Sample Inc',issuer:'Sample newsroom',enabled:true,allowedHosts:['example.com'],adapter:'html_links',discoveryUrls:['https://example.com/news'],rules:[{hrefContainsAny:['/press/'],documentType:'other',autoIngest:true}],config:{},maxDocsPerRun:2};
const index='<html><a href="/press/new-release">New release</a><a href="https://attacker.example.net/press/fake">Fake</a></html>';
const article='<html><head><meta property="article:published_time" content="2026-10-31"></head><body><article><h1>New release</h1><h2>Production update</h2><p>This official announcement contains more than two hundred characters of source text. It explains a concrete production update and provides enough material for a document page. The source material remains distinct from any AI analysis or inferred signal.</p></article></body></html>';
const fetcher=async url=>new Response(url.pathname==='/news'?index:article,{status:200,headers:{'content-type':'text/html'}});

test('official-host allowlist blocks lookalikes and redirected offsite pages',async()=>{
 assert.equal(officialUrl('/press/a',source,'https://example.com/news').href,'https://example.com/press/a');
 assert.throws(()=>officialUrl('https://example.com.evil.test/press/a',source));
 assert.throws(()=>officialUrl('http://example.com/press/a',source));
 await assert.rejects(fetchOfficial('https://example.com/news',source,async()=>new Response(null,{status:302,headers:{location:'https://example.com.evil.test/press/a'}})));
 assert.equal(discoverHtml(source,source.discoveryUrls[0],index).length,1);
});

test('SEC exhibits use direct Archives URLs and reject interactive challenge bodies',async()=>{
 const index='https://www.sec.gov/Archives/edgar/data/123/456/456-index.htm';
 const html='<table class="tableFile"><tr><td>1</td><td>Report</td><td><a href="/ix?doc=/Archives/edgar/data/123/456/report.htm">report</a></td><td>8-K</td></tr></table>';
 assert.equal(secFilingDocument(index,html).url,'https://www.sec.gov/Archives/edgar/data/123/456/report.htm');
 await assert.rejects(parseOfficial({buffer:Buffer.from('<script src="/WYyeob_abc"></script>'+('x'.repeat(300))),contentType:'text/plain',url:new URL('https://www.sec.gov/Archives/edgar/data/123/456/report.htm')},source),/challenge/);
});

test('a PDF signature on an opaque download URL goes to the PDF parser',async()=>{
 const malformed=Buffer.from('%PDF-1.7\n'+ 'unparseable bytes '.repeat(20));
 await assert.rejects(parseOfficial({
  buffer:malformed,contentType:'application/octet-stream',url:new URL('https://example.com/download?id=report'),
 },source),/Invalid PDF|PDF structure/i);
});

test('official XML list matches columns and builds only numeric HTTPS detail links',()=>{
 const xmlSource={...source,adapter:'xml_list',config:{xmlList:{root:'articles',idField:'id',titleField:'title',dateField:'posted',documentUrl:'/press/release',documentParam:'seq'}}};
 const xml='<articles><id>12</id><id>https://outside.invalid</id><title>공식 발표</title><title>Invalid link</title><posted>2026/11/25</posted><posted>2026/11/26</posted></articles>';
 const rows=discoverXmlList(xmlSource,source.discoveryUrls[0],xml);
 assert.equal(rows.length,1);
 assert.equal(rows[0].url,'https://example.com/press/release?seq=12');
 assert.equal(rows[0].publishedAt,'2026-11-25T00:00:00.000Z');
 assert.throws(()=>discoverXmlList(xmlSource,source.discoveryUrls[0],xml.replace('<posted>2026/11/26</posted>','')),/columns do not match/);
 assert.throws(()=>discoverXmlList({...xmlSource,config:{xmlList:{...xmlSource.config.xmlList,documentUrl:'https://outside.invalid/press/'}}},source.discoveryUrls[0],xml),/outside official HTTPS hosts/);
});
test('scheduled SEC discovery skips administrative 6-K notices',async()=>{
 const sec={...source,id:'sec-example',entityName:'Example',allowedHosts:['www.sec.gov'],adapter:'sec_filings',discoveryUrls:['https://www.sec.gov/feed'],rules:[{containsAny:['6-K'],documentType:'filing',autoIngest:true}],config:{maxFilingIndexes:2,excludeFilingDescriptions:['TOTAL VOTING RIGHTS']}};
 const feed='<feed><entry><title>6-K - Report</title><link href="https://www.sec.gov/admin-index.htm"/><filing-date>2026-11-02</filing-date></entry><entry><title>6-K - Report</title><link href="https://www.sec.gov/results-index.htm"/><filing-date>2026-10-30</filing-date></entry></feed>';
 const index=description=>`<table class="tableFile"><tr><td>1</td><td>${description}</td><td><a href="/Archives/edgar/data/123/report.htm">report</a></td><td>6-K</td></tr></table>`;
 const fetcher=async url=>new Response(url.pathname==='/feed'?feed:url.pathname==='/admin-index.htm'?index('TOTAL VOTING RIGHTS'):index('THIRD QUARTER RESULTS'),{headers:{'content-type':'text/html'}});
 const rows=await discoverSource(sec,fetcher);
 assert.equal(rows.length,1);assert.equal(rows[0].title,'Example — THIRD QUARTER RESULTS');assert.equal(rows[0].publishedAt,'2026-10-30T00:00:00.000Z');
});

test('daily rotation excludes reference-only sources without hardcoded companies',()=>{
 const sources=Array.from({length:5},(_,i)=>({...source,id:`source-${i}`}));
 sources[2]={...sources[2],config:{discoveryMode:'references'}};
 assert.equal(selectSources(sources,new Date('2026-11-03'),2).length,2);
 assert.equal(new Set([0,1].flatMap(i=>selectSources(sources,new Date(Date.UTC(2026,10,3+i)),2).map(s=>s.id))).size,4);
});

test('daily sources keep their place every day without displacing rotating sources',()=>{
 const daily={...source,id:'daily',cadence:'daily'};
 const rotating=Array.from({length:4},(_,i)=>({...source,id:`rotating-${i}`}));
 const days=[3,4].map(day=>selectSources([daily,...rotating],new Date(Date.UTC(2026,10,day)),2).map(item=>item.id));
 assert.equal(days[0][0],'daily');
 assert.equal(days[1][0],'daily');
 assert.equal(new Set(days.flatMap(day=>day.slice(1))).size,4);
});

test('official lists preserve the article title and Korean publication date',()=>{
 const configured={...source,config:{linkSelector:'a.item',linkContainer:'li',linkTitleSelector:'a.item',linkDateSelector:'.date'}};
 const html='<a href="/press/navigation">Navigation</a><li><a href="/press/1" class="item">공식 발표</a><span class="date">2026.11.3.</span></li><li><a href="/press/2" class="item">정기 공시</a><span class="date">2026년 11월 4일</span></li><li><a href="/press/3" class="item">오류 날짜</a><span class="date">2026.02.30</span></li><li><a href="/press/4" class="item">기업 발표</a><span class="date">2026/11/05</span></li>';
 assert.deepEqual(discoverHtml(configured,source.discoveryUrls[0],html).map(({title,publishedAt})=>[title,publishedAt]),[
  ['공식 발표','2026-11-03T00:00:00.000Z'],['정기 공시','2026-11-04T00:00:00.000Z'],['오류 날짜',null],['기업 발표','2026-11-05T00:00:00.000Z'],
 ]);
});

test('daily refresh registers supplemental catalog rows and preserves prior documents and analysis',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'official-daily-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 await mkdir(join(directory,'data'));await mkdir(join(directory,'automation'));
 const base={tables:{entities:[],entity_industries:[],source_registry:[],documents:[]}};
 const overlay={tables:{entities:[{id:'new-company',name:source.entityName}],entity_industries:[],source_registry:[{id:source.id,entity_id:'new-company'}],documents:[
  {id:'old',entity_id:'new-company',source_registry_id:source.id,title:'Prior release',url:'https://example.com/press/%ED%95%9C',parsed_at:'2026-10-01T00:00:00Z',raw_text:'Original reviewed release'},
 ]}};
 await writeFile(join(directory,'data/official-catalog.json'),JSON.stringify(base));
 await writeFile(join(directory,'data/reading-content.json'),'{}');
 await writeFile(join(directory,'data/korea-coverage.json'),JSON.stringify(overlay));
 await writeFile(join(directory,'data/korea-coverage-reading.json'),'{"old":{"version":1,"format":"text","blocks":[]}}');
 const analysis='{"tables":{"signals":[]}}';
 await writeFile(join(directory,'data/analysis.json'),analysis);
 await writeFile(join(directory,'automation/source-registry.json'),JSON.stringify([{...source,cadence:'daily'}]));
 const fromIndex='<a href="/press/%ed%95%9c">Prior release</a>'+index;
 const first=await refresh({directory,group:'daily',date:new Date('2026-11-03'),fetcher:async url=>url.pathname==='/news'?new Response(fromIndex):fetcher(url)});
 assert.deepEqual([first.checked,first.newDocuments,first.parsed],[1,1,1]);
 const days=JSON.parse(await readFile(join(directory,'data/official-catalog.json'),'utf8')).tables.documents;
 assert.equal(days.length,2);
 assert.deepEqual(days.find(row=>row.id==='old'),overlay.tables.documents[0]);
 assert.equal(days.find(row=>row.id!=='old').analyzed_at,null);
 assert.equal(await readFile(join(directory,'data/analysis.json'),'utf8'),analysis);
});

test('index parsing omits XBRL taxonomy links and labels default.aspx from its parent path',()=>{
 const ir={...source,rules:[{containsAny:['10-k'],hrefContainsAny:['sec'],documentType:'filing',autoIngest:true}]};
 assert.equal(discoverHtml(ir,'https://example.com/news','<a href="/sec-filings/10-k/2026">EX-101.SCH - XBRL TAXONOMY EXTENSION SCHEMA</a>').length,0);
 assert.equal(discoverHtml(source,source.discoveryUrls[0],'<a href="/press/New-Product/default.aspx">Read more</a>')[0].title,'New Product');
 const header=pdfHeaderMetadata('[[PAGE 1]]\nOctober 29, 2026\nIssuer reports third-quarter results\n• Revenue increased', {pdfTitlePrefix:'Issuer reports',pdfTitleEnd:'\n•',pdfDateLine:0});
 assert.deepEqual(header,{title:'Issuer reports third-quarter results',publishedAt:'2026-10-29T00:00:00.000Z'});
});

test('refresh adds a parsed official document once and preserves the analysis file byte for byte',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'official-refresh-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 await mkdir(join(directory,'data'));await mkdir(join(directory,'automation'));
 const entity={id:stableId('entity:sample'),name:source.entityName};
 const catalog={collectedAt:'2026-10-18T00:00:00.000Z',tables:{entities:[entity],entity_industries:[],source_registry:[{id:source.id,entity_id:entity.id}],documents:[]}};
 await writeFile(join(directory,'data/official-catalog.json'),JSON.stringify(catalog));
 await writeFile(join(directory,'data/reading-content.json'),'{}');
 await writeFile(join(directory,'data/coverage-wave.json'),JSON.stringify({tables:{entities:[{id:'new-company',name:'New Company'}],entity_industries:[],source_registry:[{id:'new-source',entity_id:'new-company'}],documents:[{id:'new-document',url:'https://example.com/press/previous',entity_id:'new-company',source_registry_id:'new-source',title:'Prior release',parsed_at:'2026-10-01T00:00:00Z',raw_text:'Original reviewed release'}]}}));
 await writeFile(join(directory,'data/coverage-wave-reading.json'),JSON.stringify({'new-document':{version:1,format:'text',blocks:[]}}));
 const analysis='{"tables":{"signals":[],"evidence_segments":[]}}';
 await writeFile(join(directory,'data/analysis.json'),analysis);
 await writeFile(join(directory,'automation/source-registry.json'),JSON.stringify([source]));
 const first=await refresh({directory,date:new Date('2026-11-03T00:00:00Z'),fetcher});
 assert.deepEqual([first.newDocuments,first.downloaded,first.parsed],[1,1,1]);
 const updated=JSON.parse(await readFile(join(directory,'data/official-catalog.json'),'utf8'));
 assert.equal(updated.tables.documents.length,2);
 assert.equal(updated.tables.entities.length,2);
 assert.equal(updated.tables.source_registry.length,2);
 const added=updated.tables.documents.find(row=>row.id!== 'new-document');
 assert.equal(added.parsed_at,'2026-11-03T00:00:00.000Z');
 assert.equal(added.analyzed_at,null);
 assert.equal(added.published_at,'2026-10-31T00:00:00.000Z');
 assert.ok(JSON.parse(await readFile(join(directory,'data/reading-content.json'),'utf8'))['new-document']);
 assert.equal((await readFile(join(directory,'data/analysis.json'),'utf8')),analysis);
 const second=await refresh({directory,date:new Date('2026-11-04T00:00:00Z'),fetcher});
 assert.equal(second.newDocuments,0);
 assert.equal(second.parsed,0);
 assert.equal(JSON.parse(await readFile(join(directory,'data/official-catalog.json'),'utf8')).collectedAt,'2026-11-03T00:00:00.000Z');
});

test('failed download stays discovered and retries on next run',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'official-retry-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 await mkdir(join(directory,'data'));await mkdir(join(directory,'automation'));
 await writeFile(join(directory,'data/official-catalog.json'),JSON.stringify({collectedAt:'2026-10-18T00:00:00Z',tables:{entities:[{id:'company-id',name:source.entityName}],source_registry:[{id:source.id,entity_id:'company-id'}],documents:[]}}));
 await writeFile(join(directory,'data/reading-content.json'),'{}');
 await writeFile(join(directory,'data/analysis.json'),'{}');
 await writeFile(join(directory,'automation/source-registry.json'),JSON.stringify([source]));
 const broken=async url=>url.pathname==='/news'?new Response(index,{status:200,headers:{'content-type':'text/html'}}):new Response('Denied',{status:403});
 const first=await refresh({directory,date:new Date('2026-11-03T00:00:00Z'),fetcher:broken});
 assert.deepEqual([first.discovered,first.downloaded,first.parsed],[1,0,0]);
 const second=await refresh({directory,date:new Date('2026-11-04T00:00:00Z'),fetcher});
 assert.deepEqual([second.newDocuments,second.retried,second.parsed],[0,1,1]);
 const rows=JSON.parse(await readFile(join(directory,'data/official-catalog.json'),'utf8')).tables.documents;
 assert.equal(rows.length,1);assert.ok(rows[0].raw_text.includes('official announcement'));
});

test('a later run removes unreadable XBRL links and repairs a PDF header without changing analyzed rows',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'official-repair-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 await mkdir(join(directory,'data'));await mkdir(join(directory,'automation'));
 const raw='[[PAGE 1]]\nOctober 29, 2026\nIssuer reports third-quarter results\n• Revenue increased';
 const docs=[
  {id:'pdf',url:'https://example.com/press/report.pdf',source_registry_id:source.id,title:'Press Release',raw_text:raw,parsed_at:'2026-11-02T00:00:00Z',analyzed_at:null,published_at:null},
  {id:'xbrl',url:'https://example.com/sec/10-k',source_registry_id:source.id,title:'EX-101.SCH - XBRL TAXONOMY EXTENSION SCHEMA',parsed_at:null,analyzed_at:null},
  {id:'reviewed',url:'https://example.com/press/reviewed.pdf',source_registry_id:source.id,title:'Press Release',raw_text:raw,parsed_at:'2026-11-02T00:00:00Z',analyzed_at:'2026-11-02T01:00:00Z',published_at:null},
  {id:'generic',url:'https://example.com/press/Production-Update/default.aspx',source_registry_id:source.id,title:'default.aspx',parsed_at:null,analyzed_at:null}
 ];
 await writeFile(join(directory,'data/official-catalog.json'),JSON.stringify({collectedAt:'2026-10-18T00:00:00Z',tables:{entities:[{id:'company-id',name:source.entityName}],source_registry:[{id:source.id,entity_id:'company-id'}],documents:docs}}));
 await writeFile(join(directory,'data/reading-content.json'),'{}');
 await writeFile(join(directory,'data/analysis.json'),'{}');
 await writeFile(join(directory,'automation/source-registry.json'),JSON.stringify([{...source,config:{pdfTitlePrefix:'Issuer reports',pdfTitleEnd:'\n•',pdfDateLine:0}}]));
 const result=await refresh({directory,date:new Date('2026-11-03T00:00:00Z'),fetcher:async()=>new Response('<html></html>',{status:200,headers:{'content-type':'text/html'}})});
 assert.equal(result.removedInvalid,1);assert.equal(result.repaired,3);
 const updated=JSON.parse(await readFile(join(directory,'data/official-catalog.json'),'utf8')).tables.documents;
 assert.equal(updated.length,3);assert.equal(updated.find(d=>d.id==='pdf').title,'Issuer reports third-quarter results');
 assert.equal(updated.find(d=>d.id==='pdf').published_at,'2026-10-29T00:00:00.000Z');
 assert.deepEqual(updated.find(d=>d.id==='reviewed'),docs[2]);
 assert.equal(updated.find(d=>d.id==='generic').title,'Production Update');
});

test('one company definition feeds the catalog and collector without touching prior records', async t => {
 const directory=await mkdtemp(join(tmpdir(),'company-onboarding-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 await Promise.all(['data','config','automation'].map(name=>mkdir(join(directory,name))));
 const industry={id:'industry-id',slug:'automotive'};
 const previousEntity={id:'previous-id',entity_type:'company',slug:'existing',name:'Renamed company'};
 const previousSource={id:'existing-ir',entity_id:previousEntity.id,issuer:'Existing IR'};
 const tables={industries:[industry],entities:[previousEntity],entity_industries:[],source_registry:[previousSource],documents:[]};
 const definitions=[{slug:'new-issuer',name:'New issuer',ticker:'NEW',country:'US',industries:[industry.slug],sources:[source]}];
 const analysis='{"tables":{"signals":[]}}';
 const files={
  'data/official-catalog.json':JSON.stringify({tables}),
  'data/reading-content.json':'{}',
  'data/analysis.json':analysis,
  'config/company-onboarding.json':JSON.stringify(definitions),
  'automation/source-registry.json':JSON.stringify([{...source,id:'missing-owner'},{...source,id:previousSource.id,entityName:'Old name',allowedHosts:['reports.example.com'],discoveryUrls:['https://reports.example.com/news']}]),
 };
 await Promise.all(Object.entries(files).map(([name,data])=>writeFile(join(directory,name),data)));
 assert.deepEqual(await validateCompanyOnboarding(directory),{companies:1,officialSources:1,officialReferences:0,secCandidates:1});
 const before=structuredClone(tables);
 const invalid=[{...definitions[0],sources:[{...source,discoveryUrls:['https://example.com.evil.test/news']}]}];
 assert.throws(()=>applyCompanyOnboarding(tables,invalid),/outside official HTTPS hosts/);
 assert.throws(()=>applyCompanyOnboarding(tables,[{...definitions[0],industries:['unknown']}]),/unknown or repeated industry/);
 assert.throws(()=>applyCompanyOnboarding(tables,[{...definitions[0],sources:[{...source,id:previousSource.id}]}]),/source belongs to another company/);
 assert.deepEqual(tables,before);
 const {changed}=applyCompanyOnboarding(tables,definitions);
 assert.equal(changed,true);
 assert.equal(applyCompanyOnboarding(tables,definitions).changed,false);
 const first=await refresh({directory,date:new Date('2026-11-03'),fetcher});
 assert.deepEqual([first.invalidSources,first.checked,first.parsed],[1,2,2]);
 const saved=JSON.parse(await readFile(join(directory,'data/official-catalog.json'),'utf8')).tables;
 const newId=stableId('entity:new-issuer');
 assert.equal(saved.entities.find(row=>row.slug==='new-issuer').id,newId);
 assert.deepEqual(saved.entity_industries,[{entity_id:newId,industry_id:industry.id,weight:1}]);
 assert.deepEqual(saved.documents.map(row=>row.entity_id),[previousEntity.id,newId]);
 assert.equal(await readFile(join(directory,'data/analysis.json'),'utf8'),analysis);
});

test('SEC submissions add periodic filings with source identity, date, and safe primary-document URLs', async () => {
 const cik='0000012345';
 const source={...secSubmissionsSource({slug:'filing-issuer'},cik),entityName:'Filing Issuer'};
 const payload={cik:'12345',filings:{recent:{
  form:['8-K','10-Q','10-K','10-Q','10-Q'],
  filingDate:['2026-11-30','2026-11-14','2026-02-10','2026-08-16','2999-01-01'],
  accessionNumber:['0000012345-26-000004','0000012345-26-000003','0000012345-26-000001','0000012345-26-000002','0000012345-99-000003'],
  primaryDocument:['administrative.htm','quarter.htm','annual.htm','../unsafe.htm','future.htm'],
 }}};
 const found=discoverSecSubmissions(payload,cik,source.entityName,'2026-12-01');
 assert.deepEqual(found.map(item=>item.url),[
  'https://www.sec.gov/Archives/edgar/data/12345/000001234526000003/quarter.htm',
  'https://www.sec.gov/Archives/edgar/data/12345/000001234526000001/annual.htm',
 ]);
 assert.equal(found[0].publishedAt,'2026-11-14T00:00:00.000Z');
 assert.throws(()=>discoverSecSubmissions(payload,'0000099999',source.entityName),/identifier mismatch/);
 assert.deepEqual(await discoverSource(source,async()=>new Response(JSON.stringify(payload),{headers:{'content-type':'application/json'}})),found);
 const tables={industries:[{slug:'automotive',id:'i1'}],entities:[],entity_industries:[],source_registry:[],documents:[]};
 const companies=[{slug:'filing-issuer',name:source.entityName,ticker:'SRC',country:'US',industries:['automotive'],sec:{cik},sources:[{...source,documents:found}]}];
 applyCompanyOnboarding(tables,companies);
 assert.equal(tables.documents.length,2);
 assert.ok(tables.documents.every(doc=>doc.ingest_status==='discovered'&&doc.parsed_at===null));
 tables.documents[0].raw_text='Previously downloaded text';
 tables.documents[0].parsed_at='2026-12-01';
 assert.equal(applyCompanyOnboarding(tables,companies).changed,false);
 assert.equal(tables.documents[0].raw_text,'Previously downloaded text');
});
