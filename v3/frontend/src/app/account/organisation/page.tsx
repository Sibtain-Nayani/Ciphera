"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { Building2, Users, Plus, Loader2, Copy, Check, Crown, Shield, Eye, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { useUiStore } from "@/store/uiStore";

function TabBar() {
    const pathname = usePathname();
    return (
        <div style={{ display: "inline-flex", gap: "6px", background: "#131A26", border: "1px solid rgba(248,250,252,0.1)", borderRadius: "9999px", padding: "5px", marginBottom: "24px" }}>
            {[
                { label: "Profile",      href: "/account" },
                { label: "Organisation", href: "/account/organisation" },
                { label: "API Keys",     href: "/account/api-keys" },
            ].map(tab => {
                const active = pathname === tab.href;
                return (
                    <Link key={tab.href} href={tab.href} style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "12px", fontWeight: 600, borderRadius: "9999px", color: active ? "#131A26" : "rgba(248,250,252,0.65)", textDecoration: "none", padding: "8px 18px", background: active ? "#F8FAFC" : "transparent", transition: "all 0.15s" }}>
                        {tab.label}
                    </Link>
                );
            })}
        </div>
    );
}

const INPUT: React.CSSProperties = {
    background: "#131A26", border: "1px solid rgba(248,250,252,0.12)", borderRadius: "12px",
    padding: "10px 14px", fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "13px", color: "#F8FAFC", outline: "none",
    transition: "border-color 0.15s",
};

const ROLE_COLORS: Record<string, string> = { org_admin: "#fb923c", operator: "#F8FAFC", viewer: "rgba(248,250,252,0.65)" };
const ROLE_ICONS: Record<string, React.ReactNode> = {
    org_admin: <Crown style={{ width: 10, height: 10 }} />,
    operator:  <Shield style={{ width: 10, height: 10 }} />,
    viewer:    <Eye style={{ width: 10, height: 10 }} />,
};

export default function OrganisationPage() {
    const { user, loading } = useAuth();
    const router = useRouter();

    const [org,      setOrg]      = useState<any>(null);
    const [members,  setMembers]  = useState<any[]>([]);
    const [usage,    setUsage]    = useState<any>(null);
    const [pageLoad, setPageLoad] = useState(true);
    const [busy,     setBusy]     = useState(false);

    const [createMode, setCreateMode] = useState(false);
    const [orgName,    setOrgName]    = useState("");
    const [createErr,  setCreateErr]  = useState("");

    const [inviteEmail, setInviteEmail] = useState("");
    const [inviteRole,  setInviteRole]  = useState<"operator"|"viewer"|"org_admin">("operator");
    const [inviteToken, setInviteToken] = useState<string | null>(null);
    const [inviteErr,   setInviteErr]   = useState("");
    const [copied,      setCopied]      = useState(false);
    const [changingRole,setChangingRole]= useState<string | null>(null);

    useEffect(() => {
        if (!loading && !user) router.replace("/login");
        if (!loading && user?.is_guest) router.replace("/register");
    }, [user, loading]);

    const loadOrg = useCallback(async () => {
        setPageLoad(true);
        try {
            const res = await apiFetch("/api/v3/org/me");
            if (res.status === 404) { setOrg(null); return; }
            if (!res.ok) return;
            const list = await res.json();
            const data = Array.isArray(list) ? list[0] : list;
            if (!data) { setOrg(null); return; }
            const resolvedOrgId = data.id || data.org_id;
            setOrg({ ...data, org_id: resolvedOrgId });
            const mRes = await apiFetch(`/api/v3/org/${resolvedOrgId}/members`);
            if (mRes.ok) setMembers(await mRes.json());
        } finally { setPageLoad(false); }
    }, []);

    useEffect(() => { if (!loading && user) loadOrg(); }, [user, loading]);

    const createOrg = async (e: React.FormEvent) => {
        e.preventDefault(); setCreateErr(""); setBusy(true);
        try {
            const res = await apiFetch("/api/v3/org/create", { method: "POST", body: JSON.stringify({ name: orgName }) });
            if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Failed"); }
            await loadOrg(); setCreateMode(false); setOrgName("");
        } catch (err: any) { setCreateErr(err.message); }
        finally { setBusy(false); }
    };

    const invite = async (e: React.FormEvent) => {
        e.preventDefault(); setInviteErr(""); setInviteToken(null); setBusy(true);
        try {
            const res = await apiFetch(`/api/v3/org/${org.org_id}/invite`, { method: "POST", body: JSON.stringify({ email: inviteEmail, role: inviteRole }) });
            if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Failed"); }
            const d = await res.json();
            setInviteToken(d.invite_token); setInviteEmail("");
        } catch (err: any) { setInviteErr(err.message); }
        finally { setBusy(false); }
    };

    const changeRole = async (userId: string, role: string) => {
        setChangingRole(userId);
        try {
            await apiFetch(`/api/v3/orgs/${org.org_id}/members/${userId}/role`, { method: "PUT", body: JSON.stringify({ role }) });
            await loadOrg();
        } finally { setChangingRole(null); }
    };

    const removeMember = async (userId: string) => {
        if (!confirm("Remove this member from the organisation?")) return;
        await apiFetch(`/api/v3/orgs/${org.org_id}/members/${userId}`, { method: "DELETE" });
        useUiStore.getState().addToast("Member removed.", "success");
        await loadOrg();
    };

    const copyToken = () => {
        if (inviteToken) { navigator.clipboard.writeText(inviteToken); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    };

    if (loading || pageLoad) return (
        <div style={{ minHeight: "100vh", background: "#192233", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Loader2 style={{ width: 18, height: 18, color: "#F8FAFC", animation: "spin 1s linear infinite" }} />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );

    return (
        <div style={{ maxWidth: "820px", margin: "0 auto", padding: "40px 32px" }}>
            {/* Header */}
            <header style={{ paddingBottom: "20px", marginBottom: "8px" }}>
                <h1 style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "clamp(32px,4vw,48px)", textTransform: "uppercase", letterSpacing: "-0.01em", color: "#F8FAFC", margin: 0, lineHeight: 1 }}>Organisation</h1>
            </header>

            <TabBar />

            {/* ── No org state ─────────────────────────────────────────────── */}
            {!org ? (
                <div style={{ padding: "48px 0", borderTop: "1px solid rgba(248,250,252,0.08)", textAlign: "center" }}>
                    <Building2 style={{ width: 28, height: 28, color: "#fb923c", margin: "0 auto 14px" }} />
                    <h2 style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "24px", textTransform: "uppercase", letterSpacing: "0.02em", color: "#F8FAFC", margin: "0 0 8px" }}>No Organisation Yet</h2>
                    <p style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "14px", color: "rgba(248,250,252,0.65)", margin: "0 0 24px", lineHeight: 1.6 }}>Create an org to manage team members and API key quotas.</p>
                    {!createMode ? (
                        <button onClick={() => setCreateMode(true)}
                            style={{ background: "#F8FAFC", color: "#131A26", border: "none", borderRadius: "9999px", padding: "11px 24px", fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "13px", fontWeight: 700, cursor: "pointer" }}>
                            Create Organisation →
                        </button>
                    ) : (
                        <form onSubmit={createOrg} style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
                            {createErr && <div style={{ width: "100%", fontSize: "12px", color: "#fca5a5" }}>{createErr}</div>}
                            <input required value={orgName} onChange={e => setOrgName(e.target.value)} placeholder="Organisation name"
                                style={{ ...INPUT, width: "240px" }}
                                onFocus={e => e.currentTarget.style.borderColor = "#fb923c"}
                                onBlur={e  => e.currentTarget.style.borderColor = "rgba(248,250,252,0.12)"} />
                            <button type="submit" disabled={busy}
                                style={{ background: "#F8FAFC", color: "#131A26", border: "none", borderRadius: "9999px", padding: "10px 22px", fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "12px", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: "6px" }}>
                                {busy && <Loader2 style={{ width: 12, height: 12, animation: "spin 1s linear infinite" }} />} Create
                            </button>
                            <button type="button" onClick={() => setCreateMode(false)}
                                style={{ background: "transparent", border: "1px solid rgba(248,250,252,0.14)", borderRadius: "9999px", color: "rgba(248,250,252,0.7)", padding: "10px 18px", fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "12px", cursor: "pointer" }}>Cancel</button>
                        </form>
                    )}
                </div>
            ) : (
                <>
                    {/* ── Org summary row ───────────────────────────────────── */}
                    <div style={{ padding: "24px 0", borderTop: "1px solid rgba(248,250,252,0.08)", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "20px" }}>
                        <div>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                                <Building2 style={{ width: 15, height: 15, color: "#fb923c" }} />
                                <span style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "24px", textTransform: "uppercase", letterSpacing: "0.02em", color: "#F8FAFC" }}>{org.name}</span>
                            </div>
                            <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", color: "rgba(248,250,252,0.55)" }}>
                                {org.slug} · {(org.plan || "free").toUpperCase()} · Role: <span style={{ color: ROLE_COLORS[org.your_role] || "#F8FAFC", fontWeight: 600 }}>{(org.your_role || "").replace("_", " ")}</span>
                            </div>
                        </div>
                        {usage && (
                            <div style={{ display: "flex", gap: "28px" }}>
                                {[
                                    { label: "Members",   used: usage.members?.used,          limit: usage.members?.limit },
                                    { label: "API Keys",  used: usage.api_keys?.used,         limit: usage.api_keys?.limit },
                                    { label: "Docs / mo", used: usage.docs_this_month?.count, limit: usage.docs_this_month?.limit },
                                ].map(({ label, used, limit }) => {
                                    const pct = limit ? (used / limit) * 100 : 0;
                                    const barColor = pct >= 95 ? "#f87171" : "#fb923c";
                                    return (
                                        <div key={label} style={{ textAlign: "left", minWidth: "72px" }}>
                                            <div style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "24px", color: "#F8FAFC", lineHeight: 1 }}>
                                                {used}<span style={{ fontSize: "13px", color: "rgba(248,250,252,0.4)", fontWeight: 400 }}>/{limit}</span>
                                            </div>
                                            <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "11px", color: "rgba(248,250,252,0.55)", marginTop: "4px" }}>{label}</div>
                                            <div style={{ height: "2px", background: "rgba(248,250,252,0.1)", marginTop: "6px", borderRadius: "9999px" }}>
                                                <div style={{ height: "100%", width: `${Math.min(pct, 100)}%`, background: barColor, borderRadius: "9999px", transition: "width 0.6s ease" }} />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* ── Members list ──────────────────────────────────────── */}
                    <div style={{ padding: "24px 0", borderTop: "1px solid rgba(248,250,252,0.08)" }}>
                        <div style={{ paddingBottom: "14px", display: "flex", alignItems: "center", gap: "8px" }}>
                            <Users style={{ width: 14, height: 14, color: "#fb923c" }} />
                            <span style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "18px", textTransform: "uppercase", letterSpacing: "0.02em", color: "#F8FAFC" }}>Members</span>
                            <span style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", color: "rgba(248,250,252,0.5)", marginLeft: "auto" }}>{members.length} member{members.length !== 1 ? "s" : ""}</span>
                        </div>
                        <div>
                            {(Array.isArray(members) ? members : []).map((m, i) => (
                                <div key={m.user_id}
                                    style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px 4px", borderBottom: i < members.length - 1 ? "1px solid rgba(248,250,252,0.06)" : "none", transition: "background 0.15s" }}
                                    onMouseEnter={e => e.currentTarget.style.background = "rgba(248,250,252,0.02)"}
                                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                                    {/* Avatar */}
                                    <div style={{ width: 32, height: 32, borderRadius: "9999px", background: "#131A26", border: "1px solid rgba(248,250,252,0.16)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                        <span style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "13px", color: "#fb923c" }}>{(m.full_name || "?")[0].toUpperCase()}</span>
                                    </div>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "13.5px", color: "#F8FAFC", fontWeight: 600 }}>{m.full_name}</div>
                                        <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", color: "rgba(248,250,252,0.5)" }}>{m.email}</div>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                        {org.your_role === "org_admin" && m.user_id !== user?.user_id ? (
                                            <select value={m.role} onChange={e => changeRole(m.user_id, e.target.value)} disabled={changingRole === m.user_id}
                                                style={{ background: "#131A26", border: `1px solid ${ROLE_COLORS[m.role] || "rgba(248,250,252,0.2)"}40`, borderRadius: "9999px", color: ROLE_COLORS[m.role] || "#F8FAFC", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "11px", fontWeight: 600, padding: "5px 12px", cursor: "pointer", outline: "none" }}>
                                                {["org_admin","operator","viewer"].map(r => <option key={r} value={r} style={{ background: "#131A26" }}>{r.replace("_", " ")}</option>)}
                                            </select>
                                        ) : (
                                            <span style={{ display: "flex", alignItems: "center", gap: "5px", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "11px", fontWeight: 600, color: ROLE_COLORS[m.role] || "#F8FAFC", padding: "4px 10px", borderRadius: "9999px", border: "1px solid rgba(248,250,252,0.12)" }}>
                                                {ROLE_ICONS[m.role]} {(m.role || "").replace("_", " ")}
                                            </span>
                                        )}
                                        {org.your_role === "org_admin" && m.user_id !== user?.user_id && (
                                            <button onClick={() => removeMember(m.user_id)}
                                                style={{ background: "none", border: "none", color: "rgba(248,250,252,0.4)", padding: "5px", cursor: "pointer", display: "flex", transition: "color 0.15s" }}
                                                onMouseEnter={e => { e.currentTarget.style.color = "#f87171"; }}
                                                onMouseLeave={e => { e.currentTarget.style.color = "rgba(248,250,252,0.4)"; }}>
                                                <Trash2 style={{ width: 13, height: 13 }} />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                            {members.length === 0 && (
                                <div style={{ padding: "24px", textAlign: "center", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "13px", color: "rgba(248,250,252,0.45)" }}>No members yet</div>
                            )}
                        </div>
                    </div>

                    {/* ── Invite (org_admin only) ───────────────────────────── */}
                    {org.your_role === "org_admin" && (
                        <div style={{ padding: "24px 0", borderTop: "1px solid rgba(248,250,252,0.08)" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
                                <Plus style={{ width: 14, height: 14, color: "#fb923c" }} />
                                <span style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "18px", textTransform: "uppercase", letterSpacing: "0.02em", color: "#F8FAFC" }}>Invite Member</span>
                            </div>
                            {inviteToken ? (
                                <div>
                                    <div style={{ padding: "14px 18px", background: "rgba(251,146,60,0.08)", borderLeft: "2px solid #fb923c", marginBottom: "14px" }}>
                                        <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", fontWeight: 600, color: "#fb923c", marginBottom: "8px" }}>Invite created — share this token with the invitee</div>
                                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                            <code style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "11px", color: "#F8FAFC", background: "#131A26", padding: "8px 12px", borderRadius: "10px", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", border: "1px solid rgba(248,250,252,0.12)" }}>{inviteToken}</code>
                                            <button onClick={copyToken}
                                                style={{ background: "#F8FAFC", color: "#131A26", border: "none", borderRadius: "9999px", padding: "8px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: "4px", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", fontWeight: 700, flexShrink: 0 }}>
                                                {copied ? <Check style={{ width: 12, height: 12 }} /> : <Copy style={{ width: 12, height: 12 }} />}
                                                {copied ? "Copied" : "Copy"}
                                            </button>
                                        </div>
                                        <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "11px", color: "rgba(248,250,252,0.5)", marginTop: "8px" }}>
                                            Share this token directly with the invitee to join your workspace.
                                        </div>
                                    </div>
                                    <button onClick={() => setInviteToken(null)}
                                        style={{ background: "transparent", border: "1px solid rgba(248,250,252,0.14)", borderRadius: "9999px", color: "rgba(248,250,252,0.7)", padding: "8px 16px", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", cursor: "pointer" }}>
                                        New Invite
                                    </button>
                                </div>
                            ) : (
                                <form onSubmit={invite} style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-end" }}>
                                    {inviteErr && <div style={{ width: "100%", fontFamily: 'var(--font-geist-mono), monospace', fontSize: "10px", color: "#fca5a5" }}>{inviteErr}</div>}
                                    <div style={{ flex: "1 1 200px" }}>
                                        <label style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "7px", letterSpacing: "0.18em", textTransform: "uppercase", color: "rgba(248,250,252,0.35)", display: "block", marginBottom: "5px" }}>Email</label>
                                        <input type="email" required value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="colleague@company.com"
                                            style={{ ...INPUT, width: "100%" }}
                                            onFocus={e => e.currentTarget.style.borderColor = "rgba(248,250,252,0.5)"}
                                            onBlur={e  => e.currentTarget.style.borderColor = "rgba(248,250,252,0.12)"} />
                                    </div>
                                    <div>
                                        <label style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "7px", letterSpacing: "0.18em", textTransform: "uppercase", color: "rgba(248,250,252,0.35)", display: "block", marginBottom: "5px" }}>Role</label>
                                        <select value={inviteRole} onChange={e => setInviteRole(e.target.value as any)}
                                            style={{ ...INPUT, cursor: "pointer", outline: "none" }}>
                                            {["operator","viewer","org_admin"].map(r => <option key={r} value={r} style={{ background: "#192233" }}>{r.replace("_", " ")}</option>)}
                                        </select>
                                    </div>
                                    <button type="submit" disabled={busy || !inviteEmail}
                                        style={{ background: busy || !inviteEmail ? "rgba(248,250,252,0.5)" : "#F8FAFC", color: "#131A26", border: "none", padding: "9px 18px", fontFamily: 'var(--font-geist-mono), monospace', fontSize: "9px", letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 700, cursor: busy || !inviteEmail ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: "6px" }}>
                                        {busy && <Loader2 style={{ width: 11, height: 11, animation: "spin 1s linear infinite" }} />}
                                        Send Invite →
                                    </button>
                                </form>
                            )}
                        </div>
                    )}
                </>
            )}
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}