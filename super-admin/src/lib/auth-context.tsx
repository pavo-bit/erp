
"use client";

import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { useRouter } from "next/navigation";

interface User {
  id: string; email: string; name: string; role: string; schoolId?: string;
}

interface AuthContextType {
  user: User | null; 
  loading: boolean; 
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string; requires2FA?: boolean; tempToken?: string }>; 
  verify2FA: (tempToken: string, otp: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType>({ 
  user: null, 
  loading: true, 
  login: async () => ({ success: false }), 
  verify2FA: async () => ({ success: false }),
  logout: () => {} 
});
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/v1/auth/me", { credentials: "include", headers: { "X-Portal": "super-admin" } })
      .then(r => { const token = r.headers.get("X-CSRF-Token"); if (token) window.sessionStorage.setItem("csrfToken", token); return r.ok ? r.json() : null; })
      .then(data => {
        if (data?.data?.role === "SUPER_ADMIN") setUser(data.data);
        else setUser(null);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, portal: "super-admin" }),
      });
      const data = await res.json();
      
      const requires2FA = Boolean(data?.data?.requires2FA || data?.requires2FA);
      const pendingToken = data?.data?.pendingToken || data?.tempToken;
      if (requires2FA) {
        return { success: true, requires2FA: true, tempToken: pendingToken };
      }
      
      if (!data.success) {
        const errorMsg = typeof data.error === "string" ? data.error : data.message || "Login failed";
        return { success: false, error: errorMsg };
      }
      const user = data.data?.user || data.data;
      if (user?.role !== "SUPER_ADMIN") return { success: false, error: "Super Admin access only" };
      
      setUser(user);
      router.push("/dashboard");
      return { success: true };
    } catch {
      return { success: false, error: "Network error" };
    }
  };

  const verify2FA = async (tempToken: string, otp: string) => {
    try {
      const res = await fetch("/api/v1/2fa/validate", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingToken: tempToken, token: otp }),
      });
      const data = await res.json();
      
      if (!data.success) return { success: false, error: data.error || "Invalid OTP" };
      if (data.data.user.role !== "SUPER_ADMIN") return { success: false, error: "Super Admin access only" };
      
      setUser(data.data.user);
      router.push("/dashboard");
      return { success: true };
    } catch {
      return { success: false, error: "Network error" };
    }
  };

  const logout = () => {
    fetch("/api/v1/auth/logout", { method: "POST", credentials: "include", headers: { "X-CSRF-Token": window.sessionStorage.getItem("csrfToken") || "" } });
    setUser(null);
    router.push("/login");
  };

  return <AuthContext.Provider value={{ user, loading, login, verify2FA, logout }}>{children}</AuthContext.Provider>;
}
