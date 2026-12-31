'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookMarked,
  Download,
  Eye,
  EyeOff,
  Layers,
  Monitor,
  Route,
  ShieldCheck,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import { useAuth, type SpoilerMode } from '@/lib/auth-context';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DESKTOP_DOWNLOAD_URL = process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL ?? '';
const ANDROID_DOWNLOAD_URL = process.env.NEXT_PUBLIC_ANDROID_DOWNLOAD_URL ?? '';

export function Navbar() {
  const pathname = usePathname();
  const { user, spoilerMode, setSpoilerMode, logout } = useAuth();
  const [isTauri, setIsTauri] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [pwaNotice, setPwaNotice] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsTauri('__TAURI_INTERNALS__' in window);
    const standaloneMatch =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    setIsStandalone(Boolean(standaloneMatch));

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleToggleOverlay = async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('toggle_overlay');
    } catch {
      window.open('/overlay', '_blank', 'width=340,height=420');
    }
  };

  const handleInstallPwa = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setPwaNotice('Logroteca se está instalando en tu dispositivo.');
      setDeferredPrompt(null);
    }
  };

  return (
    <>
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

            {!isTauri && !isStandalone && (
              <button
                type="button"
                className="btn"
                style={{ padding: '0.35rem 0.65rem', fontSize: '0.82rem' }}
                onClick={() => setDownloadOpen(true)}
              >
                <Download size={14} />
                <span>Descargar app</span>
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

      {downloadOpen && (
        <div
          onClick={() => setDownloadOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            background: 'rgba(2, 6, 23, 0.78)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="card"
            style={{
              width: '100%',
              maxWidth: 460,
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              borderColor: 'rgba(56, 189, 248, 0.4)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Descargar Logroteca</h2>
              <button
                type="button"
                className="btn"
                style={{ padding: '0.3rem 0.5rem' }}
                onClick={() => setDownloadOpen(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="card" style={{ background: 'var(--bg-elevated)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <Monitor size={18} color="var(--accent)" />
                <span>Windows (Escritorio + Overlay HUD)</span>
              </div>
              <p className="muted" style={{ fontSize: '0.84rem' }}>
                Incluye el overlay flotante sobre el juego (Ctrl+Shift+L) y sincronización rápida (Ctrl+Shift+S).
              </p>
              {DESKTOP_DOWNLOAD_URL ? (
                <a
                  href={DESKTOP_DOWNLOAD_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-primary"
                  style={{ alignSelf: 'flex-start' }}
                >
                  <Download size={15} /> Descargar instalador (.exe)
                </a>
              ) : (
                <p className="muted" style={{ fontSize: '0.82rem' }}>
                  Descarga el archivo <code>Logroteca_0.1.0_x64-setup.exe</code> desde la sección de Releases del repositorio.
                </p>
              )}
            </div>

            <div className="card" style={{ background: 'var(--bg-elevated)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <Smartphone size={18} color="var(--accent)" />
                <span>Celular (Android / iPhone)</span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {ANDROID_DOWNLOAD_URL && (
                  <a
                    href={ANDROID_DOWNLOAD_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary"
                  >
                    <Download size={15} /> Descargar APK (Android)
                  </a>
                )}
                {deferredPrompt && (
                  <button type="button" className="btn btn-success" onClick={handleInstallPwa}>
                    <Download size={15} /> Instalar App (PWA)
                  </button>
                )}
              </div>
              {pwaNotice && (
                <p style={{ fontSize: '0.82rem', color: '#86efac' }}>{pwaNotice}</p>
              )}
              {!deferredPrompt && (
                <p className="muted" style={{ fontSize: '0.82rem' }}>
                  En iPhone (Safari) o Android sin aviso automático: toca <strong>Compartir</strong> (o el menú del navegador) → <strong>Agregar a pantalla de inicio</strong>.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
