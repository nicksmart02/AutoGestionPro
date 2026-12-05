-- =============================================================================
-- AutoGarage Pro v4 — 003 : créer le PREMIER administrateur (base neuve uniquement)
-- -----------------------------------------------------------------------------
-- Inutile si vous migrez depuis la v3 : vos comptes existants sont migrés
-- automatiquement à leur première connexion (fonction legacy-login).
--
-- 1. Supabase > Authentication > Users > « Add user » > « Create new user »
--    Email : l'email de l'administrateur · Mot de passe : 8+ caractères, lettres et chiffres
--    Cochez « Auto Confirm User ».
-- 2. Remplacez les 3 valeurs ci-dessous puis exécutez ce script dans SQL Editor.
-- =============================================================================
insert into public.app_users (auth_id, username, full_name, email, role, is_active, is_protected)
select u.id, 'admin', 'Administrateur', u.email, 'admin', true, true
  from auth.users u
 where lower(u.email) = lower('admin@votre-garage.com')   -- ← l'email saisi à l'étape 1
on conflict do nothing;

insert into public.app_settings (key, value) values
  ('company_name', 'Mon Garage'),          -- ← nom affiché sur les factures
  ('currency', 'FCFA')
on conflict (key) do nothing;
