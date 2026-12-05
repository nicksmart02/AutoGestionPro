/* ==========================================================================
   Transport : Voyages, Chauffeurs, Camions
   ========================================================================== */
(function () {
  const esc = U.esc;

  /* ====================================================================
     VOYAGES
     ==================================================================== */
  const tState = { filter: '', q: '' };
  function tripFields() {
    return [
      { section: 'Itinéraire' },
      { name: 'departure_location', label: 'Lieu de départ', required: true, placeholder: 'Lomé' },
      { name: 'arrival_location', label: 'Destination', required: true, placeholder: 'Ouagadougou' },
      { name: 'departure_date', label: 'Date de départ', type: 'date', required: true },
      { name: 'arrival_date', label: "Date d'arrivée", type: 'date' },
      { name: 'distance_km', label: 'Distance (km)', type: 'number', min: 0 },
      { name: 'status', label: 'Statut', type: 'select', options: Object.entries(S.TRIP_STATUS).map(([k, m]) => [k, m.l]) },
      { section: 'Équipage et chargement' },
      { name: 'driver_id', label: 'Chauffeur', type: 'select', options: [['', '— Choisir —'], ...S.data.drivers.map((d) => [d.id, `${d.full_name} (${S.DRIVER_STATUS[d.status] ? S.DRIVER_STATUS[d.status].l : d.status})`])] },
      { name: 'truck_id', label: 'Camion', type: 'select', options: [['', '— Choisir —'], ...S.data.trucks.map((t) => [t.id, `${t.plate} · ${t.brand || ''} (${S.TRUCK_STATUS[t.status] ? S.TRUCK_STATUS[t.status].l : t.status})`])] },
      { name: 'cargo', label: 'Marchandise transportée', placeholder: 'Ciment, 35 t' },
      { name: 'freight_amount', label: 'Montant du fret', type: 'number', min: 0 },
      { name: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 2 },
    ];
  }
  function openTrip(t) {
    if (!t && (!S.data.drivers.length || !S.data.trucks.length)) U.toast('Astuce : enregistrez d\'abord vos chauffeurs et camions pour les associer au voyage.', 'info', 5000);
    U.formModal({
      title: t ? `Voyage ${t.trip_number || ''}` : 'Nouveau voyage', subtitle: t ? `${t.departure_location} → ${t.arrival_location}` : 'Planifiez un transport', icon: 'route', size: 'lg',
      fields: tripFields(), values: t || { departure_date: U.today(), status: 'planned' },
      submitLabel: t ? 'Mettre à jour' : 'Enregistrer le voyage',
      onSubmit: async (d) => {
        if (d.arrival_date && d.departure_date && d.arrival_date < d.departure_date) { U.toast("La date d'arrivée précède la date de départ", 'error'); return false; }
        const r = await S.saveTrip(d, t && t.id);
        U.toast(`Voyage ${r.trip_number || ''} enregistré`, 'success'); App.changed();
      },
    });
  }
  function tripDetail(id) {
    const t = S.trip(id); if (!t) return;
    const d = S.driver(t.driver_id), k = S.truck(t.truck_id);
    const exp = S.data.expenses.filter((e) => e.trip_id === t.id || (e.truck_id && e.truck_id === t.truck_id && t.departure_date && e.date >= t.departure_date && e.date <= (t.arrival_date || U.today())));
    const expTot = exp.reduce((a, e) => a + U.num(e.amount), 0);
    const dur = t.arrival_date ? U.daysBetween(t.departure_date, t.arrival_date) : null;
    const m = U.modal({
      size: 'lg',
      rawHead: `<div class="detail-hero"><span class="plate">${esc(t.trip_number || 'VOYAGE')}</span> <span class="badge plain" style="background:rgba(255,255,255,.16);color:#fff">${S.TRIP_STATUS[t.status].l}</span>
        <h3>${esc(t.departure_location)} → ${esc(t.arrival_location)}</h3><div style="color:#C9D4E5;font-size:13px">${U.fmtLongDate(t.departure_date)}${t.distance_km ? ' · ' + U.fmtNum(t.distance_km) + ' km' : ''}</div>
        <button class="btn btn-icon" data-close aria-label="Fermer">${icon('x')}</button></div>`,
      body: `
        <div class="kv">
          <div><div class="k">Départ</div><div class="v">${U.fmtDate(t.departure_date)}</div></div>
          <div><div class="k">Arrivée</div><div class="v">${U.fmtDate(t.arrival_date)}</div></div>
          <div><div class="k">Durée</div><div class="v">${dur !== null ? U.plural(Math.max(dur, 0), 'jour') : '—'}</div></div>
          <div><div class="k">Marchandise</div><div class="v">${esc(t.cargo || '—')}</div></div>
        </div>
        <div class="two-col" style="margin-bottom:16px">
          <div class="summary" style="margin:0"><div class="avatar" style="background:${U.avatarColor(d ? d.full_name : '')}">${d ? U.initials(d.full_name) : '?'}</div><div><div class="s-t">${esc(d ? d.full_name : 'Aucun chauffeur')}</div><div class="s-s">${d ? esc(d.phone || '') + ' · permis ' + esc(d.license_number || '—') : ''}</div></div></div>
          <div class="summary" style="margin:0"><div class="s-ico" style="background:var(--navy)">${icon('truck')}</div><div><div class="s-t">${esc(k ? k.plate : 'Aucun camion')}</div><div class="s-s">${k ? esc(`${k.brand || ''} ${k.model || ''} · ${k.capacity || ''}`) : ''}</div></div></div>
        </div>
        <div class="kv">
          <div><div class="k">Fret facturé</div><div class="v" style="color:var(--primary)">${U.fmtMoney(t.freight_amount, { zero: true })}</div></div>
          <div><div class="k">Dépenses liées</div><div class="v" style="color:var(--rose)">${U.fmtMoney(expTot, { zero: true })}</div></div>
          <div><div class="k">Marge estimée</div><div class="v">${U.fmtMoney(U.num(t.freight_amount) - expTot, { zero: true })}</div></div>
          <div><div class="k">Coût / km</div><div class="v">${t.distance_km ? U.fmtMoney(expTot / t.distance_km, { zero: true }) : '—'}</div></div>
        </div>
        ${exp.length ? `<div class="section-lbl">Dépenses rattachées (camion sur la période)</div><div class="table-wrap"><table class="tbl"><tbody>${exp.map((e) => { const c = S.category(e.category_id) || {}; return `<tr><td>${U.fmtDate(e.date)}</td><td>${esc(c.icon || '')} ${esc(c.name || '—')}</td><td>${esc(e.description || '')}</td><td class="r nowrap">${U.fmtMoney(e.amount)}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
        ${t.notes ? `<div class="callout sky" style="margin-top:14px">${esc(t.notes)}</div>` : ''}`,
      foot: `${S.can('delete') ? `<button class="btn btn-soft-danger left" data-a="del">${icon('trash')} Supprimer</button>` : ''}
        ${t.status === 'planned' ? `<button class="btn btn-amber" data-a="start">${icon('route')} Démarrer</button>` : ''}
        ${t.status === 'in_progress' ? `<button class="btn btn-primary" data-a="done">${icon('flag')} Arrivé à destination</button>` : ''}
        <button class="btn btn-secondary" data-a="edit">${icon('edit')} Modifier</button>`,
    });
    m.el.querySelector('.modal-foot').onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      try {
        if (a === 'edit') { m.close(); openTrip(t); }
        if (a === 'start') { await S.saveTrip({ status: 'in_progress', departure_date: t.departure_date || U.today() }, t.id); m.close(); App.changed(); U.toast('Voyage démarré : chauffeur et camion passent « En voyage »', 'success'); }
        if (a === 'done') { await S.saveTrip({ status: 'completed', arrival_date: U.today() }, t.id); m.close(); App.changed(); U.toast('Voyage terminé : chauffeur et camion de nouveau disponibles', 'success'); }
        if (a === 'del') { m.close(); delTrip(t); }
      } catch (err) { U.toast(U.errMsg(err), 'error'); }
    };
  }
  async function delTrip(t) {
    if (!(await U.confirm({ danger: true, title: 'Supprimer ce voyage ?', message: `${t.trip_number || ''} ${t.departure_location} → ${t.arrival_location}`, okLabel: 'Supprimer' }))) return;
    try { await S.deleteTrip(t); App.changed(); U.toast('Voyage supprimé', 'success'); } catch (e) { U.toast(U.errMsg(e), 'error'); }
  }
  function tripRows() {
    let l = S.data.trips.slice();
    if (tState.filter) l = l.filter((t) => t.status === tState.filter);
    if (tState.q) l = l.filter((t) => U.matches(tState.q, t.trip_number, t.departure_location, t.arrival_location, t.cargo, S.driverName(t.driver_id), S.truckPlate(t.truck_id)));
    return l.sort((a, b) => String(b.departure_date || '').localeCompare(String(a.departure_date || '')));
  }
  function renderTrips(root, params) {
    if (params && params.filter !== undefined) tState.filter = params.filter;
    const all = S.data.trips;
    const done = all.filter((t) => t.status === 'completed');
    const km = done.reduce((a, t) => a + U.num(t.distance_km), 0);
    const freight = done.reduce((a, t) => a + U.num(t.freight_amount), 0);
    const list = tripRows();
    root.innerHTML = `
      ${U.pageHead('route', 'Voyages', 'Planifiez les transports, affectez chauffeurs et camions, suivez chaque trajet jusqu\'à l\'arrivée.', '', '#0284C7')}
      <div class="kpis">
        ${U.kpi({ icon: 'route', tone: 'sky', label: 'Voyages enregistrés', value: all.length, sub: `${all.filter((t) => t.status === 'planned').length} planifié(s)` })}
        ${U.kpi({ icon: 'truck', tone: 'amber', label: 'En cours', value: all.filter((t) => t.status === 'in_progress').length, sub: 'sur la route actuellement' })}
        ${U.kpi({ icon: 'gauge', tone: 'violet', label: 'Kilomètres parcourus', value: U.fmtNum(km) + '<small>km</small>', sub: `${done.length} voyage(s) terminé(s)` })}
        ${S.can('finance') ? U.kpi({ icon: 'coins', tone: 'green', label: 'Fret encaissé', value: U.fmtMoney(freight, { zero: true }), sub: done.length ? `moy. ${U.fmtMoney(freight / done.length)} / voyage` : '' }) : ''}
      </div>
      <div class="card">
        <div class="toolbar">
          <div class="chips">${[['', 'Tous'], ...Object.entries(S.TRIP_STATUS).map(([k, m]) => [k, m.l])].map(([k, l]) => `<button class="chip${tState.filter === k ? ' on' : ''}" data-filter="${k}">${l}<span class="n">${k ? all.filter((t) => t.status === k).length : all.length}</span></button>`).join('')}</div>
          <div class="grow"></div>
          <div class="input-icon" style="min-width:200px;flex:1;max-width:280px">${icon('search')}<input class="input" style="min-height:36px" data-q placeholder="Ville, chauffeur, camion…" value="${esc(tState.q)}"></div>
        </div>
        <div data-list>${tripTable(list)}</div>
      </div>`;
    root.onclick = (e) => {
      const f = e.target.closest('[data-filter]'); if (f) { tState.filter = f.dataset.filter; App.render(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const t = S.trip(b.dataset.id);
      ({ detail: () => tripDetail(t.id), edit: () => openTrip(t), del: () => delTrip(t), add: () => openTrip(null) })[b.dataset.act]();
    };
    root.querySelector('[data-q]').oninput = U.debounce((e) => { tState.q = e.target.value; root.querySelector('[data-list]').innerHTML = tripTable(tripRows()); }, 200);
  }
  function tripTable(list) {
    if (!list.length) return U.emptyState('route', 'Aucun voyage', 'Créez votre premier voyage avec le bouton +.', `<button class="btn btn-primary" data-act="add">${icon('plus')} Nouveau voyage</button>`);
    return `<div class="table-wrap"><table class="tbl stack-sm"><thead><tr><th>N°</th><th>Itinéraire</th><th>Chauffeur</th><th>Camion</th><th>Dates</th><th>Statut</th><th class="r">Fret</th><th class="r">Actions</th></tr></thead><tbody>
      ${list.map((t) => `<tr>
        <td class="first"><span class="mono nowrap" style="font-weight:600;font-size:12.5px;white-space:nowrap">${esc(t.trip_number || '—')}</span></td>
        <td data-l="Itinéraire"><div><div class="cell-main">${esc(t.departure_location)} → ${esc(t.arrival_location)}</div><div class="cell-sub">${esc(t.cargo || '')}${t.distance_km ? ' · ' + U.fmtNum(t.distance_km) + ' km' : ''}</div></div></td>
        <td data-l="Chauffeur">${esc(S.driverName(t.driver_id))}</td>
        <td data-l="Camion">${t.truck_id ? `<span class="plate">${esc(S.truckPlate(t.truck_id))}</span>` : '—'}</td>
        <td data-l="Dates" class="nowrap">${U.fmtDate(t.departure_date)}<div class="cell-sub">${t.arrival_date ? '→ ' + U.fmtDate(t.arrival_date) : ''}</div></td>
        <td data-l="Statut">${U.badge(S.TRIP_STATUS, t.status)}</td>
        <td data-l="Fret" class="r nowrap">${U.fmtMoney(t.freight_amount)}</td>
        <td class="acts-cell"><div class="acts"><button class="btn btn-secondary btn-sm" data-act="detail" data-id="${t.id}">${icon('eye')} Détails</button>
          <button class="btn btn-secondary btn-icon sm" data-act="edit" data-id="${t.id}" title="Modifier">${icon('edit')}</button>
          ${S.can('delete') ? `<button class="btn btn-soft-danger btn-icon sm" data-act="del" data-id="${t.id}" title="Supprimer">${icon('trash')}</button>` : ''}</div></td></tr>`).join('')}
      </tbody></table></div>`;
  }
  function excelTrips() {
    U.excel('Voyages', [{ name: 'Voyages', headers: ['N° voyage', 'Départ', 'Destination', 'Chauffeur', 'Camion', 'Date départ', 'Date arrivée', 'Statut', 'Distance (km)', 'Fret', 'Marchandise', 'Notes'],
      rows: tripRows().map((t) => [t.trip_number || '', t.departure_location, t.arrival_location, S.driverName(t.driver_id), S.truckPlate(t.truck_id), U.fmtDate(t.departure_date), t.arrival_date ? U.fmtDate(t.arrival_date) : '', S.TRIP_STATUS[t.status].l, U.num(t.distance_km) || '', U.num(t.freight_amount) || '', t.cargo || '', t.notes || '']) }]);
  }
  Pages.trips = { title: 'Voyages', icon: 'route', render: renderTrips, excel: excelTrips, fab: { icon: 'plus', label: 'Nouveau voyage', action: () => openTrip(null) } };

  /* ====================================================================
     CHAUFFEURS
     ==================================================================== */
  const DRV_FIELDS = [
    { name: 'full_name', label: 'Nom complet', required: true, span: 2 },
    { name: 'phone', label: 'Téléphone', type: 'tel' },
    { name: 'status', label: 'Statut', type: 'select', options: Object.entries(S.DRIVER_STATUS).map(([k, m]) => [k, m.l]) },
    { name: 'license_number', label: 'N° de permis', mono: true },
    { name: 'license_expiry', label: 'Expiration du permis', type: 'date' },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 2 },
  ];
  function openDriver(d) {
    U.formModal({ title: d ? 'Modifier le chauffeur' : 'Nouveau chauffeur', icon: 'idcard', fields: DRV_FIELDS, values: d || { status: 'available' },
      onSubmit: async (x) => {
        if (d) await S.update('drivers', d.id, x); else await S.insert('drivers', x);
        await S.log('note', '👷', `Chauffeur ${d ? 'modifié' : 'ajouté'} — ${x.full_name}`);
        U.toast(d ? 'Chauffeur mis à jour' : 'Chauffeur ajouté', 'success'); App.changed();
      } });
  }
  async function delDriver(d) {
    const busy = S.data.trips.some((t) => t.driver_id === d.id && t.status === 'in_progress');
    if (busy) return U.toast('Ce chauffeur est en voyage : terminez le voyage avant de le supprimer.', 'warn');
    if (!(await U.confirm({ danger: true, title: 'Supprimer ce chauffeur ?', message: `${d.full_name} sera retiré(e). Ses voyages passés sont conservés.`, okLabel: 'Supprimer' }))) return;
    try { await S.remove('drivers', d.id); S.data.trips.forEach((t) => { if (t.driver_id === d.id) t.driver_id = null; }); await S.log('note', '🗑️', `Chauffeur supprimé — ${d.full_name}`); App.changed(); U.toast('Chauffeur supprimé', 'success'); }
    catch (e) { U.toast(U.errMsg(e), 'error'); }
  }
  function renderDrivers(root) {
    const list = S.data.drivers.slice().sort((a, b) => a.full_name.localeCompare(b.full_name));
    root.innerHTML = `
      ${U.pageHead('idcard', 'Chauffeurs', 'Équipe de conduite, disponibilité en temps réel et validité des permis.', '', '#D97706')}
      <div class="kpis">${Object.entries(S.DRIVER_STATUS).map(([k, m], i) => U.kpi({ icon: ['check-circle', 'route', 'clock', 'alert'][i], tone: ['green', 'amber', 'slate', 'rose'][i], label: m.l, value: list.filter((d) => d.status === k).length })).join('')}</div>
      ${list.length ? `<div class="cards">${list.map((d) => {
        const trips = S.data.trips.filter((t) => t.driver_id === d.id && t.status === 'completed');
        const cur = S.data.trips.find((t) => t.driver_id === d.id && t.status === 'in_progress');
        const exp = d.license_expiry ? U.daysBetween(U.today(), d.license_expiry) : null;
        return `<div class="ecard" style="--accent:${{ available: '#0E9F6E', on_trip: '#D97706', off_duty: '#64748B', suspended: '#E11D48' }[d.status] || '#64748B'};cursor:default">
          <div class="ec-head"><div class="row" style="flex-wrap:nowrap;min-width:0"><div class="avatar" style="background:${U.avatarColor(d.full_name)}">${U.initials(d.full_name)}</div><div style="min-width:0"><div class="ec-title">${esc(d.full_name)}</div><div class="cell-sub">${esc(d.phone || 'Pas de téléphone')}</div></div></div>${U.badge(S.DRIVER_STATUS, d.status)}</div>
          <div class="ec-meta"><div><div class="k">Permis</div><div class="v mono" style="font-size:12px">${esc(d.license_number || '—')}</div></div><div><div class="k">Expire le</div><div class="v">${U.fmtDate(d.license_expiry)}</div></div>
            <div><div class="k">Voyages</div><div class="v">${trips.length}</div></div><div><div class="k">Km parcourus</div><div class="v">${U.fmtNum(trips.reduce((a, t) => a + U.num(t.distance_km), 0))}</div></div></div>
          ${cur ? `<div class="ec-note" style="background:var(--sky-50)">${icon('route')}<span>En voyage : ${esc(cur.departure_location)} → ${esc(cur.arrival_location)} (${esc(cur.trip_number || '')})</span></div>` : ''}
          ${exp !== null && exp < 0 ? `<div class="alert-line danger">${icon('alert')} Permis expiré depuis ${-exp} jour(s)</div>` : exp !== null && exp <= 30 ? `<div class="alert-line">${icon('alert')} Permis expire dans ${exp} jour(s)</div>` : ''}
          <div class="ec-foot">${d.phone ? `<a class="btn btn-secondary btn-icon sm" href="tel:${esc(d.phone.replace(/\s/g, ''))}" title="Appeler">${icon('phone')}</a>` : ''}
            <button class="btn btn-secondary btn-sm" data-act="edit" data-id="${d.id}">${icon('edit')} Modifier</button>
            ${S.can('delete') ? `<button class="btn btn-soft-danger btn-icon sm" data-act="del" data-id="${d.id}" title="Supprimer">${icon('trash')}</button>` : ''}</div>
        </div>`;
      }).join('')}</div>` : `<div class="card">${U.emptyState('idcard', 'Aucun chauffeur', 'Ajoutez vos chauffeurs pour les affecter aux voyages.', `<button class="btn btn-primary" data-act="add">${icon('plus')} Ajouter un chauffeur</button>`)}</div>`}`;
    root.onclick = (e) => { const b = e.target.closest('[data-act]'); if (!b) return; const d = S.driver(b.dataset.id); ({ edit: () => openDriver(d), del: () => delDriver(d), add: () => openDriver(null) })[b.dataset.act](); };
  }
  function excelDrivers() {
    U.excel('Chauffeurs', [{ name: 'Chauffeurs', headers: ['Nom', 'Téléphone', 'N° permis', 'Expiration permis', 'Statut', 'Voyages terminés', 'Km parcourus', 'Notes'],
      rows: S.data.drivers.map((d) => { const tr = S.data.trips.filter((t) => t.driver_id === d.id && t.status === 'completed'); return [d.full_name, d.phone || '', d.license_number || '', d.license_expiry ? U.fmtDate(d.license_expiry) : '', S.DRIVER_STATUS[d.status].l, tr.length, tr.reduce((a, t) => a + U.num(t.distance_km), 0), d.notes || '']; }) }]);
  }
  Pages.drivers = { title: 'Chauffeurs', icon: 'idcard', render: renderDrivers, excel: excelDrivers, fab: { icon: 'user-plus', label: 'Ajouter un chauffeur', action: () => openDriver(null) } };

  /* ====================================================================
     CAMIONS
     ==================================================================== */
  const TRK_FIELDS = [
    { name: 'plate', label: 'Immatriculation', required: true, upper: true, mono: true },
    { name: 'status', label: 'Statut', type: 'select', options: Object.entries(S.TRUCK_STATUS).map(([k, m]) => [k, m.l]) },
    { name: 'brand', label: 'Marque' }, { name: 'model', label: 'Modèle' },
    { name: 'year', label: 'Année', type: 'number', min: 1950 }, { name: 'capacity', label: 'Capacité', placeholder: '40 t' },
    { name: 'km', label: 'Kilométrage', type: 'number', min: 0 }, { name: 'last_service', label: 'Dernier entretien', type: 'date' },
    { name: 'next_service', label: 'Prochain entretien', type: 'date' },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 2 },
  ];
  function openTruck(t) {
    U.formModal({ title: t ? 'Modifier le camion' : 'Nouveau camion', icon: 'truck', fields: TRK_FIELDS, values: t || { status: 'available' },
      onSubmit: async (x) => {
        if (x.status === 'on_trip' && !(t && t.status === 'on_trip')) { U.toast("Le statut « En voyage » est défini automatiquement par les voyages en cours.", 'warn'); return false; }
        if (t) await S.update('trucks', t.id, x); else await S.insert('trucks', x);
        await S.log('note', '🚛', `Camion ${t ? 'modifié' : 'ajouté'} — ${x.plate}`, { plate: x.plate });
        U.toast(t ? 'Camion mis à jour' : 'Camion ajouté', 'success'); App.changed();
      } });
  }
  async function delTruck(t) {
    if (S.data.trips.some((x) => x.truck_id === t.id && x.status === 'in_progress')) return U.toast('Ce camion est en voyage : terminez le voyage avant de le supprimer.', 'warn');
    if (!(await U.confirm({ danger: true, title: 'Supprimer ce camion ?', message: `${t.plate} sera retiré de la flotte. Les voyages et dépenses passés sont conservés.`, okLabel: 'Supprimer' }))) return;
    try { await S.remove('trucks', t.id); await S.log('note', '🗑️', `Camion supprimé — ${t.plate}`, { plate: t.plate }); App.changed(); U.toast('Camion supprimé', 'success'); }
    catch (e) { U.toast(U.errMsg(e), 'error'); }
  }
  function renderTrucks(root) {
    const list = S.data.trucks.slice().sort((a, b) => a.plate.localeCompare(b.plate));
    root.innerHTML = `
      ${U.pageHead('truck', 'Camions', 'Disponibilité de la flotte, entretiens programmés et coûts par véhicule.', '', '#0B1628')}
      <div class="kpis">${Object.entries(S.TRUCK_STATUS).map(([k, m], i) => U.kpi({ icon: ['check-circle', 'route', 'wrench', 'alert'][i], tone: ['green', 'amber', 'violet', 'rose'][i], label: m.l, value: list.filter((t) => t.status === k).length, sub: k === 'available' ? 'prêts à partir' : '' })).join('')}</div>
      ${list.length ? `<div class="cards">${list.map((t) => {
        const cur = S.data.trips.find((x) => x.truck_id === t.id && x.status === 'in_progress');
        const svc = t.next_service ? U.daysBetween(U.today(), t.next_service) : null;
        const cost = S.data.expenses.filter((e) => e.truck_id === t.id).reduce((a, e) => a + U.num(e.amount), 0);
        const color = { available: '#0E9F6E', on_trip: '#D97706', maintenance: '#7C3AED', out_of_service: '#E11D48' }[t.status] || '#64748B';
        return `<div class="ecard" style="--accent:${color};cursor:default">
          <div class="ec-head"><div class="row" style="flex-wrap:nowrap;min-width:0"><div class="avatar" style="background:${color};border-radius:12px">${icon('truck', 20)}</div><div style="min-width:0"><div class="ec-title">${esc(t.plate)}</div><div class="cell-sub">${esc([t.brand, t.model, t.year].filter(Boolean).join(' · ') || '—')}</div></div></div>${U.badge(S.TRUCK_STATUS, t.status)}</div>
          <div class="ec-meta"><div><div class="k">Capacité</div><div class="v">${esc(t.capacity || '—')}</div></div><div><div class="k">Kilométrage</div><div class="v">${t.km ? U.fmtNum(t.km) + ' km' : '—'}</div></div>
            <div><div class="k">Prochain entretien</div><div class="v">${U.fmtDate(t.next_service)}</div></div><div><div class="k">Dépenses cumulées</div><div class="v">${U.fmtMoney(cost, { zero: true })}</div></div></div>
          ${cur ? `<div class="ec-note" style="background:var(--sky-50)">${icon('route')}<span>${esc(cur.departure_location)} → ${esc(cur.arrival_location)} · ${esc(S.driverName(cur.driver_id))}</span></div>` : ''}
          ${svc !== null && svc < 0 ? `<div class="alert-line danger">${icon('wrench')} Entretien en retard de ${-svc} jour(s)</div>` : svc !== null && svc <= 15 ? `<div class="alert-line">${icon('wrench')} Entretien dans ${svc} jour(s)</div>` : ''}
          <div class="ec-foot">
            ${t.status === 'available' ? `<button class="btn btn-soft btn-sm" data-act="trip" data-id="${t.id}">${icon('route')} Affecter</button>` : ''}
            <button class="btn btn-secondary btn-sm" data-act="edit" data-id="${t.id}">${icon('edit')} Modifier</button>
            ${S.can('delete') ? `<button class="btn btn-soft-danger btn-icon sm" data-act="del" data-id="${t.id}" title="Supprimer">${icon('trash')}</button>` : ''}</div>
        </div>`;
      }).join('')}</div>` : `<div class="card">${U.emptyState('truck', 'Aucun camion', 'Ajoutez vos camions pour suivre leur disponibilité.', `<button class="btn btn-primary" data-act="add">${icon('plus')} Ajouter un camion</button>`)}</div>`}`;
    root.onclick = (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return; const t = S.truck(b.dataset.id);
      ({ edit: () => openTruck(t), del: () => delTruck(t), add: () => openTruck(null), trip: () => { openTrip(null); setTimeout(() => { const s = document.querySelector('.modal [name=truck_id]'); if (s) s.value = t.id; }, 60); } })[b.dataset.act]();
    };
  }
  function excelTrucks() {
    U.excel('Camions', [{ name: 'Camions', headers: ['Plaque', 'Marque', 'Modèle', 'Année', 'Capacité', 'Km', 'Statut', 'Dernier entretien', 'Prochain entretien', 'Dépenses cumulées', 'Notes'],
      rows: S.data.trucks.map((t) => [t.plate, t.brand || '', t.model || '', t.year || '', t.capacity || '', U.num(t.km) || '', S.TRUCK_STATUS[t.status].l, t.last_service ? U.fmtDate(t.last_service) : '', t.next_service ? U.fmtDate(t.next_service) : '', S.data.expenses.filter((e) => e.truck_id === t.id).reduce((a, e) => a + U.num(e.amount), 0), t.notes || '']) }]);
  }
  Pages.trucks = { title: 'Camions', icon: 'truck', render: renderTrucks, excel: excelTrucks, fab: { icon: 'plus', label: 'Ajouter un camion', action: () => openTruck(null) } };
})();
