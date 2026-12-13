"use client";

import React, { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
    LogOut, Eye, EyeOff, Loader2, AlertCircle,
    CheckCircle2, Monitor, RefreshCw,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import Link from "next/link";

// ── Shared input style ────────────────────────────────────────────────────────
const INPUT: React.CSSProperties = {
    width: "100%",
    background: "#131A26",
    border: "1px solid rgba(248,250,252,0.15)",
    borderRadius: "12px",
    padding: "11px 42px 11px 14px",
    fontFamily: '"Barlow", sans-serif',
    fontSize: "13px",
    color: "#F8FAFC",
    outline: "none",
    boxSizing: "border-box",
    transition: "border-color 0.15s",
    letterSpacing: "0.02em",
};

// ── Section wrapper ───────────────────────────────────────────────────────────
function Section({ title, children }: {
    title: string; children: React.ReactNode;
}) {
    return (
        <div style={{ marginBottom: "28px" }}>
            <div style={{ border: "1px solid rgba(248,250,252,0.1)", borderRadius: "16px", background: "#1E293D", overflow: "hidden" }}>
                <div style={{ padding: "14px 20px", borderBottom: "1px solid rgba(248,250,252,0.07)", background: "#192233" }}>
                    <span style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "16px", textTransform: "uppercase", letterSpacing: "0.06em", color: "#F8FAFC" }}>
                        {title}
                    </span>
                </div>
                <div style={{ padding: "24px 20px" }}>{children}</div>
            </div>
        </div>
    );
}

// ── Field display ─────────────────────────────────────────────────────────────
function Field({ label, value }: { label: string; value: string }) {
    return (
        <div style={{ marginBottom: "16px" }}>
            <div style={{ fontFamily: '"Barlow", sans-serif', fontSize: "11px", letterSpacing: "0.15em", textTransform: "uppercase", color: "rgba(248,250,252,0.5)", marginBottom: "5px", fontWeight: 500 }}>{label}</div>
            <div style={{ fontFamily: '"SF Pro Display", -apple-system, sans-serif', fontSize: "15px", fontWeight: 500, color: "#F8FAFC" }}>{value || "—"}</div>
        </div>
    );
}

// ── Change password form ──────────────────────────────────────────────────────
function ChangePasswordForm() {
    const [current,  setCurrent]  = useState("");
    const [next,     setNext]     = useState("");
    const [showCurr, setShowCurr] = useState(false);
    const [showNext, setShowNext] = useState(false);
    const [busy,     setBusy]     = useState(false);
    const [msg,      setMsg]      = useState<{ type: "ok" | "err"; text: string } | null>(null);

    // Password strength
    const strength = next.length === 0 ? 0
        : next.length < 8 ? 1
        : next.length < 12 && !/[^a-zA-Z0-9]/.test(next) ? 2
        : 3;
    const strengthLabel = ["", "WEAK", "MODERATE", "STRONG"];
    const strengthColor = ["", "#ef4444", "#F8FAFC", "#4ade80"];

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (next.length < 8) { setMsg({ type: "err", text: "New password must be at least 8 characters." }); return; }
        setBusy(true); setMsg(null);
        try {
            const res = await apiFetch("/api/v3/auth/change-password", {
                method: "POST",
                body: JSON.stringify({ current_password: current, new_password: next }),
            });
            if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Failed"); }
            setMsg({ type: "ok", text: "Password updated. Other sessions have been signed out." });
            setCurrent(""); setNext("");
        } catch (err: any) {
            setMsg({ type: "err", text: err.message });
        } finally { setBusy(false); }
    };

    return (
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {msg && (
                <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", padding: "10px 14px", background: msg.type === "ok" ? "rgba(74,222,128,0.06)" : "rgba(185,28,28,0.06)", border: `1px solid ${msg.type === "ok" ? "rgba(74,222,128,0.25)" : "rgba(185,28,28,0.25)"}` }}>
                    {msg.type === "ok"
                        ? <CheckCircle2 style={{ width: 14, height: 14, color: "#4ade80", flexShrink: 0, marginTop: 1 }} />
                        : <AlertCircle  style={{ width: 14, height: 14, color: "#ef4444", flexShrink: 0, marginTop: 1 }} />}
                    <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: "11px", color: msg.type === "ok" ? "#86efac" : "#fca5a5", letterSpacing: "0.04em", lineHeight: 1.6 }}>{msg.text}</span>
                </div>
            )}

            {([
                { label: "Current Password", val: current, set: setCurrent, show: showCurr, toggle: () => setShowCurr(v => !v), auto: "current-password" },
                { label: "New Password",     val: next,    set: setNext,    show: showNext, toggle: () => setShowNext(v => !v), auto: "new-password" },
            ] as const).map(({ label, val, set, show, toggle, auto }) => (
                <div key={label}>
                    <label style={{ fontFamily: '"Barlow", sans-serif', fontSize: "11px", letterSpacing: "0.15em", textTransform: "uppercase", color: "#F8FAFC", display: "block", marginBottom: "5px" }}>{label}</label>
                    <div style={{ position: "relative" }}>
                        <input type={show ? "text" : "password"} required autoComplete={auto}
                            value={val} onChange={e => set(e.target.value)}
                            style={INPUT}
                            onFocus={e => e.currentTarget.style.borderColor = "rgba(248,250,252,0.5)"}
                            onBlur={e  => e.currentTarget.style.borderColor = "rgba(248,250,252,0.15)"} />
                        <button type="button" onClick={toggle}
                            style={{ position: "absolute", right: "12px", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "rgba(248,250,252,0.35)", padding: 0, transition: "color 0.15s" }}
                            onMouseEnter={e => e.currentTarget.style.color = "#F8FAFC"}
                            onMouseLeave={e => e.currentTarget.style.color = "rgba(248,250,252,0.35)"}>
                            {show ? <EyeOff style={{ width: 14, height: 14 }} /> : <Eye style={{ width: 14, height: 14 }} />}
                        </button>
                    </div>
                    {/* Strength bar for new password */}
                    {auto === "new-password" && next.length > 0 && (
                        <div style={{ marginTop: "6px" }}>
                            <div style={{ height: "2px", background: "rgba(248,250,252,0.08)", display: "flex", gap: "2px" }}>
                                {[1,2,3].map(i => (
                                    <div key={i} style={{ flex: 1, background: i <= strength ? strengthColor[strength] : "transparent", transition: "background 0.2s" }} />
                                ))}
                            </div>
                            <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: "8px", letterSpacing: "0.14em", color: strengthColor[strength], marginTop: "3px", display: "block" }}>{strengthLabel[strength]}</span>
                        </div>
                    )}
                </div>
            ))}

            <button type="submit" disabled={busy}
                style={{ background: busy ? "rgba(248,250,252,0.5)" : "#F8FAFC", color: "#131A26", border: "none", borderRadius: "9999px", padding: "10px 22px", fontSize: "12px", fontWeight: 600, cursor: busy ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: "7px", transition: "all 0.15s", alignSelf: "flex-start", marginTop: "4px" }}
                onMouseEnter={e => { if (!busy) e.currentTarget.style.opacity = "0.9"; }}
                onMouseLeave={e => { if (!busy) e.currentTarget.style.opacity = "1"; }}>
                {busy && <Loader2 style={{ width: 12, height: 12, animation: "spin 1s linear infinite" }} />}
                {busy ? "Updating…" : "Update Password →"}
            </button>
        </form>
    );
}

// ── Active Sessions ───────────────────────────────────────────────────────────
function ActiveSessions() {
    const [sessions, setSessions] = useState<any[]>([]);
    const [loading,  setLoading]  = useState(true);
    const [busy,     setBusy]     = useState(false);

    const load = async () => {
        setLoading(true);
        try {
            const res = await apiFetch("/api/v3/auth/sessions");
            if (res.ok) { const d = await res.json(); setSessions(d.sessions || []); }
        } finally { setLoading(false); }
    };

    useEffect(() => { load(); }, []);

    const logoutAll = async () => {
        setBusy(true);
        await apiFetch("/api/v3/auth/logout-all", { method: "POST" });
        document.cookie = "ciphera_authed=; path=/; max-age=0";
        window.location.href = "/login";
    };

    if (loading) return (
        <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "20px 0", color: "rgba(248,250,252,0.35)" }}>
            <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite" }} />
            <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: "10px", letterSpacing: "0.14em", textTransform: "uppercase" }}>Loading sessions…</span>
        </div>
    );

    return (
        <div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "20px" }}>
                {sessions.map((s, i) => (
                    <div key={s.session_id}
                        style={{ display: "flex", alignItems: "flex-start", gap: "14px", padding: "14px 16px", borderRadius: "12px", border: `1px solid ${i === 0 ? "rgba(248,250,252,0.22)" : "rgba(248,250,252,0.07)"}`, background: i === 0 ? "rgba(248,250,252,0.03)" : "transparent", transition: "all 0.15s" }}>
                        <Monitor style={{ width: 16, height: 16, color: i === 0 ? "#F8FAFC" : "rgba(248,250,252,0.3)", flexShrink: 0, marginTop: 2 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}>
                                <span style={{ fontFamily: '"SF Pro Display", -apple-system, sans-serif', fontSize: "14px", fontWeight: 600, color: "#F8FAFC" }}>
                                    {(s.device_hint || "Unknown device").slice(0, 60)}
                                </span>
                                {i === 0 && (
                                    <span style={{ fontSize: "10px", fontWeight: 600, color: "#F8FAFC", border: "1px solid rgba(248,250,252,0.3)", borderRadius: "9999px", padding: "2px 8px", background: "rgba(248,250,252,0.08)" }}>Current</span>
                                )}
                            </div>
                            <div style={{ fontSize: "11px", color: "rgba(248,250,252,0.45)" }}>
                                {s.ip_address} · Last active {new Date(s.last_used_at).toLocaleString()}
                            </div>
                        </div>
                    </div>
                ))}
                {sessions.length === 0 && (
                    <div style={{ padding: "20px", textAlign: "center", fontSize: "12px", color: "rgba(248,250,252,0.4)" }}>
                        No active sessions found
                    </div>
                )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <button onClick={load} disabled={loading}
                    style={{ display: "flex", alignItems: "center", gap: "6px", background: "transparent", border: "1px solid rgba(248,250,252,0.14)", borderRadius: "9999px", color: "rgba(248,250,252,0.65)", padding: "8px 16px", fontSize: "11px", fontWeight: 500, cursor: "pointer", transition: "all 0.15s" }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(248,250,252,0.4)"; e.currentTarget.style.color = "#F8FAFC"; }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(248,250,252,0.14)"; e.currentTarget.style.color = "rgba(248,250,252,0.65)"; }}>
                    <RefreshCw style={{ width: 12, height: 12 }} /> Refresh
                </button>
                <button onClick={logoutAll} disabled={busy}
                    style={{ display: "flex", alignItems: "center", gap: "6px", background: "transparent", border: "1px solid rgba(185,28,28,0.35)", borderRadius: "9999px", color: "#fca5a5", padding: "8px 16px", fontSize: "11px", fontWeight: 600, cursor: busy ? "not-allowed" : "pointer", transition: "all 0.15s" }}
                    onMouseEnter={e => { e.currentTarget.style.background = "rgba(185,28,28,0.12)"; e.currentTarget.style.borderColor = "rgba(185,28,28,0.6)"; }}
                    onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.borderColor = "rgba(185,28,28,0.35)"; }}>
                    <LogOut style={{ width: 11, height: 11 }} />
                    {busy ? "Signing out…" : "Sign Out All Devices"}
                </button>
            </div>
        </div>
    );
}

// ── Main Account Page ─────────────────────────────────────────────────────────
export default function AccountPage() {
    const { user, logout, loading } = useAuth();
    const router = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        if (!loading && !user) router.replace("/login");
        if (!loading && user?.is_guest) router.replace("/register");
    }, [user, loading]);

    const handleLogout = async () => {
        await logout();
        document.cookie = "ciphera_authed=; path=/; max-age=0";
        router.replace("/login");
    };

    if (loading || !user) return (
        <div style={{ minHeight: "100vh", background: "#192233", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Loader2 style={{ width: 18, height: 18, color: "#F8FAFC", animation: "spin 1s linear infinite" }} />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );

    return (
        <div style={{ maxWidth: "820px", margin: "0 auto", padding: "40px 32px" }}>

            {/* ── Page header ─────────────────────────────────────────────── */}
            <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "28px", flexWrap: "wrap", gap: "16px", paddingBottom: "24px", borderBottom: "1px solid rgba(248,250,252,0.08)" }}>
                <div>
                    <h1 style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "clamp(32px,4vw,48px)", textTransform: "uppercase", letterSpacing: "-0.01em", color: "#F8FAFC", margin: 0, lineHeight: 1 }}>
                        {user.full_name}
                    </h1>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "10px", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "12px", color: "rgba(248,250,252,0.55)" }}>{user.email}</span>
                        <span style={{ fontSize: "10px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#F8FAFC", border: "1px solid rgba(248,250,252,0.22)", borderRadius: "9999px", padding: "2px 10px", background: "rgba(248,250,252,0.06)" }}>
                            {(user.plan || "FREE").toUpperCase()}
                        </span>
                        {user.role && user.role !== "user" && (
                            <span style={{ fontSize: "10px", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(248,250,252,0.6)", border: "1px solid rgba(248,250,252,0.12)", borderRadius: "9999px", padding: "2px 10px" }}>
                                {user.role.toUpperCase()}
                            </span>
                        )}
                    </div>
                </div>
                <button onClick={handleLogout}
                    style={{ display: "flex", alignItems: "center", gap: "7px", background: "#1E293D", border: "1px solid rgba(248,250,252,0.14)", borderRadius: "9999px", color: "rgba(248,250,252,0.75)", padding: "9px 18px", fontSize: "12px", fontWeight: 500, cursor: "pointer", transition: "all 0.15s" }}
                    onMouseEnter={e => { e.currentTarget.style.color = "#F8FAFC"; e.currentTarget.style.borderColor = "rgba(248,250,252,0.35)"; }}
                    onMouseLeave={e => { e.currentTarget.style.color = "rgba(248,250,252,0.75)"; e.currentTarget.style.borderColor = "rgba(248,250,252,0.14)"; }}>
                    <LogOut style={{ width: 13, height: 13 }} /> Sign Out
                </button>
            </header>

            {/* ── Sub-nav ──────────────────────────────────────────────────── */}
            <nav style={{ display: "inline-flex", gap: "6px", background: "#1E293D", border: "1px solid rgba(248,250,252,0.08)", borderRadius: "9999px", padding: "5px", marginBottom: "32px" }}>
                {[
                    { label: "Profile",      href: "/account" },
                    { label: "Organisation", href: "/account/organisation" },
                    { label: "API Keys",     href: "/account/api-keys" },
                ].map(tab => {
                    const active = pathname === tab.href;
                    return (
                        <Link key={tab.href} href={tab.href}
                            style={{ fontWeight: 600, fontSize: "12px", borderRadius: "9999px", color: active ? "#131A26" : "rgba(248,250,252,0.65)", textDecoration: "none", padding: "8px 18px", background: active ? "#F8FAFC" : "transparent", transition: "all 0.15s" }}>
                            {tab.label}
                        </Link>
                    );
                })}
            </nav>

            {/* ── Profile info ─────────────────────────────────────────────── */}
            <Section title="Profile Information">
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 32px" }}>
                    <Field label="Full Name"       value={user.full_name} />
                    <Field label="Email"           value={user.email} />
                    <Field label="Plan"            value={(user.plan || "free").toUpperCase()} />
                    <Field label="Role"            value={(user.role || "user").toUpperCase()} />
                    {user.org_id && <Field label="Organisation ID" value={user.org_id} />}
                    <Field label="Member Since"    value={(user as any).created_at ? new Date((user as any).created_at).toLocaleDateString() : "—"} />
                </div>
            </Section>

            {/* ── Change password ───────────────────────────────────────────── */}
            <Section title="Change Password">
                <ChangePasswordForm />
            </Section>

            {/* ── Active sessions ───────────────────────────────────────────── */}
            <Section title="Active Sessions">
                <ActiveSessions />
            </Section>

            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}