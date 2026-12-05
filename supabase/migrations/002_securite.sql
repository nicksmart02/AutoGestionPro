-- =============================================================================
-- AutoGarage Pro v4 — 002 : sécurité (RLS, droits, fonctions RPC)
-- -----------------------------------------------------------------------------
-- Corrige la faille majeure de la v3 : la clé publique « anon » permettait à
-- n'importe qui de lire/modifier toutes les tables (y compris les hachages de
-- mots de passe). Désormais :
--   • seul un utilisateur connecté via Supabase Auth ET actif accède aux données ;
--   • les droits dépendent du rôle (admin / manager / agent) ;
--   • les hachages de mots de passe ne sont plus lisibles par le navigateur.
-- À exécuter APRÈS 001_schema.sql. Idempotent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Fonctions d'aide (SECURITY DEFINER : évitent la récursion RLS)
-- ---------------------------------------------------------------------------
create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select role from public.app_users where auth_id = auth.uid() and is_active limit 1
$$;
create or replace function public.is_staff()   returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role_name() is not null $$;
create or replace function public.is_manager() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() in ('admin','manager'), false) $$;
create or replace function public.is_admin()   returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() = 'admin', false) $$;

revoke all on function public.current_role_name() from public, anon;
grant execute on function public.current_role_name(), public.is_staff(), public.is_manager(), public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Activation de RLS et suppression des anciennes politiques permissives
-- ---------------------------------------------------------------------------
do $$
declare t text; p record;
begin
  foreach t in array array['app_users','invitations','app_settings','vehicles','activity_log','drivers','trucks','trips','expense_categories','expenses','app_counters'] loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Données métier : lecture/écriture par l'équipe, suppression par admin/manager
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['vehicles','drivers','trucks','trips','expenses','expense_categories'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_staff())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_staff())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_staff()) with check (public.is_staff())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_manager())', t || '_delete', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Journal : lecture + ajout par l'équipe ; pas de modification ; purge par l'admin
create policy activity_log_select on public.activity_log for select to authenticated using (public.is_staff());
create policy activity_log_insert on public.activity_log for insert to authenticated with check (public.is_staff());
create policy activity_log_delete on public.activity_log for delete to authenticated using (public.is_admin());
grant select, insert, delete on public.activity_log to authenticated;
revoke update on public.activity_log from authenticated;

-- Paramètres : lecture par l'équipe, écriture admin/manager
create policy app_settings_select on public.app_settings for select to authenticated using (public.is_staff());
create policy app_settings_write  on public.app_settings for insert to authenticated with check (public.is_manager());
create policy app_settings_update on public.app_settings for update to authenticated using (public.is_manager()) with check (public.is_manager());
grant select, insert, update on public.app_settings to authenticated;

-- Compteurs : uniquement via les fonctions
revoke all on public.app_counters from authenticated;

-- ---------------------------------------------------------------------------
-- Utilisateurs : lecture par l'équipe (sans hachage), modification par l'admin
-- ---------------------------------------------------------------------------
revoke all on public.app_users from authenticated;
grant select (id, username, full_name, email, role, is_active, is_protected, last_login, created_at, updated_at, auth_id)
  on public.app_users to authenticated;
grant update (full_name, email, role, is_active, username) on public.app_users to authenticated;
create policy app_users_select on public.app_users for select to authenticated
  using (public.is_staff() or auth_id = auth.uid());
create policy app_users_update on public.app_users for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- Création / suppression : uniquement via les Edge Functions (clé service_role)

-- Protection du compte administrateur principal et anti-auto-verrouillage
create or replace function public.app_users_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.is_protected then raise exception 'Le compte administrateur principal ne peut pas être supprimé.'; end if;
    return old;
  end if;
  if old.is_protected and (new.role <> 'admin' or not new.is_active) then
    raise exception 'Le compte administrateur principal doit rester administrateur et actif.';
  end if;
  if auth.uid() is not null and old.auth_id = auth.uid() and (new.role <> old.role or new.is_active <> old.is_active) then
    raise exception 'Vous ne pouvez pas modifier votre propre rôle ou désactiver votre propre compte.';
  end if;
  return new;
end $$;
drop trigger if exists app_users_guard on public.app_users;
create trigger app_users_guard before update or delete on public.app_users
  for each row execute function public.app_users_guard();

-- ---------------------------------------------------------------------------
-- Invitations : visibles et révocables par l'admin ; créées par Edge Function
-- ---------------------------------------------------------------------------
create policy invitations_select on public.invitations for select to authenticated using (public.is_admin());
create policy invitations_update on public.invitations for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.invitations to authenticated;
grant update (status) on public.invitations to authenticated;

-- ---------------------------------------------------------------------------
-- Fonctions RPC appelées par l'application
-- ---------------------------------------------------------------------------
-- Connexion par identifiant : renvoie l'email de connexion d'un compte actif
create or replace function public.login_email(p_login text)
returns text language sql stable security definer set search_path = public as $$
  select email from public.app_users
   where lower(username) = lower(trim(p_login)) and is_active and auth_id is not null
   limit 1
$$;
revoke all on function public.login_email(text) from public;
grant execute on function public.login_email(text) to anon, authenticated;

-- Horodatage de la dernière connexion
create or replace function public.touch_last_login()
returns void language sql security definer set search_path = public as $$
  update public.app_users set last_login = now() where auth_id = auth.uid()
$$;
revoke all on function public.touch_last_login() from public, anon;
grant execute on function public.touch_last_login() to authenticated;

-- Numéro de facture séquentiel (FAC-AAAA-0001)
create or replace function public.next_invoice_number()
returns text language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Accès refusé'; end if;
  return public.next_counter('FAC');
end $$;
revoke all on function public.next_invoice_number() from public, anon;
grant execute on function public.next_invoice_number() to authenticated;

-- ---------------------------------------------------------------------------
-- Temps réel (facultatif) : diffusion des changements aux postes connectés
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['vehicles','trips','expenses','activity_log'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then null;
    end;
  end loop;
end $$;
