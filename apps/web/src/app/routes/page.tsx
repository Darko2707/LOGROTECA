'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Route, CheckCircle2, Clock, Trash2, MapPin } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { ImageLightbox } from '@/components/ImageLightbox';

interface RouteSummary {
  id: string;
  title: string;
  game_title: string;
  objective: string;
  estimated_minutes: number;
  total_steps: number;
  completed_steps: number;
  created_at: string;
}

interface RouteStep {
  id: string;
  step_order: number;
  title: string;
  description: string;
  actionableSteps?: string[];
  imageUrl?: string | null;
  imageCaption?: string | null;
  estimated_minutes: number;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
  rationale: string;
}

function ActionStepsList({ lines }: { lines: string[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0.65rem 0.8rem', background: 'var(--bg-elevated)', borderRadius: 8 }}>
      {lines.map((line, i) => {
        const isMap = line.startsWith('Mapa:');
        return (
          <div
            key={i}
            style={{
              fontSize: '0.87rem',
              color: isMap ? '#7dd3fc' : 'var(--text)',
              fontWeight: isMap ? 600 : 400,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 6,
            }}
          >
            {isMap && <MapPin size={14} style={{ flexShrink: 0, marginTop: 3 }} />}
            <span>{line}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function RoutesPage() {
  const { token } = useAuth();
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [steps, setSteps] = useState<RouteStep[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; caption?: string | null } | null>(null);

  const selectRoute = async (id: string) => {
    if (!token) return;
    setActiveId(id);
    const res = await apiFetch<{ steps: RouteStep[] }>(`/me/routes/${id}`, { token });
    setSteps(res.steps);
  };

  const loadRoutes = async (preferredId?: string | null) => {
    if (!token) return;
    const res = await apiFetch<{ routes: RouteSummary[] }>('/me/routes', { token });
    setRoutes(res.routes);

    const targetId = preferredId !== undefined ? preferredId : activeId;
    if (targetId && res.routes.some((r) => r.id === targetId)) {
      await selectRoute(targetId);
    } else if (res.routes.length > 0) {
      await selectRoute(res.routes[0].id);
    } else {
      setActiveId(null);
      setSteps([]);
    }
  };

  useEffect(() => {
    loadRoutes().catch(() => {});
  }, [token]);

  const updateStepStatus = async (stepId: string, status: RouteStep['status']) => {
    if (!token || !activeId) return;
    await apiFetch(`/me/routes/${activeId}/steps/${stepId}`, {
      method: 'PATCH',
      token,
      body: { status },
    });
    await selectRoute(activeId);
    await loadRoutes(activeId);
  };

  const handleDeleteRoute = async (routeId: string, title: string) => {
    if (!token) return;
    const confirmed = window.confirm(`¿Eliminar la ruta "${title}"? Esta acción no se puede deshacer.`);
    if (!confirmed) return;

    setDeletingId(routeId);
    try {
      await apiFetch(`/routes/${routeId}`, { method: 'DELETE', token });
      const remaining = routes.filter((r) => r.id !== routeId);
      setRoutes(remaining);
      if (activeId === routeId) {
        if (remaining.length > 0) {
          await selectRoute(remaining[0].id);
        } else {
          setActiveId(null);
          setSteps([]);
        }
      }
    } finally {
      setDeletingId(null);
    }
  };

  if (!token) {
    return (
      <div className="card">
        <h1 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: 8 }}>Mis Rutas</h1>
        <p className="muted" style={{ marginBottom: 12 }}>
          Inicia sesión para guardar rutas personalizadas y seguir tu avance paso a paso.
        </p>
        <Link href="/account" className="btn btn-primary">
          Ir a Iniciar Sesión
        </Link>
      </div>
    );
  }

  const activeRoute = routes.find((r) => r.id === activeId) ?? null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Route size={24} color="var(--accent)" />
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>Mis Rutas Guardadas</h1>
      </div>

      {routes.length === 0 ? (
        <div className="card">
          <p className="muted">
            No tienes rutas guardadas todavía. Entra a cualquier juego del catálogo y usa la pestaña &quot;Motor de Rutas&quot;.
          </p>
        </div>
      ) : (
        <div className="split-routes">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {routes.map((r) => (
              <div
                key={r.id}
                onClick={() => selectRoute(r.id)}
                className="card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: activeId === r.id ? 'var(--accent)' : 'var(--border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{r.game_title}</div>
                    <div className="muted" style={{ fontSize: '0.84rem' }}>{r.title}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger"
                    title="Eliminar ruta"
                    disabled={deletingId === r.id}
                    style={{ padding: '0.3rem 0.5rem', fontSize: '0.78rem' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteRoute(r.id, r.title);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                  <span className="badge badge-success">
                    {r.completed_steps}/{r.total_steps} pasos
                  </span>
                  <span className="badge">
                    <Clock size={11} /> ~{r.estimated_minutes}m
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {activeRoute && (
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{activeRoute.game_title}</h2>
                  <p className="muted" style={{ fontSize: '0.85rem' }}>
                    {activeRoute.title} · {activeRoute.completed_steps}/{activeRoute.total_steps} pasos completados (~{activeRoute.estimated_minutes} min)
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={deletingId === activeRoute.id}
                  onClick={() => handleDeleteRoute(activeRoute.id, activeRoute.title)}
                >
                  <Trash2 size={14} />
                  {deletingId === activeRoute.id ? 'Eliminando...' : 'Eliminar ruta'}
                </button>
              </div>
            )}

            {steps.map((s) => (
              <div key={s.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="badge badge-info">Paso {s.step_order}</span>
                    <strong>{s.title}</strong>
                  </div>
                  <select
                    className="select"
                    style={{ width: 'auto', padding: '0.35rem 0.6rem', fontSize: '0.84rem' }}
                    value={s.status}
                    onChange={(e) => updateStepStatus(s.id, e.target.value as RouteStep['status'])}
                  >
                    <option value="pending">Pendiente</option>
                    <option value="in_progress">En progreso</option>
                    <option value="completed">Completado</option>
                    <option value="skipped">Omitido</option>
                  </select>
                </div>

                <ActionStepsList
                  lines={
                    s.actionableSteps && s.actionableSteps.length > 0
                      ? s.actionableSteps
                      : s.description
                          .split('\n')
                          .map((l) => l.trim())
                          .filter(Boolean)
                  }
                />

                {s.imageUrl && (
                  <figure style={{ marginTop: 4 }}>
                    <img
                      src={s.imageUrl}
                      alt={s.imageCaption ?? s.title}
                      onClick={() => setLightbox({ src: s.imageUrl!, caption: s.imageCaption })}
                      style={{
                        maxWidth: 240,
                        maxHeight: 150,
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        objectFit: 'cover',
                        cursor: 'zoom-in',
                      }}
                    />
                    {s.imageCaption && (
                      <figcaption className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                        {s.imageCaption}
                      </figcaption>
                    )}
                  </figure>
                )}

                <div style={{ fontSize: '0.82rem', color: '#7dd3fc', display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                  <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{s.rationale}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ImageLightbox
        src={lightbox?.src ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
