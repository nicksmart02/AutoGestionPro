/* ==========================================================================
   Tableau de bord
   ========================================================================== */
(function () {
  const esc = U.esc;

  function render(root) {
    const d = S.data, today = U.today(), mk = U.monthKey(today);
    const active = d.vehicles.filter((v) => v.status !== 'departed');
    const repair = active.filter((v) => v.status === 'repair').length;
    const outToday = d.vehicles.filter((v) => v.status === 'departed' && v.exit_date === today).length;
    const inToday = d.vehicles.filter((v) => v.entry_date === today).length;
    const cashMonth = d.vehicles.filter((v) => U.monthKey(v.exit_date) === mk).reduce((a, v) => a + U.num(v.amount_paid), 0)
      + d.trips.filter((t) => t.status === 'completed' && U.monthKey(t.arrival_date || t.departure_date) === mk).reduce((a, t) => a + U.num(t.freight_amount), 0);
    const expMonth = d.expenses.filter((e) => U.monthKey(e.date) === mk).reduce((a, e) => a + U.num(e.amount), 0);
    const debts = d.vehicles.filter((v) => v.status === 'departed').reduce((a, v) => a + S.balance(v), 0);
    const tripsOn = d.trips.filter((t) => t.status === 'in_progress').length;
    const trucksFree = d.trucks.filter((t) => t.status === 'available').length;
    const alerts = S.alerts();
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';

    // Revenus vs dépenses sur 6 mois
    const months = [];
    for (let i = 5; i >= 0; i--) { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - i); months.push(U.monthKey(U.isoDate(x))); }
    const rev = months.map((m) => d.vehicles.filter((v) => U.monthKey(v.exit_date) === m).reduce((a, v) => a + U.num(v.amount_paid), 0) + d.trips.filter((t) => t.status === 'completed' && U.monthKey(t.arrival_date || t.departure_date) === m).reduce((a, t) => a + U.num(t.freight_amount), 0));
    const exp = months.map((m) => d.expenses.filter((e) => U.monthKey(e.date) === m).reduce((a, e) => a + U.num(e.amount), 0));
    const max = Math.max(1, ...rev, ...exp);

    root.innerHTML = `
      ${U.pageHead('dashboard', `${hello}, ${(S.user.full_name || '').split(' ')[0]} 👋`, `Voici l'activité de <b>${esc(S.company())}</b> aujourd'hui.`, `
        <button class="btn btn-secondary" data-go="vehicles">${icon('car')} Véhicules</button>
        <button class="btn btn-primary" data-act="new-veh">${icon('plus')} Nouvelle entrée</button>`)}
      <div class="kpis">
        ${U.kpi({ icon: 'car', tone: 'green', label: 'Véhicules au garage', value: active.length, sub: `${inToday} entrée(s) aujourd'hui`, go: 'vehicles', params: { filter: 'active' } })}
        ${U.kpi({ icon: 'wrench', tone: 'amber', label: 'En réparation', value: repair, sub: `${active.filter((v) => v.status === 'waiting').length} en attente`, go: 'vehicles', params: { filter: 'repair' } })}
        ${U.kpi({ icon: 'flag', tone: 'sky', label: "Sorties aujourd'hui", value: outToday, sub: `${d.vehicles.filter((v) => v.status === 'departed').length} au total`, go: 'vehicles', params: { filter: 'today' } })}
        ${S.can('finance') ? U.kpi({ icon: 'coins', tone: 'violet', label: 'Encaissé ce mois', value: U.fmtMoney(cashMonth, { zero: true }), sub: `Dépenses : ${U.fmtMoney(expMonth, { zero: true })}`, go: 'reports' }) : ''}
        ${U.kpi({ icon: 'wallet', tone: 'rose', label: 'Reste à encaisser', value: U.fmtMoney(debts, { zero: true }), sub: `${d.vehicles.filter((v) => v.status === 'departed' && S.balance(v) > 0).length} facture(s) ouverte(s)`, go: 'billing', params: { filter: 'open' } })}
        ${U.kpi({ icon: 'truck', tone: 'slate', label: 'Voyages en cours', value: tripsOn, sub: `${trucksFree}/${d.trucks.length} camion(s) disponible(s)`, go: 'trips', params: { filter: 'in_progress' } })}
      </div>
      <div class="dash-grid">
        <div class="stack">
          <div class="card">
            <div class="card-head"><h3>${icon('car')} Véhicules au garage</h3><button class="btn btn-ghost btn-sm" data-go="vehicles">Tout voir ${icon('arrow-right', 15)}</button></div>
            <div class="card-body">${active.length ? `<div class="cards">${active.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 6).map(miniCard).join('')}</div>`
              : U.emptyState('car', 'Aucun véhicule au garage', "Enregistrez la prochaine arrivée en un clic.", `<button class="btn btn-primary" data-act="new-veh">${icon('plus')} Nouvelle entrée</button>`)}</div>
          </div>
          ${S.can('finance') ? `<div class="card">
            <div class="card-head"><h3>${icon('chart')} Recettes et dépenses — 6 derniers mois</h3>
              <div class="legend"><span><i style="background:var(--primary)"></i>Recettes</span><span><i style="background:#F59E0B"></i>Dépenses</span></div></div>
            <div class="card-body"><div class="chart-bars">${months.map((m, i) => `
              <div class="bar-col" title="${U.monthLabel(m)} — recettes ${U.fmtMoney(rev[i], { zero: true })}, dépenses ${U.fmtMoney(exp[i], { zero: true })}">
                <div class="bar-pair"><div class="bar" style="height:${(rev[i] / max) * 100}%"></div><div class="bar alt" style="height:${(exp[i] / max) * 100}%"></div></div>
                <div class="bar-lbl">${U.monthLabel(m)}</div></div>`).join('')}</div></div>
          </div>` : ''}
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-head"><h3>${icon('alert')} Alertes</h3><span class="badge ${alerts.length ? 'b-amber' : 'b-green'}">${alerts.length || 'Tout va bien'}</span></div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:10px">
              ${alerts.length ? alerts.slice(0, 7).map((a) => `<button class="alert-line ${a.lvl === 'danger' ? 'danger' : ''}" data-go="${a.go}" style="background:none;border:0;padding:0;text-align:left">${icon(a.icon)}<span>${esc(a.text)}</span></button>`).join('')
                : `<div class="alert-line" style="color:var(--primary)">${icon('check-circle')} Aucun entretien, permis ou impayé à surveiller.</div>`}
            </div>
          </div>
          <div class="card">
            <div class="card-head"><h3>${icon('truck')} Flotte</h3><button class="btn btn-ghost btn-sm" data-go="trucks">Camions ${icon('arrow-right', 15)}</button></div>
            <div class="card-body">${fleetBars()}</div>
          </div>
          <div class="card">
            <div class="card-head"><h3>${icon('history')} Activité récente</h3><button class="btn btn-ghost btn-sm" data-go="activity">Journal ${icon('arrow-right', 15)}</button></div>
            <div class="feed">${d.activity_log.slice(0, 7).map(VehUI.feedItem).join('') || '<p class="muted" style="padding:0 20px">Aucune activité.</p>'}</div>
          </div>
        </div>
      </div>`;
    root.onclick = (e) => {
      if (e.target.closest('[data-act="new-veh"]')) return VehUI.openForm(null);
      const c = e.target.closest('[data-veh]'); if (c) VehUI.openDetail(c.dataset.veh);
    };
  }
  function miniCard(v) {
    const st = S.VEH_STATUS[v.status];
    const days = U.daysBetween(v.entry_date, U.today());
    return `<div class="ecard" style="--accent:${st.accent};padding:15px;gap:10px" data-veh="${v.id}" role="button" tabindex="0">
      <div class="ec-head"><div style="min-width:0"><div class="ec-title">${esc(v.brand)} ${esc(v.model)}</div><span class="plate">${esc(v.plate)}</span></div>${U.badge(S.VEH_STATUS, v.status)}</div>
      <div class="cell-sub">${esc(v.owner_name)} · ${days === 0 ? "arrivé aujourd'hui" : 'depuis ' + U.plural(days, 'jour')}</div>
      ${v.work_description ? `<div class="ec-note">${icon('wrench')}<span>${esc(v.work_description)}</span></div>` : ''}
    </div>`;
  }
  function fleetBars() {
    const t = S.data.trucks; if (!t.length) return '<p class="muted" style="margin:0">Aucun camion enregistré.</p>';
    const rows = Object.entries(S.TRUCK_STATUS).map(([k, m]) => [m.l, t.filter((x) => x.status === k).length, { available: 'var(--primary)', on_trip: '#F59E0B', maintenance: 'var(--violet)', out_of_service: 'var(--rose)' }[k]]);
    return `<div class="hbars">${rows.map(([l, n, c]) => `<div class="hbar-row"><span class="lbl">${l}</span><div class="hbar-track"><div class="hbar-fill" style="width:${(n / t.length) * 100}%;background:${c}"></div></div><span class="val">${n}</span></div>`).join('')}</div>`;
  }

  Pages.dashboard = { title: 'Tableau de bord', short: 'Accueil', icon: 'dashboard', render, fab: null };
})();
