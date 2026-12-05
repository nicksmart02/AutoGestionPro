/* ==========================================================================
   AutoGarage Pro — Moteur de données CLOUD (Supabase)
   Authentification : Supabase Auth (mots de passe bcrypt côté serveur).
   Autorisations    : règles RLS (voir supabase/migrations/002_securite.sql).
   ========================================================================== */
(function () {
  let sb = null;
  const USER_COLS = 'id,username,full_name,email,role,is_active,is_protected,last_login,created_at,auth_id';

  function client() {
    if (sb) return sb;
    if (!window.supabase || !window.supabase.createClient) throw new Error('Module Supabase non chargé.');
    const c = window.AGP_CONFIG;
    sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'agp_cloud_auth' },
    });
    return sb;
  }
  const chk = (res) => { if (res.error) throw res.error; return res.data; };

  async function fn(name, body) {
    const { data, error } = await client().functions.invoke(name, { body });
    if (error) {
      let msg = error.message;
      try { const j = await error.context.json(); msg = j.error || j.message || msg; } catch (e) { /* corps non JSON */ }
      if (/Failed to send a request|FunctionsFetchError|function was not found|NOT_FOUND/i.test(msg) || (error.context && error.context.status === 404)) msg = `Fonction serveur « ${name} » injoignable. A-t-elle été déployée ? (voir Guide d'installation)`;
      throw new Error(msg);
    }
    if (data && data.error) throw new Error(data.error);
    return data;
  }

  async function profileFor(authUser) {
    const rows = chk(await client().from('app_users').select(USER_COLS).eq('auth_id', authUser.id).limit(1));
    const p = rows && rows[0];
    if (!p) throw new Error("Aucun profil n'est associé à ce compte. Contactez l'administrateur.");
    if (!p.is_active) { await client().auth.signOut(); throw new Error('Ce compte est désactivé. Contactez votre administrateur.'); }
    return p;
  }

  const C = {
    kind: 'cloud',
    label: 'Cloud (Supabase)',

    async init() { client(); },
    hasUsers() { return true; },

    async getSession() {
      const { data } = await client().auth.getSession();
      if (!data || !data.session) return null;
      try { return await profileFor(data.session.user); } catch (e) { return null; }
    },

    async signIn(login, password) {
      login = String(login || '').trim();
      let email = login;
      if (!login.includes('@')) {
        const res = await client().rpc('login_email', { p_login: login });
        if (res.error) throw new Error(/Could not find the function/i.test(res.error.message) ? "Base de données non migrée : exécutez supabase/migrations (voir Guide d'installation)." : res.error.message);
        email = res.data;
      }
      let res = email ? await client().auth.signInWithPassword({ email, password }) : { error: { message: 'Invalid login credentials' } };
      if (res.error && /invalid login credentials/i.test(res.error.message)) {
        // Migration transparente des comptes créés avec l'ancienne version (v3)
        let mig = null;
        try { mig = await fn('legacy-login', { login, password }); } catch (e) {
          // Fonction non déployée : le dire clairement plutôt que « mot de passe incorrect »
          if (/injoignable/i.test(e.message)) throw new Error(`${e.message} Les comptes de l'ancienne version ne peuvent pas se connecter sans elle.`);
        }
        if (mig && mig.migrated && mig.email) res = await client().auth.signInWithPassword({ email: mig.email, password });
      }
      if (res.error) {
        if (/invalid login credentials/i.test(res.error.message)) throw new Error('Identifiant ou mot de passe incorrect.');
        if (/email not confirmed/i.test(res.error.message)) throw new Error('Adresse email non confirmée.');
        throw res.error;
      }
      const p = await profileFor(res.data.user);
      client().rpc('touch_last_login').then(() => {}, () => {});
      return p;
    },
    async signOut() { await client().auth.signOut(); },
    async changeOwnPassword(userId, current, next) {
      const { data } = await client().auth.getUser();
      const email = data && data.user && data.user.email;
      const re = await client().auth.signInWithPassword({ email, password: current });
      if (re.error) throw new Error('Mot de passe actuel incorrect.');
      chk(await client().auth.updateUser({ password: next }));
    },

    async loadAll() {
      const q = (t, sel, order, asc) => client().from(t).select(sel || '*').order(order || 'created_at', { ascending: !!asc });
      const [v, l, t, d, k, e, c, s, u, i] = await Promise.all([
        q('vehicles'), q('activity_log').limit(1000), q('trips'), q('drivers', '*', 'full_name', true), q('trucks', '*', 'plate', true),
        q('expenses', '*', 'date'), q('expense_categories', '*', 'name', true), client().from('app_settings').select('key,value'),
        q('app_users', USER_COLS), q('invitations', 'id,email,full_name,role,status,created_at,expires_at,accepted_at,token'),
      ]);
      const settings = {};
      (chk(s) || []).forEach((r) => (settings[r.key] = r.value));
      return {
        vehicles: chk(v), activity_log: chk(l), trips: chk(t), drivers: chk(d), trucks: chk(k), expenses: chk(e),
        expense_categories: chk(c), settings, app_users: u.error ? [] : u.data, invitations: i.error ? [] : i.data,
      };
    },
    async insert(table, row) { return chk(await client().from(table).insert(row).select().single()); },
    async update(table, id, patch) { return chk(await client().from(table).update({ ...patch, updated_at: U.nowISO() }).eq('id', id).select().single()); },
    async remove(table, id) { chk(await client().from(table).delete().eq('id', id)); },
    async saveSettings(map) {
      const rows = Object.entries(map).map(([key, value]) => ({ key, value: value === null || value === undefined ? '' : String(value), updated_at: U.nowISO() }));
      chk(await client().from('app_settings').upsert(rows, { onConflict: 'key' }));
      return map;
    },
    async nextInvoiceNumber() { const r = await client().rpc('next_invoice_number'); if (r.error) throw r.error; return r.data; },

    async inviteUser({ full_name, email, role }, appUrl) {
      const r = await fn('send-invitation', { full_name, email, role, app_url: appUrl });
      return { invitation: r.invitation, emailSent: !!r.email_sent, link: r.link, reason: r.email_error || null };
    },
    async revokeInvitation(id) { chk(await client().from('invitations').update({ status: 'revoked' }).eq('id', id)); },
    async updateUser(id, patch) { return chk(await client().from('app_users').update(patch).eq('id', id).select(USER_COLS).single()); },
    async setUserPassword(id, password) { await fn('admin-users', { action: 'set_password', user_id: id, password }); },
    async deleteUser(id) { await fn('admin-users', { action: 'delete', user_id: id }); },
    async verifyInvitation(token) { return await fn('accept-invitation', { action: 'verify', token }); },
    async acceptInvitation(token, username, password) { await fn('accept-invitation', { action: 'accept', token, username, password }); },
  };

  window.CloudBackend = C;
})();
