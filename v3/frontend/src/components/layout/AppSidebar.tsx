"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
    LayoutDashboard,
    ShieldCheck,
    Settings,
    Layers,
    ChevronLeft,
    ChevronRight,
    LogOut,
    UserPlus,
    Lock,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Logo } from "@/components/layout/Logo";

const NAV = [
    { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
    { href: "/redact", icon: ShieldCheck, label: "Workspace" },
    { href: "/batch", icon: Layers, label: "Batch" },
    { href: "/settings", icon: Settings, label: "Settings" },
];

export function AppSidebar({ collapsed = false, onToggleCollapse }: { collapsed?: boolean; onToggleCollapse?: () => void }) {
    const pathname = usePathname();
    const router = useRouter();
    const { user, logout, isGuest } = useAuth();

    const handleLogout = async () => {
        await logout();
        document.cookie = "ciphera_authed=; path=/; max-age=0; SameSite=Lax";
        document.cookie = "ciphera_guest=; path=/; max-age=0; SameSite=Lax";
        router.replace("/");
    };

    return (
        <aside
            className="hidden md:flex flex-col fixed left-4 top-1/2 -translate-y-1/2 z-40"
            style={{
                width: collapsed ? "72px" : "236px",
                height: "fit-content",
                maxHeight: "calc(100vh - 32px)",
                background: "#192233",
                border: "1px solid rgba(248, 250, 252, 0.14)",
                borderRadius: "24px",
                transition: "width 0.25s ease",
                overflow: "hidden",
            }}
        >
            {/* Brand Header */}
            <Link
                href="/"
                style={{
                    height: "64px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: collapsed ? "center" : "flex-start",
                    gap: "10px",
                    padding: collapsed ? "0" : "0 20px",
                    borderBottom: "1px solid rgba(248,250,252,0.08)",
                    textDecoration: "none",
                    flexShrink: 0,
                }}
            >
                <Logo className="w-7 h-7 shrink-0" />
                {!collapsed && (
                    <span
                        style={{
                            fontFamily: '"Barlow Condensed", sans-serif',
                            fontWeight: 900,
                            fontSize: "19px",
                            letterSpacing: "0.10em",
                            textTransform: "uppercase",
                            color: "#F8FAFC",
                            lineHeight: 1,
                        }}
                    >
                        Ciphera
                    </span>
                )}
            </Link>

            {/* Pill Navigation */}
            <nav
                style={{
                    flex: 1,
                    padding: "16px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    overflowY: "auto",
                }}
            >
                {NAV.map(({ href, icon: Icon, label }) => {
                    const active = pathname === href || pathname.startsWith(href + "/");
                    const isLocked = isGuest && href === "/batch";
                    return (
                        <Link
                            key={href}
                            href={isLocked ? "/register?prompt=batch_restricted" : href}
                            title={collapsed ? label : undefined}
                            style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: collapsed ? "center" : "flex-start",
                                gap: "12px",
                                padding: collapsed ? "11px" : "10px 16px",
                                borderRadius: "9999px",
                                background: active ? "#F8FAFC" : "transparent",
                                color: active ? "#131A26" : "rgba(248,250,252,0.75)",
                                opacity: isLocked ? 0.6 : 1,
                                textDecoration: "none",
                                transition: "all 0.15s ease",
                                fontFamily: '"SF Pro Display", -apple-system, sans-serif',
                                fontWeight: active ? 600 : 500,
                                fontSize: "13px",
                            }}
                            onMouseEnter={(e) => {
                                if (!active) {
                                    e.currentTarget.style.background = "rgba(248,250,252,0.07)";
                                    e.currentTarget.style.color = "#F8FAFC";
                                }
                            }}
                            onMouseLeave={(e) => {
                                if (!active) {
                                    e.currentTarget.style.background = "transparent";
                                    e.currentTarget.style.color = "rgba(248,250,252,0.75)";
                                }
                            }}
                        >
                            <Icon style={{ width: "17px", height: "17px", flexShrink: 0 }} />
                            {!collapsed && (
                                <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                    {label}
                                </span>
                            )}
                            {!collapsed && isLocked && <Lock style={{ width: 12, height: 12, opacity: 0.6 }} />}
                        </Link>
                    );
                })}
            </nav>

            {/* Footer User & Collapse */}
            <div style={{ borderTop: "1px solid rgba(248,250,252,0.08)", padding: "12px", flexShrink: 0 }}>
                {user && !isGuest && (
                    <Link
                        href="/account"
                        style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: collapsed ? "center" : "flex-start",
                            gap: "10px",
                            padding: "8px 10px",
                            borderRadius: "14px",
                            textDecoration: "none",
                            marginBottom: "8px",
                            transition: "background 0.15s",
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(248,250,252,0.06)")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                        <div
                            style={{
                                width: "30px",
                                height: "30px",
                                background: "rgba(248,250,252,0.12)",
                                border: "1px solid rgba(248,250,252,0.22)",
                                borderRadius: "50%",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                                color: "#F8FAFC",
                                fontWeight: 700,
                                fontSize: "13px",
                            }}
                        >
                            {user.full_name?.[0]?.toUpperCase() || "U"}
                        </div>
                        {!collapsed && (
                            <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontSize: "13px", fontWeight: 600, color: "#F8FAFC", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                    {user.full_name}
                                </div>
                                <div style={{ fontSize: "11px", color: "rgba(248,250,252,0.5)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                    {user.email}
                                </div>
                            </div>
                        )}
                    </Link>
                )}

                {user && isGuest && !collapsed && (
                    <Link
                        href="/register"
                        style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "6px",
                            padding: "8px 12px",
                            borderRadius: "9999px",
                            background: "#F8FAFC",
                            color: "#131A26",
                            fontSize: "12px",
                            fontWeight: 600,
                            textDecoration: "none",
                            marginBottom: "8px",
                        }}
                    >
                        <UserPlus style={{ width: 13, height: 13 }} />
                        <span>Save your work</span>
                    </Link>
                )}

                <div style={{ display: "flex", flexDirection: collapsed ? "column" : "row", alignItems: "center", gap: "6px" }}>
                    <button
                        type="button"
                        onClick={onToggleCollapse}
                        style={{
                            width: collapsed ? "100%" : undefined,
                            flex: collapsed ? undefined : 1,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: collapsed ? "center" : "flex-start",
                            gap: "6px",
                            padding: "8px 10px",
                            borderRadius: "9999px",
                            background: "rgba(248,250,252,0.06)",
                            border: "none",
                            cursor: "pointer",
                            color: "rgba(248,250,252,0.75)",
                            fontSize: "11px",
                            fontWeight: 500,
                        }}
                    >
                        {collapsed ? (
                            <ChevronRight style={{ width: 14, height: 14 }} />
                        ) : (
                            <>
                                <ChevronLeft style={{ width: 14, height: 14 }} />
                                <span>Collapse</span>
                            </>
                        )}
                    </button>
                    {user && (
                        <button
                            type="button"
                            onClick={handleLogout}
                            title={isGuest ? "Exit guest session" : "Sign out"}
                            style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                padding: "8px 10px",
                                borderRadius: "9999px",
                                background: "rgba(248,250,252,0.05)",
                                border: "none",
                                cursor: "pointer",
                                color: "rgba(248,250,252,0.7)",
                            }}
                        >
                            <LogOut style={{ width: 14, height: 14 }} />
                        </button>
                    )}
                </div>
            </div>
        </aside>
    );
}
