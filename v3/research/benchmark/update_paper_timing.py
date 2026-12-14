"""Insert Table 3 (CPU vs. GPU runtime comparison) into research_paper_report.docx.

Reads measured medians from timing_benchmark_cpu_gpu.json and clones existing
Word XML paragraph, heading, caption, and table styles so formatting matches
the rest of the manuscript.
"""

from __future__ import annotations

import argparse
import copy
import json
from pathlib import Path
from typing import Dict, List

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

DEFAULT_JSON = Path(__file__).resolve().parents[1] / "reports" / "timing_benchmark_cpu_gpu.json"

COL_WIDTHS = [2425, 900, 1100, 1100, 1100, 1200, 1200]  # total 9025 dxa


def _p_text(el) -> str:
    return "".join(t.text or "" for t in el.findall(f".//{qn('w:t')}"))


def _clear_runs_and_set_text(p_el, text: str, bold: bool = False, sz: str | None = None) -> None:
    """Replace all run/bookmark children of a paragraph while keeping pPr intact."""
    for child in list(p_el):
        if child.tag != qn("w:pPr"):
            p_el.remove(child)

    run = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")
    if bold:
        rPr.append(OxmlElement("w:b"))
    if sz is not None:
        sz_el = OxmlElement("w:sz")
        sz_el.set(qn("w:val"), sz)
        rPr.append(sz_el)
    if len(rPr):
        run.append(rPr)

    t = OxmlElement("w:t")
    t.text = text
    run.append(t)
    p_el.append(run)


def _build_cell(text: str, width_dxa: int, bold: bool = False, align: str = "left", is_header: bool = False):
    tc = OxmlElement("w:tc")
    tcPr = OxmlElement("w:tcPr")
    tcW = OxmlElement("w:tcW")
    tcW.set(qn("w:w"), str(width_dxa))
    tcW.set(qn("w:type"), "dxa")
    tcPr.append(tcW)
    tc.append(tcPr)

    p = OxmlElement("w:p")
    pPr = OxmlElement("w:pPr")
    pStyle = OxmlElement("w:pStyle")
    pStyle.set(qn("w:val"), "TableParagraph")
    pPr.append(pStyle)

    spacing = OxmlElement("w:spacing")
    spacing.set(qn("w:before"), "28" if is_header else "20")
    spacing.set(qn("w:after"), "20")
    pPr.append(spacing)

    ind = OxmlElement("w:ind")
    ind.set(qn("w:left"), "60")
    ind.set(qn("w:right"), "60")
    pPr.append(ind)

    jc = OxmlElement("w:jc")
    jc.set(qn("w:val"), align)
    pPr.append(jc)

    rPr_p = OxmlElement("w:rPr")
    if bold:
        rPr_p.append(OxmlElement("w:b"))
    sz_p = OxmlElement("w:sz")
    sz_p.set(qn("w:val"), "18")
    rPr_p.append(sz_p)
    pPr.append(rPr_p)

    p.append(pPr)
    _clear_runs_and_set_text(p, text, bold=bold, sz="18")
    tc.append(p)
    return tc


def _build_timing_table(template_tbl, rows_data: List[List[str]]):
    tbl = OxmlElement("w:tbl")

    # Clone tblPr from Table 1 so borders, layout, indent, and cell margins match exactly
    tblPr = copy.deepcopy(template_tbl.find(qn("w:tblPr")))
    tbl.append(tblPr)

    tblGrid = OxmlElement("w:tblGrid")
    for w in COL_WIDTHS:
        gc = OxmlElement("w:gridCol")
        gc.set(qn("w:w"), str(w))
        tblGrid.append(gc)
    tbl.append(tblGrid)

    for r_idx, row_vals in enumerate(rows_data):
        is_header = r_idx == 0
        tr = OxmlElement("w:tr")
        trPr = OxmlElement("w:trPr")
        trH = OxmlElement("w:trHeight")
        trH.set(qn("w:val"), "266" if is_header else "268")
        trH.set(qn("w:hRule"), "atLeast")
        trPr.append(trH)
        tr.append(trPr)

        for c_idx, val in enumerate(row_vals):
            align = "left" if c_idx <= 1 else "right"
            bold_cell = is_header or (r_idx in (1, 2) and c_idx == 6)
            tr.append(
                _build_cell(
                    val,
                    COL_WIDTHS[c_idx],
                    bold=bold_cell,
                    align=align,
                    is_header=is_header,
                )
            )
        tbl.append(tr)

    return tbl


def _fmt(val: float) -> str:
    return f"{val:.2f}"


def update_docx(docx_path: Path, json_path: Path) -> None:
    report = json.loads(json_path.read_text(encoding="utf-8"))
    b = report["benchmarks"]
    c_ov = b["ciphera_cpu"]["summary"]["overall"]
    c_dig = b["ciphera_cpu"]["summary"]["digital"]
    c_scn = b["ciphera_cpu"]["summary"]["scanned"]
    l_cpu = b["layoutlmv3_cpu"]["summary"]["overall"]
    l_gpu = b["layoutlmv3_gpu"]["summary"]["overall"]

    doc = Document(str(docx_path))
    body = doc.element.body
    children = list(body)

    if any("Runtime Latency Comparison" in _p_text(el) for el in children if el.tag == qn("w:p")):
        raise RuntimeError("Runtime Latency Comparison section already exists in the document.")

    # Locate key anchor elements
    h3_template = None
    body_template = None
    caption_template = None
    table_template = None
    insert_after_el = None

    for idx, el in enumerate(children):
        if el.tag == qn("w:p"):
            txt = _p_text(el).strip()
            if txt == "Breakdown by Entity Class":
                h3_template = el
            elif txt.startswith("Table 2:"):
                caption_template = el
            elif txt.startswith("The Verhoeff validator produced zero false positives"):
                body_template = el
                insert_after_el = el
        elif el.tag == qn("w:tbl") and table_template is None:
            table_template = el

    if any(x is None for x in (h3_template, body_template, caption_template, table_template, insert_after_el)):
        raise RuntimeError("Could not locate expected anchor sections/tables in document.")

    # 1. Renumber existing Table 3 -> Table 4
    for el in children:
        if el.tag == qn("w:p") and _p_text(el).strip().startswith("Table 3:"):
            for t_el in el.findall(f".//{qn('w:t')}"):
                if t_el.text == "3:":
                    t_el.text = "4:"
                    break
            else:
                _clear_runs_and_set_text(
                    el,
                    _p_text(el).replace("Table 3:", "Table 4:", 1),
                    bold=True,
                    sz="20",
                )

    # 2. Update External validity hardware note cleanly
    for el in children:
        if el.tag == qn("w:p") and _p_text(el).strip().startswith("External validity."):
            for t_el in el.findall(f".//{qn('w:t')}"):
                if t_el.text and "Intel Core i7-13700H" in t_el.text:
                    t_el.text = t_el.text.replace(
                        "Benchmarks ran on workstation hardware (Intel Core i7-13700H, 32 GB RAM, NVIDIA RTX 4060)",
                        "Accuracy benchmarks ran on workstation hardware (Intel Core i7-13700H, 32 GB RAM, NVIDIA RTX 4060), and CPU vs. GPU runtime timings were measured on an Intel Core i5-12450H (12 logical cores, 16 GB RAM) with an NVIDIA GeForce RTX 4060 Laptop GPU (8 GB VRAM)",
                    )
                    break

    # 3. Build new Heading3, Caption, Spacer, Table, Spacer, Analysis Paragraph
    new_h3 = copy.deepcopy(h3_template)
    _clear_runs_and_set_text(new_h3, "Runtime Latency Comparison (CPU vs. GPU)")

    new_caption = copy.deepcopy(caption_template)
    pPr_cap = new_caption.find(qn("w:pPr"))
    ind_cap = pPr_cap.find(qn("w:ind"))
    if ind_cap is not None:
        ind_cap.set(qn("w:left"), "0")
    jc_cap = pPr_cap.find(qn("w:jc"))
    if jc_cap is not None:
        jc_cap.set(qn("w:val"), "center")
    _clear_runs_and_set_text(
        new_caption,
        "Table 3: Median Runtime per Page and Document Across Stages (Stage 9 Corpus, N = 50 Docs / 51 Pages)",
        bold=True,
        sz="20",
    )

    spacer_before = OxmlElement("w:p")
    sp_pPr = OxmlElement("w:pPr")
    sp_style = OxmlElement("w:pStyle")
    sp_style.set(qn("w:val"), "BodyText")
    sp_pPr.append(sp_style)
    sp_spacing = OxmlElement("w:spacing")
    sp_spacing.set(qn("w:before"), "2")
    sp_pPr.append(sp_spacing)
    spacer_before.append(sp_pPr)

    def _row(label: str, unit: str, stats: Dict[str, Dict[str, float]]) -> List[str]:
        return [
            label,
            unit,
            _fmt(stats["extraction_ms"]["median"]),
            _fmt(stats["ner_ms"]["median"]),
            _fmt(stats["redaction_ms"]["median"]),
            _fmt(stats["verification_ms"]["median"]),
            _fmt(stats["total_ms"]["median"]),
        ]

    rows_data = [
        ["Pipeline (Device)", "Unit", "Extraction", "NER", "Redaction", "Verification", "Total"],
        _row("Ciphera v3 (CPU)", "ms / page", c_ov["per_page_ms"]),
        _row("Ciphera v3 (CPU)", "ms / doc", c_ov["per_doc_ms"]),
        _row("LayoutLMv3-Base (CPU)*", "ms / page", l_cpu["per_page_ms"]),
        _row("LayoutLMv3-Base (CPU)*", "ms / doc", l_cpu["per_doc_ms"]),
        _row("LayoutLMv3-Base (GPU)*", "ms / page", l_gpu["per_page_ms"]),
        _row("LayoutLMv3-Base (GPU)*", "ms / doc", l_gpu["per_doc_ms"]),
    ]
    new_tbl = _build_timing_table(table_template, rows_data)

    spacer_after = OxmlElement("w:p")
    sa_pPr = OxmlElement("w:pPr")
    sa_style = OxmlElement("w:pStyle")
    sa_style.set(qn("w:val"), "BodyText")
    sa_pPr.append(sa_style)
    sa_spacing = OxmlElement("w:spacing")
    sa_spacing.set(qn("w:before"), "85")
    sa_pPr.append(sa_spacing)
    spacer_after.append(sa_pPr)

    c_ner_pg = c_ov["per_page_ms"]["ner_ms"]["median"]
    c_ext_pg = c_ov["per_page_ms"]["extraction_ms"]["median"]
    l_cpu_ner_pg = l_cpu["per_page_ms"]["ner_ms"]["median"]
    l_cpu_ext_pg = l_cpu["per_page_ms"]["extraction_ms"]["median"]
    l_gpu_ner_pg = l_gpu["per_page_ms"]["ner_ms"]["median"]
    l_gpu_ext_pg = l_gpu["per_page_ms"]["extraction_ms"]["median"]

    ner_speedup_cpu = l_cpu_ner_pg / c_ner_pg
    ner_speedup_gpu = l_gpu_ner_pg / c_ner_pg
    ext_ner_speedup_cpu = (l_cpu_ext_pg + l_cpu_ner_pg) / (c_ext_pg + c_ner_pg)
    ext_ner_speedup_gpu = (l_gpu_ext_pg + l_gpu_ner_pg) / (c_ext_pg + c_ner_pg)

    analysis_text = (
        f"*LayoutLMv3-Base provides multimodal token classification only; in Table 3, its Redaction and Verification "
        f"stages use Ciphera’s downstream PyMuPDF excision and four-layer verification modules for end-to-end comparison. "
        f"Measured in warm steady state on an Intel Core i5-12450H CPU and NVIDIA GeForce RTX 4060 Laptop GPU (8 GB VRAM), "
        f"Ciphera v3 completes Extraction and NER in {c_ext_pg + c_ner_pg:.2f} ms/page on CPU alone—{ext_ner_speedup_cpu:.1f}x faster "
        f"than LayoutLMv3 on CPU ({l_cpu_ext_pg + l_cpu_ner_pg:.2f} ms/page; {ner_speedup_cpu:.1f}x on NER alone) and "
        f"{ext_ner_speedup_gpu:.1f}x faster than LayoutLMv3 on the RTX 4060 GPU ({l_gpu_ext_pg + l_gpu_ner_pg:.2f} ms/page; "
        f"{ner_speedup_gpu:.1f}x on NER alone)—because LayoutLMv3 requires RGB page rasterization and 512-token Transformer "
        f"passes on every page. Across Ciphera’s full pipeline, Layer 4 visual OCR auditing accounts for ~95% of total "
        f"median latency ({c_ov['per_doc_ms']['verification_ms']['median']:.2f} ms/doc), yielding a median end-to-end "
        f"runtime of {c_dig['per_doc_ms']['total_ms']['median']:.2f} ms/doc on the 42 native digital PDFs versus "
        f"{c_scn['per_doc_ms']['total_ms']['median']:.2f} ms/doc on the 8 OCR-bound scanned documents."
    )

    new_analysis = copy.deepcopy(body_template)
    _clear_runs_and_set_text(new_analysis, analysis_text)

    # Insert in reverse order immediately after insert_after_el
    idx_anchor = list(body).index(insert_after_el)
    for offset, node in enumerate(
        (new_h3, new_caption, spacer_before, new_tbl, spacer_after, new_analysis),
        start=1,
    ):
        body.insert(idx_anchor + offset, node)

    doc.save(str(docx_path))
    print(f"Updated {docx_path} successfully.")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--docx", type=Path, required=True)
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON)
    args = parser.parse_args()
    update_docx(args.docx, args.json)


if __name__ == "__main__":
    main()
