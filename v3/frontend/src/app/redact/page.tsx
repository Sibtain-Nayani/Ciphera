"use client";
import { ConfidenceSlider } from '@/components/redact/ConfidenceSlider';
import { TemplateSelector } from '@/components/redact/TemplateSelector';
import { ExportModal, ExportPageSelection } from '@/components/redact/ExportModal';
import { EntityReviewModal } from '@/components/redact/EntityReviewModal';
import { exportMultiplePages } from '@/lib/multiPageExport';
import { useTemplateStore } from '@/store/templateStore';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    Download, FileText, Eye, Shield,
    ChevronLeft, UploadCloud, ChevronUp, ChevronDown, X,
    AlertTriangle, Trash2, CheckCircle2, ChevronRight,
    ScanFace, Layers, Mail, Phone, CreditCard, Lock,
    User, Calendar, Globe, Network, Fingerprint,
    BookKey, Building2, Landmark, Vote, Car, MapPin,
    Activity, Hash, Columns2,
} from 'lucide-react';
import { useDocumentStore, RuleType, DocumentState } from '@/store/documentStore';
import { useCanvasStore } from '@/store/canvasStore';
import { useUiStore } from '@/store/uiStore';
import { redactionEngine, Token, sessionMapper } from '@/lib/redactionEngine';
import { useSessionStore } from '@/store/sessionStore';
import { AnimatedToken, PlainTextToken } from '@/components/redact/AnimatedToken';
import { extractTextFromFile, exportRedactedText, exportVisualCanvas } from '@/lib/fileFormat';
import { convertPdfToImages, PdfPageData } from '@/lib/pdfRenderer';
import { extractOcrData, mapOcrToShapes, removeShapesByRule } from '@/lib/ocrEngine';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

const CanvasEngine = dynamic(
    () => import('@/components/canvas/CanvasEngine').then(m => m.CanvasEngine),
    { ssr: false }
);

type LoaderStage = 'idle' | 'rendering' | 'ocr' | 'analyzing' | 'mapping' | 'face';
const LOADER_MSG: Record<LoaderStage, { title: string; sub: string }> = {
    idle:      { title: '',                      sub: '' },
    rendering: { title: 'Rendering PDF Pages…',  sub: 'Converting pages to high-res images' },
    ocr:       { title: 'Running OCR Pipeline…', sub: 'Extracting text with Tesseract WASM' },
    analyzing: { title: 'Analyzing Document…',   sub: 'Multi-layer detection pipeline' },
    mapping:   { title: 'Mapping Redactions…',   sub: 'Placing overlays on canvas' },
    face:      { title: 'Detecting Faces…',      sub: 'Running OpenCV face detection' },
};

interface RuleMeta { id: RuleType; label: string; icon: React.ReactNode; color: string; }
const RULE_GROUPS: { label: string; accent: string; icon: React.ReactNode; rules: RuleMeta[] }[] = [
    {
        label: 'Identity & Contact', accent: '#F8FAFC', icon: <User className="w-3.5 h-3.5" />,
        rules: [
            { id: 'names',   label: 'Names (NLP)',   icon: <User className="w-3.5 h-3.5" />,     color: '#F8FAFC' },
            { id: 'email',   label: 'Email',         icon: <Mail className="w-3.5 h-3.5" />,     color: '#F8FAFC' },
            { id: 'phone',   label: 'Phone',         icon: <Phone className="w-3.5 h-3.5" />,    color: '#F8FAFC' },
            { id: 'dob',     label: 'Date of Birth', icon: <Calendar className="w-3.5 h-3.5" />, color: '#F8FAFC' },
            { id: 'date',    label: 'General Dates', icon: <Calendar className="w-3.5 h-3.5" />, color: '#F8FAFC' },
        ],
    },
    {
        label: 'Financial', accent: '#F8FAFC', icon: <CreditCard className="w-3.5 h-3.5" />,
        rules: [
            { id: 'creditCard', label: 'Credit Card', icon: <CreditCard className="w-3.5 h-3.5" />, color: '#F8FAFC' },
            { id: 'ssn',        label: 'SSN / TIN',   icon: <Lock className="w-3.5 h-3.5" />,       color: '#F8FAFC' },
        ],
    },
    {
        label: 'Indian PII', accent: '#F8FAFC', icon: <Fingerprint className="w-3.5 h-3.5" />,
        rules: [
            { id: 'aadhaar',        label: 'Aadhaar',         icon: <Fingerprint className="w-3.5 h-3.5" />, color: '#F8FAFC' },
            { id: 'pan',            label: 'PAN',             icon: <BookKey className="w-3.5 h-3.5" />,     color: '#F8FAFC' },
            { id: 'gst',            label: 'GST / GSTIN',     icon: <Building2 className="w-3.5 h-3.5" />,  color: '#F8FAFC' },
            { id: 'ifsc',           label: 'IFSC Code',       icon: <Landmark className="w-3.5 h-3.5" />,   color: '#F8FAFC' },
            { id: 'voterId',        label: 'Voter ID',        icon: <Vote className="w-3.5 h-3.5" />,       color: '#F8FAFC' },
            { id: 'passport',       label: 'Passport',        icon: <MapPin className="w-3.5 h-3.5" />,     color: '#F8FAFC' },
            { id: 'vehicleReg',     label: 'Vehicle Reg',     icon: <Car className="w-3.5 h-3.5" />,        color: '#F8FAFC' },
            { id: 'upi',            label: 'UPI ID',          icon: <Hash className="w-3.5 h-3.5" />,       color: '#F8FAFC' },
            { id: 'bankAccount',    label: 'Bank Account',    icon: <Landmark className="w-3.5 h-3.5" />,   color: '#F8FAFC' },
            { id: 'drivingLicence', label: 'Driving Licence', icon: <Car className="w-3.5 h-3.5" />,        color: '#F8FAFC' },
            { id: 'pinCode',        label: 'PIN Code',        icon: <MapPin className="w-3.5 h-3.5" />,     color: '#F8FAFC' },
        ],
    },
    {
        label: 'Network & System', accent: '#F8FAFC', icon: <Globe className="w-3.5 h-3.5" />,
        rules: [
            { id: 'url', label: 'URLs',         icon: <Globe className="w-3.5 h-3.5" />,   color: '#F8FAFC' },
            { id: 'ip',  label: 'IP Addresses', icon: <Network className="w-3.5 h-3.5" />, color: '#F8FAFC' },
        ],
    },
];

const ENTITY_COLORS: Record<string, string> = {
        email: '#60A5FA', phone: '#34D399', creditCard: '#F59E0B', ssn: '#F472B6',
        names: '#3B82F6', dob: '#F87171', date: '#94A3B8', url: '#06B6D4', ip: '#A78BFA',
        aadhaar: '#F8FAFC', pan: '#EAB308', gst: '#2DD4BF', ifsc: '#F8FAFC',
        voterId: '#EC4899', passport: '#818CF8', vehicleReg: '#FB7185',
        upi: '#A78BFA', bankAccount: '#34D399', drivingLicence: '#F472B6', pinCode: '#60A5FA',
    };

// ── Persist audit log to backend DB (silent fail — localStorage is fallback) ──
function persistAuditLog(
    entry: {
        id: string; name: string; size: string; date: string;
        status: string; entities_discovered: number; rules_applied: string[];
    },
    skip = false,
) {
    if (skip) return;
    fetch(api('/api/v3/audit/log'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...entry, session_id: 'default' }),
    }).catch(() => {});
}

export default function WorkspacePage() {
    const { isGuest } = useAuth();
    const {
        rawText, setRawText, previewMode, rules, setPreviewMode,
        toggleRule, fileType, fileName, customRules, clearWorkspace,
    } = useDocumentStore();

    const [threshold,       setThreshold]      = useState(0.50);
    const [tokens,          setTokens]         = useState<Token[]>([]);
    const [backendEntities, setBackendEntities] = useState<any[]>([]);
    const [isDragging,      setIsDragging]      = useState(false);
    const [isDrawerOpen,    setIsDrawerOpen]    = useState(false);
    const [loaderStage,     setLoaderStage]     = useState<LoaderStage>('idle');
    const [redactionFailed, setRedactionFailed] = useState(false);
    const [hasReviewed,     setHasReviewed]     = useState(false);
    const [pdfPages,        setPdfPages]        = useState<PdfPageData[]>([]);
    const [currentPage,     setCurrentPage]     = useState(1);
    const [showExportModal, setShowExportModal] = useState(false);
    const [showReviewModal, setShowReviewModal] = useState(false);
    const [isExporting,     setIsExporting]     = useState(false);
    const [exportProgress,  setExportProgress]  = useState<{ current: number; total: number; status: string } | null>(null);
    const [approvedIds,     setApprovedIds]     = useState<Set<string> | null>(null);
    const [actionOverrides, setActionOverrides] = useState<Record<string, import('@/store/documentStore').RedactionAction>>({});
    const [splitView,       setSplitView]       = useState(false);
    // Banner shown when auto-classifier detects a document type
    const [classifierBanner, setClassifierBanner] = useState<string | null>(null);
    const [reviewRequired, setReviewRequired] = useState<string | null>(null);
    const [languageMode, setLanguageMode] = useState<'english'|'hindi'|'mixed'>('english');

    const [openGroups,     setOpenGroups]     = useState<Record<string, boolean>>(Object.fromEntries(RULE_GROUPS.map(g => [g.label, true])));
    const [customOpen,     setCustomOpen]     = useState(false);
    const [addRuleOpen,    setAddRuleOpen]    = useState(false);
    const [newRuleLabel,   setNewRuleLabel]   = useState('');
    const [newRulePattern, setNewRulePattern] = useState('');
    const [newRuleColor,   setNewRuleColor]   = useState<import('@/store/documentStore').PresetColor>('#3B82F6');
    const mlScoringRef = useRef<boolean>(true);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { ocrResult, shapes } = useCanvasStore();
    const { addAuditLog, incrementMetrics } = useSessionStore();
    const { addCustomRule, toggleCustomRule, removeCustomRule } = useDocumentStore();
    const [pendingSave, setPendingSave] = useState<{ blob: Blob; filename: string } | null>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'w') { e.preventDefault(); handleClearWorkspace(); }
            if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); setPreviewMode(useDocumentStore.getState().previewMode === 'original' ? 'redacted' : 'original'); }
            if (fileType === 'pdf' && pdfPages.length > 1) {
                if (e.key === 'ArrowRight') goToPage(currentPage + 1);
                if (e.key === 'ArrowLeft')  goToPage(currentPage - 1);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [currentPage, pdfPages, fileType]);

    const handleClearWorkspace = () => {
        clearWorkspace();
        useCanvasStore.getState().setImageSrc(null);
        useCanvasStore.getState().setShapes([]);
        useCanvasStore.getState().setOcrResult(null);
        setPdfPages([]); setCurrentPage(1); setLoaderStage('idle');
        setApprovedIds(null); setClassifierBanner(null);
        setActionOverrides({});
    };

    // Read preferences saved in Settings → Language tab
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const savedLang  = localStorage.getItem('ciphera_lang_mode') as 'auto'|'english'|'hindi'|'mixed'|null;
        const savedConf  = localStorage.getItem('ciphera_conf_threshold');
        const savedMl    = localStorage.getItem('ciphera_ml_scoring');
        if (savedLang && savedLang !== 'auto') setLanguageMode(savedLang as 'english'|'hindi'|'mixed');
        if (savedConf) setThreshold(parseFloat(savedConf));
        // ML scoring preference is passed to redactionEngine.tokenize() as 6th arg
        // Store it in a ref so the debounced effect can read it
        if (savedMl !== null) mlScoringRef.current = savedMl === 'true';
        // Guests don't get ML scoring — it requires auth
        if (isGuest) mlScoringRef.current = false;
    }, []);

    useEffect(() => { sessionMapper.clear(); setHasReviewed(false); setApprovedIds(null); }, [rawText, fileType]);

    // Filter backend entities locally OR tokenize raw text / sample docs via backend
    useEffect(() => {
        if (!backendEntities.length) {
            if (fileType === 'pdf' || fileType === 'image') {
                setTokens([]);
                return;
            }
            if (!rawText.trim()) {
                setTokens([]);
                useCanvasStore.getState().setShapes([]);
                return;
            }
            let cancelled = false;
            const timer = setTimeout(async () => {
                const res = await redactionEngine.tokenize(
                    rawText,
                    rules,
                    customRules,
                    threshold,
                    false,
                    mlScoringRef.current,
                    fileName,
                    languageMode,
                );
                if (cancelled) return;
                setRedactionFailed(res.failed);
                if (!res.failed && res.tokens.length > 0) {
                    setTokens(res.tokens);
                } else {
                    setTokens([{ id: 'text_all', type: 'text', value: rawText }]);
                }
            }, 250);
            return () => {
                cancelled = true;
                clearTimeout(timer);
            };
        }

        import('@/lib/v3ApiClient').then(({ V3ApiClient, mapBackendEntityToRuleType }) => {
            const filteredEntities = backendEntities.filter(e => {
                if (e.score < threshold) return false;
                const mappedRule = mapBackendEntityToRuleType(e.entity_type) as RuleType;
                const cfg = rules[mappedRule];
                return cfg ? cfg.isActive : true;
            });

            const newTokens = V3ApiClient.convertEntitiesToTokens(rawText, filteredEntities);
            setTokens(newTokens);

            // Also update Canvas Shapes
            if (fileType === 'pdf' || fileType === 'image') {
                const scale = fileType === 'pdf' ? 3.0 : 1.0;
                const shapes = filteredEntities.filter(e => e.bbox && e.page_num === currentPage).map((e) => {
                    return {
                        id: e.id,
                        ruleType: mapBackendEntityToRuleType(e.entity_type) as RuleType,
                        type: 'blackout' as const,
                        x: e.bbox!.x0 * scale,
                        y: e.bbox!.y0 * scale,
                        width: (e.bbox!.x1 - e.bbox!.x0) * scale,
                        height: (e.bbox!.y1 - e.bbox!.y0) * scale,
                    };
                });
                useCanvasStore.getState().setShapes(shapes);
            }
        });
    }, [backendEntities, threshold, rules, customRules, rawText, currentPage, fileType, fileName, languageMode]);

    const isCanvasMode     = fileType === 'pdf' || fileType === 'image';
    const activeRulesCount = Object.values(rules).filter(r => r.isActive).length;
    const totalMatches     = isCanvasMode ? shapes.length : tokens.filter(t => t.type !== 'text').length;
    const countByRuleType  = isCanvasMode
        ? shapes.reduce((acc, s) => {
            const key = s.ruleType || 'custom';
            acc[key] = (acc[key] || 0) + 1;
            return acc;
        }, {} as Record<string, number>)
        : tokens.reduce((acc, t) => {
            if (t.type !== 'text') acc[t.type] = (acc[t.type] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);

    const effectiveTokens = approvedIds
        ? tokens.map(t => t.type === 'text' || approvedIds.has(t.id) ? t : { ...t, type: 'text' as const })
        : tokens;

    // ── Auto document classifier ──────────────────────────────────────────────
    const runClassifier = async (text: string, filename: string) => {
        try {
            const res = await fetch(api('/api/v3/classify'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: text.slice(0, 2000), filename }),
            });
            if (!res.ok) return;
            const cls = await res.json();
            if (cls.confidence > 0.3 && cls.auto_template) {
                // Apply matching template
                const allTemplates = useTemplateStore.getState().getAllTemplates();
                const template     = allTemplates.find((t: any) => t.id === cls.auto_template);
                if (template) {
                    const { toggleRule: tr, setRuleAction: sra } = useDocumentStore.getState();
                    const currentRules = useDocumentStore.getState().rules;
                    (Object.keys(template.rules) as RuleType[]).forEach(ruleId => {
                        const tmpl = template.rules[ruleId];
                        const curr = currentRules[ruleId];
                        if (curr && tmpl.isActive !== curr.isActive) tr(ruleId);
                        if (curr && tmpl.action !== curr.action) sra(ruleId, tmpl.action);
                    });
                    setClassifierBanner(
                        `Auto-detected: ${cls.document_type.toUpperCase()} document · "${template.name}" template applied (${Math.round(cls.confidence * 100)}% confidence)`
                    );
                    setTimeout(() => setClassifierBanner(null), 6000);
                }
            }
        } catch { /* classifier offline — no-op */ }
    };
    const detectLanguage = async (text: string) => {
    try {
        const res = await fetch(api('/api/v3/detect-language'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: text.slice(0, 3000) }),
        });
        if (!res.ok) return;
        const data = await res.json();
        setLanguageMode(data.mode || 'english');
    } catch { /* language detection offline — no-op */ }
};

    const handleToggleRule = useCallback(async (ruleId: RuleType) => {
        const wasActive = rules[ruleId]?.isActive ?? false;
        toggleRule(ruleId);
        if ((fileType === 'image' || fileType === 'pdf') && ocrResult) {
            if (wasActive) {
                useCanvasStore.getState().setShapes(prev => removeShapesByRule(prev, ruleId));
            } else {
                const updatedRules = { ...rules, [ruleId]: { ...rules[ruleId], isActive: true } };
                const newShapes    = await mapOcrToShapes(ocrResult, updatedRules, customRules, threshold, languageMode);
                const filtered     = newShapes.filter(s => s.ruleType === ruleId);
                useCanvasStore.getState().setShapes(prev => [
                    ...prev.filter(s => s.ruleType !== ruleId),
                    ...filtered,
                ]);
            }
        }
    }, [rules, fileType, ocrResult, customRules, toggleRule, threshold, languageMode]);

    const goToPage = async (page: number) => {
        if (page < 1 || page > pdfPages.length) return;
        setCurrentPage(page);
        const pd = pdfPages[page - 1];
        useCanvasStore.getState().setImageSrc(pd.dataUri);
        useCanvasStore.getState().setShapes([]);
        // The useEffect will automatically update shapes because currentPage changed
    };

    const processBackendEntities = async (docId: string, pageNum: number, currentText: string = '') => {
        const { V3ApiClient } = await import('@/lib/v3ApiClient');
        try {
            setLoaderStage('analyzing');
            const entities = await V3ApiClient.getEntities(docId);
            setBackendEntities(entities);
            setLoaderStage('idle');
        } catch (e) {
            console.error("Failed to fetch entities", e);
            useUiStore.getState().addToast("Failed to fetch document entities.", "error");
            setLoaderStage('idle');
        }
    };

    const handleFileUpload = async (file: File) => {
        if (!file) return;
        setClassifierBanner(null);
        setReviewRequired(null);
        
        // 1. Upload to backend
        let docId = '';
        let fullText = '';
        try {
            setLoaderStage('analyzing');
            const { V3ApiClient } = await import('@/lib/v3ApiClient');
            const mode = threshold <= 0.35 ? 'high_recall' : threshold >= 0.7 ? 'high_precision' : 'balanced';
            const uploadRes = await V3ApiClient.uploadDocument(file, 'default-org', { mode, threshold: 0.25 });
            docId = uploadRes.document_id;
            useDocumentStore.getState().setDocumentId(docId);

            if ((uploadRes as any)?.status === 'review_required') {
                setReviewRequired((uploadRes as any)?.reason || 'This document was flagged for manual review before export.');
            }

            // Fetch canonical JSON to get raw text
            const canonical = await V3ApiClient.getCanonical(docId);
            fullText = canonical.full_text || '';
            setRawText(fullText);
            
        } catch (err) {
            console.error("Upload failed", err);
            useUiStore.getState().addToast("Backend upload failed.", "error");
            setLoaderStage('idle');
            return;
        }

        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
            useDocumentStore.getState().setFileMetadata(file.name, 'image', file);
            setPdfPages([]);
            const reader = new FileReader();
            reader.onload = async (e) => {
                if (e.target?.result) {
                    useCanvasStore.getState().setImageSrc(e.target.result as string);
                    await processBackendEntities(docId, 1, fullText);
                }
            };
            reader.readAsDataURL(file); return;
        }
        if (ext === 'pdf') {
            useDocumentStore.getState().setFileMetadata(file.name, 'pdf', file);
            setLoaderStage('rendering');
            try {
                const pages = await convertPdfToImages(file, 3.0);
                setPdfPages(pages); setCurrentPage(1);
                if (pages.length > 0) {
                    useCanvasStore.getState().setImageSrc(pages[0].dataUri);
                    await processBackendEntities(docId, 1, fullText);
                }
            } catch { useUiStore.getState().addToast("Failed to render PDF.", "error"); setLoaderStage('idle'); }
            return;
        }
        try {
            useDocumentStore.getState().setFileMetadata(file.name, (ext as any) || 'txt', file);
            await runClassifier(fullText, file.name);
            await detectLanguage(fullText);
            await processBackendEntities(docId, 1, fullText);
        } catch { 
            useUiStore.getState().addToast("File format not supported.", "error"); 
        }
    };

    const onDrop = (e: React.DragEvent) => {
        e.preventDefault(); setIsDragging(false);
        if (e.dataTransfer.files?.length) handleFileUpload(e.dataTransfer.files[0]);
    };

    const handleFaceRedaction = async () => {
        const src = useCanvasStore.getState().imageSrc;
        if (!src) { useUiStore.getState().addToast("No image loaded.", "warning"); return; }
        setLoaderStage('face');
        try {
            const blob = await (await fetch(src)).blob();
            let fd = new FormData();
            fd.append('file', blob, 'image.png'); fd.append('mode', 'blur'); fd.append('sensitivity', 'medium');
            let resp = await fetch(api('/api/v3/redact-image'), { method: 'POST', body: fd });
            if (!resp.ok) throw new Error(`${resp.status}`);
            let data = await resp.json();

            // If 0 faces found at medium sensitivity, try high sensitivity
            if (data.face_count === 0) {
                fd = new FormData();
                fd.append('file', blob, 'image.png'); fd.append('mode', 'blur'); fd.append('sensitivity', 'high');
                resp = await fetch(api('/api/v3/redact-image'), { method: 'POST', body: fd });
                if (resp.ok) {
                    data = await resp.json();
                }
            }

            if (data.face_count === 0) {
                useUiStore.getState().addToast("No faces detected in document.", "info");
                return;
            }
            const faceShapes = data.faces.map((f: any, i: number) => {
                const padX = Math.round(f.width * 0.10);
                const padY = Math.round(f.height * 0.12);
                return {
                    id: `face_${Date.now()}_${i}`,
                    type: 'blackout' as const,
                    x: Math.max(0, f.x - padX),
                    y: Math.max(0, f.y - padY),
                    width: f.width + padX * 2,
                    height: f.height + padY * 2,
                };
            });
            useCanvasStore.getState().setShapes(prev => [
                ...prev.filter((s: any) => !s.id.startsWith('face_')),
                ...faceShapes,
            ]);
            useUiStore.getState().addToast(`${data.face_count} face(s) redacted.`, 'success');
        } catch { useUiStore.getState().addToast("Face redaction failed.", "error"); }
        finally { setLoaderStage('idle'); }
    };

    const buildRedactedText = (
        tokensToUse: Token[],
        overridesMap: Record<string, import('@/store/documentStore').RedactionAction> = actionOverrides,
    ) => tokensToUse.map(t => {
        if (t.type === 'text') return t.value;
        const isBI   = t.type in rules;
        const cr     = customRules.find(r => `custom_${r.id}` === t.type || r.id === t.type);
        const active = isBI ? rules[t.type as RuleType]?.isActive : cr?.isActive;
        if (!active) return t.value;
        const action = overridesMap[t.id]
            || (isBI ? (rules[t.type as RuleType]?.action || 'replace') : (cr?.action || 'replace'));
        return redactionEngine.getRedactionReplacement(t.type, t.value, action, customRules);
    }).join('');

    const exportSecureFile = async (
        formatOverride?: DocumentState['fileType'] | string,
        approvedIdsOverride?: Set<string>,
        actionOverridesOverride?: Record<string, import('@/store/documentStore').RedactionAction>,
    ) => {
        if (isGuest) { useUiStore.getState().addToast("Create a free account to export redacted files.", "info"); return; }
        const { fileType, fileName, documentId } = useDocumentStore.getState();

        // Handle explicit PNG / JPG image export from the canvas
        if ((formatOverride === 'png' || formatOverride === 'jpg') && (fileType === 'pdf' || fileType === 'image')) {
            const { imageSrc, shapes } = useCanvasStore.getState();
            if (!imageSrc) {
                useUiStore.getState().addToast("No rendered page to export.", "error");
                return;
            }
            setIsExporting(true);
            try {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.src = imageSrc;
                await new Promise<void>((resolve, reject) => {
                    img.onload = () => resolve();
                    img.onerror = () => reject(new Error('Failed to load page image'));
                });
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('Canvas 2D context unavailable');
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                ctx.fillStyle = '#000000';
                for (const s of shapes) {
                    ctx.fillRect(s.x, s.y, s.width, s.height);
                }
                const mime = formatOverride === 'jpg' ? 'image/jpeg' : 'image/png';
                const dataUrl = canvas.toDataURL(mime, 0.95);
                const { exportVisualCanvas } = await import('@/lib/fileFormat');
                await exportVisualCanvas(dataUrl, fileName, formatOverride);
                useUiStore.getState().addToast(`Redacted ${formatOverride.toUpperCase()} downloaded.`, 'success');
                return;
            } catch (err: any) {
                console.error("Image export failed:", err);
                useUiStore.getState().addToast(err.message || "Export failed. Try again.", "error");
                return;
            } finally {
                setIsExporting(false);
                setExportProgress(null);
            }
        }
        
        // Handle text-based documents (.txt, .csv, .json, .md, .docx, pasted text, samples)
        if (fileType !== 'pdf' && fileType !== 'image') {
            setIsExporting(true);
            try {
                const activeApproved = approvedIdsOverride ?? approvedIds;
                const tokensForExport = activeApproved
                    ? tokens.map(t => t.type === 'text' || activeApproved.has(t.id) ? t : { ...t, type: 'text' as const })
                    : effectiveTokens;
                const redactedText = buildRedactedText(tokensForExport, actionOverridesOverride ?? actionOverrides);
                const allowed = ['txt', 'csv', 'json', 'md', 'docx', 'pdf'] as const;
                const rawFmt = (formatOverride || fileType || 'txt').toString().toLowerCase();
                const targetFormat = (allowed as readonly string[]).includes(rawFmt)
                    ? (rawFmt as typeof allowed[number])
                    : 'txt';
                const { exportRedactedText } = await import('@/lib/fileFormat');
                await exportRedactedText(redactedText, fileName || 'Workspace.txt', targetFormat);
                useUiStore.getState().addToast(`Redacted ${targetFormat.toUpperCase()} downloaded.`, 'success');

                const entitiesFound = effectiveTokens.filter(t => t.type !== 'text').length;
                const rulesApplied = Array.from(new Set(effectiveTokens.filter(t => t.type !== 'text').map(t => t.type)));
                addAuditLog({
                    id: 'RUN-' + Math.floor(Math.random() * 10000),
                    name: fileName || 'Workspace.txt',
                    size: `${(redactedText.length / 1024).toFixed(1)} KB`,
                    date: new Date().toLocaleString(),
                    status: 'Completed' as const,
                    entitiesDiscovered: entitiesFound,
                    rulesApplied,
                });
                incrementMetrics(1, entitiesFound);
                return;
            } catch (err: any) {
                console.error("Text export failed:", err);
                useUiStore.getState().addToast(err.message || "Export failed. Try again.", "error");
                return;
            } finally {
                setIsExporting(false);
                setExportProgress(null);
            }
        }

        if (!documentId) {
            useUiStore.getState().addToast("No active document. Please upload again.", "error");
            return;
        }

        setIsExporting(true);
        try {
            const { V3ApiClient, mapBackendEntityToRuleType } = await import('@/lib/v3ApiClient');
            
            // 1. Sync human-reviewed shapes/entities to backend before redacting
            // For Canvas (PDF/Image), we map shapes back to RedactionEntity
            if (fileType === 'pdf' || fileType === 'image') {
                const shapes = useCanvasStore.getState().shapes;
                
                // Map current page shapes to backend format
                const scale = fileType === 'pdf' ? 3.0 : 1.0;
                const currentPageEntities = shapes.map(s => {
                    const ruleKey = s.ruleType as RuleType | undefined;
                    const configuredAction = (ruleKey && rules[ruleKey]?.action) || 'blackout';
                    return {
                        id: s.id,
                        entity_type: s.ruleType ? s.ruleType.toUpperCase() : 'CUSTOM',
                        text: "",
                        score: 1.0,
                        page_num: currentPage,
                        bbox: { x0: s.x / scale, y0: s.y / scale, x1: (s.x + s.width) / scale, y1: (s.y + s.height) / scale },
                        status: "accepted",
                        action: configuredAction,
                    };
                });

                // Retain active entities from other pages
                const otherPagesEntities = backendEntities.filter(e => {
                    if (e.page_num === currentPage || e.score < threshold) return false;
                    const mappedRule = mapBackendEntityToRuleType(e.entity_type) as RuleType;
                    return rules[mappedRule] ? rules[mappedRule].isActive : true;
                }).map(e => {
                    const mappedRule = mapBackendEntityToRuleType(e.entity_type) as RuleType;
                    const configuredAction = rules[mappedRule]?.action || 'blackout';
                    return {
                        ...e,
                        action: configuredAction,
                        replacement_text: redactionEngine.getRedactionReplacement(mappedRule, e.text || '', configuredAction, customRules),
                    };
                });
                const finalEntities = [...otherPagesEntities, ...currentPageEntities];

                await V3ApiClient.updateEntities(documentId, finalEntities);
            } else {
                // For Text, we sync the tokens (with offsets if we tracked them, 
                // but since we converted them from backend entities, we can assume
                // we're just triggering redaction using what's already there)
                // Note: full sync of text tokens requires char offset tracking. 
                // For now, trigger redaction on the backend.
            }

            // 2. Trigger async redaction
            useUiStore.getState().addToast("Redacting document on server...", "info");
            const { job_id } = await V3ApiClient.redactAsync(documentId);
            
            // 3. Poll for completion
            let isComplete = false;
            let status = 'QUEUED';
            setExportProgress({ current: 15, total: 100, status: 'Preparing document...' });
            
            let pollCount = 0;
            while (!isComplete) {
                if (pollCount >= 40) {
                    throw new Error("Export timed out. Please check the worker status and try again.");
                }
                await new Promise(r => setTimeout(r, 1500));
                pollCount++;
                const jobStatus = await V3ApiClient.getJobStatus(job_id);
                status = (jobStatus.status || '').toUpperCase();
                if (status === 'COMPLETED') {
                    isComplete = true;
                    setExportProgress({ current: 100, total: 100, status: 'Verification passed' });
                } else if (status === 'REVIEW_REQUIRED') {
                    const reason = jobStatus.error_message || 'This document requires human review before export.';
                    setReviewRequired(reason);
                    useUiStore.getState().addToast(reason, 'warning');
                    return;
                } else if (status === 'FAILED') {
                    throw new Error(jobStatus.error_message || "Redaction & verification failed");
                } else {
                    const stageMsg = pollCount === 1 
                        ? 'Applying permanent redactions...' 
                        : 'Running security verification...';
                    setExportProgress({ current: Math.min(30 + pollCount * 20, 90), total: 100, status: stageMsg });
                }
            }

            // 4. Fetch verified file and open Save As prompt with fresh user gesture
            const blob = await V3ApiClient.fetchRedactedBlob(job_id);
            const { buildBrandedFilename } = await import('@/lib/saveFile');
            setPendingSave({ blob, filename: buildBrandedFilename(fileName) });
            
            // Log audit
            const logEntry = { id: 'RUN-' + Math.floor(Math.random() * 10000), name: fileName, size: 'Unknown', date: new Date().toLocaleString(), status: 'Completed', entitiesDiscovered: 0, rulesApplied: [] };
            addAuditLog({ ...logEntry, status: 'Completed' as const });
            
        } catch (err: any) {
            console.error("Export failed:", err);
            useUiStore.getState().addToast(err.message || "Export failed. Try again.", "error");
        } finally {
            setIsExporting(false);
            setExportProgress(null);
        }
    };

    const handleExportClick = () => {
        if (fileType === 'pdf' && pdfPages.length > 1) {
            setShowExportModal(true);
        } else if (fileType !== 'image' && fileType !== 'pdf' && totalMatches > 0) {
            setShowReviewModal(true);
        } else {
            exportSecureFile();
        }
    };

    const handleReviewConfirm = async (ids: Set<string>, overrides: Record<string, import('@/store/documentStore').RedactionAction>) => {
        setApprovedIds(ids);
        setActionOverrides(overrides);
        setShowReviewModal(false);
        setHasReviewed(true);
        await exportSecureFile(undefined, ids, overrides);
    };

    const handleModalConfirm = async (selection: ExportPageSelection, format: string) => {
        setIsExporting(true);
        setExportProgress({ current: 0, total: 1, status: 'Starting…' });
        try {
            if (fileType === 'pdf' && pdfPages.length > 0) {
                // The new v3 backend redacts the entire document at once. 
                // We sync all human-approved shapes via exportSecureFile and trigger the async job.
                setShowExportModal(false); setIsExporting(false); setExportProgress(null);
                await exportSecureFile(format); return;
            } else {
                setShowExportModal(false); setIsExporting(false); setExportProgress(null);
                await exportSecureFile(format); return;
            }
        } catch { useUiStore.getState().addToast('Export failed.', 'error'); }
        finally { setIsExporting(false); setExportProgress(null); setShowExportModal(false); }
    };

    const handleAddRule = () => {
        if (!newRuleLabel.trim() || !newRulePattern.trim()) return;
        try { new RegExp(newRulePattern); } catch { return; }
        addCustomRule({ label: newRuleLabel, pattern: newRulePattern, action: 'replace', isActive: true, color: newRuleColor });
        setNewRuleLabel(''); setNewRulePattern(''); setAddRuleOpen(false);
    };
    const PRESET_COLORS_LIST: import('@/store/documentStore').PresetColor[] = ['#3B82F6','#10B981','#8B5CF6','#F43F5E','#F59E0B','#06B6D4','#EC4899','#6366F1'];

    const isTextDoc  = fileType !== 'image' && fileType !== 'pdf';
    const isCanvas   = fileType === 'image' || fileType === 'pdf';
    const loaderInfo = LOADER_MSG[loaderStage];
    const isLoading  = loaderStage !== 'idle';

    const renderTokenStream = (redacted: boolean, tokensToRender: Token[]) =>
        tokensToRender.map(t => {
            if (t.type === 'text') return <PlainTextToken key={t.id} token={t} isRedacted={redacted} />;
            const cr     = customRules.find(r => `custom_${r.id}` === t.type || r.id === t.type);
            const action = rules[t.type as RuleType]?.action || cr?.action || 'replace';
            return <AnimatedToken key={t.id} token={t} isRedacted={redacted} action={action}
                accentColor={cr?.color} actionOverride={actionOverrides[t.id]} />;
        });

    const configPanelContent = (
        <>
            <div className="p-4 md:p-5 border-b border-[rgba(248,250,252,0.08)] shrink-0 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-lg bg-[rgba(248,250,252,0.08)] border border-[rgba(248,250,252,0.12)]"><Shield className="w-4 h-4 text-[#F8FAFC]" /></div>
                    <div>
                        <h2 className="text-sm font-semibold text-[#F8FAFC]">Redaction Rules</h2>
                        <p className="text-[11px] text-[rgba(248,250,252,0.5)] mt-0.5">{activeRulesCount} active · {totalMatches} matches</p>
                    </div>
                </div>
                <button onClick={() => setIsDrawerOpen(false)} className="md:hidden p-1.5 text-[rgba(248,250,252,0.6)] hover:text-white hover:bg-[#26344E] rounded-full transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 md:p-4 space-y-2.5">
                <TemplateSelector />
                <ConfidenceSlider value={threshold} onChange={(v) => { setThreshold(v); if (typeof window !== 'undefined') localStorage.setItem('ciphera_conf_threshold', String(v)); }} />
                {RULE_GROUPS.map((group) => {
                    const groupRules    = group.rules;
                    const activeInGroup = groupRules.filter(r => rules[r.id]?.isActive).length;
                    const matchInGroup  = groupRules.reduce((sum, r) => sum + (countByRuleType[r.id] || 0), 0);
                    const isOpen        = openGroups[group.label] ?? true;
                    return (
                        <div key={group.label} className="border-b border-[rgba(248,250,252,0.07)] pb-2">
                            <button onClick={() => setOpenGroups(prev => ({ ...prev, [group.label]: !isOpen }))}
                                className="w-full flex items-center justify-between px-2 py-2.5 hover:bg-[rgba(248,250,252,0.03)] rounded-lg transition-colors cursor-pointer group">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-1 rounded-md bg-[rgba(248,250,252,0.08)] text-[#F8FAFC]">{group.icon}</div>
                                    <span className="text-xs font-semibold text-[#F8FAFC] tracking-wide uppercase" style={{ letterSpacing: '0.06em' }}>{group.label}</span>
                                    <div className="flex items-center gap-1">
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium border border-[rgba(248,250,252,0.16)] bg-[rgba(248,250,252,0.06)] text-[#F8FAFC]">{activeInGroup}/{groupRules.length}</span>
                                        {matchInGroup > 0 && <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[rgba(248,250,252,0.12)] text-[#F8FAFC]">{matchInGroup}</span>}
                                    </div>
                                </div>
                                <ChevronDown className={`w-3.5 h-3.5 text-[rgba(248,250,252,0.5)] group-hover:text-[#F8FAFC] transition-all duration-200 ${isOpen ? 'rotate-180' : ''}`} />
                            </button>
                            <div className={`transition-all duration-200 ease-in-out overflow-hidden ${isOpen ? 'max-h-[600px] opacity-100' : 'max-h-0 opacity-0'}`}>
                                <div className="px-2 pb-2 space-y-0.5">
                                    {groupRules.map((rule) => {
                                        const cfg = rules[rule.id]; if (!cfg) return null;
                                        const isActive   = cfg.isActive;
                                        const matchCount = countByRuleType[rule.id] || 0;
                                        return (
                                            <div key={rule.id} onClick={() => handleToggleRule(rule.id)}
                                                className={`flex items-center justify-between px-2.5 py-2 rounded-xl transition-all duration-150 cursor-pointer select-none ${isActive ? 'bg-white/[0.05] hover:bg-white/[0.08]' : 'hover:bg-white/[0.03]'}`}>
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <div className="shrink-0" style={{ color: isActive ? '#F8FAFC' : 'rgba(248,250,252,0.35)' }}>{rule.icon}</div>
                                                    <span className={`text-xs truncate ${isActive ? 'text-[#F8FAFC] font-medium' : 'text-[rgba(248,250,252,0.5)]'}`}>{rule.label}</span>
                                                    {isActive && matchCount > 0 && <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold shrink-0 bg-[rgba(248,250,252,0.12)] text-[#F8FAFC]">{matchCount}</span>}
                                                </div>
                                                <div className={`relative w-8 h-4 rounded-full transition-all duration-200 shrink-0 ml-2 ${isActive ? 'bg-[#F8FAFC]' : 'bg-[rgba(248,250,252,0.16)]'}`}>
                                                    <div className={`absolute top-0.5 w-3 h-3 rounded-full shadow-sm transition-all duration-200 ${isActive ? 'left-[18px] bg-[#131A26]' : 'left-0.5 bg-[#F8FAFC]'}`} />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    );
                })}
                <div className="border-b border-[rgba(248,250,252,0.07)] pb-2">
                    <button onClick={() => setCustomOpen(!customOpen)} className="w-full flex items-center justify-between px-2 py-2.5 hover:bg-[rgba(248,250,252,0.03)] rounded-lg transition-colors cursor-pointer group">
                        <div className="flex items-center gap-2.5">
                            <div className="p-1 rounded-md bg-[rgba(248,250,252,0.08)] text-[#F8FAFC]"><Hash className="w-3.5 h-3.5" /></div>
                            <span className="text-xs font-semibold text-[#F8FAFC] tracking-wide uppercase" style={{ letterSpacing: '0.06em' }}>Custom Regex</span>
                            {customRules.length > 0 && <span className="px-2 py-0.5 rounded-full text-[10px] font-medium border bg-[rgba(248,250,252,0.08)] text-[#F8FAFC] border-[rgba(248,250,252,0.16)]">{customRules.filter(r => r.isActive).length}/{customRules.length}</span>}
                        </div>
                        <ChevronDown className={`w-3.5 h-3.5 text-[rgba(248,250,252,0.5)] group-hover:text-[#F8FAFC] transition-all duration-200 ${customOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <div className={`transition-all duration-200 ease-in-out overflow-hidden ${customOpen ? 'max-h-[800px] opacity-100' : 'max-h-0 opacity-0'}`}>
                        <div className="px-2 pb-2 space-y-0.5">
                            {customRules.length === 0 && !addRuleOpen && <p className="text-[11px] text-[rgba(248,250,252,0.55)] text-center py-3 italic">No custom rules yet.</p>}
                            {customRules.map(rule => {
                                const mc = (countByRuleType[`custom_${rule.id}`] || 0) + (countByRuleType[rule.id] || 0);
                                return (
                                    <div key={rule.id} className={`flex items-center justify-between px-2.5 py-2 rounded-lg transition-all duration-150 group ${rule.isActive ? 'bg-white/[0.04]' : 'hover:bg-white/[0.03]'}`}>
                                        <div className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer" onClick={() => toggleCustomRule(rule.id)}>
                                            <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: rule.color }} />
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1">
                                                    <span className={`text-xs truncate ${rule.isActive ? 'text-gray-200 font-medium' : 'text-gray-500'}`}>{rule.label}</span>
                                                    {rule.isActive && mc > 0 && <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold shrink-0" style={{ backgroundColor: rule.color + '25', color: rule.color }}>{mc}</span>}
                                                </div>
                                                <p className="text-[9px] text-[rgba(248,250,252,0.55)] font-mono truncate">{rule.pattern}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1.5 ml-2">
                                            <div onClick={() => toggleCustomRule(rule.id)} className={`relative w-8 h-4 rounded-full transition-all duration-200 cursor-pointer ${rule.isActive ? '' : 'bg-[rgba(248,250,252,0.12)]'}`} style={rule.isActive ? { backgroundColor: rule.color + 'CC' } : {}}>
                                                <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow-sm transition-all duration-200 ${rule.isActive ? 'left-[18px]' : 'left-0.5'}`} />
                                            </div>
                                            <button onClick={(e) => { e.stopPropagation(); removeCustomRule(rule.id); }} className="p-1 text-[rgba(248,250,252,0.55)] hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all cursor-pointer rounded"><X className="w-3 h-3" /></button>
                                        </div>
                                    </div>
                                );
                            })}
                            {addRuleOpen ? (
                                <div className="mt-1 p-3 rounded-lg bg-[#26344E] border border-[#3B3B3B] space-y-2.5">
                                    <input type="text" placeholder="Rule name" value={newRuleLabel} onChange={e => setNewRuleLabel(e.target.value)} className="w-full px-3 py-2 bg-[#192233] border border-[#3B3B3B] text-xs text-white rounded-lg placeholder:text-[rgba(248,250,252,0.55)] focus:border-[#F8FAFC]/50 focus:outline-none" />
                                    <input type="text" placeholder="Regex pattern" value={newRulePattern} onChange={e => setNewRulePattern(e.target.value)} className="w-full px-3 py-2 bg-[#192233] border border-[#3B3B3B] text-xs text-white font-mono rounded-lg placeholder:text-[rgba(248,250,252,0.55)] focus:border-[#F8FAFC]/50 focus:outline-none" />
                                    <div className="flex items-center gap-1.5">{PRESET_COLORS_LIST.map(c => <button key={c} onClick={() => setNewRuleColor(c)} className={`w-5 h-5 rounded-full transition-all cursor-pointer ${newRuleColor === c ? 'ring-2 ring-white ring-offset-1 ring-offset-[#26344E] scale-110' : 'opacity-50 hover:opacity-100'}`} style={{ backgroundColor: c }} />)}</div>
                                    <div className="flex gap-2">
                                        <button onClick={handleAddRule} disabled={!newRuleLabel.trim() || !newRulePattern.trim()} className="flex-1 py-1.5 bg-[#F8FAFC] hover:bg-[#E2E8F0] text-black text-xs font-medium rounded-lg transition-colors disabled:opacity-40 cursor-pointer">Add Rule</button>
                                        <button onClick={() => { setAddRuleOpen(false); setNewRuleLabel(''); setNewRulePattern(''); }} className="px-3 py-1.5 text-gray-400 hover:text-white bg-[rgba(248,250,252,0.12)] text-xs rounded-lg transition-colors cursor-pointer">Cancel</button>
                                    </div>
                                </div>
                            ) : (
                                <button onClick={() => { setAddRuleOpen(true); setCustomOpen(true); }} className="w-full mt-1 py-2 flex items-center justify-center gap-1.5 text-xs text-gray-500 hover:text-white bg-[#192233] hover:bg-[#26344E] border border-dashed border-[rgba(248,250,252,0.12)] hover:border-[#F8FAFC]/40 rounded-lg transition-all cursor-pointer">
                                    <span className="text-[#F8FAFC] text-base leading-none">+</span> Add Pattern
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </>
    );

    return (
        <div className="w-full font-sans flex flex-col md:flex-row h-[calc(100vh-64px)] md:h-screen bg-[#192233] selection:bg-[#F8FAFC] selection:text-[#131A26] relative">
            <section className="w-full md:w-[62%] lg:w-[68%] flex flex-col h-full relative">
                <header className="flex items-center justify-between px-6 py-3.5 bg-[#192233] border-b border-[rgba(248,250,252,0.08)] shrink-0">
                    <div className="flex items-center gap-3">
                        <button className="p-1.5 -ml-1 text-gray-500 hover:text-white transition-colors rounded-lg hover:bg-[rgba(248,250,252,0.12)] cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
                        <div>
                            <div className="flex items-center gap-2">
                                <FileText className="w-3.5 h-3.5 text-[#F8FAFC]" />
                                <span className="text-sm font-medium text-white truncate max-w-[200px]">{fileName || 'Workspace.txt'}</span>
                            </div>
                            <span className="text-[10px] font-mono text-[rgba(248,250,252,0.55)] hidden md:block">{isCanvas ? 'Canvas Redaction Layer' : 'Live Editable Buffer'}</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5 md:gap-2">
                        <input type="file" accept=".txt,.csv,.json,.md,.docx,.pdf,.png,.jpg,.jpeg,.webp" className="hidden" ref={fileInputRef} onChange={(e) => { if (e.target.files?.length) handleFileUpload(e.target.files[0]); }} />
                        <button onClick={handleClearWorkspace} className="p-2 text-[rgba(248,250,252,0.55)] hover:text-red-400 hover:bg-red-500/10 rounded-full transition-all cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                        <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-1.5 text-[#F8FAFC] bg-[#192233] hover:bg-[#26344E] px-4 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer border border-[rgba(248,250,252,0.14)]">
                            <UploadCloud className="w-3.5 h-3.5" /><span className="hidden sm:inline">Load File</span>
                        </button>
                        {isCanvas && (
                            <button onClick={handleFaceRedaction} className="flex items-center gap-1.5 text-[#F8FAFC] bg-[#192233] hover:bg-[#26344E] border border-[rgba(248,250,252,0.14)] px-4 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer" title="Auto-detect and redact faces">
                                <ScanFace className="w-3.5 h-3.5" /><span className="hidden sm:inline">Faces</span>
                            </button>
                        )}
                        <button onClick={() => setSplitView(v => !v)}
                            className={`hidden md:flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer border ${splitView ? 'text-[#131A26] bg-[#F8FAFC] border-[#F8FAFC]' : 'text-[rgba(248,250,252,0.7)] bg-[#192233] border-[rgba(248,250,252,0.14)] hover:text-[#F8FAFC] hover:bg-[#26344E]'}`}>
                            <Columns2 className="w-3.5 h-3.5" /><span className="hidden sm:inline">{splitView ? 'Split ✓' : 'Split'}</span>
                        </button>
                        <div className="w-px h-5 bg-[rgba(248,250,252,0.1)] mx-1 hidden md:block" />
                        <button onClick={() => setHasReviewed(!hasReviewed)}
                            className={`hidden md:flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer border ${hasReviewed ? 'text-[#131A26] bg-[#F8FAFC] border-[#F8FAFC]' : 'text-[rgba(248,250,252,0.75)] bg-[#131A26] border-[rgba(248,250,252,0.16)] hover:text-[#F8FAFC] hover:bg-[#1E293D]'}`}>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Reviewed
                        </button>
                        <div className="relative group">
                            <button onClick={handleExportClick} disabled={redactionFailed || (!hasReviewed && !isGuest)}
                                className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                    isGuest
                                        ? 'bg-[#F8FAFC] hover:bg-white/90 text-[#131A26] cursor-pointer border border-[#F8FAFC]'
                                        : redactionFailed || !hasReviewed
                                            ? 'bg-[#131A26] text-[rgba(248,250,252,0.35)] cursor-not-allowed border border-[rgba(248,250,252,0.08)]'
                                            : 'bg-[#F8FAFC] hover:bg-white/90 text-[#131A26] cursor-pointer'
                                }`}>
                                <Download className="w-3.5 h-3.5" /><span className="hidden sm:inline">Export</span>
                                {pdfPages.length > 1 && <Layers className="w-3 h-3 opacity-70" />}
                                <ChevronDown className="w-3 h-3 opacity-60" />
                            </button>
                            <div className="absolute top-full right-0 mt-1.5 w-28 bg-[#1E293D] border border-[rgba(248,250,252,0.14)] rounded-xl shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150 z-50 overflow-hidden p-1">
                                {(isCanvas ? ['pdf','png','jpg'] as const : ['docx','pdf','txt','md','csv','json'] as const).map(fmt => (
                                    <button key={fmt} disabled={redactionFailed || !hasReviewed}
                                        onClick={(e) => { e.stopPropagation(); (fileType === 'pdf' && pdfPages.length > 1) ? setShowExportModal(true) : exportSecureFile(fmt as any); }}
                                        className="block w-full text-left px-3 py-1.5 text-[11px] font-mono text-[rgba(248,250,252,0.7)] hover:bg-[#26344E] hover:text-white uppercase transition-colors disabled:opacity-40 rounded-lg">.{fmt}</button>
                                ))}
                            </div>
                        </div>
                    </div>
                </header>

                {isGuest && (
                    <div className="flex items-center justify-between px-4 py-2 bg-yellow-500/5 border-b border-yellow-500/15 shrink-0">
                        <div className="flex items-center gap-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-yellow-500/60" />
                            <span className="text-[11px] text-yellow-500/70 font-mono">Guest session · Detection works · Export requires an account</span>
                        </div>
                        <Link href="/register"
                            className="text-[10px] font-mono font-semibold text-yellow-400 hover:text-yellow-300 border border-yellow-500/25 hover:border-yellow-400/50 px-2.5 py-1 rounded transition-all cursor-pointer"
                            style={{ textDecoration: 'none' }}>
                            Sign up free →
                        </Link>
                    </div>
                )}
                {/* Classifier banner */}
                {classifierBanner && (
                    <div className="flex items-center justify-between px-4 py-2 bg-blue-500/10 border-b border-blue-500/20 shrink-0">
                        <div className="flex items-center gap-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                            <span className="text-[11px] text-blue-300 font-mono">{classifierBanner}</span>
                        </div>
                        <button onClick={() => setClassifierBanner(null)} className="text-blue-400/60 hover:text-blue-300 cursor-pointer ml-3"><X className="w-3 h-3" /></button>
                    </div>
                )}
                <div className="bg-[#192233] border-b border-[rgba(248,250,252,0.12)] px-4 py-1.5 flex items-center gap-3">
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar whitespace-nowrap flex-1">
                        {Object.entries(countByRuleType).slice(0, 6).map(([type, count]) => {
                            const isCustom = type.startsWith('custom_');
                            const label    = isCustom ? (customRules.find(r => `custom_${r.id}` === type)?.label || 'Custom') : type;
                            const color    = isCustom ? (customRules.find(r => `custom_${r.id}` === type)?.color || '#8B5CF6') : (ENTITY_COLORS[type] || '#6B7280');
                            return (
                                <div key={type} className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#26344E] border border-[rgba(248,250,252,0.12)] shrink-0">
                                    <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                                    <span className="text-[10px] font-medium text-gray-400">{count} {label}</span>
                                </div>
                            );
                        })}
                        {totalMatches === 0 && <span className="text-[10px] text-[rgba(248,250,252,0.55)] font-mono italic">No entities detected</span>}
                        {approvedIds && <span className="text-[10px] text-emerald-400 font-mono border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 rounded-full">{approvedIds.size} approved</span>}
                    </div>
                    {fileType === 'pdf' && pdfPages.length > 1 && (
                        <div className="flex items-center gap-1.5 shrink-0 pl-3 border-l border-[rgba(248,250,252,0.12)]">
                            <Layers className="w-3 h-3 text-[rgba(248,250,252,0.55)]" />
                            <button onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1} className="p-0.5 text-gray-500 hover:text-white disabled:opacity-30 cursor-pointer rounded"><ChevronLeft className="w-3.5 h-3.5" /></button>
                            <span className="text-[10px] font-mono text-gray-400 min-w-[40px] text-center">{currentPage}/{pdfPages.length}</span>
                            <button onClick={() => goToPage(currentPage + 1)} disabled={currentPage === pdfPages.length} className="p-0.5 text-gray-500 hover:text-white disabled:opacity-30 cursor-pointer rounded"><ChevronRight className="w-3.5 h-3.5" /></button>
                            {pdfPages.length <= 8 && <div className="flex gap-0.5 ml-1">{pdfPages.map((_, i) => <button key={i} onClick={() => goToPage(i + 1)} className={`w-1.5 h-1.5 rounded-full transition-all cursor-pointer ${currentPage === i + 1 ? 'bg-[#F8FAFC]' : 'bg-[rgba(248,250,252,0.12)] hover:bg-gray-500'}`} />)}</div>}
                        </div>
                    )}
                </div>

                <div className={`flex-1 relative bg-[#192233] overflow-hidden transition-colors duration-300 ${isDragging ? 'bg-[#222F46]' : ''}`}
                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={onDrop}>
                    {isDragging && (
                        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md border-2 border-[#F8FAFC]/80 border-dashed m-4 rounded-3xl transition-all duration-300 shadow-[0_0_50px_rgba(248,250,252,0.15)] animate-pulse">
                            <div className="absolute inset-0 bg-gradient-to-b from-[#F8FAFC]/5 to-transparent rounded-3xl pointer-events-none" />
                            <div className="flex flex-col items-center gap-4 relative z-10">
                                <div className="p-5 bg-[#F8FAFC]/10 rounded-full border border-[#F8FAFC]/20 shadow-[0_0_30px_rgba(248,250,252,0.2)]">
                                    <UploadCloud className="w-12 h-12 text-[#F8FAFC] animate-bounce" />
                                </div>
                                <div className="text-center">
                                    <span className="text-xl font-bold text-white tracking-wide" style={{ fontFamily: '"Barlow", sans-serif' }}>Drop to Analyze</span>
                                    <p className="text-sm text-[#F8FAFC]/80 mt-1" style={{ fontFamily: '"SF Pro Display", sans-serif' }}>Secure workspace ready</p>
                                </div>
                            </div>
                        </div>
                    )}
                    {reviewRequired && (
                        <div className="absolute top-0 left-0 right-0 z-50 flex items-center justify-between gap-3 px-5 py-2.5 bg-[#F97316]/15 border-b border-[#F97316]/35 backdrop-blur-sm">
                            <div className="flex items-center gap-2.5">
                                <AlertTriangle className="w-4 h-4 text-[#F97316] shrink-0" />
                                <div>
                                    <p className="text-xs font-semibold text-[#F8FAFC]">Review Required</p>
                                    <p className="text-[11px] text-[rgba(248,250,252,0.7)]">{reviewRequired}</p>
                                </div>
                            </div>
                            <button onClick={() => { setHasReviewed(true); setReviewRequired(null); }}
                                className="rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold px-4 py-1.5 cursor-pointer transition-colors shrink-0">
                                Mark Reviewed
                            </button>
                        </div>
                    )}
                    {redactionFailed && (
                        <div className="absolute top-0 left-0 right-0 z-50 flex items-center gap-2.5 px-4 py-2.5 bg-red-900/30 border-b border-red-500/20">
                            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                            <div><p className="text-xs font-semibold text-red-400">Service Unavailable</p><p className="text-[10px] text-red-400/60">Could not reach the document processing server.</p></div>
                        </div>
                    )}
                    {isLoading && (
                        <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm">
                            <div className="relative">
                                <div className="w-14 h-14 border-4 border-[#F8FAFC]/10 border-t-[#F8FAFC] rounded-full animate-spin" />
                                <div className="absolute inset-0 flex items-center justify-center"><Activity className="w-5 h-5 text-[#F8FAFC]/60" /></div>
                            </div>
                            <h2 className="text-base font-semibold text-white mt-5 tracking-wide">{loaderInfo.title}</h2>
                            <p className="text-xs text-gray-500 mt-1.5 font-mono">{loaderInfo.sub}</p>
                        </div>
                    )}

                    {isCanvas && !splitView && <CanvasEngine />}
                    {isCanvas && splitView && (
                        <div className="flex h-full w-full">
                            <div className="flex-1 flex flex-col border-r border-[rgba(248,250,252,0.12)] overflow-hidden min-w-0">
                                <div className="px-3 py-1.5 bg-[#111] border-b border-[rgba(248,250,252,0.12)] shrink-0 flex items-center gap-2">
                                    <div className="w-1.5 h-1.5 rounded-full bg-gray-500" /><span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider">Original</span>
                                </div>
                                <div className="flex-1 overflow-hidden relative">
                                    {useCanvasStore.getState().imageSrc ? (
                                        <img src={useCanvasStore.getState().imageSrc!} alt="Original" className="w-full h-full object-contain" />
                                    ) : (
                                        <div className="flex items-center justify-center h-full text-[rgba(248,250,252,0.55)] text-sm">No document loaded</div>
                                    )}
                                </div>
                            </div>
                            <div className="flex-1 flex flex-col overflow-hidden min-w-0">
                                <div className="px-3 py-1.5 bg-[#111] border-b border-[rgba(248,250,252,0.12)] shrink-0 flex items-center gap-2">
                                    <div className="w-1.5 h-1.5 rounded-full bg-[#F8FAFC] animate-pulse" /><span className="text-[10px] font-mono text-[#F8FAFC] uppercase tracking-wider">Redacted</span>
                                </div>
                                <div className="flex-1 overflow-hidden"><CanvasEngine /></div>
                            </div>
                        </div>
                    )}

                    {isTextDoc && !splitView && (
                        <div className="w-full h-full overflow-y-auto">
                            <div className="relative w-full max-w-3xl mx-auto min-h-full">
                                <div className="relative w-full p-6 md:p-10 pb-32">
                                    <div className="font-mono text-[13px] leading-[1.8] text-[#E2E8F0] break-words whitespace-pre-wrap pointer-events-none w-full min-h-[500px]">
                                        {renderTokenStream(previewMode === 'redacted', effectiveTokens)}{'\n\n\n'}
                                    </div>
                                    {previewMode === 'original' && (
                                        <textarea value={rawText} onChange={e => { setBackendEntities([]); setRawText(e.target.value); }}
                                            className="absolute inset-6 md:inset-10 bottom-32 z-10 bg-transparent text-transparent caret-white font-mono text-[13px] leading-[1.8] resize-none outline-none border-0 p-0 m-0 focus:ring-0 whitespace-pre-wrap break-words overflow-hidden placeholder:text-[rgba(248,250,252,0.45)]"
                                            spellCheck={false} placeholder="Paste raw text here or drop a file…" />
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {isTextDoc && splitView && (
                        <div className="flex h-full w-full">
                            <div className="flex-1 flex flex-col border-r border-[rgba(248,250,252,0.12)] overflow-hidden min-w-0">
                                <div className="px-3 py-1.5 bg-[#111] border-b border-[rgba(248,250,252,0.12)] shrink-0 flex items-center gap-2">
                                    <div className="w-1.5 h-1.5 rounded-full bg-gray-500" /><span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider">Original</span>
                                </div>
                                <div className="flex-1 overflow-y-auto relative">
                                    <div className="p-5 pb-20 font-mono text-[13px] leading-[1.8] break-words whitespace-pre-wrap text-gray-300 min-h-full pointer-events-none select-none">
                                        {renderTokenStream(false, tokens)}{'\n\n\n'}
                                    </div>
                                    <textarea value={rawText} onChange={e => { setBackendEntities([]); setRawText(e.target.value); }}
                                        className="absolute inset-0 w-full h-full bg-transparent text-transparent caret-white font-mono text-[13px] leading-[1.8] resize-none outline-none border-0 p-5 pb-20 focus:ring-0 whitespace-pre-wrap break-words"
                                        spellCheck={false} placeholder="" />
                                </div>
                            </div>
                            <div className="flex-1 flex flex-col overflow-hidden min-w-0">
                                <div className="px-3 py-1.5 bg-[#111] border-b border-[rgba(248,250,252,0.12)] shrink-0 flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className="w-1.5 h-1.5 rounded-full bg-[#F8FAFC] animate-pulse" />
                                        <span className="text-[10px] font-mono text-[#F8FAFC] uppercase tracking-wider">Redacted Preview</span>
                                    </div>
                                    {approvedIds && <span className="text-[9px] text-emerald-400 font-mono bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">{approvedIds.size} approved</span>}
                                </div>
                                <div className="flex-1 overflow-y-auto">
                                    <div className="p-5 pb-20 font-mono text-[13px] leading-[1.8] break-words whitespace-pre-wrap min-h-full">
                                        {renderTokenStream(true, effectiveTokens)}{'\n\n\n'}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {!isCanvas && !rawText && !isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0 overflow-y-auto z-20 pointer-events-none">
            <div className="w-full max-w-xl mx-auto p-8 flex flex-col items-center gap-6 pointer-events-auto">
 
                {/* Upload prompt */}
                <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="group flex flex-col items-center gap-3 text-center cursor-pointer bg-transparent border-0 p-2 rounded-2xl transition-all"
                >
                    <div className="p-4 rounded-2xl bg-[#26344E] border border-[rgba(248,250,252,0.12)] group-hover:border-[#fb923c]/60 transition-colors">
                        <UploadCloud className="w-8 h-8 text-[rgba(248,250,252,0.65)] group-hover:text-[#fb923c] transition-colors" />
                    </div>
                    <div>
                        <p className="text-sm text-[rgba(248,250,252,0.85)] group-hover:text-[#F8FAFC] font-medium transition-colors">Drop a file or click to load</p>
                        <p className="text-xs text-[rgba(248,250,252,0.55)] mt-1 font-mono">PDF · DOCX · TXT · CSV · IMG</p>
                    </div>
                </button>
 
                    <div className="flex items-center gap-3 w-full">
                        <div className="flex-1 h-px bg-[rgba(248,250,252,0.12)]" />
                        <span className="text-[11px] font-mono text-[rgba(248,250,252,0.55)] uppercase tracking-widest">or try a sample</span>
                        <div className="flex-1 h-px bg-[rgba(248,250,252,0.12)]" />
                    </div>
 
                {/* Sample documents */}
                <div className="w-full divide-y divide-[rgba(248,250,252,0.07)] border-t border-b border-[rgba(248,250,252,0.07)]">
                    {[
                        {
                            label: "KYC Form",
                            desc:  "Name, Aadhaar, PAN, DOB, address",
                            color: "#F8FAFC",
                            text:  `KYC VERIFICATION FORM
 
Full Name: Rahul Sharma
Date of Birth: 15/08/1992
Aadhaar Number: 4532 8812 9901
PAN Number: ABCRS1234F
Mobile: +91 98765 43210
Email: rahul.sharma@example.com
Address: 42, MG Road, Bandra West, Mumbai - 400050
 
Bank Account: 9876543210123
IFSC Code: SBIN0001234
GST Number: 27ABCRS1234F1Z5
 
I hereby declare the above information is true.
Signature: Rahul Sharma`,
                        },
                        {
                            label: "Medical Record",
                            desc:  "Patient data, diagnosis, contact",
                            color: "#34D399",
                            text:  `PATIENT MEDICAL RECORD
Apollo Hospital, Mumbai
 
Patient Name: Priya Mehta
Date of Birth: 22/03/1985
Patient ID: APL-2024-00847
Mobile: 9876512345
Email: priya.mehta@gmail.com
 
Diagnosis: Type 2 Diabetes Mellitus
Attending Physician: Dr. Suresh Nair (MBBS, MD)
Date of Visit: 10/06/2024
 
Prescription:
- Metformin 500mg twice daily
- HbA1c test every 3 months
 
Emergency Contact: Amit Mehta, +91 9988776655
Insurance ID: STAR-HLT-2024-PM8472`,
                        },
                        {
                            label: "Financial Statement",
                            desc:  "Bank details, PAN, transactions",
                            color: "#F59E0B",
                            text:  `ACCOUNT STATEMENT
HDFC Bank Limited
 
Account Holder: Vikram Singh
Account Number: 50100234567890
IFSC: HDFC0001234
PAN: BVCSS9876G
Period: 01/05/2024 - 31/05/2024
 
TRANSACTIONS:
10/05/2024  UPI/GPay  9876543210@okaxis  -₹5,000
15/05/2024  NEFT from SBIN  +₹45,000
20/05/2024  Credit Card XXXX-4521  -₹12,450
 
Closing Balance: ₹1,23,456.78
For queries: vikram.singh@company.in | +91 8800991234`,
                        },
                        {
                            label: "Bilingual KYC Record (.md)",
                            desc:  "Bilingual (English + हिंदी) PII, Aadhaar, DOB, PAN, PIN",
                            color: "#8B5CF6",
                            ext:   "md",
                            text:  `# Identity Verification & KYC Record / पहचान सत्यापन एवं केवाईसी अभिलेख

**Document Ref**: CIPHERA-KYC-2026-8841
**Verification Date**: 23.09.2026

## 1. Applicant Details / आवेदक का विवरण
- Full Name: Rahul Sharma (राहुल शर्मा)
- Date of Birth / जन्म तिथि: 03.12.2005
- Alternate DOB Format: 15/08/1992
- जन्मतिथि: 22-03-1985
- Mobile / दूरभाष: +91 9876543210 / 9823456789
- Email: rahul.sharma@example.com

## 2. Identifiers / पहचान पत्र
- PAN Number: ABCDE1234F / BKRPK9876G
- Aadhaar Number: 2345 6789 0123 / आधार: 9876 5432 1098
- Voter ID: ABC1234567
- Driving Licence: MH1420110062821

## 3. Financial / वित्तीय विवरण
- Bank Account: 30894512901 (State Bank of India)
- IFSC Code: SBIN0001234
- UPI ID: rahul.verma@okhdfcbank
- GSTIN: 27AAAAA0000A1Z5

## 4. Residential Address / स्थायी निवास पता
- Flat 402, Lotus Residency, Sangli 416416, Maharashtra
- PIN Code: 416416
- पता: फ्लैट १२, सिविल लाइंस, पुणे ४११००१ (पिनकोड: 411001)`,
                        },
                    ].map((sample) => (
                        <button
                            key={sample.label}
                            onClick={() => {
                                setBackendEntities([]);
                                setRawText(sample.text);
                                useDocumentStore.getState().setFileMetadata(
                                    `${sample.label.replace(/\s+/g, '_')}.${(sample as any).ext || 'txt'}`,
                                    ((sample as any).ext as any) || 'txt',
                                );
                            }}
                            className="w-full flex items-center gap-3 px-2 py-3 hover:bg-[rgba(248,250,252,0.03)] transition-all text-left group cursor-pointer"
                        >
                            <div className="flex-1 min-w-0">
                                <div className="text-xs font-semibold text-[#F8FAFC] transition-colors">{sample.label}</div>
                                <div className="text-[11px] text-[rgba(248,250,252,0.5)] mt-0.5">{sample.desc}</div>
                            </div>
                            <span className="text-xs text-[rgba(248,250,252,0.45)] group-hover:text-[#F8FAFC] transition-colors shrink-0">Try →</span>
                        </button>
                    ))}
                </div>
 
                {/* Keyboard shortcut hint */}
                <div className="flex items-center gap-4 text-[11px] font-mono text-[rgba(248,250,252,0.6)]">
                    <span><kbd className="px-2 py-0.5 bg-[#1E293D] border border-[rgba(248,250,252,0.22)] text-[#F8FAFC] rounded text-[10px]">Ctrl</kbd> + <kbd className="px-2 py-0.5 bg-[#1E293D] border border-[rgba(248,250,252,0.22)] text-[#F8FAFC] rounded text-[10px]">L</kbd> toggle view</span>
                    <span className="text-[rgba(248,250,252,0.3)]">·</span>
                    <span><kbd className="px-2 py-0.5 bg-[#1E293D] border border-[rgba(248,250,252,0.22)] text-[#F8FAFC] rounded text-[10px]">Ctrl+Shift+W</kbd> clear</span>
                </div>
            </div>
        </div>
    )}
                </div>

                {!splitView && (
                    <button onClick={() => setPreviewMode(previewMode === 'original' ? 'redacted' : 'original')}
                        className="absolute bottom-[4.5rem] md:bottom-6 right-4 md:right-6 z-30 flex items-center gap-2 bg-[#F8FAFC] hover:bg-white/90 text-[#131A26] px-5 py-2.5 rounded-full shadow-[0_8px_30px_rgba(0,0,0,0.45)] border border-[#F8FAFC] transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer group">
                        {previewMode === 'original'
                            ? <><Shield className="w-4 h-4 text-[#131A26]" /><span className="text-xs font-semibold">Lock Document</span></>
                            : <><Eye className="w-4 h-4 text-[#131A26]" /><span className="text-xs font-semibold">Edit Original</span></>
                        }
                    </button>
                )}
            </section>

            <aside className="hidden md:flex md:w-[38%] lg:w-[32%] flex-col h-full bg-[#131A26] border-l border-[rgba(248,250,252,0.08)]">{configPanelContent}</aside>

            <button onClick={() => setIsDrawerOpen(true)} className="md:hidden fixed bottom-0 left-0 right-0 z-40 flex items-center justify-center gap-2 py-3 bg-[#161F30]/95 backdrop-blur-md border-t border-[rgba(248,250,252,0.1)] cursor-pointer" style={{ display: isDrawerOpen ? 'none' : undefined }}>
                <ChevronUp className="w-4 h-4 text-[#F8FAFC] animate-bounce" /><span className="text-xs font-medium text-[#F8FAFC]">Rules</span>
                {totalMatches > 0 && <span className="px-2 py-0.5 rounded-full bg-[rgba(248,250,252,0.14)] text-[#F8FAFC] text-[10px]">{totalMatches}</span>}
            </button>
            {isDrawerOpen && <div className="md:hidden fixed inset-0 z-40 bg-black/70" onClick={() => setIsDrawerOpen(false)} />}
            <div className={`md:hidden fixed left-0 right-0 bottom-0 z-50 bg-[#161F30] border-t border-[rgba(248,250,252,0.1)] rounded-t-2xl flex flex-col shadow-2xl transition-transform duration-300 ${isDrawerOpen ? 'translate-y-0' : 'translate-y-full'}`} style={{ maxHeight: '85vh' }}>
                <div className="flex justify-center pt-3 pb-1 shrink-0"><div className="w-8 h-1 rounded-full bg-[rgba(248,250,252,0.12)]" /></div>
                {configPanelContent}
            </div>

            <ExportModal isOpen={showExportModal} totalPages={pdfPages.length || 1} currentPage={currentPage} onConfirm={handleModalConfirm} onCancel={() => { if (!isExporting) setShowExportModal(false); }} isExporting={isExporting} />
            <EntityReviewModal isOpen={showReviewModal} tokens={tokens} onConfirm={handleReviewConfirm} onCancel={() => setShowReviewModal(false)} />
            {pendingSave && (
                <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4">
                    <div className="bg-[#192233] border border-[rgba(248,250,252,0.16)] rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
                        <div className="flex items-center gap-3">
                            <img src="/ciphera-logo.png" alt="Ciphera" className="w-8 h-8 object-contain" />
                            <div>
                                <h3 className="text-sm font-semibold text-[#F8FAFC]">Verified by Ciphera</h3>
                                <p className="text-xs text-[rgba(248,250,252,0.6)]">Choose where to save and rename your redacted file.</p>
                            </div>
                        </div>
                        <div>
                            <label className="block text-[11px] font-medium text-[rgba(248,250,252,0.55)] mb-1.5">Filename</label>
                            <input
                                type="text"
                                value={pendingSave.filename}
                                onChange={(e) => setPendingSave({ ...pendingSave, filename: e.target.value })}
                                className="w-full text-xs font-mono text-[#F8FAFC] bg-[#131A26] border border-[rgba(248,250,252,0.16)] focus:border-[#F8FAFC] rounded-xl px-3 py-2.5 outline-none"
                            />
                        </div>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setPendingSave(null)}
                                className="flex-1 py-2.5 rounded-xl text-xs font-medium text-[rgba(248,250,252,0.7)] bg-transparent border border-[rgba(248,250,252,0.14)] hover:border-[rgba(248,250,252,0.35)] cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={async () => {
                                    const target = pendingSave;
                                    if (!target) return;
                                    const { saveFileWithDialog } = await import('@/lib/saveFile');
                                    const res = await saveFileWithDialog(target.blob, target.filename.trim() || 'ciphera_redacted.pdf');
                                    if (res === 'saved' || res === 'fallback') {
                                        setPendingSave(null);
                                        useUiStore.getState().addToast('Verified document saved.', 'success');
                                    } else if (res === 'cancelled') {
                                        useUiStore.getState().addToast('Save cancelled.', 'info');
                                    }
                                }}
                                className="flex-1 py-2.5 rounded-xl text-xs font-semibold bg-[#F8FAFC] text-[#131A26] hover:bg-white/90 border-none cursor-pointer"
                            >
                                Save File As...
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {isExporting && exportProgress && (() => {
                const pct = Math.min(100, Math.max(0, Math.round((exportProgress.current / exportProgress.total) * 100)));
                const pixels = [
                    { top: '8px',  left: '-14px', size: 7,  delay: '0s',    color: '#fb923c', threshold: 10 },
                    { top: '18px', left: '-26px', size: 5,  delay: '0.2s',  color: '#f97316', threshold: 15 },
                    { top: '2px',  left: '-4px',  size: 6,  delay: '0.4s',  color: '#fbbf24', threshold: 20 },
                    { top: '28px', left: '-18px', size: 8,  delay: '0.15s', color: '#f97316', threshold: 30 },
                    { top: '14px', left: '-36px', size: 4,  delay: '0.55s', color: '#F8FAFC', threshold: 45 },
                    { top: '38px', left: '-28px', size: 6,  delay: '0.35s', color: '#fb923c', threshold: 55 },
                    { top: '-2px', left: '-20px', size: 5,  delay: '0.65s', color: '#f97316', threshold: 65 },
                    { top: '24px', left: '-42px', size: 5,  delay: '0.5s',  color: '#fbbf24', threshold: 75 },
                    { top: '44px', left: '-16px', size: 4,  delay: '0.75s', color: '#F8FAFC', threshold: 85 },
                ];
                return (
                    <div className="fixed inset-0 z-[105] flex flex-col items-center justify-center bg-[#080c14]/80 pointer-events-none select-none">
                        <style>{`
                            @keyframes cipheraTopBottomFade {
                                0%   { clip-path: inset(0 0 100% 0); opacity: 0.35; }
                                50%  { clip-path: inset(0 0 0% 0);   opacity: 1; }
                                100% { clip-path: inset(0 0 0% 0);   opacity: 0.85; }
                            }
                            @keyframes cipheraPixelDrift {
                                0%   { transform: translate(0px, 0px) scale(0.7); opacity: 0.35; }
                                50%  { transform: translate(-14px, -10px) scale(1.25); opacity: 1; }
                                100% { transform: translate(-24px, -18px) scale(0.5); opacity: 0; }
                            }
                        `}</style>
                        <div className="relative w-28 h-28 flex items-center justify-center">
                            {pixels.map((px, idx) => (
                                <span
                                    key={idx}
                                    style={{
                                        position: 'absolute',
                                        top: px.top,
                                        left: px.left,
                                        width: `${px.size}px`,
                                        height: `${px.size}px`,
                                        borderRadius: '2px',
                                        background: px.color,
                                        boxShadow: `0 0 10px ${px.color}`,
                                        opacity: pct >= px.threshold ? 1 : 0.2,
                                        animation: `cipheraPixelDrift 1.6s ease-out ${px.delay} infinite`,
                                    }}
                                />
                            ))}
                            <img
                                src="/ciphera-logo.png"
                                alt="Ciphera"
                                className="w-24 h-24 object-contain"
                                style={{ animation: 'cipheraTopBottomFade 1.8s ease-in-out infinite' }}
                            />
                        </div>
                        <div className="mt-6 text-center space-y-1.5">
                            <p className="text-sm font-semibold text-[#F8FAFC] tracking-wide">{exportProgress.status}</p>
                            <p className="text-xs font-mono text-[#fb923c]">{pct}%</p>
                        </div>
                    </div>
                );
            })()}
            <style>{`
                @keyframes slideDown { from { opacity: 0; transform: translateX(-50%) translateY(-8px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }
            `}</style>
        </div>
    );
}
