'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Trophy, BookOpen, ArrowRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface GameSummary {
  id: string;
  steam_app_id: number;
  title: string;
  description: string;
  cover_url: string;
  release_date: string;
  platform: string;
  achievement_count: number;
  guide_count: number;
}

export default function CatalogPage() {
  const [query, setQuery] = useState('');
  const [games, setGames] = useState<GameSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      apiFetch<{ games: GameSummary[] }>(`/games${query ? `?q=${encodeURIComponent(query)}` : ''}`)
        .then((res) => {
          if (active) {
            setGames(res.games);
            setError(null);
          }
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Error cargando catálogo');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
      <section
        className="card"
        style={{
          background: 'linear-gradient(135deg, #171f33 0%, #0f172a 100%)',
          padding: '2rem',
        }}
      >
        <div style={{ maxWidth: 740 }}>
          <span className="badge badge-info" style={{ marginBottom: '0.75rem' }}>
            MVP · Steam + Seguimiento Manual
          </span>
          <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.5rem' }}>
            Completa tus juegos al 100% sin perder logros
          </h1>
          <p className="muted" style={{ marginBottom: '1.25rem' }}>
            Logroteca centraliza logros, guías estructuradas por actividades, advertencias de puntos de no retorno,
            control de spoilers y un motor de rutas personalizado. Funciona con Steam o 100% manual.
          </p>

          <div style={{ position: 'relative', maxWidth: 460 }}>
            <Search
              size={18}
              style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
            />
            <input
              className="input"
              style={{ paddingLeft: '2.4rem' }}
              placeholder="Buscar juego por título o Steam AppID (ej. Fallout, 883710)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
      </section>

      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Catálogo piloto disponible</h2>
          <span className="muted" style={{ fontSize: '0.88rem' }}>
            {games.length} título(s)
          </span>
        </div>

        {error && (
          <div className="card" style={{ borderColor: 'var(--danger)', color: '#fca5a5' }}>
            {error} — Asegúrate de que la API esté corriendo en el puerto 4000.
          </div>
        )}

        {loading ? (
          <p className="muted">Cargando catálogo...</p>
        ) : games.length === 0 ? (
          <div className="card">
            <p className="muted">No se encontraron juegos que coincidan con "{query}".</p>
          </div>
        ) : (
          <div className="grid grid-2">
            {games.map((game) => (
              <Link
                key={game.id}
                href={`/games/${game.id}`}
                className="card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.85rem',
                  padding: 0,
                  overflow: 'hidden',
                  transition: 'transform 0.15s, border-color 0.15s',
                }}
              >
                <img
                  src={game.cover_url}
                  alt={game.title}
                  style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }}
                />
                <div style={{ padding: '0 1.15rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.6rem', flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <h3 style={{ fontSize: '1.08rem', fontWeight: 700 }}>{game.title}</h3>
                    <span className="badge">App {game.steam_app_id}</span>
                  </div>
                  <p className="muted" style={{ fontSize: '0.87rem', flex: 1 }}>
                    {game.description}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <span className="badge badge-info">
                        <Trophy size={12} /> {game.achievement_count} logros
                      </span>
                      <span className="badge badge-success">
                        <BookOpen size={12} /> {game.guide_count} guía(s)
                      </span>
                    </div>
                    <span style={{ color: 'var(--accent)', fontSize: '0.85rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Ver ficha <ArrowRight size={14} />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
