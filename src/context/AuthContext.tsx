import React, { createContext, useCallback, useContext, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { MembershipWithOrg, Organization, Role, SafeUser } from '../types';

interface AuthContextValue {
  user: SafeUser | null;
  activeOrganization: Organization | null;
  activeRole: Role | null;
  memberships: MembershipWithOrg[];
  token: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    accountType: Exclude<Role, 'super_admin'>;
    organizationName?: string;
    organizationType?: 'university' | 'college' | 'company' | 'independent';
  }) => Promise<void>;
  demoLogin: (userId: string, organizationId?: string) => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthResponse {
  token: string;
  user: SafeUser;
  activeOrganization: Organization;
  activeRole: Role;
  memberships: MembershipWithOrg[];
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [activeOrganization, setActiveOrganization] = useState<Organization | null>(null);
  const [activeRole, setActiveRole] = useState<Role | null>(null);
  const [memberships, setMemberships] = useState<MembershipWithOrg[]>([]);

  const applySession = useCallback((res: AuthResponse) => {
    setAuthToken(res.token);
    setToken(res.token);
    setUser(res.user);
    setActiveOrganization(res.activeOrganization);
    setActiveRole(res.activeRole);
    setMemberships(res.memberships);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      applySession(res);
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      accountType: Exclude<Role, 'super_admin'>;
      organizationName?: string;
      organizationType?: 'university' | 'college' | 'company' | 'independent';
    }) => {
      const res = await apiRequest<AuthResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      applySession(res);
    },
    [applySession]
  );

  const demoLogin = useCallback(
    async (userId: string, organizationId?: string) => {
      const res = await apiRequest<AuthResponse>('/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ userId, organizationId }),
      });
      applySession(res);
    },
    [applySession]
  );

  const switchOrganization = useCallback(async (organizationId: string) => {
    const res = await apiRequest<{ token: string; activeOrganization: Organization; activeRole: Role }>(
      '/auth/switch-org',
      {
        method: 'POST',
        body: JSON.stringify({ organizationId }),
      }
    );
    setAuthToken(res.token);
    setToken(res.token);
    setActiveOrganization(res.activeOrganization);
    setActiveRole(res.activeRole);
  }, []);

  const refreshProfile = useCallback(async () => {
    const res = await apiRequest<Omit<AuthResponse, 'token'>>('/auth/me');
    setUser(res.user);
    setActiveOrganization(res.activeOrganization);
    setActiveRole(res.activeRole);
    setMemberships(res.memberships);
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    setActiveOrganization(null);
    setActiveRole(null);
    setMemberships([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        activeOrganization,
        activeRole,
        memberships,
        token,
        isAuthenticated: Boolean(user && token),
        login,
        register,
        demoLogin,
        switchOrganization,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
