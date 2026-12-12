const store = (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) ? {
  get: k => chrome.storage.local.get(k).then(r => r[k]),
  set: (k, v) => chrome.storage.local.set({ [k]: v }),
  del: k => chrome.storage.local.remove(k)
} : {
  get: async k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set: async (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del: async k => { try { localStorage.removeItem(k); } catch (e) {} }
};
// drafts
const temp = (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session) ? {
  get: k => chrome.storage.session.get(k).then(r => r[k]),
  set: (k, v) => chrome.storage.session.set({ [k]: v }),
  del: k => chrome.storage.session.remove(k)
} : {
  get: async k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
  set: async (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} },
  del: async k => { try { sessionStorage.removeItem(k); } catch (e) {} }
};
const cfg = async () => (await store.get('cfg')) || {};

async function signIn(url, key, email, pw, signup) {
  url = url.trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/, ''); key = key.trim();
  const path = signup ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password';
  const r = await fetch(url + path, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.msg || j.error_description || j.message || 'Request failed');
  const u = j.user || j;
  if (signup && !j.access_token && Array.isArray(u.identities) && !u.identities.length) throw new Error('An account with this email already exists. Sign in instead.');
  if (!j.access_token) throw new Error('Account created. Confirm via the email we sent, then sign in.');
  await store.set('cfg', { url, key, s: { at: j.access_token, rt: j.refresh_token, exp: Date.now() + j.expires_in * 1000 } });
  await store.del('draft'); await temp.del('pw');
}
async function signOut() { const c = await cfg(); await store.set('cfg', { url: c.url, key: c.key }); }

async function session() {
  const c = await cfg();
  if (!c.s) throw new Error('Not signed in');
  if (Date.now() < c.s.exp - 60000) return c;
  const r = await fetch(c.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: c.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: c.s.rt }) });
  const j = await r.json();
  if (!r.ok) { await signOut(); throw new Error('Session expired. Sign in again.'); }
  c.s = { at: j.access_token, rt: j.refresh_token, exp: Date.now() + j.expires_in * 1000 };
  await store.set('cfg', c);
  return c;
}
async function api(path, opt = {}) {
  const c = await session();
  const r = await fetch(c.url + '/rest/v1/' + path, { ...opt, headers: { apikey: c.key, Authorization: 'Bearer ' + c.s.at, 'Content-Type': 'application/json', ...(opt.headers || {}) } });
  if (!r.ok) throw new Error((await r.text()).slice(0, 200));
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
// paging
async function fetchAll(query) {
  const out = [];
  for (;;) {
    const page = await api(query + '&limit=1000&offset=' + out.length);
    if (!page.length) return out;
    out.push(...page);
  }
}
const listAll = () => fetchAll('bookmarks?select=*&order=created_at.desc,id');
// no overwrite
const saveMany = rows => api('bookmarks?on_conflict=user_id,url,folder', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(rows.map(r => ({ folder: '', ...r }))) });
// labels
const listLabels = async () => { try { return await fetchAll('labels?select=*&order=id'); } catch (e) { return null; } };
const addLabels = (kind, names) => api('labels?on_conflict=user_id,kind,name', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(names.map(name => ({ kind, name }))) });
const delLabelIds = ids => api('labels?id=in.(' + ids.join(',') + ')', { method: 'DELETE' });
const labelFolders = ls => (ls || []).filter(l => l.kind === 'folder').map(l => ({ folder: l.name }));
const niceErr = e => {
  const m = (e && e.message) || String(e);
  if (/23505/.test(m)) return 'That page is already saved in that folder.';
  if (/42P10|ON CONFLICT/i.test(m)) return 'The database needs a quick update: re-run supabase.sql in the Supabase SQL Editor (see README).';
  return m;
};
const patch = (id, b) => api('bookmarks?id=eq.' + id, { method: 'PATCH', body: JSON.stringify(b) });
const remove = id => api('bookmarks?id=eq.' + id, { method: 'DELETE' });
const normFolder = s => (s || '').split('/').map(x => x.trim()).filter(Boolean).join('/');
const parseTags = s => [...new Set((s || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean))];

// ui
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tagHue = t => { let h = 7; for (const c of String(t)) h = (h * 33 + c.charCodeAt(0) * 17) % 360; return h; };
const topTags = (all, labels) => { const m = {}; all.forEach(b => (b.tags || []).forEach(t => m[t] = (m[t] || 0) + 1)); (labels || []).forEach(l => { if (l.kind === 'tag' && !(l.name in m)) m[l.name] = 0; }); return Object.keys(m).sort((a, b) => m[b] - m[a] || a.localeCompare(b)); };
function folderPaths(all) {
  const set = new Set();
  all.forEach(b => { const p = (b.folder || '').split('/').filter(Boolean); p.forEach((_, i) => set.add(p.slice(0, i + 1).join('/'))); });
  const k = p => p.split('/').map(x => x.toLowerCase()).join('\u0001');
  return [...set].sort((a, b) => (k(a) < k(b) ? -1 : 1));
}
const folderLabel = p => { const d = p.split('/').length - 1; return '   '.repeat(d) + (d ? '↳ ' : '') + '📁 ' + p.split('/').pop(); };

// folders
function folderPicker(host, paths, value, opts) {
  value = normFolder(value);
  if (value && !paths.includes(value)) paths = folderPaths([{ folder: value }, ...paths.map(folder => ({ folder }))]);
  host.innerHTML = '';
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const addOpt = (sel, v, label) => { const o = make('option'); o.value = v; o.textContent = label; sel.appendChild(o); };
  const sel = make('select');
  addOpt(sel, '', '📂 No folder');
  paths.forEach(p => addOpt(sel, p, folderLabel(p)));
  sel.value = value;
  const open = make('button', 'sec'); open.type = 'button';
  const top = make('div', 'row fp-top'); top.append(sel, open);
  const newBox = make('div', 'nf'); newBox.hidden = true;
  const parent = make('select');
  addOpt(parent, '', 'Top level (not inside a folder)');
  paths.forEach(p => addOpt(parent, p, folderLabel(p)));
  const name = make('input'); name.placeholder = 'Name of the new folder';
  const preview = make('div', 'm');
  const cancel = make('button', 'sec', 'Cancel new folder'); cancel.type = 'button';
  newBox.append(make('div', 'm', 'Create it inside'), parent, name, preview, cancel);
  host.append(top, newBox);
  const newPath = () => { const n = name.value.replace(/\//g, ' ').trim(); return n ? normFolder((parent.value ? parent.value + '/' : '') + n) : ''; };
  const draw = () => {
    open.textContent = sel.value ? '＋ New subfolder' : '＋ New folder';
    top.hidden = !newBox.hidden;
    preview.textContent = newPath() ? 'Will save in: 📁 ' + newPath().split('/').join(' › ') : 'Type a name for the new folder.';
  };
  const show = () => { newBox.hidden = false; parent.value = sel.value; draw(); };
  open.onclick = () => { show(); name.focus(); };
  cancel.onclick = () => { newBox.hidden = true; name.value = ''; draw(); };
  sel.onchange = parent.onchange = name.oninput = draw;
  if (opts && opts.newName) { name.value = opts.newName; show(); } else draw();
  return { get: () => (!newBox.hidden && newPath()) || sel.value };
}

// tags
function tagPicker(host, suggestions, value) {
  let tags = [...(value || [])];
  host.innerHTML = '';
  const box = document.createElement('div'); box.className = 'tp-box';
  const chips = document.createElement('span');
  const inp = document.createElement('input'); inp.className = 'tp-in'; inp.placeholder = 'Type a tag, press Enter';
  const sg = document.createElement('div'); sg.className = 'tp-sugg';
  box.append(chips, inp); host.append(box, sg);
  const add = raw => parseTags(raw).forEach(t => { if (!tags.includes(t)) tags.push(t); });
  const draw = () => {
    chips.innerHTML = tags.map(t => `<span class="chip" style="--h:${tagHue(t)}">#${esc(t)} <b data-x="${esc(t)}" title="Remove">×</b></span>`).join('');
    const left = suggestions.filter(t => !tags.includes(t)).slice(0, 24);
    sg.innerHTML = left.length ? '<div class="m">Your tags</div>' + left.map(t => `<span class="chip" data-add="${esc(t)}" style="--h:${tagHue(t)}">+ ${esc(t)}</span>`).join('') : '';
  };
  host.addEventListener('click', e => {
    const x = e.target.closest('[data-x]'), a = e.target.closest('[data-add]');
    if (x) tags = tags.filter(t => t !== x.dataset.x); else if (a) add(a.dataset.add); else { inp.focus(); return; }
    draw();
  });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(inp.value); inp.value = ''; draw(); }
    else if (e.key === 'Backspace' && !inp.value && tags.length) { tags.pop(); draw(); }
  });
  draw();
  return { get() { add(inp.value); inp.value = ''; draw(); return tags.slice(); } };
}

async function authForm(el, done) {
  const saved = await cfg(), draft = (await store.get('draft')) || {}, pw = (await temp.get('pw')) || '';
  const inPopup = typeof chrome !== 'undefined' && chrome.tabs && /popup\.html$/.test(location.pathname);
  el.innerHTML = '<h3 style="margin:0 0 6px">Sign in to Stash</h3><p class="m">Use the Supabase project from the README.</p>' +
    '<input id="au" placeholder="Supabase URL (https://xxxx.supabase.co)"><input id="ak" placeholder="Supabase anon public key">' +
    '<input id="ae" type="email" placeholder="Email"><input id="ap" type="password" placeholder="Password">' +
    '<div class="row"><button id="ai">Sign in</button><button id="as" class="sec">Create account</button></div><p id="am" class="m"></p>' +
    (inPopup ? '<p class="m">Popup closes when you click away. <a href="#" id="at">Open this in a full tab</a> to copy keys from Supabase without losing anything.</p>' : '');
  const fields = { url: el.querySelector('#au'), key: el.querySelector('#ak'), email: el.querySelector('#ae'), pw: el.querySelector('#ap') };
  fields.url.value = draft.url || saved.url || ''; fields.key.value = draft.key || saved.key || ''; fields.email.value = draft.email || ''; fields.pw.value = pw;
  const save = () => { store.set('draft', { url: fields.url.value, key: fields.key.value, email: fields.email.value }); temp.set('pw', fields.pw.value); };
  Object.values(fields).forEach(i => i.addEventListener('input', save));
  if (inPopup) el.querySelector('#at').onclick = ev => { ev.preventDefault(); save(); chrome.tabs.create({ url: chrome.runtime.getURL('library.html') }); window.close(); };
  const go = async up => {
    const m = el.querySelector('#am');
    m.textContent = 'Working…';
    try { await signIn(fields.url.value, fields.key.value, fields.email.value, fields.pw.value, up); done(); } catch (e) { m.textContent = e.message; }
  };
  el.querySelector('#ai').onclick = () => go(false);
  el.querySelector('#as').onclick = () => go(true);
}
