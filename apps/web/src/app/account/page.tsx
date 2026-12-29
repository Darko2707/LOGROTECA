'use client';

import { useEffect, useState } from 'react';
import { User, Link2, RefreshCw, Unlink } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function AccountPage() {
  const { user, token, loginWithToken, logout } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [steamIdInput, setSteamIdInput] = useState('');
  const [steamInfo, setSteamInfo] = useState<{ steam_id: string; last_sync_at: string | null } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadMe = async () => {
    if (!token) return;
    const res = await apiFetch<{ steamAccount: typeof steamInfo }>('/me', { token });
    setSteamInfo(res.steamAccount);
  };

  useEffect(() => {
    loadMe().catch(() => {});
  }, [token]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload = mode === 'login' ? { email, password } : { username, email, password };
      const res = await apiFetch<{ token: string; user: NonNullable<typeof user> }>(endpoint, {
        method: 'POST',
        body: payload,
      });
      loginWithToken(res.token, res.user);
      setMsg(`Bienvenido a Logroteca, ${res.user.username}.`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error de autenticación');
    }
  };

  const quickLogin = async (demoEmail: string, demoPassword: string) => {
    setErr(null);
    const res = await apiFetch<{ token: string; user: NonNullable<typeof user> }>('/auth/login', {
      method: 'POST',
      body: { email: demoEmail, password: demoPassword },
    });
    loginWithToken(res.token, res.user);
  };

  const handleLinkSteam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/me/steam/link', { method: 'POST', token, body: { steamId: steamIdInput } });
      setMsg('SteamID vinculado de forma segura.');
      await loadMe();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error vinculando Steam');
    }
  };

  const handleSyncSteam = async () => {
    if (!token) return;
    const res = await apiFetch<{ note: string; importedCount: number }>('/me/steam/sync', {
      method: 'POST',
      token,
      body: {},
    });
    setMsg(`${res.note} (Importados: ${res.importedCount})`);
    await loadMe();
  };

  const handleUnlinkSteam = async () => {
    if (!token) return;
    const res = await apiFetch<{ message: string }>('/me/steam', { method: 'DELETE', token });
    setSteamInfo(null);
    setMsg(res.message);
  };

  return (
    <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {err && <div className="card" style={{ borderColor: 'var(--danger)', color: '#fca5a5' }}>{err}</div>}
      {msg && <div className="card" style={{ borderColor: 'var(--accent)' }}>{msg}</div>}

      {!user ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 800 }}>
              {mode === 'login' ? 'Iniciar sesión en Logroteca' : 'Crear cuenta en Logroteca'}
            </h1>
            <button
              type="button"
              className="btn"
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            >
              {mode === 'login' ? 'Crear cuenta' : 'Ya tengo cuenta'}
            </button>
          </div>

          <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {mode === 'register' && (
              <input
                className="input"
                placeholder="Nombre de usuario"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            )}
            <input
              className="input"
              type="email"
              placeholder="Correo electrónico"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              className="input"
              type="password"
              placeholder="Contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="submit" className="btn btn-primary">
              <User size={16} /> {mode === 'login' ? 'Entrar' : 'Registrarme'}
            </button>
          </form>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
            <p className="muted" style={{ fontSize: '0.84rem', marginBottom: 8 }}>
              Cuentas de demostración rápida:
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                onClick={() => quickLogin('jugador@logroteca.dev', 'Logroteca2026!')}
              >
                Jugador Demo
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => quickLogin('colaborador@logroteca.dev', 'Colaborador2026!')}
              >
                Colaborador Demo
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => quickLogin('moderador@logroteca.dev', 'Moderador2026!')}
              >
                Moderador Demo
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h1 style={{ fontSize: '1.35rem', fontWeight: 800 }}>{user.username}</h1>
              <p className="muted" style={{ fontSize: '0.88rem' }}>
                {user.email} · Rol: {user.role}
              </p>
            </div>
            <button type="button" className="btn" onClick={logout}>
              Cerrar sesión
            </button>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Vinculación opcional con Steam</h2>
            <p className="muted" style={{ fontSize: '0.86rem' }}>
              Logroteca nunca solicita ni almacena tu contraseña de Steam. Puedes usar solo el seguimiento manual o
              vincular tu SteamID64 (17 dígitos).
            </p>

            {steamInfo ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div className="badge badge-success" style={{ alignSelf: 'flex-start' }}>
                  SteamID vinculado: {steamInfo.steam_id}
                </div>
                <div className="muted" style={{ fontSize: '0.84rem' }}>
                  Última sincronización: {steamInfo.last_sync_at ?? 'Pendiente'}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-primary" onClick={handleSyncSteam}>
                    <RefreshCw size={15} /> Sincronizar ahora
                  </button>
                  <button type="button" className="btn btn-danger" onClick={handleUnlinkSteam}>
                    <Unlink size={15} /> Desvincular Steam
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleLinkSteam} style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="SteamID64 (ej. 76561198000000000)"
                  value={steamIdInput}
                  onChange={(e) => setSteamIdInput(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">
                  <Link2 size={15} /> Vincular
                </button>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  );
}
