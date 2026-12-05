/* ==========================================================================
   Rapports — synthèse financière et opérationnelle
   ========================================================================== */
(function () {
  const esc = U.esc;
  const state = { period: 'month', from: '', to: '' };
  const PAL = ['#0E9F6E', '#F59E0B', '#0284C7', '#7C3AED', '#E11D48', '#0891B2', '#64748B', '#4F46E5', '#059669', '#D946EF'];

  function range() {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth();
    const iso = U.isoDate;
    switch (state.period) {
      case 'month': return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0)), 'Ce mois-ci'];
      case 'last': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0)), 'Le mois dernier'];
      case 'quarter': { const q = Math.floor(m / 3) * 3; return [iso(new Date(y, q, 1)), iso(new Date(y, q + 3, 0)), `T${q / 3 + 1} ${y}`]; }
      case 'year': return [iso(new Date(y, 0, 1)), iso(new Date(y, 11, 31)), `Année ${y}`];
      case '12m': return [iso(new Date(y, m - 11, 1)), iso(new Date(y, m + 1, 0)), '12 derniers mois'];
      case 'custom': return [state.from || iso(new Date(y, m, 1)), state.to || iso(n), 'Période personnalisée'];
      default: return ['0000-01-01', '9999-12-31', "Depuis le début"];
    }
  }
  const within = (d, a, b) => d && d >= a && d <= b;

  function compute() {
    const [a, b, label] = range();
    const D = S.data;
    const exits = D.vehicles.filter((v) => v.status === 'departed' && within(v.exit_date, a, b));
    const entries = D.vehicles.filter((v) => within(v.entry_date, a, b));
    const trips = D.trips.filter((t) => t.status === 'completed' && within(t.arrival_date || t.departure_date, a, b));
    const allTrips = D.trips.filter((t) => within(t.departure_date, a, b));
    const exps = D.expenses.filter((e) => within(e.date, a, b));
    const billed = exits.reduce((s, v) => s + U.num(v.final_amount), 0);
    const collected = exits.reduce((s, v) => s + U.num(v.amount_paid), 0);
    const freight = trips.reduce((s, t) => s + U.num(t.freight_amount), 0);
    const spent = exps.reduce((s, e) => s + U.num(e.amount), 0);
    const income = collected + freight;
    const stay = exits.map((v) => U.daysBetween(v.entry_date, v.exit_date)).filter((x) => x !== null);
    // séries mensuelles
    const months = [];
    const start = U.toDate(a < '1000' ? (D.vehicles.concat(D.expenses).map((x) => x.entry_date || x.date).filter(Boolean).sort()[0] || U.today()) : a), end = U.toDate(b > '9000' ? U.today() : b);
    const cur = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cur <= end && months.length < 24) { months.push(U.monthKey(U.isoDate(cur))); cur.setMonth(cur.getMonth() + 1); }
    const mRev = months.map((m) => exits.filter((v) => U.monthKey(v.exit_date) === m).reduce((s, v) => s + U.num(v.amount_paid), 0) + trips.filter((t) => U.monthKey(t.arrival_date || t.departure_date) === m).reduce((s, t) => s + U.num(t.freight_amount), 0));
    const mExp = months.map((m) => exps.filter((e) => U.monthKey(e.date) === m).reduce((s, e) => s + U.num(e.amount), 0));
    const byCat = {}; exps.forEach((e) => (byCat[e.category_id] = (byCat[e.category_id] || 0) + U.num(e.amount)));
    const byPay = {}; exits.forEach((v) => { if (U.num(v.amount_paid) > 0) byPay[v.payment_method || 'cash'] = (byPay[v.payment_method || 'cash'] || 0) + U.num(v.amount_paid); });
    const byClient = {}; exits.forEach((v) => (byClient[v.owner_name] = (byClient[v.owner_name] || 0) + U.num(v.final_amount)));
    const byDriver = {}; trips.forEach((t) => { const k = S.driverName(t.driver_id); byDriver[k] = byDriver[k] || { f: 0, km: 0, n: 0 }; byDriver[k].f += U.num(t.freight_amount); byDriver[k].km += U.num(t.distance_km); byDriver[k].n++; });
    const byTruck = D.trucks.map((k) => { const f = trips.filter((t) => t.truck_id === k.id).reduce((s, t) => s + U.num(t.freight_amount), 0); const c = exps.filter((e) => e.truck_id === k.id).reduce((s, e) => s + U.num(e.amount), 0); return { plate: k.plate, f, c, m: f - c }; }).filter((x) => x.f || x.c);
    // grand livre
    const ledger = [];
    exits.forEach((v) => U.num(v.amount_paid) > 0 && ledger.push({ date: v.exit_date, type: 'Atelier', label: `${v.brand} ${v.model} (${v.plate}) — ${v.owner_name}`, ref: v.invoice_number || '', in: U.num(v.amount_paid), out: 0 }));
    trips.forEach((t) => ledger.push({ date: t.arrival_date || t.departure_date, type: 'Fret', label: `${t.departure_location} → ${t.arrival_location}`, ref: t.trip_number || '', in: U.num(t.freight_amount), out: 0 }));
    exps.forEach((e) => ledger.push({ date: e.date, type: 'Dépense', label: `${(S.category(e.category_id) || {}).name || ''} — ${e.description || ''}`, ref: e.receipt_ref || '', in: 0, out: U.num(e.amount) }));
    ledger.sort((x, y) => String(x.date).localeCompare(String(y.date)));
    let bal = 0; ledger.forEach((l) => { bal += l.in - l.out; l.bal = bal; });
    return { a, b, label, exits, entries, trips, allTrips, exps, billed, collected, freight, spent, income, net: income - spent, stay, months, mRev, mExp, byCat, byPay, byClient, byDriver, byTruck, ledger };
  }

  function donut(entries, total) {
    if (!total) return '<p class="muted" style="margin:0">Aucune donnée sur la période.</p>';
    let off = 0; const R = 15.915;
    const arcs = entries.map(([, v, c]) => { const p = (v / total) * 100; const s = `<circle r="${R}" cx="21" cy="21" fill="none" stroke="${c}" stroke-width="6" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${25 - off}"/>`; off += p; return s; }).join('');
    return `<div class="donut-wrap"><svg class="donut" viewBox="0 0 42 42" role="img"><circle r="${R}" cx="21" cy="21" fill="none" stroke="var(--surface-3)" stroke-width="6"/>${arcs}
      <text x="21" y="20.5" text-anchor="middle" font-size="3.4" font-weight="800" fill="currentColor">${esc(U.fmtMoney(total).replace(/\s?FCFA/, ''))}</text><text x="21" y="25" text-anchor="middle" font-size="2.4" fill="var(--text-3)">${esc(U.currency)}</text></svg>
      <div class="donut-legend">${entries.map(([l, v, c]) => `<div><i style="background:${c}"></i><span>${esc(l)}</span><b>${Math.round((v / total) * 100)} %</b></div>`).join('')}</div></div>`;
  }
  function hbars(rows, fmt, color) {
    if (!rows.length) return '<p class="muted" style="margin:0">Aucune donnée sur la période.</p>';
    const max = Math.max(...rows.map((r) => Math.abs(r[1])), 1);
    return `<div class="hbars">${rows.map(([l, v, c]) => `<div class="hbar-row"><span class="lbl" title="${esc(l)}">${esc(l)}</span><div class="hbar-track"><div class="hbar-fill" style="width:${(Math.abs(v) / max) * 100}%;background:${c || color || 'var(--primary)'}"></div></div><span class="val">${fmt(v)}</span></div>`).join('')}</div>`;
  }

  function render(root) {
    const r = compute();
    const maxM = Math.max(1, ...r.mRev, ...r.mExp);
    const catEntries = Object.entries(r.byCat).sort((x, y) => y[1] - x[1]).map(([id, v], i) => { const c = S.category(id) || {}; return [`${c.icon || ''} ${c.name || '—'}`, v, c.color || PAL[i % PAL.length]]; });
    const payEntries = Object.entries(r.byPay).sort((x, y) => y[1] - x[1]).map(([k, v], i) => [S.PAY_METHODS[k] ? S.PAY_METHODS[k].join(' ') : k, v, PAL[i % PAL.length]]);
    root.innerHTML = `
      ${U.pageHead('chart', 'Rapports', `${esc(r.label)} · du ${U.fmtDate(r.a < '1000' ? null : r.a)} au ${U.fmtDate(r.b > '9000' ? U.today() : r.b)}`, `
        <button class="btn btn-secondary" data-print>${icon('printer')} Imprimer</button>
        <button class="btn btn-primary" data-xl>${icon('excel')} Export Excel</button>`, '#4F46E5')}
      <div class="card mb-22 no-print"><div class="toolbar" style="border:0">
        <div class="chips">${[['month', 'Ce mois'], ['last', 'Mois dernier'], ['quarter', 'Trimestre'], ['year', 'Année'], ['12m', '12 mois'], ['all', 'Tout'], ['custom', 'Personnalisée']].map(([k, l]) => `<button class="chip${state.period === k ? ' on' : ''}" data-period="${k}">${l}</button>`).join('')}</div>
        ${state.period === 'custom' ? `<div class="row"><input class="input" type="date" data-from value="${esc(state.from || r.a)}" style="width:auto;min-height:36px"><span class="muted">→</span><input class="input" type="date" data-to value="${esc(state.to || r.b)}" style="width:auto;min-height:36px"></div>` : ''}
      </div></div>
      <div class="kpis">
        ${U.kpi({ icon: 'up', tone: 'green', label: 'Recettes encaissées', value: U.fmtMoney(r.income, { zero: true }), sub: `Atelier ${U.fmtMoney(r.collected, { zero: true })} · Fret ${U.fmtMoney(r.freight, { zero: true })}` })}
        ${U.kpi({ icon: 'down', tone: 'rose', label: 'Dépenses', value: U.fmtMoney(r.spent, { zero: true }), sub: `${r.exps.length} opération(s)` })}
        ${U.kpi({ icon: 'coins', tone: r.net >= 0 ? 'violet' : 'rose', label: 'Résultat net', value: U.fmtMoney(r.net, { zero: true }), sub: r.income ? `Marge : ${Math.round((r.net / r.income) * 100)} %` : '' })}
        ${U.kpi({ icon: 'wallet', tone: 'amber', label: 'Créances de la période', value: U.fmtMoney(r.billed - r.collected, { zero: true }), sub: `Facturé : ${U.fmtMoney(r.billed, { zero: true })}` })}
        ${U.kpi({ icon: 'car', tone: 'sky', label: 'Véhicules traités', value: r.exits.length, sub: `${r.entries.length} entrée(s) · séjour moyen ${r.stay.length ? Math.round(r.stay.reduce((x, y) => x + y, 0) / r.stay.length) : 0} j` })}
        ${U.kpi({ icon: 'route', tone: 'slate', label: 'Voyages terminés', value: r.trips.length, sub: `${U.fmtNum(r.trips.reduce((s, t) => s + U.num(t.distance_km), 0))} km parcourus` })}
      </div>
      <div class="charts">
        <div class="card"><div class="card-head"><h3>${icon('chart')} Recettes vs dépenses par mois</h3><div class="legend"><span><i style="background:var(--primary)"></i>Recettes</span><span><i style="background:#F59E0B"></i>Dépenses</span></div></div>
          <div class="card-body">${r.months.length ? `<div class="chart-bars">${r.months.map((m, i) => `<div class="bar-col" title="${U.monthLabel(m)} : +${U.fmtMoney(r.mRev[i], { zero: true })} / -${U.fmtMoney(r.mExp[i], { zero: true })}"><div class="bar-pair"><div class="bar" style="height:${(r.mRev[i] / maxM) * 100}%"></div><div class="bar alt" style="height:${(r.mExp[i] / maxM) * 100}%"></div></div><div class="bar-lbl">${U.monthLabel(m)}</div></div>`).join('')}</div>` : '<p class="muted">Aucune donnée.</p>'}</div></div>
        <div class="card"><div class="card-head"><h3>${icon('receipt')} Dépenses par catégorie</h3></div><div class="card-body">${donut(catEntries, r.spent)}</div></div>
        <div class="card"><div class="card-head"><h3>${icon('users')} Meilleurs clients (atelier)</h3></div><div class="card-body">${hbars(Object.entries(r.byClient).sort((x, y) => y[1] - x[1]).slice(0, 6), (v) => U.fmtMoney(v), 'var(--sky)')}</div></div>
        <div class="card"><div class="card-head"><h3>${icon('banknote')} Modes de paiement</h3></div><div class="card-body">${donut(payEntries, r.collected)}</div></div>
        <div class="card"><div class="card-head"><h3>${icon('idcard')} Classement des chauffeurs</h3></div><div class="card-body">${hbars(Object.entries(r.byDriver).sort((x, y) => y[1].f - x[1].f).slice(0, 6).map(([k, o]) => [`${k} (${o.n})`, o.f]), (v) => U.fmtMoney(v), '#F59E0B')}</div></div>
        <div class="card"><div class="card-head"><h3>${icon('truck')} Rentabilité par camion</h3><span class="muted" style="font-size:12px">fret − dépenses</span></div><div class="card-body">${hbars(r.byTruck.sort((x, y) => y.m - x.m).map((x) => [x.plate, x.m, x.m >= 0 ? 'var(--primary)' : 'var(--rose)']), (v) => U.fmtMoney(v, { zero: true }))}</div></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${icon('clipboard')} Journal de trésorerie</h3><span class="muted" style="font-size:12.5px">${r.ledger.length} mouvement(s)</span></div>
        ${r.ledger.length ? `<div class="table-wrap"><table class="tbl stack-sm"><thead><tr><th>Date</th><th>Type</th><th>Libellé</th><th>Réf.</th><th class="r">Entrée</th><th class="r">Sortie</th><th class="r">Solde</th></tr></thead><tbody>
          ${r.ledger.slice(-300).reverse().map((l) => `<tr><td class="first nowrap"><b>${U.fmtDate(l.date)}</b></td><td data-l="Type"><span class="badge ${l.type === 'Dépense' ? 'b-rose' : l.type === 'Fret' ? 'b-sky' : 'b-green'}">${l.type}</span></td><td data-l="Libellé">${esc(l.label)}</td><td data-l="Réf." class="mono" style="font-size:12px">${esc(l.ref)}</td>
            <td data-l="Entrée" class="r nowrap" style="color:var(--primary)">${l.in ? U.fmtMoney(l.in) : ''}</td><td data-l="Sortie" class="r nowrap" style="color:var(--rose)">${l.out ? U.fmtMoney(l.out) : ''}</td><td data-l="Solde" class="r nowrap" style="font-weight:800">${U.fmtMoney(l.bal, { zero: true })}</td></tr>`).join('')}
          </tbody><tfoot><tr><td colspan="4">Totaux</td><td class="r nowrap">${U.fmtMoney(r.income, { zero: true })}</td><td class="r nowrap">${U.fmtMoney(r.spent, { zero: true })}</td><td class="r nowrap">${U.fmtMoney(r.net, { zero: true })}</td></tr></tfoot></table></div>`
        : U.emptyState('clipboard', 'Aucun mouvement', 'Aucune recette ni dépense sur la période choisie.')}
      </div>
      <p class="muted" style="font-size:12px;margin-top:14px">Rapport généré le ${U.fmtDateTime(new Date())} par ${esc(S.user.full_name)} — ${esc(S.company())}.</p>`;
    root.onclick = (e) => {
      const p = e.target.closest('[data-period]'); if (p) { state.period = p.dataset.period; App.render(); return; }
      if (e.target.closest('[data-print]')) { document.body.classList.add('print-page'); setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('print-page'), 800); }, 50); }
      if (e.target.closest('[data-xl]')) exportExcel();
    };
    root.onchange = (e) => { if (e.target.matches('[data-from]')) { state.from = e.target.value; App.render(); } if (e.target.matches('[data-to]')) { state.to = e.target.value; App.render(); } };
  }

  function exportExcel() {
    const r = compute();
    U.excel('Rapport', [
      { name: 'Synthèse', headers: ['Indicateur', 'Valeur'], rows: [['Période', `${r.label} (${r.a < '1000' ? 'début' : U.fmtDate(r.a)} → ${r.b > '9000' ? U.fmtDate(U.today()) : U.fmtDate(r.b)})`], ['Entreprise', S.company()], ['Recettes encaissées', r.income], ['  dont atelier', r.collected], ['  dont fret', r.freight], ['Dépenses', r.spent], ['Résultat net', r.net], ['Montant facturé atelier', r.billed], ['Créances', r.billed - r.collected], ['Véhicules sortis', r.exits.length], ['Véhicules entrés', r.entries.length], ['Voyages terminés', r.trips.length], ['Kilomètres parcourus', r.trips.reduce((s, t) => s + U.num(t.distance_km), 0)], ['Généré le', U.fmtDateTime(new Date())], ['Par', S.user.full_name]] },
      { name: 'Par mois', headers: ['Mois', 'Recettes', 'Dépenses', 'Résultat'], rows: r.months.map((m, i) => [U.monthLabel(m), r.mRev[i], r.mExp[i], r.mRev[i] - r.mExp[i]]) },
      { name: 'Trésorerie', headers: ['Date', 'Type', 'Libellé', 'Référence', 'Entrée', 'Sortie', 'Solde'], rows: r.ledger.map((l) => [U.fmtDate(l.date), l.type, l.label, l.ref, l.in || '', l.out || '', l.bal]) },
      { name: 'Dépenses par catégorie', headers: ['Catégorie', 'Montant', 'Part'], rows: Object.entries(r.byCat).map(([id, v]) => [(S.category(id) || {}).name || '—', v, r.spent ? Math.round((v / r.spent) * 1000) / 10 + ' %' : '']) },
      { name: 'Chauffeurs', headers: ['Chauffeur', 'Voyages', 'Km', 'Fret'], rows: Object.entries(r.byDriver).map(([k, o]) => [k, o.n, o.km, o.f]) },
      { name: 'Camions', headers: ['Camion', 'Fret', 'Dépenses', 'Marge'], rows: r.byTruck.map((x) => [x.plate, x.f, x.c, x.m]) },
    ]);
  }
  Pages.reports = { title: 'Rapports', icon: 'chart', perm: 'reports', render, excel: exportExcel, fab: null };
})();
