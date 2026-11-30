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


-- Organization collaboration (public discovery, private membership and shared link copies).
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.organizations (
 id uuid primary key default gen_random_uuid(), name text not null check (char_length(trim(name)) between 2 and 80),
 description text not null default '', created_by uuid not null references auth.users(id) on delete cascade,
 is_public boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.organization_members (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'reader' check (role in ('owner','contributor','reader')),
 joined_at timestamptz not null default now(), primary key (organization_id,user_id)
);
create table if not exists public.organization_invitations (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
 invited_email text not null, role text not null default 'reader' check (role in ('contributor','reader')),
 invited_by uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
 created_at timestamptz not null default now(), unique (organization_id,invited_email)
);
create table if not exists public.organization_join_requests (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
 created_at timestamptz not null default now(), unique (organization_id,user_id)
);
create table if not exists public.organization_bookmarks (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 source_bookmark_id uuid references public.bookmarks(id) on delete set null,
 url text not null, title text not null, description text not null default '',
 category text not null default 'Autre', tags text[] not null default '{}',
 created_at timestamptz not null default now(), unique (organization_id,url)
);
create index if not exists organizations_name_search_idx on public.organizations using gin (to_tsvector('simple', name || ' ' || description));
create index if not exists organization_members_user_idx on public.organization_members(user_id);
create index if not exists organization_bookmarks_org_created_idx on public.organization_bookmarks(organization_id,created_at desc);

create or replace function private.is_org_member(org_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.organization_members m where m.organization_id=org_id and m.user_id=(select auth.uid())) $$;
create or replace function private.has_org_role(org_id uuid, allowed text[])
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.organization_members m where m.organization_id=org_id and m.user_id=(select auth.uid()) and m.role=any(allowed)) $$;
revoke all on function private.is_org_member(uuid) from public;
revoke all on function private.has_org_role(uuid,text[]) from public;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.has_org_role(uuid,text[]) to authenticated;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.organization_join_requests enable row level security;
alter table public.organization_bookmarks enable row level security;

drop policy if exists "Public organizations are discoverable" on public.organizations;
create policy "Public organizations are discoverable" on public.organizations for select to authenticated using (is_public or private.is_org_member(id));
drop policy if exists "Authenticated users create organizations" on public.organizations;
create policy "Authenticated users create organizations" on public.organizations for insert to authenticated with check (created_by=(select auth.uid()));
drop policy if exists "Owners update organizations" on public.organizations;
create policy "Owners update organizations" on public.organizations for update to authenticated using (private.has_org_role(id,array['owner'])) with check (private.has_org_role(id,array['owner']));
drop policy if exists "Owners delete organizations" on public.organizations;
create policy "Owners delete organizations" on public.organizations for delete to authenticated using (private.has_org_role(id,array['owner']));

drop policy if exists "Members see organization members" on public.organization_members;
create policy "Members see organization members" on public.organization_members for select to authenticated using (private.is_org_member(organization_id));
drop policy if exists "Owners add readers and contributors" on public.organization_members;
create policy "Owners add readers and contributors" on public.organization_members for insert to authenticated with check (private.has_org_role(organization_id,array['owner']) and role in ('reader','contributor'));
drop policy if exists "Owners update members" on public.organization_members;
create policy "Owners update members" on public.organization_members for update to authenticated using (private.has_org_role(organization_id,array['owner'])) with check (private.has_org_role(organization_id,array['owner']));
drop policy if exists "Owners remove non-owner members" on public.organization_members;
create policy "Owners remove non-owner members" on public.organization_members for delete to authenticated using (private.has_org_role(organization_id,array['owner']) and role <> 'owner');

drop policy if exists "Owners see invitations" on public.organization_invitations;
create policy "Owners see invitations" on public.organization_invitations for select to authenticated using (private.has_org_role(organization_id,array['owner']) or lower(invited_email)=lower((select auth.jwt()->>'email')));
drop policy if exists "Owners create invitations" on public.organization_invitations;
create policy "Owners create invitations" on public.organization_invitations for insert to authenticated with check (private.has_org_role(organization_id,array['owner']) and invited_by=(select auth.uid()));
drop policy if exists "Members and requesters see join requests" on public.organization_join_requests;
create policy "Members and requesters see join requests" on public.organization_join_requests for select to authenticated using (user_id=(select auth.uid()) or private.has_org_role(organization_id,array['owner']));
drop policy if exists "Users request to join public organizations" on public.organization_join_requests;
create policy "Users request to join public organizations" on public.organization_join_requests for insert to authenticated with check (user_id=(select auth.uid()) and exists(select 1 from public.organizations o where o.id=organization_id and o.is_public));
drop policy if exists "Owners decide join requests" on public.organization_join_requests;
create policy "Owners decide join requests" on public.organization_join_requests for update to authenticated using (private.has_org_role(organization_id,array['owner'])) with check (private.has_org_role(organization_id,array['owner']));

drop policy if exists "Members read shared links" on public.organization_bookmarks;
create policy "Members read shared links" on public.organization_bookmarks for select to authenticated using (private.is_org_member(organization_id));
drop policy if exists "Contributors add shared links" on public.organization_bookmarks;
create policy "Contributors add shared links" on public.organization_bookmarks for insert to authenticated with check (created_by=(select auth.uid()) and private.has_org_role(organization_id,array['owner','contributor']));
drop policy if exists "Owners manage shared links" on public.organization_bookmarks;
create policy "Owners manage shared links" on public.organization_bookmarks for delete to authenticated using (private.has_org_role(organization_id,array['owner']));

create or replace function public.create_organization(p_name text,p_description text default '')
returns uuid language plpgsql security definer set search_path=''
as $$ declare new_id uuid; begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 insert into public.organizations(name,description,created_by) values(trim(p_name),coalesce(p_description,''),(select auth.uid())) returning id into new_id;
 insert into public.organization_members(organization_id,user_id,role) values(new_id,(select auth.uid()),'owner'); return new_id;
end $$;
create or replace function public.respond_to_join_request(p_request_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path=''
as $$ declare req public.organization_join_requests%rowtype; begin
 select * into req from public.organization_join_requests where id=p_request_id for update;
 if not found or not private.has_org_role(req.organization_id,array['owner']) then raise exception 'Not authorized'; end if;
 update public.organization_join_requests set status=case when p_accept then 'accepted' else 'declined' end where id=p_request_id;
 if p_accept then insert into public.organization_members(organization_id,user_id,role) values(req.organization_id,req.user_id,'reader') on conflict(organization_id,user_id) do nothing; end if;
end $$;
create or replace function public.respond_to_org_invitation(p_invitation_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path=''
as $$ declare inv public.organization_invitations%rowtype; begin
 select * into inv from public.organization_invitations where id=p_invitation_id for update;
 if not found or lower(inv.invited_email)<>lower((select auth.jwt()->>'email')) then raise exception 'Not authorized'; end if;
 update public.organization_invitations set status=case when p_accept then 'accepted' else 'declined' end where id=p_invitation_id;
 if p_accept then insert into public.organization_members(organization_id,user_id,role) values(inv.organization_id,(select auth.uid()),inv.role) on conflict(organization_id,user_id) do nothing; end if;
end $$;
revoke all on function public.create_organization(text,text) from public;
revoke all on function public.respond_to_join_request(uuid,boolean) from public;
revoke all on function public.respond_to_org_invitation(uuid,boolean) from public;
grant execute on function public.create_organization(text,text) to authenticated;
grant execute on function public.respond_to_join_request(uuid,boolean) to authenticated;
grant execute on function public.respond_to_org_invitation(uuid,boolean) to authenticated;
grant select,insert,update,delete on public.organizations,public.organization_members,public.organization_invitations,public.organization_join_requests,public.organization_bookmarks to authenticated;


-- Harden organization RPCs: privileged implementations live outside the exposed API schema.
create or replace function private.create_organization_impl(p_name text,p_description text default '')
returns uuid language plpgsql security definer set search_path=''
as $$ declare new_id uuid; begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 insert into public.organizations(name,description,created_by) values(trim(p_name),coalesce(p_description,''),(select auth.uid())) returning id into new_id;
 insert into public.organization_members(organization_id,user_id,role) values(new_id,(select auth.uid()),'owner'); return new_id;
end $$;
create or replace function private.respond_to_join_request_impl(p_request_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path=''
as $$ declare req public.organization_join_requests%rowtype; begin
 select * into req from public.organization_join_requests where id=p_request_id for update;
 if not found or not private.has_org_role(req.organization_id,array['owner']) then raise exception 'Not authorized'; end if;
 update public.organization_join_requests set status=case when p_accept then 'accepted' else 'declined' end where id=p_request_id;
 if p_accept then insert into public.organization_members(organization_id,user_id,role) values(req.organization_id,req.user_id,'reader') on conflict(organization_id,user_id) do nothing; end if;
end $$;
create or replace function private.respond_to_org_invitation_impl(p_invitation_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path=''
as $$ declare inv public.organization_invitations%rowtype; begin
 select * into inv from public.organization_invitations where id=p_invitation_id for update;
 if not found or lower(inv.invited_email)<>lower((select auth.jwt()->>'email')) or inv.status<>'pending' then raise exception 'Not authorized'; end if;
 update public.organization_invitations set status=case when p_accept then 'accepted' else 'declined' end where id=p_invitation_id;
 if p_accept then insert into public.organization_members(organization_id,user_id,role) values(inv.organization_id,(select auth.uid()),inv.role) on conflict(organization_id,user_id) do nothing; end if;
end $$;
revoke all on function private.create_organization_impl(text,text) from public,anon;
revoke all on function private.respond_to_join_request_impl(uuid,boolean) from public,anon;
revoke all on function private.respond_to_org_invitation_impl(uuid,boolean) from public,anon;
grant execute on function private.create_organization_impl(text,text) to authenticated;
grant execute on function private.respond_to_join_request_impl(uuid,boolean) to authenticated;
grant execute on function private.respond_to_org_invitation_impl(uuid,boolean) to authenticated;
create or replace function public.create_organization(p_name text,p_description text default '')
returns uuid language sql security invoker set search_path=''
as $$ select private.create_organization_impl(p_name,p_description) $$;
create or replace function public.respond_to_join_request(p_request_id uuid,p_accept boolean)
returns void language sql security invoker set search_path=''
as $$ select private.respond_to_join_request_impl(p_request_id,p_accept) $$;
create or replace function public.respond_to_org_invitation(p_invitation_id uuid,p_accept boolean)
returns void language sql security invoker set search_path=''
as $$ select private.respond_to_org_invitation_impl(p_invitation_id,p_accept) $$;
revoke all on function public.create_organization(text,text) from public,anon;
revoke all on function public.respond_to_join_request(uuid,boolean) from public,anon;
revoke all on function public.respond_to_org_invitation(uuid,boolean) from public,anon;
grant execute on function public.create_organization(text,text) to authenticated;
grant execute on function public.respond_to_join_request(uuid,boolean) to authenticated;
grant execute on function public.respond_to_org_invitation(uuid,boolean) to authenticated;


-- Prevent direct organization creation without an owner membership and block owner-role escalation.
drop policy if exists "Authenticated users create organizations" on public.organizations;
revoke insert on public.organizations from authenticated;
drop policy if exists "Owners update members" on public.organization_members;
create policy "Owners update member permissions" on public.organization_members for update to authenticated
using (private.has_org_role(organization_id,array['owner']) and role <> 'owner')
with check (private.has_org_role(organization_id,array['owner']) and role in ('reader','contributor'));
