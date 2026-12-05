// AutoGarage Pro — Edge Function « admin-users » (administrateur uniquement)
//   { action: 'set_password', user_id, password }  → réinitialise le mot de passe d'un membre
//   { action: 'delete', user_id }                    → supprime le profil et le compte Auth
import { admin, caller, cors, json, weakPassword } from '../_shared/common.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Méthode non autorisée' }, 405);
  try {
    const sb = admin();
    const me = await caller(req, sb);
    if (!me || me.role !== 'admin') return json(req, { error: 'Action réservée aux administrateurs.' }, 403);

    const body = await req.json().catch(() => ({}));
    const { data: target } = await sb.from('app_users').select('id, auth_id, username, full_name, is_protected')
      .eq('id', String(body.user_id || '')).maybeSingle();
    if (!target) return json(req, { error: 'Utilisateur introuvable.' }, 404);

    if (body.action === 'set_password') {
      const weak = weakPassword(body.password);
      if (weak) return json(req, { error: weak }, 400);
      if (!target.auth_id) return json(req, { error: "Ce compte n'a pas encore été migré : la personne doit se connecter une première fois." }, 409);
      const { error } = await sb.auth.admin.updateUserById(target.auth_id, { password: body.password });
      if (error) throw error;
      await sb.from('activity_log').insert({ type: 'user', emoji: '🔑', message: `Mot de passe réinitialisé pour ${target.full_name}`, actor: me.full_name });
      return json(req, { ok: true });
    }

    if (body.action === 'delete') {
      if (target.is_protected) return json(req, { error: 'Le compte administrateur principal ne peut pas être supprimé.' }, 403);
      if (target.id === me.id) return json(req, { error: 'Vous ne pouvez pas supprimer votre propre compte.' }, 403);
      const { error } = await sb.from('app_users').delete().eq('id', target.id);
      if (error) throw error;
      if (target.auth_id) await sb.auth.admin.deleteUser(target.auth_id);
      await sb.from('activity_log').insert({ type: 'user', emoji: '🗑️', message: `Utilisateur ${target.full_name} (${target.username}) supprimé`, actor: me.full_name });
      return json(req, { ok: true });
    }
    return json(req, { error: 'Action inconnue' }, 400);
  } catch (e) {
    console.error(e);
    return json(req, { error: 'Erreur serveur : ' + (e instanceof Error ? e.message : String(e)) }, 500);
  }
});
