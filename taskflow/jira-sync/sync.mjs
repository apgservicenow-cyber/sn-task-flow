// Merge Jira issues into a user's TaskFlow state in Supabase.
// Usage: node sync.mjs issues.json
// issues.json: [{key, summary, url, due ("YYYY-MM-DD"|null), priority (Jira name), description?}]  (UNRESOLVED issues only)
// Env: SUPABASE_URL, SUPABASE_KEY (service_role), TASKFLOW_USER_ID (optional if table has exactly one row),
//      TASKFLOW_PROJECT (default "EPSPM"), DRY_RUN=1 to print the summary without writing.
import fs from 'node:fs';
const { SUPABASE_URL, SUPABASE_KEY, TASKFLOW_USER_ID, DRY_RUN } = process.env;
const PROJECT = process.env.TASKFLOW_PROJECT || 'EPSPM';
const issues = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const H = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
const url = `${SUPABASE_URL}/rest/v1/taskflow_state`;
const PRI = { highest: 1, critical: 1, blocker: 1, high: 2, medium: 3, low: 4, lowest: 4 };
const uid = () => Math.random().toString(36).slice(2, 10);
const COLORS = ['#db4c3f','#eb8909','#058527','#246fe0','#884dff','#e05194','#14aaf5','#808080'];

async function once() {
  const r = await fetch(`${url}?select=user_id,data,updated_at${TASKFLOW_USER_ID ? `&user_id=eq.${TASKFLOW_USER_ID}` : ''}`, { headers: H });
  if (!r.ok) throw new Error(`read failed ${r.status}: ${await r.text()}`);
  const rows = await r.json();
  if (rows.length !== 1) throw new Error(`expected exactly 1 taskflow_state row, got ${rows.length}; set TASKFLOW_USER_ID`);
  const { user_id, data: S, updated_at } = rows[0];
  S.projects ||= []; S.tasks ||= [];
  let p = S.projects.find(x => x.name.toLowerCase() === PROJECT.toLowerCase());
  if (!p) { p = { id: uid(), name: PROJECT, color: COLORS[S.projects.length % COLORS.length], stages: [], templateId: null, start: '' }; S.projects.push(p); }
  const stats = { added: 0, updated: 0, closed: 0, reopened: 0 };
  const seen = new Set();
  for (const i of issues) {
    seen.add(i.key);
    const pm = /^P([1-4])\b/i.exec(String(i.priority || ''));
    const pri = pm ? +pm[1] : (PRI[String(i.priority || '').toLowerCase()] || 4);
    const snap = { title: i.summary, due: i.due || '', priority: pri };
    const t = S.tasks.find(x => x.jiraKey === i.key);
    if (!t) {
      S.tasks.push({ id: uid(), title: i.summary, notes: i.url || '', projectId: p.id, stage: p.stages[0] || '', due: snap.due, priority: pri,
        labels: ['jira'], done: false, parentId: null, recur: '', created: Date.now(), jiraKey: i.key, jiraUrl: i.url || '', jiraSnap: snap });
      stats.added++; continue;
    }
    // Only overwrite a field if the user hasn't edited it locally since the last sync.
    const prev = t.jiraSnap || {}; let changed = false;
    for (const f of ['title', 'due', 'priority']) if (t[f] === prev[f] && t[f] !== snap[f]) { t[f] = snap[f]; changed = true; }
    t.jiraSnap = snap; t.jiraUrl = i.url || t.jiraUrl;
    if (t.done && t.jiraClosed) { t.done = false; t.completedAt = null; t.jiraClosed = false; stats.reopened++; changed = true; } // Jira reopened it
    if (changed) stats.updated++;
  }
  // Previously-synced tasks no longer unresolved/assigned in Jira -> done.
  for (const t of S.tasks) if (t.jiraKey && !seen.has(t.jiraKey) && !t.done) { t.done = true; t.completedAt = Date.now(); t.jiraClosed = true; stats.closed++; }
  console.log(JSON.stringify(stats));
  if (DRY_RUN) return true;
  const w = await fetch(`${url}?user_id=eq.${user_id}&updated_at=eq.${encodeURIComponent(updated_at)}`, {
    method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify({ data: S, updated_at: new Date().toISOString() }) });
  if (!w.ok) throw new Error(`write failed ${w.status}: ${await w.text()}`);
  return (await w.json()).length === 1; // 0 rows => row changed under us (optimistic lock)
}
for (let n = 0; n < 4; n++) if (await once()) process.exit(0); else console.error('row changed during sync, retrying');
throw new Error('gave up after concurrent-write retries');
