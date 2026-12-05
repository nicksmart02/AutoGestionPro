// AutoGarage Pro — Edge Function « send-invitation »
// Crée une invitation (admin uniquement) et l'envoie par email via l'API Brevo.
// Le lien est TOUJOURS renvoyé à l'administrateur, même si l'email échoue,
// pour pouvoir le transmettre autrement (WhatsApp, SMS…).
//
// Secrets (supabase secrets set …) :
//   BREVO_API_KEY       clé API Brevo (v3)
//   BREVO_SENDER_EMAIL  expéditeur validé dans Brevo (ex. no-reply@votre-domaine.com)
//   BREVO_SENDER_NAME   nom affiché (ex. AutoGarage Pro)
//   APP_URL             URL publique de l'application (ex. https://autogestion.vercel.app/)
import { admin, caller, cors, json, ROLES, EMAIL_RE, randomToken, esc, likeExact } from '../_shared/common.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Méthode non autorisée' }, 405);
  try {
    const sb = admin();
    const me = await caller(req, sb);
    if (!me || me.role !== 'admin') return json(req, { error: 'Seul un administrateur peut inviter des utilisateurs.' }, 403);

    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const full_name = String(body.full_name || '').trim().slice(0, 120);
    const role = ROLES.includes(body.role) ? body.role : 'agent';
    if (!full_name) return json(req, { error: 'Le nom est obligatoire.' }, 400);
    if (!EMAIL_RE.test(email)) return json(req, { error: 'Adresse email invalide.' }, 400);

    const { data: existing } = await sb.from('app_users').select('id').ilike('email', likeExact(email)).maybeSingle();
    if (existing) return json(req, { error: 'Un utilisateur utilise déjà cette adresse email.' }, 409);

    // Une seule invitation active par email
    await sb.from('invitations').update({ status: 'revoked' }).ilike('email', likeExact(email)).eq('status', 'pending');

    const token = randomToken(24);
    const { data: invitation, error } = await sb.from('invitations').insert({
      email, full_name, role, token, status: 'pending', invited_by: me.id,
      expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
    }).select('id, email, full_name, role, status, created_at, expires_at, accepted_at, token').single();
    if (error) throw error;

    // L'URL de l'application vient de la configuration serveur (anti-hameçonnage),
    // à défaut de celle envoyée par le client.
    let base = Deno.env.get('APP_URL') || String(body.app_url || '');
    if (!/^https?:\/\//i.test(base)) return json(req, { error: 'APP_URL non configurée.' }, 500);
    base = base.split('?')[0].split('#')[0];
    const link = `${base}?invite=${token}`;

    let email_sent = false, email_error: string | null = null;
    const key = Deno.env.get('BREVO_API_KEY');
    if (!key) {
      email_error = "Envoi d'email non configuré (BREVO_API_KEY manquante) : transmettez le lien manuellement.";
    } else {
      const { data: s } = await sb.from('app_settings').select('key, value').in('key', ['company_name']);
      const company = s?.find((r) => r.key === 'company_name')?.value || 'AutoGarage Pro';
      const roleLbl = { admin: 'Administrateur', manager: 'Gestionnaire', agent: 'Agent' }[role as string];
      const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#F1F5F9;font-family:Segoe UI,Arial,sans-serif;color:#0F172A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0B1628;padding:24px 28px;color:#fff;font-size:20px;font-weight:700">AutoGarage <span style="background:#F59E0B;color:#0B1628;border-radius:6px;padding:2px 6px;font-size:12px">PRO</span></td></tr>
<tr><td style="padding:28px">
<h1 style="font-size:22px;margin:0 0 12px">Bonjour ${esc(full_name.split(' ')[0])},</h1>
<p style="line-height:1.6;margin:0 0 12px">${esc(me.full_name)} vous invite à rejoindre l'espace <b>${esc(company)}</b> sur AutoGarage Pro en tant que <b>${esc(roleLbl)}</b>.</p>
<p style="line-height:1.6;margin:0 0 22px">Cliquez sur le bouton ci-dessous pour choisir votre identifiant et votre mot de passe. Ce lien est valable 7 jours.</p>
<p style="text-align:center;margin:0 0 22px"><a href="${esc(link)}" style="display:inline-block;background:#0E9F6E;color:#fff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:10px">Créer mon compte</a></p>
<p style="font-size:12px;color:#64748B;line-height:1.5;margin:0">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br><span style="word-break:break-all">${esc(link)}</span></p>
<p style="font-size:12px;color:#64748B;margin:18px 0 0">Vous n'attendiez pas cette invitation ? Ignorez simplement cet email.</p>
</td></tr></table></td></tr></table></body></html>`;
      try {
        const r = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            sender: { email: Deno.env.get('BREVO_SENDER_EMAIL'), name: Deno.env.get('BREVO_SENDER_NAME') || 'AutoGarage Pro' },
            to: [{ email, name: full_name }],
            subject: `${me.full_name} vous invite sur AutoGarage Pro`,
            htmlContent: html,
          }),
        });
        if (r.ok) email_sent = true;
        else {
          const t = await r.text();
          email_error = /unrecognised ip/i.test(t)
            ? "Brevo refuse l'envoi (adresse IP non autorisée). Désactivez la restriction d'IP dans Brevo > Sécurité. Transmettez le lien manuellement en attendant."
            : `Email non envoyé (Brevo ${r.status}). Transmettez le lien manuellement.`;
          console.error('Brevo', r.status, t);
        }
      } catch (e) {
        email_error = "Email non envoyé (service injoignable). Transmettez le lien manuellement.";
        console.error(e);
      }
    }

    await sb.from('activity_log').insert({ type: 'user', emoji: '✉️', message: `Invitation envoyée à ${full_name} (${email})`, actor: me.full_name });
    return json(req, { invitation, link, email_sent, email_error });
  } catch (e) {
    console.error(e);
    return json(req, { error: 'Erreur serveur : ' + (e instanceof Error ? e.message : String(e)) }, 500);
  }
});
