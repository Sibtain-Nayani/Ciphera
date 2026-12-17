"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { Key, Plus, Trash2, Loader2, Copy, Check, BarChart3, RefreshCw } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { useUiStore } from "@/store/uiStore";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Tooltip } from "@/components/ui/Tooltip";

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
    width: "100%", background: "#131A26",
    border: "1px solid rgba(248,250,252,0.12)",
    borderRadius: "12px",
    padding: "10px 14px",
    fontFamily: "var(--font-geist-sans), sans-serif",
    fontSize: "13px", color: "#F8FAFC",
    outline: "none", boxSizing: "border-box",
    transition: "border-color 0.15s",
};

export default function ApiKeysPage() {
    const { user, loading } = useAuth();
    const router = useRouter();

    const [keys,      setKeys]      = useState<any[]>([]);
    const [pageLoad,  setPageLoad]  = useState(true);
    const [creating,  setCreating]  = useState(false);
    const [newKey,    setNewKey]    = useState<string | null>(null);
    const [copied,    setCopied]    = useState<string | null>(null);
    const [busy,      setBusy]      = useState(false);
    const [error,     setError]     = useState("");
    const [showUsage, setShowUsage] = useState<string | null>(null);
    const [usageData, setUsageData] = useState<any>(null);
    const [revokeKeyId, setRevokeKeyId] = useState<string | null>(null);

    const [name,    setName]    = useState("");
    const [desc,    setDesc]    = useState("");
    const [expDays, setExpDays] = useState("");
    const [rpm,     setRpm]     = useState("60");

    useEffect(() => {
        if (!loading && !user) router.replace("/login");
        if (!loading && user?.is_guest) router.replace("/register");
    }, [user, loading]);

    const loadKeys = useCallback(async () => {
        setPageLoad(true);
        try {
            const res = await apiFetch("/api/v3/keys/list");
            if (res.ok) { const d = await res.json(); setKeys(d.keys || []); }
        } finally { setPageLoad(false); }
    }, []);

    useEffect(() => { if (!loading && user) loadKeys(); }, [user, loading]);

    const createKey = async (e: React.FormEvent) => {
        e.preventDefault(); setError(""); setBusy(true);
        try {
            const body: any = { name, description: desc, rate_limit_rpm: parseInt(rpm) || 60 };
            if (expDays) body.expires_in_days = parseInt(expDays);
            const res = await apiFetch("/api/v3/keys/create", { method: "POST", body: JSON.stringify(body) });
            if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Failed"); }
            const d = await res.json();
            setNewKey(d.api_key);
            setCreating(false); setName(""); setDesc(""); setExpDays(""); setRpm("60");
            await loadKeys();
        } catch (err: any) { setError(err.message); }
        finally { setBusy(false); }
    };

    const confirmRevokeKey = async () => {
        if (!revokeKeyId) return;
        try {
            await apiFetch(`/api/v3/keys/${revokeKeyId}`, { method: "DELETE" });
            // Optimistically remove from UI immediately
            setKeys(prev => prev.filter(k => k.key_id !== revokeKeyId));
            useUiStore.getState().addToast("Key revoked.", "success");
            // Also re-fetch for backend consistency
            await loadKeys();
        } catch {
            useUiStore.getState().addToast("Failed to revoke key.", "error");
        } finally {
            setRevokeKeyId(null);
        }
    };

    const loadUsage = async (keyId: string) => {
        if (showUsage === keyId) { setShowUsage(null); setUsageData(null); return; }
        setShowUsage(keyId);
        const res = await apiFetch(`/api/v3/keys/${keyId}/usage`);
        if (res.ok) setUsageData(await res.json());
    };

    const copyText = async (text: string, id: string) => {
        await navigator.clipboard.writeText(text);
        setCopied(id); setTimeout(() => setCopied(null), 2000);
    };

    if (loading || pageLoad) return (
        <div style={{ minHeight: "100vh", background: "#192233", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Loader2 style={{ width: 18, height: 18, color: "#F8FAFC", animation: "spin 1s linear infinite" }} />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );

    return (
        <div style={{ maxWidth: "820px", margin: "0 auto", padding: "40px 32px", cursor: "none" }}>
            {/* Header */}
            <header style={{ paddingBottom: "20px", marginBottom: "8px" }}>
                <h1 style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "clamp(32px,4vw,48px)", textTransform: "uppercase", letterSpacing: "-0.01em", color: "#F8FAFC", margin: 0, lineHeight: 1 }}>API Keys</h1>
            </header>

            <TabBar />

            {/* New key reveal banner */}
            {newKey && (
                <div style={{ padding: "16px 20px", background: "rgba(251,146,60,0.08)", borderLeft: "2px solid #fb923c", marginBottom: "24px" }}>
                    <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", fontWeight: 600, color: "#fb923c", marginBottom: "10px" }}>Key created — copy it now, it will not be shown again</div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <code style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "12px", color: "#F8FAFC", background: "#131A26", padding: "9px 12px", borderRadius: "10px", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", border: "1px solid rgba(248,250,252,0.12)" }}>{newKey}</code>
                        <button onClick={() => copyText(newKey, "new")}
                            style={{ background: "#F8FAFC", color: "#131A26", border: "none", borderRadius: "9999px", padding: "9px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: "5px", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", fontWeight: 700, flexShrink: 0 }}>
                            {copied === "new" ? <Check style={{ width: 12, height: 12 }} /> : <Copy style={{ width: 12, height: 12 }} />}
                            {copied === "new" ? "Copied!" : "Copy"}
                        </button>
                    </div>
                    <button onClick={() => setNewKey(null)} style={{ marginTop: "10px", background: "none", border: "none", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "11px", color: "rgba(248,250,252,0.5)", cursor: "pointer" }}>Dismiss</button>
                </div>
            )}

            {/* Actions row */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: "20px", borderTop: "1px solid rgba(248,250,252,0.08)", marginBottom: "16px" }}>
                <span style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "13px", color: "rgba(248,250,252,0.55)", fontWeight: 500 }}>{keys.length} key{keys.length !== 1 ? "s" : ""}</span>
                <div style={{ display: "flex", gap: "8px" }}>
                    <button onClick={loadKeys}
                        style={{ display: "flex", alignItems: "center", gap: "6px", background: "transparent", border: "1px solid rgba(248,250,252,0.14)", borderRadius: "9999px", color: "rgba(248,250,252,0.7)", padding: "8px 14px", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", cursor: "pointer", transition: "all 0.15s", fontWeight: 500 }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = "#fb923c"; e.currentTarget.style.color = "#F8FAFC"; }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(248,250,252,0.14)"; e.currentTarget.style.color = "rgba(248,250,252,0.7)"; }}>
                        <RefreshCw style={{ width: 12, height: 12 }} /> Refresh
                    </button>
                    <button onClick={() => setCreating(!creating)}
                        style={{ display: "flex", alignItems: "center", gap: "6px", background: creating ? "transparent" : "#F8FAFC", color: creating ? "#F8FAFC" : "#131A26", border: creating ? "1px solid rgba(248,250,252,0.25)" : "none", borderRadius: "9999px", padding: "8px 18px", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", fontWeight: 700, cursor: "pointer", transition: "all 0.15s" }}>
                        <Plus style={{ width: 13, height: 13 }} />
                        {creating ? "Cancel" : "New Key"}
                    </button>
                </div>
            </div>

            {/* Create form */}
            {creating && (
                <div style={{ padding: "24px 0", borderBottom: "1px solid rgba(248,250,252,0.08)", marginBottom: "20px" }}>
                    <div style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "18px", textTransform: "uppercase", color: "#F8FAFC", marginBottom: "16px" }}>Generate New Key</div>
                    {error && (
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 14px", borderRadius: "12px", background: "rgba(185,28,28,0.1)", border: "1px solid rgba(185,28,28,0.3)", marginBottom: "14px" }}>
                            <span style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", color: "#fca5a5" }}>{error}</span>
                        </div>
                    )}
                    <form onSubmit={createKey} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                        {[
                            { label: "Key Name *", val: name, set: setName, req: true,  ph: "e.g. Production Integration" },
                            { label: "Description", val: desc, set: setDesc, req: false, ph: "Optional note" },
                        ].map(({ label, val, set, req, ph }) => (
                            <div key={label}>
                                <label style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", color: "rgba(248,250,252,0.7)", display: "block", marginBottom: "6px", fontWeight: 500 }}>{label}</label>
                                <input type="text" required={req} value={val} onChange={e => set(e.target.value)} placeholder={ph} style={INPUT}
                                    onFocus={e => e.currentTarget.style.borderColor = "#fb923c"}
                                    onBlur={e  => e.currentTarget.style.borderColor = "rgba(248,250,252,0.12)"} />
                            </div>
                        ))}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                            {[
                                { label: "Rate Limit (req/min)", val: rpm,     set: setRpm,     ph: "60"    },
                                { label: "Expires in days",      val: expDays, set: setExpDays, ph: "Never" },
                            ].map(({ label, val, set, ph }) => (
                                <div key={label}>
                                    <label style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", color: "rgba(248,250,252,0.7)", display: "block", marginBottom: "6px", fontWeight: 500 }}>{label}</label>
                                    <input type="number" value={val} onChange={e => set(e.target.value)} placeholder={ph} style={INPUT}
                                        onFocus={e => e.currentTarget.style.borderColor = "#fb923c"}
                                        onBlur={e  => e.currentTarget.style.borderColor = "rgba(248,250,252,0.12)"} />
                                </div>
                            ))}
                        </div>
                        <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
                            <button type="submit" disabled={busy || !name.trim()}
                                style={{ background: busy || !name.trim() ? "rgba(248,250,252,0.5)" : "#F8FAFC", color: "#131A26", border: "none", borderRadius: "9999px", padding: "10px 22px", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", fontWeight: 700, cursor: busy || !name.trim() ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: "6px" }}>
                                {busy && <Loader2 style={{ width: 12, height: 12, animation: "spin 1s linear infinite" }} />}
                                Generate →
                            </button>
                            <button type="button" onClick={() => { setCreating(false); setError(""); }}
                                style={{ background: "transparent", border: "1px solid rgba(248,250,252,0.14)", borderRadius: "9999px", color: "rgba(248,250,252,0.7)", padding: "10px 18px", fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", cursor: "pointer" }}>
                                Cancel
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Keys list */}
            {keys.length === 0 ? (
                <div style={{ padding: "56px 24px", textAlign: "center" }}>
                    <Key style={{ width: 24, height: 24, color: "rgba(248,250,252,0.25)", margin: "0 auto 12px" }} />
                    <p style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "13px", color: "rgba(248,250,252,0.5)", margin: 0 }}>No API keys yet</p>
                </div>
            ) : (
                <div>
                    {/* Table header */}
                    <div style={{ display: "grid", gridTemplateColumns: "2fr 80px 80px 80px 100px 70px", gap: "0", padding: "10px 4px", borderBottom: "1px solid rgba(248,250,252,0.08)" }}>
                        {["Key", "Status", "Rate", "Requests", "Last Used", ""].map((h, i) => (
                                <div key={i} style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "11px", color: "rgba(248,250,252,0.5)", textAlign: i > 1 ? "center" : "left", fontWeight: 600 }}>{h}</div>
                        ))}
                    </div>

                    {keys.map((k, i) => (
                        <React.Fragment key={k.key_id}>
                            <div
                                style={{ display: "grid", gridTemplateColumns: "2fr 80px 80px 80px 100px 70px", gap: "0", padding: "14px 4px", borderBottom: i < keys.length - 1 || showUsage === k.key_id ? "1px solid rgba(248,250,252,0.06)" : "none", alignItems: "center", transition: "background 0.15s", cursor: "default", position: "relative" }}
                                onMouseEnter={e => e.currentTarget.style.background = "rgba(248,250,252,0.02)"}
                                onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "13.5px", color: "#F8FAFC", fontWeight: 600, marginBottom: "2px" }}>{k.name}</div>
                                    <div style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "11px", color: "rgba(248,250,252,0.45)" }}>{k.key_prefix}</div>
                                </div>
                                <div>
                                    <span style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "11px", fontWeight: 600, color: k.is_active ? "#fb923c" : "#f87171" }}>
                                        {k.is_active ? "Active" : "Revoked"}
                                    </span>
                                </div>
                                <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12.5px", color: "#F8FAFC", textAlign: "center", fontWeight: 500 }}>{k.rate_limit_rpm}/m</div>
                                <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12.5px", color: "#F8FAFC", textAlign: "center", fontWeight: 500 }}>{k.request_count.toLocaleString()}</div>
                                <div style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: "12px", color: "rgba(248,250,252,0.6)", textAlign: "center" }}>
                                    {k.last_used_at ? new Date(k.last_used_at).toLocaleDateString() : "Never"}
                                </div>
                                <div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}>
                                    <Tooltip content="Usage" position="top">
                                        <button onClick={() => loadUsage(k.key_id)}
                                            style={{ background: showUsage === k.key_id ? "rgba(248,250,252,0.08)" : "none", border: `1px solid ${showUsage === k.key_id ? "rgba(248,250,252,0.3)" : "transparent"}`, color: showUsage === k.key_id ? "#F8FAFC" : "rgba(248,250,252,0.3)", padding: "4px 6px", cursor: "pointer", display: "flex", transition: "all 0.15s" }}
                                            onMouseEnter={e => { if (showUsage !== k.key_id) e.currentTarget.style.color = "#F8FAFC"; }}
                                            onMouseLeave={e => { if (showUsage !== k.key_id) e.currentTarget.style.color = "rgba(248,250,252,0.3)"; }}>
                                            <BarChart3 style={{ width: 12, height: 12 }} />
                                        </button>
                                    </Tooltip>
                                    {k.is_active && (
                                        <Tooltip content="Revoke" position="top">
                                            <button onClick={() => setRevokeKeyId(k.key_id)}
                                                style={{ background: "none", border: "1px solid transparent", color: "rgba(248,250,252,0.22)", padding: "4px 6px", cursor: "pointer", display: "flex", transition: "all 0.15s" }}
                                                onMouseEnter={e => { e.currentTarget.style.color = "#fca5a5"; e.currentTarget.style.borderColor = "rgba(248,113,113,0.2)"; }}
                                                onMouseLeave={e => { e.currentTarget.style.color = "rgba(248,250,252,0.22)"; e.currentTarget.style.borderColor = "transparent"; }}>
                                                <Trash2 style={{ width: 12, height: 12 }} />
                                            </button>
                                        </Tooltip>
                                    )}
                                </div>
                            </div>

                            {/* Usage panel */}
                            {showUsage === k.key_id && usageData && (
                                <div style={{ padding: "14px 20px", background: "rgba(248,250,252,0.02)", borderBottom: i < keys.length - 1 ? "1px solid rgba(248,250,252,0.05)" : "none" }}>
                                    <div style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "8px", letterSpacing: "0.18em", textTransform: "uppercase", color: "rgba(248,250,252,0.3)", marginBottom: "10px" }}>Usage — Last 7 Days</div>
                                    <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
                                        <div>
                                            <div style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "7px", letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(248,250,252,0.25)", marginBottom: "6px" }}>Daily Calls</div>
                                            <div style={{ display: "flex", alignItems: "flex-end", gap: "3px", height: "28px" }}>
                                                {(usageData.daily_volume || []).map((d: any) => {
                                                    const maxC = Math.max(...(usageData.daily_volume || []).map((x: any) => x.calls), 1);
                                                    const h    = Math.max(2, (d.calls / maxC) * 28);
                                                    return <div key={d.day} title={`${d.day}: ${d.calls}`} style={{ width: "10px", height: `${h}px`, background: "#F8FAFC", opacity: 0.6 }} />;
                                                })}
                                            </div>
                                        </div>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "7px", letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(248,250,252,0.25)", marginBottom: "6px" }}>By Endpoint</div>
                                            {(usageData.by_endpoint || []).map((ep: any) => (
                                                <div key={ep.endpoint} style={{ display: "flex", justifyContent: "space-between", gap: "16px", marginBottom: "4px" }}>
                                                    <span style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "9px", color: "#F8FAFC" }}>{ep.endpoint}</span>
                                                    <span style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "9px", color: "rgba(248,250,252,0.4)" }}>{ep.calls} calls · {Math.round(ep.avg_ms)}ms avg</span>
                                                </div>
                                            ))}
                                            {!usageData.by_endpoint?.length && (
                                                <span style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: "9px", color: "rgba(248,250,252,0.3)" }}>No requests in last 7 days</span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </React.Fragment>
                    ))}
                </div>
            )}
            <ConfirmModal
                isOpen={!!revokeKeyId}
                title="Revoke API Key"
                message="Are you sure you want to revoke this API key? Any applications currently using it will be denied access instantly. This action cannot be undone."
                confirmText="Revoke Key"
                onConfirm={confirmRevokeKey}
                onCancel={() => setRevokeKeyId(null)}
            />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}