import React, { useState } from 'react';
import { api } from './api.js';

export default function Login({ expired, onDone }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api.login({ username, password }); await onDone(); }
    catch (err) { setError(err.message); setPassword(''); }
    finally { setBusy(false); }
  };

  return (
    <form className="card login" onSubmit={submit}>
      <h1>Household Budget</h1>
      <p className="muted">{expired ? 'The app was restarted. Log in again to continue.' : 'Log in to open your budget.'}</p>
      <label>Username
        <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label>Password
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <div className="banner error" role="alert">{error}</div>}
      <button className="primary" disabled={busy || !username.trim() || !password}>Log in</button>
    </form>
  );
}
