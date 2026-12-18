"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Key, Plus, Copy, Webhook, Send, CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/layout/Logo";

function DemoCursor({ x, y, clicking }: { x: string; y: string; clicking?: boolean }) {
    return (
        <div
            aria-hidden="true"
            style={{
                position: "absolute",
                left: x,
                top: y,
                zIndex: 20,
                pointerEvents: "none",
                transition: "left 0.75s cubic-bezier(0.22, 1, 0.36, 1), top 0.75s cubic-bezier(0.22, 1, 0.36, 1), transform 0.15s ease",
                transform: clicking ? "scale(0.86)" : "scale(1)",
            }}
        >
            {clicking && (
                <span
                    style={{
                        position: "absolute",
                        top: "-6px",
                        left: "-6px",
                        width: "18px",
                        height: "18px",
                        borderRadius: "50%",
                        border: "1.5px solid #fb923c",
                        opacity: 0.75,
                    }}
                />
            )}
            <svg width="20" height="22" viewBox="0 0 20 22" fill="none">
                <path
                    d="M2.5 1.5L17.5 11.2L10.2 12.6L6.6 19.5L2.5 1.5Z"
                    fill="#F8FAFC"
                    stroke="#131A26"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                />
            </svg>
        </div>
    );
}

function ApiDemoVisual() {
    const [step, setStep] = useState<0 | 1 | 2>(0);

    useEffect(() => {
        const timer = setInterval(() => {
            setStep((s) => ((s + 1) % 3) as 0 | 1 | 2);
        }, 1800);
        return () => clearInterval(timer);
    }, []);

    const cursorPos =
        step === 0 ? { x: "76%", y: "14%", click: false }
        : step === 1 ? { x: "76%", y: "14%", click: true }
        : { x: "83%", y: "52%", click: true };

    return (
        <div
            style={{
                width: "390px",
                flexShrink: 0,
                background: "#131A26",
                borderRadius: "18px",
                padding: "20px 22px",
                position: "relative",
                border: "1px solid rgba(248, 250, 252, 0.1)",
                overflow: "hidden",
            }}
        >
            <DemoCursor x={cursorPos.x} y={cursorPos.y} clicking={cursorPos.click} />

            {/* Top header matching /account/api-keys */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: "14px", borderBottom: "1px solid rgba(248,250,252,0.08)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <Key style={{ width: 14, height: 14, color: "#fb923c" }} />
                    <span style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "18px", letterSpacing: "0.02em", color: "#F8FAFC" }}>
                        API KEYS
                    </span>
                </div>
                <span
                    style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        padding: "5px 12px",
                        borderRadius: "9999px",
                        background: step === 1 ? "#fb923c" : "#F8FAFC",
                        color: "#131A26",
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        fontSize: "11px",
                        fontWeight: 700,
                        transition: "background 0.2s ease",
                    }}
                >
                    <Plus style={{ width: 11, height: 11 }} />
                    New Key
                </span>
            </div>

            {/* Key list row matching actual site */}
            <div style={{ padding: "14px 0", borderBottom: "1px solid rgba(248,250,252,0.08)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                <div>
                    <div style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "12.5px", fontWeight: 600, color: "#F8FAFC" }}>
                        Production Pipeline
                    </div>
                    <div style={{ fontFamily: "var(--font-geist-mono), monospace", fontSize: "10.5px", color: "rgba(248,250,252,0.5)", marginTop: "2px" }}>
                        ck_live_84a2•••• · 60 req/m
                    </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "10.5px", fontWeight: 600, color: "#fb923c" }}>
                        Active
                    </span>
                    <span
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            padding: "4px 10px",
                            borderRadius: "9999px",
                            border: step === 2 ? "1px solid #fb923c" : "1px solid rgba(248,250,252,0.16)",
                            color: step === 2 ? "#fb923c" : "#F8FAFC",
                            fontFamily: "var(--font-geist-sans), sans-serif",
                            fontSize: "10px",
                            fontWeight: 600,
                            transition: "all 0.2s ease",
                        }}
                    >
                        {step === 2 ? <Check style={{ width: 10, height: 10 }} /> : <Copy style={{ width: 10, height: 10 }} />}
                        {step === 2 ? "Copied" : "Copy"}
                    </span>
                </div>
            </div>

            {/* Live endpoint output */}
            <div style={{ marginTop: "14px", borderLeft: "2px solid #fb923c", paddingLeft: "12px" }}>
                <div style={{ fontFamily: "var(--font-geist-mono), monospace", fontSize: "10px", color: "rgba(248,250,252,0.5)", marginBottom: "6px" }}>
                    POST /api/v3/public/redact
                </div>
                <div style={{ fontFamily: "var(--font-geist-mono), monospace", fontSize: "11px", color: "#F8FAFC", lineHeight: 1.55 }}>
                    {`{ "redacted": "Aadhaar: `}<span style={{ color: "#fb923c" }}>[AADHAAR_1]</span>{`", "ms": 34 }`}
                </div>
            </div>
        </div>
    );
}

function WebhookDemoVisual() {
    const [step, setStep] = useState<0 | 1 | 2>(0);

    useEffect(() => {
        const timer = setInterval(() => {
            setStep((s) => ((s + 1) % 3) as 0 | 1 | 2);
        }, 1800);
        return () => clearInterval(timer);
    }, []);

    const cursorPos =
        step === 0 ? { x: "75%", y: "42%", click: false }
        : step === 1 ? { x: "75%", y: "42%", click: true }
        : { x: "62%", y: "74%", click: false };

    return (
        <div
            style={{
                width: "390px",
                flexShrink: 0,
                background: "#131A26",
                borderRadius: "18px",
                padding: "20px 22px",
                position: "relative",
                border: "1px solid rgba(248, 250, 252, 0.1)",
                overflow: "hidden",
            }}
        >
            <DemoCursor x={cursorPos.x} y={cursorPos.y} clicking={cursorPos.click} />

            {/* Top header matching Settings -> Webhooks */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: "14px", borderBottom: "1px solid rgba(248,250,252,0.08)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <Webhook style={{ width: 14, height: 14, color: "#fb923c" }} />
                    <span style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: "18px", letterSpacing: "0.02em", color: "#F8FAFC" }}>
                        WEBHOOKS
                    </span>
                </div>
                <span style={{ fontFamily: "var(--font-geist-mono), monospace", fontSize: "10px", color: "#fb923c", fontWeight: 600 }}>
                    HMAC-SHA256
                </span>
            </div>

            {/* Registered endpoint row */}
            <div style={{ padding: "14px 0", borderBottom: "1px solid rgba(248,250,252,0.08)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                <div style={{ minWidth: 0 }}>
                    <div style={{ fontFamily: "var(--font-geist-mono), monospace", fontSize: "11.5px", fontWeight: 600, color: "#F8FAFC", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        https://api.corp.in/hooks
                    </div>
                    <div style={{ fontFamily: "var(--font-geist-sans), sans-serif", fontSize: "11px", color: "rgba(248,250,252,0.5)", marginTop: "2px" }}>
                        Event: redaction.complete
                    </div>
                </div>
                <span
                    style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        padding: "6px 12px",
                        borderRadius: "9999px",
                        background: step === 1 ? "#fb923c" : "#192233",
                        color: step === 1 ? "#131A26" : "#F8FAFC",
                        border: step === 1 ? "1px solid #fb923c" : "1px solid rgba(248,250,252,0.16)",
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        fontSize: "10.5px",
                        fontWeight: 600,
                        flexShrink: 0,
                        transition: "all 0.2s ease",
                    }}
                >
                    <Send style={{ width: 10, height: 10 }} />
                    Send Test
                </span>
            </div>

            {/* Delivery result matching Ciphera-Webhook/1.0 */}
            <div style={{ marginTop: "14px", borderLeft: "2px solid #fb923c", paddingLeft: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "5px" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontFamily: "var(--font-geist-mono), monospace", fontSize: "10.5px", color: "#fb923c", fontWeight: 600 }}>
                        <CheckCircle2 style={{ width: 11, height: 11 }} />
                        {step === 2 ? "200 OK · Delivered" : "200 OK · Ready"}
                    </span>
                    <span style={{ fontFamily: "var(--font-geist-mono), monospace", fontSize: "10px", color: "rgba(248,250,252,0.45)" }}>
                        Ciphera-Webhook/1.0
                    </span>
                </div>
                <div style={{ fontFamily: "var(--font-geist-mono), monospace", fontSize: "10.5px", color: "rgba(248,250,252,0.8)", lineHeight: 1.55 }}>
                    X-Ciphera-Verified: <span style={{ color: "#fb923c" }}>true</span> · entities: 14
                </div>
            </div>
        </div>
    );
}

function AndroidSlide({ notified, onNotify }: { notified: boolean; onNotify: () => void }) {
    return (
        <div
            style={{
                width: "25%",
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "36px",
            }}
        >
            <div style={{ flex: 1, minWidth: 0 }}>
                <h2
                    style={{
                        fontFamily: '"Barlow Condensed", sans-serif',
                        fontWeight: 900,
                        fontSize: "clamp(48px, 4.1vw, 66px)",
                        lineHeight: 0.94,
                        letterSpacing: "-0.015em",
                        textTransform: "uppercase",
                        color: "#131A26",
                        margin: 0,
                        marginBottom: "18px",
                    }}
                >
                    <span style={{ display: "block", whiteSpace: "nowrap" }}>
                        Carry Your <span style={{ color: "#f97316" }}>Redactor</span>
                    </span>
                    <span style={{ display: "block", whiteSpace: "nowrap" }}>
                        Everywhere.
                    </span>
                </h2>

                <p
                    style={{
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        fontSize: "15.5px",
                        lineHeight: 1.6,
                        color: "rgba(19, 26, 38, 0.68)",
                        margin: 0,
                        marginBottom: "28px",
                        maxWidth: "390px",
                    }}
                >
                    Scan contracts, Aadhaar cards, and bank statements right from your camera and export clean PDFs on the move.
                </p>

                <button
                    type="button"
                    onClick={onNotify}
                    style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "13px 26px",
                        borderRadius: "9999px",
                        background: notified ? "#131A26" : "#f97316",
                        color: "#F8FAFC",
                        border: "none",
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        fontSize: "14px",
                        fontWeight: 700,
                        cursor: "pointer",
                        transition: "all 0.18s ease",
                    }}
                >
                    {notified ? (
                        <>
                            <Check style={{ width: 15, height: 15, color: "#fb923c" }} />
                            Early Access Requested
                        </>
                    ) : (
                        <>
                            Get Android App
                            <ArrowUpRight style={{ width: 15, height: 15 }} />
                        </>
                    )}
                </button>
            </div>

            <div
                style={{
                    width: "300px",
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                }}
            >
                <img
                    src="/ciphera-mobile-3d.png"
                    alt="Ciphera Android app on smartphone"
                    style={{
                        width: "100%",
                        height: "auto",
                        display: "block",
                        userSelect: "none",
                        pointerEvents: "none",
                    }}
                />
            </div>
        </div>
    );
}

export function CipheraAuthShell({ children }: { children: React.ReactNode }) {
    // trackIdx 0..2 = slides 1..3, trackIdx 3 = seamless clone of slide 1
    const [trackIdx, setTrackIdx] = useState(0);
    const [animate, setAnimate] = useState(true);
    const [paused, setPaused] = useState(false);
    const [notified, setNotified] = useState(false);

    const activeDot = trackIdx % 3;

    useEffect(() => {
        if (paused) return;
        const timer = setInterval(() => {
            setAnimate(true);
            setTrackIdx((prev) => (prev >= 3 ? 1 : prev + 1));
        }, 5000);
        return () => clearInterval(timer);
    }, [paused]);

    // Fallback snap if browser tab was backgrounded and missed onTransitionEnd
    useEffect(() => {
        if (trackIdx !== 3) return;
        const snap = setTimeout(() => {
            setAnimate(false);
            setTrackIdx(0);
        }, 760);
        return () => clearTimeout(snap);
    }, [trackIdx]);

    const handleTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
        if (e.target !== e.currentTarget || e.propertyName !== "transform") return;
        if (trackIdx === 3) {
            setAnimate(false);
            setTrackIdx(0);
        }
    };

    const goToSlide = (idx: number) => {
        setAnimate(true);
        setTrackIdx(idx);
    };

    return (
        <div
            className="min-h-screen w-full flex flex-col lg:flex-row"
            style={{ background: "#131A26", cursor: "none" }}
        >
            {/* Left 60%: Crisp light editorial canvas with seamless one-direction 3-slide carousel */}
            <div
                className="hidden lg:flex lg:w-[60%] flex-col justify-between p-12 xl:p-16 relative overflow-hidden"
                style={{ background: "#F8FAFC" }}
            >
                {/* Top-left brand mark */}
                <Link
                    href="/"
                    style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "10px",
                        textDecoration: "none",
                        width: "fit-content",
                    }}
                >
                    <Logo className="w-8 h-8" />
                    <span
                        style={{
                            fontFamily: '"Barlow Condensed", sans-serif',
                            fontWeight: 900,
                            fontSize: "24px",
                            letterSpacing: "0.1em",
                            textTransform: "uppercase",
                            color: "#131A26",
                        }}
                    >
                        Ciphera
                    </span>
                </Link>

                {/* Seamless One-Direction Carousel Viewport */}
                <div
                    style={{
                        maxWidth: "840px",
                        width: "100%",
                        minHeight: "480px",
                        margin: "0 auto",
                        overflow: "hidden",
                        display: "flex",
                        alignItems: "center",
                    }}
                >
                    <div
                        onTransitionEnd={handleTransitionEnd}
                        style={{
                            display: "flex",
                            width: "400%",
                            transform: `translate3d(-${trackIdx * 25}%, 0, 0)`,
                            transition: animate ? "transform 0.7s cubic-bezier(0.22, 1, 0.36, 1)" : "none",
                        }}
                    >
                        {/* Slide 1: Android */}
                        <AndroidSlide notified={notified} onNotify={() => setNotified(true)} />

                        {/* Slide 2: API Keys */}
                        <div
                            style={{
                                width: "25%",
                                flexShrink: 0,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "36px",
                            }}
                        >
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <h2
                                    style={{
                                        fontFamily: '"Barlow Condensed", sans-serif',
                                        fontWeight: 900,
                                        fontSize: "clamp(48px, 4.1vw, 66px)",
                                        lineHeight: 0.94,
                                        letterSpacing: "-0.015em",
                                        textTransform: "uppercase",
                                        color: "#131A26",
                                        margin: 0,
                                        marginBottom: "18px",
                                    }}
                                >
                                    <span style={{ display: "block", whiteSpace: "nowrap" }}>
                                        Integrate With
                                    </span>
                                    <span style={{ display: "block", whiteSpace: "nowrap", color: "#f97316" }}>
                                        One API Key.
                                    </span>
                                </h2>

                                <p
                                    style={{
                                        fontFamily: "var(--font-geist-sans), sans-serif",
                                        fontSize: "15.5px",
                                        lineHeight: 1.6,
                                        color: "rgba(19, 26, 38, 0.68)",
                                        margin: 0,
                                        marginBottom: "28px",
                                        maxWidth: "390px",
                                    }}
                                >
                                    Generate scoped keys with custom rate limits in your Account dashboard and redact payloads in milliseconds.
                                </p>
                            </div>

                            <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
                                <ApiDemoVisual />
                            </div>
                        </div>

                        {/* Slide 3: Webhooks */}
                        <div
                            style={{
                                width: "25%",
                                flexShrink: 0,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "36px",
                            }}
                        >
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <h2
                                    style={{
                                        fontFamily: '"Barlow Condensed", sans-serif',
                                        fontWeight: 900,
                                        fontSize: "clamp(48px, 4.1vw, 66px)",
                                        lineHeight: 0.94,
                                        letterSpacing: "-0.015em",
                                        textTransform: "uppercase",
                                        color: "#131A26",
                                        margin: 0,
                                        marginBottom: "18px",
                                    }}
                                >
                                    <span style={{ display: "block", whiteSpace: "nowrap" }}>
                                        Real-Time
                                    </span>
                                    <span style={{ display: "block", whiteSpace: "nowrap", color: "#f97316" }}>
                                        Audit Webhooks.
                                    </span>
                                </h2>

                                <p
                                    style={{
                                        fontFamily: "var(--font-geist-sans), sans-serif",
                                        fontSize: "15.5px",
                                        lineHeight: 1.6,
                                        color: "rgba(19, 26, 38, 0.68)",
                                        margin: 0,
                                        marginBottom: "28px",
                                        maxWidth: "390px",
                                    }}
                                >
                                    Receive signed delivery events when every document finishes verification, complete with entity counts.
                                </p>
                            </div>

                            <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
                                <WebhookDemoVisual />
                            </div>
                        </div>

                        {/* Seamless Clone of Slide 1 so Slide 3 -> Slide 1 slides in the same direction */}
                        <AndroidSlide notified={notified} onNotify={() => setNotified(true)} />
                    </div>
                </div>

                {/* Bottom row: Orange circle slide indicators + minimal caption */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px" }}>
                    <p
                        style={{
                            fontFamily: "var(--font-geist-sans), sans-serif",
                            fontSize: "12px",
                            color: "rgba(19, 26, 38, 0.45)",
                            margin: 0,
                        }}
                    >
                        {activeDot === 0
                            ? "Android & Web share one secure workspace."
                            : activeDot === 1
                            ? "Manage keys anytime in Account -> API Keys."
                            : "Configure endpoints anytime in Settings -> Webhooks."}
                    </p>

                    <div
                        style={{ display: "flex", alignItems: "center", gap: "10px" }}
                        role="tablist"
                        aria-label="Feature slides"
                        onMouseEnter={() => setPaused(true)}
                        onMouseLeave={() => setPaused(false)}
                    >
                        {[0, 1, 2].map((idx) => {
                            const active = activeDot === idx;
                            return (
                                <button
                                    key={idx}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    aria-label={`Slide ${idx + 1}`}
                                    onClick={() => goToSlide(idx)}
                                    style={{
                                        width: active ? "11px" : "9px",
                                        height: active ? "11px" : "9px",
                                        borderRadius: "50%",
                                        padding: 0,
                                        border: "none",
                                        background: active ? "#f97316" : "rgba(249, 115, 22, 0.28)",
                                        boxShadow: active ? "0 0 0 3px rgba(249, 115, 22, 0.16)" : "none",
                                        cursor: "pointer",
                                        transition: "all 0.25s ease",
                                    }}
                                />
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Right 40%: Deep dark slate, clean unboxed auth form */}
            <div
                className="w-full lg:w-[40%] min-h-screen flex flex-col items-center justify-center px-6 py-12 sm:px-10"
                style={{ background: "#131A26" }}
            >
                <div style={{ width: "100%", maxWidth: "360px" }}>
                    {/* Mobile brand header */}
                    <Link
                        href="/"
                        className="flex lg:hidden items-center justify-center gap-2.5 mb-10 no-underline"
                    >
                        <Logo className="w-8 h-8" />
                        <span
                            style={{
                                fontFamily: '"Barlow Condensed", sans-serif',
                                fontWeight: 900,
                                fontSize: "24px",
                                letterSpacing: "0.1em",
                                textTransform: "uppercase",
                                color: "#F8FAFC",
                            }}
                        >
                            Ciphera
                        </span>
                    </Link>

                    {children}
                </div>
            </div>

            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}
