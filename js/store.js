/* ==========================================================================
   AutoGarage Pro — État de l'application et règles métier
   ========================================================================== */
(function () {
  const S = {
    backend: null,
    user: null,
    data: { vehicles: [], activity_log: [], trips: [], drivers: [], trucks: [], expenses: [], expense_categories: [], app_users: [], invitations: [] },
    settings: {},
    listeners: [],
  };
  /** Erreur métier : message affiché tel quel à l'utilisateur, sans bruit dans la console. */
  S.userError = (msg) => Object.assign(new Error(msg), { userFacing: true });

  /* ---------- Libellés ---------- */
  S.VEH_STATUS = {
    present: { l: 'Au garage', c: 'b-green', accent: '#0E9F6E' },
    repair: { l: 'En réparation', c: 'b-amber', accent: '#D97706' },
    waiting: { l: 'En attente', c: 'b-sky', accent: '#0284C7' },
    departed: { l: 'Sorti', c: 'b-slate', accent: '#64748B' },
  };
  S.PAY_STATUS = { paid: { l: 'Payé', c: 'b-green' }, partial: { l: 'Partiel', c: 'b-amber' }, pending: { l: 'Impayé', c: 'b-rose' } };
  S.PAY_METHODS = { cash: ['💵', 'Espèces'], mobile: ['📱', 'Mobile Money'], card: ['💳', 'Carte'], virement: ['🏦', 'Virement'], cheque: ['🧾', 'Chèque'], credit: ['📝', 'À crédit'] };
  S.TRIP_STATUS = { planned: { l: 'Planifié', c: 'b-sky' }, in_progress: { l: 'En cours', c: 'b-amber' }, completed: { l: 'Terminé', c: 'b-green' }, cancelled: { l: 'Annulé', c: 'b-slate' } };
  S.DRIVER_STATUS = { available: { l: 'Disponible', c: 'b-green' }, on_trip: { l: 'En voyage', c: 'b-amber' }, off_duty: { l: 'En congé', c: 'b-slate' }, suspended: { l: 'Suspendu', c: 'b-rose' } };
  S.TRUCK_STATUS = { available: { l: 'Disponible', c: 'b-green' }, on_trip: { l: 'En voyage', c: 'b-amber' }, maintenance: { l: 'En maintenance', c: 'b-violet' }, out_of_service: { l: 'Hors service', c: 'b-rose' } };
  S.ROLES = { admin: 'Administrateur', manager: 'Gestionnaire', agent: 'Agent' };
  S.CHECKLIST = ['Travaux terminés et vérifiés', 'Essai routier effectué', 'Véhicule nettoyé', 'Facture remise au client', 'Clés et papiers rendus', 'Bon de sortie signé'];

  /* ---------- Permissions ---------- */
  const PERMS = {
    admin: ['users', 'settings', 'delete', 'reports', 'export', 'finance'],
    manager: ['settings', 'delete', 'reports', 'export', 'finance'],
    agent: ['export'],
  };
  S.can = (p) => !!S.user && (PERMS[S.user.role] || []).includes(p);

  /* ---------- Évènements ---------- */
  S.on = (fn) => S.listeners.push(fn);
  S.emit = (what) => S.listeners.forEach((fn) => { try { fn(what); } catch (e) { console.error(e); } });

  /* ---------- Chargement ---------- */
  S.refresh = async function () {
    const all = await S.backend.loadAll();
    S.settings = all.settings || {};
    delete all.settings;
    Object.assign(S.data, all);
    S.applySettings();
    S.emit('data');
  };
  S.applySettings = function () {
    U.currency = S.settings.currency || (window.AGP_CONFIG && AGP_CONFIG.defaultCurrency) || 'FCFA';
    U.dateFormat = S.settings.date_format || 'DD/MM/YYYY';
  };
  S.company = () => S.settings.company_name || 'Mon garage';

  /* ---------- Accès ---------- */
  const byId = (t, id) => S.data[t].find((x) => x.id === id) || null;
  S.vehicle = (id) => byId('vehicles', id);
  S.trip = (id) => byId('trips', id);
  S.driver = (id) => byId('drivers', id);
  S.truck = (id) => byId('trucks', id);
  S.expense = (id) => byId('expenses', id);
  S.category = (id) => byId('expense_categories', id);
  S.userById = (id) => byId('app_users', id);
  S.driverName = (id) => (S.driver(id) || {}).full_name || '—';
  S.truckPlate = (id) => (S.truck(id) || {}).plate || '—';

  /* ---------- Calculs véhicules ---------- */
  S.balance = (v) => Math.max(0, U.num(v.final_amount) - U.num(v.amount_paid));
  S.payStatusOf = (final, paid) => { final = U.num(final); paid = U.num(paid); if (final <= 0) return paid > 0 ? 'paid' : null; return paid >= final ? 'paid' : paid > 0 ? 'partial' : 'pending'; };

  /* ---------- Mutations génériques (mise à jour du cache) ---------- */
  S.insert = async function (table, row) {
    const r = await S.backend.insert(table, row);
    S.data[table].unshift(r);
    return r;
  };
  S.update = async function (table, id, patch) {
    const r = await S.backend.update(table, id, patch);
    const i = S.data[table].findIndex((x) => x.id === id);
    if (i >= 0) S.data[table][i] = { ...S.data[table][i], ...r };
    return r;
  };
  S.remove = async function (table, id) {
    await S.backend.remove(table, id);
    S.data[table] = S.data[table].filter((x) => x.id !== id);
  };

  /** Journal d'activité : trace qui a fait quoi et quand. */
  S.log = async function (type, emoji, message, extra) {
    try {
      await S.insert('activity_log', { type, emoji, message, vehicle_id: (extra && extra.vehicle_id) || null, plate: (extra && extra.plate) || null, actor: S.user ? S.user.full_name : null });
    } catch (e) { console.warn('Journal non enregistré :', e); }
  };

  /* ---------- Véhicules ---------- */
  S.saveVehicle = async function (data, id) {
    if (id) {
      const v = await S.update('vehicles', id, data);
      await S.log('note', '✏️', `Fiche modifiée — ${v.brand} ${v.model}`, { vehicle_id: id, plate: v.plate });
      return v;
    }
    const dup = S.data.vehicles.find((v) => v.plate === data.plate && v.status !== 'departed');
    if (dup) throw S.userError(`Le véhicule ${data.plate} est déjà au garage.`);
    const v = await S.insert('vehicles', { amount_paid: 0, ...data });
    await S.log('arrival', '🚗', `Entrée au garage — ${v.brand} ${v.model} (${v.owner_name})`, { vehicle_id: v.id, plate: v.plate });
    return v;
  };
  S.setVehicleStatus = async function (v, status) {
    const r = await S.update('vehicles', v.id, { status });
    const emo = { present: '🅿️', repair: '🔧', waiting: '⏳' }[status] || '🔄';
    await S.log(status === 'repair' ? 'repair' : 'note', emo, `Statut → ${S.VEH_STATUS[status].l}`, { vehicle_id: v.id, plate: v.plate });
    return r;
  };
  S.departVehicle = async function (v, o) {
    const final = U.num(o.final_amount), paid = Math.min(U.num(o.paid_now), final || U.num(o.paid_now));
    let invoice = v.invoice_number;
    if (!invoice && final > 0) { try { invoice = await S.backend.nextInvoiceNumber(); } catch (e) { invoice = null; } }
    const patch = {
      status: 'departed', exit_date: o.exit_date, exit_time: o.exit_time, final_amount: final || null,
      amount_paid: paid, payment_status: S.payStatusOf(final, paid), payment_method: o.payment_method,
      checklist: o.checklist, exit_notes: o.exit_notes || null, invoice_number: invoice || null,
    };
    const r = await S.update('vehicles', v.id, patch);
    const missing = o.checklist.filter((c) => !c.checked).length;
    await S.log('departure', '🏁', `Sortie du garage — facturé ${U.fmtMoney(final, { zero: true })}${missing ? ` · ${missing} point(s) de contrôle non cochés` : ' · contrôle de sortie complet'}`, { vehicle_id: v.id, plate: v.plate });
    if (paid > 0) await S.log('payment', '💰', `Paiement reçu — ${U.fmtMoney(paid)} (${S.PAY_METHODS[o.payment_method][1]})`, { vehicle_id: v.id, plate: v.plate });
    return r;
  };
  S.collectPayment = async function (v, amount, method, ref) {
    amount = U.num(amount);
    if (amount <= 0) throw S.userError('Montant invalide.');
    const paid = U.num(v.amount_paid) + amount;
    const final = Math.max(U.num(v.final_amount), paid); // un trop-perçu confirmé augmente le montant facturé
    const r = await S.update('vehicles', v.id, { amount_paid: paid, final_amount: final, payment_status: S.payStatusOf(final, paid), payment_method: method });
    await S.log('payment', '💰', `Paiement reçu — ${U.fmtMoney(amount)} (${S.PAY_METHODS[method][1]})${ref ? ' · réf. ' + ref : ''}${paid >= final ? ' · soldé' : ` · reste ${U.fmtMoney(final - paid)}`}`, { vehicle_id: v.id, plate: v.plate });
    return r;
  };
  S.deleteVehicle = async function (v) {
    await S.remove('vehicles', v.id);
    S.data.activity_log.forEach((l) => { if (l.vehicle_id === v.id) l.vehicle_id = null; });
    await S.log('note', '🗑️', `Fiche supprimée — ${v.brand} ${v.model} (${v.owner_name})`, { plate: v.plate });
  };

  /* ---------- Voyages : synchronise la disponibilité chauffeurs / camions ---------- */
  async function syncAvailability(driverIds, truckIds) {
    const busyD = new Set(S.data.trips.filter((t) => t.status === 'in_progress').map((t) => t.driver_id));
    const busyT = new Set(S.data.trips.filter((t) => t.status === 'in_progress').map((t) => t.truck_id));
    for (const id of new Set(driverIds.filter(Boolean))) {
      const d = S.driver(id); if (!d) continue;
      if (busyD.has(id) && d.status !== 'on_trip') await S.update('drivers', id, { status: 'on_trip' });
      else if (!busyD.has(id) && d.status === 'on_trip') await S.update('drivers', id, { status: 'available' });
    }
    for (const id of new Set(truckIds.filter(Boolean))) {
      const t = S.truck(id); if (!t) continue;
      if (busyT.has(id) && t.status !== 'on_trip') await S.update('trucks', id, { status: 'on_trip' });
      else if (!busyT.has(id) && t.status === 'on_trip') await S.update('trucks', id, { status: 'available' });
    }
  }
  S.saveTrip = async function (data, id) {
    const before = id ? { ...S.trip(id) } : null;
    const merged = { ...(before || {}), ...data };
    if (merged.status === 'in_progress') {
      const clashD = S.data.trips.find((t) => t.id !== id && t.status === 'in_progress' && merged.driver_id && t.driver_id === merged.driver_id);
      const clashT = S.data.trips.find((t) => t.id !== id && t.status === 'in_progress' && merged.truck_id && t.truck_id === merged.truck_id);
      if (clashD) throw S.userError(`${S.driverName(merged.driver_id)} est déjà en voyage (${clashD.trip_number}).`);
      if (clashT) throw S.userError(`Le camion ${S.truckPlate(merged.truck_id)} est déjà en voyage (${clashT.trip_number}).`);
      const trk = S.truck(merged.truck_id);
      if (trk && (trk.status === 'maintenance' || trk.status === 'out_of_service')) throw S.userError(`Le camion ${trk.plate} est ${S.TRUCK_STATUS[trk.status].l.toLowerCase()}.`);
    }
    if (data.status === 'completed' && !data.arrival_date) data.arrival_date = U.today();
    const t = id ? await S.update('trips', id, data) : await S.insert('trips', data);
    await syncAvailability([t.driver_id, before && before.driver_id], [t.truck_id, before && before.truck_id]);
    const st = S.TRIP_STATUS[t.status].l.toLowerCase();
    await S.log('trip', '🚚', `Voyage ${t.trip_number || ''} : ${t.departure_location} → ${t.arrival_location} (${id ? 'mis à jour, ' : 'créé, '}${st})`, { plate: S.truckPlate(t.truck_id) !== '—' ? S.truckPlate(t.truck_id) : null });
    return t;
  };
  S.deleteTrip = async function (t) {
    await S.remove('trips', t.id);
    await syncAvailability([t.driver_id], [t.truck_id]);
    await S.log('trip', '🗑️', `Voyage ${t.trip_number || ''} supprimé (${t.departure_location} → ${t.arrival_location})`);
  };

  /* ---------- Alertes ---------- */
  S.alerts = function () {
    const out = [];
    const today = U.today();
    S.data.trucks.forEach((t) => {
      if (!t.next_service) return;
      const d = U.daysBetween(today, t.next_service);
      if (d < 0) out.push({ lvl: 'danger', icon: 'wrench', text: `Entretien en retard de ${-d} j — camion ${t.plate}`, go: 'trucks' });
      else if (d <= 15) out.push({ lvl: 'warn', icon: 'wrench', text: `Entretien dans ${d} j — camion ${t.plate}`, go: 'trucks' });
    });
    S.data.drivers.forEach((x) => {
      if (!x.license_expiry) return;
      const d = U.daysBetween(today, x.license_expiry);
      if (d < 0) out.push({ lvl: 'danger', icon: 'idcard', text: `Permis expiré — ${x.full_name}`, go: 'drivers' });
      else if (d <= 30) out.push({ lvl: 'warn', icon: 'idcard', text: `Permis expire dans ${d} j — ${x.full_name}`, go: 'drivers' });
    });
    const unpaid = S.data.vehicles.filter((v) => v.status === 'departed' && S.balance(v) > 0);
    if (unpaid.length) out.push({ lvl: 'warn', icon: 'wallet', text: `${U.plural(unpaid.length, 'facture impayée', 'factures impayées')} — ${U.fmtMoney(unpaid.reduce((a, v) => a + S.balance(v), 0))}`, go: 'billing' });
    const waitingLong = S.data.vehicles.filter((v) => v.status !== 'departed' && U.daysBetween(v.entry_date, today) > 10);
    if (waitingLong.length) out.push({ lvl: 'warn', icon: 'clock', text: `${U.plural(waitingLong.length, 'véhicule')} au garage depuis plus de 10 jours`, go: 'vehicles' });
    return out;
  };

  window.S = S;
})();
