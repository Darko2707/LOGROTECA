'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Route, CheckCircle2, Clock } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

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
  estimated_minutes: number;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
  rationale: string;
}

export default function RoutesPage() {
  const { token } = useAuth();
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [steps, setSteps] = useState<RouteStep[]>([]);

  const loadRoutes = async () => {
    if (!token) return;
    const res = await apiFetch<{ routes: RouteSummary[] }>('/me/routes', { token });
    setRoutes(res.routes);
    if (res.routes.length > 0 && !activeId) {
      selectRoute(res.routes[0].id);
    }
  };

  const selectRoute = async (id: string) => {
    if (!token) return;
    setActiveId(id);
    const res = await apiFetch<{ steps: RouteStep[] }>(`/me/routes/${id}`, { token });
    setSteps(res.steps);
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
    await loadRoutes();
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
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 320px) 1fr', gap: '1.25rem', alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {routes.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => selectRoute(r.id)}
                className="card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: activeId === r.id ? 'var(--accent)' : 'var(--border)',
                }}
              >
                <div style={{ fontWeight: 700 }}>{r.game_title}</div>
                <div className="muted" style={{ fontSize: '0.84rem' }}>{r.title}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <span className="badge badge-success">
                    {r.completed_steps}/{r.total_steps} pasos
                  </span>
                  <span className="badge">
                    <Clock size={11} /> ~{r.estimated_minutes}m
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {steps.map((s) => (
              <div key={s.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                <p className="muted" style={{ fontSize: '0.88rem' }}>{s.description}</p>
                <div style={{ fontSize: '0.82rem', color: '#7dd3fc', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} /> {s.rationale}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
