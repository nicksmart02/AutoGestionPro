// AutoGarage Pro — Edge Function « legacy-login »
// Migration transparente des comptes de la v3 (mot de passe haché en SHA-256
// stocké dans app_users.password_hash) vers Supabase Auth (bcrypt).
// Au premier login réussi : création du compte Auth avec le MÊME mot de passe,
// liaison app_users.auth_id, puis effacement de l'ancien hachage.
import { admin, cors, json, sha256Hex, safeEqual, likeExact } from '../_shared/common.ts';

const NO = { migrated: false };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Méthode non autorisée' }, 405);
  try {
    const sb = admin();
    const body = await req.json().catch(() => ({}));
    const login = String(body.login || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!login || !password || login.length > 120 || password.length > 200) return json(req, NO);

    const col = login.includes('@') ? 'email' : 'username';
    const { data: u } = await sb.from('app_users')
      .select('id, username, full_name, email, role, is_active, auth_id, password_hash')
      .ilike(col, likeExact(login)).maybeSingle();
    // Réponse identique dans tous les cas d'échec : pas d'énumération des comptes
    if (!u || u.auth_id || !u.password_hash || !u.is_active) return json(req, NO);
    if (!safeEqual(String(u.password_hash).toLowerCase(), await sha256Hex(password))) return json(req, NO);

    // Email de connexion : celui du profil, sinon une adresse technique interne
    const email = (u.email && /@/.test(u.email)) ? u.email.toLowerCase() : `${u.username.toLowerCase()}@users.autogarage.local`;
    let authId: string | null = null;
    const { data: created, error } = await sb.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { full_name: u.full_name, username: u.username, migrated_from: 'v3' },
    });
    if (error) {
      // Compte Auth déjà existant avec cet email (migration interrompue) : on le relie
      const { data: list } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const found = list?.users?.find((x) => (x.email || '').toLowerCase() === email);
      if (!found) throw error;
      // Ce compte Auth est déjà relié à un autre profil : on ne touche à rien
      const { data: owner } = await sb.from('app_users').select('id').eq('auth_id', found.id).maybeSingle();
      if (owner && owner.id !== u.id) return json(req, NO);
      authId = found.id;
      await sb.auth.admin.updateUserById(authId, { password });
    } else authId = created.user!.id;

    const { error: uErr } = await sb.from('app_users').update({ auth_id: authId, email, password_hash: null }).eq('id', u.id);
    if (uErr) throw uErr;
    await sb.from('activity_log').insert({ type: 'user', emoji: '🔐', message: `Compte ${u.username} migré vers l'authentification sécurisée`, actor: u.full_name });
    return json(req, { migrated: true, email });
  } catch (e) {
    console.error(e);
    return json(req, NO);
  }
});
