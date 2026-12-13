from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import desc
from sqlalchemy.orm import Session as DBSession

from app.api.auth import get_current_user
from app.core.database import get_db
from app.models.document import Document, JobStatus, RedactionJob, SafetyStatus
from app.models.identity import OrgRole, OrganizationMember, User
from app.services.storage import StorageService

router = APIRouter(prefix="/api/v3/audit", tags=["Audit"])


class EntityBreakdownItem(BaseModel):
    type: str
    count: int


class DailyVolumeItem(BaseModel):
    day: str
    date: str
    count: int
    documents: int


class AuditStatsResponse(BaseModel):
    total_documents: int
    total_entities: int
    success_rate: float
    pending_reviews: int
    failed_count: int
    top_entity_type: str
    entity_breakdown: List[EntityBreakdownItem]
    daily_volume: List[DailyVolumeItem]


class AuditLogItem(BaseModel):
    id: str
    job_id: Optional[str] = None
    org_id: str
    name: str
    file_type: Optional[str] = None
    created_at: str
    status: str
    raw_status: str
    safety_status: str
    entities_discovered: int
    rules_applied: List[str]
    has_download: bool


class AuditLogsResponse(BaseModel):
    logs: List[AuditLogItem]
    total: int
    limit: int
    offset: int


def _resolve_org_ids(db: DBSession, current_user: User, org_id: Optional[str]) -> List[str]:
    memberships = (
        db.query(OrganizationMember)
        .filter(OrganizationMember.user_id == current_user.id)
        .all()
    )
    user_org_ids = [m.org_id for m in memberships]

    if org_id and org_id not in ("default", "default-org"):
        if current_user.global_role.value != "super_admin" and org_id not in user_org_ids:
            raise HTTPException(status_code=403, detail="Not authorized to access this organization")
        return [org_id]

    return user_org_ids


def _format_status(doc: Document, latest_job: Optional[RedactionJob]) -> tuple[str, str]:
    effective = latest_job.status if latest_job else doc.status
    if effective == JobStatus.REVIEW_REQUIRED:
        return "Review Required", effective.value
    if effective == JobStatus.FAILED or doc.safety_status == SafetyStatus.VERIFICATION_FAILED:
        return "Failed", JobStatus.FAILED.value
    if effective == JobStatus.COMPLETED:
        return "Completed", effective.value
    if effective in (JobStatus.PROCESSING, JobStatus.VERIFYING):
        return "Processing", effective.value
    return "Queued", effective.value


def _latest_jobs_map(db: DBSession, doc_ids: List[str]) -> Dict[str, RedactionJob]:
    if not doc_ids:
        return {}
    jobs = (
        db.query(RedactionJob)
        .filter(RedactionJob.document_id.in_(doc_ids))
        .order_by(desc(RedactionJob.created_at))
        .all()
    )
    latest: Dict[str, RedactionJob] = {}
    for job in jobs:
        if job.document_id not in latest:
            latest[job.document_id] = job
    return latest


@router.get("/stats", response_model=AuditStatsResponse)
def get_stats(
    org_id: Optional[str] = Query(None),
    session_id: Optional[str] = Query(None),  # Kept for backward client query compatibility
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    del session_id
    target_org_ids = _resolve_org_ids(db, current_user, org_id)
    if not target_org_ids:
        return AuditStatsResponse(
            total_documents=0,
            total_entities=0,
            success_rate=0.0,
            pending_reviews=0,
            failed_count=0,
            top_entity_type="N/A",
            entity_breakdown=[],
            daily_volume=[],
        )

    docs = (
        db.query(Document)
        .filter(Document.org_id.in_(target_org_ids))
        .order_by(desc(Document.created_at))
        .all()
    )

    if not docs:
        today = datetime.now(timezone.utc).date()
        empty_days = [
            DailyVolumeItem(
                day=(today - timedelta(days=offset)).strftime("%a"),
                date=(today - timedelta(days=offset)).isoformat(),
                count=0,
                documents=0,
            )
            for offset in range(6, -1, -1)
        ]
        return AuditStatsResponse(
            total_documents=0,
            total_entities=0,
            success_rate=0.0,
            pending_reviews=0,
            failed_count=0,
            top_entity_type="N/A",
            entity_breakdown=[],
            daily_volume=empty_days,
        )

    latest_jobs = _latest_jobs_map(db, [d.id for d in docs])

    total_docs = len(docs)
    total_entities = 0
    completed_count = 0
    pending_reviews = 0
    failed_count = 0
    type_counts: Dict[str, int] = defaultdict(int)
    day_entities: Dict[str, int] = defaultdict(int)
    day_docs: Dict[str, int] = defaultdict(int)

    for doc in docs:
        entities = doc.detected_entities or []
        ent_count = len(entities)
        total_entities += ent_count

        for ent in entities:
            etype = ent.get("entity_type") or ent.get("type") or "OTHER"
            type_counts[etype] += 1

        _, raw_status = _format_status(doc, latest_jobs.get(doc.id))
        if raw_status == JobStatus.COMPLETED.value:
            completed_count += 1
        elif raw_status == JobStatus.REVIEW_REQUIRED.value:
            pending_reviews += 1
        elif raw_status == JobStatus.FAILED.value:
            failed_count += 1

        if doc.created_at:
            date_key = doc.created_at.date().isoformat()
            day_entities[date_key] += ent_count
            day_docs[date_key] += 1

    success_rate = round((completed_count / total_docs) * 100, 1) if total_docs else 0.0

    breakdown = [
        EntityBreakdownItem(type=k, count=v)
        for k, v in sorted(type_counts.items(), key=lambda item: item[1], reverse=True)[:8]
    ]
    top_type = breakdown[0].type if breakdown else "N/A"

    today = datetime.now(timezone.utc).date()
    daily_volume = []
    for offset in range(6, -1, -1):
        d = today - timedelta(days=offset)
        d_iso = d.isoformat()
        daily_volume.append(
            DailyVolumeItem(
                day=d.strftime("%a"),
                date=d_iso,
                count=day_entities.get(d_iso, 0),
                documents=day_docs.get(d_iso, 0),
            )
        )

    return AuditStatsResponse(
        total_documents=total_docs,
        total_entities=total_entities,
        success_rate=success_rate,
        pending_reviews=pending_reviews,
        failed_count=failed_count,
        top_entity_type=top_type,
        entity_breakdown=breakdown,
        daily_volume=daily_volume,
    )


@router.get("/logs", response_model=AuditLogsResponse)
def get_logs(
    org_id: Optional[str] = Query(None),
    session_id: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    del session_id
    target_org_ids = _resolve_org_ids(db, current_user, org_id)
    if not target_org_ids:
        return AuditLogsResponse(logs=[], total=0, limit=limit, offset=offset)

    query = db.query(Document).filter(Document.org_id.in_(target_org_ids))
    if search and search.strip():
        query = query.filter(Document.filename.ilike(f"%{search.strip()}%"))

    all_docs = query.order_by(desc(Document.created_at)).all()
    latest_jobs = _latest_jobs_map(db, [d.id for d in all_docs])

    filtered_items: List[AuditLogItem] = []
    status_filter = status.strip().lower() if status and status.strip() else None

    for doc in all_docs:
        latest_job = latest_jobs.get(doc.id)
        display_status, raw_status = _format_status(doc, latest_job)
        if status_filter and status_filter not in (display_status.lower(), raw_status.lower()):
            continue

        entities = doc.detected_entities or []
        rules_applied = sorted(
            {ent.get("entity_type") or ent.get("type") or "OTHER" for ent in entities}
        )
        has_download = bool(
            latest_job
            and latest_job.status == JobStatus.COMPLETED
            and latest_job.result_storage_key
            and doc.safety_status == SafetyStatus.VERIFIED
        )

        filtered_items.append(
            AuditLogItem(
                id=doc.id,
                job_id=latest_job.id if latest_job else None,
                org_id=doc.org_id,
                name=doc.filename,
                file_type=doc.file_type,
                created_at=(doc.created_at or datetime.utcnow()).replace(tzinfo=timezone.utc).isoformat(),
                status=display_status,
                raw_status=raw_status,
                safety_status=doc.safety_status.value if doc.safety_status else SafetyStatus.UNVERIFIED.value,
                entities_discovered=len(entities),
                rules_applied=rules_applied,
                has_download=has_download,
            )
        )

    total = len(filtered_items)
    page_items = filtered_items[offset : offset + limit]
    return AuditLogsResponse(logs=page_items, total=total, limit=limit, offset=offset)


@router.get("/metrics")
def get_metrics(
    org_id: Optional[str] = Query(None),
    session_id: Optional[str] = Query(None),
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stats = get_stats(org_id=org_id, session_id=session_id, db=db, current_user=current_user)
    return {
        "total_documents_secured": stats.total_documents,
        "total_entities_masked": stats.total_entities,
        "pending_reviews": stats.pending_reviews,
    }


@router.delete("/{document_id}")
def delete_document_audit(
    document_id: str,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if current_user.global_role.value != "super_admin":
        membership = (
            db.query(OrganizationMember)
            .filter(
                OrganizationMember.org_id == doc.org_id,
                OrganizationMember.user_id == current_user.id,
            )
            .first()
        )
        if not membership or (
            membership.role not in (OrgRole.OWNER, OrgRole.ADMIN)
            and doc.uploaded_by != current_user.id
        ):
            raise HTTPException(status_code=403, detail="Insufficient permissions to delete document")

    jobs = db.query(RedactionJob).filter(RedactionJob.document_id == doc.id).all()
    keys_to_delete = [doc.storage_key] + [j.result_storage_key for j in jobs]

    db.delete(doc)
    db.commit()

    for key in keys_to_delete:
        if key:
            try:
                StorageService.delete_document(key)
            except Exception:
                pass

    return {"ok": True, "deleted": document_id}
