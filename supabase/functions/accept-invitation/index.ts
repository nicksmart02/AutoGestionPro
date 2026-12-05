// AutoGarage Pro — Edge Function « accept-invitation »
// Appelée SANS être connecté (page d'inscription ouverte depuis le lien reçu).
//   { action: 'verify', token }                      → { full_name, email, role }
//   { action: 'accept', token, username, password }  → crée le compte Auth + le profil
import { admin, cors, json, USERNAME_RE, weakPassword, likeExact } from '../_shared/common.ts';

const INVALID = "Ce lien d'invitation n'est plus valide.";

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Méthode non autorisée' }, 405);
  try {
    const sb = admin();
    const body = await req.json().catch(() => ({}));
    const token = String(body.token || '');
    if (!/^[a-f0-9]{20,128}$/i.test(token)) return json(req, { error: INVALID }, 400);

    const { data: inv } = await sb.from('invitations').select('*').eq('token', token).maybeSingle();
    if (!inv || inv.status !== 'pending') return json(req, { error: INVALID }, 404);
    if (new Date(inv.expires_at) < new Date()) {
      await sb.from('invitations').update({ status: 'expired' }).eq('id', inv.id);
      return json(req, { error: "Ce lien d'invitation a expiré. Demandez-en un nouveau à votre administrateur." }, 410);
    }
    const full_name = inv.full_name || String(inv.email).split('@')[0];

    if (body.action === 'verify') return json(req, { full_name, email: inv.email, role: inv.role });
    if (body.action !== 'accept') return json(req, { error: 'Action inconnue' }, 400);

    const username = String(body.username || '').trim().toLowerCase();
    if (!USERNAME_RE.test(username)) return json(req, { error: 'Identifiant invalide : 3 à 32 caractères (lettres, chiffres, . _ -).' }, 400);
    const weak = weakPassword(body.password);
    if (weak) return json(req, { error: weak }, 400);

    const { data: taken } = await sb.from('app_users').select('id').ilike('username', likeExact(username)).maybeSingle();
    if (taken) return json(req, { error: 'Cet identifiant est déjà pris.' }, 409);

    const { data: created, error: cErr } = await sb.auth.admin.createUser({
      email: inv.email, password: body.password, email_confirm: true, user_metadata: { full_name, username },
    });
    if (cErr || !created?.user) {
      const msg = /already.*registered|exists/i.test(cErr?.message || '') ? 'Un compte existe déjà pour cette adresse email.' : (cErr?.message || 'Création du compte impossible.');
      return json(req, { error: msg }, 409);
    }

    const { error: pErr } = await sb.from('app_users').insert({
      auth_id: created.user.id, username, full_name, email: inv.email, role: inv.role, is_active: true, is_protected: false,
    });
    if (pErr) {
      await sb.auth.admin.deleteUser(created.user.id); // annulation
      throw pErr;
    }
    await sb.from('invitations').update({ status: 'accepted', accepted_at: new Date().toISOString() }).eq('id', inv.id);
    await sb.from('activity_log').insert({ type: 'user', emoji: '👋', message: `${full_name} a rejoint l'équipe (${username})`, actor: full_name });
    return json(req, { ok: true });
  } catch (e) {
    console.error(e);
    return json(req, { error: 'Erreur serveur : ' + (e instanceof Error ? e.message : String(e)) }, 500);
  }
});
