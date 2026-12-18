import { createContext, useContext, useEffect, useState } from "react";
import { fetchAuth, getToken, clearToken, type AuthUser } from "@/lib/api";

interface AuthContextValue {
  user: AuthUser | null;
  session: AuthUser | null; // kept for page compatibility: truthy when signed in
  loading: boolean;
  isAdmin: boolean;
  mustChangePassword: boolean;
  setMustChangePassword: (v: boolean) => void;
  signIn: (user: AuthUser) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  // Security gate: the admin is blocked from using the app until the seeded
  // default password has been replaced (backend sets must_change_password).
  const [mustChangePassword, setMustChangePassword] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    fetchAuth<{ user: AuthUser; must_change_password?: boolean }>("/api/auth/me")
      .then((res) => {
        setUser(res.user);
        setIsAdmin(!!res.user.isAdmin);
        setMustChangePassword(!!res.must_change_password);
        setLoading(false);
      })
      .catch(() => {
        clearToken();
        setLoading(false);
      });
  }, []);

  // Any API call that comes back "Sign in first" while a token existed
  // dispatches this: the session is dead (banned, expired, or wiped), so the
  // whole app drops the signed-in state at once instead of showing a profile
  // that answers every action with "sign in first".
  useEffect(() => {
    const onDeadSession = () => {
      setUser(null);
      setIsAdmin(false);
    };
    window.addEventListener("invenity:session-dead", onDeadSession);
    return () => window.removeEventListener("invenity:session-dead", onDeadSession);
  }, []);

  // Called by the Auth page right after a successful signup/login, so the
  // whole app (navbar etc.) switches to the signed-in UI without a reload.
  const signIn = (u: AuthUser) => {
    setUser(u);
    setIsAdmin(!!u.isAdmin);
  };

  const signOut = async () => {
    try {
      await fetchAuth("/api/auth/logout", { method: "POST" });
    } catch {
      /* clear locally regardless */
    }
    clearToken();
    setUser(null);
    setIsAdmin(false);
  };

  return (
    <AuthContext.Provider
      value={{ user, session: user, loading, isAdmin, mustChangePassword, setMustChangePassword, signIn, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
