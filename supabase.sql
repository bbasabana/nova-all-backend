-- ============================================================================
-- Nova : la base du compte Nova (Supabase)
-- A coller une seule fois dans Supabase > SQL Editor > New query > Run.
--
-- Ce que le serveur garde :
--   - les comptes (e-mail + un secret calculé depuis le mot de passe : le vrai mot de passe ne quitte jamais le PC) ;
--   - les copies chiffrées (Storage, dossier « sauvegardes ») : illisibles sans le mot de passe de la personne ;
--   - pour chaque copie : l'application, la date, la taille, le nombre de mouvements. Aucun montant, aucun nom.
-- ============================================================================

-- ---------------------------------------------------------------- les copies
create table if not exists public.sauvegardes (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  app         text not null check (app in ('argent', 'taches')),
  kind        text not null check (kind in ('jour', 'manuel', 'ancienne')),
  path        text not null unique,
  size        integer not null default 0,
  nb          integer not null default 0,
  device      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists sauvegardes_user_app on public.sauvegardes (user_id, app, updated_at desc);

alter table public.sauvegardes enable row level security;
drop policy if exists "mes sauvegardes" on public.sauvegardes;
create policy "mes sauvegardes" on public.sauvegardes
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and split_part(path, '/', 1) = auth.uid()::text);

-- ---------------------------------------------------------------- chaque synchronisation (pour le tableau de bord)
create table if not exists public.synchros (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  app      text not null,
  kind     text,
  size     integer not null default 0,
  at       timestamptz not null default now()
);
create index if not exists synchros_at on public.synchros (at desc);

alter table public.synchros enable row level security;
drop policy if exists "mes synchros" on public.synchros;
create policy "mes synchros" on public.synchros
  for insert to authenticated
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------- le stockage des fichiers chiffrés
insert into storage.buckets (id, name, public)
values ('sauvegardes', 'sauvegardes', false)
on conflict (id) do nothing;

drop policy if exists "nova lire" on storage.objects;
drop policy if exists "nova ecrire" on storage.objects;
drop policy if exists "nova modifier" on storage.objects;
drop policy if exists "nova effacer" on storage.objects;
create policy "nova lire" on storage.objects for select to authenticated
  using (bucket_id = 'sauvegardes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "nova ecrire" on storage.objects for insert to authenticated
  with check (bucket_id = 'sauvegardes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "nova modifier" on storage.objects for update to authenticated
  using (bucket_id = 'sauvegardes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "nova effacer" on storage.objects for delete to authenticated
  using (bucket_id = 'sauvegardes' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------- le tableau de bord (réservé aux administrateurs)
create table if not exists public.admins (email text primary key);
alter table public.admins enable row level security;   -- personne ne la lit par l'API

-- >>> Mets ici ton adresse (celle de ton compte Nova), puis relance cette ligne :
-- insert into public.admins (email) values ('ton.adresse@gmail.com') on conflict do nothing;

create or replace function public.admin_stats()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare r json;
begin
  if not exists (select 1 from public.admins where lower(email) = lower(auth.jwt() ->> 'email')) then
    raise exception 'réservé aux administrateurs';
  end if;
  select json_build_object(
    'utilisateurs',        (select count(*) from auth.users),
    'nouveaux_7j',         (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'nouveaux_30j',        (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'actifs_7j',           (select count(distinct user_id) from public.synchros where at > now() - interval '7 days'),
    'actifs_jour',         (select count(distinct user_id) from public.synchros where at > now() - interval '1 day'),
    'synchros_jour',       (select count(*) from public.synchros where at > now() - interval '1 day'),
    'synchros_7j',         (select count(*) from public.synchros where at > now() - interval '7 days'),
    'synchros_total',      (select count(*) from public.synchros),
    'sauvegardes',         (select count(*) from public.sauvegardes),
    'anciennes',           (select count(*) from public.sauvegardes where kind = 'ancienne'),
    'octets',              (select coalesce(sum(size), 0) from public.sauvegardes),
    'par_app',             (select coalesce(json_object_agg(app, n), '{}'::json) from (select app, count(distinct user_id) n from public.sauvegardes group by app) x),
    'par_jour',            (select json_agg(json_build_object('jour', d::date, 'synchros', coalesce(s.n, 0), 'inscrits', coalesce(u.n, 0)) order by d)
                              from generate_series(current_date - 29, current_date, interval '1 day') d
                              left join (select at::date j, count(*) n from public.synchros where at > current_date - 30 group by 1) s on s.j = d::date
                              left join (select created_at::date j, count(*) n from auth.users where created_at > current_date - 30 group by 1) u on u.j = d::date),
    'derniers',            (select coalesce(json_agg(x), '[]'::json) from (
                              select u.email, u.created_at,
                                     (select max(at) from public.synchros s where s.user_id = u.id) as derniere,
                                     (select count(*) from public.synchros s where s.user_id = u.id) as synchros,
                                     (select string_agg(distinct app, ', ') from public.sauvegardes b where b.user_id = u.id) as apps
                              from auth.users u order by u.created_at desc limit 50) x)
  ) into r;
  return r;
end $$;

revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
