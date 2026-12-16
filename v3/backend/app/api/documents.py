from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, BackgroundTasks
from app.core.rate_limit import enforce_rate_limit
from sqlalchemy.orm import Session as DBSession
import uuid

from app.core.database import get_db
from app.models.identity import User
from app.models.document import Document, JobStatus, SafetyStatus
from app.api.auth import get_current_user
from app.core.config import settings
from app.services.document_parser import DocumentParser
from app.services.storage import StorageService

router = APIRouter(prefix="/api/v3/documents", tags=["Documents"])

def _get_doc_for_user(db: DBSession, document_id: str, current_user: User) -> Document:
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
        
    if current_user.global_role != "super_admin":
        user_org_ids = [m.org_id for m in current_user.org_memberships]
        if doc.org_id not in user_org_ids and doc.uploaded_by != current_user.id:
            raise HTTPException(status_code=404, detail="Document not found") # 404 to prevent enumeration
            
    return doc


@router.post("/upload")
async def upload_document(
    request: Request,
    org_id: str,
    mode: str = "balanced",
    threshold: float = 0.5,
    file: UploadFile = File(...), 
    db: DBSession = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    enforce_rate_limit(request, scope="documents_upload", limit=30, window_seconds=60)
    if current_user.global_role != "super_admin":
        user_org_ids = [m.org_id for m in current_user.org_memberships]
        if not user_org_ids:
            from app.api.auth import _ensure_user_default_org
            user_personal_org = _ensure_user_default_org(current_user, db)
            user_org_ids.append(user_personal_org)

        if org_id == "default-org":
            org_id = user_org_ids[0]

        if org_id not in user_org_ids:
            raise HTTPException(status_code=403, detail="Not authorized to upload to this organization")
            
    # Read file with stream chunk size limiting (25MB default)
    chunks = []
    total_bytes = 0
    chunk_size = 1024 * 1024  # 1MB chunks
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > settings.MAX_UPLOAD_SIZE_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds maximum upload limit of {settings.MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)}MB"
            )
        chunks.append(chunk)
    file_bytes = b"".join(chunks)

    ext = (file.filename or "").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else ""
    if ext == "pdf" and not file_bytes.lstrip().startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Invalid PDF file signature")
    if ext == "png" and not file_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(status_code=400, detail="Invalid PNG file signature")
    if ext in ("jpg", "jpeg") and not file_bytes.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=400, detail="Invalid JPEG file signature")
    if ext == "docx" and not file_bytes.startswith(b"PK"):
        raise HTTPException(status_code=400, detail="Invalid DOCX file signature")

    # Process through Phase 2 Canonical Engine (VALIDATE BEFORE PERSISTENCE)
    canonical_doc = DocumentParser.parse(file_bytes, file.filename)
    
    safe_threshold = max(0.0, min(1.0, float(threshold)))
    safe_mode = mode if mode in ("balanced", "high_recall", "high_precision") else "balanced"

    # Process through Phase 4 Detection Engine
    from app.services.detection_engine import DetectionEngine
    raw_entities = DetectionEngine.run_detection(canonical_doc, threshold=safe_threshold)
    
    # Process through Phase 5 Decision Engine
    from app.services.decision_engine import DecisionEngine
    entities = DecisionEngine.apply_policies(raw_entities, policy_config={"mode": safe_mode})
    
    # Save file using Phase 9 Cloud Storage Abstraction (only after successful validation)
    storage_key = StorageService.save_document(file_bytes, file.filename, directory="uploads")
    
    try:
        # Save to database
        db_doc = Document(
            id=str(uuid.uuid4()),
            org_id=org_id,
            uploaded_by=current_user.id,
            filename=file.filename,
            file_type=file.content_type,
            storage_key=storage_key,
            status=JobStatus.COMPLETED,
            safety_status=SafetyStatus.UNVERIFIED,
            canonical_representation=canonical_doc.model_dump(),
            detected_entities=[e.model_dump() for e in entities]
        )
        
        db.add(db_doc)
        db.commit()
        db.refresh(db_doc)
    except Exception:
        StorageService.delete_document(storage_key)
        raise
    
    return {
        "message": "Document parsed successfully",
        "document_id": db_doc.id,
        "metadata": canonical_doc.metadata,
        "page_count": canonical_doc.page_count
    }

@router.get("/{document_id}/canonical")
def get_canonical_document(
    document_id: str,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    doc = _get_doc_for_user(db, document_id, current_user)
        
    return doc.canonical_representation
@router.get("/{document_id}/entities")
def get_detected_entities(
    document_id: str,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    doc = _get_doc_for_user(db, document_id, current_user)
        
    return {"entities": doc.detected_entities or []}
from fastapi.responses import StreamingResponse
from app.schemas.document import RedactionEntity
import io

@router.post("/{document_id}/redact")
async def redact_document(
    document_id: str,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    import time
    t0 = time.monotonic()
    doc = _get_doc_for_user(db, document_id, current_user)
        
    if not doc.storage_key:
        raise HTTPException(status_code=400, detail="Document file not found on server")
        
    try:
        with open(doc.storage_key, "rb") as f:
            file_bytes = f.read()
    except Exception:
        raise HTTPException(status_code=500, detail="Could not read original file")
        
    # Reconstruct RedactionEntity objects from the DB JSON
    entities = []
    if doc.detected_entities:
        for ent_data in doc.detected_entities:
            entities.append(RedactionEntity(**ent_data))
            
    from app.services.redaction_engine import SecureRedactionEngine
    from app.services.verification_engine import VerificationEngine
    
    redacted_bytes = SecureRedactionEngine.redact_document(file_bytes, doc.filename, entities)
    
    # Phase 7: Verification Engine (Zero-Trust)
    # Ensure no sensitive data leaked into the redacted bytes
    VerificationEngine.verify_redacted_file(redacted_bytes, f"redacted_{doc.filename}", entities)

    try:
        from feature18_webhooks import fire_webhook
        accepted = [e for e in entities if e.status == "accepted"]
        by_type = {}
        for e in accepted:
            by_type[e.entity_type] = by_type.get(e.entity_type, 0) + 1
        await fire_webhook(
            api_key_id=None,
            user_id=str(current_user.id),
            job_id=str(doc.id),
            entity_count=len(accepted),
            processing_ms=int((time.monotonic() - t0) * 1000),
            entities_by_type=by_type,
            document_type=doc.file_type or "unknown",
            event="redaction.complete",
        )
    except Exception:
        pass
    
    # Return as downloadable file
    base, _, ext = doc.filename.rpartition(".")
    out_name = f"{base}_ciphera_redacted.{ext}" if base else f"{doc.filename}_ciphera_redacted"
    return StreamingResponse(
        io.BytesIO(redacted_bytes),
        media_type=doc.file_type or "application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{out_name}"',
            "X-Ciphera-Verified": "true",
        }
    )
from typing import List

@router.put("/{document_id}/entities")
def update_detected_entities(
    document_id: str,
    updated_entities: List[RedactionEntity],
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    doc = _get_doc_for_user(db, document_id, current_user)
        
    # Replace the stored entities with the updated list from human review
    doc.detected_entities = [e.model_dump() for e in updated_entities]
    db.commit()
    
    return {"message": "Entities updated successfully", "entity_count": len(updated_entities)}
from app.models.document import RedactionJob, JobStatus
from app.tasks.redaction_tasks import process_redaction

@router.post("/{document_id}/redact/async")
def redact_document_async(
    document_id: str,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    doc = _get_doc_for_user(db, document_id, current_user)
        
    # Create job record
    job = RedactionJob(
        id=str(uuid.uuid4()),
        document_id=doc.id,
        status=JobStatus.QUEUED
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    
    # Enqueue celery task
    process_redaction.delay(job.id)
    
    return {"message": "Redaction job queued", "job_id": job.id}

@router.get("/redact/jobs/{job_id}")
def get_redaction_job_status(
    job_id: str,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    job = db.query(RedactionJob).filter(RedactionJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    _get_doc_for_user(db, job.document_id, current_user) # enforce IDOR protection
        
    has_artifact = bool(job.status == JobStatus.COMPLETED and bool(job.result_storage_key))
    return {
        "job_id": job.id,
        "status": job.status,
        "error_message": job.error_message,
        "has_artifact": has_artifact
    }

from fastapi.responses import Response, RedirectResponse
import os
import io

@router.get("/redact/jobs/{job_id}/download")
def download_redacted_job(
    job_id: str,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    job = db.query(RedactionJob).filter(RedactionJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    _get_doc_for_user(db, job.document_id, current_user) # enforce IDOR protection
        
    if job.status == JobStatus.REVIEW_REQUIRED:
        raise HTTPException(status_code=422, detail="Document requires manual review before it can be downloaded")

    if job.status != JobStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Job not completed")
        
    storage_key = job.result_storage_key
    if not storage_key:
        raise HTTPException(status_code=404, detail="Artifact not found for this completed job")

    clean_key = os.path.normpath(storage_key).replace("\\", "/")
    if clean_key.startswith("..") or not clean_key.startswith("redacted/"):
        raise HTTPException(status_code=403, detail="Unauthorized artifact access")

    if job.document and job.document.safety_status != SafetyStatus.VERIFIED:
        raise HTTPException(status_code=403, detail="Document safety verification not cleared for release")
        
    from app.core.config import settings
    if settings.STORAGE_BACKEND == "s3":
        # Redirect to presigned S3 URL
        presigned_url = StorageService.generate_presigned_url(storage_key)
        return RedirectResponse(url=presigned_url)
    else:
        # Local fallback: enforce race-resistant canonical filesystem containment
        import stat
        base_dir = os.path.realpath(settings.LOCAL_STORAGE_DIR)
        redacted_dir = os.path.realpath(os.path.join(base_dir, "redacted"))
        target_path = os.path.join(base_dir, storage_key)
        
        # Open file descriptor securely
        open_flags = os.O_RDONLY
        if hasattr(os, "O_BINARY"):
            open_flags |= os.O_BINARY
        if hasattr(os, "O_NOFOLLOW"):
            open_flags |= os.O_NOFOLLOW
            
        try:
            fd = os.open(target_path, open_flags)
        except OSError:
            raise HTTPException(status_code=404, detail="Redacted document artifact not found")

        try:
            st = os.fstat(fd)
            # Ensure opened candidate is strictly a regular file
            if not stat.S_ISREG(st.st_mode):
                raise HTTPException(status_code=403, detail="Unauthorized artifact access")

            # Platform-specific symlink/reparse-point defense (Windows compatibility where O_NOFOLLOW is absent)
            if hasattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT") and bool(getattr(st, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
                raise HTTPException(status_code=403, detail="Unauthorized artifact access")

            # Verify the canonical path of the opened file resides strictly within redacted_dir
            opened_path = os.path.realpath(target_path)
            if not opened_path.startswith(redacted_dir + os.sep) or opened_path == redacted_dir:
                raise HTTPException(status_code=403, detail="Unauthorized artifact access")

            with os.fdopen(fd, "rb", closefd=False) as f:
                file_bytes = f.read()

            out_name = "ciphera_redacted.pdf"
            if job.document and job.document.filename:
                base, _, ext = job.document.filename.rpartition(".")
                out_name = f"{base}_ciphera_redacted.{ext}" if base else f"{job.document.filename}_ciphera_redacted"
            return Response(
                content=file_bytes,
                media_type="application/pdf",
                headers={
                    "Content-Disposition": f'attachment; filename="{out_name}"',
                    "X-Ciphera-Verified": "true",
                }
            )
        finally:
            try:
                os.close(fd)
            except OSError:
                pass
