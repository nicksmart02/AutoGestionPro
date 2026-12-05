/* ==========================================================================
   AutoGarage Pro — Moteur de données LOCAL (hors ligne, sur l'appareil)
   Les données sont stockées dans le navigateur (localStorage).
   ========================================================================== */
(function () {
  const KEY = 'agp_local_db_v1';
  const SESSION = 'agp_local_session';
  const TABLES = ['vehicles', 'activity_log', 'trips', 'drivers', 'trucks', 'expenses', 'expense_categories', 'app_users', 'invitations'];

  let db = null;

  function blank() {
    const d = { meta: { created_at: U.nowISO(), version: 1, seq: {} }, settings: {} };
    TABLES.forEach((t) => (d[t] = []));
    return d;
  }
  function load() {
    try { db = JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { db = null; }
    if (!db) db = blank();
    TABLES.forEach((t) => (db[t] = db[t] || []));
    db.settings = db.settings || {};
    db.meta = db.meta || { seq: {} };
    db.meta.seq = db.meta.seq || {};
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { throw new Error("Stockage de l'appareil plein : exportez une sauvegarde puis libérez de l'espace."); }
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const strip = (u) => { const c = clone(u); delete c.password_hash; delete c.salt; return c; };

  function nextTripNumber() {
    const y = new Date().getFullYear();
    const k = 'trip_' + y;
    db.meta.seq[k] = (db.meta.seq[k] || db.trips.filter((t) => String(t.trip_number || '').includes('-' + y + '-')).length) + 1;
    return `VOY-${y}-${String(db.meta.seq[k]).padStart(4, '0')}`;
  }
  function nextInvoiceNumber() {
    const y = new Date().getFullYear();
    const k = 'inv_' + y;
    db.meta.seq[k] = (db.meta.seq[k] || 0) + 1;
    return `FAC-${y}-${String(db.meta.seq[k]).padStart(4, '0')}`;
  }

  const L = {
    kind: 'local',
    label: 'Local (cet appareil)',

    async init() { load(); },
    hasUsers() { load(); return db.app_users.length > 0; },

    /* ----- Authentification ----- */
    async getSession() {
      load();
      const id = sessionStorage.getItem(SESSION) || localStorage.getItem(SESSION);
      if (!id) return null;
      const u = db.app_users.find((x) => x.id === id && x.is_active);
      return u ? strip(u) : null;
    },
    async signIn(login, password, remember) {
      load();
      const l = String(login || '').trim().toLowerCase();
      const u = db.app_users.find((x) => x.username.toLowerCase() === l || (x.email || '').toLowerCase() === l);
      if (!u) throw new Error('Identifiant ou mot de passe incorrect.');
      const h = await U.hashPassword(password, u.salt);
      if (h !== u.password_hash) throw new Error('Identifiant ou mot de passe incorrect.');
      if (!u.is_active) throw new Error('Ce compte est désactivé. Contactez votre administrateur.');
      u.last_login = U.nowISO(); persist();
      sessionStorage.setItem(SESSION, u.id);
      if (remember) localStorage.setItem(SESSION, u.id); else localStorage.removeItem(SESSION);
      return strip(u);
    },
    async signOut() { sessionStorage.removeItem(SESSION); localStorage.removeItem(SESSION); },
    async changeOwnPassword(userId, current, next) {
      load();
      const u = db.app_users.find((x) => x.id === userId);
      if (!u) throw new Error('Utilisateur introuvable');
      if ((await U.hashPassword(current, u.salt)) !== u.password_hash) throw new Error('Mot de passe actuel incorrect.');
      u.salt = U.token(12); u.password_hash = await U.hashPassword(next, u.salt); persist();
    },
    async createFirstAdmin({ full_name, username, email, password }) {
      load();
      if (db.app_users.length) throw new Error('Un administrateur existe déjà.');
      const salt = U.token(12);
      const u = { id: U.uid(), username: username.toLowerCase(), full_name, email: email || null, role: 'admin', is_active: true, is_protected: true, salt, password_hash: await U.hashPassword(password, salt), created_at: U.nowISO(), last_login: null };
      db.app_users.push(u);
      if (!db.expense_categories.length) DEFAULT_CATS.forEach((c) => db.expense_categories.push({ id: U.uid(), ...c, created_at: U.nowISO() }));
      persist();
      return strip(u);
    },

    /* ----- Données ----- */
    async loadAll() {
      load();
      const out = {};
      TABLES.forEach((t) => (out[t] = clone(db[t])));
      out.app_users = db.app_users.map(strip);
      out.settings = clone(db.settings);
      return out;
    },
    async insert(table, row) {
      load();
      const r = { id: U.uid(), created_at: U.nowISO(), updated_at: U.nowISO(), ...row };
      if (table === 'trips' && !r.trip_number) r.trip_number = nextTripNumber();
      if (table === 'vehicles' && r.plate && db.vehicles.some((v) => v.plate === r.plate && v.status !== 'departed')) throw new Error('Un véhicule avec cette plaque est déjà présent au garage.');
      if (table === 'trucks' && db.trucks.some((t) => t.plate === r.plate)) throw new Error('Plaque déjà utilisée par un autre camion.');
      db[table].push(r); persist();
      return clone(r);
    },
    async update(table, id, patch) {
      load();
      const r = db[table].find((x) => x.id === id);
      if (!r) throw new Error('Élément introuvable (déjà supprimé ?)');
      if (table === 'trucks' && patch.plate && db.trucks.some((t) => t.plate === patch.plate && t.id !== id)) throw new Error('Plaque déjà utilisée par un autre camion.');
      Object.assign(r, patch, { updated_at: U.nowISO() }); persist();
      return clone(r);
    },
    async remove(table, id) {
      load();
      if (table === 'expense_categories' && db.expenses.some((e) => e.category_id === id)) throw new Error('Catégorie utilisée par des dépenses : réaffectez-les avant suppression.');
      db[table] = db[table].filter((x) => x.id !== id);
      if (table === 'drivers') db.trips.forEach((t) => { if (t.driver_id === id) t.driver_id = null; });
      if (table === 'trucks') { db.trips.forEach((t) => { if (t.truck_id === id) t.truck_id = null; }); db.expenses.forEach((e) => { if (e.truck_id === id) e.truck_id = null; }); }
      if (table === 'trips') db.expenses.forEach((e) => { if (e.trip_id === id) e.trip_id = null; });
      if (table === 'vehicles') db.activity_log.forEach((l) => { if (l.vehicle_id === id) l.vehicle_id = null; });
      persist();
    },
    async saveSettings(map) { load(); Object.assign(db.settings, map); persist(); return clone(db.settings); },
    async nextInvoiceNumber() { load(); const n = nextInvoiceNumber(); persist(); return n; },

    /* ----- Utilisateurs ----- */
    async inviteUser({ full_name, email, role }, appUrl) {
      load();
      if (db.app_users.some((u) => (u.email || '').toLowerCase() === email.toLowerCase())) throw new Error('Un compte existe déjà avec cet email.');
      const inv = { id: U.uid(), email, full_name, role, token: U.token(20), status: 'pending', created_at: U.nowISO(), expires_at: new Date(Date.now() + 7 * 86400000).toISOString() };
      db.invitations.push(inv); persist();
      return { invitation: clone(inv), emailSent: false, link: `${appUrl}?invite=${inv.token}&mode=local`, reason: "En mode local, aucun email n'est envoyé : transmettez le lien à la personne (sur cet appareil)." };
    },
    async revokeInvitation(id) { load(); const i = db.invitations.find((x) => x.id === id); if (i) i.status = 'revoked'; persist(); },
    async updateUser(id, patch) {
      load();
      const u = db.app_users.find((x) => x.id === id);
      if (!u) throw new Error('Utilisateur introuvable');
      if (u.is_protected && (patch.role && patch.role !== 'admin' || patch.is_active === false)) throw new Error("Le compte administrateur principal ne peut pas être rétrogradé ni désactivé.");
      Object.assign(u, patch); persist(); return strip(u);
    },
    async setUserPassword(id, pw) { load(); const u = db.app_users.find((x) => x.id === id); if (!u) throw new Error('Utilisateur introuvable'); u.salt = U.token(12); u.password_hash = await U.hashPassword(pw, u.salt); persist(); },
    async deleteUser(id) {
      load();
      const u = db.app_users.find((x) => x.id === id);
      if (u && u.is_protected) throw new Error("Le compte administrateur principal ne peut pas être supprimé.");
      db.app_users = db.app_users.filter((x) => x.id !== id); persist();
    },
    async verifyInvitation(token) {
      load();
      const inv = db.invitations.find((x) => x.token === token);
      if (!inv || inv.status !== 'pending') throw new Error("Ce lien d'invitation n'est plus valide.");
      if (new Date(inv.expires_at) < new Date()) { inv.status = 'expired'; persist(); throw new Error("Ce lien d'invitation a expiré. Demandez-en un nouveau."); }
      return { full_name: inv.full_name, email: inv.email, role: inv.role };
    },
    async acceptInvitation(token, username, password) {
      await L.verifyInvitation(token);
      const inv = db.invitations.find((x) => x.token === token);
      if (db.app_users.some((u) => u.username.toLowerCase() === username.toLowerCase())) throw new Error('Cet identifiant est déjà pris.');
      const salt = U.token(12);
      db.app_users.push({ id: U.uid(), username: username.toLowerCase(), full_name: inv.full_name, email: inv.email, role: inv.role, is_active: true, is_protected: false, salt, password_hash: await U.hashPassword(password, salt), created_at: U.nowISO(), last_login: null });
      inv.status = 'accepted'; inv.accepted_at = U.nowISO(); persist();
    },

    /* ----- Sauvegarde ----- */
    exportBackup() { load(); const c = clone(db); c.meta.exported_at = U.nowISO(); return c; },
    importBackup(obj) {
      if (!obj || typeof obj !== 'object' || !Array.isArray(obj.vehicles) || !Array.isArray(obj.app_users)) throw new Error('Fichier de sauvegarde invalide.');
      if (!obj.app_users.some((u) => u.role === 'admin' && u.is_active)) throw new Error('La sauvegarde ne contient aucun administrateur actif.');
      db = obj; TABLES.forEach((t) => (db[t] = db[t] || [])); persist();
    },
    wipe() { localStorage.removeItem(KEY); localStorage.removeItem(SESSION); sessionStorage.removeItem(SESSION); db = blank(); },
    async seedDemo() { db = await buildDemo(); persist(); },
  };

  /* ======================================================================
     Données de démonstration (dates calculées par rapport à aujourd'hui)
     ====================================================================== */
  const DEFAULT_CATS = [
    { name: 'Carburant', icon: '⛽', color: '#D97706' },
    { name: 'Entretien', icon: '🛠️', color: '#0E9F6E' },
    { name: 'Réparation', icon: '🔧', color: '#E11D48' },
    { name: 'Pièces détachées', icon: '⚙️', color: '#7C3AED' },
    { name: 'Pneumatiques', icon: '🛞', color: '#0284C7' },
    { name: 'Péage & frais de route', icon: '🛣️', color: '#64748B' },
    { name: 'Assurance', icon: '🛡️', color: '#0891B2' },
    { name: 'Salaires & primes', icon: '👷', color: '#4F46E5' },
  ];
  L.DEFAULT_CATS = DEFAULT_CATS;

  async function buildDemo() {
    const d = blank();
    const now = new Date();
    const day = (n) => U.isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
    const ts = (n, h) => { const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, h || 9, (n * 7) % 60); return x.toISOString(); };
    const id = () => U.uid();
    const mkUser = async (username, full_name, email, role, pw, prot, lastDays) => {
      const salt = U.token(12);
      return { id: id(), username, full_name, email, role, is_active: true, is_protected: !!prot, salt, password_hash: await U.hashPassword(pw, salt), created_at: ts(200 - lastDays), last_login: lastDays === null ? null : ts(lastDays, 8) };
    };
    d.app_users.push(await mkUser('admin', 'Kossi Mensah', 'admin@garage-demo.tg', 'admin', 'Demo@2026', true, 0));
    d.app_users.push(await mkUser('afi', 'Afi Agbeko', 'afi.agbeko@garage-demo.tg', 'manager', 'Demo@2026', false, 1));
    d.app_users.push(await mkUser('yao', 'Yao Amouzou', 'yao.amouzou@garage-demo.tg', 'agent', 'Demo@2026', false, 3));
    d.invitations.push({ id: id(), email: 'edem.kodjo@garage-demo.tg', full_name: 'Edem Kodjo', role: 'agent', token: U.token(20), status: 'pending', created_at: ts(1), expires_at: new Date(Date.now() + 6 * 86400000).toISOString() });

    d.settings = { company_name: 'Garage Central Lomé', company_phone: '+228 90 00 00 00', company_email: 'contact@garage-demo.tg', company_address: 'Bd du 13 Janvier, Lomé — Togo', company_taxid: 'NIF 1000000000', currency: 'FCFA', date_format: 'DD/MM/YYYY', invoice_footer: 'Merci de votre confiance. Pièces garanties 3 mois.' };

    const C = DEFAULT_CATS.map((c) => ({ id: id(), ...c, created_at: ts(200) }));
    d.expense_categories = C;
    const cat = (n) => C.find((c) => c.name === n).id;

    const V = [
      ['TG-4521-AB', 'Toyota', 'Corolla', 2017, 128450, 'Gris', 'Komlan Adjo', '+228 90 12 34 56', 'present', 1, 85000, 'Vidange + filtres, contrôle freins'],
      ['TG-7782-BC', 'Hyundai', 'Tucson', 2019, 76200, 'Blanc', 'Ama Dossou', '+228 91 22 45 67', 'repair', 3, 340000, 'Remplacement embrayage complet'],
      ['TG-1209-AK', 'Mercedes', 'C200', 2015, 154300, 'Noir', 'Société TransCo', '+228 22 21 00 11', 'waiting', 5, 520000, 'Diagnostic boîte auto — attente pièce'],
      ['TG-3388-CD', 'Peugeot', '308', 2018, 99100, 'Bleu', 'Kafui Lawson', '+228 93 44 11 22', 'repair', 2, 210000, 'Train avant + parallélisme'],
      ['TG-9001-ZZ', 'Kia', 'Sportage', 2021, 41200, 'Rouge', 'Sena Akakpo', '+228 99 55 66 77', 'present', 0, 60000, 'Révision 40 000 km'],
      ['TG-2244-AE', 'Nissan', 'Navara', 2016, 188700, 'Blanc', 'Agro Plus SARL', '+228 22 55 77 88', 'waiting', 4, 410000, 'Turbo à remplacer'],
      ['TG-5150-FA', 'Toyota', 'Hilux', 2020, 64800, 'Gris', 'Mawuli Ahiako', '+228 90 77 88 99', 'present', 1, 45000, 'Changement plaquettes'],
    ];
    const departed = [
      ['TG-6612-BB', 'Honda', 'Civic', 2014, 201000, 'Argent', 'Délali Soglo', '+228 90 66 55 44', 3, 1, 175000, 175000, 'cash', 'Courroie de distribution'],
      ['TG-8820-CA', 'Renault', 'Duster', 2019, 88000, 'Orange', 'Efua Mensah', '+228 92 11 22 33', 4, 0, 95000, 95000, 'mobile', 'Climatisation'],
      ['TG-4410-DD', 'Toyota', 'RAV4', 2018, 102000, 'Noir', 'Lomé Logistique', '+228 22 33 44 55', 20, 15, 640000, 400000, 'virement', 'Moteur — joint de culasse'],
      ['TG-3001-EE', 'Dacia', 'Logan', 2017, 143000, 'Blanc', 'Kodjo Abalo', '+228 96 12 12 12', 6, 0, 120000, 0, 'credit', 'Suspension arrière'],
      ['TG-7007-FF', 'Ford', 'Ranger', 2022, 30500, 'Bleu', 'BTP Horizon', '+228 22 90 90 90', 40, 35, 260000, 260000, 'card', 'Révision + pneus'],
      ['TG-1515-GG', 'Suzuki', 'Swift', 2020, 54000, 'Rouge', 'Yawa Tetteh', '+228 98 77 66 55', 70, 66, 70000, 70000, 'cash', 'Batterie + alternateur'],
      ['TG-2626-HH', 'Toyota', 'Land Cruiser', 2015, 260000, 'Beige', 'ONG Espoir', '+228 22 40 40 40', 100, 95, 890000, 890000, 'virement', 'Boîte de transfert'],
      ['TG-3737-JJ', 'Mitsubishi', 'L200', 2018, 175000, 'Blanc', 'Agro Plus SARL', '+228 22 55 77 88', 130, 126, 330000, 330000, 'cheque', 'Injecteurs'],
      ['TG-4848-KK', 'Hyundai', 'i10', 2021, 22000, 'Vert', 'Akossiwa Djossou', '+228 91 91 91 91', 160, 158, 55000, 55000, 'mobile', 'Vidange'],
    ];
    const checklist = ['Travaux terminés et vérifiés', 'Essai routier effectué', 'Véhicule nettoyé', 'Facture remise au client', 'Clés et papiers rendus', 'Bon de sortie signé'];
    V.forEach((x) => {
      const v = { id: id(), plate: x[0], brand: x[1], model: x[2], year: x[3], km: x[4], color: x[5], owner_name: x[6], owner_phone: x[7], owner_email: null, status: x[8], entry_date: day(x[9]), estimate: x[10], work_description: x[11], notes: null, final_amount: null, amount_paid: 0, payment_status: null, payment_method: null, exit_date: null, exit_time: null, checklist: null, created_at: ts(x[9], 8), updated_at: ts(x[9], 8) };
      d.vehicles.push(v);
      d.activity_log.push({ id: id(), vehicle_id: v.id, plate: v.plate, type: 'arrival', emoji: '🚗', message: `Entrée au garage — ${v.brand} ${v.model} (${v.owner_name})`, actor: 'Yao Amouzou', created_at: ts(x[9], 8) });
      if (x[8] === 'repair') d.activity_log.push({ id: id(), vehicle_id: v.id, plate: v.plate, type: 'repair', emoji: '🔧', message: 'Statut → En réparation', actor: 'Afi Agbeko', created_at: ts(x[9], 11) });
      if (x[8] === 'waiting') d.activity_log.push({ id: id(), vehicle_id: v.id, plate: v.plate, type: 'note', emoji: '⏳', message: 'Statut → En attente (pièces commandées)', actor: 'Afi Agbeko', created_at: ts(x[9], 15) });
    });
    let invSeq = 0;
    departed.forEach((x) => {
      const [plate, brand, model, year, km, color, owner, phone, inDays, outDays, final, paid, pm, work] = x;
      invSeq++;
      const status = paid >= final ? 'paid' : paid > 0 ? 'partial' : 'pending';
      const v = { id: id(), plate, brand, model, year, km, color, owner_name: owner, owner_phone: phone, owner_email: null, status: 'departed', entry_date: day(inDays), exit_date: day(outDays), exit_time: '16:30', estimate: final, final_amount: final, amount_paid: paid, payment_status: status, payment_method: pm, work_description: work, notes: null, invoice_number: `FAC-${new Date().getFullYear()}-${String(invSeq).padStart(4, '0')}`, checklist: checklist.map((l, i) => ({ label: l, checked: i < 5 || status === 'paid' })), created_at: ts(inDays, 8), updated_at: ts(outDays, 16) };
      d.vehicles.push(v);
      d.activity_log.push({ id: id(), vehicle_id: v.id, plate, type: 'arrival', emoji: '🚗', message: `Entrée au garage — ${brand} ${model} (${owner})`, actor: 'Yao Amouzou', created_at: ts(inDays, 8) });
      d.activity_log.push({ id: id(), vehicle_id: v.id, plate, type: 'departure', emoji: '🏁', message: `Sortie du garage — facturé ${U.fmtMoney(final)}`, actor: 'Afi Agbeko', created_at: ts(outDays, 16) });
      if (paid > 0) d.activity_log.push({ id: id(), vehicle_id: v.id, plate, type: 'payment', emoji: '💰', message: `Paiement reçu — ${U.fmtMoney(paid)}`, actor: 'Afi Agbeko', created_at: ts(outDays, 17) });
    });
    d.meta.seq['inv_' + new Date().getFullYear()] = invSeq;

    const D = [
      ['Koffi Agbodjan', '+228 90 10 20 30', 'C-TG-0012345', day(-400), 'available'],
      ['Messan Kpodar', '+228 91 20 30 40', 'C-TG-0023456', day(-25), 'on_trip'],
      ['Ablam Gbeasor', '+228 92 30 40 50', 'C-TG-0034567', day(-700), 'on_trip'],
      ['Kodjovi Assiobo', '+228 93 40 50 60', 'C-TG-0045678', day(-180), 'available'],
      ['Elom Fiagan', '+228 94 50 60 70', 'C-TG-0056789', day(10), 'off_duty'],
      ['Dodji Amegah', '+228 95 60 70 80', 'C-TG-0067890', day(-90), 'available'],
    ].map((x) => ({ id: id(), full_name: x[0], phone: x[1], license_number: x[2], license_expiry: x[3], status: x[4], notes: null, created_at: ts(190) }));
    d.drivers = D;
    const T = [
      ['TG-0101-TR', 'Mercedes', 'Actros 1845', 2018, '40 t', 412000, day(40), day(-50), 'available'],
      ['TG-0202-TR', 'Volvo', 'FH 460', 2019, '38 t', 365000, day(20), day(-70), 'on_trip'],
      ['TG-0303-TR', 'Renault', 'Kerax 440', 2016, '32 t', 520000, day(95), day(-5), 'on_trip'],
      ['TG-0404-TR', 'MAN', 'TGS 33.400', 2020, '33 t', 240000, day(15), day(-75), 'available'],
      ['TG-0505-TR', 'Iveco', 'Trakker', 2015, '30 t', 610000, day(30), day(8), 'maintenance'],
      ['TG-0606-TR', 'DAF', 'XF 480', 2021, '40 t', 180000, day(60), day(-30), 'available'],
    ].map((x) => ({ id: id(), plate: x[0], brand: x[1], model: x[2], year: x[3], capacity: x[4], km: x[5], last_service: x[6], next_service: x[7], status: x[8], notes: null, created_at: ts(190) }));
    d.trucks = T;
    const routes = [['Lomé', 'Ouagadougou', 980, 1850000, 'Ciment (35 t)'], ['Lomé', 'Kara', 420, 780000, 'Engrais'], ['Lomé', 'Cotonou', 160, 350000, 'Conteneur 40 pieds'], ['Lomé', 'Niamey', 1240, 2400000, 'Riz (30 t)'], ['Kara', 'Lomé', 420, 690000, 'Coton'], ['Lomé', 'Dapaong', 640, 1100000, 'Matériaux BTP'], ['Lomé', 'Accra', 200, 420000, 'Marchandises diverses'], ['Atakpamé', 'Lomé', 160, 300000, 'Café-cacao'], ['Lomé', 'Sokodé', 340, 620000, 'Boissons'], ['Lomé', 'Bamako', 1900, 3300000, 'Hydrocarbures']];
    const y = now.getFullYear();
    let tseq = 0;
    const plan = [[170, 'completed'], [150, 'completed'], [138, 'completed'], [120, 'completed'], [101, 'completed'], [88, 'completed'], [74, 'completed'], [60, 'completed'], [45, 'completed'], [33, 'cancelled'], [22, 'completed'], [2, 'completed'], [4, 'in_progress'], [2, 'in_progress'], [-3, 'planned'], [-6, 'planned']];
    plan.forEach(([n, st], i) => {
      const r = routes[i % routes.length];
      // Voyages en cours : Messan/Ablam + 2 camions « en voyage » ; voyages planifiés : ressources disponibles
      const drv = st === 'in_progress' ? D[i === 12 ? 1 : 2] : st === 'planned' ? D[i === 14 ? 0 : 3] : D[i % D.length];
      const trk = st === 'in_progress' ? T[i === 12 ? 1 : 2] : st === 'planned' ? T[i === 14 ? 0 : 3] : T[i % T.length];
      tseq++;
      const dur = Math.max(1, Math.round(r[2] / 450));
      d.trips.push({ id: id(), trip_number: `VOY-${y}-${String(tseq).padStart(4, '0')}`, departure_location: r[0], arrival_location: r[1], departure_date: day(n), arrival_date: st === 'completed' ? day(Math.max(0, n - dur)) : null, driver_id: drv.id, truck_id: trk.id, cargo: r[4], distance_km: r[2], freight_amount: r[3], status: st, notes: null, created_at: ts(n + 2) });
    });
    d.meta.seq['trip_' + y] = tseq;
    d.trips.forEach((t) => d.activity_log.push({ id: id(), vehicle_id: null, plate: T.find((x) => x.id === t.truck_id).plate, type: 'trip', emoji: '🚚', message: `Voyage ${t.trip_number} : ${t.departure_location} → ${t.arrival_location} (${({ planned: 'planifié', in_progress: 'en cours', completed: 'terminé', cancelled: 'annulé' })[t.status]})`, actor: 'Afi Agbeko', created_at: ts(Math.max(0, U.daysBetween(t.departure_date, U.today()))) }));

    const E = [];
    for (let m = 0; m < 6; m++) {
      const base = m * 30;
      const tr = (k) => T[(m + k) % T.length].id;
      E.push([cat('Carburant'), 420000 + m * 15000, base + 3, tr(0), 'Plein gasoil — trajet Nord', 'mobile']);
      E.push([cat('Carburant'), 380000 - m * 9000, base + 17, tr(1), 'Gasoil station Total Agoè', 'cash']);
      E.push([cat('Péage & frais de route'), 65000 + m * 3000, base + 12, tr(2), 'Péages corridor Lomé-Ouaga', 'cash']);
      E.push([cat('Salaires & primes'), 450000, base + 1, null, 'Primes chauffeurs', 'virement']);
      if (m % 2 === 0) E.push([cat('Entretien'), 180000 + m * 10000, base + 8, tr(3), 'Vidange + filtres camion', 'virement']);
      if (m % 2 === 1) E.push([cat('Pièces détachées'), 240000, base + 21, tr(4), 'Plaquettes, disques, courroies', 'cheque']);
      if (m === 1 || m === 4) E.push([cat('Pneumatiques'), 960000, base + 14, tr(5), '4 pneus Michelin X Multi', 'virement']);
      if (m === 2) E.push([cat('Réparation'), 720000, base + 25, tr(4), 'Réparation boîte de vitesses', 'virement']);
      if (m === 0) E.push([cat('Assurance'), 1350000, base + 5, null, 'Assurance flotte — trimestre', 'virement']);
      if (m === 3) E.push([cat('Assurance'), 1350000, base + 5, null, 'Assurance flotte — trimestre', 'virement']);
    }
    let r = 0;
    d.expenses = E.map((x) => ({ id: id(), category_id: x[0], amount: x[1], date: day(x[2]), truck_id: x[3], trip_id: null, description: x[4], payment_method: x[5], receipt_ref: `REC-${1000 + ++r}`, notes: null, created_by: d.app_users[1].id, created_at: ts(x[2]) }));

    d.activity_log.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    return d;
  }

  window.LocalBackend = L;
})();
