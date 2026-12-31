'use client';

import { X } from 'lucide-react';

interface ImageLightboxProps {
  src: string | null;
  caption?: string | null;
  onClose: () => void;
}

export function ImageLightbox({ src, caption, onClose }: ImageLightboxProps) {
  if (!src) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(2, 6, 23, 0.88)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          maxWidth: 'min(920px, 95vw)',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
          background: '#0f172a',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          borderRadius: 12,
          padding: '0.75rem',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          title="Cerrar"
          style={{
            position: 'absolute',
            top: 12,
            right: 12,
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(148, 163, 184, 0.4)',
            color: '#eef2ff',
            borderRadius: 999,
            width: 32,
            height: 32,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={16} />
        </button>
        <img
          src={src}
          alt={caption ?? 'Imagen de guía'}
          style={{
            maxWidth: '100%',
            maxHeight: '78vh',
            objectFit: 'contain',
            borderRadius: 8,
          }}
        />
        {caption && (
          <p className="muted" style={{ fontSize: '0.86rem', textAlign: 'center' }}>
            {caption}
          </p>
        )}
      </div>
    </div>
  );
}
