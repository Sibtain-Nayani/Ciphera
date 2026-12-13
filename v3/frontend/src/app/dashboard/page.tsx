"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { UploadCloud, Key, ChevronRight, Download, RefreshCw, Plus, Layers, Settings } from 'lucide-react';
import { useDocumentStore } from '@/store/documentStore';
import { useCanvasStore } from '@/store/canvasStore';
import { useSessionStore } from '@/store/sessionStore';
import { useUiStore } from '@/store/uiStore';
import { useAuth } from '@/context/AuthContext';
import { extractTextFromFile } from '@/lib/fileFormat';
import { convertPdfToImages } from '@/lib/pdfRenderer';
import { api, apiFetch, publicFetch } from '@/lib/api';

const ENTITY_COLORS: Record<string, string> = {
    email: '#F8FAFC', phone: '#F8FAFC', creditCard: '#F8FAFC', ssn: '#F8FAFC',
    names: '#F8FAFC', dob: '#F8FAFC', date: '#F8FAFC', url: '#F8FAFC', ip: '#F8FAFC',
    aadhaar: '#F8FAFC', pan: '#F8FAFC', gst: '#F8FAFC', ifsc: '#F8FAFC',
    voterId: '#F8FAFC', passport: '#F8FAFC', vehicleReg: '#F8FAFC',
    'Visual Extractor': '#F8FAFC',
};

const ENTITY_LABELS: Record<string, string> = {
    email: 'Email', phone: 'Phone', creditCard: 'Credit Card', ssn: 'SSN',
    names: 'Names', dob: 'Date of Birth', date: 'Dates', url: 'URLs', ip: 'IP Address',
    aadhaar: 'Aadhaar', pan: 'PAN', gst: 'GST', ifsc: 'IFSC',
    voterId: 'Voter ID', passport: 'Passport', vehicleReg: 'Vehicle Reg',
    upi: 'UPI ID', bankAccount: 'Bank Account', drivingLicence: 'Driving Licence', pinCode: 'PIN Code',
    'Visual Extractor': 'Visual',
};

// ── Intersection observer ─────────────────────────────────────────────────────
function useIntersectionObserver(options = {}) {
    const [isIntersecting, setIsIntersecting] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) { setIsIntersecting(true); observer.disconnect(); }
        }, options);
        if (ref.current) observer.observe(ref.current);
        return () => observer.disconnect();
    }, []);
    return [ref, isIntersecting] as const;
}

// ── Time-aware greeting ───────────────────────────────────────────────────────
function getGreeting(): string {
    const h = new Date().getHours();
    if (h < 12) return 'GOOD MORNING';
    if (h < 17) return 'GOOD AFTERNOON';
    return 'GOOD EVENING';
}

export default function DashboardPage() {
    const [isDragging,     setIsDragging]     = useState(false);
    const [isMounted,      setIsMounted]      = useState(false);
    const [statsVisible,   setStatsVisible]   = useState(false);
    const [isDownloading,  setIsDownloading]  = useState(false);
    const [loadingBackend, setLoadingBackend] = useState(false);

    // Backend data
    const [backendStats,   setBackendStats]   = useState<any>(null);
    const [backendLogs,    setBackendLogs]    = useState<any[]>([]);
    const [apiKeys,        setApiKeys]        = useState<any[]>([]);
    const [keyUsages,      setKeyUsages]      = useState<Record<string, any>>({});
    const [groqHealthy,    setGroqHealthy]    = useState<boolean | null>(null);
    const [backendOnline,  setBackendOnline]  = useState<boolean | null>(null);

    // Pagination + search for session history
    const [logPage,        setLogPage]        = useState(0);
    const [logSearch,      setLogSearch]      = useState('');
    const [expandedLogId,  setExpandedLogId]  = useState<string | null>(null);
    const LOG_PAGE_SIZE = 10;

    const [chartRef,     chartVisible]     = useIntersectionObserver({ threshold: 0.1 });
    const [breakdownRef, breakdownVisible] = useIntersectionObserver({ threshold: 0.1 });
    const [uploadRef,    uploadVisible]    = useIntersectionObserver({ threshold: 0.1 });
    const [tableRef,     tableVisible]     = useIntersectionObserver({ threshold: 0.1 });
    const [keyRef,       keyVisible]       = useIntersectionObserver({ threshold: 0.1 });

    const router = useRouter();
    const { user, isGuest, loading } = useAuth();
    const { rules, setRawText } = useDocumentStore();
    const { auditLogs, totalDocumentsSecured, totalEntitiesMasked } = useSessionStore();

    useEffect(() => {
        setIsMounted(true);
        const t = setTimeout(() => setStatsVisible(true), 300);
        return () => clearTimeout(t);
    }, []);

    const activeRulesCount = Object.values(rules).filter(r => r.isActive).length;

    // ── Fetch backend data ──────────────────────────────────────────────────
    const fetchBackendData = useCallback(async () => {
        setLoadingBackend(true);
        try {
            if (isGuest) {
                setBackendOnline(true);
                setBackendStats(null);
                setBackendLogs([]);
                setLoadingBackend(false);
                return;
            }
            // Health
            const health = await publicFetch('/api/v3/health').then(r => r.json()).catch(() => null);
            setBackendOnline(Boolean(health?.status === 'ok' || health?.status === 'loading'));

            // Audit stats
            const stats = await apiFetch('/api/v3/audit/stats?session_id=default')
                .then(r => r.ok ? r.json() : null).catch(() => null);
            if (stats) setBackendStats(stats);

            // Audit logs (paginated — fetch all for search, limit 100)
            const logs = await apiFetch('/api/v3/audit/logs?session_id=default&limit=100')
                .then(r => r.ok ? r.json() : null).catch(() => null);
            if (logs?.logs) setBackendLogs(logs.logs);

            // API keys
            const keys = await apiFetch('/api/v3/keys/list')
                .then(r => r.ok ? r.json() : null).catch(() => null);
            if (keys?.keys) {
                setApiKeys(keys.keys.slice(0, 4));
                // Fetch usage for each key
                const usageResults: Record<string, any> = {};
                await Promise.allSettled(
                    keys.keys.slice(0, 4).map(async (k: any) => {
                        const u = await apiFetch(`/api/v3/keys/${k.key_id}/usage`)
                            .then(r => r.ok ? r.json() : null).catch(() => null);
                        if (u) usageResults[k.key_id] = u;
                    })
                );
                setKeyUsages(usageResults);
            }

            // Groq health
            const groq = await publicFetch('/api/v3/score-entities/health')
                .then(r => r.ok ? r.json() : null).catch(() => null);
            setGroqHealthy(groq?.available ?? false);

        } finally { setLoadingBackend(false); }
    }, [isGuest]);

    useEffect(() => { if (isMounted && !loading) fetchBackendData(); }, [isMounted, loading, fetchBackendData]);

    // ── Stats derived ─────────────────────────────────────────────────────
    const totalDocs     = isMounted ? (backendStats?.total_documents || totalDocumentsSecured)   : 0;
    const totalEntities = isMounted ? (backendStats?.total_entities  || totalEntitiesMasked)     : 0;
    const successRate   = backendStats?.success_rate ?? 0;
    const topThreat     = backendStats?.top_entity_type
        ? (ENTITY_LABELS[backendStats.top_entity_type] || backendStats.top_entity_type)
        : 'N/A';

    // Local session stats for chart/breakdown if backend empty
    const localStats = useMemo(() => {
        if (!isMounted || !auditLogs.length) return { entityBreakdown: [], dailyVolume: [] };
        const typeCounts: Record<string, number> = {};
        auditLogs.forEach(log => {
            log.rulesApplied.forEach(r => { typeCounts[r] = (typeCounts[r] || 0) + 1; });
        });
        const entityBreakdown = Object.entries(typeCounts)
            .sort((a, b) => b[1] - a[1]).slice(0, 8)
            .map(([type, count]) => ({ type, count, label: ENTITY_LABELS[type] || type }));
        const dayMap: Record<string, number> = {};
        const now = new Date();
        for (let i = 6; i >= 0; i--) {
            const d = new Date(now); d.setDate(d.getDate() - i);
            dayMap[d.toLocaleDateString('en-US', { weekday: 'short' })] = 0;
        }
        auditLogs.forEach(log => {
            try {
                const d   = new Date(log.date);
                const key = d.toLocaleDateString('en-US', { weekday: 'short' });
                if (key in dayMap) dayMap[key] = (dayMap[key] || 0) + log.entitiesDiscovered;
            } catch {}
        });
        return {
            entityBreakdown,
            dailyVolume: Object.entries(dayMap).map(([day, count]) => ({ day, count })),
        };
    }, [auditLogs, isMounted]);

    // Use backend breakdown if available
    const entityBreakdown = (backendStats?.entity_breakdown?.length
        ? backendStats.entity_breakdown.map((e: any) => ({
            type: e.type, count: e.count, label: ENTITY_LABELS[e.type] || e.type,
        }))
        : localStats.entityBreakdown
    ).slice(0, 8);
    const maxPie = entityBreakdown.reduce((s: number, e: any) => s + e.count, 0) || 1;

    // Daily volume — backend stats
    const dailyVolume = useMemo(() => {
        if (backendStats?.daily_volume?.length) {
            return backendStats.daily_volume.map((d: any) => ({ day: d.day, count: d.count }));
        }
        return localStats.dailyVolume;
    }, [backendStats, localStats.dailyVolume]);
    const maxBar = Math.max(...(dailyVolume || []).map((d: any) => d.count), 1);

    // Merge backend + local logs, deduplicate by id
    const allLogs = useMemo(() => {
        const map = new Map<string, any>();
        // Local first (most recent)
        (isMounted ? auditLogs : []).forEach(l => map.set(l.id, {
            id: l.id, name: l.name, date: l.date,
            entities_discovered: l.entitiesDiscovered,
            rules_applied: l.rulesApplied, status: l.status,
        }));
        // Backend overwrites (has more persistent history)
        backendLogs.forEach(l => map.set(l.id, l));
        return Array.from(map.values()).sort((a, b) => {
            const da = new Date(a.created_at || a.date).getTime();
            const db = new Date(b.created_at || b.date).getTime();
            return db - da;
        });
    }, [auditLogs, backendLogs, isMounted]);

    // Search + paginate logs
    const filteredLogs = useMemo(() => {
        if (!logSearch.trim()) return allLogs;
        const q = logSearch.toLowerCase();
        return allLogs.filter(l =>
            (l.id || '').toLowerCase().includes(q) ||
            (l.name || '').toLowerCase().includes(q)
        );
    }, [allLogs, logSearch]);
    const totalLogPages   = Math.ceil(filteredLogs.length / LOG_PAGE_SIZE);
    const pagedLogs       = filteredLogs.slice(logPage * LOG_PAGE_SIZE, (logPage + 1) * LOG_PAGE_SIZE);

    // ── File upload ──────────────────────────────────────────────────────
    const handleFileUploadGlobal = async (file: File) => {
        if (!file) return;
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        if (['png','jpg','jpeg','webp'].includes(ext)) {
            useDocumentStore.getState().setFileMetadata(file.name, 'image', file);
            const reader = new FileReader();
            reader.onload = (e) => { if (e.target?.result) { useCanvasStore.getState().setImageSrc(e.target.result as string); router.push('/redact'); } };
            reader.readAsDataURL(file); return;
        }
        if (ext === 'pdf') {
            useDocumentStore.getState().setFileMetadata(file.name, 'pdf', file);
            try {
                const images = await convertPdfToImages(file);
                if (images.length > 0) { useCanvasStore.getState().setImageSrc(images[0].dataUri); router.push('/redact'); }
            } catch { useUiStore.getState().addToast("Failed to render PDF.", 'error'); }
            return;
        }
        try {
            const { text, type, name } = await extractTextFromFile(file);
            setRawText(text);
            useDocumentStore.getState().setFileMetadata(name, type, file);
            router.push('/redact');
        } catch { useUiStore.getState().addToast("Unsupported format.", 'error'); }
    };

    // ── Report download ──────────────────────────────────────────────────
    const handleDownloadReport = async () => {
        if (isDownloading) return;
        if (!allLogs.length) { useUiStore.getState().addToast("No audit logs to generate a report from.", "error"); return; }
        setIsDownloading(true);
        try {
            useUiStore.getState().addToast("Generating signed report…", "info");
            const response = await apiFetch('/api/v3/audit/report', {
                method: 'POST',
                body: JSON.stringify({
                    session_id:   'default',
                    report_title: `Ciphera Audit Report — ${user?.full_name || 'Session'}`,
                    include_raw_log: true,
                    logs: allLogs,
                }),
            });
            if (!response.ok) {
                const err = await response.json().catch(() => null);
                useUiStore.getState().addToast(err?.detail || 'Report generation failed', "error");
                return;
            }
            const blob = await response.blob();
            const url  = URL.createObjectURL(blob);
            const a    = document.createElement('a');
            a.href     = url;
            a.download = `Signed_Audit_Report_${new Date().toISOString().split('T')[0]}.pdf`;
            document.body.appendChild(a); a.click();
            document.body.removeChild(a); URL.revokeObjectURL(url);
            useUiStore.getState().addToast("Signed report downloaded.", "success");
        } catch { useUiStore.getState().addToast("Failed to download report.", "error"); }
        finally { setIsDownloading(false); }
    };

    const docsSecured    = isMounted ? totalDocs    : 0;
    const entitiesMasked = isMounted ? totalEntities : 0;

    return (
        <div className="w-full p-6 md:p-10 selection:bg-[#F8FAFC] selection:text-[#131A26] min-h-screen bg-[#192233]">
            <main className="max-w-7xl mx-auto space-y-8 pb-16">

                {/* ── HEADER ─────────────────────────────────────────────── */}
                <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 animate-header-in border-b border-[rgba(248,250,252,0.08)]">
                    <div>
                        {/* Time-aware greeting with user name */}
                        <h1 className="text-[#F8FAFC] uppercase animate-title-in opacity-0"
                            style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: 'clamp(36px, 4vw, 56px)', lineHeight: 1, letterSpacing: '0.02em' }}>
                            {getGreeting()}{user?.full_name ? `, ${user.full_name.split(' ')[0].toUpperCase()}.` : '.'}
                        </h1>
                        {/* Org + plan + role */}
                        <div className="animate-subline-in opacity-0 flex items-center gap-3 flex-wrap mt-3">
                            {user && (
                                <>
                                    <span className="text-xs font-medium text-[rgba(248,250,252,0.55)]">
                                        {user.email}
                                    </span>
                                    <span className="rounded-full text-[10px] font-semibold tracking-wider uppercase text-[#F8FAFC] border border-[rgba(248,250,252,0.2)] px-3 py-0.5 bg-[rgba(248,250,252,0.06)]">
                                        {user.plan || 'FREE'}
                                    </span>
                                    {user.role && user.role !== 'user' && (
                                        <span className="rounded-full text-[10px] font-medium tracking-wider uppercase text-[rgba(248,250,252,0.55)] border border-[rgba(248,250,252,0.1)] px-3 py-0.5">
                                            {user.role}
                                        </span>
                                    )}
                                </>
                            )}
                        </div>
                    </div>

                    {/* Right side — sync + report button */}
                    <div className="flex items-center gap-3 flex-wrap">
                        {/* Refresh */}
                        <button onClick={fetchBackendData} disabled={loadingBackend}
                            className="flex items-center gap-2 rounded-full transition-all cursor-pointer border border-[rgba(248,250,252,0.15)] bg-[#1E293D] hover:bg-[#26344E] hover:border-[rgba(248,250,252,0.35)] text-[#F8FAFC] px-4 py-2 text-xs font-medium">
                            <RefreshCw className="w-3.5 h-3.5" style={{ animation: loadingBackend ? 'spin 1s linear infinite' : 'none' }} />
                            Sync
                        </button>
                        {/* Download report */}
                        {allLogs.length > 0 && !isGuest && (
                            <button onClick={handleDownloadReport} disabled={isDownloading}
                                className="flex items-center gap-2 rounded-full bg-[#F8FAFC] text-[#131A26] hover:bg-white/90 transition-all border-none cursor-pointer px-5 py-2.5 text-xs font-semibold tracking-wide">
                                <Download className="w-3.5 h-3.5" />
                                {isDownloading ? 'Generating...' : 'Download Report'}
                            </button>
                        )}
                    </div>
                </header>

                {/* ── METRICS STRIP (OPEN, BORDERLESS) ───────────────────── */}
                <section className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[rgba(248,250,252,0.08)] border-b border-[rgba(248,250,252,0.08)] pb-8">
                    {[
                        { label: 'Documents secured',  value: docsSecured,    sub: 'All sessions' },
                        { label: 'Entities removed',   value: entitiesMasked, sub: 'Lifetime total' },
                        { label: 'Top entity type',    value: topThreat,      sub: 'Most detected', smallText: true },
                        { label: 'Active recognisers', value: isMounted ? activeRulesCount : 0, sub: 'Detection rules' },
                    ].map((s, i) => (
                        <div key={i} className="py-3 lg:px-6 first:lg:pl-0 last:lg:pr-0 flex flex-col justify-between">
                            <div className="text-xs font-medium text-[rgba(248,250,252,0.55)] mb-3">
                                {s.label}
                            </div>
                            <div className="relative">
                                {!statsVisible && <div className="absolute inset-0 bg-[#F8FAFC]/10 rounded-lg z-10" />}
                                <div className="text-[#F8FAFC]" style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: s.smallText ? '36px' : '54px', lineHeight: 1, opacity: statsVisible ? 1 : 0 }}>
                                    {s.value}
                                </div>
                            </div>
                            <p className="text-[11px] text-[rgba(248,250,252,0.45)] mt-2.5 mb-0">
                                {s.sub}
                            </p>
                        </div>
                    ))}
                </section>

                {/* ── QUICK UPLOAD + SHORTCUTS ────────────────────────────── */}
                <section ref={uploadRef} className={`grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-8 items-center border-b border-[rgba(248,250,252,0.08)] pb-8 opacity-0 transition-all duration-[450ms] ${uploadVisible ? 'translate-y-0 opacity-100' : 'translate-y-[12px]'}`}>
                    {/* Dashed Dropzone */}
                    <div className={`group rounded-2xl border border-dashed ${isDragging ? 'border-[#F8FAFC] bg-[rgba(248,250,252,0.04)]' : 'border-[rgba(248,250,252,0.18)]'} flex items-center gap-5 p-6 relative overflow-hidden hover:border-[rgba(248,250,252,0.4)] transition-all cursor-pointer`}
                        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={(e) => { e.preventDefault(); setIsDragging(false); if (e.dataTransfer.files?.length) handleFileUploadGlobal(e.dataTransfer.files[0]); }}>
                        <input type="file" accept=".txt,.csv,.json,.md,.docx,.pdf,.png,.jpg,.jpeg,.webp"
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                            onChange={e => { if (e.target.files?.length) handleFileUploadGlobal(e.target.files[0]); }} />
                        <div className="p-3.5 rounded-full bg-[rgba(248,250,252,0.05)] text-[rgba(248,250,252,0.65)] group-hover:text-[#F8FAFC] transition-colors shrink-0">
                            <UploadCloud className="w-6 h-6" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <h2 className="text-[#F8FAFC] uppercase tracking-wide m-0" style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: '20px' }}>Drop Document to Redact</h2>
                            <p className="text-xs text-[rgba(248,250,252,0.55)] mt-0.5 mb-0">Drag &amp; drop or click to open in workspace · PDF, TXT, DOCX, IMG</p>
                        </div>
                    </div>

                    {/* Clean Hairline Action List */}
                    <div className="divide-y divide-[rgba(248,250,252,0.08)]">
                        {[
                            { href: '/redact',   icon: <Plus className="w-4 h-4" />,     label: 'New Redaction', sub: 'Open workspace' },
                            { href: '/batch',    icon: <Layers className="w-4 h-4" />,   label: 'Batch Upload',  sub: 'Process multiple files' },
                            { href: '/settings', icon: <Settings className="w-4 h-4" />, label: 'Settings',      sub: 'Rules & API keys' },
                        ].map(action => (
                            <Link key={action.href} href={action.href} className="group flex items-center gap-3 py-3 px-2 hover:bg-[rgba(248,250,252,0.03)] transition-colors no-underline">
                                <span className="text-[rgba(248,250,252,0.55)] group-hover:text-[#F8FAFC] transition-colors">{action.icon}</span>
                                <span className="text-xs font-semibold text-[#F8FAFC] flex-1">{action.label}</span>
                                <span className="text-[11px] text-[rgba(248,250,252,0.45)]">{action.sub}</span>
                                <ChevronRight className="w-3.5 h-3.5 text-[rgba(248,250,252,0.35)] group-hover:text-[#F8FAFC] transition-colors" />
                            </Link>
                        ))}
                    </div>
                </section>

                {/* ── ANALYTICS ROW (OPEN CANVAS, HAIRLINE SPLIT) ────────── */}
                <section className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-8 border-b border-[rgba(248,250,252,0.08)] pb-8">

                    {/* Bar chart */}
                    <div ref={chartRef} className={`lg:pr-8 lg:border-r lg:border-[rgba(248,250,252,0.08)] flex flex-col opacity-0 transition-all duration-[450ms] ${chartVisible ? 'translate-y-0 opacity-100' : 'translate-y-[12px]'}`}>
                        <div className="flex justify-between items-baseline mb-5">
                            <span className="text-sm font-semibold text-[#F8FAFC]">7-day activity</span>
                            <span className="text-xs text-[rgba(248,250,252,0.45)]">Entities detected per day</span>
                        </div>
                        <div className="flex-1 flex flex-col">
                            {dailyVolume.every((d: any) => d.count === 0) ? (
                                <div className="flex-1 flex items-center justify-center text-[rgba(248,250,252,0.5)] text-xs min-h-[160px]">No activity recorded</div>
                            ) : (
                                <div className="flex-1 flex items-end gap-2.5 min-h-[170px] relative">
                                    <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                                        {[...Array(4)].map((_, i) => <div key={i} className="w-full h-px bg-[rgba(248,250,252,0.06)]" />)}
                                    </div>
                                    {dailyVolume.map((d: any, i: number) => (
                                        <div key={i} className="flex-1 flex flex-col items-center gap-2 relative z-10 h-full justify-end group/bar cursor-default" title={`${d.day}: ${d.count} entities`}>
                                            <div className="w-full rounded-t-md bg-[#F8FAFC] transition-all duration-700 relative group-hover/bar:bg-white"
                                                style={{ height: `${Math.max(2, (d.count / maxBar) * 100)}%`, opacity: d.count > 0 ? 1 : 0.2 }} />
                                            <span className="text-[10px] text-[rgba(248,250,252,0.5)] group-hover/bar:text-[#F8FAFC]">{d.day}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Entity breakdown */}
                    <div ref={breakdownRef} className={`flex flex-col opacity-0 transition-all duration-[450ms] ${breakdownVisible ? 'translate-y-0 opacity-100' : 'translate-y-[12px]'}`} style={{ transitionDelay: '60ms' }}>
                        <div className="flex justify-between items-baseline mb-4">
                            <span className="text-sm font-semibold text-[#F8FAFC]">Entity breakdown</span>
                            <span className="text-xs text-[rgba(248,250,252,0.45)]">Detected types</span>
                        </div>
                        <div className="flex-1 flex flex-col">
                            {!entityBreakdown.length ? (
                                <div className="flex-1 flex items-center justify-center text-[rgba(248,250,252,0.5)] text-xs min-h-[160px]">No entities detected yet</div>
                            ) : (
                                <div className="flex-1 overflow-y-auto max-h-[220px] divide-y divide-[rgba(248,250,252,0.07)]">
                                    {entityBreakdown.map((e: any, i: number) => (
                                        <div key={e.type} className="py-2.5 group/row">
                                            <div className="grid grid-cols-[1fr_auto] mb-1.5">
                                                <span className="text-xs font-medium text-[#F8FAFC]">{e.label}</span>
                                                <span className="text-xs font-semibold text-[#F8FAFC]">{e.count}</span>
                                            </div>
                                            <div className="h-1 rounded-full bg-[rgba(248,250,252,0.08)] overflow-hidden">
                                                <div className="h-full rounded-full bg-[#F8FAFC] transition-all duration-[800ms] ease-out"
                                                    style={{ width: breakdownVisible ? `${(e.count / maxPie) * 100}%` : '0%', transitionDelay: `${i * 80}ms` }} />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </section>

                {/* ── API KEY USAGE ────────────────────────────────────────── */}
                {apiKeys.length > 0 && !isGuest && (
                    <section ref={keyRef} className={`rounded-2xl overflow-hidden bg-[#1E293D] border border-[rgba(248,250,252,0.08)] opacity-0 transition-all duration-[450ms] ${keyVisible ? 'translate-y-0 opacity-100' : 'translate-y-[12px]'}`}>
                        <div className="bg-[#1E293D] border-b border-[rgba(248,250,252,0.08)] flex justify-between items-center px-6 py-4">
                            <div className="flex items-center gap-3">
                                <span className="text-sm font-semibold text-[#F8FAFC]">API Keys</span>
                                <span className="rounded-full text-[11px] font-medium text-[rgba(248,250,252,0.55)] bg-[rgba(248,250,252,0.06)] px-2.5 py-0.5">{apiKeys.length} active</span>
                            </div>
                            <Link href="/account/api-keys" className="rounded-full text-xs font-medium text-[#F8FAFC] hover:bg-[rgba(248,250,252,0.08)] px-3 py-1 transition-colors no-underline">Manage →</Link>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(apiKeys.length, 2)}, 1fr)` }}>
                            {apiKeys.slice(0, 2).map((key: any, i: number) => {
                                const usage   = keyUsages[key.key_id];
                                const rpm     = key.rate_limit_rpm || 60;
                                // Approximate current rpm from recent usage (last minute calls from daily_volume)
                                const recentCalls = usage?.daily_volume?.slice(-1)[0]?.calls ?? 0;
                                const rpmPct  = Math.min((recentCalls / rpm) * 100, 100);
                                const barColor = rpmPct >= 95 ? '#ef4444' : rpmPct >= 80 ? '#F8FAFC' : '#F8FAFC';

                                return (
                                    <div key={key.key_id} style={{ padding: '20px 24px', borderRight: i === 0 && apiKeys.length > 1 ? '1px solid rgba(248,250,252,0.07)' : 'none' }}>
                                        <div className="flex items-start justify-between mb-3">
                                            <div>
                                                <div style={{ fontFamily: '"SF Pro Display", -apple-system, sans-serif', fontSize: '14px', fontWeight: 600, color: '#F8FAFC', marginBottom: '2px' }}>{key.name}</div>
                                                <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9px', color: 'rgba(248,250,252,0.35)', letterSpacing: '0.12em' }}>{key.key_prefix}</div>
                                            </div>
                                            <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '8px', fontWeight: 600, letterSpacing: '0.12em', color: key.is_active ? '#4ade80' : '#ef4444', border: `1px solid ${key.is_active ? 'rgba(74,222,128,0.25)' : 'rgba(239,68,68,0.25)'}`, padding: '2px 8px', background: key.is_active ? 'rgba(74,222,128,0.05)' : 'transparent', textTransform: 'uppercase' }}>
                                                {key.is_active ? 'ACTIVE' : 'REVOKED'}
                                            </span>
                                        </div>
                                        <div className="flex gap-6 mb-3">
                                            {[
                                                { label: 'Total requests', value: (key.request_count || 0).toLocaleString() },
                                                { label: 'Rate limit',     value: `${rpm}/min` },
                                                { label: 'Last used',      value: key.last_used_at ? new Date(key.last_used_at).toLocaleDateString() : 'Never' },
                                            ].map(stat => (
                                                <div key={stat.label}>
                                                    <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '8px', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(248,250,252,0.3)', marginBottom: '3px' }}>{stat.label}</div>
                                                    <div style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: '18px', color: '#F8FAFC' }}>{stat.value}</div>
                                                </div>
                                            ))}
                                        </div>
                                        {/* Rate limit bar */}
                                        <div>
                                            <div className="flex justify-between mb-1">
                                                <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '8px', letterSpacing: '0.12em', color: 'rgba(248,250,252,0.3)', textTransform: 'uppercase' }}>Rate utilisation</span>
                                                <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '8px', color: barColor }}>{recentCalls}/{rpm} rpm</span>
                                            </div>
                                            <div className="h-[3px] bg-[rgba(248,250,252,0.06)]">
                                                <div style={{ height: '100%', width: `${rpmPct}%`, background: barColor, transition: 'width 0.8s ease, background 0.3s ease', boxShadow: `0 0 6px ${barColor}40` }} />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* ── SESSION HISTORY ──────────────────────────────────────── */}
                <section ref={tableRef}>
                    <div className="flex items-center gap-3 mb-5 flex-wrap justify-between">
                        <div className="flex items-center gap-3">
                            <span className="text-sm font-semibold text-[#F8FAFC]">Document History</span>
                            {allLogs.length > 0 && (
                                <span className="rounded-full text-[10px] font-semibold tracking-wider text-[#E2E8F0] border border-[rgba(248,250,252,0.2)] px-3 py-0.5 bg-[rgba(248,250,252,0.06)]">
                                    Integrity Verified
                                </span>
                            )}
                        </div>
                        {/* Search */}
                        {allLogs.length > 0 && (
                            <div className="flex items-center gap-2">
                                <input
                                    type="text"
                                    placeholder="Search by ID or filename..."
                                    value={logSearch}
                                    onChange={e => { setLogSearch(e.target.value); setLogPage(0); }}
                                    className="rounded-full bg-[#1E293D] border border-[rgba(248,250,252,0.12)] text-[#F8FAFC] text-xs px-4 py-2 outline-none w-60 focus:border-[rgba(248,250,252,0.4)] transition-colors"
                                />
                            </div>
                        )}
                    </div>

                    <div className="border-t border-b border-[rgba(248,250,252,0.08)]">
                        {/* Header */}
                        <div className="border-b border-[rgba(248,250,252,0.08)] flex px-2 py-3 text-xs font-semibold text-[rgba(248,250,252,0.55)] uppercase tracking-wider">
                            <div className="flex-1">Session ID</div>
                            <div className="flex-1">Document</div>
                            <div className="flex-1">Timestamp</div>
                            <div className="w-24 text-right">Entities</div>
                            <div className="w-28 text-right">Status</div>
                        </div>

                        <div className="overflow-hidden bg-transparent">
                            {allLogs.length === 0 ? (
                                <div className="text-center py-12 text-xs text-[rgba(248,250,252,0.5)]">
                                    No document redactions recorded yet.
                                </div>
                            ) : pagedLogs.map((log: any, i: number) => {
                                const logId    = log.id || log.run_id || `log-${i}`;
                                const isExpanded = expandedLogId === logId;
                                const rules    = log.rules_applied || log.rulesApplied || [];

                                return (
                                    <React.Fragment key={logId}>
                                        <div
                                            className={`group flex items-center hover:bg-[rgba(248,250,252,0.04)] transition-all duration-[400ms] border-b border-[rgba(248,250,252,0.07)] last:border-b-0 ${tableVisible ? 'translate-x-0 opacity-100' : '-translate-x-[12px] opacity-0'} relative cursor-pointer px-6 py-4`}
                                            style={{ transitionDelay: `${i * 40}ms` }}
                                            onClick={() => setExpandedLogId(isExpanded ? null : logId)}>
                                            <div className="flex-1 font-mono text-xs font-semibold text-[#F8FAFC]">{logId}</div>
                                            <div className="flex-1 truncate pr-4 text-xs text-[rgba(248,250,252,0.8)]">{log.name}</div>
                                            <div className="flex-1 text-xs text-[rgba(248,250,252,0.55)]">
                                                {log.date || (log.created_at ? new Date(log.created_at).toLocaleString() : '—')}
                                            </div>
                                            <div className="w-24 text-right text-[#F8FAFC]" style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 700, fontSize: '18px' }}>
                                                {log.entitiesDiscovered ?? log.entities_discovered ?? 0}
                                            </div>
                                            <div className="w-28 text-right flex justify-end">
                                                <div className="rounded-full text-[10px] font-semibold text-[#E2E8F0] border border-[rgba(248,250,252,0.2)] px-3 py-1 bg-[rgba(248,250,252,0.06)]">
                                                    Clean
                                                </div>
                                            </div>
                                        </div>
                                        {/* Expanded row — entity breakdown */}
                                        {isExpanded && rules.length > 0 && (
                                            <div className="bg-[rgba(248,250,252,0.02)] border-b border-[rgba(248,250,252,0.07)] px-6 py-3.5">
                                                <div className="text-[11px] font-medium text-[rgba(248,250,252,0.45)] mb-2">Rules applied in this session:</div>
                                                <div className="flex flex-wrap gap-2">
                                                    {rules.map((r: string) => (
                                                        <span key={r} className="rounded-full text-[10px] font-medium text-[#F8FAFC] border border-[rgba(248,250,252,0.2)] px-3 py-0.5 bg-[rgba(248,250,252,0.05)]">
                                                            {ENTITY_LABELS[r] || r}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </div>

                        {/* Pagination */}
                        {totalLogPages > 1 && (
                            <div className="border-t border-[rgba(248,250,252,0.08)] flex items-center justify-between bg-[#1E293D] px-6 py-3">
                                <span className="text-xs text-[rgba(248,250,252,0.45)]">
                                    {filteredLogs.length} records · Page {logPage + 1} of {totalLogPages}
                                </span>
                                <div className="flex items-center gap-2">
                                    <button onClick={() => setLogPage(p => Math.max(0, p - 1))} disabled={logPage === 0}
                                        className="rounded-full text-xs font-medium px-3.5 py-1.5 border border-[rgba(248,250,252,0.12)] bg-transparent transition-all"
                                        style={{ color: logPage === 0 ? 'rgba(248,250,252,0.25)' : 'rgba(248,250,252,0.8)', cursor: logPage === 0 ? 'not-allowed' : 'pointer' }}>
                                        ← Prev
                                    </button>
                                    {Array.from({ length: Math.min(totalLogPages, 5) }, (_, i) => {
                                        const page = Math.min(Math.max(logPage - 2, 0) + i, totalLogPages - 1);
                                        return (
                                            <button key={page} onClick={() => setLogPage(page)}
                                                className="rounded-full text-xs font-semibold w-8 h-8 border transition-all cursor-pointer"
                                                style={{ borderColor: page === logPage ? '#F8FAFC' : 'rgba(248,250,252,0.12)', background: page === logPage ? '#F8FAFC' : 'transparent', color: page === logPage ? '#131A26' : 'rgba(248,250,252,0.6)' }}>
                                                {page + 1}
                                            </button>
                                        );
                                    })}
                                    <button onClick={() => setLogPage(p => Math.min(totalLogPages - 1, p + 1))} disabled={logPage === totalLogPages - 1}
                                        className="rounded-full text-xs font-medium px-3.5 py-1.5 border border-[rgba(248,250,252,0.12)] bg-transparent transition-all"
                                        style={{ color: logPage === totalLogPages - 1 ? 'rgba(248,250,252,0.25)' : 'rgba(248,250,252,0.8)', cursor: logPage === totalLogPages - 1 ? 'not-allowed' : 'pointer' }}>
                                        Next →
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </section>

            </main>

            <style jsx global>{`
                @keyframes title-in { from{transform:translateY(16px);opacity:0} to{transform:translateY(0);opacity:1} }
                @keyframes spin { to{transform:rotate(360deg)} }
                .animate-title-in { animation: title-in 0.5s cubic-bezier(0.16,1,0.3,1) forwards; animation-delay: 150ms; }
                .animate-subline-in { animation: title-in 0.5s cubic-bezier(0.16,1,0.3,1) forwards; animation-delay: 250ms; }
            `}</style>
        </div>
    );
}