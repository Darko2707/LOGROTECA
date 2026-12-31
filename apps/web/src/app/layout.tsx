import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/auth-context';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'Logroteca — Planificador de Completismo y Rutas de Logros',
  description:
    'Centraliza juegos de Steam, logros, advertencias de perdibles, control de spoilers y rutas personalizadas al 100%.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Logroteca',
  },
  icons: {
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0F172A',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
