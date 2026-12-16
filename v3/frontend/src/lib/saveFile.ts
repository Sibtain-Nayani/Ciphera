export type SaveFileResult = 'saved' | 'cancelled' | 'needs_gesture' | 'fallback';

const MIME_MAP: Record<string, { description: string; mime: string }> = {
    pdf:  { description: 'PDF Document', mime: 'application/pdf' },
    png:  { description: 'PNG Image', mime: 'image/png' },
    jpg:  { description: 'JPEG Image', mime: 'image/jpeg' },
    jpeg: { description: 'JPEG Image', mime: 'image/jpeg' },
    txt:  { description: 'Text File', mime: 'text/plain' },
    csv:  { description: 'CSV File', mime: 'text/csv' },
    json: { description: 'JSON File', mime: 'application/json' },
    md:   { description: 'Markdown File', mime: 'text/markdown' },
    docx: { description: 'Word Document', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    zip:  { description: 'ZIP Archive', mime: 'application/zip' },
};

export function buildBrandedFilename(originalName: string, extOverride?: string): string {
    const clean = (originalName || 'document.pdf').replace(/^redacted_/, '');
    const dotIdx = clean.lastIndexOf('.');
    const base = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
    const ext = (extOverride || (dotIdx > 0 ? clean.slice(dotIdx + 1) : 'pdf')).replace(/^\./, '');
    return `${base}_ciphera_redacted.${ext}`;
}

function triggerFallbackDownload(blob: Blob, filename: string): void {
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objUrl);
}

export async function saveFileWithDialog(blob: Blob, suggestedName: string): Promise<SaveFileResult> {
    if (typeof window !== 'undefined' && typeof (window as any).showSaveFilePicker === 'function') {
        const ext = (suggestedName.split('.').pop() || '').toLowerCase();
        const meta = MIME_MAP[ext];
        const pickerOpts: Record<string, any> = {
            suggestedName,
        };
        if (meta) {
            pickerOpts.types = [
                {
                    description: meta.description,
                    accept: { [meta.mime]: [`.${ext}`] },
                },
            ];
        }
        try {
            const handle = await (window as any).showSaveFilePicker(pickerOpts);
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            return 'saved';
        } catch (err: any) {
            if (err?.name === 'AbortError') return 'cancelled';
            if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') return 'needs_gesture';
        }
    }
    triggerFallbackDownload(blob, suggestedName);
    return 'fallback';
}
