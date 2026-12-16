"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function LogoutMenu() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [identity, setIdentity] = useState({ displayName: "Signed in user", email: "" });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return null;
        return await response.json() as { displayName?: string; email?: string | null };
      })
      .then((profile) => {
        if (!profile) return;
        setIdentity({ displayName: profile.displayName || profile.email || "Signed in user", email: profile.email || "" });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  async function signOut() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Unable to sign out. Please try again.");
      setOpen(false);
      router.replace("/");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign out. Please try again.");
      setLoading(false);
    }
  }

  const identitySource = (identity.email || identity.displayName).split("@")[0];
  const initials = identitySource.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "U";

  return <div className="profile-menu-wrap">
    <button className="profile-avatar top-avatar" aria-label={`Signed in as ${identity.displayName}`} aria-expanded={open} onClick={() => { setOpen((value) => !value); setError(""); }}>{initials}</button>
    {open && <div className="profile-menu" role="menu">
      <span className="profile-menu-title">{identity.displayName}</span>
      {identity.email && identity.email !== identity.displayName && <span className="profile-menu-email">{identity.email}</span>}
      {error && <span className="profile-menu-error" role="alert">{error}</span>}
      <button type="button" role="menuitem" onClick={() => void signOut()} disabled={loading}>{loading ? "Signing out…" : "Sign out"}</button>
    </div>}
  </div>;
}
