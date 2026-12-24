import { create } from "zustand";
import type { AuthenticatedUser, Role, UserSession } from "../types";

interface AuthState {
  user: UserSession | null;
  accessToken: string | null;
  refreshToken: string | null;
  setSession: (user: AuthenticatedUser, accessToken: string, refreshToken: string) => boolean;
  setTokens: (accessToken: string, refreshToken?: string) => void;
  logout: () => void;
}

function toSession(user: AuthenticatedUser): UserSession {
  return { username: user.username, displayName: user.full_name, role: user.role as Role, profileId: user.profile_id };
}

export function tutorialStorageKey(user: Pick<UserSession, "username" | "role">): string {
  return `nagari_tutorial_complete_${user.role.toLowerCase()}_${encodeURIComponent(user.username.trim().toLowerCase())}`;
}

function readStoredSession(): UserSession | null {
  try {
    const value = localStorage.getItem("school_user");
    if (!value) return null;
    const user = JSON.parse(value) as Partial<UserSession>;
    const roles: Role[] = ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR", "STUDENT", "PARENT"];
    if (typeof user.username !== "string" || typeof user.displayName !== "string" || !roles.includes(user.role as Role)) {
      localStorage.removeItem("school_user");
      localStorage.removeItem("school_access_token");
      localStorage.removeItem("school_refresh_token");
      return null;
    }
    return user as UserSession;
  } catch {
    localStorage.removeItem("school_user");
    localStorage.removeItem("school_access_token");
    localStorage.removeItem("school_refresh_token");
    return null;
  }
}

const storedUser = readStoredSession();
const storedAccessToken = localStorage.getItem("school_access_token");
const storedRefreshToken = localStorage.getItem("school_refresh_token");

export const useAuthStore = create<AuthState>((set) => ({
  user: storedUser,
  accessToken: storedAccessToken,
  refreshToken: storedRefreshToken,
  setSession: (user, accessToken, refreshToken) => {
    const session = toSession(user);
    const firstSignIn = localStorage.getItem(tutorialStorageKey(session)) !== "true";
    localStorage.setItem("school_user", JSON.stringify(session));
    localStorage.setItem("school_access_token", accessToken);
    localStorage.setItem("school_refresh_token", refreshToken);
    set({ user: session, accessToken, refreshToken });
    return firstSignIn;
  },
  setTokens: (accessToken, refreshToken) => {
    localStorage.setItem("school_access_token", accessToken);
    if (refreshToken) localStorage.setItem("school_refresh_token", refreshToken);
    set((state) => ({ accessToken, refreshToken: refreshToken ?? state.refreshToken }));
  },
  logout: () => {
    localStorage.removeItem("school_user");
    localStorage.removeItem("school_access_token");
    localStorage.removeItem("school_refresh_token");
    set({ user: null, accessToken: null, refreshToken: null });
  },
}));
