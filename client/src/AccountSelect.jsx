import React, { useState } from 'react';

// Remembers the account you picked last, separately for spending and income. Nothing is filled in
// until you have picked one, unless you have only one account.
export function useAccount(config, key) {
  const store = `account-${key}`;
  const [picked, setPicked] = useState(() => localStorage.getItem(store) || '');
  const accounts = config.accounts || [];
  const pick = (v) => { setPicked(v); localStorage.setItem(store, v); };
  const id = accounts.some((a) => String(a.id) === picked) ? picked : accounts.length === 1 ? String(accounts[0].id) : '';
  return [id, pick];
}

// current: { id, name } of an entry being edited, so a closed account or none can stay selected.
export default function AccountSelect({ accounts = [], value, onChange, current, placeholder = 'Select account…', label = 'Account' }) {
  const closed = current?.id && !accounts.some((a) => a.id === current.id);
  return (
    <select aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{accounts.length ? placeholder : 'No accounts yet'}</option>
      {closed && <option value={current.id}>{current.name} (closed)</option>}
      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  );
}
