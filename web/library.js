let all = [], labels = [], labelsOk = true, urlMap = new Map();
let filters = { folder: null, tags: [], q: '', view: null, sort: 'new' };
let editing = null, copying = false, editPickers = null, sel = new Set(), bulk = null, tagging = null, bulkTags = null, bulkFolder = null, rowTags = null, closed = new Set(), menu = null, dragging = null;
const status = new Map();
const $ = s => document.querySelector(s);
const host = u => { try { return new URL(u).hostname; } catch (e) { return ''; } };
const count = arr => arr.reduce((m, x) => (m[x] = (m[x] || 0) + 1, m), {});
const fpaths = () => folderPaths(all.concat(labelFolders(labels)));
const tagNames = () => topTags(all, labels);
const askName = msg => (prompt(msg) || '').replace(/\//g, ' ').trim();
const inChunks = async (items, fn, n = 5) => { for (let i = 0; i < items.length; i += n) await Promise.all(items.slice(i, i + n).map(fn)); };
const needLabels = () => { if (!labelsOk) throw new Error('Empty tags and folders need a quick database update: re-run supabase.sql in the Supabase SQL Editor (see README).'); };
const reloadLabels = async () => { const l = await listLabels(); labelsOk = l !== null; labels = l || []; };

async function init() {
  const c = await cfg();
  if (!c.s) { $('#app').hidden = true; $('#auth').hidden = false; authForm($('#auth'), init); return; }
  $('#auth').hidden = true; $('#app').hidden = false; await load();
}
async function load() {
  try { all = await listAll(); } catch (e) { alert(niceErr(e)); return; }
  await reloadLabels(); render();
}

// filters
function visible() {
  const words = filters.q.toLowerCase().split(/\s+/).filter(Boolean), urlCounts = count(all.map(b => b.url));
  const T = b => (b.title || b.url || '').toLowerCase(), D = b => host(b.url);
  const by = {
    new: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
    old: (a, b) => String(a.created_at).localeCompare(String(b.created_at)),
    az: (a, b) => T(a).localeCompare(T(b)), za: (a, b) => T(b).localeCompare(T(a)),
    site: (a, b) => D(a).localeCompare(D(b)) || T(a).localeCompare(T(b))
  }[filters.sort];
  return all.filter(b => {
    if (filters.view === 'dups' && urlCounts[b.url] < 2) return false;
    if (filters.view === 'broken' && status.get(b.url) !== 'dead') return false;
    if (filters.folder === '' && b.folder) return false;
    if (filters.folder && b.folder !== filters.folder && !(b.folder || '').startsWith(filters.folder + '/')) return false;
    if (filters.tags.length && !filters.tags.every(t => (b.tags || []).includes(t))) return false;
    const hay = [b.title, b.url, b.notes, b.folder, (b.tags || []).join(' ')].join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  }).sort(by);
}

// sidebar
function tree() {
  const root = { children: {} };
  const walk = (path, inc) => {
    let n = root, p = '';
    path.split('/').forEach(part => { p = p ? p + '/' + part : part; n = n.children[part] = n.children[part] || { name: part, path: p, children: {}, n: 0 }; if (inc) n.n++; });
  };
  all.forEach(b => b.folder && walk(b.folder, true));
  labels.filter(l => l.kind === 'folder').forEach(l => walk(l.name, false));
  return root;
}
const treeHtml = (node, depth) => Object.values(node.children).sort((a, b) => a.name.localeCompare(b.name)).map(c => {
  const has = Object.keys(c.children).length, open = !closed.has(c.path);
  return `<div class="frow" draggable="true" data-fdrag="${esc(c.path)}" style="padding-left:${depth * 14}px"><span class="tg" ${has ? 'data-toggle="' + esc(c.path) + '"' : ''}>${has ? (open ? '▾' : '▸') : ''}</span><button class="${filters.folder === c.path ? 'on' : ''}" data-folder="${esc(c.path)}"><span>📁 ${esc(c.name)}</span><span class="m">${c.n}</span></button><span class="dots" data-fmenu="${esc(c.path)}" title="Add subfolder, rename, delete">⋯</span></div>` + (has && open ? treeHtml(c, depth + 1) : '');
}).join('');

function render() {
  urlMap = new Map(); all.forEach(b => { if (!urlMap.has(b.url)) urlMap.set(b.url, []); urlMap.get(b.url).push(b); });
  const tagCounts = count(all.flatMap(b => b.tags || [])), urlCounts = count(all.map(b => b.url));
  const dupCount = all.filter(b => urlCounts[b.url] > 1).length, brokenCount = all.filter(b => status.get(b.url) === 'dead').length;
  const btn = (label, n, on, attr) => `<button class="${on ? 'on' : ''}" ${attr}><span>${esc(label)}</span><span class="m">${n}</span></button>`;
  $('#side').innerHTML = btn('All', all.length, !filters.view && filters.folder === null && !filters.tags.length, 'data-all="1"') +
    (dupCount ? btn('⧉ Saved in several places', dupCount, filters.view === 'dups', 'data-view="dups"') : '') +
    (brokenCount ? btn('⚠ Broken links', brokenCount, filters.view === 'broken', 'data-view="broken"') : '') +
    '<h4>Folders <span class="plus" data-newfolder="1" title="New folder">＋</span></h4>' + treeHtml(tree(), 0) +
    btn('Unfiled', all.filter(b => !b.folder).length, filters.folder === '', 'data-folder="" data-dropunfiled="1"') +
    '<h4>Tags <span class="plus" data-newtag="1" title="New tag">＋</span></h4><div style="padding:0 10px">' +
    tagNames().map(t => `<span class="chip" data-tag="${esc(t)}" style="--h:${tagHue(t)};${filters.tags.includes(t) ? 'outline:2px solid var(--a)' : ''}">#${esc(t)} ${tagCounts[t] || 0} <b class="tx" data-deltag="${esc(t)}" title="Delete this tag">×</b></span>`).join('') +
    '</div><p class="m" style="padding:6px 10px">Click tags to combine them. Right-click a tag or folder to rename. Drag bookmarks onto them.</p>';

  const items = visible();
  sel = new Set([...sel].filter(id => all.some(b => b.id === id)));
  const bar = sel.size ? `<div class="add bulk"><div class="row" style="flex-wrap:wrap"><b>${sel.size} selected</b><button class="sec" data-bulk="tag">+ Tag</button><button class="sec" data-bulk="folder">Move to folder</button><button class="sec" data-bulk="del">Delete</button><button class="sec" data-selall="1">Select all shown</button><button class="sec" data-selclear="1">Clear</button></div>${bulk === 'tag' || bulk === 'folder' ? '<div id="bkp"></div><button data-bulkok="1">Apply to ' + sel.size + '</button>' : ''}</div>` : '';
  const head = `<div class="m" style="margin:0 0 8px">${items.length} of ${all.length} bookmarks${filters.tags.length ? ' with ' + filters.tags.map(t => '#' + esc(t)).join(' + ') : ''}</div>`;
  $('#list').innerHTML = bar + head + (items.length ? items.map(b => editing === b.id ? editRow(b) : row(b)).join('') : '<p class="m">Nothing found.</p>');
  bulkTags = bulkFolder = rowTags = editPickers = null;
  if (bulk === 'tag' && $('#bkp')) bulkTags = tagPicker($('#bkp'), tagNames(), []);
  if (bulk === 'folder' && $('#bkp')) bulkFolder = folderPicker($('#bkp'), fpaths(), '');
  const tagged = tagging && all.find(x => x.id === tagging);
  if (tagged && $('#rtp')) rowTags = tagPicker($('#rtp'), tagNames(), tagged.tags || []);
  const edited = editing && all.find(x => x.id === editing);
  if (edited && $('#efp')) editPickers = { folder: folderPicker($('#efp'), fpaths(), edited.folder || ''), tags: tagPicker($('#etp'), tagNames(), edited.tags || []) };
}

const row = b => {
  const others = (urlMap.get(b.url) || []).filter(x => x.id !== b.id), st = status.get(b.url);
  return `<div class="item"><div class="acts"><button class="sec" data-copy="${b.id}" title="Save this page again under another folder or name">Copy</button><button class="sec" data-edit="${b.id}">Edit</button><button class="sec" data-del="${b.id}">Delete</button></div>
  <span class="grip" draggable="true" data-bdrag="${b.id}" title="Drag onto a folder or tag">⠿</span><input type="checkbox" class="ck" data-sel="${b.id}" ${sel.has(b.id) ? 'checked' : ''} title="Select">
  <img src="https://www.google.com/s2/favicons?domain=${esc(host(b.url))}&sz=32" alt=""><a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.title || b.url)}</a>${st === 'dead' ? ' <span class="chip bad">⚠ broken</span>' : st === 'unsure' ? ' <span class="chip add" title="The site blocked the check or returned an error">? unsure</span>' : ''}
  <div class="m">${esc(host(b.url))}${b.folder ? ' · 📁 ' + esc(b.folder) : ''} · ${new Date(b.created_at).toLocaleDateString()}${others.length ? ' · also in ' + others.map(o => '📁 ' + esc(o.folder || 'Unfiled')).join(', ') : ''}</div>
  ${b.notes ? '<div>' + esc(b.notes) + '</div>' : ''}${(b.tags || []).map(t => `<span class="chip" data-tag="${esc(t)}" style="--h:${tagHue(t)}">#${esc(t)}</span>`).join('')}${tagging === b.id ? '<div id="rtp"></div><div class="row"><button data-tagok="' + b.id + '">Done</button><button class="sec" data-cancel="1">Cancel</button></div>' : '<span class="chip add" data-tagadd="' + b.id + '">+ tag</span>'}</div>`;
};
const editRow = b => `<div class="item">${copying ? '<div class="m">New copy of this page. Choose another folder and/or change the name.</div>' : ''}<input id="et" value="${esc(b.title)}"><div id="efp"></div><div id="etp"></div><textarea id="en" rows="2">${esc(b.notes)}</textarea>
  <div class="row"><button data-ok="${b.id}">${copying ? 'Save copy' : 'Save'}</button><button class="sec" data-cancel="1">Cancel</button></div></div>`;

// moves
function collisions(moves) {
  const moving = new Set(moves.map(([b]) => b.id)), seen = new Set(all.filter(b => !moving.has(b.id)).map(b => b.url + '\u0000' + (b.folder || '')));
  for (const [b, f] of moves) {
    const k = b.url + '\u0000' + f;
    if (seen.has(k)) return '"' + (b.title || b.url) + '" is already in ' + (f || 'Unfiled') + '. Nothing was moved.';
    seen.add(k);
  }
  return '';
}
function updateLocal(changes, key) {
  const byId = new Map(changes);
  all = all.map(b => byId.has(b.id) ? { ...b, [key]: byId.get(b.id) } : b);
}
async function applyMoves(moves) {
  moves = moves.filter(([b, f]) => (b.folder || '') !== f); if (!moves.length) return;
  const clash = collisions(moves); if (clash) throw new Error(clash);
  await inChunks(moves, ([b, f]) => patch(b.id, { folder: f }));
  updateLocal(moves.map(([b, f]) => [b.id, f]), 'folder');
}
async function applyFolderMap(fn) {
  await applyMoves(all.map(b => [b, fn(b.folder || '')]));
  if (!labelsOk) return;
  const old = labels.filter(l => l.kind === 'folder' && fn(l.name) !== l.name); if (!old.length) return;
  const add = [...new Set(old.map(l => fn(l.name)).filter(Boolean))];
  if (add.length) await addLabels('folder', add);
  await delLabelIds(old.map(l => l.id)); await reloadLabels();
}
async function applyTagMap(fn) {
  const changes = [];
  all.forEach(b => { const t = b.tags || [], n = [...new Set(t.map(fn).filter(Boolean))]; if (n.join('\u0000') !== t.join('\u0000')) changes.push([b.id, n]); });
  await inChunks(changes, ([id, tags]) => patch(id, { tags }));
  updateLocal(changes, 'tags');
  if (labelsOk) {
    const old = labels.filter(l => l.kind === 'tag' && fn(l.name) !== l.name);
    if (old.length) { const add = [...new Set(old.map(l => fn(l.name)).filter(Boolean))]; if (add.length) await addLabels('tag', add); await delLabelIds(old.map(l => l.id)); await reloadLabels(); }
  }
  filters.tags = [...new Set(filters.tags.map(fn).filter(Boolean))];
}
async function addTagTo(ids, tags) {
  const byId = Object.fromEntries(all.map(b => [b.id, b])), changes = ids.map(id => [id, [...new Set([...(byId[id].tags || []), ...tags])]]);
  await inChunks(changes, ([id, t]) => patch(id, { tags: t }));
  updateLocal(changes, 'tags');
}
async function delTag(t) {
  const n = all.filter(b => (b.tags || []).includes(t)).length;
  if (!confirm('Delete the tag #' + t + '? It will be removed from ' + n + ' bookmark' + (n === 1 ? '' : 's') + '. The bookmarks themselves stay.')) return;
  await applyTagMap(x => x === t ? null : x);
}

// menus
const tagMenu = t => [
  ['Rename / merge…', async () => {
    const n = parseTags(prompt('Rename tag #' + t + ' to (use an existing tag name to merge into it):', t) || '')[0];
    if (!n || n === t) return;
    if (tagNames().includes(n) && !confirm('#' + n + ' already exists. Merge #' + t + ' into it?')) return;
    await applyTagMap(x => x === t ? n : x);
  }],
  ['Delete tag', () => delTag(t), true]
];
const folderMenu = p => {
  const nm = p.split('/').pop(), parent = p.split('/').slice(0, -1).join('/');
  return [
    ['New subfolder…', async () => { needLabels(); const n = askName('New folder inside "' + nm + '":'); if (!n) return; await addLabels('folder', [p + '/' + n]); await reloadLabels(); closed.delete(p); }],
    ['Rename…', async () => {
      const n = askName('Rename folder "' + nm + '" to:'); if (!n || n === nm) return;
      const neu = parent ? parent + '/' + n : n;
      await applyFolderMap(x => x === p || x.startsWith(p + '/') ? neu + x.slice(p.length) : x);
      if (filters.folder === p) filters.folder = neu;
    }],
    ['Delete folder (contents move up)', async () => {
      const nb = all.filter(b => b.folder === p || (b.folder || '').startsWith(p + '/')).length;
      if (!confirm('Delete the folder "' + nm + '"? Its ' + nb + ' bookmark' + (nb === 1 ? '' : 's') + ' and any subfolders move up to ' + (parent || 'Unfiled') + '. No bookmarks are deleted.')) return;
      await applyFolderMap(x => x === p ? parent : x.startsWith(p + '/') ? (parent ? parent + '/' : '') + x.slice(p.length + 1) : x);
      if (filters.folder && (filters.folder === p || filters.folder.startsWith(p + '/'))) filters.folder = null;
    }, true]
  ];
};
function closeMenu() { if (menu) { menu.remove(); menu = null; } }
function showMenu(e, items) {
  closeMenu(); menu = document.createElement('div'); menu.className = 'ctx';
  menu.style.left = Math.min(e.clientX, innerWidth - 220) + 'px'; menu.style.top = Math.min(e.clientY, innerHeight - 130) + 'px';
  items.forEach(([label, fn, danger]) => {
    const b = document.createElement('button'); b.textContent = label; if (danger) b.className = 'danger';
    b.onclick = async () => { closeMenu(); try { await fn(); render(); } catch (err) { alert(niceErr(err)); load(); } };
    menu.appendChild(b);
  });
  document.body.appendChild(menu);
}
document.addEventListener('click', e => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
document.addEventListener('contextmenu', e => {
  const c = e.target.closest('.side .chip[data-tag]'), f = e.target.closest('.side [data-fdrag]');
  if (c) { e.preventDefault(); showMenu(e, tagMenu(c.dataset.tag)); }
  else if (f) { e.preventDefault(); showMenu(e, folderMenu(f.dataset.fdrag)); }
});

// dnd
const dropTarget = e => e.target.closest && e.target.closest('.side [data-fdrag],.side [data-dropunfiled],.side .chip[data-tag]');
const clearDrop = () => document.querySelectorAll('.dropon').forEach(x => x.classList.remove('dropon'));
document.addEventListener('dragstart', e => {
  const b = e.target.closest && e.target.closest('[data-bdrag]'), f = e.target.closest && e.target.closest('[data-fdrag]');
  if (b) { const id = b.dataset.bdrag; dragging = { t: 'b', ids: sel.has(id) ? [...sel] : [id] }; const r = b.closest('.item'); if (r) e.dataTransfer.setDragImage(r, 20, 10); }
  else if (f) dragging = { t: 'f', path: f.dataset.fdrag };
  else return;
  e.dataTransfer.setData('text/plain', 'stash'); e.dataTransfer.effectAllowed = 'move';
});
document.addEventListener('dragover', e => {
  if (!dragging) return;
  const t = dropTarget(e); if (!t) return;
  if (dragging.t === 'f' && t.hasAttribute('data-tag')) return;
  e.preventDefault(); clearDrop(); t.classList.add('dropon');
});
document.addEventListener('dragend', () => { dragging = null; clearDrop(); });
document.addEventListener('drop', async e => {
  const t = dropTarget(e); if (!t || !dragging) return;
  e.preventDefault(); clearDrop(); const d = dragging; dragging = null;
  try {
    const kind = t.hasAttribute('data-tag') ? 'tag' : t.hasAttribute('data-fdrag') ? 'folder' : 'unfiled';
    if (d.t === 'b') {
      if (kind === 'tag') await addTagTo(d.ids, [t.dataset.tag]);
      else { const f = kind === 'folder' ? t.dataset.fdrag : '', byId = Object.fromEntries(all.map(b => [b.id, b])); await applyMoves(d.ids.map(id => [byId[id], f])); }
    } else {
      if (kind === 'tag') return;
      const src = d.path, dest = kind === 'folder' ? t.dataset.fdrag : '';
      if (dest === src || dest.startsWith(src + '/')) return;
      const neu = (dest ? dest + '/' : '') + src.split('/').pop();
      if (neu === src) return;
      await applyFolderMap(x => x === src || x.startsWith(src + '/') ? neu + x.slice(src.length) : x);
    }
    render();
  } catch (err) { alert(niceErr(err)); load(); }
});

// clicks
document.addEventListener('click', async e => {
  const d = e.target.closest('[data-fmenu],[data-newfolder],[data-newtag],[data-view],[data-copy],[data-sel],[data-selall],[data-selclear],[data-tagadd],[data-tagok],[data-bulk],[data-bulkok],[data-deltag],[data-all],[data-toggle],[data-folder],[data-tag],[data-edit],[data-del],[data-ok],[data-cancel]'); if (!d) return;
  const ds = d.dataset;
  try {
    if ('fmenu' in ds) { showMenu(e, folderMenu(ds.fmenu)); return; }
    else if ('newfolder' in ds) {
      needLabels(); const n = askName('New folder name' + (filters.folder ? ' (inside ' + filters.folder + ')' : '') + ':'); if (!n) return;
      await addLabels('folder', [filters.folder ? filters.folder + '/' + n : n]); await reloadLabels();
    }
    else if ('newtag' in ds) { needLabels(); const ts = parseTags(prompt('New tag name:') || ''); if (!ts.length) return; await addLabels('tag', ts); await reloadLabels(); }
    else if ('view' in ds) { filters.view = filters.view === ds.view ? null : ds.view; filters.folder = null; filters.tags = []; }
    else if ('copy' in ds) { editing = ds.copy; copying = true; tagging = null; }
    else if ('deltag' in ds) await delTag(ds.deltag);
    else if ('all' in ds) { filters.folder = null; filters.tags = []; filters.view = null; }
    else if ('toggle' in ds) { closed.has(ds.toggle) ? closed.delete(ds.toggle) : closed.add(ds.toggle); }
    else if ('folder' in ds) { filters.folder = ds.folder; filters.view = null; }
    else if ('tag' in ds) filters.tags = filters.tags.includes(ds.tag) ? filters.tags.filter(x => x !== ds.tag) : [...filters.tags, ds.tag];
    else if ('sel' in ds) { sel.has(ds.sel) ? sel.delete(ds.sel) : sel.add(ds.sel); }
    else if ('selall' in ds) visible().forEach(b => sel.add(b.id));
    else if ('selclear' in ds) { sel.clear(); bulk = null; }
    else if ('tagadd' in ds) { tagging = ds.tagadd; editing = null; copying = false; }
    else if ('tagok' in ds) { const tags = rowTags.get(); await patch(ds.tagok, { tags }); updateLocal([[ds.tagok, tags]], 'tags'); tagging = null; }
    else if ('bulk' in ds) {
      if (ds.bulk === 'del') {
        if (!confirm('Delete ' + sel.size + ' bookmark' + (sel.size === 1 ? '' : 's') + '? This cannot be undone.')) return;
        const ids = [...sel]; await inChunks(ids, remove);
        all = all.filter(b => !sel.has(b.id)); sel.clear(); bulk = null;
      } else bulk = bulk === ds.bulk ? null : ds.bulk;
    }
    else if ('bulkok' in ds) {
      const ids = [...sel];
      if (bulk === 'tag') { const add = bulkTags.get(); if (!add.length) return; await addTagTo(ids, add); }
      else { const f = bulkFolder.get(), byId = Object.fromEntries(all.map(b => [b.id, b])); await applyMoves(ids.map(id => [byId[id], f])); }
      bulk = null; sel.clear();
    }
    else if ('edit' in ds) { editing = ds.edit; copying = false; tagging = null; }
    else if ('cancel' in ds) { editing = null; copying = false; tagging = null; }
    else if ('del' in ds) { if (!confirm('Delete this bookmark?')) return; await remove(ds.del); all = all.filter(b => b.id !== ds.del); sel.delete(ds.del); }
    else if ('ok' in ds) {
      const b = all.find(x => x.id === ds.ok), body = { title: $('#et').value.trim(), folder: editPickers.folder.get(), tags: editPickers.tags.get(), notes: $('#en').value.trim() };
      if (copying) {
        if (all.some(x => x.url === b.url && (x.folder || '') === body.folder)) throw new Error('This page is already saved in ' + (body.folder || 'Unfiled') + '. Choose a different folder.');
        if (!(await saveMany([{ url: b.url, ...body }])).length) throw new Error('This page is already saved in ' + (body.folder || 'Unfiled') + '. Choose a different folder.');
        editing = null; copying = false; await load(); return;
      }
      if (body.folder !== (b.folder || '')) { const clash = collisions([[b, body.folder]]); if (clash) throw new Error(clash); }
      await patch(ds.ok, body); all = all.map(x => x.id === ds.ok ? { ...x, ...body } : x); editing = null;
    }
    render();
  } catch (err) { alert(niceErr(err)); load(); }
});

// topbar
$('#q').oninput = e => { filters.q = e.target.value; render(); };
$('#sort').onchange = e => { filters.sort = e.target.value; render(); };
$('#out').onclick = async () => { if (!confirm('Are you sure you want to sign out?')) return; await signOut(); init(); };
$('#plus').onclick = () => {
  $('#addbox').innerHTML = '<div class="add"><input id="au2" placeholder="URL"><input id="at2" placeholder="Title (optional)"><div id="afp"></div><div id="atp"></div><div class="row"><button id="ad">Add</button><button id="ac" class="sec">Cancel</button></div></div>';
  const pf = folderPicker($('#afp'), fpaths(), filters.folder || ''), pt = tagPicker($('#atp'), tagNames(), filters.tags);
  $('#ac').onclick = () => $('#addbox').innerHTML = '';
  $('#ad').onclick = async () => {
    let u = $('#au2').value.trim(); if (!u) return; if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    try {
      const folder = pf.get();
      if (!(await saveMany([{ url: u, title: $('#at2').value.trim() || u, folder, tags: pt.get() }])).length) return alert('Already saved in ' + (folder || 'Unfiled') + '. Nothing was changed.');
      $('#addbox').innerHTML = ''; load(); } catch (e) { alert(niceErr(e)); }
  };
};
$('#exp').onclick = () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' }));
  a.download = 'stash-export.json'; a.click();
};
$('#imp').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const doc = new DOMParser().parseFromString(await f.text(), 'text/html'), seen = {};
  const h3For = dl => { let p = dl.previousElementSibling; while (p && p.tagName !== 'H3') p = p.previousElementSibling; if (!p && dl.parentElement) p = dl.parentElement.querySelector(':scope > h3'); return p; };
  doc.querySelectorAll('a[href^="http"]').forEach(a => {
    const parts = []; let dl = a.closest('dl');
    while (dl) { const h = h3For(dl); if (h) parts.unshift(h.textContent.trim()); dl = dl.parentElement && dl.parentElement.closest('dl'); }
    const folder = normFolder(parts.join('/'));
    seen[a.href + '\u0000' + folder] = { url: a.href, title: a.textContent.trim() || a.href, folder };
  });
  const rows = Object.values(seen);
  if (!rows.length) return alert('No bookmarks found in that file.');
  try {
    let added = 0;
    for (let i = 0; i < rows.length; i += 200) added += (await saveMany(rows.slice(i, i + 200))).length;
    alert('Imported ' + added + ' bookmarks.' + (added < rows.length ? ' Skipped ' + (rows.length - added) + ' already saved.' : '')); load();
  } catch (err) { alert(niceErr(err)); }
  e.target.value = '';
};

// link check
async function checkUrl(url, canRead) {
  if (!canRead && location.protocol === 'https:' && /^http:/i.test(url)) return 'unsure';
  const ctl = new AbortController(); let timedOut = false;
  const tm = setTimeout(() => { timedOut = true; ctl.abort(); }, 10000);
  try {
    const r = await fetch(url, { signal: ctl.signal, credentials: 'omit', cache: 'no-store', mode: canRead ? 'cors' : 'no-cors' });
    clearTimeout(tm); ctl.abort();
    if (!canRead) return 'ok';
    return r.status === 404 || r.status === 410 ? 'dead' : r.ok ? 'ok' : 'unsure';
  } catch (e) { clearTimeout(tm); return timedOut ? 'unsure' : 'dead'; }
}
$('#chk').onclick = async () => {
  if (navigator.onLine === false) return alert('You look offline. Connect and try again.');
  let canRead = false;
  if (typeof chrome !== 'undefined' && chrome.permissions && chrome.permissions.request) { try { canRead = await chrome.permissions.request({ origins: ['<all_urls>'] }); } catch (e) {} }
  const urls = [...new Set(all.map(b => b.url).filter(u => /^https?:/i.test(u)))], btn = $('#chk');
  let i = 0, done = 0; btn.disabled = true;
  const worker = async () => { while (i < urls.length) { const u = urls[i++]; status.set(u, await checkUrl(u, canRead)); btn.textContent = 'Checking ' + (++done) + '/' + urls.length; } };
  await Promise.all(Array.from({ length: 6 }, worker));
  btn.disabled = false; btn.textContent = 'Check links'; render();
  const res = urls.map(u => status.get(u));
  alert('Checked ' + urls.length + ' links: ' + res.filter(x => x === 'dead').length + ' broken, ' + res.filter(x => x === 'unsure').length + ' unsure.' +
    (canRead ? '' : '\n\nBasic check only: it can tell if a site is unreachable, but not a 404 page. Allow access when asked to catch those too.'));
};
init();
