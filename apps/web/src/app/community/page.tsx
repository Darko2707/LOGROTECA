'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Check, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface Contribution {
  id: string;
  guide_title: string;
  author_name: string;
  contribution_type: string;
  proposed_content: string;
  status: string;
  submitted_at: string;
}

export default function CommunityPage() {
  const { user, token } = useAuth();
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    if (!token) return;
    apiFetch<{ contributions: Contribution[] }>('/contributions', { token })
      .then((res) => setContributions(res.contributions))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [token]);

  const moderate = async (id: string, action: 'approve' | 'reject') => {
    if (!token) return;
    const reason = window.prompt(
      action === 'approve' ? 'Motivo de aprobación:' : 'Motivo de rechazo:'
    );
    if (!reason?.trim()) return;
    await apiFetch(`/contributions/${id}/moderate`, {
      method: 'POST',
      token,
      body: { action, reason },
    });
    setMsg(`Aportación ${action === 'approve' ? 'aprobada y versionada' : 'rechazada'}.`);
    load();
  };

  if (!token) {
    return (
      <div className="card">
        <h1 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: 8 }}>Comunidad y Moderación</h1>
        <p className="muted" style={{ marginBottom: 12 }}>
          Inicia sesión para consultar el estado de tus aportaciones o moderar contenido pendiente.
        </p>
        <Link href="/account" className="btn btn-primary">
          Ir a Iniciar Sesión
        </Link>
      </div>
    );
  }

  const isMod = user?.role === 'moderator' || user?.role === 'admin';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ShieldCheck size={24} color="var(--accent)" />
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>
            {isMod ? 'Panel de Moderación Comunitaria' : 'Mis Aportaciones'}
          </h1>
        </div>
        <span className="badge badge-info">Rol: {user?.role}</span>
      </div>

      {msg && <div className="card" style={{ borderColor: 'var(--accent)' }}>{msg}</div>}

      {contributions.length === 0 ? (
        <div className="card">
          <p className="muted">No hay aportaciones registradas.</p>
        </div>
      ) : (
        <div className="grid" style={{ gap: '0.85rem' }}>
          {contributions.map((c) => (
            <div key={c.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong>{c.guide_title}</strong>
                  <span className="muted" style={{ fontSize: '0.84rem', marginLeft: 8 }}>
                    por {c.author_name} · Tipo: {c.contribution_type}
                  </span>
                </div>
                <span
                  className={`badge ${
                    c.status === 'approved'
                      ? 'badge-success'
                      : c.status === 'rejected'
                      ? 'badge-danger'
                      : 'badge-warn'
                  }`}
                >
                  {c.status}
                </span>
              </div>
              <pre
                style={{
                  background: 'var(--bg-elevated)',
                  padding: '0.7rem',
                  borderRadius: 8,
                  fontSize: '0.82rem',
                  overflowX: 'auto',
                  color: 'var(--text-muted)',
                }}
              >
                {c.proposed_content}
              </pre>
              {isMod && c.status === 'pending' && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-success" onClick={() => moderate(c.id, 'approve')}>
                    <Check size={15} /> Aprobar y publicar versión
                  </button>
                  <button type="button" className="btn btn-danger" onClick={() => moderate(c.id, 'reject')}>
                    <X size={15} /> Rechazar
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
