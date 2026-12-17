"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, AlertCircle, Loader2, UserX } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { CipheraAuthShell } from "@/components/auth/CipheraAuthShell";

function GoogleButton({ loading, onClick }: { loading: boolean; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} disabled={loading}
            style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", padding: "11px 18px", background: "#192233", border: "1px solid rgba(248,250,252,0.14)", borderRadius: "9999px", cursor: loading ? "not-allowed" : "pointer", transition: "all 0.15s", opacity: loading ? 0.6 : 1 }}
            onMouseEnter={e => { if (!loading) e.currentTarget.style.borderColor = "rgba(251,146,60,0.6)"; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(248,250,252,0.14)"; }}>
            {loading ? (
                <Loader2 style={{ width: 16, height: 16, color: "#F8FAFC", animation: "spin 1s linear infinite" }} />
            ) : (
                <svg width="16" height="16" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
            )}
            <span style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "13px", color: "#F8FAFC", fontWeight: 500 }}>
                {loading ? "Connecting…" : "Continue with Google"}
            </span>
        </button>
    );
}

function Divider({ label = "or" }: { label?: string }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "4px 0" }}>
            <div style={{ flex: 1, height: "1px", background: "rgba(248,250,252,0.08)" }} />
            <span style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "11px", letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(248,250,252,0.4)" }}>{label}</span>
            <div style={{ flex: 1, height: "1px", background: "rgba(248,250,252,0.08)" }} />
        </div>
    );
}

export default function RegisterPage() {
    const { register, loginAsGuest, user, loading, isGuest } = useAuth();
    const router = useRouter();

    const [fullName,   setFullName]   = useState("");
    const [email,      setEmail]      = useState("");
    const [password,   setPassword]   = useState("");
    const [showPass,   setShowPass]   = useState(false);
    const [error,      setError]      = useState("");
    const [busy,       setBusy]       = useState(false);
    const [googleBusy, setGoogleBusy] = useState(false);
    const [showForm,   setShowForm]   = useState(false);

    useEffect(() => { if (!loading && user && !isGuest) router.replace("/dashboard"); }, [user, loading, isGuest, router]);

    // Password strength
    const strength = password.length === 0 ? 0
        : password.length < 8 ? 1
        : (password.length < 12 && !/[^a-zA-Z0-9]/.test(password)) ? 2
        : 3;
    const strengthColor = ["transparent", "#ef4444", "#F8FAFC", "#22c55e"][strength];
    const strengthLabel = ["", "WEAK", "MODERATE", "STRONG"][strength];

    const inputStyle: React.CSSProperties = {
        width: "100%", background: "#192233",
        border: "1px solid rgba(248,250,252,0.12)",
        borderRadius: "12px",
        padding: "11px 14px",
        fontFamily: "var(--font-geist-sans), sans-serif",
        fontSize: "13px", color: "#F8FAFC", outline: "none",
        boxSizing: "border-box", transition: "border-color 0.15s",
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
        setError(""); setBusy(true);
        try {
            // AuthContext.register() now sets the cookie and clears guest session internally
            await register(email.trim(), password, fullName.trim());
            router.replace("/dashboard");
        } catch (err: any) {
            setError(err.message || "Registration failed.");
        } finally { setBusy(false); }
    };

    const handleGoogle = async () => {
        setError(""); setGoogleBusy(true);
        try {
            const res  = await fetch(api('/api/v3/auth/google/init'));
            const data = await res.json();
            if (res.ok && data.url) {
                window.location.href = data.url;
            } else {
                throw new Error(data.detail || "Google OAuth is not configured on this server.");
            }
        } catch (err: any) {
            setError(err.message || "Could not connect to Google. Try again.");
            setGoogleBusy(false);
        }
    };

    const handleGuest = () => {
        loginAsGuest();
        window.location.href = "/dashboard";
    };

    return (
        <CipheraAuthShell>
                    {!showForm ? (
                        <>
                            <div style={{ marginBottom: "24px", textAlign: "left" }}>
                                <h1 style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "30px", textTransform: "uppercase", letterSpacing: "-0.01em", color: "#F8FAFC", margin: 0, marginBottom: "4px" }}>Get Started</h1>
                                <p style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "13px", color: "rgba(248,250,252,0.55)", margin: 0 }}>Choose how you'd like to continue</p>
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                                <button onClick={() => setShowForm(true)}
                                    style={{ width: "100%", background: "#F8FAFC", color: "#131A26", border: "none", borderRadius: "9999px", padding: "12px 24px", fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "14px", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "opacity 0.15s" }}
                                    onMouseEnter={e => e.currentTarget.style.opacity = "0.9"}
                                    onMouseLeave={e => e.currentTarget.style.opacity = "1"}>
                                    Create Account
                                </button>
                                <button onClick={handleGuest}
                                    style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "11px 18px", background: "transparent", border: "1px solid rgba(248,250,252,0.1)", borderRadius: "9999px", cursor: "pointer", transition: "all 0.15s" }}
                                    onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(251,146,60,0.45)"; e.currentTarget.style.background = "rgba(248,250,252,0.03)"; }}
                                    onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(248,250,252,0.1)"; e.currentTarget.style.background = "transparent"; }}>
                                    <UserX style={{ width: 14, height: 14, color: "#fb923c" }} />
                                    <span style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "13px", fontWeight: 500, color: "rgba(248,250,252,0.8)" }}>Try as Guest</span>
                                </button>
                            </div>
                        </>
                    ) : (
                        <>
                            <div style={{ marginBottom: "22px", textAlign: "left" }}>
                                <h1 style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "30px", textTransform: "uppercase", letterSpacing: "-0.01em", color: "#F8FAFC", margin: 0, marginBottom: "4px" }}>Create Account</h1>
                                <p style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "13px", color: "rgba(248,250,252,0.55)", margin: 0 }}>Start your workspace in seconds</p>
                            </div>

                            {/* Error */}
                            {error && (
                                <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 14px", background: "rgba(185,28,28,0.12)", border: "1px solid rgba(185,28,28,0.35)", borderRadius: "12px", marginBottom: "18px" }}>
                                    <AlertCircle style={{ width: 14, height: 14, color: "#f87171", flexShrink: 0 }} />
                                    <span style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "12px", color: "#fca5a5" }}>{error}</span>
                                </div>
                            )}

                            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                                {[
                                    { label: "Full Name",     type: "text",  val: fullName, set: setFullName, auto: "name",  ph: "Your full name"  },
                                    { label: "Email Address", type: "email", val: email,    set: setEmail,    auto: "email", ph: "you@company.com" },
                                ].map(({ label, type, val, set, auto, ph }) => (
                                    <div key={label}>
                                        <label style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "12px", color: "rgba(248,250,252,0.7)", display: "block", marginBottom: "6px", fontWeight: 500 }}>{label}</label>
                                        <input type={type} required autoComplete={auto} value={val}
                                            onChange={e => set(e.target.value)}
                                            style={inputStyle} placeholder={ph}
                                            onFocus={e => e.currentTarget.style.borderColor = "#fb923c"}
                                            onBlur={e  => e.currentTarget.style.borderColor = "rgba(248,250,252,0.12)"} />
                                    </div>
                                ))}

                                <div>
                                    <label style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "12px", color: "rgba(248,250,252,0.7)", display: "block", marginBottom: "6px", fontWeight: 500 }}>Password</label>
                                    <div style={{ position: "relative" }}>
                                        <input type={showPass ? "text" : "password"} required autoComplete="new-password"
                                            value={password} onChange={e => setPassword(e.target.value)}
                                            style={{ ...inputStyle, padding: "11px 40px 11px 14px" }} placeholder="Min. 8 characters"
                                            onFocus={e => e.currentTarget.style.borderColor = "#fb923c"}
                                            onBlur={e  => e.currentTarget.style.borderColor = "rgba(248,250,252,0.12)"} />
                                        <button type="button" onClick={() => setShowPass(v => !v)}
                                            style={{ position: "absolute", right: "12px", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "rgba(248,250,252,0.45)", padding: 0, display: "flex" }}>
                                            {showPass ? <EyeOff style={{ width: 15, height: 15 }} /> : <Eye style={{ width: 15, height: 15 }} />}
                                        </button>
                                    </div>
                                    {password.length > 0 && (
                                        <div style={{ marginTop: "6px" }}>
                                            <div style={{ height: "2px", background: "rgba(248,250,252,0.08)", display: "flex", gap: "2px" }}>
                                                {[1,2,3].map(i => (
                                                    <div key={i} style={{ flex: 1, background: i <= strength ? strengthColor : "transparent", transition: "background 0.2s" }} />
                                                ))}
                                            </div>
                                            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "3px" }}>
                                                <span style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "10px", fontWeight: 600, color: strengthColor, textTransform: "uppercase" }}>{strengthLabel}</span>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <button type="submit" disabled={busy || googleBusy}
                                    style={{ background: (busy || googleBusy) ? "rgba(248,250,252,0.55)" : "#F8FAFC", color: "#131A26", border: "none", borderRadius: "9999px", padding: "12px 24px", fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "14px", fontWeight: 700, cursor: (busy || googleBusy) ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", transition: "opacity 0.15s", marginTop: "6px" }}
                                    onMouseEnter={e => { if (!busy && !googleBusy) e.currentTarget.style.opacity = "0.9"; }}
                                    onMouseLeave={e => { if (!busy && !googleBusy) e.currentTarget.style.opacity = "1"; }}>
                                    {busy && <Loader2 style={{ width: 16, height: 16, animation: "spin 1s linear infinite" }} />}
                                    {busy ? "Creating Account…" : "Create Account"}
                                </button>
                            </form>

                            <p style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "11px", color: "rgba(248,250,252,0.45)", textAlign: "center", marginTop: "14px", marginBottom: "12px" }}>
                                By continuing, you agree to <Link href="/terms" style={{ color: "#F8FAFC", textDecoration: "none" }}>Terms</Link> & <Link href="/privacy" style={{ color: "#F8FAFC", textDecoration: "none" }}>Privacy Policy</Link>.
                            </p>

                            <Divider label="or" />

                            <div style={{ marginTop: "14px" }}>
                                <GoogleButton loading={googleBusy} onClick={handleGoogle} />
                            </div>
                        </>
                    )}

                    <div style={{ maxWidth: "240px", width: "100%", margin: "20px auto 0", paddingTop: "16px", borderTop: "1px solid rgba(248,250,252,0.08)", display: "flex", justifyContent: "center", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "12px", color: "rgba(248,250,252,0.5)" }}>Have an account?</span>
                        <Link href="/login" style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "13px", fontWeight: 600, color: "#fb923c", textDecoration: "none" }}>Sign In →</Link>
                    </div>
        </CipheraAuthShell>
    );
}