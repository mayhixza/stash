importScripts('common.js');
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'stash', title: 'Save to Stash', contexts: ['page', 'link'] });
    chrome.contextMenus.create({ id: 'stash-note', title: 'Save selection as a note in Stash', contexts: ['selection'] });
  });
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === 'stash-note') {
      const url = info.pageUrl, text = (info.selectionText || '').trim();
      if (!text) return;
      const ex = await api('bookmarks?select=id,notes&url=eq.' + encodeURIComponent(url) + '&order=created_at.desc&limit=1');
      if (ex && ex.length) await patch(ex[0].id, { notes: ((ex[0].notes || '') + '\n\n' + text).trim() });
      else await saveMany([{ url, title: (tab && tab.title) || url, notes: text }]);
    } else {
      const url = info.linkUrl || info.pageUrl;
      const title = info.linkUrl ? (info.selectionText || info.linkUrl) : (tab && tab.title) || url;
      await saveMany([{ url, title }]);
    }
    chrome.action.setBadgeText({ text: '✓' }); chrome.action.setBadgeBackgroundColor({ color: '#16a34a' });
  } catch (e) {
    chrome.action.setBadgeText({ text: '!' }); chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
  }
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 2500);
});
