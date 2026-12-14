# Ciphera Held-Out Benchmark Evaluation Report (Evaluator v1.1)

**Evaluator Version:** `1.1.1-held-out-evaluator`  
**Run Timestamp:** 2026-12-12T05:26:47.676946Z  
**Git Commit SHA:** `N/A` (clean)  
**Python Version:** 3.11.18  

> [!IMPORTANT]
> **Safety Status on Degraded Scanned Documents:** Formally logged as **UNRESOLVED SAFETY FAILURE** until visual verification on rasterized PDFs is independently validated.

---
## 1. Overall System Performance Summary

| Evaluation Metric | Value | Reference / Notes |
| :--- | :---: | :--- |
| **Micro Precision (Conventional)** | 0.2585 | TP / (TP + FP_conventional) |
| **Micro Precision (Diagnostic Deduplicated)** | 0.2585 | Diagnostic metric ignoring duplicate detections |
| **Micro Recall** | 0.5681 | TP / (TP + FN) |
| **Micro F1 Score (Conventional)** | 0.3554 | Harmonic mean |
| **Total Unassigned Predictions (FP)** | 347 | Includes 0 overlapping duplicate predictions |
| **Exact-Span Ratio** | 1.0000 | Proportion matching exact bounds |
| **Incomplete Span Ratio** | 0.0000 | Proportion with residual characters |
| **Core Macro Precision (9 Target Classes)** | 0.3044 | Target annotated PII classes only |
| **Core Macro Recall (9 Target Classes)** | 0.4723 | Target annotated PII classes only |
| **Core Macro F1 (9 Target Classes)** | 0.3468 | Target annotated PII classes only |
| **Comprehensive Macro Precision** | 0.1442 | Averaged over 19 predicted classes |
| **Comprehensive Macro Recall** | 0.4723 | Averaged over 9 annotated classes |
| **Comprehensive Macro F1** | 0.1643 | Averaged over all 19 classes |
| **Detection Document Leak Rate** | 0.9286 | Documents with missed PII |
| **Post-Redaction Verifier Block Rate (PII)** | 0.0000 | PII documents blocked from client release |

---
## 2. Clean Document (Hard Negatives) Performance & False Rejection Rate

- **Total Clean Documents:** 8
- **Clean Documents with False Positives:** 8
- **Clean Document False-Alarm Rate:** 1.0000
- **Clean Documents Evaluated for Rejection:** 0 (Unknown: 8)
- **Clean Documents Rejected by Verifier:** 0
- **Clean Documents Accepted by Verifier:** 0
- **Clean Document False-Rejection Rate (FRR):** N/A (Rejections / Known Evaluated)
- **Clean Documents with Residual Leaks:** 0 (Residual Leak Rate: 0.0000)

---
## 3. Per-Class Entity Performance Breakdown

| Entity Class | Core? | TP | Conventional FP | Dups | FN | Conventional Precision | Deduplicated Precision | Recall | F1 Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `AADHAAR_NUMBER` | YES | 0 | 0 | 0 | 36 | 0.0000 | 0.0000 | 0.0000 | 0.0000 |
| `BANK_ACCOUNT` | YES | 25 | 34 | 0 | 2 | 0.4237 | 0.4237 | 0.9259 | 0.5814 |
| `CREDIT_CARD` | NO | 0 | 2 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `DATE_OF_BIRTH` | YES | 14 | 24 | 0 | 2 | 0.3684 | 0.3684 | 0.8750 | 0.5185 |
| `EMAIL_ADDRESS` | YES | 16 | 0 | 0 | 4 | 1.0000 | 1.0000 | 0.8000 | 0.8889 |
| `IFSC_CODE` | YES | 0 | 0 | 0 | 30 | 0.0000 | 0.0000 | 0.0000 | 0.0000 |
| `LOCATION` | NO | 0 | 8 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `MEDICAL_LICENSE` | NO | 0 | 2 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `NRP` | NO | 0 | 5 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `PAN_NUMBER` | YES | 34 | 101 | 0 | 6 | 0.2519 | 0.2519 | 0.8500 | 0.3886 |
| `PASSPORT_NUMBER` | YES | 0 | 1 | 0 | 2 | 0.0000 | 0.0000 | 0.0000 | 0.0000 |
| `PERSON` | NO | 0 | 64 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `PHONE_NUMBER` | YES | 32 | 14 | 0 | 8 | 0.6957 | 0.6957 | 0.8000 | 0.7442 |
| `UK_NHS` | NO | 0 | 2 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `URL` | NO | 0 | 23 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `US_DRIVER_LICENSE` | NO | 0 | 65 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `US_ITIN` | NO | 0 | 1 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `US_SSN` | NO | 0 | 1 | 0 | 0 | 0.0000 | 0.0000 | N/A | 0.0000 |
| `VOTER_ID` | YES | 0 | 0 | 0 | 2 | 0.0000 | 0.0000 | 0.0000 | 0.0000 |

---
## 4. Privacy Notice
> [!NOTE]
> All raw entity strings are sanitized to `[REDACTED_BY_EVALUATOR]` in compliance with audit safety protocols.