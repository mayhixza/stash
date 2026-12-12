# Stash

A bookmark manager with tags, folders, notes and search, synced through your own Supabase account.

## Why

I often find myself going down internet rabbit holes and coming across interesting links that I want to save for later. I wanted a simple way to bookmark these without having to switch to a notes app every time. Browser bookmarks were useful, but I wanted to be able to add my own notes (which is why I was using a notes app to begin with) and tags to links, so I could remember why I saved them and search through them more efficiently later.

So, I built a little browser extension that lets me save links, add notes, and organise everything with tags, all within seconds, directly from the webpage. The interface is simple and clean — similar to bookmarks, just more efficient.

Nothing particularly fancy, just a small tool I made for myself. Thought I'd put it up here in case someone else finds it useful too!

## Features
- **Quick save:** click the icon or press Ctrl+Shift+S (Cmd+Shift+S on Mac) and add a title, folder, tags and notes.
- **Save from the right-click menu:** a page, a link, or selected text as a note.
- **Save all tabs** in a window into one folder.
- **Search** titles, URLs, notes, tags and folder names.
- **Nested folders and tags:** click several tags to combine them, or drag bookmarks onto a folder or tag.
- **One page, several folders,** each copy with its own title, tags and notes.
- **Bulk actions:** tag, move or delete several bookmarks at once.
- **Check links** to find broken ones.
- **Import** browser bookmarks (HTML) and **export** your library (JSON).
- **Web version** of the library.

## Setup

### 1. Database
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste all of [supabase.sql](supabase.sql) and click **Run**. It is safe to re-run; do so after updating Stash.
3. Optional: under **Authentication**, in the Email provider settings, turn off **Confirm email** so sign-up is instant.
4. Under **Project Settings > Data API**, copy the **Project URL**. Use only `https://xxxx.supabase.co`, without `/rest/v1/` on the end.
5. Under **Project Settings > API Keys**, copy the **Publishable** key (or the legacy **anon public** key).

### 2. Extension (Chrome, Edge, Brave)
1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Click the Stash icon, paste the URL and key, and create an account.

### 3. Web version (optional)
Open `web/library.html`, or host the `web` folder on any static host. Sign in with the same details.

## Privacy
Bookmarks are stored in your Supabase project. To show site icons, the library sends bookmarked domains to Google's favicon service.

## License
[MIT](LICENSE)
