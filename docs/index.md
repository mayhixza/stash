# Set up Stash with your own Supabase

Your bookmarks stay in your own database, under your control. It's free to start and takes a few minutes.

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste everything in the box below and click **Run**.
3. Under **Authentication**, in the Email provider settings, turn off **Confirm email**.
4. Under **Project Settings > Data API**, copy the **Project URL** (`https://xxxx.supabase.co`, without `/rest/v1/`).
5. Under **Project Settings > API Keys**, copy the **Publishable** key. Never use the secret or `service_role` key.
6. In Stash, click **Use my own Supabase**, paste both, then click **Create account**.

Optional, for "Forgot password?": add `{% raw %}{{ .Token }}{% endraw %}` to the **Reset password** email template under **Authentication > Emails**. Supabase may ask you to set up your own email sender first.

## SQL

```sql
create table if not exists bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  url text not null,
  title text,
  notes text default '',
  folder text default '',
  tags text[] default '{}',
  created_at timestamptz default now()
);

-- one per folder
update bookmarks set folder = '' where folder is null;
alter table bookmarks alter column folder set default '';
alter table bookmarks alter column folder set not null;
alter table bookmarks drop constraint if exists bookmarks_user_id_url_key;
alter table bookmarks drop constraint if exists bookmarks_user_url_folder_key;
alter table bookmarks add constraint bookmarks_user_url_folder_key unique (user_id, url, folder);

alter table bookmarks enable row level security;
drop policy if exists "own rows" on bookmarks;
create policy "own rows" on bookmarks for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- labels
create table if not exists labels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('tag', 'folder')),
  name text not null,
  unique (user_id, kind, name)
);
alter table labels enable row level security;
drop policy if exists "own labels" on labels;
create policy "own labels" on labels for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- grants
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.bookmarks to authenticated;
grant select, insert, update, delete on public.labels to authenticated;

-- delete account
create or replace function public.delete_account() returns void
language sql security definer set search_path = ''
as $$ delete from auth.users where id = auth.uid(); $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
```

[Privacy policy](PRIVACY.md)
