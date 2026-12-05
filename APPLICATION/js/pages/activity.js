/* ==========================================================================
   Journal d'activité — traçabilité de tous les gestes
   ========================================================================== */
(function () {
  const esc = U.esc;
  const state = { type: '', q: '', limit: 60 };
  const TYPES = [['', 'Tout'], ['arrival', '🚗 Entrées'], ['departure', '🏁 Sorties'], ['repair', '🔧 Réparations'], ['payment', '💰 Paiements'], ['trip', '🚚 Voyages'], ['expense', '💸 Dépenses'], ['note', '📝 Autres']];

  function rows() {
    return S.data.activity_log.filter((l) => (!state.type || l.type === state.type || (state.type === 'note' && l.type === 'status_change')) && (!state.q || U.matches(state.q, l.message, l.plate, l.actor)));
  }
  function render(root) {
    const list = rows();
    const today = S.data.activity_log.filter((l) => U.isoDate(U.toDate(l.created_at)) === U.today()).length;
    // regroupement par jour
    const groups = [];
    list.slice(0, state.limit).forEach((l) => {
      const k = U.isoDate(U.toDate(l.created_at));
      if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, items: [] });
      groups[groups.length - 1].items.push(l);
    });
    root.innerHTML = `
      ${U.pageHead('history', "Journal d'activité", `Chaque geste est tracé : qui, quoi, quand. ${today} évènement(s) aujourd'hui.`, '', '#475569')}
      <div class="card">
        <div class="toolbar">
          <div class="chips">${TYPES.map(([k, l]) => `<button class="chip${state.type === k ? ' on' : ''}" data-type="${k}">${l}</button>`).join('')}</div>
          <div class="grow"></div>
          <div class="input-icon" style="min-width:200px;flex:1;max-width:280px">${icon('search')}<input class="input" style="min-height:36px" data-q placeholder="Plaque, utilisateur, texte…" value="${esc(state.q)}"></div>
        </div>
        ${groups.length ? groups.map((g) => `<div class="section-lbl" style="margin:14px 20px 4px">${esc(U.fmtLongDate(g.k))}</div><div class="feed">${g.items.map(VehUI.feedItem).join('')}</div>`).join('')
          : U.emptyState('history', 'Aucun évènement', 'Rien ne correspond à ces critères.')}
        ${list.length > state.limit ? `<div style="text-align:center;padding:16px"><button class="btn btn-secondary" data-more>Afficher plus (${list.length - state.limit} restants)</button></div>` : ''}
      </div>`;
    root.onclick = (e) => {
      const t = e.target.closest('[data-type]'); if (t) { state.type = t.dataset.type; state.limit = 60; App.render(); return; }
      if (e.target.closest('[data-more]')) { state.limit += 100; App.render(); }
    };
    root.querySelector('[data-q]').oninput = U.debounce((e) => { state.q = e.target.value; App.render(); const q = root.querySelector('[data-q]'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 300);
  }
  function exportExcel() {
    U.excel('Journal', [{ name: 'Journal', headers: ['Date', 'Heure', 'Type', 'Plaque', 'Message', 'Utilisateur'],
      rows: rows().map((l) => { const d = U.toDate(l.created_at); return [U.fmtDate(d), d ? d.toTimeString().slice(0, 5) : '', l.type, l.plate || '', l.message, l.actor || '']; }) }]);
  }
  Pages.activity = { title: 'Journal', icon: 'history', render, excel: exportExcel, fab: null };
})();
