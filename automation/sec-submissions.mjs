const SEC_DATA_HOST = 'data.sec.gov';
const SEC_ARCHIVES_HOST = 'www.sec.gov';
const FORM_LABELS = new Map([
  ['10-Q', '분기보고서'], ['10-K', '연차보고서'], ['20-F', '연차보고서'], ['40-F', '연차보고서'],
]);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function secSubmissionsCik(url) {
  const entry = new URL(url);
  if (entry.protocol !== 'https:' || entry.hostname !== SEC_DATA_HOST || entry.username || entry.password || entry.port || entry.search || entry.hash) return null;
  return /^\/submissions\/CIK(\d{10})\.json$/.exec(entry.pathname)?.[1] ?? null;
}

export function secSubmissionsSource(company, cik) {
  return {
    id: `${company.slug}-sec-reports`,
    issuer: 'U.S. SEC EDGAR',
    adapter: 'sec_submissions',
    allowedHosts: [SEC_DATA_HOST, SEC_ARCHIVES_HOST],
    discoveryUrls: [`https://${SEC_DATA_HOST}/submissions/CIK${cik}.json`],
    publicUrl: `https://${SEC_ARCHIVES_HOST}/edgar/browse/?CIK=${Number(cik)}`,
    rules: [{ documentType: 'filing' }],
  };
}

export function discoverSecSubmissions(document, cik, entityName, through = new Date().toISOString().slice(0, 10)) {
  if (Number(document?.cik) !== Number(cik)) throw Error('SEC submissions company identifier mismatch');
  const recent = document.filings?.recent;
  if (!Array.isArray(recent?.form) || !Array.isArray(recent?.filingDate) || !Array.isArray(recent?.accessionNumber) || !Array.isArray(recent?.primaryDocument)) throw Error('SEC submissions filing data is missing');
  const filings = new Map();
  for (const [index, form] of recent.form.entries()) {
    const name = FORM_LABELS.get(form);
    const day = recent.filingDate[index];
    const accession = recent.accessionNumber[index];
    const primaryDocument = recent.primaryDocument[index];
    if (!name || typeof day !== 'string' || !datePattern.test(day) || day > through ||
      typeof accession !== 'string' || !/^\d{10}-\d{2}-\d{6}$/.test(accession) ||
      typeof primaryDocument !== 'string' || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.html?$/i.test(primaryDocument) || filings.has(accession)) continue;
    const url = `https://${SEC_ARCHIVES_HOST}/Archives/edgar/data/${Number(cik)}/${accession.replaceAll('-', '')}/${primaryDocument}`;
    filings.set(accession, {
      url, title: `${entityName} ${name} (${form})`, documentType: 'filing',
      publishedAt: `${day}T00:00:00.000Z`, rank: filings.size,
    });
  }
  return [...filings.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
