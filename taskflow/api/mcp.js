// TaskFlow capture connector: a minimal remote MCP server (Streamable HTTP, stateless).
// Lets a Claude chat add and refine tasks in your TaskFlow inbox without opening the app.
//
// Environment variables (set in Vercel, never in browser code):
//   SUPABASE_URL          your project URL
//   SUPABASE_SERVICE_KEY  service_role key (server-only secret)
//   TASKFLOW_USER_ID      your Supabase auth user id (Auth > Users)
//   MCP_KEY               long random secret; put it in the connector URL as ?key=...
const crypto = require('crypto');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const env = () => ({
  url: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
  key: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY,
  uid: process.env.TASKFLOW_USER_ID,
  secret: (process.env.MCP_KEY || '').trim(),
});

function authorized(req, secret) {
  if (!secret || secret.length < 20) return false;
  const q = new URL(req.url, 'http://x').searchParams.get('key');
  const h = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const given = (q || h || '').trim();
  const hash = (s) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(hash(given), hash(secret));
}

async function db(path, { method = 'GET', body } = {}) {
  const { url, key } = env();
  const r = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`Database error ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : [];
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function fields(a) {
  const o = {};
  if (a.text !== undefined) { const t = str(a.text, 500); if (!t) throw new Error('text cannot be empty'); o.text = t; }
  if (a.notes !== undefined) o.notes = str(a.notes, 5000);
  if (a.due !== undefined) {
    if (a.due === '' || a.due === null) o.due = null;
    else if (typeof a.due === 'string' && DATE.test(a.due) && !isNaN(Date.parse(a.due))) o.due = a.due;
    else throw new Error('due must be a date like 2026-12-31');
  }
  if (a.priority !== undefined) {
    const p = Number(a.priority);
    if (![1, 2, 3, 4].includes(p)) throw new Error('priority must be 1 (highest) to 4');
    o.priority = p;
  }
  if (a.project !== undefined) o.project = str(a.project, 100);
  if (a.labels !== undefined) {
    if (!Array.isArray(a.labels)) throw new Error('labels must be a list of strings');
    o.labels = a.labels.slice(0, 10).map((l) => str(String(l).replace(/^@/, ''), 40)).filter(Boolean);
  }
  return o;
}

const fmtCap = (r) =>
  `- ${r.id} | ${r.text}` +
  (r.notes ? ` — ${r.notes.slice(0, 160)}` : '') +
  (r.due ? ` | due ${r.due}` : '') +
  (r.priority && r.priority < 4 ? ` | P${r.priority}` : '') +
  (r.project ? ` | project: ${r.project}` : '') +
  (r.labels && r.labels.length ? ` | labels: ${r.labels.join(', ')}` : '') +
  (r.status === 'imported' ? ' | (already in app)' : '');

const props = {
  text: { type: 'string', description: 'Short task title (max 500 chars)' },
  notes: { type: 'string', description: 'Details, context or the fuller thought' },
  due: { type: 'string', description: 'Due date as YYYY-MM-DD' },
  priority: { type: 'integer', minimum: 1, maximum: 4, description: '1 = highest, 4 = none' },
  project: { type: 'string', description: 'Existing project/client name (see list_tasks); optional' },
  labels: { type: 'array', items: { type: 'string' }, description: 'Labels without the @' },
};
const TOOLS = [
  {
    name: 'capture_task',
    description: "Save a task or thought to the user's TaskFlow inbox. It appears in the app within about a minute, tagged 'captured', ready to flesh out later. Use whenever the user asks to capture, add, remember or log a task or idea. Only text is required; include notes, due, priority, project or labels only if the user gave them.",
    inputSchema: { type: 'object', properties: props, required: ['text'] },
  },
  {
    name: 'list_captures',
    description: "List captured items still waiting to be pulled into the app (or all recent ones with include_imported). Use to review or refine thoughts before they are imported.",
    inputSchema: { type: 'object', properties: { include_imported: { type: 'boolean', description: 'Also show items already imported into the app' } } },
  },
  {
    name: 'update_capture',
    description: "Refine a captured item that has not been imported yet: change its text, add notes, due date, priority, project or labels. Items already imported must be edited in the app.",
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Capture id from list_captures' }, ...props }, required: ['id'] },
  },
  {
    name: 'list_tasks',
    description: "Read-only view of the user's open TaskFlow tasks and the project/stage names, so new captures can use real project names and avoid duplicates.",
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Only tasks in this project' } } },
  },
];

async function callTool(name, a) {
  const { url, key, uid } = env();
  if (!url || !key || !UUID.test(uid || '')) throw new Error('Connector is not configured on the server.');
  a = a && typeof a === 'object' ? a : {};
  if (name === 'capture_task') {
    const f = fields(a);
    if (!f.text) throw new Error('text is required');
    const [row] = await db('taskflow_inbox', { method: 'POST', body: { user_id: uid, ...f } });
    return `Captured: "${row.text}" (id ${row.id}). It will show up in your TaskFlow Inbox shortly.`;
  }
  if (name === 'list_captures') {
    const st = a.include_imported ? '' : '&status=eq.new';
    const rows = await db(`taskflow_inbox?user_id=eq.${uid}${st}&order=created_at.desc&limit=50`);
    return rows.length ? rows.map(fmtCap).join('\n') : 'No captures.';
  }
  if (name === 'update_capture') {
    if (!UUID.test(a.id || '')) throw new Error('A valid capture id is required.');
    const f = fields(a);
    if (!Object.keys(f).length) throw new Error('Nothing to update.');
    const rows = await db(`taskflow_inbox?id=eq.${a.id}&user_id=eq.${uid}&status=eq.new`, {
      method: 'PATCH',
      body: { ...f, updated_at: new Date().toISOString() },
    });
    if (!rows.length) throw new Error('No pending capture with that id. It may already be in the app; edit it there.');
    return 'Updated:\n' + fmtCap(rows[0]);
  }
  if (name === 'list_tasks') {
    const rows = await db(`taskflow_state?user_id=eq.${uid}&select=data`);
    const d = (rows[0] && rows[0].data) || {};
    const projects = d.projects || [];
    const pn = (id) => (projects.find((p) => p.id === id) || {}).name || '';
    let tasks = (d.tasks || []).filter((t) => !t.done && !t.parentId);
    if (a.project) tasks = tasks.filter((t) => pn(t.projectId).toLowerCase() === String(a.project).toLowerCase());
    tasks.sort((x, y) => (x.due || '9') < (y.due || '9') ? -1 : (x.due || '9') > (y.due || '9') ? 1 : x.priority - y.priority);
    const head = 'Projects: ' + (projects.length ? projects.map((p) => `${p.name} [${(p.stages || []).join(' > ')}]`).join('; ') : 'none');
    const lines = tasks.slice(0, 100).map((t) =>
      `- ${t.title}` + (pn(t.projectId) ? ` | ${pn(t.projectId)}${t.stage ? ' / ' + t.stage : ''}` : ' | Inbox') +
      (t.due ? ` | due ${t.due}` : '') + (t.priority < 4 ? ` | P${t.priority}` : '') + (t.status === 'doing' ? ' | in progress' : ''));
    return head + `\n${tasks.length} open task(s)` + (tasks.length > 100 ? ' (showing 100)' : '') + ':\n' + (lines.join('\n') || '(none)');
  }
  throw new Error('Unknown tool: ' + name);
}

const rpcErr = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
async function handle(m) {
  if (!m || typeof m !== 'object' || m.id === undefined) return null; // notifications get no reply
  switch (m.method) {
    case 'initialize':
      return { jsonrpc: '2.0', id: m.id, result: {
        protocolVersion: (m.params && m.params.protocolVersion) || '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'taskflow-capture', version: '1.0.0' },
        instructions: "Captures tasks and thoughts into the user's TaskFlow inbox. Prefer capture_task for any 'add/remember this' request; call list_tasks first if a project name is needed.",
      } };
    case 'ping':
      return { jsonrpc: '2.0', id: m.id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id: m.id, result: { tools: TOOLS } };
    case 'tools/call': {
      const p = m.params || {};
      try {
        const text = await callTool(p.name, p.arguments);
        return { jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text }] } };
      } catch (e) {
        return { jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'Error: ' + e.message }], isError: true } };
      }
    }
    default:
      return rpcErr(m.id, -32601, 'Method not found');
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!authorized(req, env().secret)) { res.statusCode = 401; return res.end('Unauthorized'); }
  if (req.method !== 'POST') { res.statusCode = 405; res.setHeader('Allow', 'POST'); return res.end(); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body) { res.statusCode = 400; res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(rpcErr(null, -32700, 'Parse error'))); }
  const msgs = Array.isArray(body) ? body : [body];
  const out = [];
  for (const m of msgs) { const r = await handle(m); if (r) out.push(r); }
  if (!out.length) { res.statusCode = 202; return res.end(); }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(Array.isArray(body) ? out : out[0]));
};
