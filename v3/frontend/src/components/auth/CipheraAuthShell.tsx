"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { Logo } from "@/components/layout/Logo";

export function CipheraAuthShell({ children }: { children: React.ReactNode }) {
    const [notified, setNotified] = useState(false);

    return (
        <div
            className="min-h-screen w-full flex flex-col lg:flex-row"
            style={{ background: "#131A26", cursor: "none" }}
        >
            {/* Left 60%: Crisp light editorial canvas with 3D Ciphera Android showcase */}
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

                {/* Center split: Big editorial copy + large transparent 3D Android phone */}
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "36px",
                        maxWidth: "840px",
                        width: "100%",
                        margin: "0 auto",
                    }}
                >
                    {/* Big Copy + CTA */}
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
                            onClick={() => setNotified(true)}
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

                    {/* Large Transparent 3D Android Phone Render */}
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
                                filter: "drop-shadow(0 28px 42px rgba(15, 23, 42, 0.24))",
                                userSelect: "none",
                                pointerEvents: "none",
                            }}
                        />
                    </div>
                </div>

                {/* Bottom-left minimal caption */}
                <p
                    style={{
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        fontSize: "12px",
                        color: "rgba(19, 26, 38, 0.45)",
                        margin: 0,
                    }}
                >
                    Android & Web share one secure workspace.
                </p>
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
