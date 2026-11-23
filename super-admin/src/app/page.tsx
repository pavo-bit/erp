"use client";

import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";

export default function Home() {
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading) {
      if (user?.role === "SUPER_ADMIN") {
        window.location.assign("/dashboard");
      } else {
        window.location.assign("/login");
      }
    }
  }, [user, loading]);
  return null;
}
