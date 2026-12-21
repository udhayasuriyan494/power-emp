import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SessionUser } from '@ems/shared';
import { ApiError, api, onUnauthorized } from './api';
import { isAdminRole } from '@ems/shared';
import { clearClientAuthState, useSessionGuard } from './session';
import { useToast } from './toast';

interface AuthState {
  user: SessionUser | null;
  loading: boolean;
  isAdmin: boolean;
  isSuperNova: boolean;
  login: (email: string, password: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return (await api.get<{ user: SessionUser }>('/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: Infinity,
    retry: false,
  });

  useEffect(
    () =>
      onUnauthorized(() => {
        clearClientAuthState();
        qc.setQueryData(['me'], null);
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      }),
    [qc],
  );

  // Drops every trace of the session on this client; the redirect to /login follows from user === null
  const endSession = useCallback(() => {
    clearClientAuthState();
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    qc.setQueryData(['me'], null);
  }, [qc]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { user } = await api.post<{ user: SessionUser }>('/auth/login', { email, password });
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(['me'], user);
      return user;
    },
    [qc],
  );

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    endSession();
  }, [endSession]);

  useSessionGuard(Boolean(data), {
    onIdle: () => {
      toast.error('You were signed out after 10 minutes of inactivity.');
      void logout();
    },
    onEnded: endSession,
  });

  const value = useMemo<AuthState>(
    () => ({
      user: data ?? null,
      loading: isLoading,
      isAdmin: data ? isAdminRole(data.role) : false,
      isSuperNova: data?.role === 'SUPERNOVA',
      login,
      logout,
    }),
    [data, isLoading, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
