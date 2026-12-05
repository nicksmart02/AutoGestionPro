/* ==========================================================================
   Administration : Utilisateurs, Paramètres, À propos
   ========================================================================== */
(function () {
  const esc = U.esc;
  const CFG = window.AGP_CONFIG;
  const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');

  /* ====================================================================
     UTILISATEURS
     ==================================================================== */
  function inviteUser() {
    U.formModal({
      title: 'Inviter un utilisateur', subtitle: "La personne choisira elle-même son identifiant et son mot de passe", icon: 'user-plus',
      fields: [
        { name: 'full_name', label: 'Nom complet', required: true, span: 2 },
        { name: 'email', label: 'Adresse email', type: 'email', required: true, span: 2, placeholder: 'prenom.nom@exemple.com' },
        { name: 'role', label: 'Rôle', type: 'select', span: 2, options: [['agent', 'Agent — saisie au quotidien'], ['manager', 'Gestionnaire — suppression, rapports, paramètres'], ['admin', 'Administrateur — accès complet']] },
      ],
      values: { role: 'agent' }, submitLabel: "Envoyer l'invitation", submitIcon: 'send',
      onSubmit: async (d) => {
        if (S.data.app_users.some((u) => (u.email || '').toLowerCase() === d.email.toLowerCase())) { U.toast('Un utilisateur utilise déjà cet email', 'error'); return false; }
        const r = await S.backend.inviteUser(d, appUrl());
        if (r.invitation) S.data.invitations.unshift(r.invitation);
        await S.log('note', '✉️', `Invitation envoyée à ${d.full_name} (${d.email}) — rôle ${S.ROLES[d.role]}`);
        App.changed();
        showInviteResult(d, r);
      },
    });
  }
  function showInviteResult(d, r) {
    U.modal({
      size: 'sm', title: r.emailSent ? 'Invitation envoyée' : 'Invitation créée', icon: r.emailSent ? 'mail' : 'copy',
      body: `${r.emailSent ? `<div class="callout green">Un email a été envoyé à <b>${esc(d.email)}</b>. Le lien est valable 7 jours.</div>`
        : `<div class="callout amber">${esc(r.reason || "L'email n'a pas pu être envoyé.")}</div>`}
        <div class="field"><label>Lien d'inscription (à transmettre si besoin)</label><div class="copy-box"><input class="input" readonly value="${esc(r.link || '')}"><button class="btn btn-secondary" data-copy>${icon('copy')}</button></div></div>`,
      foot: `${r.link ? `<a class="btn btn-secondary" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Bonjour ${d.full_name}, voici votre lien pour créer votre compte AutoGarage Pro : ${r.link}`)}">${icon('send')} WhatsApp</a>` : ''}<button class="btn btn-primary" data-close>Terminé</button>`,
      onOpen: (m) => { const c = m.el.querySelector('[data-copy]'); if (c) c.onclick = () => U.copy(r.link); },
    });
  }
  function editUser(u) {
    const self = u.id === S.user.id;
    U.formModal({
      title: 'Modifier l\'utilisateur', subtitle: `@${u.username}`, icon: 'edit',
      fields: [
        { name: 'full_name', label: 'Nom complet', required: true, span: 2 },
        { name: 'role', label: 'Rôle', type: 'select', options: Object.entries(S.ROLES).map(([k, l]) => [k, l]) },
        { name: 'is_active', label: 'Statut', type: 'select', options: [['true', 'Actif'], ['false', 'Désactivé']] },
      ],
      values: { ...u, is_active: String(u.is_active !== false) },
      before: u.is_protected ? `<div class="callout sky">${icon('shield', 16)} Compte administrateur principal : il ne peut être ni supprimé, ni rétrogradé, ni désactivé.</div>` : '',
      onSubmit: async (d) => {
        const patch = { full_name: d.full_name, role: d.role, is_active: d.is_active === 'true' };
        if ((u.is_protected || self) && (patch.role !== 'admin' || !patch.is_active) && u.role === 'admin') { U.toast(self ? 'Vous ne pouvez pas retirer vos propres droits administrateur.' : 'Compte principal protégé.', 'error'); return false; }
        const r = await S.backend.updateUser(u.id, patch);
        Object.assign(u, r || patch);
        if (self) { Object.assign(S.user, patch); }
        await S.log('note', '👤', `Utilisateur modifié — ${patch.full_name} (${S.ROLES[patch.role]}, ${patch.is_active ? 'actif' : 'désactivé'})`);
        U.toast('Utilisateur mis à jour', 'success'); App.changed();
      },
    });
  }
  function resetPassword(u) {
    U.formModal({
      title: 'Définir un nouveau mot de passe', subtitle: `${u.full_name} (@${u.username})`, icon: 'key', cols: 1,
      fields: [{ name: 'pw', label: 'Nouveau mot de passe', type: 'password', required: true, autocomplete: 'new-password' }, { name: 'pw2', label: 'Confirmer', type: 'password', required: true, autocomplete: 'new-password' }],
      after: '<p class="muted" style="font-size:12.5px;margin:0">Communiquez-le à la personne de vive voix ; elle pourra le changer dans Paramètres › Mon compte.</p>',
      submitLabel: 'Enregistrer', submitIcon: 'key',
      onSubmit: async (d) => {
        const issues = U.passwordIssues(d.pw);
        if (issues.length) { U.toast('Mot de passe trop faible : ' + issues.join(', '), 'error'); return false; }
        if (d.pw !== d.pw2) { U.toast('Les mots de passe ne correspondent pas', 'error'); return false; }
        await S.backend.setUserPassword(u.id, d.pw);
        await S.log('note', '🔑', `Mot de passe réinitialisé pour ${u.full_name}`);
        U.toast('Mot de passe mis à jour', 'success');
      },
    });
  }
  async function deleteUser(u) {
    if (u.is_protected) return U.toast('Le compte administrateur principal ne peut pas être supprimé.', 'warn');
    if (u.id === S.user.id) return U.toast('Vous ne pouvez pas supprimer votre propre compte.', 'warn');
    if (!(await U.confirm({ danger: true, title: 'Supprimer cet utilisateur ?', html: `<b>${esc(u.full_name)}</b> (@${esc(u.username)}) ne pourra plus se connecter. Son historique dans le journal est conservé.`, okLabel: 'Supprimer' }))) return;
    try { await S.backend.deleteUser(u.id); S.data.app_users = S.data.app_users.filter((x) => x.id !== u.id); await S.log('note', '🗑️', `Utilisateur supprimé — ${u.full_name}`); App.changed(); U.toast('Utilisateur supprimé', 'success'); }
    catch (e) { U.toast(U.errMsg(e), 'error'); }
  }

  function renderUsers(root) {
    const users = S.data.app_users.slice().sort((a, b) => (b.is_protected ? 1 : 0) - (a.is_protected ? 1 : 0) || a.full_name.localeCompare(b.full_name));
    const invs = S.data.invitations.filter((i) => i.status === 'pending');
    const roleBadge = (r) => `<span class="badge ${{ admin: 'b-violet', manager: 'b-sky', agent: 'b-slate' }[r] || 'b-slate'}">${esc(S.ROLES[r] || r)}</span>`;
    root.innerHTML = `
      ${U.pageHead('users', 'Utilisateurs', 'Invitez votre équipe et attribuez les bons droits à chacun.', '', '#7C3AED')}
      <div class="kpis">
        ${U.kpi({ icon: 'users', tone: 'violet', label: 'Comptes', value: users.length, sub: `${users.filter((u) => u.is_active !== false).length} actif(s)` })}
        ${U.kpi({ icon: 'shield', tone: 'green', label: 'Administrateurs', value: users.filter((u) => u.role === 'admin').length })}
        ${U.kpi({ icon: 'mail', tone: 'amber', label: 'Invitations en attente', value: invs.length })}
      </div>
      <div class="card mb-22">
        <div class="card-head"><h3>${icon('users')} Équipe</h3></div>
        <div class="table-wrap"><table class="tbl stack-sm"><thead><tr><th>Utilisateur</th><th>Identifiant</th><th>Rôle</th><th>Statut</th><th>Dernière connexion</th><th>Créé le</th><th class="r">Actions</th></tr></thead><tbody>
        ${users.map((u) => `<tr>
          <td class="first"><div class="row" style="flex-wrap:nowrap"><div class="avatar" style="width:38px;height:38px;font-size:13px;background:${U.avatarColor(u.username)}">${U.initials(u.full_name)}</div>
            <div style="min-width:0"><div class="cell-main">${esc(u.full_name)} ${u.id === S.user.id ? '<span class="badge plain b-green">Vous</span>' : ''} ${u.is_protected ? `<span title="Compte principal protégé" style="color:var(--violet)">${icon('shield', 15)}</span>` : ''}</div><div class="cell-sub">${esc(u.email || '—')}</div></div></div></td>
          <td data-l="Identifiant"><span class="mono" style="font-size:12.5px">@${esc(u.username)}</span></td>
          <td data-l="Rôle">${roleBadge(u.role)}</td>
          <td data-l="Statut">${u.is_active !== false ? '<span class="badge b-green">Actif</span>' : '<span class="badge b-slate">Désactivé</span>'}</td>
          <td data-l="Dernière connexion" class="nowrap">${u.last_login ? `${U.fmtDateTime(u.last_login)}` : '<span class="muted">Jamais</span>'}</td>
          <td data-l="Créé le" class="nowrap">${U.fmtDate(u.created_at)}</td>
          <td class="acts-cell"><div class="acts">
            <button class="btn btn-secondary btn-icon sm" data-act="edit" data-id="${u.id}" title="Modifier">${icon('edit')}</button>
            <button class="btn btn-secondary btn-icon sm" data-act="pw" data-id="${u.id}" title="Nouveau mot de passe">${icon('key')}</button>
            ${!u.is_protected && u.id !== S.user.id ? `<button class="btn btn-soft-danger btn-icon sm" data-act="del" data-id="${u.id}" title="Supprimer">${icon('trash')}</button>` : ''}</div></td></tr>`).join('')}
        </tbody></table></div>
      </div>
      <div class="card mb-22">
        <div class="card-head"><h3>${icon('mail')} Invitations en attente</h3><button class="btn btn-soft btn-sm" data-act="invite">${icon('user-plus')} Inviter</button></div>
        ${invs.length ? `<div class="table-wrap"><table class="tbl stack-sm"><thead><tr><th>Personne</th><th>Rôle</th><th>Envoyée le</th><th>Expire le</th><th class="r">Actions</th></tr></thead><tbody>
          ${invs.map((i) => `<tr><td class="first"><div class="cell-main">${esc(i.full_name)}</div><div class="cell-sub">${esc(i.email)}</div></td><td data-l="Rôle">${roleBadge(i.role)}</td><td data-l="Envoyée le">${U.fmtDate(i.created_at)}</td><td data-l="Expire le">${U.fmtDate(i.expires_at)}</td>
            <td class="acts-cell"><div class="acts">${i.token ? `<button class="btn btn-secondary btn-sm" data-act="copy" data-id="${i.id}">${icon('copy')} Copier le lien</button>` : ''}<button class="btn btn-soft-danger btn-sm" data-act="revoke" data-id="${i.id}">${icon('x')} Annuler</button></div></td></tr>`).join('')}
          </tbody></table></div>` : `<div class="card-body muted">Aucune invitation en attente.</div>`}
      </div>
      <div class="card">
        <div class="card-head"><h3>${icon('shield')} Droits par rôle</h3></div>
        <div class="table-wrap"><table class="tbl perm-table"><thead><tr><th>Fonctionnalité</th><th>Agent</th><th>Gestionnaire</th><th>Administrateur</th></tr></thead><tbody>
          ${[['Véhicules : entrées, sorties, paiements', 1, 1, 1], ['Voyages, chauffeurs, camions, dépenses', 1, 1, 1], ['Export Excel', 1, 1, 1], ['Supprimer des éléments', 0, 1, 1], ['Rapports financiers', 0, 1, 1], ["Paramètres de l'entreprise", 0, 1, 1], ['Gestion des utilisateurs', 0, 0, 1]]
            .map(([l, ...v]) => `<tr><td>${l}</td>${v.map((x) => `<td>${x ? `<span class="ok-ico">${icon('check-circle', 18)}</span>` : `<span class="no-ico">${icon('x', 16)}</span>`}</td>`).join('')}</tr>`).join('')}
        </tbody></table></div>
      </div>`;
    root.onclick = async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const u = S.userById(b.dataset.id), inv = S.data.invitations.find((x) => x.id === b.dataset.id);
      if (b.dataset.act === 'invite') return inviteUser();
      if (b.dataset.act === 'edit') return editUser(u);
      if (b.dataset.act === 'pw') return resetPassword(u);
      if (b.dataset.act === 'del') return deleteUser(u);
      if (b.dataset.act === 'copy') return U.copy(`${appUrl()}?invite=${inv.token}${S.backend.kind === 'local' ? '&mode=local' : ''}`);
      if (b.dataset.act === 'revoke') {
        if (!(await U.confirm({ title: "Annuler l'invitation ?", message: `Le lien envoyé à ${inv.email} ne fonctionnera plus.`, okLabel: "Annuler l'invitation" }))) return;
        try { await S.backend.revokeInvitation(inv.id); inv.status = 'revoked'; App.changed(); U.toast('Invitation annulée', 'success'); } catch (err) { U.toast(U.errMsg(err), 'error'); }
      }
    };
  }
  function excelUsers() {
    U.excel('Utilisateurs', [{ name: 'Utilisateurs', headers: ['Nom', 'Identifiant', 'Email', 'Rôle', 'Statut', 'Dernière connexion', 'Créé le'],
      rows: S.data.app_users.map((u) => [u.full_name, u.username, u.email || '', S.ROLES[u.role], u.is_active !== false ? 'Actif' : 'Désactivé', u.last_login ? U.fmtDateTime(u.last_login) : 'Jamais', U.fmtDate(u.created_at)]) }]);
  }
  Pages.users = { title: 'Utilisateurs', icon: 'users', perm: 'users', render: renderUsers, excel: excelUsers, fab: { icon: 'user-plus', label: 'Inviter', action: inviteUser } };

  /* ====================================================================
     PARAMÈTRES
     ==================================================================== */
  let tab = 'company';
  const CURRENCIES = [['FCFA', 'Franc CFA (FCFA)'], ['XOF', 'Franc CFA BCEAO (XOF)'], ['XAF', 'Franc CFA BEAC (XAF)'], ['GNF', 'Franc guinéen (GNF)'], ['CDF', 'Franc congolais (CDF)'], ['MAD', 'Dirham (MAD)'], ['NGN', 'Naira (NGN)'], ['GHS', 'Cedi (GHS)'], ['EUR', 'Euro (€)'], ['USD', 'Dollar US ($)']];
  const CO_FIELDS = [
    { name: 'company_name', label: 'Nom du garage / de l\'entreprise', required: true, span: 2 },
    { name: 'company_phone', label: 'Téléphone', type: 'tel' }, { name: 'company_email', label: 'Email', type: 'email' },
    { name: 'company_address', label: 'Adresse', span: 2 },
    { name: 'company_taxid', label: 'N° fiscal / RCCM', placeholder: 'NIF, RCCM…' },
    { name: 'currency', label: 'Devise', type: 'select', options: CURRENCIES },
    { name: 'date_format', label: 'Format des dates', type: 'select', options: [['DD/MM/YYYY', '31/12/2026'], ['YYYY-MM-DD', '2026-12-31'], ['MM/DD/YYYY', '12/31/2026']] },
    { name: 'invoice_footer', label: 'Mention en bas des factures', placeholder: 'Merci de votre confiance…' },
  ];

  function renderSettings(root, params) {
    if (params && params.tab) tab = params.tab;
    if (tab === 'company' && !S.can('settings')) tab = 'account';
    const dark = document.body.classList.contains('dark');
    const tabs = [S.can('settings') && ['company', 'building', 'Entreprise'], ['account', 'user', 'Mon compte'], ['app', 'phone2', 'Application'], ['data', 'database', 'Données']].filter(Boolean);
    root.innerHTML = `
      ${U.pageHead('settings', 'Paramètres', 'Personnalisez votre espace, votre compte et vos données.', `
        <label class="switch" title="Mode sombre">${icon(dark ? 'moon' : 'sun')} Mode sombre <input type="checkbox" data-dark ${dark ? 'checked' : ''}></label>`, '#475569')}
      <div class="tabs mb-22" role="tablist">${tabs.map(([k, ic, l]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${icon(ic, 15)} ${l}</button>`).join('')}</div>
      <div data-tabbody>${({ company: tabCompany, account: tabAccount, app: tabApp, data: tabData })[tab]()}</div>`;
    root.onclick = (e) => {
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; App.render(); return; }
      const b = e.target.closest('[data-act]'); if (b) actions[b.dataset.act] && actions[b.dataset.act](b, root);
    };
    root.querySelector('[data-dark]').onchange = (e) => { App.setTheme(e.target.checked); App.render(); };
    const imp = root.querySelector('[data-import]');
    if (imp) imp.onchange = (e) => importBackup(e.target.files[0]);
  }
  function tabCompany() {
    return `<div class="card"><div class="card-head"><h3>${icon('building')} Informations de l'entreprise</h3><span class="muted" style="font-size:12.5px">Affichées sur les factures et les rapports</span></div>
      <div class="card-body"><form class="grid-2" data-co novalidate>${U.formHTML(CO_FIELDS, { currency: 'FCFA', date_format: 'DD/MM/YYYY', ...S.settings })}</form>
      <div class="row" style="justify-content:flex-end"><button class="btn btn-primary" data-act="save-co">${icon('check')} Enregistrer</button></div></div></div>`;
  }
  function tabAccount() {
    const u = S.user;
    return `<div class="two-col">
      <div class="card"><div class="card-head"><h3>${icon('user')} Mon profil</h3></div><div class="card-body">
        <div class="row mb-16" style="flex-wrap:nowrap"><div class="avatar" style="width:56px;height:56px;font-size:18px;background:${U.avatarColor(u.username)}">${U.initials(u.full_name)}</div>
          <div><div style="font-weight:800;font-size:16px">${esc(u.full_name)}</div><div class="muted">@${esc(u.username)} · ${esc(S.ROLES[u.role])}</div><div class="muted">${esc(u.email || '')}</div></div></div>
        <div class="setting-row"><div><div class="t">Dernière connexion</div><div class="s">${U.fmtDateTime(u.last_login)}</div></div></div>
        <div class="setting-row"><div><div class="t">Stockage des données</div><div class="s">${S.backend.kind === 'cloud' ? 'Cloud sécurisé (Supabase)' : 'Sur cet appareil'}</div></div></div>
        <div class="setting-row"><div><div class="t">Se déconnecter</div><div class="s">Fermer la session sur cet appareil</div></div><button class="btn btn-soft-danger btn-sm" data-act="logout">${icon('logout')} Déconnexion</button></div>
      </div></div>
      <div class="card"><div class="card-head"><h3>${icon('key')} Changer mon mot de passe</h3></div><div class="card-body">
        <div class="field"><label>Mot de passe actuel</label><div class="input-icon">${icon('lock')}<input class="input has-eye" type="password" id="pw-cur" autocomplete="current-password"><button type="button" class="eye-btn" data-eye="pw-cur">${icon('eye')}</button></div></div>
        <div class="field"><label>Nouveau mot de passe</label><div class="input-icon">${icon('lock')}<input class="input has-eye" type="password" id="pw-new" autocomplete="new-password"><button type="button" class="eye-btn" data-eye="pw-new">${icon('eye')}</button></div><span class="hint">8 caractères minimum, avec lettres et chiffres.</span></div>
        <div class="field"><label>Confirmer</label><div class="input-icon">${icon('lock')}<input class="input has-eye" type="password" id="pw-new2" autocomplete="new-password"><button type="button" class="eye-btn" data-eye="pw-new2">${icon('eye')}</button></div></div>
        <button class="btn btn-primary" data-act="pw">${icon('check')} Mettre à jour</button>
      </div></div></div>`;
  }
  function tabApp() {
    const installed = App.isInstalled();
    return `<div class="two-col">
      <div class="card"><div class="card-head"><h3>${icon('phone2')} Installer l'application</h3></div><div class="card-body">
        <p style="margin-top:0;color:var(--text-2)">Installez AutoGarage Pro sur votre ordinateur, tablette ou téléphone : icône sur l'écran d'accueil, plein écran, ouverture instantanée et fonctionnement hors connexion.</p>
        ${installed ? `<div class="callout green">${icon('check-circle', 16)} L'application est installée sur cet appareil.</div>` : `<button class="btn btn-primary" data-act="install">${icon('download')} Installer sur cet appareil</button>`}
      </div></div>
      <div class="card"><div class="card-head"><h3>${icon('info')} Version</h3></div><div class="card-body">
        <div class="setting-row"><div><div class="t">AutoGarage Pro</div><div class="s">Version ${esc(CFG.version)} du ${U.fmtDate(CFG.releaseDate)}</div></div><button class="btn btn-secondary btn-sm" data-act="update">${icon('refresh')} Vérifier</button></div>
        <div class="setting-row"><div><div class="t">Mode de stockage</div><div class="s">${S.backend.kind === 'cloud' ? 'Cloud — partagé entre les postes' : 'Cet appareil — hors ligne'}</div></div>${CFG.mode === 'ask' ? `<button class="btn btn-secondary btn-sm" data-act="switch-mode">${icon('refresh')} Changer</button>` : ''}</div>
        <div class="setting-row"><div><div class="t">Raccourci clavier</div><div class="s">Ctrl + K : rechercher un véhicule</div></div></div>
      </div></div></div>`;
  }
  function tabData() {
    const local = S.backend.kind === 'local';
    return `<div class="two-col">
      <div class="card"><div class="card-head"><h3>${icon('excel')} Export Excel complet</h3></div><div class="card-body">
        <p style="margin-top:0;color:var(--text-2)">Un classeur avec une feuille par module : véhicules, paiements, voyages, chauffeurs, camions, dépenses et journal.</p>
        <button class="btn btn-primary" data-act="xl-all">${icon('download')} Télécharger le classeur</button></div></div>
      <div class="card"><div class="card-head"><h3>${icon('database')} Sauvegarde</h3></div><div class="card-body">
        ${local ? `<p style="margin-top:0;color:var(--text-2)">Vos données sont sur cet appareil. Exportez une sauvegarde régulièrement (clé USB, Drive…) pour ne rien perdre.</p>
          <div class="row"><button class="btn btn-primary" data-act="backup">${icon('download')} Exporter la sauvegarde</button>
          ${S.can('users') ? `<label class="btn btn-secondary">${icon('upload')} Restaurer<input type="file" accept="application/json,.json" data-import hidden></label>` : ''}</div>
          ${S.can('users') ? `<div class="section-lbl" style="margin-top:22px">Zone sensible</div><button class="btn btn-soft-danger" data-act="wipe">${icon('trash')} Effacer toutes les données de cet appareil</button>` : ''}`
        : `<p style="margin-top:0;color:var(--text-2)">En mode Cloud, vos données sont stockées et sauvegardées automatiquement par Supabase (sauvegardes quotidiennes selon votre offre). L'export Excel ci-contre vous donne aussi une copie lisible.</p>`}
      </div></div></div>`;
  }
  const actions = {
    'save-co': async (b, root) => {
      const data = U.readForm(root.querySelector('[data-co]'), CO_FIELDS); if (!data) return;
      b.disabled = true;
      try { await S.backend.saveSettings(data); Object.assign(S.settings, data); S.applySettings(); await S.log('note', '⚙️', 'Paramètres de l\'entreprise mis à jour'); U.toast('Paramètres enregistrés', 'success'); U.byId('sb-company').textContent = data.company_name; App.render(); }
      catch (e) { U.toast(U.errMsg(e), 'error'); } finally { b.disabled = false; }
    },
    pw: async () => {
      const c = U.byId('pw-cur').value, n = U.byId('pw-new').value, n2 = U.byId('pw-new2').value;
      if (!c) return U.toast('Saisissez votre mot de passe actuel', 'error');
      const issues = U.passwordIssues(n); if (issues.length) return U.toast('Mot de passe trop faible : ' + issues.join(', '), 'error');
      if (n !== n2) return U.toast('Les mots de passe ne correspondent pas', 'error');
      try { await S.backend.changeOwnPassword(S.user.id, c, n); ['pw-cur', 'pw-new', 'pw-new2'].forEach((id) => (U.byId(id).value = '')); U.toast('Mot de passe modifié', 'success'); await S.log('note', '🔑', 'Mot de passe personnel modifié'); }
      catch (e) { U.toast(U.errMsg(e), 'error'); }
    },
    logout: () => App.logout(),
    install: () => App.install(),
    update: async () => { if ('serviceWorker' in navigator) { const r = await navigator.serviceWorker.getRegistration(); if (r) await r.update(); } U.toast('Vous utilisez la dernière version disponible.', 'info'); },
    'switch-mode': async () => {
      if (!(await U.confirm({ title: 'Changer de mode de stockage ?', message: 'Vous serez déconnecté(e) et pourrez choisir « Cloud » ou « Cet appareil » sur l\'écran de connexion. Les données ne sont pas transférées d\'un mode à l\'autre.', okLabel: 'Continuer' }))) return;
      await App.logout();
    },
    'xl-all': () => exportAll(),
    backup: () => { const d = LocalBackend.exportBackup(); U.download(`AutoGaragePro_sauvegarde_${U.today()}.json`, JSON.stringify(d), 'application/json'); U.toast('Sauvegarde exportée', 'success'); },
    wipe: async () => {
      if (!(await U.confirm({ danger: true, title: 'Tout effacer ?', message: 'Toutes les données de cet appareil (véhicules, voyages, utilisateurs…) seront définitivement supprimées. Exportez une sauvegarde avant si nécessaire.', okLabel: 'Tout effacer' }))) return;
      LocalBackend.wipe(); localStorage.removeItem('agp_demo'); location.hash = ''; location.reload();
    },
  };
  async function importBackup(file) {
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!(await U.confirm({ danger: true, title: 'Restaurer cette sauvegarde ?', message: `Les données actuelles de cet appareil seront remplacées par celles du fichier « ${file.name} ».`, okLabel: 'Restaurer' }))) return;
      LocalBackend.importBackup(obj); localStorage.removeItem('agp_demo');
      U.toast('Sauvegarde restaurée — reconnectez-vous', 'success');
      setTimeout(() => App.logout(), 800);
    } catch (e) { U.toast('Restauration impossible : ' + U.errMsg(e), 'error'); }
  }
  function exportAll() {
    const D = S.data;
    U.excel('AutoGaragePro_export_complet', [
      { name: 'Véhicules', headers: ['Plaque', 'Marque', 'Modèle', 'Client', 'Téléphone', 'Statut', 'Entrée', 'Sortie', 'Devis', 'Facturé', 'Payé', 'Reste', 'Travaux'], rows: D.vehicles.map((v) => [v.plate, v.brand, v.model, v.owner_name, v.owner_phone || '', S.VEH_STATUS[v.status].l, U.fmtDate(v.entry_date), v.exit_date ? U.fmtDate(v.exit_date) : '', U.num(v.estimate) || '', U.num(v.final_amount) || '', U.num(v.amount_paid), S.balance(v), v.work_description || '']) },
      { name: 'Voyages', headers: ['N°', 'Départ', 'Destination', 'Chauffeur', 'Camion', 'Date départ', 'Date arrivée', 'Statut', 'Km', 'Fret'], rows: D.trips.map((t) => [t.trip_number || '', t.departure_location, t.arrival_location, S.driverName(t.driver_id), S.truckPlate(t.truck_id), U.fmtDate(t.departure_date), t.arrival_date ? U.fmtDate(t.arrival_date) : '', S.TRIP_STATUS[t.status].l, U.num(t.distance_km), U.num(t.freight_amount)]) },
      { name: 'Chauffeurs', headers: ['Nom', 'Téléphone', 'Permis', 'Expiration', 'Statut'], rows: D.drivers.map((d) => [d.full_name, d.phone || '', d.license_number || '', d.license_expiry ? U.fmtDate(d.license_expiry) : '', S.DRIVER_STATUS[d.status].l]) },
      { name: 'Camions', headers: ['Plaque', 'Marque', 'Modèle', 'Capacité', 'Km', 'Statut', 'Prochain entretien'], rows: D.trucks.map((t) => [t.plate, t.brand || '', t.model || '', t.capacity || '', U.num(t.km), S.TRUCK_STATUS[t.status].l, t.next_service ? U.fmtDate(t.next_service) : '']) },
      { name: 'Dépenses', headers: ['Date', 'Catégorie', 'Description', 'Montant', 'Camion'], rows: D.expenses.map((e) => [U.fmtDate(e.date), (S.category(e.category_id) || {}).name || '', e.description || '', U.num(e.amount), e.truck_id ? S.truckPlate(e.truck_id) : '']) },
      { name: 'Journal', headers: ['Date', 'Type', 'Plaque', 'Message', 'Utilisateur'], rows: D.activity_log.map((l) => [U.fmtDateTime(l.created_at), l.type, l.plate || '', l.message, l.actor || '']) },
    ]);
  }
  Pages.settings = { title: 'Paramètres', icon: 'settings', render: renderSettings, fab: null };

  /* ====================================================================
     À PROPOS
     ==================================================================== */
  function renderAbout(root) {
    const feats = [
      ['car', 'Entrées & sorties', 'Fiche véhicule, statut en temps réel, contrôle de sortie en 6 points.'],
      ['banknote', 'Paiements & factures', 'Encaissements partiels, créances, facture imprimable numérotée.'],
      ['route', 'Voyages', 'Itinéraires, fret, durée, marge par voyage.'],
      ['idcard', 'Chauffeurs', 'Disponibilité automatique, alertes d\'expiration de permis.'],
      ['truck', 'Camions', 'Disponibilité de la flotte, entretiens programmés, coûts.'],
      ['receipt', 'Dépenses', 'Catégories personnalisables, rattachement camion / voyage.'],
      ['chart', 'Rapports', 'Recettes, dépenses, résultat, classements, trésorerie.'],
      ['excel', 'Export Excel', 'Chaque page s\'exporte en un clic.'],
      ['history', 'Traçabilité', 'Journal horodaté de chaque geste, avec son auteur.'],
      ['users', 'Équipe & rôles', 'Invitations par email, 3 niveaux de droits.'],
      ['phone2', 'Mobile & hors ligne', 'Installable sur téléphone et PC, fonctionne sans Internet.'],
      ['shield', 'Sécurité', 'Mots de passe chiffrés, accès contrôlés, compte principal protégé.'],
    ];
    root.innerHTML = `
      <div class="card mb-22"><div class="about-hero">
        <img src="icons/logo.svg" alt="Logo AutoGarage Pro">
        <h2>AutoGarage Pro</h2>
        <div class="muted">Version ${esc(CFG.version)} · ${U.fmtDate(CFG.releaseDate)}</div>
        <p style="max-width:620px;margin:16px auto 0;color:var(--text-2)">La solution tout-en-un pour les garages automobiles et les entreprises de transport : suivez chaque véhicule de son arrivée à sa sortie, encaissez, planifiez vos voyages, maîtrisez vos dépenses et pilotez votre activité grâce à des rapports clairs.</p>
      </div></div>
      <div class="card mb-22"><div class="card-head"><h3>${icon('sparkles')} Fonctionnalités</h3></div><div class="card-body"><div class="feat-grid">
        ${feats.map(([ic, t, d]) => `<div class="feat"><div class="fi">${icon(ic)}</div><div><b>${t}</b><span>${d}</span></div></div>`).join('')}
      </div></div></div>
      <div class="two-col">
        <div class="card"><div class="card-head"><h3>${icon('mail')} Assistance</h3></div><div class="card-body">
          <div class="setting-row"><div><div class="t">Support</div><div class="s">${esc(CFG.supportEmail)}</div></div><a class="btn btn-secondary btn-sm" href="mailto:${esc(CFG.supportEmail)}">${icon('send')} Écrire</a></div>
          <div class="setting-row"><div><div class="t">Votre entreprise</div><div class="s">${esc(S.company())}</div></div></div>
        </div></div>
        <div class="card"><div class="card-head"><h3>${icon('shield')} Mentions</h3></div><div class="card-body" style="color:var(--text-2);font-size:13px">
          <p style="margin-top:0">© ${new Date().getFullYear()} AutoGarage Pro. Tous droits réservés. Toute reproduction, même partielle, du logiciel, de sa marque ou de son logo est interdite sans autorisation écrite.</p>
          <p style="margin-bottom:0">Les données saisies restent la propriété exclusive de l'entreprise utilisatrice. Voir la politique de confidentialité fournie avec votre contrat.</p>
        </div></div>
      </div>`;
  }
  Pages.about = { title: 'À propos', icon: 'info', render: renderAbout, fab: null };
})();
