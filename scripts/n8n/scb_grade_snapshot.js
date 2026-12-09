// Copied into the Jobs and SCB Global Grades Code nodes in n8n.
const scbGradeColumns = [
  'Requisition No.', 'Job Title', 'Market', 'City', 'Global Grade', 'Official URL', 'Observed On', 'Publish',
];

function normalizeScbText(value) {
  return value.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[‐‑–—]/g, '-')
    .toLowerCase().trim().replace(/\s+/g, ' ');
}

function readScbGrades(rows, previous, minimumRequisitions = 1) {
  const byRequisition = new Map();
  for (const row of rows) {
    if (row.error) throw new Error('Google Sheets is unavailable');
    const values = scbGradeColumns.map(column => String(row[column] ?? '').trim());
    if (values.every(value => !value)) continue;
    const [requisitionNo, title, market, city, globalGrade, officialUrl, observedOn, publish] = values;
    const linkId = /^https:\/\/jobs\.standardchartered\.com\/job\/[^\s?#]+\/(\d+)-[a-z]{2}_[a-z]{2}\/?$/i.exec(officialUrl)?.[1];
    const date = /^\d{4}-\d{2}-\d{2}$/.test(observedOn) ? new Date(observedOn + 'T00:00:00Z') : null;
    if (!requisitionNo || linkId !== requisitionNo || !title || !city || !globalGrade
        || !['CN', 'HK', 'SG'].includes(market) || !date || !Number.isFinite(date.getTime())
        || date.toISOString().slice(0, 10) !== observedOn || !['Yes', 'No'].includes(publish)) {
      throw new Error('Invalid SCB row: ' + (row.row_number ?? requisitionNo));
    }
    const job = { requisitionNo, title, market, city, globalGrade, officialUrl, observedOn, enabled: publish === 'Yes' };
    if (!byRequisition.has(requisitionNo)) byRequisition.set(requisitionNo, []);
    byRequisition.get(requisitionNo).push({ job, rowNumber: row.row_number ?? null });
  }

  const previousByRequisition = new Map();
  for (const job of previous?.jobs ?? []) {
    if (!byRequisition.has(job.requisitionNo)) {
      throw new Error('SCB rows are missing; restore them or set Publish to No');
    }
    if (!previousByRequisition.has(job.requisitionNo)) previousByRequisition.set(job.requisitionNo, []);
    previousByRequisition.get(job.requisitionNo).push(job);
  }
  if (byRequisition.size < minimumRequisitions) {
    throw new Error('SCB rows are missing; restore them or set Publish to No');
  }

  const jobs = [];
  const conflicts = [];
  for (const [requisitionNo, entries] of byRequisition) {
    const title = normalizeScbText(entries[0].job.title);
    const grade = normalizeScbText(entries[0].job.globalGrade);
    const byLocation = new Map();
    let reason;
    for (const { job } of entries) {
      if (normalizeScbText(job.title) !== title || normalizeScbText(job.globalGrade) !== grade) {
        reason = 'Conflicting titles or grades';
        break;
      }
      const location = scbGradeLocationKey(job);
      const existing = byLocation.get(location);
      if (existing && existing.enabled !== job.enabled) {
        reason = 'Conflicting Publish values for the same location';
        break;
      }
      if (!existing || job.observedOn > existing.observedOn) byLocation.set(location, job);
    }
    if (reason) {
      // Reuse previously validated rows for this requisition while the sheet is corrected.
      const retained = previousByRequisition.get(requisitionNo) ?? [];
      jobs.push(...retained);
      conflicts.push({ requisitionNo, rows: entries.map(entry => entry.rowNumber), reason, retainedRows: retained.length });
    } else {
      jobs.push(...byLocation.values());
    }
  }
  if (!jobs.length) throw new Error('No usable SCB grade rows');
  jobs.sort((a, b) => a.requisitionNo.localeCompare(b.requisitionNo)
    || scbGradeLocationKey(a).localeCompare(scbGradeLocationKey(b)));
  return { snapshot: { schemaVersion: 1, jobs }, conflicts };
}

function scbGradeLocationKey(job) {
  return JSON.stringify([job.requisitionNo, job.market, normalizeScbText(job.city)]);
}
