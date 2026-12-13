"use client";

/**
 * ConfidenceSlider.tsx
 * =====================
 * Lets the user control how sensitive the V3 detection pipeline is.
 * Lower threshold = more detections (more false positives).
 * Higher threshold = fewer detections (more precise).
 *
 * Place at: v3/frontend/src/components/redact/ConfidenceSlider.tsx
 *
 * Add to redact/page.tsx sidebar, just below <TemplateSelector />:
 *   import { ConfidenceSlider } from '@/components/redact/ConfidenceSlider';
 *   <ConfidenceSlider value={threshold} onChange={setThreshold} />
 *
 * And add state to WorkspacePage:
 *   const [threshold, setThreshold] = useState(0.50);
 *
 * Then pass threshold to redactionEngine.tokenize(..., threshold, ...)
 */

import React from 'react';
import { Gauge } from 'lucide-react';

interface Props {
    value:    number;
    onChange: (v: number) => void;
}

const PRESETS = [
    { label: 'High recall',  value: 0.30, desc: 'More detections, some false positives', color: '#F8FAFC' },
    { label: 'Balanced',     value: 0.50, desc: 'Recommended for most documents',        color: '#F8FAFC' },
    { label: 'High precision', value: 0.75, desc: 'Fewer detections, very accurate',     color: '#F8FAFC' },
];

export const ConfidenceSlider: React.FC<Props> = ({ value, onChange }) => {
    const pct = Math.round(value * 100);

    const color = '#F8FAFC';
    const label = pct <= 40 ? 'High recall' : pct <= 65 ? 'Balanced' : 'High precision';

    return (
        <div className="rounded-2xl border border-[rgba(248,250,252,0.1)] bg-[#1E293D] px-3.5 py-3 space-y-3">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="p-1 rounded-md bg-[rgba(248,250,252,0.08)] text-[#F8FAFC]">
                        <Gauge className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-semibold text-[#F8FAFC] uppercase tracking-wide" style={{ letterSpacing: '0.06em' }}>
                        Sensitivity
                    </span>
                </div>
                <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono font-bold text-[#F8FAFC]">{pct}%</span>
                    <span className="text-[10px] text-[rgba(248,250,252,0.5)] font-medium">{label}</span>
                </div>
            </div>

            {/* Slider */}
            <div className="relative">
                <input
                    type="range"
                    min={0.20}
                    max={0.90}
                    step={0.05}
                    value={value}
                    onChange={e => onChange(parseFloat(e.target.value))}
                    className="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-[#F8FAFC]"
                    style={{
                        background: `linear-gradient(to right, ${color} 0%, ${color} ${((value - 0.20) / 0.70) * 100}%, rgba(248,250,252,0.14) ${((value - 0.20) / 0.70) * 100}%, rgba(248,250,252,0.14) 100%)`,
                    }}
                />
            </div>

            {/* Preset buttons */}
            <div className="flex gap-1.5">
                {PRESETS.map(p => (
                    <button
                        key={p.value}
                        onClick={() => onChange(p.value)}
                        title={p.desc}
                        className={`flex-1 py-1.5 rounded-full text-[10px] font-semibold transition-all cursor-pointer border ${
                            Math.abs(value - p.value) < 0.03
                                ? 'bg-[#F8FAFC] text-[#131A26] border-[#F8FAFC]'
                                : 'text-[rgba(248,250,252,0.65)] border-[rgba(248,250,252,0.12)] hover:border-[rgba(248,250,252,0.35)] hover:text-[#F8FAFC] bg-[#192233]'
                        }`}
                    >
                        {p.label}
                    </button>
                ))}
            </div>

            <p className="text-[9px] text-[rgba(248,250,252,0.55)] font-mono leading-relaxed">
                {pct <= 40
                    ? 'Casting a wide net — expect more matches including edge cases.'
                    : pct <= 65
                    ? 'Balanced detection — good for most KYC, legal, and HR documents.'
                    : 'Strict mode — only high-confidence entities are flagged.'
                }
            </p>
        </div>
    );
};