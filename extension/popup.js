const $ = s => document.querySelector(s);
(async function init() {
  const c = await cfg();
  if (!c.s) { $('#main').hidden = true; $('#auth').hidden = false; authForm($('#auth'), init); return; }
  $('#auth').hidden = true; $('#main').hidden = false; $('#tabsbox').hidden = true;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $('#o').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('library.html') });
  let all = [];
  try { all = await listAll(); } catch (e) { $('#msg').textContent = niceErr(e); }
  const labels = (await listLabels()) || [];
  const paths = folderPaths(all.concat(labelFolders(labels))), tagNames = topTags(all, labels);

  // copies
  const copies = all.filter(b => b.url === tab.url);
  let cur = copies[0] || null, folderBox, tagBox;
  const show = () => {
    $('#dup').innerHTML = copies.length
      ? 'Already saved. Pick a copy to edit, or make a new one:<br>' +
        copies.map(b => `<span class="chip${cur && cur.id === b.id ? ' on' : ''}" data-cp="${esc(b.id)}" title="${esc(b.title)}">📁 ${esc(b.folder || 'Unfiled')}</span>`).join('') +
        `<span class="chip add${cur ? '' : ' on'}" data-cp="new">＋ New copy</span>`
      : '';
    $('#t').value = cur ? cur.title || '' : tab.title || '';
    $('#n').value = cur ? cur.notes || '' : '';
    folderBox = folderPicker($('#fp'), paths, cur ? cur.folder : '');
    tagBox = tagPicker($('#gp'), tagNames, cur ? cur.tags : []);
    $('#s').textContent = cur ? 'Update' : 'Save';
    $('#s2').hidden = !cur;
    $('#msg').textContent = '';
  };
  $('#dup').onclick = e => {
    const x = e.target.closest('[data-cp]'); if (!x) return;
    cur = x.dataset.cp === 'new' ? null : copies.find(b => b.id === x.dataset.cp); show();
  };
  show();

  const body = () => ({ title: $('#t').value.trim() || tab.url, folder: folderBox.get(), tags: tagBox.get(), notes: $('#n').value.trim() });
  const finish = () => { $('#msg').textContent = 'Saved ✓'; setTimeout(() => window.close(), 700); };
  const save = async asNew => {
    const data = body(); $('#msg').textContent = 'Saving…';
    try {
      const keep = !asNew && cur;
      const clash = copies.find(x => x.folder === data.folder && !(keep && x.id === cur.id));
      if (clash) throw new Error('Already saved in ' + (data.folder || 'Unfiled') + '. Pick that copy above to edit it, or choose another folder.');
      if (keep) await patch(cur.id, data);
      else if (!(await saveMany([{ url: tab.url, ...data }])).length) throw new Error('Already saved in ' + (data.folder || 'Unfiled') + '. Nothing was changed.');
      finish();
    } catch (e) { $('#msg').textContent = niceErr(e); }
  };
  $('#s').onclick = () => save(false);
  $('#s2').onclick = () => save(true);

  // all tabs
  $('#at').onclick = async () => {
    const seen = new Set(), rows = (await chrome.tabs.query({ currentWindow: true })).filter(t => /^https?:/i.test(t.url || '') && !seen.has(t.url) && seen.add(t.url));
    const box = $('#tabsbox'), stamp = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    $('#main').hidden = true; box.hidden = false;
    box.innerHTML = `<h3 style="margin:0 0 6px">Save all tabs</h3><p class="m">${rows.length} tab${rows.length === 1 ? '' : 's'} in this window will be saved.</p>` +
      '<div class="m">Folder</div><div id="tfp"></div><div class="m">Tags (optional)</div><div id="ttp"></div>' +
      `<div class="row"><button id="tok">Save ${rows.length} tab${rows.length === 1 ? '' : 's'}</button><button id="tback" class="sec">Back</button></div><p id="tmsg" class="m"></p>`;
    const tabFolder = folderPicker($('#tfp'), paths, '', { newName: 'Tabs ' + stamp }), tabTags = tagPicker($('#ttp'), tagNames, []);
    $('#tback').onclick = () => { box.hidden = true; $('#main').hidden = false; };
    $('#tok').onclick = async () => {
      const folder = tabFolder.get(), tags = tabTags.get(), m = $('#tmsg'); m.textContent = 'Saving…';
      try {
        const out = rows.map(x => ({ url: x.url, title: x.title || x.url, folder, ...(tags.length ? { tags } : {}) }));
        let added = 0;
        for (let i = 0; i < out.length; i += 100) added += (await saveMany(out.slice(i, i + 100))).length;
        const skipped = out.length - added;
        m.textContent = 'Saved ' + added + ' ✓' + (skipped ? ' (' + skipped + ' already there)' : ''); setTimeout(() => window.close(), skipped ? 2000 : 900);
      } catch (e) { m.textContent = niceErr(e); }
    };
  };
})();
