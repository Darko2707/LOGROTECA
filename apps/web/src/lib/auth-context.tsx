'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from './api';

export type SpoilerMode = 'hide' | 'show' | 'on_demand';

export interface UserInfo {
  id: string;
  username: string;
  email: string;
  role: string;
}

interface AuthContextValue {
  user: UserInfo | null;
  token: string | null;
  spoilerMode: SpoilerMode;
  loading: boolean;
  loginWithToken: (token: string, user: UserInfo) => void;
  logout: () => void;
  setSpoilerMode: (mode: SpoilerMode) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [spoilerMode, setSpoilerModeState] = useState<SpoilerMode>('hide');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const savedToken = localStorage.getItem('logroteca_token');
    const savedSpoiler = localStorage.getItem('logroteca_spoiler') as SpoilerMode | null;
    if (savedSpoiler) setSpoilerModeState(savedSpoiler);

    if (!savedToken) {
      setLoading(false);
      return;
    }

    apiFetch<{ user: UserInfo; preferences?: { spoilerMode: SpoilerMode } }>('/me', {
      token: savedToken,
    })
      .then((res) => {
        setToken(savedToken);
        setUser(res.user);
        if (res.preferences?.spoilerMode) {
          setSpoilerModeState(res.preferences.spoilerMode);
        }
      })
      .catch(() => {
        localStorage.removeItem('logroteca_token');
      })
      .finally(() => setLoading(false));

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'logroteca_token') {
        const nextToken = e.newValue;
        if (!nextToken) {
          setToken(null);
          setUser(null);
        } else {
          apiFetch<{ user: UserInfo; preferences?: { spoilerMode: SpoilerMode } }>('/me', {
            token: nextToken,
          })
            .then((res) => {
              setToken(nextToken);
              setUser(res.user);
              if (res.preferences?.spoilerMode) {
                setSpoilerModeState(res.preferences.spoilerMode);
              }
            })
            .catch(() => {});
        }
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const loginWithToken = (newToken: string, newUser: UserInfo) => {
    localStorage.setItem('logroteca_token', newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const logout = () => {
    localStorage.removeItem('logroteca_token');
    setToken(null);
    setUser(null);
  };

  const setSpoilerMode = async (mode: SpoilerMode) => {
    setSpoilerModeState(mode);
    localStorage.setItem('logroteca_spoiler', mode);
    if (token) {
      await apiFetch('/me/preferences', {
        method: 'PATCH',
        token,
        body: { spoilerMode: mode },
      }).catch(() => {});
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, token, spoilerMode, loading, loginWithToken, logout, setSpoilerMode }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
