"use client";

import React, { useState, useMemo } from 'react';
import {
    X, ShieldCheck, ShieldOff, CheckSquare, Square,
    AlertTriangle, CheckCircle2, Eye, Slash, Hash,
} from 'lucide-react';
import { Token } from '@/lib/redactionEngine';
import { RedactionAction } from '@/store/documentStore';

interface EntityReviewModalProps {
    isOpen:    boolean;
    tokens:    Token[];
    onConfirm: (approvedIds: Set<string>, actionOverrides: Record<string, RedactionAction>) => void;
    onCancel:  () => void;
}

const ENTITY_COLORS: Record<string, string> = {
    email: '#60A5FA', phone: '#34D399', creditCard: '#F59E0B', ssn: '#F472B6',
    names: '#3B82F6', dob: '#F87171', date: '#94A3B8', url: '#06B6D4', ip: '#A78BFA',
    aadhaar: '#F97316', pan: '#EAB308', gst: '#2DD4BF', ifsc: '#38BDF8',
    voterId: '#EC4899', passport: '#818CF8', vehicleReg: '#FB7185',
    upi: '#34D399', bankAccount: '#60A5FA', drivingLicence: '#F97316', pinCode: '#A78BFA',
};

const TYPE_LABELS: Record<string, string> = {
    email: 'Email', phone: 'Phone', creditCard: 'Credit Card', ssn: 'SSN',
    names: 'Name', dob: 'Date of Birth', date: 'Date', url: 'URL', ip: 'IP Address',
    aadhaar: 'Aadhaar', pan: 'PAN', gst: 'GST', ifsc: 'IFSC',
    voterId: 'Voter ID', passport: 'Passport', vehicleReg: 'Vehicle Reg',
    upi: 'UPI ID', bankAccount: 'Bank Account', drivingLicence: 'Driving Licence', pinCode: 'PIN Code',
};

type SortMode = 'type' | 'score' | 'position';

// ── Per-entity action picker ──────────────────────────────────────────────────
const ACTION_OPTIONS: { value: RedactionAction; label: string; icon: React.ReactNode }[] = [
    { value: 'replace',  label: 'Replace',  icon: <Hash className="w-3 h-3" /> },
    { value: 'mask',     label: 'Mask',     icon: <Eye className="w-3 h-3" /> },
    { value: 'blackout', label: 'Blackout', icon: <Slash className="w-3 h-3" /> },
];

function ActionPicker({
    value, onChange,
}: { value: RedactionAction; onChange: (a: RedactionAction) => void }) {
    return (
        <div className="inline-flex items-center gap-1 rounded-full bg-[#131A26] p-0.5 border border-[rgba(248,250,252,0.1)]">
            {ACTION_OPTIONS.map(opt => {
                const active = value === opt.value;
                return (
                    <button
                        key={opt.value}
                        onClick={(e) => { e.stopPropagation(); onChange(opt.value); }}
                        title={opt.label}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-all border-none ${
                            active
                                ? 'bg-[#F8FAFC] text-[#131A26]'
                                : 'bg-transparent text-[rgba(248,250,252,0.6)] hover:text-[#F8FAFC]'
                        }`}
                    >
                        {opt.icon}
                        <span className="hidden sm:inline">{opt.label}</span>
                    </button>
                );
            })}
        </div>
    );
}

// ── Entity row ────────────────────────────────────────────────────────────────
const EntityRow: React.FC<{
    token:          Token;
    isApproved:     boolean;
    actionOverride: RedactionAction;
    onToggle:       () => void;
    onActionChange: (a: RedactionAction) => void;
}> = ({ token, isApproved, actionOverride, onToggle, onActionChange }) => {
    const score    = token.score ?? 0;
    const isHindi  = token.language === 'hi';

    return (
        <div
            onClick={onToggle}
            className={`flex items-center justify-between gap-4 py-3.5 px-3 border-b border-[rgba(248,250,252,0.07)] cursor-pointer hover:bg-[rgba(248,250,252,0.03)] transition-colors ${isApproved ? '' : 'opacity-65'}`}
        >
            <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="shrink-0">
                    {isApproved
                        ? <CheckSquare className="w-4 h-4 text-[#F8FAFC]" />
                        : <Square className="w-4 h-4 text-[rgba(248,250,252,0.45)]" />
                    }
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <p className={`text-sm font-mono font-medium truncate m-0 ${isApproved ? 'text-[#F8FAFC]' : 'text-[rgba(248,250,252,0.55)] line-through'}`}>
                            {token.value}
                        </p>
                        {isHindi && (
                            <span className="text-[10px] text-[#F97316] border border-[#F97316]/40 rounded px-1">हि</span>
                        )}
                    </div>
                    {token.score !== undefined && (
                        <div className="flex items-center gap-2.5 mt-1">
                            <div className="h-1 w-20 bg-[rgba(248,250,252,0.1)] rounded-full overflow-hidden">
                                <div className="h-full rounded-full transition-all duration-300 bg-[#F8FAFC]"
                                    style={{ width: `${score * 100}%` }} />
                            </div>
                            <span className="text-[11px] text-[rgba(248,250,252,0.55)]">
                                {(score * 100).toFixed(0)}% confidence{token.source ? ` · ${token.source}` : ''}
                            </span>
                        </div>
                    )}
                    {token.mlReasoning && (
                        <p className="text-[11px] text-[rgba(248,250,252,0.5)] mt-0.5 truncate m-0">
                            {token.mlReasoning}
                        </p>
                    )}
                </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
                {isApproved ? (
                    <ActionPicker value={actionOverride} onChange={onActionChange} />
                ) : (
                    <span className="text-[11px] text-[rgba(248,250,252,0.45)] px-2">Skipped</span>
                )}
            </div>
        </div>
    );
};

// ── Modal ─────────────────────────────────────────────────────────────────────
export const EntityReviewModal: React.FC<EntityReviewModalProps> = ({
    isOpen, tokens, onConfirm, onCancel,
}) => {
    const sensitiveTokens = useMemo(() => tokens.filter(t => t.type !== 'text'), [tokens]);

    const [approved, setApproved] = useState<Set<string>>(
        () => new Set(sensitiveTokens.map(t => t.id))
    );
    // Per-entity action overrides — default = 'replace'
    const [actionOverrides, setActionOverrides] = useState<Record<string, RedactionAction>>(
        () => Object.fromEntries(sensitiveTokens.map(t => [t.id, 'replace' as RedactionAction]))
    );
    const [filterType, setFilterType] = useState<string>('all');
    const [sortMode,   setSortMode]   = useState<SortMode>('type');
    const [filterLang, setFilterLang] = useState<'all' | 'en' | 'hi'>('all');

    if (!isOpen) return null;

    const entityTypes = Array.from(new Set(sensitiveTokens.map(t => t.type)));
    const hasHindi    = sensitiveTokens.some(t => t.language === 'hi');

    // Apply filters
    let filtered = filterType === 'all'
        ? sensitiveTokens
        : sensitiveTokens.filter(t => t.type === filterType);

    if (filterLang !== 'all') {
        filtered = filtered.filter(t =>
            filterLang === 'hi' ? t.language === 'hi' : t.language !== 'hi'
        );
    }

    // Apply sort
    const sorted = [...filtered].sort((a, b) => {
        if (sortMode === 'score')    return (b.score ?? 0) - (a.score ?? 0);
        if (sortMode === 'position') return 0; // original order
        return (a.type ?? '').localeCompare(b.type ?? '');
    });

    const toggleOne       = (id: string) => setApproved(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
    const approveAll      = () => setApproved(new Set(sensitiveTokens.map(t => t.id)));
    const rejectAll       = () => setApproved(new Set());
    const approveType     = (type: string) => setApproved(prev => { const n = new Set(prev); sensitiveTokens.filter(t => t.type === type).forEach(t => n.add(t.id)); return n; });
    const rejectType      = (type: string) => setApproved(prev => { const n = new Set(prev); sensitiveTokens.filter(t => t.type === type).forEach(t => n.delete(t.id)); return n; });

    const setAction = (id: string, action: RedactionAction) =>
        setActionOverrides(prev => ({ ...prev, [id]: action }));

    // Bulk action for a type
    const setActionForType = (type: string, action: RedactionAction) =>
        setActionOverrides(prev => {
            const n = { ...prev };
            sensitiveTokens.filter(t => t.type === type).forEach(t => { n[t.id] = action; });
            return n;
        });

    const approvedCount = approved.size;

    return (
        <div className="fixed inset-0 z-[100] bg-[#192233] flex flex-col">
            {/* Full-page Header */}
            <header className="border-b border-[rgba(248,250,252,0.08)] px-6 md:px-10 py-5 shrink-0">
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-[#F8FAFC] uppercase m-0" style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: 'clamp(28px, 3vw, 40px)', lineHeight: 1, letterSpacing: '0.02em' }}>
                            Human-in-the-Loop Review
                        </h1>
                        <p className="text-xs text-[rgba(248,250,252,0.6)] mt-1.5 mb-0">
                            Approve detected entities, choose per-entity redaction actions, then export.
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <button onClick={onCancel}
                            className="rounded-full px-5 py-2 border border-[rgba(248,250,252,0.16)] text-[rgba(248,250,252,0.8)] hover:text-[#F8FAFC] hover:border-[rgba(248,250,252,0.35)] text-xs font-medium transition-all cursor-pointer bg-transparent">
                            Cancel
                        </button>
                        <button onClick={() => onConfirm(approved, actionOverrides)}
                            className="rounded-lg flex items-center gap-2 px-6 py-2 bg-[#F8FAFC] hover:bg-white/90 text-[#131A26] text-xs font-semibold transition-all cursor-pointer border-none">
                            <CheckCircle2 className="w-4 h-4" />
                            Export {approvedCount} Redacted
                        </button>
                    </div>
                </div>
            </header>

            {/* Controls & Filter Bar */}
            <div className="border-b border-[rgba(248,250,252,0.08)] px-6 md:px-10 py-3.5 shrink-0">
                <div className="max-w-6xl mx-auto flex flex-col gap-3">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-5 text-xs">
                            <span className="text-[#F8FAFC] font-semibold">{approvedCount} will redact</span>
                            <span className="text-[rgba(248,250,252,0.5)]">{sensitiveTokens.length - approvedCount} pass through</span>
                            {hasHindi && (
                                <span className="text-[#F97316] font-medium">{sensitiveTokens.filter(t => t.language === 'hi').length} Hindi</span>
                            )}
                            {approvedCount === 0 && (
                                <span className="flex items-center gap-1.5 text-[#F97316] font-medium">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    No entities selected — export will be unredacted
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-3">
                            <button onClick={approveAll} className="rounded-full px-3.5 py-1 text-xs font-medium bg-[#F8FAFC] text-[#131A26] hover:bg-white/90 cursor-pointer border-none">Approve All</button>
                            <button onClick={rejectAll} className="rounded-full px-3.5 py-1 text-xs font-medium bg-transparent text-[rgba(248,250,252,0.7)] border border-[rgba(248,250,252,0.16)] hover:text-[#F8FAFC] cursor-pointer">Reject All</button>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2 items-center">
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                            <button onClick={() => setFilterType('all')}
                                className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap border ${filterType === 'all' ? 'bg-[#F8FAFC] text-[#131A26] border-[#F8FAFC]' : 'text-[rgba(248,250,252,0.65)] border-[rgba(248,250,252,0.14)] hover:text-[#F8FAFC]'}`}>
                                All ({sensitiveTokens.length})
                            </button>
                            {entityTypes.map(type => {
                                const count = sensitiveTokens.filter(t => t.type === type).length;
                                const active = filterType === type;
                                return (
                                    <button key={type} onClick={() => setFilterType(type)}
                                        className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap border ${active ? 'bg-[#F8FAFC] text-[#131A26] border-[#F8FAFC]' : 'text-[rgba(248,250,252,0.65)] border-[rgba(248,250,252,0.14)] hover:text-[#F8FAFC]'}`}>
                                        {TYPE_LABELS[type] || type} ({count})
                                    </button>
                                );
                            })}
                        </div>
                        <div className="flex-1" />
                        {hasHindi && (
                            <div className="flex items-center gap-1">
                                {(['all', 'en', 'hi'] as const).map(lang => (
                                    <button key={lang} onClick={() => setFilterLang(lang)}
                                        className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer border ${filterLang === lang ? 'bg-[#F97316] text-white border-[#F97316]' : 'border-transparent text-[rgba(248,250,252,0.6)] hover:text-[#F8FAFC]'}`}>
                                        {lang === 'all' ? 'All langs' : lang === 'hi' ? 'हिंदी' : 'English'}
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="inline-flex items-center gap-1 rounded-full bg-[#131A26] p-0.5 border border-[rgba(248,250,252,0.1)]">
                            {(['type', 'score', 'position'] as const).map(s => (
                                <button key={s} onClick={() => setSortMode(s)}
                                    className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer capitalize border-none ${sortMode === s ? 'bg-[#F8FAFC] text-[#131A26] font-semibold' : 'bg-transparent text-[rgba(248,250,252,0.6)] hover:text-[#F8FAFC]'}`}>
                                    {s}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Full-page Entity Workspace */}
            <div className="flex-1 overflow-y-auto px-6 md:px-10 py-6">
                <div className="max-w-6xl mx-auto">
                    {sorted.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-16 text-[rgba(248,250,252,0.55)]">
                            <ShieldCheck className="w-8 h-8 mb-2 opacity-40" />
                            <p className="text-sm">No entities match current filter</p>
                        </div>
                    )}

                    {filterType === 'all' && filterLang === 'all'
                        ? entityTypes.map(type => {
                            const group = sensitiveTokens.filter(t => t.type === type);
                            const sortedGroup = sortMode === 'score'
                                ? [...group].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
                                : group;
                            return (
                                <div key={type} className="mb-8">
                                    <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-[rgba(248,250,252,0.12)] flex-wrap gap-2">
                                        <div className="flex items-center gap-2.5">
                                            <span className="text-sm font-bold uppercase tracking-wider text-[#F8FAFC]">
                                                {TYPE_LABELS[type] || type}
                                            </span>
                                            <span className="text-xs text-[rgba(248,250,252,0.5)]">{group.length} detected</span>
                                        </div>
                                        <div className="flex items-center gap-2.5">
                                            <button onClick={() => approveType(type)} className="text-xs font-medium text-[#F8FAFC] hover:underline cursor-pointer bg-transparent border-none">Select all</button>
                                            <span className="text-[rgba(248,250,252,0.3)]">/</span>
                                            <button onClick={() => rejectType(type)} className="text-xs text-[rgba(248,250,252,0.55)] hover:text-[#F8FAFC] cursor-pointer bg-transparent border-none">None</button>
                                            <ActionPicker
                                                value={actionOverrides[group[0]?.id] ?? 'replace'}
                                                onChange={a => setActionForType(type, a)}
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8">
                                        {sortedGroup.map(token => (
                                            <EntityRow
                                                key={token.id}
                                                token={token}
                                                isApproved={approved.has(token.id)}
                                                actionOverride={actionOverrides[token.id] ?? 'replace'}
                                                onToggle={() => toggleOne(token.id)}
                                                onActionChange={a => setAction(token.id, a)}
                                            />
                                        ))}
                                    </div>
                                </div>
                            );
                        })
                        : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8">
                                {sorted.map(token => (
                                    <EntityRow
                                        key={token.id}
                                        token={token}
                                        isApproved={approved.has(token.id)}
                                        actionOverride={actionOverrides[token.id] ?? 'replace'}
                                        onToggle={() => toggleOne(token.id)}
                                        onActionChange={a => setAction(token.id, a)}
                                    />
                                ))}
                            </div>
                        )
                    }
                </div>
            </div>
        </div>
    );
};