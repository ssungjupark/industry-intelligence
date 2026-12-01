import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { secSubmissionsCik } from './sec-submissions.mjs';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const adapters = new Set(['html_links', 'rss', 'sec_filings', 'sec_submissions', 'xml_list']);
const documentTypes = new Set([
  'transcript', 'prepared_remarks', 'earnings_release', 'filing', 'presentation', 'product_release',
  'regulatory', 'policy', 'clinical', 'scientific', 'statistics', 'patent', 'job_posting', 'other',
]);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.length > 0 && value === value.trim();
const list = value => Array.isArray(value) && value.length > 0;
const requireValue = (condition, reason) => {
  if (!condition) throw new Error(reason);
};

export function stableId(value) {
  const hex = createHash('sha256').update(value).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function officialUrl(value, allowedHosts) {
  const url = typeof value === 'string' && URL.canParse(value) ? new URL(value) : null;
  return url?.protocol === 'https:' && !url.username && !url.password && !url.port &&
    allowedHosts.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`)) ? url : null;
}

function sourceDefinition(source, slug, cik) {
  requireValue(record(source) && text(source.id) && slugPattern.test(source.id), `${slug}: invalid source ID`);
  const { id, issuer, adapter, allowedHosts, discoveryUrls, publicUrl, rules, config = {}, cadence = 'rotating', maxDocsPerRun = 2 } = source;
  requireValue(text(issuer) && adapters.has(adapter), `${id}: source issuer or adapter missing or unsupported`);
  requireValue(record(config) && (config.discoveryMode === undefined || config.discoveryMode === 'references'), `${id}: invalid discovery mode`);
  requireValue(cadence === 'daily' || cadence === 'rotating', `${id}: invalid cadence`);
  requireValue(Number.isInteger(maxDocsPerRun) && maxDocsPerRun >= 1 && maxDocsPerRun <= 2, `${id}: expected 1 or 2 downloads per run`);
  requireValue(list(allowedHosts) && allowedHosts.every(host => text(host) && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) && new URL(`https://${host}`).hostname === host), `${id}: invalid official host allowlist`);
  requireValue(list(discoveryUrls), `${id}: expected official discovery URLs`);
  requireValue(discoveryUrls.every(value => officialUrl(value, allowedHosts)), `${id}: discovery URL outside official HTTPS hosts`);
  if (publicUrl !== undefined) requireValue(officialUrl(publicUrl, allowedHosts), `${id}: public URL outside official HTTPS hosts`);
  if (adapter === 'sec_submissions') requireValue(cik && discoveryUrls.length === 1 && secSubmissionsCik(discoveryUrls[0]) === cik, `${id}: SEC registry CIK mismatch`);
  requireValue(list(rules) && rules.every(rule => record(rule) && documentTypes.has(rule.documentType) &&
    ['containsAny', 'hrefContainsAny', 'excludesAny'].every(key => rule[key] === undefined || (list(rule[key]) && rule[key].every(text))) &&
    (rule.autoIngest === undefined || typeof rule.autoIngest === 'boolean')), `${id}: invalid discovery rules`);
  return { id, issuer, adapter, allowedHosts, discoveryUrls, publicUrl, rules, config, cadence, maxDocsPerRun };
}

function officialReference(source, reference, entityId) {
  requireValue(record(reference) && text(reference.title) && documentTypes.has(reference.documentType) && text(reference.publishedAt), `${source.id}: invalid official document metadata`);
  const url = officialUrl(reference.url, source.allowedHosts);
  const date = new Date(reference.publishedAt);
  requireValue(url && !url.hash && Number.isFinite(date.valueOf()) &&
    (reference.publishedAt === date.toISOString() || reference.publishedAt === date.toISOString().slice(0, 10)), `${source.id}: invalid official document URL or date`);
  return {
    id: stableId(`document:${url.href}`), entity_id: entityId, source_registry_id: source.id,
    title: reference.title, url: url.href, document_type: reference.documentType, issuer: source.issuer,
    source_tier: 1, verification_status: 'verified', ingest_status: 'discovered',
    published_at: date.toISOString(), created_at: date.toISOString(), downloaded_at: null, parsed_at: null, analyzed_at: null,
  };
}

export async function readCompanyOnboarding(directory = process.cwd(), { required = false } = {}) {
  try {
    const definitions = JSON.parse(await readFile(join(directory, 'config/company-onboarding.json'), 'utf8'));
    requireValue(Array.isArray(definitions), 'Company onboarding file must contain an array');
    return definitions;
  } catch (error) {
    if (error.code === 'ENOENT' && !required) return [];
    throw error;
  }
}

export function applyCompanyOnboarding(tables, definitions) {
  requireValue(Array.isArray(definitions), 'Company onboarding file must contain an array');
  if (!definitions.length) return { sources: [], changed: false };
  const industries = new Map(tables.industries.map(row => [row.slug, row.id]));
  const entities = new Map(tables.entities.map(row => [row.id, row]));
  const companies = new Map(tables.entities.filter(row => row.entity_type === 'company').map(row => [row.slug, row]));
  const memberships = new Map(tables.entity_industries.map(row => [`${row.entity_id}|${row.industry_id}`, row]));
  const registry = new Map(tables.source_registry.map(row => [row.id, row]));
  const documents = new Map(tables.documents.map(row => [row.id, row]));
  const byUrl = new Map(tables.documents.filter(row => row.url).map(row => [row.url, row]));
  const slugs = new Set();
  const sourceIds = new Set();
  const sources = [];
  let changed = false;
  for (const company of definitions) {
    requireValue(record(company) && text(company.slug) && slugPattern.test(company.slug), 'Invalid company slug');
    const { slug, name, ticker, country, label, role, sec } = company;
    requireValue(!slugs.has(slug), `${slug}: duplicate company definition`);
    slugs.add(slug);
    requireValue(text(name) && text(ticker) && /^[A-Z]{2}$/.test(country) && (label === undefined || text(label)) &&
      (role === undefined || text(role)), `${slug}: expected name, ticker, and two-letter country`);
    requireValue(list(company.industries) && new Set(company.industries).size === company.industries.length &&
      company.industries.every(industry => industries.has(industry)), `${slug}: unknown or repeated industry`);
    requireValue(list(company.sources), `${slug}: expected at least one official source`);
    if (sec !== undefined) validateSecOverride(sec, slug, country);

    const existing = companies.get(slug);
    const id = existing?.id ?? stableId(`entity:${slug}`);
    requireValue(existing || !entities.has(id), `${slug}: company ID already reserved`);
    const metadata = { ...existing?.metadata, label: label ?? existing?.metadata?.label ?? name, ...(role ? { role } : {}) };
    const row = { ...existing, id, entity_type: 'company', slug, name, ticker, country, metadata };
    if (!isDeepStrictEqual(existing, row)) {
      entities.set(id, row);
      changed = true;
    }
    for (const industry of company.industries) {
      const industryId = industries.get(industry);
      const key = `${id}|${industryId}`;
      if (memberships.has(key)) continue;
      memberships.set(key, { entity_id: id, industry_id: industryId, weight: 1 });
      changed = true;
    }
    for (const definition of company.sources) {
      const source = sourceDefinition(definition, slug, sec?.cik);
      requireValue(!sourceIds.has(source.id), `${source.id}: duplicate source definition`);
      sourceIds.add(source.id);
      const prior = registry.get(source.id);
      requireValue(!prior || prior.entity_id === id, `${source.id}: source belongs to another company`);
      const row = { ...prior, id: source.id, entity_id: id, issuer: source.issuer, discovery_urls: source.publicUrl ? [source.publicUrl] : source.discoveryUrls, enabled: true };
      if (!isDeepStrictEqual(prior, row)) {
        registry.set(source.id, row);
        changed = true;
      }
      sources.push(source);
      if (definition.documents !== undefined) requireValue(Array.isArray(definition.documents), `${source.id}: expected official document references`);
      for (const reference of definition.documents ?? []) {
        const doc = officialReference(source, reference, id);
        const stored = documents.get(doc.id) ?? byUrl.get(doc.url);
        requireValue(!stored || stored.entity_id === id, `${source.id}: document URL belongs to another company`);
        if (stored) continue;
        documents.set(doc.id, doc);
        byUrl.set(doc.url, doc);
        changed = true;
      }
    }
  }
  tables.entities = [...entities.values()];
  tables.entity_industries = [...memberships.values()];
  tables.source_registry = [...registry.values()];
  tables.documents = [...documents.values()];
  return { sources, changed };
}

function validateSecOverride(sec, slug, country) {
  requireValue(record(sec) && (sec.cik === undefined || typeof sec.cik === 'string' && /^\d{10}$/.test(sec.cik)) &&
    (sec.ticker === undefined || text(sec.ticker) && /^[A-Z0-9.\-]+$/.test(sec.ticker)) &&
    (sec.profile === undefined || sec.profile === 'operating' || sec.profile === 'banking') &&
    (country === 'US' || sec.cik || sec.ticker), `${slug}: invalid SEC company identity or profile`);
}

export async function validateCompanyOnboarding(directory, manifestDirectory = directory) {
  const json = (path) => readFile(join(directory, path), 'utf8').then(JSON.parse);
  const [{ tables }, definitions] = await Promise.all([
    json('data/official-catalog.json'),
    readCompanyOnboarding(manifestDirectory, { required: true }),
  ]);
  for (const name of ['coverage-wave', 'korea-coverage']) {
    const overlay = await json(`data/${name}.json`).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    for (const [key, rows] of Object.entries(overlay?.tables ?? {})) {
      tables[key].unshift(...rows);
    }
  }
  const { sources } = applyCompanyOnboarding(tables, definitions);
  return {
    companies: definitions.length, officialSources: sources.length,
    officialReferences: definitions.flatMap(company => company.sources).reduce((count, source) => count + (source.documents?.length ?? 0), 0),
    secCandidates: definitions.filter(company => company.sec || company.country === 'US').length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  validateCompanyOnboarding(process.argv[2] ?? process.cwd(), process.argv[3]).then(result => {
    console.log(JSON.stringify(result));
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
