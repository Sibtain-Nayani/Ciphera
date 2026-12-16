"use client";

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { UploadCloud, X, Download, Eye, Archive } from 'lucide-react';
import { useDocumentStore, RuleType } from '@/store/documentStore';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { useSessionStore } from '@/store/sessionStore';
import { useUiStore } from '@/store/uiStore';
import { redactionEngine } from '@/lib/redactionEngine';
import { extractTextFromFile } from '@/lib/fileFormat';
import { V3ApiClient, RedactionEntity } from '@/lib/v3ApiClient';
import { saveFileWithDialog, buildBrandedFilename } from '@/lib/saveFile';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import jsPDF from 'jspdf';
import JSZip from 'jszip';

type JobStatus   = 'queued' | 'processing' | 'done' | 'review_required' | 'error';
type ExportFormat = 'txt' | 'pdf' | 'docx' | 'md' | 'csv';

interface BatchJob {
    id:       string;
    file:     File;
    status:   JobStatus;
    progress: number;      // 0–100
    result?:  string;
    resultBlob?: Blob;
    documentId?: string;
    error?:   string;
    entities: number;
    elapsedMs?: number;
}

const ENTITY_RULE_MAP: Record<string, RuleType> = {
    PERSON: 'names',
    EMAIL_ADDRESS: 'email',
    PHONE_NUMBER: 'phone',
    DATE_OF_BIRTH: 'dob',
    DATE_TIME: 'date',
    CREDIT_CARD: 'creditCard',
    US_SSN: 'ssn',
    AADHAAR_NUMBER: 'aadhaar',
    PAN_NUMBER: 'pan',
    GST_NUMBER: 'gst',
    IFSC_CODE: 'ifsc',
    VOTER_ID: 'voterId',
    IN_PASSPORT: 'passport',
    IN_VEHICLE_REG: 'vehicleReg',
    UPI_ID: 'upi' as RuleType,
    BANK_ACCOUNT: 'bankAccount' as RuleType,
    DRIVING_LICENCE: 'drivingLicence' as RuleType,
    PIN_CODE: 'pinCode' as RuleType,
    URL: 'url',
    IP_ADDRESS: 'ip',
};

// ── Preview modal ─────────────────────────────────────────────────────────────
const PreviewModal: React.FC<{ job: BatchJob; onClose: () => void }> = ({ job, onClose }) => (
    <div className="fixed inset-0 z-[100] flex items-center justify-center">
        <div className="absolute inset-0 bg-[#131A26]/90 backdrop-blur-sm" onClick={onClose} />
        <div className="relative z-10 w-full max-w-3xl mx-4 rounded-2xl overflow-hidden bg-[#1E293D] border border-[rgba(248,250,252,0.15)] shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[rgba(248,250,252,0.08)] shrink-0 bg-[#192233]">
                <div>
                    <h2 className="text-sm font-semibold text-[#F8FAFC]">{job.file.name}</h2>
                    <p className="text-xs font-medium text-[#4ade80] mt-1">{job.entities} entities redacted</p>
                </div>
                <button onClick={onClose}
                    className="rounded-full text-xs font-medium text-[rgba(248,250,252,0.75)] bg-[rgba(248,250,252,0.06)] border border-[rgba(248,250,252,0.15)] px-4 py-1.5 hover:border-[#F8FAFC] hover:text-[#F8FAFC] transition-all cursor-pointer">Close</button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 bg-[#172030]">
                <pre className="font-mono text-[12px] leading-[1.8] text-[rgba(248,250,252,0.85)] whitespace-pre-wrap break-words selection:bg-[#F8FAFC] selection:text-[#131A26]">{job.result}</pre>
            </div>
        </div>
    </div>
);

// ── File download helpers ─────────────────────────────────────────────────────
async function triggerDownload(blob: Blob, filename: string) {
    const res = await saveFileWithDialog(blob, filename);
    if (res === 'cancelled') {
        useUiStore.getState().addToast('Save cancelled.', 'info');
    }
    return res;
}

async function buildBlob(text: string, format: ExportFormat): Promise<{ blob: Blob; ext: string }> {
    if (format === 'txt' || format === 'md' || format === 'csv')
        return { blob: new Blob([text], { type: 'text/plain' }), ext: format };
    if (format === 'pdf') {
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
        pdf.setDocumentProperties({ title: 'Redacted Document', author: '', creator: 'Ciphera' });
        pdf.text(pdf.splitTextToSize(text, 532), 40, 40);
        return { blob: pdf.output('blob'), ext: 'pdf' };
    }
    if (format === 'docx') {
        const doc = new Document({ sections: [{ properties: {}, children: text.split('\n').map(line => new Paragraph({ children: [new TextRun(line)] })) }] });
        return { blob: await Packer.toBlob(doc), ext: 'docx' };
    }
    return { blob: new Blob([text], { type: 'text/plain' }), ext: 'txt' };
}

const FORMAT_OPTS: { value: ExportFormat; label: string }[] = [
    { value: 'txt',  label: '.TXT'  },
    { value: 'pdf',  label: '.PDF'  },
    { value: 'docx', label: '.DOCX' },
    { value: 'md',   label: '.MD'   },
    { value: 'csv',  label: '.CSV'  },
];

// ── Per-file progress bar ─────────────────────────────────────────────────────
function ProgressBar({ progress, status }: { progress: number; status: JobStatus }) {
    const color  = status === 'error' ? '#ef4444' : status === 'review_required' ? '#f59e0b' : status === 'done' ? '#4ade80' : '#F8FAFC';
    const filled = Math.max(0, Math.min(100, progress));
    return (
        <div className="flex items-center gap-3">
            <div className="flex-1 h-1.5 rounded-full bg-[rgba(248,250,252,0.08)] overflow-hidden">
                <div className="h-full rounded-full transition-all duration-300" style={{ width: `${filled}%`, background: color }} />
            </div>
            <span className="text-[11px] font-medium text-[rgba(248,250,252,0.55)] min-w-[34px] text-right">
                {filled}%
            </span>
        </div>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function BatchPage() {
    const { isGuest } = useAuth();
    const { rules, customRules }           = useDocumentStore();
    const { addAuditLog, incrementMetrics } = useSessionStore();

    const [jobs,         setJobs]         = useState<BatchJob[]>([]);
    const [isRunning,    setIsRunning]    = useState(false);
    const [isDragging,   setIsDragging]   = useState(false);
    const [globalFormat, setGlobalFormat] = useState<ExportFormat>('txt');
    const [previewJob,   setPreviewJob]   = useState<BatchJob | null>(null);
    const [isMounted,    setIsMounted]    = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => { setIsMounted(true); }, []);

    // ── Add files ─────────────────────────────────────────────────────────────
    const addFiles = (files: FileList | File[]) => {
        const arr       = Array.from(files);
        const supported = arr.filter(f => ['pdf','png','jpg','jpeg','txt','csv','json','md','docx'].includes(
            f.name.split('.').pop()?.toLowerCase() || ''
        ));
        const skipped = arr.length - supported.length;
        if (skipped > 0)
            useUiStore.getState().addToast(
                `${skipped} unsupported file(s) skipped`, 'warning'
            );
        setJobs(prev => [
            ...prev,
            ...supported.map(file => ({
                id:       `b_${Date.now()}_${Math.random().toString(36).slice(2)}`,
                file,
                status:   'queued' as JobStatus,
                progress: 0,
                entities: 0,
            })),
        ]);
    };

    const removeJob = (id: string) => {
        if (!isRunning) setJobs(prev => prev.filter(j => j.id !== id));
    };

    // ── Process a single file ─────────────────────────────────────────────────
    const processFile = useCallback(async (job: BatchJob) => {
        const t0 = Date.now();

        const setProgress = (progress: number) =>
            setJobs(prev => prev.map(j => j.id === job.id ? { ...j, progress } : j));

        setJobs(prev => prev.map(j =>
            j.id === job.id ? { ...j, status: 'processing', progress: 10 } : j
        ));

        try {
            const ext = job.file.name.split('.').pop()?.toLowerCase() || '';
            const isBinaryDoc = ['pdf', 'png', 'jpg', 'jpeg'].includes(ext);

            if (isBinaryDoc) {
                const up = await V3ApiClient.uploadDocument(job.file);
                setProgress(25);

                const rawEnts = await V3ApiClient.getEntities(up.document_id);
                setProgress(45);

                const mappedEnts: RedactionEntity[] = rawEnts.map(ent => {
                    const ruleKey = ENTITY_RULE_MAP[ent.entity_type];
                    const ruleCfg = ruleKey ? rules[ruleKey] : undefined;
                    const action = ruleCfg?.action || 'blackout';
                    const isActive = ruleCfg ? ruleCfg.isActive : true;
                    return {
                        ...ent,
                        status: isActive ? ent.status : 'rejected',
                        action,
                        replacement_text: redactionEngine.getRedactionReplacement(
                            ent.entity_type,
                            ent.text,
                            action,
                            customRules
                        ),
                    };
                });

                await V3ApiClient.updateEntities(up.document_id, mappedEnts);
                setProgress(60);

                const jobRes = await V3ApiClient.redactAsync(up.document_id);
                let finalBlob: Blob | null = null;
                let reviewReason: string | null = null;

                for (let poll = 0; poll < 60; poll++) {
                    await new Promise(r => setTimeout(r, 1000));
                    const st = await V3ApiClient.getJobStatus(jobRes.job_id);
                    setProgress(Math.min(92, 62 + poll * 2));
                    if (st.status === 'COMPLETED') {
                        finalBlob = await V3ApiClient.downloadJobResult(jobRes.job_id);
                        break;
                    }
                    if (st.status === 'REVIEW_REQUIRED') {
                        reviewReason = st.error_message || 'Scanned/raster document requires manual review in Workspace';
                        break;
                    }
                    if (st.status === 'FAILED') {
                        throw new Error(st.error_message || 'Redaction failed');
                    }
                }

                const acceptedCount = mappedEnts.filter(e => e.status === 'accepted').length;
                const elapsedMs = Date.now() - t0;

                if (reviewReason) {
                    setJobs(prev => prev.map(j =>
                        j.id === job.id
                            ? { ...j, status: 'review_required', progress: 100, documentId: up.document_id, entities: acceptedCount, error: reviewReason!, elapsedMs }
                            : j
                    ));
                    return;
                }
                if (!finalBlob) throw new Error('Redaction job timed out');

                incrementMetrics(1, acceptedCount);
                setJobs(prev => prev.map(j =>
                    j.id === job.id
                        ? { ...j, status: 'done', progress: 100, resultBlob: finalBlob!, documentId: up.document_id, entities: acceptedCount, elapsedMs }
                        : j
                ));
                return;
            }

            const { text } = await extractTextFromFile(job.file);
            setProgress(35);

            const result = await redactionEngine.tokenize(
                text, rules, customRules, 0.50, false, false
            );
            if (result.failed) throw new Error('Local core backend offline — uvicorn required');
            setProgress(70);

            const redacted = result.tokens.map(t => {
                if (t.type === 'text') return t.value;
                const isBI   = t.type in rules;
                const cr     = customRules.find(r => `custom_${r.id}` === t.type || r.id === t.type);
                const active = isBI ? rules[t.type as RuleType]?.isActive : cr?.isActive;
                if (!active) return t.value;
                const action = isBI
                    ? (rules[t.type as RuleType]?.action || 'replace')
                    : (cr?.action || 'replace');
                return redactionEngine.getRedactionReplacement(t.type, t.value, action, customRules);
            }).join('');

            const entityCount  = result.tokens.filter(t => t.type !== 'text').length;
            const rulesApplied = Array.from(new Set(result.tokens.filter(t => t.type !== 'text').map(t => t.type)));
            const elapsedMs    = Date.now() - t0;

            addAuditLog({
                id:                 'BATCH-' + Math.floor(Math.random() * 100000),
                name:               job.file.name,
                size:               (job.file.size / 1024).toFixed(1) + ' KB',
                date:               new Date().toLocaleString(),
                status:             'Completed',
                entitiesDiscovered: entityCount,
                rulesApplied,
            });
            incrementMetrics(1, entityCount);

            setJobs(prev => prev.map(j =>
                j.id === job.id
                    ? { ...j, status: 'done', progress: 100, result: redacted, entities: entityCount, elapsedMs }
                    : j
            ));
        } catch (err: any) {
            setJobs(prev => prev.map(j =>
                j.id === job.id ? { ...j, status: 'error', progress: 0, error: err.message } : j
            ));
        }
    }, [rules, customRules, addAuditLog, incrementMetrics]);

    // ── Run batch — parallel with concurrency = 3 ─────────────────────────────
    const runBatch = async () => {
        if (isGuest) {
            useUiStore.getState().addToast("Create a free account to use batch processing.", "info");
            return;
        }
        const queued = jobs.filter(j => j.status === 'queued');
        if (!queued.length || isRunning) return;
        setIsRunning(true);

        const CONCURRENCY = 3;
        for (let i = 0; i < queued.length; i += CONCURRENCY) {
            const chunk = queued.slice(i, i + CONCURRENCY);
            await Promise.all(chunk.map(job => processFile(job)));
        }

        setIsRunning(false);
        useUiStore.getState().addToast('Batch declassification complete', 'success');
    };

    // ── Download one ──────────────────────────────────────────────────────────
    const downloadOne = async (job: BatchJob) => {
        if (job.resultBlob) {
            await triggerDownload(job.resultBlob, buildBrandedFilename(job.file.name));
            return;
        }
        if (!job.result) return;
        const base        = job.file.name.replace(/\.[^.]+$/, '');
        const { blob, ext } = await buildBlob(job.result, globalFormat);
        await triggerDownload(blob, `${base}_ciphera_redacted.${ext}`);
    };

    // ── Download all as ZIP ───────────────────────────────────────────────────
    const downloadAllZip = async () => {
        const completed = jobs.filter(j => j.status === 'done' && (j.result || j.resultBlob));
        if (!completed.length) return;

        useUiStore.getState().addToast('Building ZIP…', 'info');
        const zip = new JSZip();
        const manifestEntries: Array<{ file: string; output_file: string; entities_redacted: number; elapsed_ms?: number }> = [];

        await Promise.all(completed.map(async job => {
            if (job.resultBlob) {
                const outName = buildBrandedFilename(job.file.name);
                const arrayBuf = await job.resultBlob.arrayBuffer();
                zip.file(outName, arrayBuf);
                manifestEntries.push({
                    file: job.file.name,
                    output_file: outName,
                    entities_redacted: job.entities,
                    elapsed_ms: job.elapsedMs,
                });
                return;
            }
            const base        = job.file.name.replace(/\.[^.]+$/, '');
            const { blob, ext } = await buildBlob(job.result!, globalFormat);
            const outName     = `${base}_ciphera_redacted.${ext}`;
            const arrayBuf    = await blob.arrayBuffer();
            zip.file(outName, arrayBuf);
            manifestEntries.push({
                file: job.file.name,
                output_file: outName,
                entities_redacted: job.entities,
                elapsed_ms: job.elapsedMs,
            });
        }));

        zip.file('ciphera_verification_manifest.json', JSON.stringify({
            secured_by: 'Ciphera',
            generated_at: new Date().toISOString(),
            total_files: manifestEntries.length,
            files: manifestEntries,
        }, null, 2));

        const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
        const saveRes = await triggerDownload(zipBlob, `ciphera_batch_${Date.now()}.zip`);
        if (saveRes !== 'cancelled') {
            useUiStore.getState().addToast(`${completed.length} files zipped and saved.`, 'success');
        }
    };

    const onDrop = (e: React.DragEvent) => {
        e.preventDefault(); setIsDragging(false);
        if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
    };

    const queuedCount    = jobs.filter(j => j.status === 'queued').length;
    const completedCount = jobs.filter(j => j.status === 'done').length;
    const totalEntities  = jobs.filter(j => j.status === 'done').reduce((s, j) => s + j.entities, 0);

    return (
        <div className="w-full p-6 md:p-10 min-h-screen selection:bg-[#F8FAFC] selection:text-[#131A26] bg-[#192233]">
            {previewJob && <PreviewModal job={previewJob} onClose={() => setPreviewJob(null)} />}
            <main className="max-w-5xl mx-auto space-y-8 pb-16">

                {/* ── HEADER ──────────────────────────────────────────────── */}
                <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 animate-header-in border-b border-[rgba(248,250,252,0.08)]">
                    <div>
                        <h1 className="text-[#F8FAFC] uppercase animate-title-in opacity-0"
                            style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: 'clamp(36px, 4vw, 56px)', lineHeight: 1, letterSpacing: '0.02em' }}>
                            BATCH PROCESSING
                        </h1>
                        <div className="animate-subline-in opacity-0 mt-3">
                            <p className="text-sm font-medium text-[rgba(248,250,252,0.85)]">
                                Process multiple PDFs, images, and text documents simultaneously
                            </p>
                            <p className="text-xs text-[rgba(248,250,252,0.5)] mt-1">
                                Applies your configured redaction rules and four-layer verification per file
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 pt-2 flex-wrap">
                        {/* ZIP download — shown when any files are done */}
                        {completedCount > 0 && (
                            <button onClick={downloadAllZip}
                                className="flex items-center gap-2 rounded-full text-xs font-medium text-[#F8FAFC] px-5 py-2.5 border border-[rgba(248,250,252,0.18)] bg-[#1E293D] hover:bg-[#26344E] hover:border-[rgba(248,250,252,0.4)] transition-all cursor-pointer">
                                <Archive className="w-3.5 h-3.5" />
                                Download All ({completedCount}) ZIP
                            </button>
                        )}
                        <button onClick={runBatch} disabled={isRunning || queuedCount === 0}
                            className="flex items-center gap-2 rounded-full bg-[#F8FAFC] text-[#131A26] px-6 py-2.5 text-xs font-semibold tracking-wide transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white/90 border-none">
                            {isRunning ? 'Processing...' : 'Start Batch →'}
                        </button>
                    </div>
                </header>

                {/* ── LIVE STATS BAR (OPEN STRIP) ──────────────────────────── */}
                {jobs.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 divide-x divide-[rgba(248,250,252,0.08)] border-b border-[rgba(248,250,252,0.08)] pb-6">
                        {[
                            { label: 'Queued',    value: queuedCount,                         color: 'rgba(248,250,252,0.6)' },
                            { label: 'Processing',value: jobs.filter(j=>j.status==='processing').length, color: '#F8FAFC' },
                            { label: 'Complete',  value: completedCount,                      color: '#F8FAFC' },
                            { label: 'Errors',    value: jobs.filter(j=>j.status==='error').length,   color: '#ef4444' },
                            { label: 'Entities removed', value: totalEntities,                color: '#F8FAFC' },
                        ].map(s => (
                            <div key={s.label} className="flex flex-col gap-1 px-5 first:pl-0">
                                <span className="text-[11px] font-medium text-[rgba(248,250,252,0.5)]">{s.label}</span>
                                <span style={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 900, fontSize: '30px', lineHeight: 1, color: s.color }}>{s.value}</span>
                            </div>
                        ))}
                    </div>
                )}

                {/* ── EXPORT FORMAT STRIP (OPEN) ───────────────────────────── */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-[rgba(248,250,252,0.08)] pb-6">
                    <span className="text-xs font-semibold text-[rgba(248,250,252,0.65)]">Export format:</span>
                    <div className="flex gap-2.5 flex-wrap">
                        {FORMAT_OPTS.map(opt => (
                            <button key={opt.value} onClick={() => setGlobalFormat(opt.value)}
                                className={`rounded-full text-xs font-medium px-4 py-1.5 transition-all cursor-pointer ${globalFormat === opt.value
                                    ? 'bg-[#F8FAFC] text-[#131A26] border border-[#F8FAFC]'
                                    : 'bg-transparent text-[rgba(248,250,252,0.65)] border border-[rgba(248,250,252,0.16)] hover:border-[rgba(248,250,252,0.4)] hover:text-[#F8FAFC]'}`}>
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>

                {isGuest && (
                    <div className="border-b border-[rgba(248,250,252,0.08)] py-10 text-center">
                        <div className="text-sm font-semibold text-[#F8FAFC] mb-2">
                            Account Required for Batch Processing
                        </div>
                        <div className="text-xs text-[rgba(248,250,252,0.55)] mb-6 leading-relaxed">
                            Create a free account to process multiple documents at once.<br />
                            Single-file redaction is available on the Redact page.
                        </div>
                        <div className="flex gap-3 justify-center flex-wrap">
                            <Link href="/register" className="rounded-full bg-[#F8FAFC] text-[#131A26] text-xs font-semibold px-6 py-2.5 no-underline hover:bg-white/90 transition-all">
                                Create Free Account →
                            </Link>
                            <Link href="/redact" className="rounded-full bg-transparent border border-[rgba(248,250,252,0.18)] text-[rgba(248,250,252,0.8)] text-xs font-medium px-6 py-2.5 no-underline hover:border-[#F8FAFC] hover:text-[#F8FAFC] transition-all">
                                Go to Redact →
                            </Link>
                        </div>
                    </div>
                )}
                {!isGuest && (
                    <>
                {/* ── DROP ZONE (DASHED, UN-BOXED) ─────────────────────────── */}
                <div onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={onDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`group rounded-2xl relative flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-300 overflow-hidden border border-dashed p-10 gap-4 min-h-[210px] ${isDragging
                        ? 'border-[#F8FAFC] bg-[rgba(248,250,252,0.04)]'
                        : 'border-[rgba(248,250,252,0.18)] bg-transparent hover:border-[rgba(248,250,252,0.4)]'}`}>
                    <input ref={fileInputRef} type="file" multiple className="hidden" accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.json,.md,.docx"
                        onChange={e => { if (e.target.files?.length) addFiles(e.target.files); }} />
                    <div className="relative">
                        <UploadCloud className="w-10 h-10 transition-transform duration-300 group-hover:-translate-y-1 text-[rgba(248,250,252,0.45)] group-hover:text-[#F8FAFC]" />
                    </div>
                    <h2 className="text-[#F8FAFC] uppercase"
                        style={{ fontFamily: '"Barlow Condensed", sans-serif', fontSize: '24px', fontWeight: 900, margin: 0, letterSpacing: '0.05em' }}>
                        Batch Upload
                    </h2>
                    <p className="text-xs text-[rgba(248,250,252,0.6)] m-0">
                        Drop files here or click to select
                    </p>
                    <div className="flex gap-2 justify-center flex-wrap mt-1">
                        {['.PDF','.PNG','.JPG','.TXT','.CSV','.JSON','.MD','.DOCX'].map(ext => (
                            <span key={ext}
                                className="rounded-full text-[11px] font-medium text-[rgba(248,250,252,0.65)] border border-[rgba(248,250,252,0.18)] bg-[rgba(19,26,38,0.45)] px-3 py-0.5 group-hover:border-[rgba(248,250,252,0.4)] group-hover:text-[#F8FAFC] transition-colors">
                                {ext}
                            </span>
                        ))}
                    </div>
                </div>

                {/* ── JOB LIST (OPEN HAIRLINE ROWS) ────────────────────────── */}
                {jobs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center animate-card-in py-10 gap-2 border-t border-b border-[rgba(248,250,252,0.08)]">
                        <div className="text-sm font-medium text-[rgba(248,250,252,0.55)]">No files queued</div>
                        <div className="text-xs text-[rgba(248,250,252,0.4)]">Add text, CSV, JSON, Markdown, or Word files above to start redacting.</div>
                    </div>
                ) : (
                    <div className="border-t border-b border-[rgba(248,250,252,0.08)]">
                        <div className="border-b border-[rgba(248,250,252,0.08)] flex justify-between items-center py-3.5 px-2">
                            <span className="text-sm font-semibold text-[#F8FAFC]">Queue ({jobs.length} files)</span>
                            <span className="text-xs text-[rgba(248,250,252,0.55)]">
                                {isRunning ? 'Processing...' : 'Ready'}
                            </span>
                        </div>

                        <div className="flex flex-col bg-transparent">
                            {jobs.map((job, i) => (
                                <div key={job.id}
                                    className="hover:bg-[rgba(248,250,252,0.03)] transition-colors border-b border-[rgba(248,250,252,0.07)] last:border-b-0 animate-row-in group relative px-2 py-4">

                                    {/* Top row: filename + size + status + actions */}
                                    <div className="grid items-center" style={{ gridTemplateColumns: '1fr auto auto', gap: '16px', marginBottom: job.status === 'processing' || job.status === 'done' || job.status === 'review_required' || job.status === 'error' ? '8px' : '0' }}>
                                        <div className="flex items-center gap-3 pr-4 min-w-0">
                                            <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                                                {job.file.name}
                                            </span>
                                            {job.status === 'done' && (
                                                <span className="rounded-full text-[10px] font-medium text-[#E2E8F0] border border-[rgba(248,250,252,0.22)] px-2.5 py-0.5 bg-[rgba(248,250,252,0.06)] shrink-0 whitespace-nowrap">
                                                    {job.entities} entities{job.elapsedMs ? ` · ${(job.elapsedMs / 1000).toFixed(1)}s` : ''}
                                                </span>
                                            )}
                                            {job.status === 'review_required' && (
                                                <span className="rounded-full text-[10px] font-medium text-[#fbbf24] border border-[rgba(245,158,11,0.35)] px-2.5 py-0.5 bg-[rgba(245,158,11,0.1)] shrink-0 whitespace-nowrap" title={job.error}>
                                                    Review Required
                                                </span>
                                            )}
                                            {job.status === 'error' && (
                                                <span className="rounded-full text-[10px] text-[#ef4444] border border-[rgba(239,68,68,0.28)] px-2.5 py-0.5 shrink-0 whitespace-nowrap" title={job.error}>
                                                    ✗ Error
                                                </span>
                                            )}
                                        </div>

                                        <div className="text-xs text-[rgba(248,250,252,0.45)] whitespace-nowrap">
                                            {(job.file.size / 1024).toFixed(1)} KB
                                        </div>

                                        {/* Actions */}
                                        <div className="flex items-center gap-2 justify-end">
                                            {/* Status label when not done */}
                                            {job.status === 'queued' && (
                                                <span className="text-[11px] font-medium text-[rgba(248,250,252,0.45)]">Queued</span>
                                            )}
                                            {job.status === 'processing' && (
                                                <span className="text-[11px] font-medium text-[#F8FAFC]" style={{ animation: 'pulse-txt 1.2s ease-in-out infinite' }}>Processing</span>
                                            )}
                                            {/* Done actions */}
                                            <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                {job.status === 'review_required' && (
                                                    <Link href="/redact"
                                                        className="rounded-full px-3.5 py-1 text-xs font-semibold bg-[#f59e0b] text-[#131A26] no-underline hover:opacity-90 transition-all">
                                                        Review in Workspace →
                                                    </Link>
                                                )}
                                                {job.status === 'done' && (job.result || job.resultBlob) && (
                                                    <>
                                                        {job.result && (
                                                            <button onClick={() => setPreviewJob(job)}
                                                                className="rounded-full px-3.5 py-1 text-xs font-medium bg-transparent text-[rgba(248,250,252,0.8)] border border-[rgba(248,250,252,0.2)] hover:border-[#F8FAFC] hover:text-[#F8FAFC] transition-colors cursor-pointer">
                                                                Preview
                                                            </button>
                                                        )}
                                                        <button onClick={() => downloadOne(job)}
                                                            className="rounded-full px-3.5 py-1 text-xs font-semibold bg-[#F8FAFC] text-[#131A26] border-none hover:bg-white/90 transition-all cursor-pointer flex items-center gap-1">
                                                            <Download className="w-3.5 h-3.5" />Download
                                                        </button>
                                                    </>
                                                )}
                                                {job.status !== 'processing' && (
                                                    <button onClick={() => removeJob(job.id)}
                                                        className="rounded-full p-1.5 text-[rgba(248,250,252,0.45)] hover:text-[#F8FAFC] hover:bg-[rgba(248,250,252,0.08)] bg-transparent border-none cursor-pointer transition-colors">
                                                        <X className="w-4 h-4" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Per-file progress bar */}
                                    {(job.status === 'processing' || job.status === 'done' || job.status === 'review_required' || job.status === 'error') && (
                                        <ProgressBar progress={job.progress} status={job.status} />
                                    )}

                                    {/* Error message */}
                                    {job.status === 'error' && job.error && (
                                        <div className="text-xs text-[#ef4444]/80 mt-1">
                                            {job.error}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                </>
                )}

            </main>

            <style jsx global>{`
                @keyframes title-in { from{transform:translateY(16px);opacity:0} to{transform:translateY(0);opacity:1} }
                @keyframes card-in { from{transform:translateY(12px);opacity:0} to{transform:translateY(0);opacity:1} }
                @keyframes row-in { from{transform:translateY(8px);opacity:0} to{transform:translateY(0);opacity:1} }
                @keyframes pulse-txt { 0%,100%{opacity:1} 50%{opacity:0.4} }
                .animate-title-in { animation: title-in 0.5s cubic-bezier(0.16,1,0.3,1) forwards; animation-delay:150ms; }
                .animate-subline-in { animation: title-in 0.5s cubic-bezier(0.16,1,0.3,1) forwards; animation-delay:250ms; }
                .animate-card-in { animation: card-in 0.45s cubic-bezier(0.16,1,0.3,1) forwards; }
                .animate-row-in { animation: row-in 0.3s ease forwards; }
            `}</style>
        </div>
    );
}