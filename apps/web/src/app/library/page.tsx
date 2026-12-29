'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookMarked, Trash2, ArrowRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface LibraryGame {
  id: string;
  game_id: string;
  title: string;
  steam_app_id: number;
  cover_url: string;
  status: string;
  total_achievements: number;
  unlocked_achievements: number;
}

export default function LibraryPage() {
  const { token } = useAuth();
  const [items, setItems] = useState<LibraryGame[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch<{ library: LibraryGame[] }>('/me/library', { token })
      .then((res) => setItems(res.library))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [token]);

  const removeGame = async (gameId: string) => {
    if (!token) return;
    await apiFetch(`/me/library/${gameId}`, { method: 'DELETE', token });
    load();
  };

  if (!token) {
    return (
      <div className="card">
        <h1 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: 8 }}>Mi Biblioteca</h1>
        <p className="muted" style={{ marginBottom: 12 }}>
          Inicia sesión para gestionar tus juegos y tu progreso personal de logros.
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
        <BookMarked size={24} color="var(--accent)" />
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>Mi Biblioteca Personal</h1>
      </div>

      {loading ? (
        <p className="muted">Cargando biblioteca...</p>
      ) : items.length === 0 ? (
        <div className="card">
          <p className="muted">Aún no has añadido juegos. Explora el catálogo para comenzar.</p>
        </div>
      ) : (
        <div className="grid grid-2">
          {items.map((item) => {
            const pct =
              item.total_achievements > 0
                ? Math.round((item.unlocked_achievements / item.total_achievements) * 100)
                : 0;
            return (
              <div key={item.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <img
                  src={item.cover_url}
                  alt={item.title}
                  style={{ width: '100%', height: 130, objectFit: 'cover', borderRadius: 8 }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h2 style={{ fontSize: '1.08rem', fontWeight: 700 }}>{item.title}</h2>
                  <span className="badge badge-info">{item.status}</span>
                </div>
                <div style={{ fontSize: '0.85rem' }} className="muted">
                  Progreso: {item.unlocked_achievements}/{item.total_achievements} logros ({pct}%)
                </div>
                <div style={{ height: 8, background: 'var(--bg-elevated)', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: 'var(--success)' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                  <Link href={`/games/${item.game_id}`} className="btn btn-primary" style={{ padding: '0.4rem 0.75rem' }}>
                    Abrir ficha <ArrowRight size={14} />
                  </Link>
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: '0.4rem 0.65rem' }}
                    onClick={() => removeGame(item.game_id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
