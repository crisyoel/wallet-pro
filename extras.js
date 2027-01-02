// EXTRAS: "Tu semana", gastos fijos, montos animados y confeti. No modifica app.js
(() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sum = list => list.reduce((a, t) => a + Number(t.amount), 0);
  const fixed = () => appConfig.fixed || (appConfig.fixed = []);
  const monthKey = () => getTodayStr().slice(0, 7);

  document.head.insertAdjacentHTML('beforeend', `<style>
    #week-card { background: linear-gradient(160deg, color-mix(in srgb, var(--accent) 16%, var(--bg-surface)), var(--bg-surface) 60%); }
    .wk { background: var(--bg-subtle); border-radius: 14px; padding: 12px; margin-bottom: 8px; font-size: .84rem; line-height: 1.5; }
    .wk b.big { display: block; font-size: 1.5rem; }
    .up { color: var(--green); } .down { color: var(--red); }
    .fx { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    .fx span { flex: 1; min-width: 0; }
    .fx button, #fx-form button, #fx-form input { border: 1px solid var(--border); background: var(--bg-surface); color: var(--text-primary); border-radius: 10px; padding: 8px; }
    #fx-form { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 10px; }
    #fx-form input { width: 100%; min-width: 0; }
    .confetti { position: fixed; top: -12px; width: 9px; height: 14px; z-index: 300; pointer-events: none; }
  </style>`);

  document.getElementById('tab-dashboard').insertAdjacentHTML('beforeend', `
    <section class="surface-card" id="week-card">
      <div class="section-head"><div><h2>✨ Tu semana</h2><p class="section-sub">Últimos 7 días</p></div></div>
      <div id="week-body"></div>
      <div class="wk"><strong>📅 Gastos fijos del mes</strong><div id="fx-list"></div>
        <form id="fx-form">
          <input id="fx-name" placeholder="Ej. Internet" required>
          <input id="fx-amount" type="number" step="0.01" min="0.01" placeholder="Monto $" required>
          <input id="fx-day" type="number" min="1" max="31" placeholder="Día de pago" required>
          <button type="submit">+ Agregar</button>
        </form>
      </div>
    </section>`);

  const dueDay = f => {
    const now = new Date();
    return Math.min(f.day, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate());
  };
  const unpaid = () => fixed().filter(f => f.paid !== monthKey());

  function renderWeek() {
    const between = (from, to) => appState.transactions.filter(t => t.type !== 'transfer' && t.date >= getDaysAgoStr(from) && t.date <= getDaysAgoStr(to));
    const week = between(6, 0);
    const spent = sum(week.filter(t => t.type === 'expense'));
    const earned = sum(week.filter(t => t.type === 'income'));
    const diff = spent - sum(between(13, 7).filter(t => t.type === 'expense'));
    const byCat = type => appState.categories.filter(c => c.type === type)
      .map(c => ({ name: c.name, total: sum(week.filter(t => t.categoryId === c.id)) }))
      .filter(c => c.total > 0).sort((a, b) => b.total - a.total);
    const top = byCat('expense')[0];
    const now = new Date();
    const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
    const free = appState.wallets.filter(w => w.type !== 'Ahorro').reduce((a, w) => a + calculateWalletBalance(w.id), 0) - sum(unpaid());
    const kept = earned - spent;

    document.getElementById('week-body').innerHTML = `
      <div class="wk">Puedes gastar hoy<b class="big">${formatMoney(Math.max(0, free / daysLeft))}</b>Sin ahorros ni pagos fijos pendientes · quedan ${daysLeft} días del mes</div>
      <div class="wk"><b class="${diff > 0 ? 'down' : 'up'}">${diff > 0 ? '▲' : '▼'} ${diff === 0 ? 'Gastaste igual que' : `Gastaste ${formatMoney(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que`} los 7 días anteriores</b></div>
      <div class="wk">🔥 En qué se te va: <strong>${top ? `${esc(top.name)} (${formatMoney(top.total)})` : 'sin gastos todavía'}</strong></div>
      <div class="wk">💰 De dónde entra:${byCat('income').map(c => `<div class="fx"><span>${esc(c.name)}</span><strong class="up">${formatMoney(c.total)}</strong></div>`).join('') || ' sin ingresos todavía'}</div>
      <div class="wk">🐷 ${earned === 0 ? 'Cuando registres ingresos verás cuánto guardas.' : kept >= 0 ? `De cada $10 que entraron te quedaron <strong class="up">${formatMoney(kept / earned * 10)}</strong>` : `<strong class="down">Gastaste ${formatMoney(-kept)} más de lo que entró</strong>`}</div>`;

    document.getElementById('fx-list').innerHTML = fixed().map(f => {
      const paid = f.paid === monthKey();
      const late = !paid && dueDay(f) < now.getDate();
      return `<div class="fx"><span>${esc(f.name)} · ${formatMoney(f.amount)}<br><small class="${late ? 'down' : ''}">${paid ? '✅ Pagado' : `${late ? 'Atrasado, era' : 'Vence'} el día ${dueDay(f)}`}</small></span>
        <button type="button" data-pay="${f.id}">${paid ? 'Deshacer' : 'Pagado'}</button>
        <button type="button" data-del="${f.id}" aria-label="Borrar">🗑</button></div>`;
    }).join('') || '<div class="fx">Aún no tienes pagos fijos.</div>';
  }

  function celebrate() {
    const done = appConfig.celebrated || (appConfig.celebrated = []);
    const fresh = appState.goals.filter(g => g.target > 0 && g.saved >= g.target && !done.includes(g.id));
    if (!fresh.length) return;
    fresh.forEach(g => done.push(g.id));
    saveConfig();
    showToast(`🎉 ¡Meta cumplida: ${fresh[0].name}!`);
    if (calm()) return;
    for (let i = 0; i < 80; i++) {
      const p = document.createElement('i');
      p.className = 'confetti';
      p.style.left = Math.random() * 100 + 'vw';
      p.style.background = `hsl(${Math.random() * 360} 90% 60%)`;
      document.body.appendChild(p);
      p.animate([{ transform: 'none' }, { transform: `translate(${Math.random() * 120 - 60}px, 105vh) rotate(720deg)` }],
        { duration: 1600 + Math.random() * 1400 }).onfinish = () => p.remove();
    }
  }

  // Los montos suben contando al abrir la app
  function countUp(el) {
    const final = el.textContent;
    const value = Number(final.replace(/[^0-9.]/g, ''));
    const sign = final.startsWith('+') ? '+' : final.startsWith('-') ? '-' : '';
    let last = final, start;
    requestAnimationFrame(function step(time) {
      if (el.textContent !== last) return; // llegó un dato nuevo
      start = start || time;
      const p = Math.min(1, (time - start) / 900);
      last = p === 1 ? final : sign + formatMoney(value * (1 - (1 - p) ** 3));
      el.textContent = last;
      if (p < 1) requestAnimationFrame(step);
    });
  }

  const baseAll = renderAll, baseGoals = renderGoals;
  renderAll = () => { baseAll(); renderWeek(); };
  renderGoals = () => { baseGoals(); celebrate(); };

  const refresh = () => { saveConfig(); renderWeek(); };
  document.getElementById('fx-form').addEventListener('submit', e => {
    e.preventDefault();
    const val = id => document.getElementById(id).value.trim();
    fixed().push({ id: generateId('fx'), name: val('fx-name'), amount: Number(val('fx-amount')), day: Number(val('fx-day')) });
    e.target.reset();
    refresh();
  });
  document.getElementById('fx-list').addEventListener('click', e => {
    const { pay, del } = e.target.dataset;
    const item = fixed().find(f => f.id === (pay || del));
    if (!item) return;
    if (pay) item.paid = item.paid === monthKey() ? '' : monthKey();
    else if (confirm('¿Borrar este gasto fijo?')) appConfig.fixed = fixed().filter(f => f !== item);
    refresh();
  });

  document.addEventListener('DOMContentLoaded', () => {
    if (!calm()) ['total-balance', 'period-income', 'period-expense'].forEach(id => countUp(document.getElementById(id)));
    const soon = unpaid().filter(f => dueDay(f) - new Date().getDate() <= 3);
    if (soon.length) setTimeout(() => showToast(`📅 Por pagar: ${soon.map(f => f.name).join(', ')}`), 1200);
  });
})();