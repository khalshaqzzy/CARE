import type { components } from '@care/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { clearPersistentUserState, clearSessionBoundQueries, sessionQueryKey } from './cache.js';
import { FrontendError } from './errors.js';
import { createCareTransport, type CareTransport } from './transport.js';

export type Session =
  components['schemas']['SessionResponse'] | components['schemas']['LoginResponse'];
export type Capability = components['schemas']['Capability'];
export type AccountKind = components['schemas']['SessionAccount']['accountKind'];
type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  /** The session could not be checked (offline, server error); it is not known to be signed out. */
  unavailable: boolean;
  error: FrontendError | null;
  transport: CareTransport;
  login: (username: string, password: string) => Promise<Session>;
  startLogin: CareTransport['startLogin'];
  clearAfterReset: () => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<Session | null>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const AUTH_CHANNEL = 'care-auth-events';

const isSignedOut = (error: unknown) =>
  error instanceof FrontendError && error.kind === 'unauthenticated';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const channelRef = useRef<BroadcastChannel | null>(null);
  const purge = useCallback(async () => {
    clearSessionBoundQueries(queryClient);
    await clearPersistentUserState();
  }, [queryClient]);
  const clearLocalSession = useCallback(async () => {
    await queryClient.cancelQueries({ queryKey: sessionQueryKey });
    queryClient.setQueryData(sessionQueryKey, null);
    await purge();
  }, [purge, queryClient]);
  const transport = useMemo(
    () => createCareTransport({ onAuthInvalidated: () => void clearLocalSession() }),
    [clearLocalSession],
  );
  const query = useQuery({
    queryKey: sessionQueryKey,
    queryFn: () => transport.session(),
    // Only a 401 means signed out; a network drop or a restarting server is retried.
    retry: (failureCount, error) => !isSignedOut(error) && failureCount < 3,
  });
  const { data: sessionData, error: sessionError, isLoading, refetch } = query;
  const unavailable = !sessionData && !!sessionError && !isSignedOut(sessionError);
  const lastSession = useRef<string | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AUTH_CHANNEL);
    channel.onmessage = (event) => {
      transport.resetSecurityContext();
      void clearLocalSession().then(() => {
        if ((event.data as { type?: string } | null)?.type !== 'logout') void refetch();
      });
    };
    channelRef.current = channel;
    return () => channel.close();
  }, [clearLocalSession, refetch, transport]);

  useEffect(() => {
    const current = sessionData?.sessionId ?? null;
    if (lastSession.current && current && lastSession.current !== current) void purge();
    lastSession.current = current;
  }, [purge, sessionData?.sessionId]);

  const login = useCallback(
    async (username: string, password: string) => {
      const session = await transport.login(username, password);
      await purge();
      queryClient.setQueryData(sessionQueryKey, session);
      channelRef.current?.postMessage({ type: 'session-changed' });
      return session;
    },
    [purge, queryClient, transport],
  );

  const startLogin = useCallback(
    async (noReg: string, birthDate?: string) => {
      const result = await transport.startLogin(noReg, birthDate);
      if (result.next === 'CHANGE_PASSWORD') {
        await purge();
        queryClient.setQueryData(sessionQueryKey, result.session);
        channelRef.current?.postMessage({ type: 'session-changed' });
      }
      return result;
    },
    [purge, queryClient, transport],
  );

  const clearAfterReset = useCallback(async () => {
    transport.resetSecurityContext();
    await clearLocalSession();
    channelRef.current?.postMessage({ type: 'logout' });
  }, [clearLocalSession, transport]);

  const logout = useCallback(async () => {
    const localCleanup = clearLocalSession();
    try {
      await transport.logout();
    } finally {
      transport.resetSecurityContext();
      await localCleanup;
      channelRef.current?.postMessage({ type: 'logout' });
    }
  }, [clearLocalSession, transport]);

  const refresh = useCallback(async () => {
    const result = await refetch();
    return result.data ?? null;
  }, [refetch]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session: sessionData ?? null,
      loading: isLoading,
      unavailable,
      error: sessionError instanceof FrontendError ? sessionError : null,
      transport,
      login,
      startLogin,
      clearAfterReset,
      logout,
      refresh,
    }),
    [
      clearAfterReset,
      isLoading,
      login,
      startLogin,
      logout,
      refresh,
      sessionData,
      sessionError,
      transport,
      unavailable,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}

export function hasCapability(session: Session, capability: Capability) {
  return session.capabilities.includes(capability);
}

export function admitsAccount(session: Session, app: 'voice' | 'admin') {
  // CARE Admin and Division Admin accounts use the Admin app only.
  const admin = ['CARE_ADMIN', 'DIVISION_ADMIN'].includes(session.account.accountKind);
  return app === 'admin' ? admin : !admin;
}

export function SessionGate({
  children,
  loading,
  unauthenticated,
  passwordChange,
  wrongApp,
  unavailable,
  app,
}: {
  children: ReactNode;
  loading: ReactNode;
  unauthenticated: ReactNode;
  passwordChange: ReactNode;
  wrongApp: ReactNode;
  /** Shown when the session check failed for a reason other than being signed out. */
  unavailable?: ReactNode;
  app: 'voice' | 'admin';
}) {
  const { session, loading: pending, unavailable: unchecked } = useAuth();
  if (pending) return loading;
  if (!session && unchecked) return unavailable ?? loading;
  if (!session) return unauthenticated;
  if (!admitsAccount(session, app)) return wrongApp;
  if (session.passwordChangeRequired) return passwordChange;
  return children;
}

export function CapabilityGate({
  capability,
  children,
  fallback,
}: {
  capability: Capability;
  children: ReactNode;
  fallback: ReactNode;
}) {
  const { session } = useAuth();
  return session && hasCapability(session, capability) ? children : fallback;
}
