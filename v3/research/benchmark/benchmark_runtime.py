"""Benchmark per-stage runtime (CPU vs. GPU) for Ciphera v3 and LayoutLMv3.

Measures steady-state per-document and per-page latency across the four
pipeline stages (extraction, NER, redaction, verification) on the 50-document
(51-page) Stage 9 held-out corpus without modifying any frozen corpus files.
"""

from __future__ import annotations

import argparse
import io
import json
import os
import statistics
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

BASE_DIR = Path(__file__).resolve().parent
RESEARCH_ROOT = BASE_DIR.parent
V3_ROOT = RESEARCH_ROOT.parent
BACKEND_ROOT = V3_ROOT / "backend"

if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))
if str(V3_ROOT) not in sys.path:
    sys.path.insert(0, str(V3_ROOT))

CORPUS_DIR = RESEARCH_ROOT / "held_out_benchmark" / "corpus"
MANIFEST_PATH = CORPUS_DIR / "CORPUS_MANIFEST.json"
DOCS_DIR = CORPUS_DIR / "documents"
DEFAULT_OUTPUT_PATH = RESEARCH_ROOT / "reports" / "timing_benchmark_cpu_gpu.json"

STAGES = ("extraction_ms", "ner_ms", "redaction_ms", "verification_ms", "total_ms")


def _percentile(sorted_vals: List[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    idx = (len(sorted_vals) - 1) * (pct / 100.0)
    lo = int(idx)
    hi = min(lo + 1, len(sorted_vals) - 1)
    frac = idx - lo
    return sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac


def _summarize_records(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Compute per-doc and per-page median, IQR, mean, and p95 statistics."""
    per_doc: Dict[str, Dict[str, float]] = {}
    per_page: Dict[str, Dict[str, float]] = {}
    for key in STAGES:
        doc_vals = sorted(float(r[key]) for r in records)
        page_vals = sorted(float(r[key]) / max(1, int(r["pages"])) for r in records)
        per_doc[key] = {
            "median": round(statistics.median(doc_vals), 2),
            "p25": round(_percentile(doc_vals, 25), 2),
            "p75": round(_percentile(doc_vals, 75), 2),
            "p95": round(_percentile(doc_vals, 95), 2),
            "mean": round(statistics.mean(doc_vals), 2),
        }
        per_page[key] = {
            "median": round(statistics.median(page_vals), 2),
            "p25": round(_percentile(page_vals, 25), 2),
            "p75": round(_percentile(page_vals, 75), 2),
            "p95": round(_percentile(page_vals, 95), 2),
            "mean": round(statistics.mean(page_vals), 2),
        }
    return {
        "doc_count": len(records),
        "total_pages": sum(int(r["pages"]) for r in records),
        "per_doc_ms": per_doc,
        "per_page_ms": per_page,
    }


def _aggregate(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    digital = [r for r in records if not r["is_scanned"]]
    scanned = [r for r in records if r["is_scanned"]]
    return {
        "overall": _summarize_records(records),
        "digital": _summarize_records(digital) if digital else None,
        "scanned": _summarize_records(scanned) if scanned else None,
    }


def _load_manifest_docs() -> List[Tuple[Dict[str, Any], bytes]]:
    with MANIFEST_PATH.open("r", encoding="utf-8") as f:
        manifest = json.load(f)
    loaded: List[Tuple[Dict[str, Any], bytes]] = []
    for item in manifest["documents"]:
        pdf_bytes = (DOCS_DIR / item["file_name"]).read_bytes()
        loaded.append((item, pdf_bytes))
    return loaded


def _build_redaction_entities(detected_entities: List[Any]) -> List[Any]:
    from app.schemas.document import RedactionEntity

    return [
        RedactionEntity(
            id=f"redact_{idx + 1}",
            entity_type=d.entity_type,
            text=d.text,
            score=getattr(d, "score", 0.95),
            page_num=getattr(d, "page_num", 1),
            bbox=d.bbox,
            status="accepted",
        )
        for idx, d in enumerate(detected_entities)
    ]


def _run_verification_timed(
    verification_cls: Any,
    redacted_bytes: bytes,
    fname: str,
    redact_entities: List[Any],
) -> Tuple[float, str]:
    from app.services.verification_engine import VerificationFailure, VerificationUncertainty

    t0 = time.perf_counter()
    outcome = "verified"
    try:
        verification_cls.verify_redacted_file(redacted_bytes, fname, redact_entities)
    except VerificationFailure:
        outcome = "verification_failure"
    except VerificationUncertainty:
        outcome = "verification_uncertainty"
    except Exception as exc:  # pragma: no cover - defensive runtime logging
        outcome = f"error:{type(exc).__name__}"
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return elapsed_ms, outcome


def benchmark_ciphera(docs: List[Tuple[Dict[str, Any], bytes]]) -> Dict[str, Any]:
    """Benchmark Ciphera v3 (CPU) across Extraction, NER, Redaction, Verification."""
    from app.services.decision_engine import DecisionEngine
    from app.services.detection_engine import DetectionEngine
    from app.services.document_parser import DocumentParser
    from app.services.redaction_engine import SecureRedactionEngine
    from app.services.verification_engine import VerificationEngine

    t_cold = time.perf_counter()
    DetectionEngine.get_pipeline()
    cold_start_ms = (time.perf_counter() - t_cold) * 1000.0

    # Warm-up pass across digital + scanned samples so lazy caches/Tesseract stabilize
    warm_samples = [docs[0]]
    scanned_sample = next((d for d in docs if d[0].get("category") == "scanned_degraded"), None)
    if scanned_sample is not None:
        warm_samples.append(scanned_sample)
    for warm_item, warm_bytes in warm_samples:
        w_canon = DocumentParser.parse(warm_bytes, warm_item["file_name"])
        w_ents = DecisionEngine.apply_policies(DetectionEngine.run_detection(w_canon))
        w_redact = _build_redaction_entities(w_ents)
        w_out = SecureRedactionEngine.redact_document(warm_bytes, warm_item["file_name"], w_redact)
        _run_verification_timed(VerificationEngine, w_out, warm_item["file_name"], w_redact)

    records: List[Dict[str, Any]] = []
    for idx, (item, pdf_bytes) in enumerate(docs, start=1):
        fname = item["file_name"]
        pages = int(item.get("pages", 1))

        t0 = time.perf_counter()
        canonical_doc = DocumentParser.parse(pdf_bytes, fname)
        extraction_ms = (time.perf_counter() - t0) * 1000.0

        t1 = time.perf_counter()
        raw_detections = DetectionEngine.run_detection(canonical_doc)
        final_entities = DecisionEngine.apply_policies(raw_detections)
        ner_ms = (time.perf_counter() - t1) * 1000.0

        redact_entities = _build_redaction_entities(final_entities)
        t2 = time.perf_counter()
        redacted_bytes = SecureRedactionEngine.redact_document(pdf_bytes, fname, redact_entities)
        redaction_ms = (time.perf_counter() - t2) * 1000.0

        verification_ms, outcome = _run_verification_timed(
            VerificationEngine, redacted_bytes, fname, redact_entities
        )
        total_ms = extraction_ms + ner_ms + redaction_ms + verification_ms
        is_scanned = bool(
            canonical_doc.metadata.get("has_scanned_pages")
            or item.get("category") == "scanned_degraded"
        )

        records.append({
            "id": item["id"],
            "category": item["category"],
            "pages": pages,
            "is_scanned": is_scanned,
            "entity_count": len(redact_entities),
            "outcome": outcome,
            "extraction_ms": round(extraction_ms, 2),
            "ner_ms": round(ner_ms, 2),
            "redaction_ms": round(redaction_ms, 2),
            "verification_ms": round(verification_ms, 2),
            "total_ms": round(total_ms, 2),
        })
        print(
            f"[Ciphera CPU {idx:02d}/{len(docs)}] {item['id']}: "
            f"ext={extraction_ms:.1f}ms ner={ner_ms:.1f}ms "
            f"red={redaction_ms:.1f}ms ver={verification_ms:.1f}ms total={total_ms:.1f}ms",
            flush=True,
        )

    return {
        "pipeline": "Ciphera v3 (CPU)",
        "device": "cpu",
        "cold_start_ms": round(cold_start_ms, 2),
        "summary": _aggregate(records),
        "documents": records,
    }


def _extract_layoutlmv3_inputs(
    pdf_bytes: bytes,
    fname: str,
    processor: Any,
) -> Tuple[List[Dict[str, Any]], bool]:
    """Render page images + word/bbox tokens and encode 512-token chunks."""
    import fitz
    import pytesseract
    from PIL import Image
    from app.services.ocr import OCRProcessor

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    page_encodings: List[Dict[str, Any]] = []
    any_scanned = False

    for page_idx in range(len(doc)):
        page = doc[page_idx]
        pix = page.get_pixmap(dpi=150)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

        raw_words = page.get_text("words")
        words: List[str] = []
        boxes: List[List[int]] = []

        if raw_words:
            pw = max(float(page.rect.width), 1.0)
            ph = max(float(page.rect.height), 1.0)
            for w in raw_words:
                txt = str(w[4]).strip()
                if not txt:
                    continue
                x0 = max(0, min(1000, int(1000.0 * w[0] / pw)))
                y0 = max(0, min(1000, int(1000.0 * w[1] / ph)))
                x1 = max(x0, min(1000, int(1000.0 * w[2] / pw)))
                y1 = max(y0, min(1000, int(1000.0 * w[3] / ph)))
                words.append(txt)
                boxes.append([x0, y0, x1, y1])
        else:
            any_scanned = True
            img_bytes = pix.tobytes("png")
            processed_np = OCRProcessor.preprocess_image(img_bytes)
            ocr_img = Image.fromarray(processed_np)
            data = pytesseract.image_to_data(
                ocr_img,
                config=r"--oem 3 --psm 3 -l hin+eng",
                output_type=pytesseract.Output.DICT,
            )
            iw = max(float(pix.width), 1.0)
            ih = max(float(pix.height), 1.0)
            for i in range(len(data.get("level", []))):
                if data["level"][i] == 5:
                    txt = str(data["text"][i]).strip()
                    if not txt:
                        continue
                    left, top, width, height = (
                        data["left"][i],
                        data["top"][i],
                        data["width"][i],
                        data["height"][i],
                    )
                    x0 = max(0, min(1000, int(1000.0 * left / iw)))
                    y0 = max(0, min(1000, int(1000.0 * top / ih)))
                    x1 = max(x0, min(1000, int(1000.0 * (left + width) / iw)))
                    y1 = max(y0, min(1000, int(1000.0 * (top + height) / ih)))
                    words.append(txt)
                    boxes.append([x0, y0, x1, y1])

        if not words:
            words = [""]
            boxes = [[0, 0, 0, 0]]

        import torch

        encoded = processor(
            img,
            words,
            boxes=boxes,
            truncation=True,
            max_length=512,
            stride=128,
            return_overflowing_tokens=True,
            padding="max_length",
            return_tensors="pt",
        )
        pv = encoded["pixel_values"]
        pixel_values = torch.stack([torch.as_tensor(x) for x in pv]) if isinstance(pv, list) else pv
        page_encodings.append({
            "input_ids": encoded["input_ids"],
            "attention_mask": encoded["attention_mask"],
            "bbox": encoded["bbox"],
            "pixel_values": pixel_values,
        })

    doc.close()
    return page_encodings, any_scanned


def _sync_if_cuda(torch_mod: Any, device_str: str) -> None:
    if device_str == "cuda":
        torch_mod.cuda.synchronize()


def benchmark_layoutlmv3(
    docs: List[Tuple[Dict[str, Any], bytes]],
    device_str: str,
    ciphera_docs: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Benchmark LayoutLMv3-Base on CPU or CUDA GPU across all 50 documents."""
    import torch
    from transformers import AutoModelForTokenClassification, AutoProcessor
    from app.services.decision_engine import DecisionEngine
    from app.services.detection_engine import DetectionEngine
    from app.services.document_parser import DocumentParser
    from app.services.redaction_engine import SecureRedactionEngine
    from app.services.verification_engine import VerificationEngine

    if device_str == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA requested for LayoutLMv3 GPU benchmark, but torch.cuda.is_available() is False")

    model_id = os.getenv("LAYOUTLMV3_MODEL_ID", "microsoft/layoutlmv3-base")
    t_cold = time.perf_counter()
    processor = AutoProcessor.from_pretrained(model_id, apply_ocr=False)
    model = AutoModelForTokenClassification.from_pretrained(model_id, num_labels=9)
    model.eval()
    device = torch.device(device_str)
    model.to(device)
    _sync_if_cuda(torch, device_str)
    cold_start_ms = (time.perf_counter() - t_cold) * 1000.0

    # Precompute Ciphera's redaction entity regions if not passed, so downstream
    # PyMuPDF excision & 4-layer verification run on comparable regions.
    redaction_targets_by_id: Dict[str, List[Any]] = {}
    for item, pdf_bytes in docs:
        c_doc = DocumentParser.parse(pdf_bytes, item["file_name"])
        ents = DecisionEngine.apply_policies(DetectionEngine.run_detection(c_doc))
        redaction_targets_by_id[item["id"]] = _build_redaction_entities(ents)

    # Warm-up pass (exclude JIT / CUDA kernel init and P8->P0 clock ramp from steady-state measurements)
    warm_item, warm_bytes = docs[0]
    w_pages, _ = _extract_layoutlmv3_inputs(warm_bytes, warm_item["file_name"], processor)
    with torch.no_grad():
        for _ in range(5):
            for enc in w_pages:
                batch = {k: v[0:1].to(device) for k, v in enc.items()}
                _ = model(**batch)
    _sync_if_cuda(torch, device_str)

    records: List[Dict[str, Any]] = []
    for idx, (item, pdf_bytes) in enumerate(docs, start=1):
        fname = item["file_name"]
        pages = int(item.get("pages", 1))

        t0 = time.perf_counter()
        page_encodings, any_scanned = _extract_layoutlmv3_inputs(pdf_bytes, fname, processor)
        extraction_ms = (time.perf_counter() - t0) * 1000.0

        _sync_if_cuda(torch, device_str)
        t1 = time.perf_counter()
        total_chunks = 0
        with torch.no_grad():
            for enc in page_encodings:
                n_chunks = enc["input_ids"].shape[0]
                total_chunks += n_chunks
                for c_idx in range(n_chunks):
                    batch = {k: v[c_idx : c_idx + 1].to(device) for k, v in enc.items()}
                    _ = model(**batch)
        _sync_if_cuda(torch, device_str)
        ner_ms = (time.perf_counter() - t1) * 1000.0

        redact_entities = redaction_targets_by_id[item["id"]]
        t2 = time.perf_counter()
        redacted_bytes = SecureRedactionEngine.redact_document(pdf_bytes, fname, redact_entities)
        redaction_ms = (time.perf_counter() - t2) * 1000.0

        verification_ms, outcome = _run_verification_timed(
            VerificationEngine, redacted_bytes, fname, redact_entities
        )
        total_ms = extraction_ms + ner_ms + redaction_ms + verification_ms
        is_scanned = bool(any_scanned or item.get("category") == "scanned_degraded")

        records.append({
            "id": item["id"],
            "category": item["category"],
            "pages": pages,
            "chunks": total_chunks,
            "is_scanned": is_scanned,
            "outcome": outcome,
            "extraction_ms": round(extraction_ms, 2),
            "ner_ms": round(ner_ms, 2),
            "redaction_ms": round(redaction_ms, 2),
            "verification_ms": round(verification_ms, 2),
            "total_ms": round(total_ms, 2),
        })
        print(
            f"[LayoutLMv3 {device_str.upper()} {idx:02d}/{len(docs)}] {item['id']} "
            f"(chunks={total_chunks}): ext={extraction_ms:.1f}ms ner={ner_ms:.1f}ms "
            f"red={redaction_ms:.1f}ms ver={verification_ms:.1f}ms total={total_ms:.1f}ms",
            flush=True,
        )

    gpu_name = torch.cuda.get_device_name(0) if device_str == "cuda" else None
    return {
        "pipeline": f"LayoutLMv3-Base ({device_str.upper()})",
        "model_id": model_id,
        "device": device_str,
        "gpu_name": gpu_name,
        "cold_start_ms": round(cold_start_ms, 2),
        "summary": _aggregate(records),
        "documents": records,
    }


def _collect_env_metadata() -> Dict[str, Any]:
    import fitz
    import pytesseract
    import spacy

    meta: Dict[str, Any] = {
        "cpu_count": os.cpu_count(),
        "pymupdf": fitz.__doc__.splitlines()[0] if fitz.__doc__ else "unknown",
        "tesseract": str(pytesseract.get_tesseract_version()),
        "spacy": spacy.__version__,
    }
    try:
        import torch

        meta["torch"] = torch.__version__
        meta["cuda_available"] = torch.cuda.is_available()
        if torch.cuda.is_available():
            meta["gpu_name"] = torch.cuda.get_device_name(0)
            meta["cuda_version"] = torch.version.cuda
    except ImportError:
        meta["torch"] = None
    try:
        import transformers

        meta["transformers"] = transformers.__version__
    except ImportError:
        meta["transformers"] = None
    return meta


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark Ciphera v3 vs LayoutLMv3 runtime.")
    parser.add_argument(
        "--mode",
        choices=["ciphera", "layoutlmv3_cpu", "layoutlmv3_gpu", "all"],
        default="all",
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    args = parser.parse_args()

    docs = _load_manifest_docs()
    existing: Dict[str, Any] = {}
    if args.output.exists():
        existing = json.loads(args.output.read_text(encoding="utf-8"))

    results = existing.get("benchmarks", {})
    if args.mode in ("ciphera", "all"):
        results["ciphera_cpu"] = benchmark_ciphera(docs)
    if args.mode in ("layoutlmv3_cpu", "all"):
        results["layoutlmv3_cpu"] = benchmark_layoutlmv3(docs, "cpu")
    if args.mode in ("layoutlmv3_gpu", "all"):
        results["layoutlmv3_gpu"] = benchmark_layoutlmv3(docs, "cuda")

    payload = {
        "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "corpus_manifest": str(MANIFEST_PATH.relative_to(V3_ROOT)),
        "environment": _collect_env_metadata(),
        "benchmarks": results,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"\nSaved benchmark report to {args.output}")


if __name__ == "__main__":
    main()
