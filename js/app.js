/* ==========================================================================
   AutoGarage Pro — Démarrage, authentification, navigation
   ========================================================================== */
(function () {
  const CFG = window.AGP_CONFIG;
  const $ = U.byId;
  const Pages = window.Pages;

  const NAV = [
    { sec: 'Principal' }, { id: 'dashboard' },
    { sec: 'Garage' }, { id: 'vehicles' }, { id: 'billing' },
    { sec: 'Transport' }, { id: 'trips' }, { id: 'drivers' }, { id: 'trucks' },
    { sec: 'Gestion' }, { id: 'expenses' }, { id: 'reports' }, { id: 'activity' },
    { sec: 'Administration' }, { id: 'users' }, { id: 'settings' }, { id: 'about' },
  ];
  const BOTTOM = ['dashboard', 'vehicles', 'trips', 'expenses'];

  let current = null;
  let currentParams = {};

  /* ---------- Icônes déclarées dans le HTML ---------- */
  function hydrateIcons(root) {
    U.$$('[data-ic]', root).forEach((el) => {
      const svg = icon(el.dataset.ic);
      if (el.tagName === 'SPAN' && !el.textContent.trim()) el.outerHTML = svg;
      else el.insertAdjacentHTML('afterbegin', svg);
      el.removeAttribute && el.removeAttribute('data-ic');
    });
    U.$$('[data-eye]', root).forEach((b) => { if (!b.innerHTML) b.innerHTML = icon('eye'); });
  }

  /* ---------- Thème ---------- */
  App.setTheme = function (dark) {
    document.body.classList.toggle('dark', !!dark);
    document.documentElement.classList.remove('pre-dark');
    try { localStorage.setItem('agp_theme', dark ? 'dark' : 'light'); } catch (e) { /* ignore */ }
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = dark ? '#0A111E' : '#0B1628';
  };

  /* ---------- Écrans ---------- */
  function show(screen) {
    ['screen-login', 'screen-setup', 'screen-register', 'app'].forEach((id) => ($(id).hidden = id !== screen));
    const boot = $('boot'); if (boot) { boot.style.opacity = 0; setTimeout(() => boot.remove(), 300); }
    window.scrollTo(0, 0);
  }
  function authMsg(id, text, kind) {
    const el = $(id); if (!el) return;
    el.className = 'auth-msg' + (kind ? ' ' + kind : '');
    el.innerHTML = text ? `${icon(kind === 'ok' ? 'check-circle' : kind === 'info' ? 'info' : 'alert', 17)}<span>${U.esc(text)}</span>` : '';
    if (text) requestAnimationFrame(() => el.classList.add('show'));
  }

  /* ---------- Choix du mode de stockage ---------- */
  function getMode() {
    if (CFG.mode === 'cloud' || CFG.mode === 'local') return CFG.mode;
    const p = new URLSearchParams(location.search).get('mode');
    if (p === 'local' || p === 'cloud') return p;
    return localStorage.getItem('agp_mode') || 'cloud';
  }
  async function useMode(mode) {
    if (mode === 'cloud' && !(window.supabase && window.supabase.createClient)) {
      U.toast('Mode Cloud indisponible hors connexion : passage en mode « Cet appareil ».', 'warn');
      mode = 'local';
    }
    try { localStorage.setItem('agp_mode', mode); } catch (e) { /* ignore */ }
    S.backend = mode === 'local' ? LocalBackend : CloudBackend;
    await S.backend.init();
    return mode;
  }
  function renderModeBox() {
    const mode = S.backend.kind;
    U.$$('#mode-box [data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('mode-box').hidden = CFG.mode !== 'ask';
    $('mode-desc').textContent = mode === 'cloud'
      ? 'Données partagées en ligne entre tous les postes de votre équipe.'
      : 'Données enregistrées uniquement sur cet appareil — fonctionne sans Internet.';
    const hint = $('demo-hint');
    const isDemo = mode === 'local' && localStorage.getItem('agp_demo') === '1';
    hint.hidden = !isDemo;
    if (isDemo) hint.innerHTML = `Démonstration : identifiant <code>admin</code> · mot de passe <code>Demo@2026</code>`;
  }

  /* ---------- Connexion ---------- */
  async function showLogin(msg, kind) {
    if (S.backend.kind === 'local' && !S.backend.hasUsers()) return showSetup();
    renderModeBox();
    show('screen-login');
    authMsg('login-msg', msg || '', kind);
    setTimeout(() => { if (window.innerWidth > 720) $('l-user').focus(); }, 80);
  }
  async function onLogin(e) {
    e.preventDefault();
    const u = $('l-user').value.trim(), p = $('l-pass').value;
    authMsg('login-msg', '');
    if (!u || !p) return authMsg('login-msg', 'Veuillez saisir votre identifiant et votre mot de passe.');
    const btn = $('login-btn'); const html = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Connexion…';
    try {
      S.user = await S.backend.signIn(u, p, $('l-remember').checked);
      $('l-pass').value = '';
      await enterApp();
    } catch (err) {
      authMsg('login-msg', U.errMsg(err));
    } finally { btn.disabled = false; btn.innerHTML = html; }
  }

  /* ---------- Premier démarrage local ---------- */
  function showSetup() { show('screen-setup'); authMsg('setup-msg', ''); }
  async function onSetupDemo() {
    const b = $('setup-demo'); b.disabled = true; b.innerHTML = '<span class="spinner"></span> Préparation des données…';
    try {
      await LocalBackend.seedDemo();
      localStorage.setItem('agp_demo', '1');
      S.user = await LocalBackend.signIn('admin', 'Demo@2026', false);
      await enterApp();
      U.toast('Bienvenue dans la démonstration AutoGarage Pro !', 'success');
    } catch (e) { authMsg('setup-msg', U.errMsg(e)); }
    finally { b.disabled = false; b.innerHTML = `${icon('sparkles')} Explorer la démonstration`; }
  }
  async function onSetupCreate(e) {
    e.preventDefault();
    const full_name = $('s-name').value.trim(), username = $('s-user').value.trim(), email = $('s-email').value.trim(), password = $('s-pass').value;
    if (!full_name || !username || !password) return authMsg('setup-msg', 'Nom, identifiant et mot de passe sont obligatoires.');
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) return authMsg('setup-msg', "L'identifiant doit contenir 3 à 30 caractères (lettres, chiffres, . _ -).");
    const issues = U.passwordIssues(password);
    if (issues.length) return authMsg('setup-msg', 'Mot de passe trop faible : ' + issues.join(', ') + '.');
    try {
      await LocalBackend.createFirstAdmin({ full_name, username, email, password });
      localStorage.removeItem('agp_demo');
      S.user = await LocalBackend.signIn(username, password, true);
      await enterApp();
      U.toast('Votre espace est prêt. Commencez par renseigner votre garage dans Paramètres.', 'success', 5000);
    } catch (err) { authMsg('setup-msg', U.errMsg(err)); }
  }

  /* ---------- Invitation ---------- */
  let inviteToken = null;
  async function showRegister(token) {
    inviteToken = token;
    show('screen-register');
    $('reg-loading').hidden = false; $('reg-invalid').hidden = true; $('reg-form').hidden = true; $('reg-done').hidden = true;
    try {
      const inv = await S.backend.verifyInvitation(token);
      $('reg-name').textContent = inv.full_name.split(' ')[0];
      $('reg-email').textContent = inv.email;
      $('reg-role').textContent = S.ROLES[inv.role] || inv.role;
      $('reg-form').hidden = false;
      const suggestion = U.normalize(inv.full_name).replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 24);
      $('r-user').value = suggestion;
    } catch (e) {
      $('reg-invalid').hidden = false;
      $('reg-invalid-msg').textContent = U.errMsg(e);
    } finally { $('reg-loading').hidden = true; }
  }
  async function onRegister(e) {
    e.preventDefault();
    const user = $('r-user').value.trim(), p1 = $('r-pass').value, p2 = $('r-pass2').value;
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(user)) return authMsg('reg-msg', "L'identifiant doit contenir 3 à 30 caractères (lettres, chiffres, . _ -).");
    const issues = U.passwordIssues(p1);
    if (issues.length) return authMsg('reg-msg', 'Mot de passe trop faible : ' + issues.join(', ') + '.');
    if (p1 !== p2) return authMsg('reg-msg', 'Les deux mots de passe ne correspondent pas.');
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      await S.backend.acceptInvitation(inviteToken, user, p1);
      $('reg-form').hidden = true; $('reg-done').hidden = false;
      history.replaceState(null, '', location.pathname);
    } catch (err) { authMsg('reg-msg', U.errMsg(err)); }
    finally { btn.disabled = false; }
  }

  /* ---------- Entrée dans l'application ---------- */
  async function enterApp() {
    show('app');
    renderUser();
    buildNav();
    const banner = $('mode-banner');
    const demo = S.backend.kind === 'local' && localStorage.getItem('agp_demo') === '1';
    banner.hidden = !demo && S.backend.kind !== 'local';
    banner.className = 'mode-banner' + (demo ? '' : ' offline-banner');
    banner.innerHTML = demo
      ? `${icon('sparkles')}<span>Mode démonstration — les données sont fictives et restent sur cet appareil.</span>`
      : `${icon('device')}<span>Mode « Cet appareil » — pensez à exporter régulièrement une sauvegarde (Paramètres).</span>`;
    $('page').innerHTML = `<div class="card card-pad"><div class="skeleton" style="width:40%;margin-bottom:14px"></div><div class="skeleton" style="width:80%;margin-bottom:10px"></div><div class="skeleton" style="width:65%"></div></div>`;
    try { await S.refresh(); }
    catch (e) { U.toast('Chargement des données impossible : ' + U.errMsg(e), 'error'); }
    $('sb-company').textContent = S.settings.company_name || 'Gestion de garage';
    $('footer-meta').textContent = `v${CFG.version} · ${S.backend.kind === 'cloud' ? 'Cloud' : 'Local'}${S.settings.company_name ? ' · ' + S.settings.company_name : ''}`;
    route();
  }
  function renderUser() {
    const u = S.user; if (!u) return;
    const ini = U.initials(u.full_name || u.username), col = U.avatarColor(u.username);
    ['sb-av', 'tb-av'].forEach((id) => { $(id).textContent = ini; $(id).style.background = col; });
    $('sb-name').textContent = u.full_name || u.username; $('tb-name').textContent = (u.full_name || u.username).split(' ')[0];
    $('sb-role').textContent = S.ROLES[u.role] || u.role; $('tb-role').textContent = S.ROLES[u.role] || u.role;
  }
  App.logout = async function () {
    try { await S.backend.signOut(); } catch (e) { /* ignore */ }
    S.user = null; U.closeAllModals();
    location.hash = '';
    showLogin('Vous êtes déconnecté(e).', 'info');
  };

  /* ---------- Navigation ---------- */
  function allowed(id) { const p = Pages[id]; return p && (!p.perm || S.can(p.perm)); }
  function badgeFor(id) {
    const d = S.data;
    if (id === 'vehicles') { const n = d.vehicles.filter((v) => v.status !== 'departed').length; return n ? `<span class="pill">${n}</span>` : ''; }
    if (id === 'billing') { const n = d.vehicles.filter((v) => v.status === 'departed' && S.balance(v) > 0).length; return n ? `<span class="pill warn">${n}</span>` : ''; }
    if (id === 'trips') { const n = d.trips.filter((t) => t.status === 'in_progress').length; return n ? `<span class="pill">${n}</span>` : ''; }
    if (id === 'users') { const n = d.invitations.filter((i) => i.status === 'pending').length; return n ? `<span class="pill">${n}</span>` : ''; }
    return '';
  }
  function buildNav() {
    let html = '', pendingSec = null;
    NAV.forEach((n) => {
      if (n.sec) { pendingSec = n.sec; return; }
      if (!allowed(n.id)) return;
      if (pendingSec) { html += `<div class="sb-section">${pendingSec}</div>`; pendingSec = null; }
      const p = Pages[n.id];
      html += `<button class="nav-item${current === n.id ? ' on' : ''}" data-go="${n.id}">${icon(p.icon)}<span>${U.esc(p.title)}</span>${badgeFor(n.id)}</button>`;
    });
    $('nav').innerHTML = html;
    $('bottom-nav').innerHTML = BOTTOM.filter(allowed).map((id) => `<button data-go="${id}" class="${current === id ? 'on' : ''}">${icon(Pages[id].icon)}<span>${U.esc(Pages[id].short || Pages[id].title)}</span></button>`).join('')
      + `<button data-open-menu>${icon('grid')}<span>Menu</span></button>`;
  }
  App.go = function (id, params) {
    const q = params ? '?' + new URLSearchParams(params).toString() : '';
    const target = `#/${id}${q}`;
    if (location.hash === target) route(); else location.hash = target;
  };
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [id, qs] = h.split('?');
    return { id: id || 'dashboard', params: Object.fromEntries(new URLSearchParams(qs || '')) };
  }
  function route() {
    if (!S.user) return;
    let { id, params } = parseHash();
    if (!Pages[id]) id = 'dashboard';
    if (!allowed(id)) { U.toast('Accès réservé à un rôle supérieur.', 'warn'); id = 'dashboard'; }
    current = id; currentParams = params;
    const p = Pages[id];
    $('tb-title').textContent = p.title;
    $('tb-crumb').textContent = `${S.company()} · ${U.fmtLongDate(new Date())}`;
    document.title = `${p.title} · AutoGarage Pro`;
    closeSidebar(); closeFabMenu();
    buildNav();
    App.render();
    $('page').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  App.render = function () {
    if (!current) return;
    const p = Pages[current];
    const root = $('page');
    try { p.render(root, currentParams); }
    catch (e) { console.error(e); root.innerHTML = U.emptyState('alert', 'Erreur d\'affichage', U.errMsg(e)); }
    hydrateIcons(root);
    // Export Excel contextuel
    $('tb-excel').hidden = !(p.excel && S.can('export'));
    // Bouton flottant contextuel
    const fab = typeof p.fab === 'function' ? p.fab() : p.fab;
    $('fab-wrap').hidden = !fab;
    if (fab) {
      $('fab-ic').innerHTML = icon(fab.icon || 'plus');
      $('fab-lbl').textContent = fab.label;
      $('fab').title = fab.label; $('fab').setAttribute('aria-label', fab.label);
      $('fab').onclick = () => {
        if (fab.menu) { const m = $('fab-menu'); if (m.hidden) openFabMenu(fab.menu); else closeFabMenu(); }
        else fab.action();
      };
    }
  };
  App.current = () => current;
  App.refresh = async function (silent) {
    try { await S.refresh(); buildNav(); App.render(); if (!silent) U.toast('Données actualisées', 'info'); }
    catch (e) { U.toast(U.errMsg(e), 'error'); }
  };
  /** Après une modification : met à jour la navigation et la page sans recharger le serveur. */
  App.changed = function () { buildNav(); App.render(); };

  function openFabMenu(items) {
    const m = $('fab-menu');
    m.innerHTML = items.map((it, i) => `<button data-fab-i="${i}">${icon(it.icon)} ${U.esc(it.label)}</button>`).join('');
    m.hidden = false; $('fab').classList.add('open');
    U.$$('[data-fab-i]', m).forEach((b) => (b.onclick = () => { closeFabMenu(); items[+b.dataset.fabI].action(); }));
  }
  function closeFabMenu() { const m = $('fab-menu'); if (m) { m.hidden = true; $('fab').classList.remove('open'); } }

  function openSidebar() { $('sidebar').classList.add('open'); $('sb-backdrop').classList.add('show'); }
  function closeSidebar() { $('sidebar').classList.remove('open'); $('sb-backdrop').classList.remove('show'); }

  /* ---------- PWA ---------- */
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; S.emit('install'); });
  window.addEventListener('appinstalled', () => { installEvt = null; U.toast('Application installée sur cet appareil 🎉', 'success'); S.emit('install'); });
  App.canInstall = () => !!installEvt;
  App.isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  App.install = async function () {
    if (!installEvt) {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      U.modal({ size: 'sm', title: 'Installer l\'application', icon: 'download', body: ios
        ? '<p>Sur iPhone / iPad : touchez <b>Partager</b> puis <b>« Sur l\'écran d\'accueil »</b>.</p>'
        : '<p>Ouvrez le menu de votre navigateur (⋮) puis choisissez <b>« Installer l\'application »</b> ou <b>« Ajouter à l\'écran d\'accueil »</b>.</p><p class="muted">Sur Android, un fichier APK peut aussi être généré : voir le Guide d\'installation.</p>',
        foot: '<button class="btn btn-primary" data-close>Compris</button>' });
      return;
    }
    installEvt.prompt();
    await installEvt.userChoice; installEvt = null; S.emit('install');
  };
  /** Vercel Analytics & Speed Insights (uniquement une fois en ligne sur Vercel). */
  function vercelInsights() {
    if (!/^https?:$/.test(location.protocol) || /^(localhost|127\.|192\.168\.|\[::1\])/.test(location.hostname)) return;
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };
    ['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js'].forEach((src) => { const s = document.createElement('script'); s.defer = true; s.src = src; document.head.appendChild(s); });
  }
  function registerSW() {
    vercelInsights();
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w && w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) U.toast('Nouvelle version disponible : rechargez la page pour en profiter.', 'info', 7000);
        });
      });
    }).catch((e) => console.info('Service worker non enregistré :', e.message));
  }

  /* ---------- Évènements globaux ---------- */
  function bind() {
    $('login-form').addEventListener('submit', onLogin);
    $('setup-form').addEventListener('submit', onSetupCreate);
    $('setup-demo').addEventListener('click', onSetupDemo);
    $('reg-form').addEventListener('submit', onRegister);
    document.addEventListener('click', (e) => {
      const eye = e.target.closest('[data-eye]');
      if (eye) { const inp = $(eye.dataset.eye); const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; eye.innerHTML = icon(show ? 'eye-off' : 'eye'); eye.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'); inp.focus(); return; }
      const back = e.target.closest('[data-back-login]');
      if (back) { history.replaceState(null, '', location.pathname); showLogin(); return; }
      const m = e.target.closest('#mode-box [data-mode]');
      if (m) { useMode(m.dataset.mode).then(() => showLogin()); return; }
      const g = e.target.closest('[data-go]');
      if (g) { e.preventDefault(); App.go(g.dataset.go, g.dataset.params ? JSON.parse(g.dataset.params) : undefined); return; }
      if (e.target.closest('[data-open-menu]')) { openSidebar(); return; }
      if (!e.target.closest('.fab-wrap')) closeFabMenu();
    });
    $('tb-menu').onclick = openSidebar;
    $('sb-backdrop').onclick = closeSidebar;
    $('sb-logout').onclick = () => U.confirm({ title: 'Se déconnecter ?', message: 'Vous devrez saisir à nouveau vos identifiants.', okLabel: 'Se déconnecter', icon: 'logout' }).then((ok) => ok && App.logout());
    $('tb-user').onclick = () => App.go('settings', { tab: 'account' });
    $('tb-refresh').onclick = () => App.refresh();
    $('tb-excel').onclick = () => { const p = Pages[current]; if (p && p.excel) p.excel(); };
    const doSearch = U.debounce((v) => { if (current !== 'vehicles') App.go('vehicles', { q: v }); else S.emit('search:' + v); }, 300);
    $('tb-search').addEventListener('input', (e) => doSearch(e.target.value));
    window.addEventListener('hashchange', route);
    window.addEventListener('online', () => U.toast('Connexion Internet rétablie', 'success'));
    window.addEventListener('offline', () => U.toast(S.backend && S.backend.kind === 'cloud' ? 'Hors connexion : les modifications échoueront jusqu\'au retour du réseau.' : 'Hors connexion — le mode local continue de fonctionner.', 'warn', 6000));
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && S.user) { e.preventDefault(); const s = $('tb-search'); if (s.offsetParent) s.focus(); }
    });
  }

  /* ---------- Démarrage ---------- */
  async function boot() {
    App.setTheme(localStorage.getItem('agp_theme') === 'dark');
    U.$$('.yr').forEach((e) => (e.textContent = new Date().getFullYear()));
    hydrateIcons(document);
    bind();
    registerSW();
    S.on((w) => { if (w === 'install' && current === 'settings') App.render(); });
    const params = new URLSearchParams(location.search);
    await useMode(getMode());
    if (params.get('invite')) return showRegister(params.get('invite'));
    try { S.user = await S.backend.getSession(); } catch (e) { S.user = null; }
    if (S.user) {
      const legacyPage = params.get('page');
      if (legacyPage && !location.hash) location.hash = '#/' + legacyPage;
      return enterApp();
    }
    showLogin();
  }
  document.addEventListener('DOMContentLoaded', boot);
})();
