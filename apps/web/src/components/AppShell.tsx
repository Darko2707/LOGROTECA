'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Navbar } from './Navbar';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOverlay = pathname === '/overlay';

  useEffect(() => {
    if (isOverlay) {
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
    } else {
      document.documentElement.style.background = '';
      document.body.style.background = '';
    }
  }, [isOverlay]);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      !('__TAURI_INTERNALS__' in window) &&
      'serviceWorker' in navigator
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  if (isOverlay) {
    return <>{children}</>;
  }

  return (
    <>
      <Navbar />
      <main className="container">{children}</main>
    </>
  );
}
