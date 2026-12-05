-- =============================================================================
-- AutoGarage Pro v4 — 001 : schéma de la base de données
-- -----------------------------------------------------------------------------
-- Script IDEMPOTENT : il peut être exécuté sur une base neuve OU sur la base
-- de la version 3 (il crée ce qui manque et ajoute les nouvelles colonnes sans
-- rien supprimer). À exécuter dans Supabase > SQL Editor, AVANT 002_securite.sql.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Utilisateurs de l'application (profil lié à un compte Supabase Auth)
-- ---------------------------------------------------------------------------
create table if not exists public.app_users (
  id            uuid primary key default gen_random_uuid(),
  username      text not null,
  full_name     text not null,
  email         text,
  role          text not null default 'agent',
  is_active     boolean not null default true,
  is_protected  boolean not null default false,
  last_login    timestamptz,
  created_at    timestamptz not null default now()
);
alter table public.app_users add column if not exists auth_id       uuid;
alter table public.app_users add column if not exists password_hash text;   -- hérité v3 (SHA-256), vidé après migration
alter table public.app_users add column if not exists updated_at    timestamptz default now();
alter table public.app_users alter column password_hash drop not null;
create unique index if not exists app_users_username_key on public.app_users (lower(username));
create unique index if not exists app_users_auth_id_key  on public.app_users (auth_id) where auth_id is not null;
do $$ begin
  alter table public.app_users add constraint app_users_role_chk check (role in ('admin','manager','agent'));
exception when duplicate_object then null;
          when check_violation then raise notice 'Rôles non standard présents dans app_users : contrainte non ajoutée.';
end $$;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
create table if not exists public.invitations (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  full_name   text,
  role        text not null default 'agent',
  token       text not null,
  status      text not null default 'pending',
  invited_by  uuid,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz
);
alter table public.invitations add column if not exists full_name   text;
alter table public.invitations add column if not exists invited_by  uuid;
alter table public.invitations add column if not exists accepted_at timestamptz;
alter table public.invitations add column if not exists updated_at  timestamptz default now();
create unique index if not exists invitations_token_key on public.invitations (token);

-- ---------------------------------------------------------------------------
-- Paramètres (clé / valeur)
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
  key        text primary key,
  value      text,
  updated_at timestamptz default now()
);

-- ---------------------------------------------------------------------------
-- Véhicules du garage
-- ---------------------------------------------------------------------------
create table if not exists public.vehicles (
  id               uuid primary key default gen_random_uuid(),
  plate            text not null,
  brand            text not null,
  model            text not null,
  owner_name       text not null,
  status           text not null default 'present',
  entry_date       date not null default current_date,
  created_at       timestamptz not null default now()
);
alter table public.vehicles add column if not exists year             integer;
alter table public.vehicles add column if not exists km               integer;
alter table public.vehicles add column if not exists color            text;
alter table public.vehicles add column if not exists owner_phone      text;
alter table public.vehicles add column if not exists owner_email      text;
alter table public.vehicles add column if not exists estimate         numeric(14,2);
alter table public.vehicles add column if not exists work_description text;
alter table public.vehicles add column if not exists notes            text;
alter table public.vehicles add column if not exists exit_date        date;
alter table public.vehicles add column if not exists exit_time        text;
alter table public.vehicles add column if not exists exit_notes       text;
alter table public.vehicles add column if not exists final_amount     numeric(14,2);
alter table public.vehicles add column if not exists amount_paid      numeric(14,2) not null default 0;
alter table public.vehicles add column if not exists payment_status   text;
alter table public.vehicles add column if not exists payment_method   text;
alter table public.vehicles add column if not exists invoice_number   text;
alter table public.vehicles add column if not exists checklist        jsonb;
alter table public.vehicles add column if not exists updated_at       timestamptz default now();
create index if not exists vehicles_status_idx on public.vehicles (status);
create index if not exists vehicles_plate_idx  on public.vehicles (upper(plate));
create index if not exists vehicles_invoice_idx on public.vehicles (invoice_number) where invoice_number is not null;

-- Reprise des données v3 : la v3 marquait « payé » sans montant encaissé.
update public.vehicles
   set amount_paid = coalesce(final_amount, 0)
 where payment_status = 'paid' and coalesce(amount_paid, 0) = 0 and final_amount is not null;

-- ---------------------------------------------------------------------------
-- Journal d'activité (conservé même si le véhicule est supprimé)
-- ---------------------------------------------------------------------------
create table if not exists public.activity_log (
  id          uuid primary key default gen_random_uuid(),
  vehicle_id  uuid,
  plate       text,
  type        text,
  message     text not null,
  emoji       text,
  created_at  timestamptz not null default now()
);
alter table public.activity_log add column if not exists actor      text;
alter table public.activity_log add column if not exists updated_at timestamptz default now();
-- v3 : la suppression d'un véhicule effaçait son historique → on passe en SET NULL
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.activity_log'::regclass and contype = 'f' loop
    execute format('alter table public.activity_log drop constraint %I', c.conname);
  end loop;
end $$;
update public.activity_log set vehicle_id = null
 where vehicle_id is not null and vehicle_id not in (select id from public.vehicles);
alter table public.activity_log
  add constraint activity_log_vehicle_fk foreign key (vehicle_id) references public.vehicles(id) on delete set null;
create index if not exists activity_log_created_idx on public.activity_log (created_at desc);

-- ---------------------------------------------------------------------------
-- Flotte : chauffeurs, camions, voyages
-- ---------------------------------------------------------------------------
create table if not exists public.drivers (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null,
  created_at      timestamptz not null default now()
);
alter table public.drivers add column if not exists phone          text;
alter table public.drivers add column if not exists license_number text;
alter table public.drivers add column if not exists license_expiry date;
alter table public.drivers add column if not exists status         text not null default 'available';
alter table public.drivers add column if not exists notes          text;
alter table public.drivers add column if not exists updated_at     timestamptz default now();

create table if not exists public.trucks (
  id          uuid primary key default gen_random_uuid(),
  plate       text not null,
  created_at  timestamptz not null default now()
);
alter table public.trucks add column if not exists brand        text;
alter table public.trucks add column if not exists model        text;
alter table public.trucks add column if not exists year         integer;
alter table public.trucks add column if not exists capacity     text;
alter table public.trucks add column if not exists km           integer;
alter table public.trucks add column if not exists last_service date;
alter table public.trucks add column if not exists next_service date;
alter table public.trucks add column if not exists status       text not null default 'available';
alter table public.trucks add column if not exists notes        text;
alter table public.trucks add column if not exists updated_at   timestamptz default now();

create table if not exists public.trips (
  id                 uuid primary key default gen_random_uuid(),
  departure_location text not null,
  arrival_location   text not null,
  created_at         timestamptz not null default now()
);
alter table public.trips add column if not exists trip_number    text;
alter table public.trips add column if not exists departure_date date;
alter table public.trips add column if not exists arrival_date   date;
alter table public.trips add column if not exists driver_id      uuid references public.drivers(id) on delete set null;
alter table public.trips add column if not exists truck_id       uuid references public.trucks(id)  on delete set null;
alter table public.trips add column if not exists cargo          text;
alter table public.trips add column if not exists distance_km    numeric(10,1);
alter table public.trips add column if not exists freight_amount numeric(14,2);
alter table public.trips add column if not exists status         text not null default 'planned';
alter table public.trips add column if not exists notes          text;
alter table public.trips add column if not exists updated_at     timestamptz default now();

-- ---------------------------------------------------------------------------
-- Dépenses
-- ---------------------------------------------------------------------------
create table if not exists public.expense_categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_at timestamptz not null default now()
);
alter table public.expense_categories add column if not exists icon       text;
alter table public.expense_categories add column if not exists color      text;
alter table public.expense_categories add column if not exists updated_at timestamptz default now();

create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  amount      numeric(14,2) not null,
  date        date not null default current_date,
  created_at  timestamptz not null default now()
);
alter table public.expenses add column if not exists category_id    uuid references public.expense_categories(id) on delete set null;
alter table public.expenses add column if not exists truck_id       uuid references public.trucks(id) on delete set null;
alter table public.expenses add column if not exists trip_id        uuid references public.trips(id)  on delete set null;
alter table public.expenses add column if not exists description    text;
alter table public.expenses add column if not exists payment_method text;
alter table public.expenses add column if not exists receipt_ref    text;
alter table public.expenses add column if not exists notes          text;
alter table public.expenses add column if not exists created_by     uuid;
alter table public.expenses add column if not exists updated_at     timestamptz default now();
create index if not exists expenses_date_idx on public.expenses (date desc);

insert into public.expense_categories (name, icon, color)
select * from (values
  ('Carburant','⛽','#D97706'), ('Entretien','🛠️','#0E9F6E'), ('Réparation','🔧','#E11D48'),
  ('Pièces détachées','⚙️','#7C3AED'), ('Pneumatiques','🛞','#0284C7'), ('Péage & frais de route','🛣️','#64748B'),
  ('Salaires & primes','👷','#4F46E5'), ('Assurance','🛡️','#0891B2'), ('Divers','📦','#94A3B8')
) v(name, icon, color)
where not exists (select 1 from public.expense_categories);

-- ---------------------------------------------------------------------------
-- Numérotation : factures FAC-AAAA-0001 et voyages VOY-AAAA-0001
-- ---------------------------------------------------------------------------
create table if not exists public.app_counters (
  key   text primary key,
  value integer not null default 0
);

create or replace function public.next_counter(p_prefix text)
returns text language plpgsql security definer set search_path = public as $$
declare y text := to_char(now() at time zone 'utc', 'YYYY'); n integer;
begin
  insert into public.app_counters(key, value) values (p_prefix || '_' || y, 1)
  on conflict (key) do update set value = public.app_counters.value + 1
  returning value into n;
  return p_prefix || '-' || y || '-' || lpad(n::text, 4, '0');
end $$;
revoke all on function public.next_counter(text) from public, anon, authenticated;

-- Initialise les compteurs à partir des numéros déjà émis (reprise v3)
insert into public.app_counters(key, value)
select 'FAC_' || split_part(invoice_number, '-', 2), max(nullif(regexp_replace(split_part(invoice_number, '-', 3), '\D', '', 'g'), '')::int)
  from public.vehicles where invoice_number ~ '^FAC-\d{4}-\d+$' group by split_part(invoice_number, '-', 2)
on conflict (key) do update set value = greatest(public.app_counters.value, excluded.value);
insert into public.app_counters(key, value)
select 'VOY_' || split_part(trip_number, '-', 2), max(nullif(regexp_replace(split_part(trip_number, '-', 3), '\D', '', 'g'), '')::int)
  from public.trips where trip_number ~ '^VOY-\d{4}-\d+$' group by split_part(trip_number, '-', 2)
on conflict (key) do update set value = greatest(public.app_counters.value, excluded.value);

create or replace function public.trips_set_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.trip_number is null or new.trip_number = '' then
    new.trip_number := public.next_counter('VOY');
  end if;
  return new;
end $$;
drop trigger if exists trips_set_number on public.trips;
create trigger trips_set_number before insert on public.trips
  for each row execute function public.trips_set_number();

-- updated_at automatique
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['app_users','invitations','vehicles','activity_log','drivers','trucks','trips','expense_categories','expenses','app_settings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;
