create table public.zest_library (
  owner uuid references auth.users on delete cascade default auth.uid(),
  kind text check (kind in ('liked', 'history', 'artists', 'albums', 'genres', 'recordHistory', 'name', 'follows')),
  value jsonb not null check (octet_length(value::text) <= 1000000),
  primary key (owner, kind)
);
alter table public.zest_library enable row level security;
create policy library_owner on public.zest_library for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

create table public.zest_playlists (
  id uuid primary key,
  owner uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  artwork text not null default '' check (char_length(artwork) <= 1500),
  tracks jsonb not null default '[]' check (jsonb_typeof(tracks) = 'array' and jsonb_array_length(tracks) <= 250 and octet_length(tracks::text) <= 400000),
  published boolean not null default false,
  collaborators uuid[] not null default '{}' check (cardinality(collaborators) <= 25)
);
alter table public.zest_playlists enable row level security;
create policy playlist_read on public.zest_playlists for select to anon, authenticated
  using (published or owner = (select auth.uid()) or (select auth.uid()) = any(collaborators));
create policy playlist_insert on public.zest_playlists for insert to authenticated with check (owner = (select auth.uid()));
create policy playlist_owner_update on public.zest_playlists for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy playlist_delete on public.zest_playlists for delete to authenticated using (owner = (select auth.uid()));
revoke update on public.zest_playlists from anon, authenticated;
grant update (name, artwork, tracks, published, collaborators) on public.zest_playlists to authenticated;

create function public.zest_edit_collaborative_playlist(target uuid, expected jsonb, replacement jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.zest_playlists set tracks = replacement
  where id = target and (select auth.uid()) = any(collaborators) and tracks = expected;
  return found;
end;
$$;
revoke all on function public.zest_edit_collaborative_playlist(uuid,jsonb,jsonb) from public;
grant execute on function public.zest_edit_collaborative_playlist(uuid,jsonb,jsonb) to authenticated;

create function public.zest_delete_account()
returns void language plpgsql security definer set search_path = ''
as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Sign in required'; end if;
  update public.zest_playlists set collaborators = array_remove(collaborators, caller) where caller = any(collaborators);
  delete from auth.users where id = caller;
end;
$$;
revoke all on function public.zest_delete_account() from public;
grant execute on function public.zest_delete_account() to authenticated;
