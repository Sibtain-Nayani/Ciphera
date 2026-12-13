"use client";

import React, { useState, useEffect } from 'react';
import { useDocumentStore, RuleType } from '@/store/documentStore';
import { ApiKeyManager } from '@/components/settings/ApiKeyManager';
import { WebhookManager } from '@/components/settings/WebhookManager';
import { useAuth } from '@/context/AuthContext';
import { publicFetch } from '@/lib/api';

type Tab = 'detection' | 'language' | 'api' | 'webhooks' | 'about';



// All rules — matches documentStore RuleType exactly
const ALL_RULES: { id: RuleType; label: string; group: string }[] = [
    // Identity
    { id: 'names',          label: 'Names (NLP)',      group: 'Identity & Contact' },
    { id: 'email',          label: 'Email',            group: 'Identity & Contact' },
    { id: 'phone',          label: 'Phone',            group: 'Identity & Contact' },
    { id: 'dob',            label: 'Date of Birth',    group: 'Identity & Contact' },
    { id: 'date',           label: 'General Dates',    group: 'Identity & Contact' },
    // Financial
    { id: 'creditCard',     label: 'Credit Card',      group: 'Financial' },
    { id: 'ssn',            label: 'SSN / TIN',        group: 'Financial' },
    // Indian PII original
    { id: 'aadhaar',        label: 'Aadhaar',          group: 'Indian PII' },
    { id: 'pan',            label: 'PAN',              group: 'Indian PII' },
    { id: 'gst',            label: 'GST / GSTIN',      group: 'Indian PII' },
    { id: 'ifsc',           label: 'IFSC Code',        group: 'Indian PII' },
    { id: 'voterId',        label: 'Voter ID',         group: 'Indian PII' },
    { id: 'passport',       label: 'Passport',         group: 'Indian PII' },
    { id: 'vehicleReg',     label: 'Vehicle Reg',      group: 'Indian PII' },
    // Indian PII v3.1
    { id: 'upi' as RuleType,            label: 'UPI ID',           group: 'Indian PII' },
    { id: 'bankAccount' as RuleType,    label: 'Bank Account',     group: 'Indian PII' },
    { id: 'drivingLicence' as RuleType, label: 'Driving Licence',  group: 'Indian PII' },
    { id: 'pinCode' as RuleType,        label: 'PIN Code',         group: 'Indian PII' },
    // Network
    { id: 'url',            label: 'URLs',             group: 'Network & System' },
    { id: 'ip',             label: 'IP Addresses',     group: 'Network & System' },
];

const GROUPS = ['Identity & Contact', 'Financial', 'Indian PII', 'Network & System'];

const GROUP_ACCENT: Record<string, string> = {
    'Identity & Contact': '#3B82F6',
    'Financial':          '#F59E0B',
    'Indian PII':         '#F8FAFC',
    'Network & System':   '#06B6D4',
};

// Language preference keys stored in localStorage
const LANG_PREF_KEY  = 'ciphera_lang_mode';
const CONF_PREF_KEY  = 'ciphera_conf_threshold';
const ML_PREF_KEY    = 'ciphera_ml_scoring';

export default function SettingsPage() {
    const { isGuest } = useAuth();
    const TAB_CONFIG: { id: Tab; label: string }[] = [
        { id: 'detection', label: 'DETECTION' },
        { id: 'language',  label: 'LANGUAGE'  },
        ...(!isGuest ? [{ id: 'api' as Tab, label: 'API KEYS' }] : []),
        ...(!isGuest ? [{ id: 'webhooks' as Tab, label: 'WEBHOOKS' }] : []),
        { id: 'about',     label: 'SYSTEM'    },
    ];
    const [activeTab,     setActiveTab]     = useState<Tab>('detection');
    const [backendStatus, setBackendStatus] = useState<'unknown' | 'ok' | 'error'>('unknown');
    const [backendInfo,   setBackendInfo]   = useState<any>(null);
    const [isMounted,     setIsMounted]     = useState(false);

    // Language preferences (persisted to localStorage)
    const [langMode,   setLangMode]   = useState<'auto' | 'english' | 'hindi' | 'mixed'>('auto');
    const [confThresh, setConfThresh] = useState<number>(0.50);
    const [mlScoring,  setMlScoring]  = useState<boolean>(true);
    const [prefSaved,  setPrefSaved]  = useState(false);

    const { rules, setRuleAction } = useDocumentStore();

    useEffect(() => {
        setIsMounted(true);
        // Load saved preferences
        if (typeof window !== 'undefined') {
            const savedLang  = localStorage.getItem(LANG_PREF_KEY)  as any;
            const savedConf  = localStorage.getItem(CONF_PREF_KEY);
            const savedMl    = localStorage.getItem(ML_PREF_KEY);
            if (savedLang)  setLangMode(savedLang);
            if (savedConf)  setConfThresh(parseFloat(savedConf));
            if (savedMl !== null) setMlScoring(savedMl === 'true');
        }
    }, []);

    const checkBackend = async () => {
        try {
            const r    = await publicFetch('/api/v3/health');
            const data = await r.json();
            setBackendStatus('ok');
            setBackendInfo(data);
        } catch {
            setBackendStatus('error');
        }
    };

    useEffect(() => { checkBackend(); }, []);

    const savePreferences = () => {
        localStorage.setItem(LANG_PREF_KEY,  langMode);
        localStorage.setItem(CONF_PREF_KEY,  confThresh.toString());
        localStorage.setItem(ML_PREF_KEY,    mlScoring.toString());
        setPrefSaved(true);
        setTimeout(() => setPrefSaved(false), 2000);
    };

    // Group rules by category
    const groupedRules = GROUPS.map(group => ({
        group,
        rules: ALL_RULES.filter(r => r.group === group),
    }));

    return (
        <div className="w-full p-6 md:p-10 min-h-screen selection:bg-[#F8FAFC] selection:text-[#131A26] bg-[#192233]">
            <main className="max-w-4xl mx-auto space-y-8 pb-16 relative">

                {/* ── Header ──────────────────────────────────────────────── */}
                <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 animate-header-in border-b border-[rgba(248,250,252,0.08)]">
                    <div>
                        <h1 className="text-[#F8FAFC] uppercase animate-title-in opacity-0"
                            style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: 'clamp(36px, 4vw, 56px)', lineHeight: 1, letterSpacing: '0.02em' }}>
                            SETTINGS
                        </h1>
                        <p className="animate-subline-in opacity-0 text-sm font-medium text-[rgba(248,250,252,0.7)] mt-3">
                            Configure detection rules, language defaults, API keys, and webhooks
                        </p>
                    </div>
                </header>

                {/* ── Tab Bar ─────────────────────────────────────────────── */}
                <div className="inline-flex flex-wrap gap-1.5 rounded-full bg-[#1E293D] p-1.5 border border-[rgba(248,250,252,0.08)]">
                    {TAB_CONFIG.map(tab => (
                        <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                            className={`rounded-full px-5 py-2 text-xs font-semibold transition-all duration-200 cursor-pointer border-none ${activeTab === tab.id
                                ? 'bg-[#F8FAFC] text-[#131A26] shadow-sm'
                                : 'bg-transparent text-[rgba(248,250,252,0.65)] hover:text-[#F8FAFC] hover:bg-[rgba(248,250,252,0.06)]'}`}>
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* ── DETECTION TAB ────────────────────────────────────────── */}
                {activeTab === 'detection' && (
                    <div className="space-y-8 animate-tab-in">
                        <div>
                            <div className="mb-5">
                                <h3 className="text-lg font-bold text-[#F8FAFC] m-0">
                                    Redaction Rules
                                </h3>
                                <p className="text-xs text-[rgba(248,250,252,0.6)] leading-relaxed mt-1.5">
                                    Set the default redaction action per entity type. Changes apply to new documents immediately.
                                </p>
                            </div>

                            {/* Grouped rule grid */}
                            <div className="space-y-5">
                                {groupedRules.map(({ group, rules: groupRules }) => (
                                    <div key={group}>
                                        {/* Group header */}
                                        <div className="flex items-center gap-2 mb-2.5">
                                            <span className="text-xs font-semibold uppercase tracking-wider text-[rgba(248,250,252,0.6)]">{group}</span>
                                        </div>
                                        <div className="rounded-2xl overflow-hidden bg-[#1E293D] border border-[rgba(248,250,252,0.1)]"
                                            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                                            {groupRules.map((rule) => (
                                                <div key={rule.id}
                                                    className="group grid items-center hover:bg-[rgba(248,250,252,0.03)] transition-colors relative px-4 py-3.5 border-r border-b border-[rgba(248,250,252,0.07)]"
                                                    style={{ gridTemplateColumns: '1fr auto' }}>
                                                    <span className="text-sm font-medium text-[#F8FAFC]">
                                                        {rule.label}
                                                    </span>
                                                    <select
                                                        value={rules[rule.id]?.action || 'replace'}
                                                        onChange={e => setRuleAction(rule.id, e.target.value as any)}
                                                        className="rounded-full bg-[#192233] border border-[rgba(248,250,252,0.15)] text-xs font-medium text-[#F8FAFC] px-3 py-1 focus:outline-none focus:border-[#F8FAFC] hover:border-[rgba(248,250,252,0.4)] transition-colors cursor-pointer appearance-none outline-none">
                                                        <option value="replace"  className="bg-[#1E293D]">Replace</option>
                                                        <option value="blackout" className="bg-[#1E293D]">Blackout</option>
                                                        <option value="mask"     className="bg-[#1E293D]">Mask</option>
                                                    </select>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Detection Pipeline */}
                        <div className="relative overflow-hidden group">
                            <h3 className="text-lg font-bold text-[#F8FAFC] mt-2 mb-1.5">
                                Detection Pipeline
                            </h3>
                            <p className="text-xs text-[rgba(248,250,252,0.6)] leading-relaxed mb-5">
                                Multi-layer verification applied during document processing.
                            </p>
                            <div className="space-y-3">
                                {[
                                    { step: '01', name: 'Pattern-Based Regex Engine',    desc: 'Syntax-level detection for structured identifiers (Aadhaar, PAN, UPI, phone) with Verhoeff checksum validation.' },
                                    { step: '02', name: 'Contextual NLP Analysis',       desc: 'Natural language entity recognition using local domain recognizers.' },
                                    { step: '03', name: 'Neural Named Entity Recognition', desc: 'Localized NER pipeline with dedicated Devanagari support for Hindi segments.' },
                                    { step: '04', name: 'Ensemble Verification',         desc: 'Aggregates confidence across all layers with type-lock verification before redaction.' },
                                ].map((s, i) => (
                                    <div key={s.step}
                                        className="group/stage rounded-2xl grid items-center bg-[#1E293D] border border-[rgba(248,250,252,0.08)] hover:border-[rgba(248,250,252,0.22)] transition-all animate-stage-in opacity-0 relative overflow-hidden px-6 py-5"
                                        style={{ gridTemplateColumns: '56px 1fr', gap: '16px', animationDelay: `${i * 80}ms` }}>
                                        <div className="rounded-full text-xs font-semibold text-[#F8FAFC] border border-[rgba(248,250,252,0.18)] py-1.5 text-center bg-[#192233]">
                                            {s.step}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-bold text-[#F8FAFC] m-0">{s.name}</p>
                                            <p className="text-xs text-[rgba(248,250,252,0.6)] leading-relaxed mt-1 mb-0">{s.desc}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {/* ── LANGUAGE TAB ─────────────────────────────────────────── */}
                {activeTab === 'language' && (
                    <div className="space-y-6 animate-tab-in">
                        <div>
                            <h3 className="text-lg font-bold text-[#F8FAFC] m-0 mb-1.5">Language Defaults</h3>
                            <p className="text-xs text-[rgba(248,250,252,0.6)] leading-relaxed">
                                Saved to your browser and used as defaults on every document load.
                            </p>
                        </div>

                        <div className="rounded-2xl bg-[#1E293D] border border-[rgba(248,250,252,0.1)] p-6">
                            <label className="text-xs font-semibold text-[rgba(248,250,252,0.75)] block mb-1.5">
                                Default Language Mode
                            </label>
                            <p className="text-xs text-[rgba(248,250,252,0.5)] mb-4 leading-relaxed">
                                Auto-detect is recommended. Override if you always process a specific language.
                            </p>
                            <div className="flex gap-3 flex-wrap">
                                {([
                                    { value: 'auto',    label: 'Auto Detect',    sub: 'Recommended' },
                                    { value: 'english', label: 'English Only',   sub: 'Latin script' },
                                    { value: 'hindi',   label: 'Hindi Only',     sub: 'Devanagari' },
                                    { value: 'mixed',   label: 'Bilingual',      sub: 'Hindi + English' },
                                ].map(opt => (
                                    <button key={opt.value} onClick={() => setLangMode(opt.value as any)}
                                        className={`rounded-xl px-4 py-3 text-left flex-1 min-w-[180px] transition-all cursor-pointer border ${langMode === opt.value
                                            ? 'border-[#F8FAFC] bg-[rgba(248,250,252,0.08)] text-[#F8FAFC]'
                                            : 'border-[rgba(248,250,252,0.12)] bg-[#192233] text-[rgba(248,250,252,0.65)] hover:border-[rgba(248,250,252,0.35)] hover:text-[#F8FAFC]'}`}>
                                        <div className="text-xs font-semibold mb-0.5">{opt.label}</div>
                                        <div className="text-[11px] text-[rgba(248,250,252,0.45)]">{opt.sub}</div>
                                    </button>
                                )))}
                            </div>
                        </div>
                    </div>
                )}

                {/* ── API KEYS TAB ──────────────────────────────────────────── */}
                {activeTab === 'api' && (
                    <div className="animate-tab-in">
                        <ApiKeyManager />
                    </div>
                )}

                {/* ── WEBHOOKS TAB ──────────────────────────────────────────── */}
                {activeTab === 'webhooks' && (
                    <div className="animate-tab-in">
                        <WebhookManager />
                    </div>
                )}

                {/* ── ABOUT TAB ─────────────────────────────────────────────── */}
                {activeTab === 'about' && (
                    <div className="space-y-6 animate-tab-in">
                        <div>
                            <h3 className="text-lg font-bold text-[#F8FAFC] m-0 mb-1.5">Workspace Details</h3>
                            <p className="text-xs text-[rgba(248,250,252,0.6)] leading-relaxed">
                                Current environment and connection status.
                            </p>
                        </div>
                        <div className="rounded-2xl bg-[#1E293D] border border-[rgba(248,250,252,0.1)] px-6 py-5">
                            <div className="text-xs text-[rgba(248,250,252,0.75)] space-y-2 leading-relaxed">
                                <div><strong className="text-[#F8FAFC]">Application:</strong> Ciphera Workspace</div>
                                <div><strong className="text-[#F8FAFC]">Service Status:</strong> {backendStatus === 'ok' ? 'Connected' : 'Offline or Unreachable'}</div>
                                {backendInfo && (
                                    <>
                                        <div><strong className="text-[#F8FAFC]">Compute:</strong> {backendInfo.device || 'cpu'}</div>
                                        <div><strong className="text-[#F8FAFC]">Uptime:</strong> {backendInfo.uptime || 'unknown'}</div>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}