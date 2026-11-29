import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthResponse, LoginPayload, RegisterPayload, UserProfile } from '@ptrm/shared';
import { apiClient } from '../lib/api';
import { disconnectRealtimeSocket } from '../lib/socket';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const me = await apiClient.get<UserProfile>('/auth/me');
      setUser(me);
    } catch {
      try {
        const refreshed = await apiClient.post<AuthResponse>('/auth/refresh');
        setUser(refreshed.user);
      } catch {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (payload: LoginPayload) => {
    const res = await apiClient.post<AuthResponse>('/auth/login', payload);
    setUser(res.user);
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const res = await apiClient.post<AuthResponse>('/auth/register', payload);
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      disconnectRealtimeSocket();
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
