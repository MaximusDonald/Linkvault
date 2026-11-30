-- Run this script in Supabase SQL Editor.
create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null,
  title text not null,
  description text not null default '',
  category text not null default 'Autre',
  tags text[] not null default '{}',
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookmarks_url_per_user unique (user_id, url)
);

create index if not exists bookmarks_user_created_idx on public.bookmarks(user_id, created_at desc);
create index if not exists bookmarks_user_category_idx on public.bookmarks(user_id, category);
create index if not exists bookmarks_tags_idx on public.bookmarks using gin(tags);

alter table public.bookmarks enable row level security;
drop policy if exists "Users can read their bookmarks" on public.bookmarks;
drop policy if exists "Users can insert their bookmarks" on public.bookmarks;
drop policy if exists "Users can update their bookmarks" on public.bookmarks;
drop policy if exists "Users can delete their bookmarks" on public.bookmarks;
create policy "Users can read their bookmarks" on public.bookmarks for select using (auth.uid() = user_id);
create policy "Users can insert their bookmarks" on public.bookmarks for insert with check (auth.uid() = user_id);
create policy "Users can update their bookmarks" on public.bookmarks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their bookmarks" on public.bookmarks for delete using (auth.uid() = user_id);
