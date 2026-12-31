'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Circle,
  Eye,
  Flag,
  ImagePlus,
  Link2,
  MapPin,
  MessageSquarePlus,
  RefreshCw,
  Route,
  Sliders,
  StickyNote,
  Trophy,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { ImageLightbox } from './ImageLightbox';

interface Achievement {
  id: string;
  api_name: string;
  title: string;
  description: string;
  icon_url?: string;
  hidden: number;
  userStatus: 'locked' | 'unlocked';
  source: 'manual' | 'steam';
}

interface ActivityWarning {
  id: string;
  warning_type: string;
  severity: string;
  description: string;
  consequence?: string;
  source_title?: string;
  source_url?: string;
}

interface Activity {
  id: string;
  title: string;
  description: string;
  sequence_hint: number;
  estimated_minutes: number;
  spoiler_level: 'none' | 'mild' | 'major';
  activity_type: string;
  imageUrl?: string | null;
  imageCaption?: string | null;
  achievements: Array<{ id: string; title: string }>;
  warnings: ActivityWarning[];
}

interface GuideDetail {
  guide: { id: string; title: string; language: string; game_version: string; creator_name: string };
  version: { id: string; version_number: number; change_summary: string; published_at: string };
  sources: Array<{ id: string; source_title: string; url: string; author_name: string; verified_at: string }>;
  activities: Activity[];
}

interface GeneratedRoute {
  ok: boolean;
  savedRouteId: string | null;
  steps: Array<{
    stepOrder: number;
    activity: { id: string; title: string; description: string; estimatedMinutes: number; spoilerLevel: string };
    rationale: string;
    actionableSteps?: string[];
    imageUrl?: string | null;
    imageCaption?: string | null;
    warnings: Array<{ id: string; warningType: string; description: string; consequence?: string }>;
    stepCost: number;
  }>;
  cost: {
    totalMinutes: number;
    extraPlaythroughs: number;
    spoilerExposureScore: number;
    totalCost: number;
  };
  tradeoffs: string[];
}

const SPOILER_LABELS: Record<'none' | 'mild' | 'major', string> = {
  none: 'Sin spoilers',
  mild: 'Spoilers leves',
  major: 'Spoilers mayores',
};

const SEVERITY_LABELS: Record<string, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  critical: 'Crítica',
};

function getPriorityLabel(value: number, max: number): string {
  if (value <= 0) return 'Ninguna';
  const ratio = value / max;
  if (ratio <= 0.34) return 'Baja';
  if (ratio <= 0.67) return 'Media';
  return 'Alta';
}

export default function GameDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, spoilerMode } = useAuth();

  const [tab, setTab] = useState<'achievements' | 'guide' | 'route' | 'notes' | 'contribute'>('achievements');
  const [data, setData] = useState<{
    game: { id: string; title: string; description: string; cover_url: string; steam_app_id: number; platform: string };
    dlcs: Array<{ id: string; title: string; is_required: number }>;
    achievements: Achievement[];
    guides: Array<{ id: string; title: string }>;
    library: { inLibrary: boolean; status: string | null };
    steamAccount?: { steamId: string; lastSyncAt: string | null } | null;
  } | null>(null);
  const [guideDetail, setGuideDetail] = useState<GuideDetail | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const [syncingSteam, setSyncingSteam] = useState(false);
  const [syncResult, setSyncResult] = useState<{
    importedCount: number;
    lastSyncAt: string;
    discrepancies: string[];
    note: string;
  } | null>(null);

  // Pesos del optimizador
  const [weights, setWeights] = useState({ time: 1, playthroughs: 30, repetition: 10, spoilers: 20, difficulty: 5 });
  const [routeResult, setRouteResult] = useState<GeneratedRoute | null>(null);
  const [generating, setGenerating] = useState(false);

  // Notas y aportes
  const [notes, setNotes] = useState<Array<{ id: string; content: string; created_at: string }>>([]);
  const [noteInput, setNoteInput] = useState('');
  const [contribType, setContribType] = useState<'correction' | 'warning' | 'source'>('correction');
  const [contribText, setContribText] = useState('');
  const [contribFile, setContribFile] = useState<File | null>(null);
  const [submittingContrib, setSubmittingContrib] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; caption?: string | null } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadGame = useCallback(async () => {
    const res = await apiFetch<typeof data>(`/games/${params.id}`, { token });
    setData(res);
    if (res && res.guides.length > 0) {
      const gd = await apiFetch<GuideDetail>(`/guides/${res.guides[0].id}`);
      setGuideDetail(gd);
    }
    if (token) {
      const n = await apiFetch<{ notes: typeof notes }>(`/me/notes?gameId=${params.id}`, { token });
      setNotes(n.notes);
    }
  }, [params.id, token]);

  useEffect(() => {
    loadGame().catch(() => {});
  }, [loadGame]);

  const toggleLibrary = async () => {
    if (!token) return router.push('/account');
    await apiFetch(`/me/library/${params.id}`, {
      method: 'POST',
      token,
      body: { status: 'playing' },
    });
    setStatusMsg('Juego añadido a tu biblioteca personal.');
    await loadGame();
  };

  const toggleAchievement = async (ach: Achievement) => {
    if (!token) return router.push('/account');
    const nextStatus = ach.userStatus === 'unlocked' ? 'locked' : 'unlocked';
    await apiFetch(`/me/achievements/${ach.id}`, {
      method: 'PUT',
      token,
      body: { status: nextStatus },
    });
    await loadGame();
  };

  const handleSteamSync = async () => {
    if (!token) return router.push('/account');
    setSyncingSteam(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        importedCount: number;
        lastSyncAt: string;
        discrepancies: string[];
        note: string;
      }>('/me/steam/sync', {
        method: 'POST',
        token,
        body: { gameId: params.id },
      });
      setSyncResult({
        importedCount: res.importedCount,
        lastSyncAt: res.lastSyncAt,
        discrepancies: res.discrepancies ?? [],
        note: res.note,
      });
      await loadGame();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error sincronizando con Steam');
    } finally {
      setSyncingSteam(false);
    }
  };

  const toggleTarget = (achId: string) => {
    setSelectedTargets((prev) =>
      prev.includes(achId) ? prev.filter((id) => id !== achId) : [...prev, achId]
    );
  };

  const handleGenerateRoute = async () => {
    setGenerating(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<GeneratedRoute>('/routes/generate', {
        method: 'POST',
        token,
        body: {
          gameId: params.id,
          guideId: data?.guides[0]?.id,
          targetAchievementIds: selectedTargets,
          weights,
          avoidSpoilers: spoilerMode !== 'show',
          save: Boolean(token),
        },
      });
      setRouteResult(res);
      if (res.savedRouteId) {
        setStatusMsg('Ruta generada y guardada en "Mis Rutas".');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error generando ruta');
    } finally {
      setGenerating(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !noteInput.trim()) return;
    await apiFetch('/me/notes', {
      method: 'POST',
      token,
      body: { gameId: params.id, content: noteInput },
    });
    setNoteInput('');
    await loadGame();
  };

  const handleSubmitContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !data?.guides[0] || !contribText.trim()) return;
    setSubmittingContrib(true);
    try {
      let imageFileId: string | undefined;
      let imageUrl: string | undefined;
      if (contribFile) {
        const buffer = await contribFile.arrayBuffer();
        let binary = '';
        const bytes = new Uint8Array(buffer);
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const dataBase64 = btoa(binary);
        const uploaded = await apiFetch<{ id: string; url: string }>('/storage/upload', {
          method: 'POST',
          token,
          body: {
            filename: contribFile.name,
            contentType: contribFile.type || 'image/png',
            dataBase64,
          },
        });
        imageFileId = uploaded.id;
        imageUrl = uploaded.url;
      }

      await apiFetch('/contributions', {
        method: 'POST',
        token,
        body: {
          guideId: data.guides[0].id,
          contributionType: contribType,
          proposedContent: {
            description: contribText.trim(),
            ...(imageFileId ? { imageFileId, imageUrl } : {}),
          },
        },
      });
      setContribText('');
      setContribFile(null);
      setStatusMsg('Aportación enviada. Quedó en estado "Pendiente de revisión" por un moderador.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error enviando aportación');
    } finally {
      setSubmittingContrib(false);
    }
  };

  const handleReportGuide = async () => {
    if (!token || !data?.guides[0]) return router.push('/account');
    const reason = window.prompt('Describe brevemente el error, enlace roto o problema:');
    if (!reason?.trim()) return;
    await apiFetch('/reports', {
      method: 'POST',
      token,
      body: { targetType: 'guide', targetId: data.guides[0].id, reason },
    });
    setStatusMsg('Reporte enviado al equipo de moderación.');
  };

  if (!data) {
    return <p className="muted">Cargando ficha del juego...</p>;
  }

  const unlockedCount = data.achievements.filter((a) => a.userStatus === 'unlocked').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="card split-hero">
        <img
          src={data.game.cover_url}
          alt={data.game.title}
          style={{ width: '100%', borderRadius: 10, objectFit: 'cover' }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge badge-info">{data.game.platform}</span>
            {data.library.inLibrary && <span className="badge badge-success">En tu biblioteca</span>}
          </div>
          <h1 style={{ fontSize: '1.85rem', fontWeight: 800 }}>{data.game.title}</h1>
          <p className="muted">{data.game.description}</p>

          {data.dlcs.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="muted" style={{ fontSize: '0.82rem' }}>
                {data.dlcs.length} {data.dlcs.length === 1 ? 'contenido adicional' : 'DLC incluidos para el 100%'}:
              </span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {data.dlcs.map((d) => (
                  <span key={d.id} className="badge">
                    {d.title.replace(/\s*\(Integrado\)/i, '')}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: 4 }}>
            <button type="button" className="btn btn-primary" onClick={toggleLibrary}>
              <BookmarkPlus size={16} />
              {data.library.inLibrary ? 'Actualizar en biblioteca' : 'Añadir a biblioteca'}
            </button>
            <button type="button" className="btn" onClick={() => setTab('route')}>
              <Route size={16} /> Planificar ruta
            </button>
            {data.guides[0] && (
              <button type="button" className="btn" onClick={handleReportGuide}>
                <Flag size={15} /> Reportar error
              </button>
            )}
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="card" style={{ borderColor: 'var(--accent)', background: 'rgba(56, 189, 248, 0.08)' }}>
          {statusMsg}
        </div>
      )}

      <div className="tabs">
        <button type="button" className={`btn ${tab === 'achievements' ? 'btn-primary' : ''}`} onClick={() => setTab('achievements')}>
          <Trophy size={15} /> Logros ({unlockedCount}/{data.achievements.length})
        </button>
        <button type="button" className={`btn ${tab === 'guide' ? 'btn-primary' : ''}`} onClick={() => setTab('guide')}>
          Guía y Advertencias
        </button>
        <button type="button" className={`btn ${tab === 'route' ? 'btn-primary' : ''}`} onClick={() => setTab('route')}>
          <Sliders size={15} /> Motor de Rutas
        </button>
        <button type="button" className={`btn ${tab === 'notes' ? 'btn-primary' : ''}`} onClick={() => setTab('notes')}>
          <StickyNote size={15} /> Notas ({notes.length})
        </button>
        <button type="button" className={`btn ${tab === 'contribute' ? 'btn-primary' : ''}`} onClick={() => setTab('contribute')}>
          <MessageSquarePlus size={15} /> Aportar
        </button>
      </div>

      {tab === 'achievements' && (
        <div className="grid" style={{ gap: '0.75rem' }}>
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <div>
              <p className="muted" style={{ fontSize: '0.88rem' }}>
                Marca manualmente tus logros desbloqueados o sincroniza tu cuenta de Steam para importar tu progreso real.
              </p>
              {data.steamAccount?.lastSyncAt && (
                <p className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
                  Cuenta de Steam vinculada · Última sincronización:{' '}
                  {new Date(data.steamAccount.lastSyncAt).toLocaleString('es-MX')}
                </p>
              )}
            </div>

            {token && data.steamAccount ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={syncingSteam}
                onClick={handleSteamSync}
              >
                <RefreshCw size={15} />
                {syncingSteam ? 'Sincronizando...' : 'Sincronizar con Steam'}
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                onClick={() => router.push('/account')}
              >
                <Link2 size={15} />
                {token ? 'Vincular Steam en Cuenta' : 'Inicia sesión para sincronizar'}
              </button>
            )}
          </div>

          {syncResult && (
            <div className="card" style={{ borderColor: 'var(--success)', background: 'rgba(34, 197, 94, 0.08)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <strong>
                Sincronización completada: {syncResult.importedCount} logro(s) importado(s) desde Steam.
              </strong>
              <span className="muted" style={{ fontSize: '0.83rem' }}>
                {syncResult.note} · Fecha: {new Date(syncResult.lastSyncAt).toLocaleString('es-MX')}
              </span>
              {syncResult.discrepancies.length > 0 && (
                <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <strong style={{ color: '#fcd34d', fontSize: '0.85rem' }}>
                    Discrepancias detectadas (se conservó tu progreso manual):
                  </strong>
                  {syncResult.discrepancies.map((d, idx) => (
                    <span key={idx} className="muted" style={{ fontSize: '0.83rem' }}>
                      • {d}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          {data.achievements.map((ach) => {
            const isHiddenSpoiler = ach.hidden === 1 && spoilerMode === 'hide' && !revealedSpoilers[ach.id];
            return (
              <div
                key={ach.id}
                className="card"
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flex: 1 }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '0.4rem' }}
                    onClick={() => toggleAchievement(ach)}
                    title="Marcar desbloqueado/pendiente"
                  >
                    {ach.userStatus === 'unlocked' ? (
                      <CheckCircle2 size={20} color="#22c55e" />
                    ) : (
                      <Circle size={20} color="#94a3b8" />
                    )}
                  </button>
                  {ach.icon_url && (
                    <img
                      src={ach.icon_url}
                      alt={ach.title}
                      width={48}
                      height={48}
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 8,
                        objectFit: 'cover',
                        flexShrink: 0,
                        border: '1px solid var(--border)',
                        filter: ach.userStatus === 'unlocked' ? 'none' : 'grayscale(55%) opacity(0.8)',
                      }}
                    />
                  )}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>{ach.title}</strong>
                      <span className={`badge ${ach.source === 'steam' ? 'badge-info' : ''}`}>
                        {ach.source === 'steam' ? 'Steam' : 'Manual'}
                      </span>
                    </div>
                    <p className="muted" style={{ fontSize: '0.86rem' }}>
                      {isHiddenSpoiler ? 'Logro oculto (protegido por tu filtro de spoilers).' : ach.description}
                    </p>
                  </div>
                </div>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={selectedTargets.includes(ach.id)}
                    onChange={() => toggleTarget(ach.id)}
                  />
                  Incluir en ruta
                </label>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'guide' && guideDetail && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 700 }}>{guideDetail.guide.title}</h2>
                <p className="muted" style={{ fontSize: '0.86rem' }}>
                  Versión v{guideDetail.version.version_number} · Juego: {guideDetail.guide.game_version} · Autor: {guideDetail.guide.creator_name}
                </p>
              </div>
              <span className="badge badge-success">Guía moderada y publicada</span>
            </div>
            {guideDetail.sources.length > 0 && (
              <div style={{ marginTop: '0.75rem', fontSize: '0.84rem' }} className="muted">
                Fuentes verificadas:{' '}
                {guideDetail.sources.map((s) => (
                  <a key={s.id} href={s.url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', marginRight: 10 }}>
                    {s.source_title}
                  </a>
                ))}
              </div>
            )}
          </div>

          {guideDetail.activities.map((act) => {
            const hideContent =
              act.spoiler_level === 'major' &&
              (spoilerMode === 'hide' || spoilerMode === 'on_demand') &&
              !revealedSpoilers[act.id];

            return (
              <div key={act.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="badge badge-info">Paso {act.sequence_hint}</span>
                    <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{act.title}</h3>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <span className="badge">~{act.estimated_minutes} min</span>
                    <span className={`badge ${act.spoiler_level === 'major' ? 'badge-warn' : ''}`}>
                      {SPOILER_LABELS[act.spoiler_level] ?? act.spoiler_level}
                    </span>
                  </div>
                </div>

                {hideContent ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem', background: 'var(--bg-elevated)', borderRadius: 8 }}>
                    <span className="muted" style={{ fontSize: '0.88rem' }}>
                      Contenido oculto por contener spoilers mayores.
                    </span>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '0.3rem 0.7rem', fontSize: '0.82rem' }}
                      onClick={() => setRevealedSpoilers((p) => ({ ...p, [act.id]: true }))}
                    >
                      <Eye size={14} /> Revelar
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {act.description
                      .split('\n')
                      .map((l) => l.trim())
                      .filter(Boolean)
                      .map((line, i) => (
                        <p key={i} className="muted" style={{ fontSize: '0.9rem' }}>
                          {line}
                        </p>
                      ))}
                    {act.imageUrl && (
                      <figure style={{ marginTop: 6 }}>
                        <img
                          src={act.imageUrl}
                          alt={act.imageCaption ?? act.title}
                          onClick={() => setLightbox({ src: act.imageUrl!, caption: act.imageCaption })}
                          style={{
                            maxWidth: 260,
                            maxHeight: 160,
                            borderRadius: 8,
                            border: '1px solid var(--border)',
                            objectFit: 'cover',
                            cursor: 'zoom-in',
                          }}
                        />
                        {act.imageCaption && (
                          <figcaption className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                            {act.imageCaption}
                          </figcaption>
                        )}
                      </figure>
                    )}
                  </div>
                )}

                {act.warnings.map((w) => (
                  <div
                    key={w.id}
                    style={{
                      padding: '0.7rem 0.9rem',
                      borderRadius: 8,
                      background: 'rgba(245, 158, 11, 0.1)',
                      border: '1px solid rgba(245, 158, 11, 0.4)',
                      display: 'flex',
                      gap: '0.6rem',
                      alignItems: 'flex-start',
                    }}
                  >
                    <AlertTriangle size={18} color="#f59e0b" style={{ flexShrink: 0, marginTop: 2 }} />
                    <div style={{ fontSize: '0.86rem' }}>
                      <strong style={{ color: '#fcd34d' }}>
                        {w.warning_type === 'point_of_no_return' ? 'Punto de no retorno' : 'Advertencia de perdible'} · Prioridad {SEVERITY_LABELS[w.severity] ?? w.severity}:
                      </strong>{' '}
                      {w.description}
                      {w.consequence && <div className="muted">Consecuencia: {w.consequence}</div>}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'route' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="card">
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1rem' }}>
              Personalizar mi ruta
            </h2>
            <div
              className="grid grid-2"
              style={{
                rowGap: '1.25rem',
                columnGap: '1.75rem',
                padding: '1rem',
                background: 'var(--bg-elevated)',
                borderRadius: 10,
                border: '1px solid var(--border)',
                marginBottom: '1.25rem',
              }}
            >
              {(
                [
                  ['time', 'Prioridad de tiempo', 0, 10],
                  ['playthroughs', 'Evitar partidas adicionales', 0, 60],
                  ['repetition', 'Evitar repeticiones', 0, 30],
                  ['spoilers', 'Evitar spoilers', 0, 50],
                  ['difficulty', 'Preferir menor dificultad', 0, 20],
                ] as const
              ).map(([key, label, min, max]) => (
                <label key={key} style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.88rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{label}</span>
                    <span className="badge badge-info">{getPriorityLabel(weights[key], max)}</span>
                  </div>
                  <input
                    type="range"
                    className="range-slider"
                    min={min}
                    max={max}
                    value={weights[key]}
                    onChange={(e) => setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                  />
                </label>
              ))}
            </div>

            <button type="button" className="btn btn-primary" disabled={generating} onClick={handleGenerateRoute}>
              <Route size={16} />
              {generating ? 'Calculando ruta...' : 'Generar ruta óptima'}
            </button>
          </div>

          {routeResult && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="card" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                <div>
                  <strong>Resumen de ruta calculada</strong>
                  <p className="muted" style={{ fontSize: '0.86rem' }}>
                    {routeResult.steps.length} paso(s) · ~{routeResult.cost.totalMinutes} minutos estimados
                  </p>
                </div>
                {routeResult.tradeoffs.map((t, i) => (
                  <p key={i} className="muted" style={{ fontSize: '0.84rem', width: '100%' }}>
                    • {t}
                  </p>
                ))}
              </div>

              {routeResult.steps.map((step) => {
                const lines =
                  step.actionableSteps && step.actionableSteps.length > 0
                    ? step.actionableSteps
                    : (step.activity.description ?? '')
                        .split('\n')
                        .map((l) => l.trim())
                        .filter(Boolean);
                return (
                  <div key={step.activity.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span className="badge badge-info">#{step.stepOrder}</span>
                        <strong>{step.activity.title}</strong>
                      </div>
                      <span className="badge">~{step.activity.estimatedMinutes} min</span>
                    </div>
                    {lines.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '0.6rem 0.8rem', background: 'var(--bg-elevated)', borderRadius: 8 }}>
                        {lines.map((line, i) => {
                          const isMap = line.startsWith('Mapa:');
                          return (
                            <div
                              key={i}
                              style={{
                                fontSize: '0.86rem',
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
                    )}
                    {step.imageUrl && (
                      <figure style={{ marginTop: 4 }}>
                        <img
                          src={step.imageUrl}
                          alt={step.imageCaption ?? step.activity.title}
                          onClick={() => setLightbox({ src: step.imageUrl!, caption: step.imageCaption })}
                          style={{
                            maxWidth: 240,
                            maxHeight: 150,
                            borderRadius: 8,
                            border: '1px solid var(--border)',
                            objectFit: 'cover',
                            cursor: 'zoom-in',
                          }}
                        />
                        {step.imageCaption && (
                          <figcaption className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                            {step.imageCaption}
                          </figcaption>
                        )}
                      </figure>
                    )}
                    <p className="muted" style={{ fontSize: '0.86rem' }}>
                      <strong>Por qué este paso:</strong> {step.rationale}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'notes' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Notas personales privadas</h2>
          {!token ? (
            <p className="muted">Inicia sesión para guardar notas privadas en este juego.</p>
          ) : (
            <>
              <form onSubmit={handleAddNote} style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="Ej. Guardar antes de hablar con el Coronel Moore..."
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">Guardar</button>
              </form>
              {notes.map((n) => (
                <div key={n.id} style={{ padding: '0.65rem', background: 'var(--bg-elevated)', borderRadius: 8, fontSize: '0.9rem' }}>
                  {n.content}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'contribute' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Proponer corrección o advertencia (Moderación)</h2>
          {!token ? (
            <p className="muted">Inicia sesión para enviar aportes a la comunidad.</p>
          ) : (
            <form onSubmit={handleSubmitContribution} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <select
                className="select"
                value={contribType}
                onChange={(e) => setContribType(e.target.value as typeof contribType)}
              >
                <option value="correction">Corrección de paso o descripción</option>
                <option value="warning">Advertencia de logro perdible / punto de no retorno</option>
                <option value="source">Nueva fuente de verificación</option>
              </select>
              <textarea
                className="textarea"
                rows={4}
                placeholder="Describe la mejora con fuente o evidencia verificable..."
                value={contribText}
                onChange={(e) => setContribText(e.target.value)}
              />
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.85rem' }}>
                <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ImagePlus size={15} /> Captura de pantalla opcional (mapa o ubicación)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setContribFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={submittingContrib} style={{ alignSelf: 'flex-start' }}>
                {submittingContrib ? 'Enviando...' : 'Enviar a revisión'}
              </button>
            </form>
          )}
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
