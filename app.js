// ==========================================
// CONSTANTES Y CATÁLOGO DE ÍCONOS LUCIDE
// ==========================================
const STORAGE_KEY = 'wallet_pro_data_v4';
const CONFIG_KEY = 'wallet_pro_config_v4';

const MONTH_SHORT_NAMES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

const WALLET_ICONS = [
  'wallet', 'banknote', 'landmark', 'smartphone', 'bitcoin', 'piggy-bank',
  'credit-card', 'coins', 'briefcase', 'gem', 'shield-check', 'globe', 'dollar-sign', 'store', 'building-2', 'hand-coins', 'vault', 'car'
];

const CATEGORY_ICONS = [
  'utensils', 'shopping-bag', 'car', 'bike', 'home', 'zap',
  'landmark', 'ticket', 'heart-pulse', 'gamepad-2', 'gift', 'wrench',
  'briefcase', 'trending-up', 'dollar-sign', 'award', 'coffee', 'plane', 'scissors', 'droplets', 'shirt', 'smartphone', 'wifi', 'fuel', 'graduation-cap', 'dumbbell', 'baby', 'dog', 'pill', 'music'
];

let supabaseClient = null;
let orderingWallets = false;
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
let currentUser = null;
let trendChartInstance = null;
let netComparisonChartInstance = null;
let netMarginDonutInstance = null;
let deferredInstallPrompt = null;

// Estados de temporalidad y vistas
let chartPeriod = '7d';        // '7d' | '30d' | '1y' | 'all'
let netPeriod = '7d';          // '7d' | '30d' | '1y' | 'all'
let catPeriod = '30d';         // '7d' | '30d' | '1y' | 'all'
let txRange = 'today';         // 'today' | '7d' | '30d' | 'all'
let catFlowFilter = 'expense'; // 'expense' | 'income'

const defaultState = {
  wallets: [
    { id: 'w-cash', name: 'Efectivo', type: 'Efectivo', initialBalance: 150.00, color: '#059669', icon: 'banknote' },
    { id: 'w-bank', name: 'Banco', type: 'Banco', initialBalance: 850.00, color: '#2563eb', icon: 'landmark' },
    { id: 'w-yape', name: 'Yape / Digital', type: 'Digital', initialBalance: 120.00, color: '#7c3aed', icon: 'smartphone' },
    { id: 'w-crypto', name: 'Criptomonedas', type: 'Cripto', initialBalance: 300.00, color: '#ea580c', icon: 'bitcoin' }
  ],
  categories: [
    { id: 'c-food', name: 'Alimentación', type: 'expense', icon: 'utensils', color: '#ef4444' },
    { id: 'c-tax', name: 'Impuestos', type: 'expense', icon: 'landmark', color: '#475569' },
    { id: 'c-lotto', name: 'Lotería', type: 'expense', icon: 'ticket', color: '#f59e0b' },
    { id: 'c-trans', name: 'Transporte', type: 'expense', icon: 'bike', color: '#3b82f6' },
    { id: 'c-sal', name: 'Salario', type: 'income', icon: 'briefcase', color: '#10b981' },
    { id: 'c-extra', name: 'Ventas / Extra', type: 'income', icon: 'trending-up', color: '#8b5cf6' }
  ],
  transactions: [
    {
      id: 'tx-1',
      type: 'income',
      amount: 120.00,
      walletId: 'w-bank',
      categoryId: 'c-sal',
      date: getDaysAgoStr(3),
      note: 'Pago semanal'
    },
    {
      id: 'tx-2',
      type: 'expense',
      amount: 18.50,
      walletId: 'w-cash',
      categoryId: 'c-food',
      date: getDaysAgoStr(1),
      note: 'Almuerzo'
    }
  ],
  goals: [
    { id: 'g-1', name: 'Fondo de Emergencia', saved: 350.00, target: 1000.00, color: '#10b981' }
  ],
  budgets: [
    { id: 'b-1', categoryId: 'c-food', monthlyLimit: 250.00 }
  ]
};

let appState = loadLocalState();
let appConfig = loadConfig();

// ==========================================
// UTILIDADES DE FECHA Y FORMATO
// ==========================================
function toLocalDateStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayStr() {
  return toLocalDateStr(new Date());
}

function getDaysAgoStr(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return toLocalDateStr(d);
}

function formatAxisLabel(dateStr, periodKey) {
  const parts = dateStr.split('-');
  const monthIdx = Number(parts[1]) - 1;
  const dayNum = Number(parts[2]);
  const monthLabel = MONTH_SHORT_NAMES[monthIdx] || '';

  if (periodKey === '1y' || periodKey === 'all') {
    return `'${parts[0].slice(2)} ${monthLabel}`;
  }
  return `${dayNum} ${monthLabel}`;
}

function getPeriodRange(periodKey) {
  const now = new Date();
  const endStr = toLocalDateStr(now);

  if (periodKey === 'all') {
    let earliest = endStr;
    for (const tx of appState.transactions) {
      if (tx.date < earliest) earliest = tx.date;
    }
    const startDate = new Date(earliest + 'T00:00:00');
    const diffTime = Math.max(0, now - startDate);
    const daysCount = Math.max(7, Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1);
    return { startStr: earliest, endStr, label: 'TODO', daysCount };
  }
  if (periodKey === '30d') {
    return { startStr: getDaysAgoStr(29), endStr, label: '30D', daysCount: 30 };
  }
  if (periodKey === '1y') {
    return { startStr: getDaysAgoStr(364), endStr, label: '1A', daysCount: 365 };
  }
  return { startStr: getDaysAgoStr(6), endStr, label: '7D', daysCount: 7 };
}

function formatMoney(amount) {
  const num = Number(amount) || 0;
  return '$' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function generateId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 2500);
}

function refreshIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// ==========================================
// PERSISTENCIA LOCAL Y SUPABASE AUTH + SYNC
// ==========================================
function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        wallets: parsed.wallets || defaultState.wallets,
        categories: parsed.categories || defaultState.categories,
        transactions: parsed.transactions || defaultState.transactions,
        goals: parsed.goals || [],
        budgets: parsed.budgets || []
      };
    }
  } catch (e) {}
  saveLocalState(defaultState);
  return structuredClone(defaultState);
}

function saveLocalState(state = appState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return {
    accent: '#2563eb',
    darkMode: false,
    supabaseUrl: '',
    supabaseKey: ''
  };
}

function saveConfig() {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(appConfig));
}

function updateSyncBadge() {
  const badge = document.getElementById('sync-badge');
  const text = document.getElementById('sync-text');
  const loggedBox = document.getElementById('auth-logged-in');
  const userEmailEl = document.getElementById('auth-user-email');

  if (supabaseClient && currentUser) {
    badge.className = 'status-pill cloud';
    text.textContent = 'Nube Activa';
    loggedBox.classList.remove('hidden');
    userEmailEl.textContent = currentUser.email || 'Sesión iniciada';
  } else if (supabaseClient) {
    badge.className = 'status-pill local';
    text.textContent = 'Sin Sesión';
    loggedBox.classList.add('hidden');
  } else {
    badge.className = 'status-pill local';
    text.textContent = 'Local';
    loggedBox.classList.add('hidden');
  }
}

async function initSupabaseClient() {
  if (!appConfig.supabaseUrl || !appConfig.supabaseKey) {
    supabaseClient = null;
    currentUser = null;
    updateSyncBadge();
    return false;
  }

  try {
    supabaseClient = window.supabase.createClient(appConfig.supabaseUrl, appConfig.supabaseKey);
    const { data } = await supabaseClient.auth.getSession();
    currentUser = data?.session?.user || null;

    supabaseClient.auth.onAuthStateChange(async (_event, session) => {
      currentUser = session?.user || null;
      updateSyncBadge();
      if (currentUser) setTimeout(pullFromSupabase, 0);
    });

    updateSyncBadge();
    if (currentUser) {
      await pullFromSupabase();
    }
    return true;
  } catch (err) {
    console.error('Error inicializando Supabase:', err);
    updateSyncBadge();
    return false;
  }
}

const PENDING_KEY = 'wallet_pro_pending';
const OWNER_KEY = 'wallet_pro_owner';
const TABLES = ['wallets', 'categories', 'transactions', 'goals', 'budgets'];
const toRow = {
  wallets: w => ({ id: w.id, name: w.name, type: w.type, initial_balance: w.initialBalance, color: w.color, icon: w.icon }),
  categories: c => ({ id: c.id, name: c.name, type: c.type, color: c.color, icon: c.icon }),
  transactions: t => ({ id: t.id, type: t.type, amount: t.amount, date: t.date, note: t.note, wallet_id: t.walletId, category_id: t.categoryId,
    ...(t.type === 'transfer' ? { from_wallet_id: t.fromWalletId, to_wallet_id: t.toWalletId } : {}) }),
  goals: g => ({ id: g.id, name: g.name, saved: g.saved, target: g.target, color: g.color }),
  budgets: b => ({ id: b.id, category_id: b.categoryId, monthly_limit: b.monthlyLimit })
};
let syncQueue = Promise.resolve();

function getPending() { return JSON.parse(localStorage.getItem(PENDING_KEY) || '[]'); }
function setPending(list) { localStorage.setItem(PENDING_KEY, JSON.stringify(list)); }
function addPending(item) {
  setPending([...getPending().filter(p => !(p.table === item.table && p.id === item.id)), item]);
}

async function flushPending() {
  if (!supabaseClient || !currentUser || localStorage.getItem(OWNER_KEY) !== currentUser.id) return;
  for (const p of getPending()) {
    const q = supabaseClient.from(p.table);
    const { error } = p.row ? await q.upsert({ ...p.row, user_id: currentUser.id }) : await q.delete().eq('id', p.id);
    if (error) { console.error(p.table, error.message); continue; }
    const same = JSON.stringify(p);
    setPending(getPending().filter(x => JSON.stringify(x) !== same));
  }
  if (getPending().length) showToast('Hay cambios sin subir. Siguen guardados en este equipo.');
}

function freshState() {
  const s = structuredClone(defaultState);
  s.wallets = s.wallets.map(w => ({ ...w, id: generateId('w'), initialBalance: 0, sample: true }));
  s.categories = s.categories.map(c => ({ ...c, id: generateId('c'), sample: true }));
  return { ...s, transactions: [], goals: [], budgets: [] };
}

// Primera vez con esta cuenta: sube lo que solo existe en este equipo
async function linkAccount() {
  const owner = localStorage.getItem(OWNER_KEY);
  if (owner === currentUser.id) return true;
  if (owner) {
    if (getPending().length) { showToast('Este equipo tiene cambios de otra cuenta sin subir'); return false; }
    appState = freshState();
  }
  const res = await Promise.all(TABLES.map(t => supabaseClient.from(t).select('id')));
  if (res.some(r => r.error)) return false;
  const hasCloud = res[0].data.length > 0;
  const defaults = TABLES.flatMap(t => defaultState[t].map(x => x.id));
  const demo = ['tx-1', 'tx-2', 'g-1', 'b-1'];
  TABLES.forEach((table, i) => {
    const inCloud = new Set(res[i].data.map(r => r.id));
    appState[table].forEach(item => {
      if (inCloud.has(item.id) || demo.includes(item.id)) return;
      if (hasCloud && (item.sample || defaults.includes(item.id))) return;
      addPending({ table, id: item.id, row: toRow[table](item) });
    });
  });
  localStorage.setItem(OWNER_KEY, currentUser.id);
  return true;
}

// Solo descarga si todo lo local ya está en la nube
function pullFromSupabase() {
  syncQueue = syncQueue.then(async () => {
    if (!supabaseClient || !currentUser) return false;
    if (!(await linkAccount())) return false;
    await flushPending();
    if (getPending().length) return false;
    await downloadFromSupabase();
    return true;
  }).catch(err => { console.error(err); return false; });
  return syncQueue;
}

async function downloadFromSupabase() {
  if (!supabaseClient || !currentUser) return;
  try {
    const [wRes, cRes, tRes, gRes, bRes] = await Promise.all([
      supabaseClient.from('wallets').select('*'),
      supabaseClient.from('categories').select('*'),
      supabaseClient.from('transactions').select('*').order('date', { ascending: false }),
      supabaseClient.from('goals').select('*'),
      supabaseClient.from('budgets').select('*')
    ]);

    if (!wRes.error && wRes.data && wRes.data.length > 0) {
      appState.wallets = wRes.data.map(w => ({
        id: w.id,
        name: w.name,
        type: w.type,
        initialBalance: Number(w.initial_balance),
        color: w.color,
        icon: w.icon || 'wallet'
      }));
    }
    if (!cRes.error && cRes.data && cRes.data.length > 0) {
      appState.categories = cRes.data;
    }
    if (!tRes.error && tRes.data) {
      appState.transactions = tRes.data.map(t => ({
        id: t.id,
        type: t.type,
        amount: Number(t.amount),
        walletId: t.wallet_id,
        fromWalletId: t.from_wallet_id || t.wallet_id || null,
        toWalletId: t.to_wallet_id || null,
        categoryId: t.category_id,
        date: t.date,
        note: t.note || ''
      }));
    }
    if (!gRes.error && gRes.data) {
      appState.goals = gRes.data.map(g => ({
        id: g.id,
        name: g.name,
        saved: Number(g.saved),
        target: Number(g.target),
        color: g.color || '#10b981'
      }));
    }
    if (!bRes.error && bRes.data) {
      appState.budgets = bRes.data.map(b => ({
        id: b.id,
        categoryId: b.category_id,
        monthlyLimit: Number(b.monthly_limit)
      }));
    }

    saveLocalState();
    renderAll();
  } catch (err) {
    console.error('Error sincronizando desde Supabase:', err);
  }
}

async function pushToSupabase(table, row) {
  if (!localStorage.getItem(OWNER_KEY)) return;
  addPending({ table, id: row.id, row });
  await flushPending();
}

async function deleteFromSupabase(table, id) {
  if (!localStorage.getItem(OWNER_KEY)) return;
  addPending({ table, id });
  await flushPending();
}

// ==========================================
// CÁLCULOS FINANCIEROS
// ==========================================
function calculateWalletBalance(walletId) {
  const wallet = appState.wallets.find(w => w.id === walletId);
  if (!wallet) return 0;

  let balance = Number(wallet.initialBalance) || 0;
  for (const tx of appState.transactions) {
    if (tx.type === 'transfer') {
      if (tx.fromWalletId === walletId) balance -= Number(tx.amount);
      if (tx.toWalletId === walletId) balance += Number(tx.amount);
    } else if (tx.walletId === walletId) {
      balance += tx.type === 'income' ? Number(tx.amount) : -Number(tx.amount);
    }
  }
  return balance;
}

function calculateTotalBalance() {
  return appState.wallets.reduce((sum, w) => sum + calculateWalletBalance(w.id), 0);
}

function calculatePeriodTotals(periodKey) {
  const { startStr, endStr } = getPeriodRange(periodKey);
  let income = 0;
  let expense = 0;

  for (const tx of appState.transactions) {
    if (tx.type === 'transfer') continue;
    if (tx.date >= startStr && tx.date <= endStr) {
      if (tx.type === 'income') income += Number(tx.amount);
      else expense += Number(tx.amount);
    }
  }
  return { income, expense };
}

function calculateCategoryMonthlyExpense(categoryId) {
  const now = new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return appState.transactions
    .filter(tx => tx.type === 'expense' && tx.categoryId === categoryId && tx.date.startsWith(monthPrefix))
    .reduce((sum, tx) => sum + Number(tx.amount), 0);
}

// ==========================================
// GRÁFICO DE TENDENCIA
// ==========================================
function renderTrendChart() {
  const ctx = document.getElementById('trendChart').getContext('2d');
  const { startStr, daysCount } = getPeriodRange(chartPeriod);

  const labels = [];
  const dailyNet = {};

  for (let i = daysCount - 1; i >= 0; i--) {
    const dateStr = getDaysAgoStr(i);
    labels.push(formatAxisLabel(dateStr, chartPeriod));
    dailyNet[dateStr] = 0;
  }

  let runningBalance = appState.wallets.reduce((acc, w) => acc + Number(w.initialBalance), 0);

  for (const tx of appState.transactions) {
    if (tx.type === 'transfer') continue;
    const delta = tx.type === 'income' ? Number(tx.amount) : -Number(tx.amount);
    if (tx.date < startStr) {
      runningBalance += delta;
    } else if (Object.prototype.hasOwnProperty.call(dailyNet, tx.date)) {
      dailyNet[tx.date] += delta;
    }
  }

  const points = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const dateStr = getDaysAgoStr(i);
    runningBalance += dailyNet[dateStr];
    points.push(Number(runningBalance.toFixed(2)));
  }

  if (trendChartInstance) trendChartInstance.destroy();

  const accent = appConfig.accent || '#2563eb';
  const mutedColor = appConfig.darkMode ? '#94a3b8' : '#64748b';
  const gridColor = appConfig.darkMode ? 'rgba(38, 50, 72, 0.55)' : 'rgba(226, 232, 240, 0.75)';

  const gradient = ctx.createLinearGradient(0, 0, 0, 195);
  gradient.addColorStop(0, accent + '33');
  gradient.addColorStop(1, accent + '00');

  trendChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: points,
        borderColor: accent,
        backgroundColor: gradient,
        borderWidth: 1.8,
        fill: true,
        tension: 0.28,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHitRadius: 16,
        pointBackgroundColor: accent,
        pointBorderColor: '#ffffff',
        pointBorderWidth: 1.5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          backgroundColor: appConfig.darkMode ? '#0f172a' : '#1e293b',
          padding: 10,
          cornerRadius: 10,
          callbacks: {
            label: (context) => 'Balance: ' + formatMoney(context.parsed.y)
          }
        }
      },
      scales: {
        x: {
          ticks: { color: mutedColor, maxTicksLimit: 7, font: { size: 10, weight: '700' } },
          grid: { display: false },
          border: { display: false }
        },
        y: {
          ticks: { color: mutedColor, maxTicksLimit: 5, font: { size: 10 } },
          grid: { color: gridColor, drawTicks: false },
          border: { display: false, dash: [5, 5] }
        }
      }
    }
  });
}

// ==========================================
// ACUMULADO POR CATEGORÍAS
// ==========================================
function renderCategoryBreakdown() {
  const container = document.getElementById('category-breakdown-list');
  const totalEl = document.getElementById('cat-breakdown-total');
  const { startStr, endStr } = getPeriodRange(catPeriod);

  const catsOfFlow = appState.categories.filter(c => c.type === catFlowFilter);

  const stats = catsOfFlow.map(cat => {
    let sum = 0;
    let count = 0;
    for (const tx of appState.transactions) {
      if (
        tx.type === catFlowFilter &&
        tx.categoryId === cat.id &&
        tx.date >= startStr &&
        tx.date <= endStr
      ) {
        sum += Number(tx.amount);
        count += 1;
      }
    }
    return { ...cat, total: sum, count };
  });

  // Solo categorías con movimientos en el periodo
  stats.splice(0, stats.length, ...stats.filter(item => item.count > 0));
  stats.sort((a, b) => b.total - a.total);

  const grandTotal = stats.reduce((acc, item) => acc + item.total, 0);
  totalEl.textContent = (catFlowFilter === 'income' ? '+' : '-') + formatMoney(grandTotal);
  totalEl.style.color = catFlowFilter === 'income' ? 'var(--green)' : 'var(--red)';

  container.innerHTML = '';

  if (stats.length === 0) {
    container.innerHTML = '<div class="empty-box">No hay movimientos por categoría en este periodo.</div>';
    return;
  }

  stats.forEach(item => {
    const pct = grandTotal > 0 ? Math.round((item.total / grandTotal) * 100) : 0;
    const row = document.createElement('div');
    row.className = 'cat-stat-row';
    row.innerHTML = `
      <div class="cat-stat-top">
        <div class="cat-stat-left">
          <div class="cat-stat-icon" style="background:${item.color}">
            <i data-lucide="${item.icon || 'tag'}" class="icon-xs"></i>
          </div>
          <div>
            <span class="cat-stat-name">${item.name}</span>
            <span class="cat-stat-count">(${item.count})</span>
          </div>
        </div>
        <div class="cat-stat-right">
          <span class="cat-stat-amount">${formatMoney(item.total)}</span>
          <span class="cat-stat-pct">${pct}%</span>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%; background:${item.color}"></div>
      </div>
    `;
    container.appendChild(row);
  });
}

// ==========================================
// METAS Y PRESUPUESTOS
// ==========================================
function renderBudgets() {
  const list = document.getElementById('budgets-list');
  list.innerHTML = '';

  if (!appState.budgets || appState.budgets.length === 0) {
    list.innerHTML = '<div class="empty-box">Aún no tienes presupuestos mensuales configurados.</div>';
    return;
  }

  appState.budgets.forEach(b => {
    const cat = appState.categories.find(c => c.id === b.categoryId) || { name: 'Categoría', icon: 'tag', color: '#64748b' };
    const spent = calculateCategoryMonthlyExpense(b.categoryId);
    const limit = Number(b.monthlyLimit) || 1;
    const rawPct = Math.round((spent / limit) * 100);
    const barPct = Math.min(100, rawPct);
    const exceeded = spent > limit;
    const barColor = exceeded ? 'var(--red)' : cat.color;

    const el = document.createElement('div');
    el.className = 'goal-card-item';
    el.innerHTML = `
      <div class="cat-stat-top">
        <div class="cat-stat-left">
          <div class="cat-stat-icon" style="background:${cat.color}">
            <i data-lucide="${cat.icon || 'tag'}" class="icon-xs"></i>
          </div>
          <div>
            <span class="cat-stat-name">${cat.name}</span>
            <div class="tx-sub">${formatMoney(spent)} de ${formatMoney(limit)}</div>
          </div>
        </div>
        <div class="cat-stat-right">
          <span class="cat-stat-amount" style="color:${exceeded ? 'var(--red)' : 'var(--text-primary)'}">${rawPct}%</span>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${barPct}%; background:${barColor}"></div>
      </div>
    `;
    el.addEventListener('click', () => openBudgetModal(b));
    list.appendChild(el);
  });
}

function renderGoals() {
  const list = document.getElementById('goals-list');
  list.innerHTML = '';

  if (!appState.goals || appState.goals.length === 0) {
    list.innerHTML = '<div class="empty-box">Crea una meta para comenzar a ahorrar.</div>';
    return;
  }

  appState.goals.forEach(g => {
    const saved = Number(g.saved) || 0;
    const target = Number(g.target) || 1;
    const rawPct = Math.round((saved / target) * 100);
    const barPct = Math.min(100, rawPct);

    const el = document.createElement('div');
    el.className = 'goal-card-item';
    el.innerHTML = `
      <div class="cat-stat-top">
        <div class="cat-stat-left">
          <div class="cat-stat-icon" style="background:${g.color || '#10b981'}">
            <i data-lucide="target" class="icon-xs"></i>
          </div>
          <div>
            <span class="cat-stat-name">${g.name}</span>
            <div class="tx-sub">${formatMoney(saved)} / ${formatMoney(target)}</div>
          </div>
        </div>
        <div class="cat-stat-right">
          <span class="cat-stat-amount">${rawPct}%</span>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${barPct}%; background:${g.color || '#10b981'}"></div>
      </div>
    `;
    el.addEventListener('click', () => openGoalModal(g));
    list.appendChild(el);
  });
}

// ==========================================
// SELECTORES VISUALES DE ÍCONOS
// ==========================================
function buildIconPicker(containerId, hiddenInputId, iconsList, selectedIcon) {
  const container = document.getElementById(containerId);
  const hiddenInput = document.getElementById(hiddenInputId);
  hiddenInput.value = selectedIcon;
  container.innerHTML = '';

  iconsList.forEach(iconName => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-option' + (iconName === selectedIcon ? ' selected' : '');
    btn.innerHTML = `<i data-lucide="${iconName}" class="icon-sm"></i>`;
    btn.addEventListener('click', () => {
      container.querySelectorAll('.icon-option').forEach(el => el.classList.remove('selected'));
      btn.classList.add('selected');
      hiddenInput.value = iconName;
    });
    container.appendChild(btn);
  });
  refreshIcons();
}

// ==========================================
// RENDERIZADO PRINCIPAL
// ==========================================
function applyTheme() {
  document.documentElement.style.setProperty('--accent', appConfig.accent);
  document.documentElement.style.setProperty('--accent-light', appConfig.accent + '20');
  const mode = appConfig.themeMode || 'auto';
  appConfig.darkMode = mode === 'auto' ? systemDark.matches : mode === 'dark';
  document.body.classList.toggle('dark-mode', appConfig.darkMode);
  document.documentElement.style.colorScheme = appConfig.darkMode ? 'dark' : 'light';

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', appConfig.accent);

  document.getElementById('custom-accent-picker').value = appConfig.accent;
  document.getElementById('theme-mode').value = mode;
  document.getElementById('sb-url').value = appConfig.supabaseUrl || '';
  document.getElementById('sb-key').value = appConfig.supabaseKey || '';
}

function renderSummary() {
  document.getElementById('total-balance').textContent = formatMoney(calculateTotalBalance());
  const { income, expense } = calculatePeriodTotals(chartPeriod);
  const { label } = getPeriodRange(chartPeriod);
  document.getElementById('period-income').textContent = '+' + formatMoney(income);
  document.getElementById('period-expense').textContent = '-' + formatMoney(expense);
  document.querySelectorAll('.period-label').forEach(el => el.textContent = label);
}

function renderNetPerformanceCard() {
  const incCanvas = document.getElementById('netComparisonChart');
  const donutCanvas = document.getElementById('netMarginDonut');
  if (!incCanvas || !donutCanvas) return;

  const { income, expense } = calculatePeriodTotals(netPeriod);
  const net = income - expense;
  const marginPct = income > 0 ? Math.max(0, Math.min(100, Math.round((net / income) * 100))) : 0;

  const incEl = document.getElementById('net-card-income');
  const expEl = document.getElementById('net-card-expense');
  const netEl = document.getElementById('net-card-total');
  const pctEl = document.getElementById('net-margin-pct');

  if (incEl) incEl.textContent = '+' + formatMoney(income);
  if (expEl) expEl.textContent = '-' + formatMoney(expense);
  if (netEl) {
    const sign = net > 0 ? '+' : net < 0 ? '-' : '';
    netEl.textContent = sign + formatMoney(Math.abs(net));
    netEl.classList.remove('net-val-positive', 'net-val-negative', 'net-val-neutral');
    netEl.classList.add(net > 0 ? 'net-val-positive' : net < 0 ? 'net-val-negative' : 'net-val-neutral');
  }
  if (pctEl) pctEl.textContent = `${marginPct}%`;

  if (netMarginDonutInstance) netMarginDonutInstance.destroy();
  netMarginDonutInstance = new Chart(donutCanvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: ['Margen Neto', 'Resto'],
      datasets: [{
        data: [marginPct, Math.max(0, 100 - marginPct)],
        backgroundColor: [net >= 0 ? '#10b981' : '#ef4444', appConfig.darkMode ? '#1e293b' : '#e2e8f0'],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      plugins: { legend: { display: false }, tooltip: { enabled: false } }
    }
  });

  const { daysCount } = getPeriodRange(netPeriod);
  const labels = [];
  const incSeries = [];
  const expSeries = [];
  const netSeries = [];

  let runInc = 0;
  let runExp = 0;
  const startCutoff = getDaysAgoStr(daysCount - 1);

  for (const tx of appState.transactions) {
    if (tx.type === 'transfer') continue;
    if (tx.date < startCutoff) {
      if (tx.type === 'income') runInc += Number(tx.amount);
      else runExp += Number(tx.amount);
    }
  }

  const dailyInc = {};
  const dailyExp = {};
  for (let i = daysCount - 1; i >= 0; i--) {
    const d = getDaysAgoStr(i);
    labels.push(formatAxisLabel(d, netPeriod));
    dailyInc[d] = 0;
    dailyExp[d] = 0;
  }

  for (const tx of appState.transactions) {
    if (tx.type === 'transfer') continue;
    if (Object.prototype.hasOwnProperty.call(dailyInc, tx.date)) {
      if (tx.type === 'income') dailyInc[tx.date] += Number(tx.amount);
      else dailyExp[tx.date] += Number(tx.amount);
    }
  }

  for (let i = daysCount - 1; i >= 0; i--) {
    const d = getDaysAgoStr(i);
    runInc += dailyInc[d];
    runExp += dailyExp[d];
    incSeries.push(Number(runInc.toFixed(2)));
    expSeries.push(Number(runExp.toFixed(2)));
    netSeries.push(Number((runInc - runExp).toFixed(2)));
  }

  if (netComparisonChartInstance) netComparisonChartInstance.destroy();

  const mutedColor = appConfig.darkMode ? '#94a3b8' : '#64748b';
  const gridColor = appConfig.darkMode ? 'rgba(38, 50, 72, 0.55)' : 'rgba(226, 232, 240, 0.75)';

  netComparisonChartInstance = new Chart(incCanvas.getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Ingresos',
          data: incSeries,
          borderColor: '#10b981',
          borderWidth: 1.8,
          tension: 0.25,
          pointRadius: 0,
          fill: false
        },
        {
          label: 'Gastos',
          data: expSeries,
          borderColor: '#ef4444',
          borderWidth: 1.8,
          tension: 0.25,
          pointRadius: 0,
          fill: false
        },
        {
          label: 'Ganancia Neta',
          data: netSeries,
          borderColor: '#f59e0b',
          borderWidth: 2,
          tension: 0.25,
          pointRadius: 0,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: appConfig.darkMode ? '#0f172a' : '#1e293b',
          padding: 10,
          cornerRadius: 10
        }
      },
      scales: {
        x: {
          ticks: { color: mutedColor, maxTicksLimit: 6, font: { size: 10, weight: '700' } },
          grid: { display: false },
          border: { display: false }
        },
        y: {
          ticks: { color: mutedColor, maxTicksLimit: 4, font: { size: 10 } },
          grid: { color: gridColor, drawTicks: false },
          border: { display: false, dash: [5, 5] }
        }
      }
    }
  });
}

function renderWallets() {
  const grid = document.getElementById('wallets-grid');
  const filterSelect = document.getElementById('filter-wallet');
  const currentFilter = filterSelect.value;

  grid.innerHTML = '';
  filterSelect.innerHTML = '<option value="all">Todas las carteras</option>';

  appState.wallets.forEach(w => {
    const bal = calculateWalletBalance(w.id);

    const tile = document.createElement('div');
    tile.className = 'wallet-tile';
    tile.dataset.id = w.id;
    tile.style.background = `linear-gradient(135deg, ${w.color}, color-mix(in srgb, ${w.color} 72%, #000))`;
    tile.innerHTML = `
      <div class="wallet-tile-top">
        <div class="wallet-icon-circle">
          <i data-lucide="${w.icon || 'wallet'}" class="icon-xs"></i>
        </div>
        <span class="wallet-chip">${w.type}</span>
      </div>
      <div>
        <div class="wallet-tile-name">${w.name}</div>
        <div class="wallet-tile-bal">${formatMoney(bal)}</div>
      </div>
    `;
    if (orderingWallets) {
      const bar = document.createElement('div');
      bar.className = 'order-bar';
      [[-1, '◀', 'Mover antes'], [1, '▶', 'Mover después']].forEach(([step, txt, label]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = txt;
        btn.setAttribute('aria-label', label);
        btn.addEventListener('click', () => moveWallet(w.id, step));
        bar.appendChild(btn);
      });
      tile.appendChild(bar);
    } else {
      tile.addEventListener('click', () => openWalletModal(w));
    }
    grid.appendChild(tile);

    const opt = document.createElement('option');
    opt.value = w.id;
    opt.textContent = w.name;
    filterSelect.appendChild(opt);
  });

  if ([...filterSelect.options].some(o => o.value === currentFilter)) {
    filterSelect.value = currentFilter;
  }
}

function renderCategories() {
  const expList = document.getElementById('expense-cats-list');
  const incList = document.getElementById('income-cats-list');
  expList.innerHTML = '';
  incList.innerHTML = '';

  appState.categories.forEach(cat => {
    const item = document.createElement('div');
    item.className = 'cat-pill-item';
    item.innerHTML = `
      <div class="cat-pill-left">
        <div class="cat-dot-icon" style="background:${cat.color}">
          <i data-lucide="${cat.icon || 'tag'}" class="icon-xs"></i>
        </div>
        <span class="cat-pill-name">${cat.name}</span>
      </div>
      <i data-lucide="chevron-right" class="icon-xs chevron-hint"></i>
    `;
    item.addEventListener('click', () => openCategoryModal(cat));

    if (cat.type === 'expense') expList.appendChild(item);
    else incList.appendChild(item);
  });
}

function renderTransactions() {
  const list = document.getElementById('transactions-list');
  const walletFilter = document.getElementById('filter-wallet').value;
  list.innerHTML = '';

  const day = document.getElementById('tx-day').value;
  const query = document.getElementById('tx-search').value.trim().toLowerCase();
  const since = { today: getTodayStr(), '7d': getDaysAgoStr(6), '30d': getDaysAgoStr(29), all: '' }[txRange];

  const filtered = appState.transactions
    .filter(tx => {
      if (day ? tx.date !== day : (tx.date < since || (txRange === 'today' && tx.date !== since))) return false;
      const cat = appState.categories.find(c => c.id === tx.categoryId);
      if (query && !`${tx.note || ''} ${cat ? cat.name : 'transferencia'}`.toLowerCase().includes(query)) return false;
      if (walletFilter === 'all') return true;
      if (tx.type === 'transfer') return tx.fromWalletId === walletFilter || tx.toWalletId === walletFilter;
      return tx.walletId === walletFilter;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  if (filtered.length === 0) {
    list.innerHTML = '<li class="empty-box">No hay movimientos registrados en esta vista.</li>';
    return;
  }

  filtered.forEach(tx => {
    const li = document.createElement('li');
    li.className = 'tx-row';

    if (tx.type === 'transfer') {
      const fromW = appState.wallets.find(w => w.id === tx.fromWalletId) || { name: 'Origen' };
      const toW = appState.wallets.find(w => w.id === tx.toWalletId) || { name: 'Destino' };
      li.innerHTML = `
        <div class="tx-left">
          <div class="tx-badge-icon" style="background:var(--accent)">
            <i data-lucide="arrow-left-right" class="icon-sm"></i>
          </div>
          <div class="tx-details">
            <div class="tx-title">${fromW.name} → ${toW.name}${tx.note ? ` · ${tx.note}` : ''}</div>
            <div class="tx-sub">Transferencia · ${tx.date}</div>
          </div>
        </div>
        <div class="tx-right">
          <span class="tx-val transfer">${formatMoney(tx.amount)}</span>
          <i data-lucide="chevron-right" class="icon-xs chevron-hint"></i>
        </div>
      `;
      li.addEventListener('click', () => openTransferModal(tx));
    } else {
      const cat = appState.categories.find(c => c.id === tx.categoryId) || { name: 'General', icon: 'circle-dot', color: '#64748b' };
      const wallet = appState.wallets.find(w => w.id === tx.walletId) || { name: 'Cartera' };
      const sign = tx.type === 'income' ? '+' : '-';
      li.innerHTML = `
        <div class="tx-left">
          <div class="tx-badge-icon" style="background:${cat.color}">
            <i data-lucide="${cat.icon || 'tag'}" class="icon-sm"></i>
          </div>
          <div class="tx-details">
            <div class="tx-title">${cat.name}${tx.note ? ` · ${tx.note}` : ''}</div>
            <div class="tx-sub">${wallet.name} · ${tx.date}</div>
          </div>
        </div>
        <div class="tx-right">
          <span class="tx-val ${tx.type}">${sign}${formatMoney(tx.amount)}</span>
          <i data-lucide="chevron-right" class="icon-xs chevron-hint"></i>
        </div>
      `;
      li.addEventListener('click', () => openTxModal(tx));
    }

    list.appendChild(li);
  });
}

function sortWallets() {
  const order = appConfig.walletOrder || [];
  const pos = w => (order.includes(w.id) ? order.indexOf(w.id) : order.length);
  appState.wallets.sort((a, b) => pos(a) - pos(b));
}

function moveWallet(id, step) {
  const ids = appState.wallets.map(w => w.id);
  const from = ids.indexOf(id);
  const to = from + step;
  if (to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  appConfig.walletOrder = ids;
  saveConfig();

  // Animación: cada tarjeta se desliza desde donde estaba
  const tiles = () => [...document.querySelectorAll('.wallet-tile')];
  const before = new Map(tiles().map(t => [t.dataset.id, t.getBoundingClientRect()]));
  renderAll();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  tiles().forEach(t => {
    const old = before.get(t.dataset.id);
    if (!old || !t.animate) return;
    const now = t.getBoundingClientRect();
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    if (dx || dy) t.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  });
}

function renderAll() {
  sortWallets();
  renderSummary();
  renderWallets();
  renderCategories();
  renderTransactions();
  renderTrendChart();
  renderCategoryBreakdown();
  renderBudgets();
  renderGoals();
  renderNetPerformanceCard();
  refreshIcons();
}

// ==========================================
// MODALES
// ==========================================
function setTxTypeUI(type) {
  document.getElementById('tx-type').value = type;
  document.querySelectorAll('.type-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.txType === type);
  });

  const catSel = document.getElementById('tx-category');
  catSel.innerHTML = appState.categories
    .filter(c => c.type === type)
    .map(c => `<option value="${c.id}">${c.name}</option>`)
    .join('');
}

function openTxModal(tx = null) {
  if (appState.wallets.length === 0) {
    showToast('Crea primero una cartera');
    return;
  }

  const walletSel = document.getElementById('tx-wallet');
  walletSel.innerHTML = appState.wallets
    .map(w => `<option value="${w.id}">${w.name} (${formatMoney(calculateWalletBalance(w.id))})</option>`)
    .join('');

  const delBtn = document.getElementById('btn-delete-tx');

  if (tx) {
    document.getElementById('modal-tx-title').textContent = 'Editar Movimiento';
    document.getElementById('tx-id').value = tx.id;
    setTxTypeUI(tx.type);
    document.getElementById('tx-amount').value = tx.amount;
    document.getElementById('tx-date').value = tx.date;
    walletSel.value = tx.walletId;
    document.getElementById('tx-category').value = tx.categoryId;
    document.getElementById('tx-note').value = tx.note || '';
    delBtn.classList.remove('hidden');
  } else {
    document.getElementById('modal-tx-title').textContent = 'Nuevo Movimiento';
    document.getElementById('tx-id').value = '';
    setTxTypeUI('expense');
    document.getElementById('tx-amount').value = '';
    document.getElementById('tx-date').value = getTodayStr();
    document.getElementById('tx-note').value = '';
    delBtn.classList.add('hidden');
  }

  document.getElementById('modal-tx').classList.remove('hidden');
  refreshIcons();
}

function openWalletModal(wallet = null) {
  const delBtn = document.getElementById('btn-delete-wallet');

  if (wallet) {
    document.getElementById('modal-wallet-title').textContent = 'Editar Cartera';
    document.getElementById('wallet-id').value = wallet.id;
    document.getElementById('wallet-name').value = wallet.name;
    document.getElementById('wallet-balance').value = wallet.initialBalance;
    document.getElementById('wallet-type').value = wallet.type;
    document.getElementById('wallet-color').value = wallet.color;
    buildIconPicker('wallet-icon-picker', 'wallet-icon', WALLET_ICONS, wallet.icon || 'wallet');
    delBtn.classList.remove('hidden');
  } else {
    document.getElementById('modal-wallet-title').textContent = 'Nueva Cartera';
    document.getElementById('wallet-id').value = '';
    document.getElementById('wallet-name').value = '';
    document.getElementById('wallet-balance').value = '0.00';
    document.getElementById('wallet-type').value = 'Efectivo';
    document.getElementById('wallet-color').value = '#2563eb';
    buildIconPicker('wallet-icon-picker', 'wallet-icon', WALLET_ICONS, 'wallet');
    delBtn.classList.add('hidden');
  }

  document.getElementById('modal-wallet').classList.remove('hidden');
  refreshIcons();
}

function openCategoryModal(cat = null) {
  const delBtn = document.getElementById('btn-delete-cat');

  if (cat) {
    document.getElementById('modal-cat-title').textContent = 'Editar Categoría';
    document.getElementById('cat-id').value = cat.id;
    document.getElementById('cat-name').value = cat.name;
    document.getElementById('cat-type').value = cat.type;
    document.getElementById('cat-color').value = cat.color;
    buildIconPicker('cat-icon-picker', 'cat-icon', CATEGORY_ICONS, cat.icon || 'utensils');
    delBtn.classList.remove('hidden');
  } else {
    document.getElementById('modal-cat-title').textContent = 'Nueva Categoría';
    document.getElementById('cat-id').value = '';
    document.getElementById('cat-name').value = '';
    document.getElementById('cat-type').value = 'expense';
    document.getElementById('cat-color').value = '#ef4444';
    buildIconPicker('cat-icon-picker', 'cat-icon', CATEGORY_ICONS, 'utensils');
    delBtn.classList.add('hidden');
  }

  document.getElementById('modal-category').classList.remove('hidden');
  refreshIcons();
}

function openGoalModal(goal = null) {
  const delBtn = document.getElementById('btn-delete-goal');
  document.getElementById('goal-quick-add').value = '';

  if (goal) {
    document.getElementById('modal-goal-title').textContent = 'Editar Meta';
    document.getElementById('goal-id').value = goal.id;
    document.getElementById('goal-name').value = goal.name;
    document.getElementById('goal-saved').value = goal.saved;
    document.getElementById('goal-target').value = goal.target;
    document.getElementById('goal-color').value = goal.color || '#10b981';
    delBtn.classList.remove('hidden');
  } else {
    document.getElementById('modal-goal-title').textContent = 'Nueva Meta';
    document.getElementById('goal-id').value = '';
    document.getElementById('goal-name').value = '';
    document.getElementById('goal-saved').value = '0.00';
    document.getElementById('goal-target').value = '';
    document.getElementById('goal-color').value = '#10b981';
    delBtn.classList.add('hidden');
  }

  document.getElementById('modal-goal').classList.remove('hidden');
  refreshIcons();
}

function openBudgetModal(budget = null) {
  const delBtn = document.getElementById('btn-delete-budget');
  const catSel = document.getElementById('budget-category');
  const expenseCats = appState.categories.filter(c => c.type === 'expense');

  catSel.innerHTML = expenseCats
    .map(c => `<option value="${c.id}">${c.name}</option>`)
    .join('');

  if (budget) {
    document.getElementById('modal-budget-title').textContent = 'Editar Presupuesto';
    document.getElementById('budget-id').value = budget.id;
    catSel.value = budget.categoryId;
    document.getElementById('budget-limit').value = budget.monthlyLimit;
    delBtn.classList.remove('hidden');
  } else {
    document.getElementById('modal-budget-title').textContent = 'Nuevo Presupuesto';
    document.getElementById('budget-id').value = '';
    document.getElementById('budget-limit').value = '';
    delBtn.classList.add('hidden');
  }

  document.getElementById('modal-budget').classList.remove('hidden');
  refreshIcons();
}

function openTransferModal(existingTx = null, presetFromId = null) {
  if (appState.wallets.length < 2) {
    showToast('Necesitas al menos 2 carteras para transferir');
    return;
  }

  const fromSel = document.getElementById('tf-from-wallet');
  const toSel = document.getElementById('tf-to-wallet');
  const optionsHtml = appState.wallets
    .map(w => `<option value="${w.id}">${w.name} (${formatMoney(calculateWalletBalance(w.id))})</option>`)
    .join('');

  fromSel.innerHTML = optionsHtml;
  toSel.innerHTML = optionsHtml;

  if (existingTx) {
    fromSel.value = existingTx.fromWalletId;
    toSel.value = existingTx.toWalletId;
    document.getElementById('tf-amount').value = existingTx.amount;
    document.getElementById('tf-date').value = existingTx.date;
    document.getElementById('tf-note').value = existingTx.note || '';
    document.getElementById('form-transfer').dataset.editId = existingTx.id;
    document.getElementById('btn-delete-transfer').classList.remove('hidden');
  } else {
    document.getElementById('form-transfer').dataset.editId = '';
    document.getElementById('btn-delete-transfer').classList.add('hidden');
    fromSel.value = presetFromId || appState.wallets[0].id;
    const secondWallet = appState.wallets.find(w => w.id !== fromSel.value) || appState.wallets[0];
    toSel.value = secondWallet.id;
    document.getElementById('tf-amount').value = '';
    document.getElementById('tf-date').value = getTodayStr();
    document.getElementById('tf-note').value = '';
  }

  document.getElementById('modal-transfer').classList.remove('hidden');
  refreshIcons();
}

// ==========================================
// PWA SERVICE WORKER & INSTALL PROMPT
// ==========================================
function registerPWA() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById('install-pwa-box').classList.remove('hidden');
  });
}

// ==========================================
// INICIALIZACIÓN Y EVENTOS
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
  registerPWA();
  applyTheme();
  renderAll();

  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.view-pane').forEach(v => v.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });

  document.querySelectorAll('.tf-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tf-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      chartPeriod = btn.dataset.period;
      renderSummary();
      renderTrendChart();
    });
  });

  document.querySelectorAll('.net-tf-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.net-tf-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      netPeriod = btn.dataset.period;
      renderNetPerformanceCard();
      refreshIcons();
    });
  });

  document.querySelectorAll('.cat-tf-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.cat-tf-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      catPeriod = btn.dataset.period;
      renderCategoryBreakdown();
      refreshIcons();
    });
  });

  document.querySelectorAll('.cat-flow-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.cat-flow-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      catFlowFilter = btn.dataset.flow;
      renderCategoryBreakdown();
      refreshIcons();
    });
  });

  document.getElementById('filter-wallet').addEventListener('change', renderTransactions);

  document.getElementById('fab-add-tx').addEventListener('click', () => openTxModal(null));
  document.getElementById('btn-new-wallet').addEventListener('click', () => openWalletModal(null));
  document.getElementById('btn-open-transfer').addEventListener('click', () => openTransferModal(null));
  document.getElementById('btn-tx-to-transfer').addEventListener('click', () => {
    const currentWalletId = document.getElementById('tx-wallet').value;
    document.getElementById('modal-tx').classList.add('hidden');
    openTransferModal(null, currentWalletId);
  });

  document.getElementById('form-transfer').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fromWalletId = document.getElementById('tf-from-wallet').value;
    const toWalletId = document.getElementById('tf-to-wallet').value;
    const amount = parseFloat(document.getElementById('tf-amount').value);
    const date = document.getElementById('tf-date').value;
    const note = document.getElementById('tf-note').value.trim();

    if (!fromWalletId || !toWalletId || fromWalletId === toWalletId) {
      showToast('Elige dos carteras distintas');
      return;
    }
    if (!amount || amount <= 0) {
      showToast('Ingresa un monto válido');
      return;
    }

    const editId = e.currentTarget.dataset.editId || '';
    const txData = {
      id: editId || generateId('tf'),
      type: 'transfer',
      amount,
      walletId: fromWalletId,
      fromWalletId,
      toWalletId,
      categoryId: null,
      date,
      note
    };

    if (editId) {
      const idx = appState.transactions.findIndex(t => t.id === editId);
      if (idx !== -1) appState.transactions[idx] = txData;
      showToast('Transferencia actualizada');
    } else {
      appState.transactions.unshift(txData);
      showToast('Transferencia realizada');
    }

    saveLocalState();
    renderAll();
    document.getElementById('modal-transfer').classList.add('hidden');

    await pushToSupabase('transactions', {
      id: txData.id,
      type: txData.type,
      amount: txData.amount,
      date: txData.date,
      wallet_id: txData.fromWalletId,
      from_wallet_id: txData.fromWalletId,
      to_wallet_id: txData.toWalletId,
      category_id: null,
      note: txData.note
    });
  });

  document.getElementById('btn-new-cat').addEventListener('click', () => openCategoryModal(null));
  document.getElementById('btn-new-goal').addEventListener('click', () => openGoalModal(null));
  document.getElementById('btn-new-budget').addEventListener('click', () => openBudgetModal(null));
  document.getElementById('btn-open-config').addEventListener('click', () => {
    document.getElementById('modal-config').classList.remove('hidden');
    refreshIcons();
  });

  document.querySelectorAll('.icon-close').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  document.querySelectorAll('.sheet-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  document.querySelectorAll('.type-pill').forEach(btn => {
    btn.addEventListener('click', () => setTxTypeUI(btn.dataset.txType));
  });

  document.getElementById('form-tx').addEventListener('submit', async (e) => {
    e.preventDefault();
    const existingId = document.getElementById('tx-id').value;
    const txData = {
      id: existingId || generateId('tx'),
      type: document.getElementById('tx-type').value,
      amount: parseFloat(document.getElementById('tx-amount').value),
      date: document.getElementById('tx-date').value,
      walletId: document.getElementById('tx-wallet').value,
      categoryId: document.getElementById('tx-category').value,
      note: document.getElementById('tx-note').value.trim()
    };

    if (existingId) {
      const idx = appState.transactions.findIndex(t => t.id === existingId);
      if (idx !== -1) appState.transactions[idx] = txData;
      showToast('Movimiento actualizado');
    } else {
      appState.transactions.unshift(txData);
      showToast('Movimiento guardado');
    }

    saveLocalState();
    renderAll();
    document.getElementById('modal-tx').classList.add('hidden');

    await pushToSupabase('transactions', {
      id: txData.id,
      type: txData.type,
      amount: txData.amount,
      date: txData.date,
      wallet_id: txData.walletId,
      category_id: txData.categoryId,
      note: txData.note
    });
  });

  document.getElementById('btn-delete-tx').addEventListener('click', async () => {
    const id = document.getElementById('tx-id').value;
    if (!id || !confirm('¿Eliminar este movimiento?')) return;
    appState.transactions = appState.transactions.filter(t => t.id !== id);
    saveLocalState();
    renderAll();
    document.getElementById('modal-tx').classList.add('hidden');
    showToast('Movimiento eliminado');
    await deleteFromSupabase('transactions', id);
  });

  document.getElementById('form-wallet').addEventListener('submit', async (e) => {
    e.preventDefault();
    const existingId = document.getElementById('wallet-id').value;
    const walletData = {
      id: existingId || generateId('w'),
      name: document.getElementById('wallet-name').value.trim(),
      initialBalance: parseFloat(document.getElementById('wallet-balance').value) || 0,
      type: document.getElementById('wallet-type').value,
      color: document.getElementById('wallet-color').value,
      icon: document.getElementById('wallet-icon').value || 'wallet'
    };

    if (existingId) {
      const idx = appState.wallets.findIndex(w => w.id === existingId);
      if (idx !== -1) appState.wallets[idx] = walletData;
      showToast('Cartera actualizada');
    } else {
      appState.wallets.push(walletData);
      showToast('Cartera creada');
    }

    saveLocalState();
    renderAll();
    document.getElementById('modal-wallet').classList.add('hidden');

    await pushToSupabase('wallets', {
      id: walletData.id,
      name: walletData.name,
      type: walletData.type,
      initial_balance: walletData.initialBalance,
      color: walletData.color,
      icon: walletData.icon
    });
  });

  document.getElementById('btn-delete-wallet').addEventListener('click', async () => {
    const id = document.getElementById('wallet-id').value;
    if (appState.transactions.some(t => [t.walletId, t.fromWalletId, t.toWalletId].includes(id))) { showToast('Esta cartera tiene movimientos. Muévelos o elimínalos primero.'); return; }
    if (!id || !confirm('¿Eliminar esta cartera?')) return;
    appState.wallets = appState.wallets.filter(w => w.id !== id);
    saveLocalState();
    renderAll();
    document.getElementById('modal-wallet').classList.add('hidden');
    showToast('Cartera eliminada');
    await deleteFromSupabase('wallets', id);
  });

  document.getElementById('form-category').addEventListener('submit', async (e) => {
    e.preventDefault();
    const existingId = document.getElementById('cat-id').value;
    const catData = {
      id: existingId || generateId('c'),
      name: document.getElementById('cat-name').value.trim(),
      type: document.getElementById('cat-type').value,
      color: document.getElementById('cat-color').value,
      icon: document.getElementById('cat-icon').value || 'tag'
    };

    if (existingId) {
      const idx = appState.categories.findIndex(c => c.id === existingId);
      if (idx !== -1) appState.categories[idx] = catData;
      showToast('Categoría actualizada');
    } else {
      appState.categories.push(catData);
      showToast('Categoría creada');
    }

    saveLocalState();
    renderAll();
    document.getElementById('modal-category').classList.add('hidden');

    await pushToSupabase('categories', catData);
  });

  document.getElementById('btn-delete-cat').addEventListener('click', async () => {
    const id = document.getElementById('cat-id').value;
    if (appState.transactions.some(t => t.categoryId === id) || appState.budgets.some(b => b.categoryId === id)) { showToast('Esta categoría está en uso'); return; }
    if (!id || !confirm('¿Eliminar esta categoría?')) return;
    appState.categories = appState.categories.filter(c => c.id !== id);
    saveLocalState();
    renderAll();
    document.getElementById('modal-category').classList.add('hidden');
    showToast('Categoría eliminada');
    await deleteFromSupabase('categories', id);
  });

  document.getElementById('form-goal').addEventListener('submit', async (e) => {
    e.preventDefault();
    const existingId = document.getElementById('goal-id').value;
    const baseSaved = parseFloat(document.getElementById('goal-saved').value) || 0;
    const quickAdd = parseFloat(document.getElementById('goal-quick-add').value) || 0;

    const goalData = {
      id: existingId || generateId('g'),
      name: document.getElementById('goal-name').value.trim(),
      saved: baseSaved + quickAdd,
      target: parseFloat(document.getElementById('goal-target').value),
      color: document.getElementById('goal-color').value || '#10b981'
    };

    if (existingId) {
      const idx = appState.goals.findIndex(g => g.id === existingId);
      if (idx !== -1) appState.goals[idx] = goalData;
      showToast('Meta actualizada');
    } else {
      appState.goals.push(goalData);
      showToast('Meta creada');
    }

    saveLocalState();
    renderGoals();
    refreshIcons();
    document.getElementById('modal-goal').classList.add('hidden');
    await pushToSupabase('goals', goalData);
  });

  document.getElementById('btn-delete-goal').addEventListener('click', async () => {
    const id = document.getElementById('goal-id').value;
    if (!id || !confirm('¿Eliminar esta meta?')) return;
    appState.goals = appState.goals.filter(g => g.id !== id);
    saveLocalState();
    renderGoals();
    refreshIcons();
    document.getElementById('modal-goal').classList.add('hidden');
    showToast('Meta eliminada');
    await deleteFromSupabase('goals', id);
  });

  document.getElementById('form-budget').addEventListener('submit', async (e) => {
    e.preventDefault();
    const existingId = document.getElementById('budget-id').value;
    const budgetData = {
      id: existingId || generateId('b'),
      categoryId: document.getElementById('budget-category').value,
      monthlyLimit: parseFloat(document.getElementById('budget-limit').value)
    };

    if (existingId) {
      const idx = appState.budgets.findIndex(b => b.id === existingId);
      if (idx !== -1) appState.budgets[idx] = budgetData;
      showToast('Presupuesto actualizado');
    } else {
      appState.budgets.push(budgetData);
      showToast('Presupuesto guardado');
    }

    saveLocalState();
    renderBudgets();
    refreshIcons();
    document.getElementById('modal-budget').classList.add('hidden');

    await pushToSupabase('budgets', {
      id: budgetData.id,
      category_id: budgetData.categoryId,
      monthly_limit: budgetData.monthlyLimit
    });
  });

  document.getElementById('btn-delete-budget').addEventListener('click', async () => {
    const id = document.getElementById('budget-id').value;
    if (!id || !confirm('¿Eliminar este presupuesto?')) return;
    appState.budgets = appState.budgets.filter(b => b.id !== id);
    saveLocalState();
    renderBudgets();
    refreshIcons();
    document.getElementById('modal-budget').classList.add('hidden');
    showToast('Presupuesto eliminado');
    await deleteFromSupabase('budgets', id);
  });

  document.querySelectorAll('.color-dot').forEach(dot => {
    dot.addEventListener('click', () => {
      appConfig.accent = dot.dataset.accent;
      saveConfig();
      applyTheme();
      renderTrendChart();
    });
  });

  document.getElementById('custom-accent-picker').addEventListener('input', (e) => {
    appConfig.accent = e.target.value;
    saveConfig();
    applyTheme();
    renderTrendChart();
  });

  document.getElementById('theme-mode').addEventListener('change', (e) => {
    appConfig.themeMode = e.target.value;
    saveConfig();
    applyTheme();
    renderAll();
  });
  systemDark.addEventListener('change', () => { applyTheme(); renderAll(); });
  document.getElementById('btn-order-wallets').addEventListener('click', (e) => {
    orderingWallets = !orderingWallets;
    e.currentTarget.querySelector('span').textContent = orderingWallets ? 'Listo' : 'Ordenar';
    renderWallets(); refreshIcons();
  });

  document.getElementById('form-auth').addEventListener('submit', async (e) => {
    e.preventDefault();
    appConfig.supabaseUrl = document.getElementById('sb-url').value.trim();
    appConfig.supabaseKey = document.getElementById('sb-key').value.trim();
    saveConfig();

    await initSupabaseClient();
    if (!supabaseClient) {
      showToast('Revisa URL y Anon Key');
      return;
    }

    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;

    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      showToast('Error al iniciar sesión: ' + error.message);
      return;
    }

    currentUser = data.user;
    updateSyncBadge();
    await pullFromSupabase();
    showToast('Sesión iniciada y sincronizada');
    document.getElementById('modal-config').classList.add('hidden');
  });

  document.getElementById('btn-signup').addEventListener('click', async () => {
    appConfig.supabaseUrl = document.getElementById('sb-url').value.trim();
    appConfig.supabaseKey = document.getElementById('sb-key').value.trim();
    saveConfig();

    await initSupabaseClient();
    if (!supabaseClient) {
      showToast('Revisa URL y Anon Key');
      return;
    }

    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    if (!email || !password) {
      showToast('Ingresa correo y contraseña');
      return;
    }

    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) {
      showToast('Error al crear cuenta: ' + error.message);
      return;
    }

    if (data.user) {
      currentUser = data.user;
      updateSyncBadge();
      showToast('Cuenta creada. Revisa tu correo si requiere confirmación.');
    }
  });

  document.getElementById('btn-logout').addEventListener('click', async () => {
    await flushPending();
    if (getPending().length) { showToast('No cierres sesión: hay cambios sin subir'); return; }
    if (!confirm('Se quitarán los datos de este equipo (siguen en la nube). ¿Salir?')) return;
    if (supabaseClient) {
      await supabaseClient.auth.signOut();
      localStorage.removeItem(OWNER_KEY);
      appState = freshState();
      saveLocalState();
      renderAll();
    }
    currentUser = null;
    updateSyncBadge();
    showToast('Sesión cerrada');
  });

  document.getElementById('btn-sync-now').addEventListener('click', async () => {
    if (!supabaseClient || !currentUser) {
      showToast('Inicia sesión primero');
      return;
    }
    const ok = await pullFromSupabase();
    showToast(ok ? 'Sincronizado con la nube' : 'No se pudo sincronizar todo');
  });

  document.querySelectorAll('.range-btn').forEach(btn => btn.addEventListener('click', () => {
    txRange = btn.dataset.range;
    document.getElementById('tx-day').value = '';
    document.querySelectorAll('.range-btn').forEach(b => b.classList.toggle('active', b === btn));
    renderTransactions(); refreshIcons();
  }));
  ['tx-day', 'tx-search'].forEach(id => document.getElementById(id).addEventListener('input', () => {
    if (id === 'tx-day') document.querySelectorAll('.range-btn').forEach(b => b.classList.remove('active'));
    renderTransactions(); refreshIcons();
  }));
  document.getElementById('btn-delete-transfer').addEventListener('click', async () => {
    const id = document.getElementById('form-transfer').dataset.editId;
    if (!id || !confirm('¿Eliminar esta transferencia?')) return;
    appState.transactions = appState.transactions.filter(t => t.id !== id);
    saveLocalState(); renderAll();
    document.getElementById('modal-transfer').classList.add('hidden');
    await deleteFromSupabase('transactions', id);
  });
  document.getElementById('btn-backup').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' }));
    a.download = `wallet-copia-${getTodayStr()}.json`;
    a.click();
  });

  document.getElementById('btn-install-pwa').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById('install-pwa-box').classList.add('hidden');
  });

  await initSupabaseClient();
});