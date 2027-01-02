async function req(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.login) window.dispatchEvent(new Event('login-needed'));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  session: () => req('GET', '/api/session'),
  login: (b) => req('POST', '/api/login', b),
  logout: () => req('POST', '/api/logout'),
  settings: () => req('GET', '/api/settings'),
  saveProfile: (p) => req('PUT', '/api/settings/profile', p),
  saveTaxes: (t) => req('PUT', '/api/settings/tax', t),
  saveLogin: (l) => req('PUT', '/api/settings/login', l),
  backup: () => req('GET', '/api/backup'),
  saveBackup: (b) => req('PUT', '/api/backup', b),
  backUpNow: () => req('POST', '/api/backup'),
  restoreBackup: (id) => req('POST', '/api/backup/restore', { id }),
  config: () => req('GET', '/api/config'),
  addCategory: (name) => req('POST', '/api/categories', { name }),
  renameCategory: (id, name) => req('PUT', `/api/categories/${id}`, { name }),
  deleteCategory: (id) => req('DELETE', `/api/categories/${id}`),
  addItem: (item) => req('POST', '/api/items', item),
  updateItem: (id, item) => req('PUT', `/api/items/${id}`, item),
  deleteItem: (id) => req('DELETE', `/api/items/${id}`),
  addUnit: (name) => req('POST', '/api/units', { name }),
  entries: (q) => req('GET', '/api/entries?' + new URLSearchParams(clean(q))),
  saveEntries: (payload) => req('POST', '/api/entries', payload),
  saveReturn: (payload) => req('POST', '/api/returns', payload),
  saveRefund: (payload) => req('POST', '/api/refunds', payload),
  updateEntry: (id, e) => req('PUT', `/api/entries/${id}`, e),
  deleteEntry: (id) => req('DELETE', `/api/entries/${id}`),
  budgetItems: () => req('GET', '/api/budget-items'),
  addBudgetItems: (rows) => req('POST', '/api/budget-items', { rows }),
  updateBudgetItem: (id, r) => req('PUT', `/api/budget-items/${id}`, r),
  deleteBudgetItem: (id) => req('DELETE', `/api/budget-items/${id}`),
  income: (q) => req('GET', '/api/income?' + new URLSearchParams(clean(q))),
  incomeSources: () => req('GET', '/api/income-sources'),
  saveIncome: (rows) => req('POST', '/api/income', { rows }),
  updateIncome: (id, r) => req('PUT', `/api/income/${id}`, r),
  deleteIncome: (id) => req('DELETE', `/api/income/${id}`),
  accounts: () => req('GET', '/api/accounts'),
  addAccount: (a) => req('POST', '/api/accounts', a),
  updateAccount: (id, a) => req('PUT', `/api/accounts/${id}`, a),
  closeAccount: (id) => req('DELETE', `/api/accounts/${id}`),
  statement: (id, q) => req('GET', `/api/accounts/${id}/statement?` + new URLSearchParams(clean(q))),
  addTransfer: (t) => req('POST', '/api/transfers', t),
  deleteTransfer: (id) => req('DELETE', `/api/transfers/${id}`),
  goals: () => req('GET', '/api/goals'),
  addGoal: (g) => req('POST', '/api/goals', g),
  updateGoal: (id, g) => req('PUT', `/api/goals/${id}`, g),
  deleteGoal: (id) => req('DELETE', `/api/goals/${id}`),
  contributions: (q) => req('GET', '/api/contributions?' + new URLSearchParams(clean(q))),
  addContribution: (c) => req('POST', '/api/contributions', c),
  deleteContribution: (id) => req('DELETE', `/api/contributions/${id}`),
  dashboard: (q) => req('GET', '/api/dashboard?' + new URLSearchParams(clean(q))),
  exportUrl: (q) => '/api/export?' + new URLSearchParams(clean(q)),
};

function clean(q = {}) {
  return Object.fromEntries(Object.entries(q).filter(([, v]) => v !== '' && v != null));
}

export const money = (n) =>
  (Number(n) || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });

export const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
export const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const money0 = (n) =>
  (Number(n) || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });

// Chart colors: first three validated categorical slots + status/diverging steps (dataviz reference palette).
export const C = {
  income: '#257de0', spent: '#f47230', saved: '#00b894', discount: '#7a5cd6', taxWaived: '#c98500',
  critical: '#dc3c3d', negative: '#ec4647', positive: '#2370cd',
  good: '#006c10', budget: '#a3a3a3', track: '#efefef', grid: '#e7e7e7', axis: '#c2c2c2', ink2: '#666666',
};
