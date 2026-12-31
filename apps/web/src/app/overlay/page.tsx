'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, EyeOff, MapPin, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface RouteSummary {
  id: string;
  game_id: string;
  title: string;
  game_title: string;
  total_steps: number;
  completed_steps: number;
}

interface PendingAchievement {
  id: string;
  title: string;
  iconUrl?: string;
}

interface RouteStep {
  id: string;
  step_order: number;
  title: string;
  description: string;
  actionableSteps?: string[];
  pendingAchievements?: PendingAchievement[];
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
}

export default function OverlayPage() {
  const { token, loading } = useAuth();
  const [route, setRoute] = useState<RouteSummary | null>(null);
  const [steps, setSteps] = useState<RouteStep[]>([]);
  const [opacity, setOpacity] = useState(0.86);
  const [syncing, setSyncing] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [unlockedToast, setUnlockedToast] = useState<PendingAchievement[]>([]);

  const loadActiveRoute = useCallback(async () => {
    const activeToken =
      token ?? (typeof window !== 'undefined' ? localStorage.getItem('logroteca_token') : null);
    if (!activeToken) return;
    const listRes = await apiFetch<{ routes: RouteSummary[] }>('/me/routes', { token: activeToken });
    if (listRes.routes.length === 0) {
      setRoute(null);
      setSteps([]);
      return;
    }
    const latest = listRes.routes[0];
    setRoute(latest);
    const detailRes = await apiFetch<{ steps: RouteStep[] }>(`/me/routes/${latest.id}`, {
      token: activeToken,
    });
    setSteps(detailRes.steps);
  }, [token]);

  useEffect(() => {
    loadActiveRoute().catch(() => {});
  }, [loadActiveRoute]);

  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        loadActiveRoute().catch(() => {});
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [loadActiveRoute]);

  const handleQuickSync = useCallback(
    async (silentIfZero = false) => {
      const activeToken =
        token ?? (typeof window !== 'undefined' ? localStorage.getItem('logroteca_token') : null);
      if (!activeToken || syncing) return;
      setSyncing(true);
      if (!silentIfZero) setNotice(null);
      try {
        const res = await apiFetch<{
          importedCount: number;
          importedAchievements?: PendingAchievement[];
        }>('/me/steam/sync', {
          method: 'POST',
          token: activeToken,
          body: route ? { gameId: route.game_id } : {},
        });
        if (res.importedAchievements && res.importedAchievements.length > 0) {
          setUnlockedToast(res.importedAchievements);
          setNotice(`¡+${res.importedCount} logro(s) desbloqueado(s)!`);
        } else if (!silentIfZero) {
          setNotice('Steam al día (sin nuevos logros).');
        }
        await loadActiveRoute();
      } catch (err) {
        if (!silentIfZero) {
          setNotice(err instanceof Error ? err.message : 'Error al sincronizar Steam');
        }
      } finally {
        setSyncing(false);
      }
    },
    [token, syncing, route, loadActiveRoute]
  );

  // Auto-sync cada 45s mientras el overlay está activo para detectar logros recién hechos
  useEffect(() => {
    if (!autoSync || !route) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        handleQuickSync(true);
      }
    }, 45000);
    return () => clearInterval(interval);
  }, [autoSync, route, handleQuickSync]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    let unlistenSync: (() => void) | undefined;
    let unlistenRefresh: (() => void) | undefined;
    import('@tauri-apps/api/event')
      .then(async ({ listen }) => {
        unlistenSync = await listen('logroteca:quick-sync', () => {
          handleQuickSync(false);
        });
        unlistenRefresh = await listen('logroteca:overlay-refresh', () => {
          loadActiveRoute().catch(() => {});
        });
      })
      .catch(() => {});
    return () => {
      if (unlistenSync) unlistenSync();
      if (unlistenRefresh) unlistenRefresh();
    };
  }, [handleQuickSync, loadActiveRoute]);

  const handleHide = async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().hide();
    } catch {
      window.close();
    }
  };

  const currentStep =
    steps.find((s) => s.status === 'in_progress') ??
    steps.find((s) => s.status === 'pending') ??
    null;

  const handleCompleteCurrent = async () => {
    const activeToken =
      token ?? (typeof window !== 'undefined' ? localStorage.getItem('logroteca_token') : null);
    if (!activeToken || !route || !currentStep || completing) return;
    setCompleting(true);
    try {
      await apiFetch(`/me/routes/${route.id}/steps/${currentStep.id}`, {
        method: 'PATCH',
        token: activeToken,
        body: { status: 'completed' },
      });
      await loadActiveRoute();
    } finally {
      setCompleting(false);
    }
  };

  const lines = currentStep
    ? currentStep.actionableSteps && currentStep.actionableSteps.length > 0
      ? currentStep.actionableSteps
      : currentStep.description
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
    : [];

  const mapLine = lines.find((l) => l.startsWith('Mapa:')) ?? null;
  const actionLines = lines.filter((l) => !l.startsWith('Mapa:'));
  const stepAchievements = currentStep?.pendingAchievements ?? [];

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        background: `rgba(2, 6, 23, ${opacity})`,
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        borderRadius: 12,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        color: '#eef2ff',
      }}
    >
      {/* Barra superior arrastrable */}
      <div
        data-tauri-drag-region
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.55rem 0.75rem',
          borderBottom: '1px solid rgba(56, 189, 248, 0.2)',
          cursor: 'grab',
          userSelect: 'none',
        }}
      >
        <div data-tauri-drag-region style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <img src="/logo.png" alt="Logroteca" width={18} height={18} style={{ borderRadius: 4 }} />
          <span style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: '#38bdf8' }}>
            LOGROTECA HUD
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            title="Sincronizar automáticamente cada 45s"
            onClick={() => setAutoSync((v) => !v)}
            style={{
              background: autoSync ? 'rgba(34, 197, 94, 0.16)' : 'rgba(148, 163, 184, 0.1)',
              border: `1px solid ${autoSync ? 'rgba(34, 197, 94, 0.45)' : 'rgba(148, 163, 184, 0.25)'}`,
              color: autoSync ? '#86efac' : '#94a3b8',
              borderRadius: 6,
              padding: '0.18rem 0.45rem',
              cursor: 'pointer',
              fontSize: '0.68rem',
              fontWeight: 700,
            }}
          >
            Auto
          </button>
          <button
            type="button"
            title="Sincronizar Steam (Ctrl+Shift+S)"
            onClick={() => handleQuickSync(false)}
            disabled={syncing || !token}
            style={{
              background: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              color: '#7dd3fc',
              borderRadius: 6,
              padding: '0.25rem 0.45rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: '0.72rem',
            }}
          >
            <RefreshCw size={12} />
          </button>
          <button
            type="button"
            title="Ocultar Overlay (Ctrl+Shift+L)"
            onClick={handleHide}
            style={{
              background: 'rgba(148, 163, 184, 0.12)',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              color: '#cbd5e1',
              borderRadius: 6,
              padding: '0.25rem 0.45rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            <EyeOff size={12} />
          </button>
        </div>
      </div>

      {/* Contenido principal */}
      <div style={{ flex: 1, padding: '0.75rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        {unlockedToast.length > 0 && (
          <div
            style={{
              background: 'rgba(34, 197, 94, 0.16)',
              border: '1px solid rgba(34, 197, 94, 0.45)',
              borderRadius: 8,
              padding: '0.5rem 0.65rem',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#86efac', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Trophy size={13} /> ¡Logros desbloqueados!
              </span>
              <button
                type="button"
                onClick={() => setUnlockedToast([])}
                style={{ background: 'none', border: 'none', color: '#86efac', cursor: 'pointer', fontSize: '0.72rem' }}
              >
                OK
              </button>
            </div>
            {unlockedToast.slice(0, 4).map((ach) => (
              <div key={ach.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem' }}>
                {ach.iconUrl && (
                  <img src={ach.iconUrl} alt={ach.title} width={20} height={20} style={{ borderRadius: 4 }} />
                )}
                <span>{ach.title}</span>
              </div>
            ))}
          </div>
        )}

        {notice && unlockedToast.length === 0 && (
          <div style={{ fontSize: '0.74rem', color: '#7dd3fc', background: 'rgba(56, 189, 248, 0.1)', padding: '0.35rem 0.55rem', borderRadius: 6 }}>
            {notice}
          </div>
        )}

        {loading ? (
          <p style={{ fontSize: '0.82rem', color: '#94a3b8' }}>Cargando ruta...</p>
        ) : !token ? (
          <p style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
            Inicia sesión en la ventana principal para ver tu ruta activa en el overlay.
          </p>
        ) : !route ? (
          <p style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
            No tienes rutas guardadas. Genera una en el Motor de Rutas.
          </p>
        ) : !currentStep ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>{route.game_title}</div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#86efac', fontSize: '0.82rem' }}>
              <Sparkles size={15} /> ¡Ruta completada al 100%!
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#94a3b8' }}>
                {route.game_title}
              </span>
              <span style={{ fontSize: '0.72rem', color: '#7dd3fc', fontWeight: 600 }}>
                Paso {currentStep.step_order} ({route.completed_steps}/{route.total_steps})
              </span>
            </div>

            <div style={{ fontSize: '0.92rem', fontWeight: 700, lineHeight: 1.3 }}>
              {currentStep.title}
            </div>

            {stepAchievements.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {stepAchievements.slice(0, 3).map((ach) => (
                  <span
                    key={ach.id}
                    style={{
                      fontSize: '0.68rem',
                      padding: '0.15rem 0.45rem',
                      borderRadius: 999,
                      background: 'rgba(56, 189, 248, 0.12)',
                      border: '1px solid rgba(56, 189, 248, 0.28)',
                      color: '#bae6fd',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Trophy size={10} /> {ach.title}
                  </span>
                ))}
                {stepAchievements.length > 3 && (
                  <span style={{ fontSize: '0.68rem', color: '#94a3b8', padding: '0.15rem 0.25rem' }}>
                    +{stepAchievements.length - 3} más
                  </span>
                )}
              </div>
            )}

            {mapLine && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 6,
                  fontSize: '0.78rem',
                  color: '#7dd3fc',
                  background: 'rgba(56, 189, 248, 0.1)',
                  padding: '0.45rem 0.55rem',
                  borderRadius: 6,
                }}
              >
                <MapPin size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{mapLine}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {actionLines.map((line, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: '0.79rem',
                    lineHeight: 1.4,
                    padding: '0.4rem 0.55rem',
                    borderRadius: 6,
                    background: 'rgba(15, 23, 42, 0.7)',
                    border: '1px solid rgba(51, 65, 85, 0.6)',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Pie con acción rápida y control de opacidad */}
      <div
        style={{
          padding: '0.55rem 0.75rem',
          borderTop: '1px solid rgba(56, 189, 248, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', color: '#94a3b8' }}>
          <span>Opacidad</span>
          <input
            type="range"
            min={0.45}
            max={0.98}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            style={{ width: 68 }}
          />
        </label>

        {currentStep && (
          <button
            type="button"
            disabled={completing}
            onClick={handleCompleteCurrent}
            style={{
              background: '#0284c7',
              border: '1px solid #38bdf8',
              color: '#fff',
              borderRadius: 6,
              padding: '0.35rem 0.65rem',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Check size={13} />
            {completing ? 'Guardando...' : 'Completar paso'}
          </button>
        )}
      </div>
    </div>
  );
}
