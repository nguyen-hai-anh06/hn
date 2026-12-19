"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AuthModal } from "@/components/auth/AuthModal";
import { ApiClientError, fetchCurrentUser } from "@/lib/api-client";
import type { AuthTokenResponse, UserOut } from "@/types/animal";

export const AUTH_STORAGE_KEY = "hn:auth:v1";

interface StoredAuth {
  accessToken: string;
  user: UserOut;
}

export interface AuthContextValue {
  user: UserOut | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isHydrated: boolean;
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  completeAuth: (resp: AuthTokenResponse) => void;
  logout: () => void;
}

const DEFAULT_GUEST_CONTEXT: AuthContextValue = {
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isAdmin: false,
  isHydrated: true,
  isAuthModalOpen: false,
  openAuthModal: () => {},
  closeAuthModal: () => {},
  completeAuth: () => {},
  logout: () => {},
};

const AuthContext = createContext<AuthContextValue>(DEFAULT_GUEST_CONTEXT);

function readStoredAuth(): StoredAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuth>;
    if (
      typeof parsed?.accessToken !== "string" ||
      !parsed.accessToken ||
      !parsed.user ||
      typeof parsed.user.email !== "string"
    ) {
      return null;
    }
    return { accessToken: parsed.accessToken, user: parsed.user };
  } catch {
    return null;
  }
}

function writeStoredAuth(auth: StoredAuth | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!auth) {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
    }
  } catch {
    // Bỏ qua nếu trình duyệt chặn storage
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<StoredAuth | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  useEffect(() => {
    const initial = readStoredAuth();
    setAuth(initial);
    setIsHydrated(true);

    if (initial?.accessToken) {
      void fetchCurrentUser(initial.accessToken)
        .then((freshUser) => {
          const next = { accessToken: initial.accessToken, user: freshUser };
          setAuth(next);
          writeStoredAuth(next);
        })
        .catch((err) => {
          if (err instanceof ApiClientError && err.status === 401) {
            setAuth(null);
            writeStoredAuth(null);
          }
        });
    }
  }, []);

  const completeAuth = useCallback((resp: AuthTokenResponse) => {
    const next: StoredAuth = {
      accessToken: resp.access_token,
      user: resp.user,
    };
    setAuth(next);
    writeStoredAuth(next);
  }, []);

  const logout = useCallback(() => {
    setAuth(null);
    writeStoredAuth(null);
  }, []);

  const openAuthModal = useCallback(() => setIsAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setIsAuthModalOpen(false), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: auth?.user ?? null,
      accessToken: auth?.accessToken ?? null,
      isAuthenticated: Boolean(auth?.accessToken && auth?.user),
      isAdmin: auth?.user?.role === "admin",
      isHydrated,
      isAuthModalOpen,
      openAuthModal,
      closeAuthModal,
      completeAuth,
      logout,
    }),
    [auth, isHydrated, isAuthModalOpen, openAuthModal, closeAuthModal, completeAuth, logout]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthModal isOpen={isAuthModalOpen} onClose={closeAuthModal} />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
