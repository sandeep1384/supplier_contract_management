import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { onUnauthorized, tokenStore } from "@/api/client";
import { authApi } from "@/api/endpoints";
import { queryKeys } from "@/api/queryKeys";
import type { Me, Role } from "@/api/types";

interface AuthContextValue {
  user: Me | null;
  /** True while a stored token is being checked against /auth/me. */
  initializing: boolean;
  login: (email: string) => Promise<Me>;
  logout: () => void;
  hasRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => tokenStore.get());

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: authApi.me,
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const logout = useCallback(() => {
    tokenStore.set(null);
    setToken(null);
    // Drop every cached response: the next user must not see the previous user's data.
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    onUnauthorized(logout);
    return () => onUnauthorized(null);
  }, [logout]);

  const login = useCallback(
    async (email: string) => {
      const result = await authApi.login(email);
      queryClient.clear();
      tokenStore.set(result.access_token);
      queryClient.setQueryData(queryKeys.me, result.user);
      setToken(result.access_token);
      return result.user;
    },
    [queryClient],
  );

  const user = token ? (meQuery.data ?? null) : null;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      initializing: Boolean(token) && meQuery.isPending,
      login,
      logout,
      hasRole: (...roles) => Boolean(user && roles.includes(user.role)),
    }),
    [user, token, meQuery.isPending, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}

/** The signed-in user; only for components rendered behind <RequireAuth>. */
export function useCurrentUser(): Me {
  const { user } = useAuth();
  if (!user) throw new Error("useCurrentUser used outside an authenticated route");
  return user;
}
