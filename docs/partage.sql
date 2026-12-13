-- Carnet de dépenses : « Entre nous » partagé à deux (à exécuter UNE fois dans Supabase > SQL Editor).
-- Principe : un « groupe » de 2 membres au plus ; une ligne en ligne par ligne du décompte, déjà chiffrée par l'application.
-- Le service ne peut rien lire : il ne voit que des textes chiffrés.

create table if not exists public.carnet_groups (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  check_blob text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.carnet_group_members (
  group_id uuid not null references public.carnet_groups (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  side text not null check (side in ('a', 'b')),
  primary key (group_id, user_id)
);

create table if not exists public.carnet_group_entries (
  group_id uuid not null references public.carnet_groups (id) on delete cascade,
  entry_id text not null,
  blob text not null default '',
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (group_id, entry_id)
);

alter table public.carnet_groups enable row level security;
alter table public.carnet_group_members enable row level security;
alter table public.carnet_group_entries enable row level security;

-- « Suis-je membre de ce groupe ? » (fonction à droits élevés pour éviter qu'une règle ne s'appelle elle-même)
create or replace function public.carnet_is_member(g uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.carnet_group_members m
    where m.group_id = g and m.user_id = auth.uid()
  );
$$;

-- Règles : chacun ne voit que ses groupes ; on n'écrit des lignes que dans un groupe dont on est membre.
drop policy if exists "groupe : lecture" on public.carnet_groups;
create policy "groupe : lecture" on public.carnet_groups
  for select using (public.carnet_is_member(id));

drop policy if exists "membre : lecture" on public.carnet_group_members;
create policy "membre : lecture" on public.carnet_group_members
  for select using (user_id = auth.uid());

drop policy if exists "lignes : lecture" on public.carnet_group_entries;
create policy "lignes : lecture" on public.carnet_group_entries
  for select using (public.carnet_is_member(group_id));

drop policy if exists "lignes : ajout" on public.carnet_group_entries;
create policy "lignes : ajout" on public.carnet_group_entries
  for insert with check (public.carnet_is_member(group_id));

drop policy if exists "lignes : modification" on public.carnet_group_entries;
create policy "lignes : modification" on public.carnet_group_entries
  for update using (public.carnet_is_member(group_id)) with check (public.carnet_is_member(group_id));

-- Créer un partage : le créateur devient le membre « a ».
create or replace function public.carnet_create_group(p_check text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.carnet_groups;
begin
  if auth.uid() is null then
    raise exception 'carnet:not_authenticated';
  end if;
  insert into public.carnet_groups (check_blob) values (p_check) returning * into g;
  insert into public.carnet_group_members (group_id, user_id, side) values (g.id, auth.uid(), 'a');
  return jsonb_build_object('group_id', g.id, 'invite_code', g.invite_code, 'side', 'a');
end;
$$;

-- Rejoindre avec le code d'invitation : devient le membre « b ». Refusé s'il y a déjà deux membres.
create or replace function public.carnet_join_group(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.carnet_groups;
  s text;
begin
  if auth.uid() is null then
    raise exception 'carnet:not_authenticated';
  end if;
  select * into g from public.carnet_groups where invite_code = p_code;
  if not found then
    raise exception 'carnet:invalid_code';
  end if;
  select m.side into s from public.carnet_group_members m where m.group_id = g.id and m.user_id = auth.uid();
  if s is null then
    if (select count(*) from public.carnet_group_members m where m.group_id = g.id) >= 2 then
      raise exception 'carnet:full';
    end if;
    s := 'b';
    insert into public.carnet_group_members (group_id, user_id, side) values (g.id, auth.uid(), s);
  end if;
  return jsonb_build_object('group_id', g.id, 'side', s, 'check', g.check_blob);
end;
$$;

-- Droits : réservés aux utilisateurs connectés.
revoke all on function public.carnet_create_group(text) from public, anon;
revoke all on function public.carnet_join_group(text) from public, anon;
revoke all on function public.carnet_is_member(uuid) from public, anon;
grant execute on function public.carnet_create_group(text) to authenticated;
grant execute on function public.carnet_join_group(text) to authenticated;
grant execute on function public.carnet_is_member(uuid) to authenticated;

grant select on public.carnet_groups to authenticated;
grant select on public.carnet_group_members to authenticated;
grant select, insert, update on public.carnet_group_entries to authenticated;
