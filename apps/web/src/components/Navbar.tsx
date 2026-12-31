'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookMarked, Route, ShieldCheck, User, EyeOff, Eye, Layers } from 'lucide-react';
import { useAuth, type SpoilerMode } from '@/lib/auth-context';

export function Navbar() {
  const pathname = usePathname();
  const { user, spoilerMode, setSpoilerMode, logout } = useAuth();
  const [isTauri, setIsTauri] = useState(false);

  useEffect(() => {
    setIsTauri(typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window);
  }, []);

  const handleToggleOverlay = async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('toggle_overlay');
    } catch {
      window.open('/overlay', '_blank', 'width=340,height=420');
    }
  };

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link href="/" className="brand">
          <img
            src="/logo.png"
            alt="Logroteca"
            width={28}
            height={28}
            style={{ borderRadius: 6, objectFit: 'contain' }}
          />
          <span>LOGROTECA</span>
        </Link>

        <nav className="nav-links">
          <Link href="/" className={`nav-link ${pathname === '/' ? 'active' : ''}`}>
            Catálogo
          </Link>
          <Link href="/library" className={`nav-link ${pathname === '/library' ? 'active' : ''}`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <BookMarked size={15} /> Mi Biblioteca
            </span>
          </Link>
          <Link href="/routes" className={`nav-link ${pathname === '/routes' ? 'active' : ''}`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Route size={15} /> Mis Rutas
            </span>
          </Link>
          <Link href="/community" className={`nav-link ${pathname === '/community' ? 'active' : ''}`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <ShieldCheck size={15} /> Comunidad
            </span>
          </Link>
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {isTauri && (
            <button
              type="button"
              className="btn"
              title="Abrir / ocultar Overlay compacto (Ctrl+Shift+L)"
              style={{
                padding: '0.35rem 0.65rem',
                fontSize: '0.82rem',
                borderColor: 'rgba(56, 189, 248, 0.45)',
                color: '#7dd3fc',
              }}
              onClick={handleToggleOverlay}
            >
              <Layers size={14} />
              <span>Modo Overlay</span>
            </button>
          )}
          <label
            title="Preferencia de spoilers"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
          >
            {spoilerMode === 'hide' ? <EyeOff size={15} /> : <Eye size={15} />}
            <select
              className="select"
              style={{ width: 'auto', padding: '0.3rem 0.55rem', fontSize: '0.82rem' }}
              value={spoilerMode}
              onChange={(e) => setSpoilerMode(e.target.value as SpoilerMode)}
            >
              <option value="hide">Ocultar spoilers</option>
              <option value="on_demand">Spoilers bajo demanda</option>
              <option value="show">Mostrar spoilers</option>
            </select>
          </label>

          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Link href="/account" className="btn" style={{ padding: '0.35rem 0.7rem', fontSize: '0.84rem' }}>
                <User size={15} />
                <span>{user.username}</span>
                {user.role === 'moderator' && <span className="badge badge-info">Mod</span>}
              </Link>
              <button
                type="button"
                className="btn"
                style={{ padding: '0.35rem 0.65rem', fontSize: '0.82rem' }}
                onClick={logout}
              >
                Salir
              </button>
            </div>
          ) : (
            <Link href="/account" className="btn btn-primary" style={{ padding: '0.4rem 0.85rem' }}>
              <User size={15} />
              <span>Entrar</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
