"""
External Baseline Runner: Microsoft Presidio + Standard PyMuPDF Extraction
Evaluates unmodified Microsoft Presidio (presidio-analyzer) with standard
PyMuPDF (page.get_text("text")) extraction on the 50-document sealed held-out
corpus using Evaluator v1.1 (deterministic Kuhn-Munkres bipartite matching).

Does NOT modify any frozen Stage 5/6 corpus or baseline artifacts.
"""

import os
import sys
import json
import importlib.metadata
import fitz  # PyMuPDF
from typing import Dict, List, Any, Optional

from presidio_analyzer import AnalyzerEngine
from presidio_analyzer.nlp_engine import NlpEngineProvider

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RESEARCH_ROOT = os.path.abspath(os.path.join(BASE_DIR, "..", ".."))
PROJECT_ROOT = os.path.abspath(os.path.join(RESEARCH_ROOT, ".."))
BACKEND_ROOT = os.path.join(PROJECT_ROOT, "backend")

if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from research.held_out_benchmark.evaluation.v1_1.eval_held_out_v1_1 import evaluate_corpus_v1_1
from research.held_out_benchmark.evaluation.v1_1.report_generator_v1_1 import generate_markdown_report_v1_1


# Canonical mapping from Presidio built-in entity types to Ciphera held-out annotation classes
PRESIDIO_TO_CIPHERA_MAP = {
    "IN_AADHAAR": "AADHAAR_NUMBER",
    "IN_PAN": "PAN_NUMBER",
    "PHONE_NUMBER": "PHONE_NUMBER",
    "EMAIL_ADDRESS": "EMAIL_ADDRESS",
    "EMAIL": "EMAIL_ADDRESS",
    "DATE_TIME": "DATE_OF_BIRTH",
    "US_BANK_NUMBER": "BANK_ACCOUNT",
    "IBAN_CODE": "BANK_ACCOUNT",
    "US_PASSPORT": "PASSPORT_NUMBER",
}


def build_presidio_analyzer() -> AnalyzerEngine:
    provider = NlpEngineProvider(nlp_configuration={
        "nlp_engine_name": "spacy",
        "models": [{"lang_code": "en", "model_name": "en_core_web_lg"}],
    })
    return AnalyzerEngine(
        nlp_engine=provider.create_engine(),
        supported_languages=["en"],
    )


def evaluate_presidio_configuration(
    analyzer: AnalyzerEngine,
    manifest_docs: List[Dict[str, Any]],
    docs_dir: str,
    annotations_dir: str,
    score_threshold: float,
    restrict_to_mapped_entities: bool = False,
) -> Dict[str, Any]:
    prepared_documents = []
    category_docs_map: Dict[str, List[Dict[str, Any]]] = {}
    tier_docs_map: Dict[str, List[Dict[str, Any]]] = {"Tier A": [], "Tier B": []}

    target_entities = list(PRESIDIO_TO_CIPHERA_MAP.keys()) if restrict_to_mapped_entities else None

    for item in manifest_docs:
        doc_id = item["id"]
        tier = item["tier"]
        category = item["category"]
        fname = item["file_name"]
        pdf_path = os.path.join(docs_dir, fname)
        ann_path = os.path.join(annotations_dir, f"{doc_id}_annotation.json")

        with open(ann_path, "r", encoding="utf-8") as af:
            ann_data = json.load(af)

        pdf_doc = fitz.open(pdf_path)
        full_text_pages = []
        detected_formatted = []
        d_idx = 0

        for p_idx in range(len(pdf_doc)):
            page = pdf_doc[p_idx]
            p_num = p_idx + 1
            # Standard PyMuPDF extraction (no OCR fallback, no defragmentation, no columnar clustering)
            page_text = page.get_text("text")
            full_text_pages.append(page_text)

            if not page_text.strip():
                continue

            results = analyzer.analyze(
                text=page_text,
                language="en",
                entities=target_entities,
                score_threshold=score_threshold,
            )

            for r in results:
                d_idx += 1
                val = page_text[r.start:r.end]
                mapped_type = PRESIDIO_TO_CIPHERA_MAP.get(r.entity_type, r.entity_type)
                detected_formatted.append({
                    "id": f"{doc_id}_det_{d_idx:03d}",
                    "type": mapped_type,
                    "value": val,
                    "start": r.start,
                    "end": r.end,
                    "page_num": p_num,
                    "bbox": None,
                })

        pdf_doc.close()

        expected_formatted = []
        for e_idx, e in enumerate(ann_data.get("expected_entities", [])):
            bbox_raw = e.get("bbox")
            bbox_dict = None
            if bbox_raw:
                bbox_dict = {
                    "x0": bbox_raw.get("x0", 0.0),
                    "y0": bbox_raw.get("y0", 0.0),
                    "x1": bbox_raw.get("x1", 0.0),
                    "y1": bbox_raw.get("y1", 0.0),
                }
            expected_formatted.append({
                "id": e.get("id", f"{doc_id}_exp_{e_idx+1:03d}"),
                "type": e.get("entity_type"),
                "value": e.get("text"),
                "start": e.get("character_span", {}).get("start", 0),
                "end": e.get("character_span", {}).get("end", len(e.get("text", ""))),
                "page_num": e.get("page_num", 1),
                "bbox": bbox_dict,
                "is_ocr_derived": e.get("is_ocr_derived", False),
            })

        doc_record = {
            "id": doc_id,
            "file_name": fname,
            "tier": tier,
            "category": category,
            "content": "\n".join(full_text_pages),
            "expected_entities": expected_formatted,
            "detected_entities": detected_formatted,
            "metadata": {"is_synthetic": True, "sha256": item.get("sha256")},
            "artifact_residual_leak": False,
            "verifier_rejected": None,
        }
        prepared_documents.append(doc_record)
        tier_docs_map[tier].append(doc_record)
        category_docs_map.setdefault(category, []).append(doc_record)

    overall_report = evaluate_corpus_v1_1(
        prepared_documents,
        allow_unmasked_synthetic=False,
        char_iou_threshold=0.50,
        spatial_iou_threshold=0.40,
        max_edit_distance=2,
    )
    tier_reports = {
        t: evaluate_corpus_v1_1(docs, allow_unmasked_synthetic=False)["metrics"]
        for t, docs in tier_docs_map.items()
    }
    category_reports = {
        c: evaluate_corpus_v1_1(docs, allow_unmasked_synthetic=False)["metrics"]
        for c, docs in category_docs_map.items()
    }

    return {
        "score_threshold": score_threshold,
        "restrict_to_mapped_entities": restrict_to_mapped_entities,
        "overall_report": overall_report,
        "overall": overall_report["metrics"],
        "tier_metrics": tier_reports,
        "category_metrics": category_reports,
    }


def run_presidio_baseline():
    corpus_dir = os.path.join(RESEARCH_ROOT, "held_out_benchmark", "corpus")
    manifest_path = os.path.join(corpus_dir, "CORPUS_MANIFEST.json")
    docs_dir = os.path.join(corpus_dir, "documents")
    annotations_dir = os.path.join(corpus_dir, "annotations")
    output_dir = os.path.join(RESEARCH_ROOT, "reports", "held_out_presidio")
    os.makedirs(output_dir, exist_ok=True)

    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    manifest_docs = manifest.get("documents", [])

    analyzer = build_presidio_analyzer()
    presidio_ver = importlib.metadata.version("presidio-analyzer")

    configs = [
        ("default_all_0.0", 0.0, False),
        ("tuned_all_0.35", 0.35, False),
        ("matched_thresh_all_0.50", 0.50, False),
        ("target_scoped_0.35", 0.35, True),
    ]

    results_by_config = {}
    for name, thresh, restrict in configs:
        res = evaluate_presidio_configuration(
            analyzer, manifest_docs, docs_dir, annotations_dir,
            score_threshold=thresh,
            restrict_to_mapped_entities=restrict,
        )
        results_by_config[name] = {
            "score_threshold": res["score_threshold"],
            "restrict_to_mapped_entities": res["restrict_to_mapped_entities"],
            "overall": res["overall"],
            "tier_metrics": res["tier_metrics"],
            "category_metrics": res["category_metrics"],
        }
        m = res["overall"]["micro"]
        print(
            f"[{name}] TP={m['tp']} FP={m['fp']} FN={m['fn']} | "
            f"P={m['precision']*100:.2f}% R={m['recall']*100:.2f}% F1={m['f1']*100:.2f}%"
        )

    primary = evaluate_presidio_configuration(
        analyzer, manifest_docs, docs_dir, annotations_dir,
        score_threshold=0.0, restrict_to_mapped_entities=False,
    )

    payload = {
        "benchmark_run_version": "Presidio_External_Baseline_v1_1",
        "presidio_analyzer_version": presidio_ver,
        "pymupdf_version": fitz.version[0],
        "spacy_model": "en_core_web_lg",
        "evaluator_version": "1.1.1-held-out-evaluator",
        "total_documents": len(manifest_docs),
        "primary_configuration": "default_all_0.0",
        "configurations": results_by_config,
    }

    json_path = os.path.join(output_dir, "PRESIDIO_BASELINE_RESULTS.json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    md_path = os.path.join(output_dir, "PRESIDIO_BASELINE_REPORT.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(generate_markdown_report_v1_1(primary["overall_report"]))

    print(f"Saved JSON: {json_path}")
    print(f"Saved MD:   {md_path}")


if __name__ == "__main__":
    run_presidio_baseline()
