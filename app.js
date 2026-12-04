/* ===========================
   GharKhata — Complete App Logic
   =========================== */

// ─── State ────────────────────────────────────────────────────
const state = {
  transactions: [],
  members: [],
  budgets: [],
  debts: [], // Array of debt/loan records
  viewMonth: new Date(),
  reportMonth: new Date(),
  selectedTxType: 'expense',
  pendingDeleteId: null,
  currentUser: null, // { email, name, householdId }
  households: {} // { householdId: { members: [], transactions: [], budgets: [] } }
};

// ─── Persistence ──────────────────────────────────────────────
async function save() {
  if (!state.currentUser) return;

  // Sync current state arrays back to households map
  state.households[state.currentUser.householdId] = {
    members: state.members,
    transactions: state.transactions,
    budgets: state.budgets,
    debts: state.debts
  };

  if (isFirebaseEnabled && auth.currentUser) {
    // Save to Firestore
    try {
      await db.collection('households').doc(state.currentUser.householdId).set(state.households[state.currentUser.householdId]);
    } catch (e) {
      console.error("Firestore save error:", e);
      localStorage.setItem('ghk_households', JSON.stringify(state.households));
    }
  } else {
    // Fallback to LocalStorage
    localStorage.setItem('ghk_households', JSON.stringify(state.households));
  }
}

async function load() {
  // Initialize Firebase (if config set)
  initFirebase();

  try {
    if (isFirebaseEnabled) {
      auth.onAuthStateChanged(async (user) => {
        if (user) {
          // Firebase Auth managed
          state.currentUser = { email: user.email, name: user.displayName || 'User', householdId: user.uid };
          await loadFromFirestore();
          document.getElementById('authContainer').classList.add('hidden');
          document.getElementById('appContainer').classList.remove('hidden');
        } else {
          // Not logged in
          document.getElementById('authContainer').classList.remove('hidden');
          document.getElementById('appContainer').classList.add('hidden');
        }
      });
    } else {
      // LocalStorage mode
      state.households = JSON.parse(localStorage.getItem('ghk_households') || '{}');
      state.currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');

      if (state.currentUser) {
        updateHouseholdState();
        document.getElementById('authContainer').classList.add('hidden');
        document.getElementById('appContainer').classList.remove('hidden');
      } else {
        document.getElementById('authContainer').classList.remove('hidden');
        document.getElementById('appContainer').classList.add('hidden');
      }
    }
  } catch(e) { console.error(e); }
}

async function loadFromFirestore() {
  if (!state.currentUser) return;
  const doc = await db.collection('households').doc(state.currentUser.householdId).get();
  if (doc.exists) {
    const data = doc.data();
    state.transactions = data.transactions || [];
    state.members = data.members || [];
    state.budgets = data.budgets || [];
    state.debts = data.debts || [];
  } else {
    // Seed new household
    updateHouseholdState();
    await save();
  }
  renderDashboard(); // Re-render once data loaded
}

function updateHouseholdState() {
  if (!state.currentUser) return;
  const hh = state.households[state.currentUser.householdId];
  if (hh) {
    state.transactions = hh.transactions || [];
    state.members = hh.members || [];
    state.budgets = hh.budgets || [];
    state.debts = hh.debts || [];
  } else {
    // New household default seeding
    state.members = [
      { id: uid(), name: state.currentUser.name, role: 'Parent', color: '#2E7D6F' }
    ];
    state.transactions = [];
    state.budgets = [];
    state.debts = [];

    // Seed some mock transactions to make it look full initially
    const today = new Date();
    const m = today.getMonth(), y = today.getFullYear();
    const me = state.members[0].id;
    state.transactions = [
      { id: uid(), type:'income',  category:'Salary',      amount:45000, note:'Monthly salary',    date:fmt(new Date(y,m,1)),  memberId:me },
      { id: uid(), type:'expense', category:'Rent',        amount:12000, note:'House rent',         date:fmt(new Date(y,m,2)),  memberId:me },
      { id: uid(), type:'expense', category:'Groceries',   amount:3200,  note:'Big Bazaar',         date:fmt(new Date(y,m,5)),  memberId:me },
      { id: uid(), type:'expense', category:'Utilities',   amount:1850,  note:'Electricity bill',   date:fmt(new Date(y,m,8)),  memberId:me }
    ];

    const nextMonthDate = new Date(y, m + 1, 15);
    state.debts = [
      {
        id: uid(),
        title: 'HDFC Credit Card Bill',
        type: 'borrowed',
        person: 'HDFC Bank',
        totalAmount: 25000,
        remainingBalance: 18000,
        interestRate: 14.5,
        nextDueDate: fmt(nextMonthDate),
        memberId: me,
        notes: 'Monthly billing cycle on 15th',
        payments: [
          { id: uid(), amount: 7000, date: fmt(new Date(y, m, 10)), note: 'Minimum payment' }
        ]
      }
    ];

    state.households[state.currentUser.householdId] = {
      members: state.members,
      transactions: state.transactions,
      budgets: state.budgets,
      debts: state.debts
    };
    save();
  }
}

// ─── Auth ────────────────────────────────────────────────────
async function login(email, password) {
  if (isFirebaseEnabled) {
    try {
      await auth.signInWithEmailAndPassword(email, password);
      showToast('Signed in successfully!');
    } catch (e) {
      showToast(e.message, 'error');
    }
  } else {
    // LocalStorage Auth
    const users = JSON.parse(localStorage.getItem('ghk_users') || '{}');
    if (users[email] && users[email].password === password) {
      state.currentUser = { email, name: users[email].name, householdId: users[email].householdId };
      localStorage.setItem('currentUser', JSON.stringify(state.currentUser));
      load();
      navigate('dashboard');
      showToast(`Welcome back, ${state.currentUser.name}!`);
    } else {
      showToast('Invalid email or password', 'error');
    }
  }
}

async function signup(name, email, password) {
  if (isFirebaseEnabled) {
    try {
      const userCredential = await auth.createUserWithEmailAndPassword(email, password);
      await userCredential.user.updateProfile({ displayName: name });
      showToast('Account created successfully!');
    } catch (e) {
      showToast(e.message, 'error');
    }
  } else {
    // LocalStorage Signup
    const users = JSON.parse(localStorage.getItem('ghk_users') || '{}');
    if (users[email]) {
      showToast('User already exists', 'error');
      return;
    }
    const householdId = uid();
    users[email] = { name, password, householdId };
    localStorage.setItem('ghk_users', JSON.stringify(users));
    login(email, password);
  }
}

async function logout() {
  if (isFirebaseEnabled) {
    await auth.signOut();
    location.reload();
  } else {
    localStorage.removeItem('currentUser');
    location.reload();
  }
}

function joinHousehold(code) {
  state.households = JSON.parse(localStorage.getItem('ghk_households') || '{}');
  if (!state.households[code]) {
    showToast('Invalid invite code', 'error');
    return;
  }
  state.currentUser.householdId = code;
  localStorage.setItem('currentUser', JSON.stringify(state.currentUser));
  const users = JSON.parse(localStorage.getItem('ghk_users') || '{}');
  if (users[state.currentUser.email]) {
    users[state.currentUser.email].householdId = code;
    localStorage.setItem('ghk_users', JSON.stringify(users));
  }
  updateHouseholdState();
  renderFamily();
  showToast('Joined household successfully!');
  navigate('dashboard');
}

function requestOTP(email) {
  const users = JSON.parse(localStorage.getItem('ghk_users') || '{}');
  if (!users[email]) {
    showToast('Email not found', 'error');
    return;
  }
  const otp = Math.floor(1000 + Math.random() * 9000).toString();
  sessionStorage.setItem('tempOTP', otp);
  sessionStorage.setItem('tempEmail', email);
  console.log('Simulated OTP sent to', email, ':', otp);
  showToast('OTP sent to ' + email);
  document.getElementById('forgotPasswordCard').classList.add('hidden');
  document.getElementById('otpCard').classList.remove('hidden');
}

function verifyOTP(code) {
  const storedOTP = sessionStorage.getItem('tempOTP');
  if (code === storedOTP) {
    showToast('OTP Verified!');
    document.getElementById('otpCard').classList.add('hidden');
    document.getElementById('resetPasswordCard').classList.remove('hidden');
  } else {
    showToast('Invalid OTP', 'error');
  }
}

function resetPassword(email, newPassword) {
  const users = JSON.parse(localStorage.getItem('ghk_users') || '{}');
  if (users[email]) {
    users[email].password = newPassword;
    localStorage.setItem('ghk_users', JSON.stringify(users));
    showToast('Password reset successful');
    document.getElementById('resetPasswordCard').classList.add('hidden');
    document.getElementById('loginCard').classList.remove('hidden');
  }
}

function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function fmt(d) { return d.toISOString().slice(0,10); }

// ─── Formatters & Utilities ───────────────────────────────────
function formatINR(n) { return '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 }); }
function monthLabel(date) { return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); }
function sameMonth(date, ref) {
  const d = new Date(date + 'T00:00:00');
  return d.getMonth() === ref.getMonth() && d.getFullYear() === ref.getFullYear();
}
function groupByDate(txs) {
  const groups = {};
  txs.forEach(tx => {
    const d = new Date(tx.date + 'T00:00:00');
    const label = d.toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short' });
    if (!groups[tx.date]) groups[tx.date] = { label, items: [] };
    groups[tx.date].items.push(tx);
  });
  return Object.entries(groups).sort((a,b) => b[0].localeCompare(a[0]));
}
function memberById(id) { return state.members.find(m => m.id === id); }

const categoryEmoji = {
  Groceries:'🛒', Rent:'🏠', Utilities:'💡', Transport:'🚗',
  'Food & Dining':'🍽️', Shopping:'🛍️', Healthcare:'💊', Education:'📚',
  Entertainment:'🎬', Bills:'📄', 'Other Expense':'📦',
  Salary:'💼', Freelance:'💻', Business:'📊', Investment:'📈',
  Gift:'🎁', 'Other Income':'💰'
};
function txEmoji(cat) { return categoryEmoji[cat] || '💰'; }

// ─── Render tx rows ───────────────────────────────────────────
function renderTxList(container, txs, limit) {
  container.innerHTML = '';
  const sorted = [...txs].sort((a,b) => b.date.localeCompare(a.date));
  const shown = limit ? sorted.slice(0, limit) : sorted;

  if (!shown.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">📋</div><p>No transactions yet</p></div>`;
    return;
  }

  const groups = groupByDate(shown);
  groups.forEach(([, group]) => {
    const label = document.createElement('div');
    label.className = 'tx-group-date';
    label.textContent = group.label;
    container.appendChild(label);

    group.items.forEach(tx => {
      const member = memberById(tx.memberId);
      const row = document.createElement('div');
      row.className = 'tx-row';
      row.innerHTML = `
        <div class="tx-icon ${tx.type === 'income' ? 'income-icon' : 'expense-icon'}">${txEmoji(tx.category)}</div>
        <div class="tx-info">
          <div class="tx-category">${tx.category}</div>
          ${tx.note ? `<div class="tx-note">${tx.note}</div>` : ''}
        </div>
        ${member ? `<span class="tx-member-chip" style="background:${member.color}">${member.name[0]}</span>` : ''}
        <span class="tx-amount ${tx.type}">${tx.type === 'income' ? '+' : '-'}${formatINR(tx.amount)}</span>
        <button class="tx-delete" data-id="${tx.id}" aria-label="Delete transaction">×</button>
      `;
      container.appendChild(row);
    });
  });

  container.querySelectorAll('.tx-delete').forEach(btn => {
    btn.addEventListener('click', () => openDeleteModal(btn.dataset.id));
  });
}

function calcSummary(txs) {
  const income = txs.filter(t => t.type === 'income').reduce((s,t) => s + +t.amount, 0);
  const expense = txs.filter(t => t.type === 'expense').reduce((s,t) => s + +t.amount, 0);
  return { income, expense, balance: income - expense };
}

function categorySummary(txs, type) {
  const map = {};
  txs.filter(t => t.type === type).forEach(t => {
    map[t.category] = (map[t.category] || 0) + +t.amount;
  });
  return Object.entries(map).sort((a,b) => b[1] - a[1]);
}

function renderCategorySummary(container, cats, total) {
  container.innerHTML = '';
  if (!cats.length) {
    container.innerHTML = '<div class="empty-state" style="padding:20px"><p>No data yet</p></div>';
    return;
  }
  cats.slice(0,6).forEach(([name, val]) => {
    const pct = total ? Math.round(val / total * 100) : 0;
    const row = document.createElement('div');
    row.className = 'cat-row';
    row.innerHTML = `
      <div class="cat-label-row">
        <span class="cat-label">${txEmoji(name)} ${name}</span>
        <span class="cat-value">${formatINR(val)} <small>${pct}%</small></span>
      </div>
      <div class="cat-bar-bg"><div class="cat-bar-fill" style="width:${pct}%"></div></div>
    `;
    container.appendChild(row);
  });
}

// ─── Navigation ────────────────────────────────────────────────
function navigate(page) {
  if (!state.currentUser) return;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelectorAll('.mob-nav-btn').forEach(n => n.classList.remove('active'));

  const target = document.getElementById(`page-${page}`);
  if (target) target.classList.add('active');

  document.querySelectorAll(`[data-page="${page}"]`).forEach(el => el.classList.add('active'));

  switch(page) {
    case 'dashboard':   renderDashboard(); break;
    case 'transactions': renderTransactions(); break;
    case 'family':      renderFamily(); break;
    case 'add':         setupAddForm(); break;
    case 'scan':        setupScanPage(); break;
    case 'reports':     renderReports(); break;
    case 'budgets':     renderBudgets(); break;
    case 'debts':       renderDebts(); break;
  }
  window.scrollTo(0, 0);
}

// ─── Dashboard ─────────────────────────────────────────────────
function renderDashboard() {
  const monthTxs = state.transactions.filter(tx => sameMonth(tx.date, state.viewMonth));
  const { income, expense, balance } = calcSummary(monthTxs);

  document.getElementById('currentMonth').textContent = monthLabel(state.viewMonth);
  document.getElementById('totalIncome').textContent = formatINR(income);
  document.getElementById('totalExpense').textContent = formatINR(expense);
  document.getElementById('totalBalance').textContent = formatINR(balance);
  document.getElementById('totalBalance').style.color = balance >= 0 ? 'var(--teal)' : 'var(--red)';

  renderTxList(document.getElementById('recentTransactions'), monthTxs, 8);
  const cats = categorySummary(monthTxs, 'expense');
  renderCategorySummary(document.getElementById('categoryBreakdown'), cats, expense);
}

// ─── Export CSV ────────────────────────────────────────────────
function exportTransactionsCSV() {
  const txs = getFilteredTransactions();
  if (!txs || !txs.length) {
    showToast('No transactions to export', 'error');
    return;
  }

  const headers = ['Date', 'Type', 'Category', 'Amount (INR)', 'Added By', 'Note'];
  const rows = txs.map(tx => {
    const member = memberById(tx.memberId);
    const memberName = member ? member.name : 'Unknown';
    const safeNote = (tx.note || '').replace(/"/g, '""');
    return [
      `"${tx.date}"`,
      `"${tx.type}"`,
      `"${tx.category}"`,
      tx.amount,
      `"${memberName}"`,
      `"${safeNote}"`
    ].join(',');
  });

  const csvContent = '﻿' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = fmt(new Date());
  link.setAttribute('href', url);
  link.setAttribute('download', `GharKhata_Transactions_${dateStr}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast(`Exported ${txs.length} transaction(s) to CSV!`);
}

// ─── Filtering Engine ──────────────────────────────────────────
function getFilteredTransactions() {
  const typeEl = document.getElementById('filterType');
  const memberEl = document.getElementById('filterMember');
  const catEl = document.getElementById('filterCategory');
  const dateRangeEl = document.getElementById('filterDateRange');
  const amountRangeEl = document.getElementById('filterAmountRange');
  const searchEl = document.getElementById('searchTx');

  const type = typeEl ? typeEl.value : 'all';
  const memberId = memberEl ? memberEl.value : 'all';
  const category = catEl ? catEl.value : 'all';
  const dateRange = dateRangeEl ? dateRangeEl.value : 'all';
  const amountRange = amountRangeEl ? amountRangeEl.value : 'all';
  const search = searchEl ? searchEl.value.toLowerCase().trim() : '';

  const now = new Date();

  return state.transactions.filter(t => {
    if (type !== 'all' && t.type !== type) return false;
    if (memberId !== 'all' && t.memberId !== memberId) return false;
    if (category !== 'all' && t.category !== category) return false;

    if (search && !(t.category.toLowerCase().includes(search) || (t.note || '').toLowerCase().includes(search))) {
      return false;
    }

    // Date range filter
    const txDate = new Date(t.date + 'T00:00:00');
    if (dateRange === 'this_month') {
      if (txDate.getMonth() !== now.getMonth() || txDate.getFullYear() !== now.getFullYear()) return false;
    } else if (dateRange === 'last_3_months') {
      const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1);
      if (txDate < threeMonthsAgo) return false;
    } else if (dateRange === 'last_6_months') {
      const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 6, 1);
      if (txDate < sixMonthsAgo) return false;
    } else if (dateRange === 'this_year') {
      if (txDate.getFullYear() !== now.getFullYear()) return false;
    } else if (dateRange === 'custom') {
      const start = document.getElementById('filterStartDate').value;
      const end = document.getElementById('filterEndDate').value;
      if (start && txDate < new Date(start + 'T00:00:00')) return false;
      if (end && txDate > new Date(end + 'T23:59:59')) return false;
    }

    // Amount range filter
    const amt = Number(t.amount);
    if (amountRange === 'gt_1000' && amt <= 1000) return false;
    if (amountRange === 'gt_5000' && amt <= 5000) return false;
    if (amountRange === 'gt_10000' && amt <= 10000) return false;
    if (amountRange === 'lt_500' && amt >= 500) return false;
    if (amountRange === 'custom') {
      const min = parseFloat(document.getElementById('filterMinAmount').value);
      const max = parseFloat(document.getElementById('filterMaxAmount').value);
      if (!isNaN(min) && amt < min) return false;
      if (!isNaN(max) && amt > max) return false;
    }

    return true;
  });
}

function renderTransactions() {
  const filtered = getFilteredTransactions();
  renderTxList(document.getElementById('allTransactions'), filtered);

  const badge = document.getElementById('txCountBadge');
  if (badge) {
    badge.textContent = `Showing ${filtered.length} of ${state.transactions.length} transactions`;
  }
  updateMemberSelects();
}

function resetAllFilters() {
  document.getElementById('filterType').value = 'all';
  document.getElementById('filterMember').value = 'all';
  document.getElementById('filterCategory').value = 'all';
  document.getElementById('filterDateRange').value = 'all';
  document.getElementById('filterAmountRange').value = 'all';
  document.getElementById('searchTx').value = '';

  document.getElementById('filterStartDate').value = '';
  document.getElementById('filterEndDate').value = '';
  document.getElementById('filterMinAmount').value = '';
  document.getElementById('filterMaxAmount').value = '';

  document.getElementById('customDateInputs').classList.add('hidden');
  document.getElementById('customAmountInputs').classList.add('hidden');

  renderTransactions();
  showToast('Filters reset');
}

// ─── Debts & Loans ─────────────────────────────────────────────
let selectedDebtFilter = 'all';
let pendingDeleteDebtId = null;

function renderDebts() {
  const grid = document.getElementById('debtsGrid');
  if (!grid) return;

  grid.innerHTML = '';

  const debts = state.debts || [];
  const now = new Date();
  now.setHours(0,0,0,0);

  // Stats calculation
  const totalBorrowed = debts.filter(d => d.type === 'borrowed').reduce((s, d) => s + +d.remainingBalance, 0);
  const totalLent = debts.filter(d => d.type === 'lent').reduce((s, d) => s + +d.remainingBalance, 0);
  const netBalance = totalLent - totalBorrowed;

  document.getElementById('totalBorrowed').textContent = formatINR(totalBorrowed);
  document.getElementById('totalLent').textContent = formatINR(totalLent);
  document.getElementById('netDebtBalance').textContent = (netBalance >= 0 ? '+' : '-') + formatINR(Math.abs(netBalance));
  document.getElementById('netDebtBalance').style.color = netBalance >= 0 ? 'var(--teal)' : 'var(--red)';

  // Filter debts
  let filteredDebts = debts;
  if (selectedDebtFilter === 'borrowed') {
    filteredDebts = debts.filter(d => d.type === 'borrowed');
  } else if (selectedDebtFilter === 'lent') {
    filteredDebts = debts.filter(d => d.type === 'lent');
  } else if (selectedDebtFilter === 'overdue') {
    filteredDebts = debts.filter(d => new Date(d.nextDueDate + 'T00:00:00') < now && d.remainingBalance > 0);
  }

  if (!filteredDebts.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;"><div class="empty-icon">💳</div><p>No loan/debt records found</p></div>`;
    return;
  }

  filteredDebts.forEach(d => {
    const member = memberById(d.memberId);
    const total = Number(d.totalAmount) || 0;
    const remaining = Number(d.remainingBalance) || 0;
    const paid = Math.max(0, total - remaining);
    const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
    const isOverdue = new Date(d.nextDueDate + 'T00:00:00') < now && remaining > 0;
    const isSettled = remaining <= 0;

    const card = document.createElement('div');
    card.className = 'debt-card';
    card.innerHTML = `
      <div class="debt-card-header">
        <div>
          <div class="debt-title">${d.title}</div>
          <div class="debt-subtitle">${d.type === 'borrowed' ? 'Lender' : 'Borrower'}: <strong>${d.person}</strong></div>
        </div>
        <div class="debt-badges">
          <span class="badge ${d.type === 'borrowed' ? 'badge-borrowed' : 'badge-lent'}">${d.type === 'borrowed' ? 'Borrowed' : 'Lent'}</span>
          ${isOverdue ? '<span class="badge badge-overdue">Overdue</span>' : ''}
          ${isSettled ? '<span class="badge badge-settled">Settled</span>' : ''}
        </div>
      </div>

      <div class="debt-amounts">
        <div>
          <div class="debt-amount-label">Remaining Balance</div>
          <div class="debt-amount-val" style="color: ${d.type === 'borrowed' ? 'var(--red)' : 'var(--teal)'}">${formatINR(remaining)}</div>
        </div>
        <div style="text-align:right;">
          <div class="debt-amount-label">Original Loan</div>
          <div style="font-size:15px; font-weight:700; color:var(--text-muted);">${formatINR(total)}</div>
        </div>
      </div>

      <div class="debt-progress-container">
        <div class="debt-progress-info">
          <span>Paid: ${formatINR(paid)}</span>
          <span>${pct}% Paid</span>
        </div>
        <div class="cat-bar-bg">
          <div class="cat-bar-fill" style="width:${pct}%; background:${isSettled ? 'var(--teal)' : 'var(--blue)'}"></div>
        </div>
      </div>

      <div style="font-size:13px; color:var(--text-muted); display:flex; justify-content:space-between; gap: 8px; flex-wrap:wrap;">
        <span>Interest Rate: <strong>${d.interestRate || 0}% p.a.</strong></span>
        ${member ? `<span>Responsible: <strong>${member.name}</strong></span>` : ''}
      </div>

      ${d.notes ? `<div style="font-size:13px; color:var(--text-muted); font-style:italic;">"${d.notes}"</div>` : ''}

      <div class="debt-card-footer">
        <div class="debt-due-info ${isOverdue ? 'overdue' : ''}">
          Next Due: <strong>${d.nextDueDate}</strong>
        </div>
        <div class="debt-actions">
          ${!isSettled ? `<button class="btn btn-primary pay-debt-btn" data-id="${d.id}" style="padding:6px 12px; font-size:13px;">Record Payment</button>` : ''}
          <button class="btn btn-secondary history-debt-btn" data-id="${d.id}" style="padding:6px 12px; font-size:13px;">History</button>
          <button class="member-remove edit-debt-btn" data-id="${d.id}" style="position:static; width:30px; height:30px; font-size:14px;" title="Edit Loan">✏️</button>
          <button class="member-remove delete-debt-btn" data-id="${d.id}" style="position:static; width:30px; height:30px;" title="Delete Loan">×</button>
        </div>
      </div>
    `;

    grid.appendChild(card);
  });

  // Action listeners
  grid.querySelectorAll('.pay-debt-btn').forEach(btn => {
    btn.addEventListener('click', () => openPaymentModal(btn.dataset.id));
  });

  grid.querySelectorAll('.history-debt-btn').forEach(btn => {
    btn.addEventListener('click', () => openPaymentHistoryModal(btn.dataset.id));
  });

  grid.querySelectorAll('.edit-debt-btn').forEach(btn => {
    btn.addEventListener('click', () => openDebtModal(btn.dataset.id));
  });

  grid.querySelectorAll('.delete-debt-btn').forEach(btn => {
    btn.addEventListener('click', () => openDeleteDebtModal(btn.dataset.id));
  });
}

function updateDebtMemberSelect() {
  const sel = document.getElementById('debtMember');
  if (!sel) return;
  sel.innerHTML = '<option value="">Select member</option>';
  state.members.forEach(m => {
    const o = document.createElement('option');
    o.value = m.id; o.textContent = m.name;
    sel.appendChild(o);
  });
}

function openDebtModal(debtId = null) {
  updateDebtMemberSelect();
  const form = document.getElementById('debtForm');
  form.reset();

  if (debtId) {
    const d = state.debts.find(item => item.id === debtId);
    if (!d) return;
    document.getElementById('debtModalTitle').textContent = 'Edit Debt / Loan';
    document.getElementById('debtId').value = d.id;
    document.getElementById('debtTitle').value = d.title;
    document.getElementById('debtType').value = d.type;
    document.getElementById('debtPerson').value = d.person;
    document.getElementById('debtTotal').value = d.totalAmount;
    document.getElementById('debtRemaining').value = d.remainingBalance;
    document.getElementById('debtRate').value = d.interestRate || 0;
    document.getElementById('debtDueDate').value = d.nextDueDate;
    document.getElementById('debtMember').value = d.memberId;
    document.getElementById('debtNotes').value = d.notes || '';
  } else {
    document.getElementById('debtModalTitle').textContent = 'Add Debt / Loan';
    document.getElementById('debtId').value = '';
    document.getElementById('debtDueDate').value = fmt(new Date());
    if (state.members.length > 0) {
      document.getElementById('debtMember').value = state.members[0].id;
    }
  }

  document.getElementById('debtModal').classList.remove('hidden');
}

function closeDebtModal() {
  document.getElementById('debtModal').classList.add('hidden');
}

function openPaymentModal(debtId) {
  const d = state.debts.find(item => item.id === debtId);
  if (!d) return;

  document.getElementById('paymentDebtId').value = d.id;
  document.getElementById('paymentTargetTitle').textContent = `${d.title} (Remaining: ${formatINR(d.remainingBalance)})`;
  document.getElementById('paymentAmount').value = Math.min(5000, d.remainingBalance);
  document.getElementById('paymentDate').value = fmt(new Date());
  document.getElementById('paymentNote').value = '';

  document.getElementById('paymentModal').classList.remove('hidden');
}

function closePaymentModal() {
  document.getElementById('paymentModal').classList.add('hidden');
}

function openPaymentHistoryModal(debtId) {
  const d = state.debts.find(item => item.id === debtId);
  if (!d) return;

  document.getElementById('historyTargetTitle').textContent = `History for ${d.title}`;
  const list = document.getElementById('paymentHistoryList');
  list.innerHTML = '';

  const payments = d.payments || [];
  if (!payments.length) {
    list.innerHTML = `<div class="empty-state" style="padding:20px"><p>No payments recorded yet</p></div>`;
  } else {
    payments.forEach(p => {
      const item = document.createElement('div');
      item.className = 'payment-history-item';
      item.innerHTML = `
        <div>
          <strong style="color:var(--teal);">${formatINR(p.amount)}</strong>
          ${p.note ? `<div style="font-size:12px; color:var(--text-muted);">${p.note}</div>` : ''}
        </div>
        <span style="font-size:12px; color:var(--text-muted); font-weight:600;">${p.date}</span>
      `;
      list.appendChild(item);
    });
  }

  document.getElementById('paymentHistoryModal').classList.remove('hidden');
}

function closePaymentHistoryModal() {
  document.getElementById('paymentHistoryModal').classList.add('hidden');
}

function openDeleteDebtModal(debtId) {
  pendingDeleteDebtId = debtId;
  document.getElementById('deleteDebtModal').classList.remove('hidden');
}

function closeDeleteDebtModal() {
  pendingDeleteDebtId = null;
  document.getElementById('deleteDebtModal').classList.add('hidden');
}

// ─── Family page ───────────────────────────────────────────────
function renderFamily() {
  document.getElementById('inviteCode').textContent = state.currentUser.householdId;
  const grid = document.getElementById('familyGrid');
  grid.innerHTML = '';
  state.members.forEach(m => {
    const txs = state.transactions.filter(t => t.memberId === m.id);
    const total = txs.filter(t => t.type === 'expense').reduce((s,t) => s + +t.amount, 0);
    const card = document.createElement('div');
    card.className = 'member-card';
    card.innerHTML = `
      <div class="member-avatar" style="background:${m.color}">${m.name[0].toUpperCase()}</div>
      <div class="member-name">${m.name}</div>
      <div class="member-role">${m.role}</div>
      <div class="member-stats">${txs.length} transactions<br>${formatINR(total)} spent</div>
      <button class="member-remove" data-id="${m.id}" aria-label="Remove ${m.name}">×</button>
    `;
    grid.appendChild(card);
  });

  // Generate QR Code
  const qrContainer = document.getElementById('qrCodeContainer');
  if (qrContainer) {
    qrContainer.innerHTML = '';
    new QRCode(qrContainer, {
      text: state.currentUser.householdId,
      width: 128,
      height: 128,
      colorDark : "#0F172A",
      colorLight : "#ffffff"
    });
  }

  grid.querySelectorAll('.member-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      if (state.members.length <= 1) { showToast('Need at least one member', 'error'); return; }
      if (!confirm(`Remove ${memberById(id)?.name}?`)) return;
      state.members = state.members.filter(m => m.id !== id);
      save(); renderFamily();
    });
  });
}

function copyInviteCode() {
  navigator.clipboard.writeText(state.currentUser.householdId);
  showToast('Invite code copied!');
}

// ─── Budget Logic ──────────────────────────────────────────────
function renderBudgets() {
  const grid = document.getElementById('budgetGrid');
  if (!grid) return;
  grid.innerHTML = '';
  const monthTxs = state.transactions.filter(tx => sameMonth(tx.date, state.viewMonth) && tx.type === 'expense');

  state.budgets.forEach(b => {
    const spent = monthTxs.filter(t => t.category === b.category).reduce((s,t) => s + +t.amount, 0);
    const pct = Math.min(Math.round((spent / b.limit) * 100), 100);
    const card = document.createElement('div');
    card.className = 'member-card';
    card.style.textAlign = 'left';
    card.innerHTML = `
      <h3>${txEmoji(b.category)} ${b.category}</h3>
      <div style="font-size: 24px; font-weight:800; margin: 12px 0;">${formatINR(spent)} <span style="font-size:14px; color:var(--text-muted)">/ ${formatINR(b.limit)}</span></div>
      <div class="cat-bar-bg"><div class="cat-bar-fill" style="width:${pct}%; background:${pct > 90 ? 'var(--red)' : 'var(--teal)'}"></div></div>
      <button class="member-remove" data-id="${b.id}">×</button>
    `;
    grid.appendChild(card);
  });

  grid.querySelectorAll('.member-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      state.budgets = state.budgets.filter(b => b.id !== btn.dataset.id);
      save(); renderBudgets();
    });
  });
}

// ─── Add/Scan Forms & Utils ───────────────────────────────────
function setupAddForm() {
  const sel = document.getElementById('txMember');
  sel.innerHTML = '<option value="">Select member</option>';
  state.members.forEach(m => {
    const o = document.createElement('option');
    o.value = m.id; o.textContent = m.name;
    sel.appendChild(o);
  });
  document.getElementById('txDate').value = fmt(new Date());
}

function setupScanPage() {
  const sel = document.getElementById('scanMember');
  sel.innerHTML = '';
  state.members.forEach(m => {
    const o = document.createElement('option');
    o.value = m.id; o.textContent = m.name;
    sel.appendChild(o);
  });
  document.getElementById('scanDate').value = fmt(new Date());

  document.getElementById('dropZone').classList.remove('hidden');
  document.getElementById('scanPreview').classList.add('hidden');
}

// ─── Reports ───────────────────────────────────────────────────
function renderReports() {
  const monthTxs = state.transactions.filter(tx => sameMonth(tx.date, state.reportMonth));
  const { income, expense, balance } = calcSummary(monthTxs);

  document.getElementById('reportCurrentMonth').textContent = monthLabel(state.reportMonth);
  document.getElementById('reportIncome').textContent = formatINR(income);
  document.getElementById('reportExpense').textContent = formatINR(expense);
  document.getElementById('reportSavings').textContent = formatINR(balance);

  const total = income + expense;
  const incomeBar = document.getElementById('incomeBar');
  const expenseBar = document.getElementById('expenseBar');
  incomeBar.style.width = total ? (income/total*100)+'%' : '50%';
  expenseBar.style.width = total ? (expense/total*100)+'%' : '50%';

  const cats = categorySummary(monthTxs, 'expense');
  renderCategorySummary(document.getElementById('topCategories'), cats, expense);

  const memberContainer = document.getElementById('memberSpending');
  memberContainer.innerHTML = '';
  const memberMap = {};
  monthTxs.filter(t => t.type==='expense').forEach(t => {
    memberMap[t.memberId] = (memberMap[t.memberId] || 0) + +t.amount;
  });
  const memberEntries = Object.entries(memberMap).sort((a,b) => b[1]-a[1]);
  if (!memberEntries.length) {
    memberContainer.innerHTML = '<div class="empty-state" style="padding:20px"><p>No data yet</p></div>';
  } else {
    memberEntries.forEach(([mid, val]) => {
      const m = memberById(mid);
      if (!m) return;
      const pct = expense ? Math.round(val/expense*100) : 0;
      const row = document.createElement('div');
      row.className = 'cat-row';
      row.innerHTML = `
        <div class="cat-label-row">
          <span class="cat-label"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${m.color};margin-right:6px;"></span>${m.name}</span>
          <span class="cat-value">${formatINR(val)} <small>${pct}%</small></span>
        </div>
        <div class="cat-bar-bg"><div class="cat-bar-fill" style="width:${pct}%;background:${m.color}"></div></div>
      `;
      memberContainer.appendChild(row);
    });
  }

  renderDailyChart(monthTxs);
}

function renderDailyChart(monthTxs) {
  const container = document.getElementById('dailyChart');
  container.innerHTML = '';

  const daysInMonth = new Date(state.reportMonth.getFullYear(), state.reportMonth.getMonth()+1, 0).getDate();
  const dailyMap = {};
  monthTxs.filter(t => t.type==='expense').forEach(t => {
    const day = parseInt(t.date.slice(8));
    dailyMap[day] = (dailyMap[day] || 0) + +t.amount;
  });

  const maxVal = Math.max(...Object.values(dailyMap), 1);
  const MAX_H = 120;

  for (let d = 1; d <= daysInMonth; d++) {
    const val = dailyMap[d] || 0;
    const h = Math.round((val / maxVal) * MAX_H);
    const wrap = document.createElement('div');
    wrap.className = 'chart-bar-wrap';
    wrap.title = `Day ${d}: ${formatINR(val)}`;
    wrap.innerHTML = `
      <div class="chart-bar" style="height:${h}px;opacity:${val ? 1 : 0.15}"></div>
      <div class="chart-bar-label">${d}</div>
    `;
    container.appendChild(wrap);
  }
}

// ─── Delete Modal ──────────────────────────────────────────────
function openDeleteModal(id) {
  state.pendingDeleteId = id;
  document.getElementById('deleteModal').classList.remove('hidden');
}

function closeDeleteModal() {
  state.pendingDeleteId = null;
  document.getElementById('deleteModal').classList.add('hidden');
}

// ─── Toast Alerts ──────────────────────────────────────────────
function showToast(msg, type = 'success') {
  const container = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  container.appendChild(t);
  setTimeout(() => { t.remove(); }, 3000);
}

// ─── Member Dropdowns Sync ─────────────────────────────────────
function updateMemberSelects() {
  ['txMember','scanMember','filterMember', 'debtMember'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const cur = el.value;
    if (id === 'filterMember' || id === 'debtMember') {
      el.innerHTML = id === 'filterMember' ? '<option value="all">All members</option>' : '<option value="">Select member</option>';
    } else {
      el.innerHTML = '<option value="">Select member</option>';
    }
    state.members.forEach(m => {
      const o = document.createElement('option');
      o.value = m.id; o.textContent = m.name;
      if (m.id === cur) o.selected = true;
      el.appendChild(o);
    });
  });
}

// ─── OCR Scanning Simulation ───────────────────────────────────
function handleBillFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please upload an image file', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = e => {
    document.getElementById('scanImage').src = e.target.result;
    document.getElementById('dropZone').classList.add('hidden');
    document.getElementById('scanPreview').classList.remove('hidden');
    simulateOCR(file.name);
  };
  reader.readAsDataURL(file);
}

function simulateOCR(filename) {
  const base = Math.floor(Math.random() * 3 + 1) * 100 + Math.floor(Math.random() * 99);
  document.getElementById('scanAmount').value = base;

  const name = filename.toLowerCase();
  let guessedCat = 'Other Expense';
  if (name.includes('grocery') || name.includes('big') || name.includes('mart')) guessedCat = 'Groceries';
  else if (name.includes('electric') || name.includes('power') || name.includes('gas')) guessedCat = 'Utilities';
  else if (name.includes('restaurant') || name.includes('food') || name.includes('swiggy') || name.includes('zomato')) guessedCat = 'Food & Dining';
  else if (name.includes('medical') || name.includes('pharma') || name.includes('health')) guessedCat = 'Healthcare';
  else if (name.includes('shop') || name.includes('amazon') || name.includes('flipkart')) guessedCat = 'Shopping';

  document.getElementById('scanCategory').value = guessedCat;
  showToast('Bill processed — please confirm details', 'success');
}

// ─── Initialize ────────────────────────────────────────────────
function init() {
  // Navigation
  document.querySelectorAll('.nav-item').forEach(item => {
    if (!item.classList.contains('logout-item')) {
      item.addEventListener('click', () => navigate(item.dataset.page));
    }
  });

  document.querySelectorAll('.mob-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.dataset.page));
  });

  // Link buttons inside pages
  document.querySelectorAll('.link-btn[data-page]').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.dataset.page));
  });

  // Month navigation - dashboard
  document.getElementById('prevMonth').addEventListener('click', () => {
    state.viewMonth = new Date(state.viewMonth.getFullYear(), state.viewMonth.getMonth() - 1, 1);
    renderDashboard();
  });
  document.getElementById('nextMonth').addEventListener('click', () => {
    const next = new Date(state.viewMonth.getFullYear(), state.viewMonth.getMonth() + 1, 1);
    if (next <= new Date()) { state.viewMonth = next; renderDashboard(); }
  });

  // Month navigation - reports
  document.getElementById('reportPrevMonth').addEventListener('click', () => {
    state.reportMonth = new Date(state.reportMonth.getFullYear(), state.reportMonth.getMonth() - 1, 1);
    renderReports();
  });
  document.getElementById('reportNextMonth').addEventListener('click', () => {
    const next = new Date(state.reportMonth.getFullYear(), state.reportMonth.getMonth() + 1, 1);
    if (next <= new Date()) { state.reportMonth = next; renderReports(); }
  });

  // Transaction type toggle
  document.querySelectorAll('.type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.selectedTxType = btn.dataset.type;
    });
  });

  // Add transaction form
  document.getElementById('addTransactionForm').addEventListener('submit', e => {
    e.preventDefault();
    const amount = parseFloat(document.getElementById('txAmount').value);
    const category = document.getElementById('txCategory').value;
    const date = document.getElementById('txDate').value;
    const memberId = document.getElementById('txMember').value;
    const note = document.getElementById('txNote').value.trim();

    if (!amount || amount <= 0) { showToast('Enter a valid amount', 'error'); return; }
    if (!memberId) { showToast('Select a family member', 'error'); return; }

    state.transactions.push({ id: uid(), type: state.selectedTxType, category, amount, date, memberId, note });
    save();
    showToast('Transaction saved');
    e.target.reset();
    document.getElementById('txDate').value = fmt(new Date());
    document.getElementById('txAmount').value = '';
  });

  // Add member form
  document.getElementById('addMemberForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('memberName').value.trim();
    const role = document.getElementById('memberRole').value;
    const color = document.getElementById('memberColor').value;
    if (!name) return;
    state.members.push({ id: uid(), name, role, color });
    save();
    e.target.reset();
    document.getElementById('memberColor').value = '#3B5998';
    showToast(`${name} added`);
    renderFamily();
    updateMemberSelects();
  });

  // Budget form
  document.getElementById('addBudgetForm').addEventListener('submit', e => {
    e.preventDefault();
    const category = document.getElementById('budgetCategory').value;
    const limit = parseFloat(document.getElementById('budgetLimit').value);
    if (state.budgets.find(b => b.category === category)) {
      showToast('Budget already exists for this category', 'error');
      return;
    }
    state.budgets.push({ id: uid(), category, limit });
    save();
    renderBudgets();
    e.target.reset();
  });

  // Filters on transactions page
  document.getElementById('exportCsvBtn')?.addEventListener('click', exportTransactionsCSV);

  ['filterType', 'filterMember', 'filterCategory', 'filterDateRange', 'filterAmountRange'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => {
      if (id === 'filterDateRange') {
        const isCustom = el.value === 'custom';
        document.getElementById('customDateInputs')?.classList.toggle('hidden', !isCustom);
      }
      if (id === 'filterAmountRange') {
        const isCustom = el.value === 'custom';
        document.getElementById('customAmountInputs')?.classList.toggle('hidden', !isCustom);
      }
      renderTransactions();
    });
  });

  ['filterStartDate', 'filterEndDate', 'filterMinAmount', 'filterMaxAmount'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', renderTransactions);
  });
  document.getElementById('searchTx')?.addEventListener('input', renderTransactions);
  document.getElementById('resetFiltersBtn')?.addEventListener('click', resetAllFilters);

  // Debt & Loan listeners
  document.querySelectorAll('.debt-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.debt-filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedDebtFilter = btn.dataset.filter;
      renderDebts();
    });
  });

  document.getElementById('openAddDebtModalBtn')?.addEventListener('click', () => openDebtModal());
  document.getElementById('cancelDebtModal')?.addEventListener('click', closeDebtModal);

  document.getElementById('debtForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('debtId').value;
    const title = document.getElementById('debtTitle').value.trim();
    const type = document.getElementById('debtType').value;
    const person = document.getElementById('debtPerson').value.trim();
    const totalAmount = parseFloat(document.getElementById('debtTotal').value);
    const remainingBalance = parseFloat(document.getElementById('debtRemaining').value);
    const interestRate = parseFloat(document.getElementById('debtRate').value) || 0;
    const nextDueDate = document.getElementById('debtDueDate').value;
    const memberId = document.getElementById('debtMember').value;
    const notes = document.getElementById('debtNotes').value.trim();

    if (!title || !person || isNaN(totalAmount) || isNaN(remainingBalance) || !nextDueDate) {
      showToast('Please fill all required debt fields', 'error');
      return;
    }

    if (id) {
      const debtIndex = state.debts.findIndex(d => d.id === id);
      if (debtIndex !== -1) {
        state.debts[debtIndex] = {
          ...state.debts[debtIndex],
          title, type, person, totalAmount, remainingBalance, interestRate, nextDueDate, memberId, notes
        };
        showToast('Loan record updated');
      }
    } else {
      state.debts.push({
        id: uid(),
        title, type, person, totalAmount, remainingBalance, interestRate, nextDueDate, memberId, notes,
        payments: []
      });
      showToast('New loan record added');
    }

    save();
    closeDebtModal();
    renderDebts();
  });

  document.getElementById('cancelPaymentModal')?.addEventListener('click', closePaymentModal);
  document.getElementById('paymentForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const debtId = document.getElementById('paymentDebtId').value;
    const amount = parseFloat(document.getElementById('paymentAmount').value);
    const date = document.getElementById('paymentDate').value;
    const note = document.getElementById('paymentNote').value.trim();
    const autoAddTx = document.getElementById('paymentAddTx').checked;

    const debtIndex = state.debts.findIndex(d => d.id === debtId);
    if (debtIndex === -1) return;

    const d = state.debts[debtIndex];
    if (isNaN(amount) || amount <= 0) {
      showToast('Enter a valid payment amount', 'error');
      return;
    }

    if (amount > d.remainingBalance) {
      showToast('Payment amount exceeds remaining balance', 'error');
      return;
    }

    d.remainingBalance = Math.max(0, d.remainingBalance - amount);
    if (!d.payments) d.payments = [];
    d.payments.unshift({ id: uid(), amount, date, note });

    if (autoAddTx) {
      const txType = d.type === 'borrowed' ? 'expense' : 'income';
      const txCat = d.type === 'borrowed' ? 'Bills' : 'Other Income';
      const txNote = `Loan Payment: ${d.title}${note ? ' (' + note + ')' : ''}`;
      state.transactions.push({
        id: uid(),
        type: txType,
        category: txCat,
        amount,
        date,
        memberId: d.memberId,
        note: txNote
      });
    }

    save();
    closePaymentModal();
    showToast(`Recorded payment of ${formatINR(amount)}`);
    renderDebts();
  });

  document.getElementById('closeHistoryModal')?.addEventListener('click', closePaymentHistoryModal);

  document.getElementById('cancelDeleteDebt')?.addEventListener('click', closeDeleteDebtModal);
  document.getElementById('confirmDeleteDebt')?.addEventListener('click', () => {
    if (pendingDeleteDebtId) {
      state.debts = state.debts.filter(d => d.id !== pendingDeleteDebtId);
      save();
      closeDeleteDebtModal();
      showToast('Loan record deleted');
      renderDebts();
    }
  });

  // Camera functionality
  let videoStream;
  const video = document.getElementById('cameraPreview');

  document.querySelectorAll('.scan-mode-toggle .type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.scan-mode-toggle .type-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.dataset.mode;
      document.getElementById('dropZone').classList.toggle('hidden', mode !== 'upload');
      document.getElementById('cameraZone').classList.toggle('hidden', mode !== 'camera');
      if (mode === 'camera') startCamera(); else stopCamera();
    });
  });

  async function startCamera() {
    try {
      videoStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = videoStream;
    } catch (e) { showToast('Camera access denied or unavailable', 'error'); }
  }

  function stopCamera() {
    if (videoStream) videoStream.getTracks().forEach(t => t.stop());
  }

  document.getElementById('captureBtn').addEventListener('click', () => {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    document.getElementById('scanImage').src = dataUrl;
    document.getElementById('cameraZone').classList.add('hidden');
    document.getElementById('scanPreview').classList.remove('hidden');
    simulateOCR('scanned_bill.png');
    stopCamera();
  });

  // Scan form submit
  document.getElementById('scanForm').addEventListener('submit', e => {
    e.preventDefault();
    const amount = parseFloat(document.getElementById('scanAmount').value);
    const category = document.getElementById('scanCategory').value;
    const memberId = document.getElementById('scanMember').value;
    const note = document.getElementById('scanNote').value.trim() || 'Scanned bill';
    const date = document.getElementById('scanDate').value;

    if (!amount || amount <= 0) { showToast('Enter a valid amount', 'error'); return; }
    state.transactions.push({ id: uid(), type: 'expense', category, amount, date, memberId, note });
    save();
    showToast('Bill saved as expense');
    setupScanPage();
  });

  // Delete modal
  document.getElementById('cancelDelete').addEventListener('click', closeDeleteModal);
  document.getElementById('confirmDelete').addEventListener('click', () => {
    const id = state.pendingDeleteId;
    state.transactions = state.transactions.filter(t => t.id !== id);
    save();
    closeDeleteModal();
    showToast('Transaction deleted');
    const activePage = document.querySelector('.page.active')?.id?.replace('page-','');
    if (activePage) navigate(activePage);
  });

  document.getElementById('deleteModal').addEventListener('click', e => {
    if (e.target === document.getElementById('deleteModal')) closeDeleteModal();
  });

  // Keyboard: Esc closes modal
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeDeleteModal();
  });

  // Auth Listeners
  document.getElementById('loginForm').addEventListener('submit', e => {
    e.preventDefault();
    login(document.getElementById('loginEmail').value, document.getElementById('loginPassword').value);
  });
  document.getElementById('signupForm').addEventListener('submit', e => {
    e.preventDefault();
    signup(document.getElementById('signupName').value, document.getElementById('signupEmail').value, document.getElementById('signupPassword').value);
  });
  document.getElementById('showSignup').addEventListener('click', () => {
    document.getElementById('loginCard').classList.add('hidden');
    document.getElementById('signupCard').classList.remove('hidden');
  });
  document.getElementById('showLogin').addEventListener('click', () => {
    document.getElementById('signupCard').classList.add('hidden');
    document.getElementById('loginCard').classList.remove('hidden');
  });
  document.getElementById('logoutBtn').addEventListener('click', logout);

  document.getElementById('joinHouseholdForm').addEventListener('submit', e => {
    e.preventDefault();
    joinHousehold(document.getElementById('joinCode').value.trim());
  });

  // Forgot Password listeners
  document.getElementById('showLoginFromForgot').addEventListener('click', () => {
    document.getElementById('forgotPasswordCard').classList.add('hidden');
    document.getElementById('loginCard').classList.remove('hidden');
  });
  document.getElementById('showForgotPassword').addEventListener('click', () => {
    document.getElementById('loginCard').classList.add('hidden');
    document.getElementById('forgotPasswordCard').classList.remove('hidden');
  });
  document.getElementById('forgotPasswordForm').addEventListener('submit', e => {
    e.preventDefault();
    requestOTP(document.getElementById('forgotEmail').value);
  });
  document.getElementById('otpForm').addEventListener('submit', e => {
    e.preventDefault();
    verifyOTP(document.getElementById('otpCode').value);
  });
  document.getElementById('resetPasswordForm').addEventListener('submit', e => {
    e.preventDefault();
    resetPassword(sessionStorage.getItem('tempEmail'), document.getElementById('newPassword').value);
  });

  // Google Login listener (Simulated)
  document.getElementById('googleLoginBtn').addEventListener('click', () => {
    const email = 'google.user@gmail.com';
    const users = JSON.parse(localStorage.getItem('ghk_users') || '{}');
    if (!users[email]) {
      users[email] = { name: 'Google User', password: 'google-oauth-dummy-pw', householdId: uid() };
      localStorage.setItem('ghk_users', JSON.stringify(users));
    }
    state.currentUser = { email, name: users[email].name, householdId: users[email].householdId };
    localStorage.setItem('currentUser', JSON.stringify(state.currentUser));
    load();
    navigate('dashboard');
    showToast('Signed in successfully with Google!');
  });

  load();
  if (state.currentUser) navigate('dashboard');
}

// Boot
document.addEventListener('DOMContentLoaded', init);
