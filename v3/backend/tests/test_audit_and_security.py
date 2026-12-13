import os
import sys
import uuid
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.api.auth import create_access_token
from app.core.config import Settings
from app.core.database import Base, get_db
from app.models.document import Document, JobStatus, RedactionJob, SafetyStatus
from app.models.identity import GlobalRole, OrgRole, Organization, OrganizationMember, User
from main import app


@pytest.fixture()
def test_db_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(test_db_session):
    def override_get_db():
        try:
            yield test_db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _seed_user_and_org(db, email: str, org_name: str, role: OrgRole = OrgRole.OWNER):
    user = User(
        id=str(uuid.uuid4()),
        email=email,
        password_hash="hashed",
        full_name=email.split("@")[0],
        is_active=True,
        global_role=GlobalRole.USER,
    )
    org = Organization(
        id=str(uuid.uuid4()),
        name=org_name,
        created_by=user.id,
    )
    member = OrganizationMember(
        org_id=org.id,
        user_id=user.id,
        role=role,
    )
    db.add_all([user, org, member])
    db.commit()
    token = create_access_token(user.id, user.email, org.id, user.global_role.value)
    return user, org, token


def test_audit_endpoints_require_authentication(client):
    assert client.get("/api/v3/audit/stats").status_code == 401
    assert client.get("/api/v3/audit/logs").status_code == 401
    assert client.delete("/api/v3/audit/some-id").status_code == 401


def test_audit_stats_and_logs_reflect_db_records_and_tenant_isolation(client, test_db_session):
    user_a, org_a, token_a = _seed_user_and_org(test_db_session, "alice@corp.test", "Org A")
    _, org_b, token_b = _seed_user_and_org(test_db_session, "bob@corp.test", "Org B")

    doc1 = Document(
        id=str(uuid.uuid4()),
        org_id=org_a.id,
        uploaded_by=user_a.id,
        filename="kyc_march.pdf",
        file_type="application/pdf",
        storage_key="uploads/kyc_march.pdf",
        status=JobStatus.COMPLETED,
        safety_status=SafetyStatus.VERIFIED,
        detected_entities=[
            {"entity_type": "AADHAAR_NUMBER", "text": "4123 5678 9012"},
            {"entity_type": "PAN_NUMBER", "text": "ABCDE1234F"},
        ],
        created_at=datetime.utcnow(),
    )
    job1 = RedactionJob(
        id=str(uuid.uuid4()),
        document_id=doc1.id,
        status=JobStatus.COMPLETED,
        result_storage_key="redacted/kyc_march.pdf",
        created_at=datetime.utcnow(),
    )
    doc2 = Document(
        id=str(uuid.uuid4()),
        org_id=org_a.id,
        uploaded_by=user_a.id,
        filename="blurry_scan.png",
        file_type="image/png",
        storage_key="uploads/blurry_scan.png",
        status=JobStatus.REVIEW_REQUIRED,
        safety_status=SafetyStatus.UNVERIFIED,
        detected_entities=[{"entity_type": "PERSON", "text": "Rishit"}],
        created_at=datetime.utcnow() - timedelta(days=1),
    )
    job2 = RedactionJob(
        id=str(uuid.uuid4()),
        document_id=doc2.id,
        status=JobStatus.REVIEW_REQUIRED,
        created_at=datetime.utcnow() - timedelta(days=1),
    )
    test_db_session.add_all([doc1, job1, doc2, job2])
    test_db_session.commit()

    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    stats_res = client.get("/api/v3/audit/stats?session_id=default", headers=headers_a)
    assert stats_res.status_code == 200
    stats = stats_res.json()
    assert stats["total_documents"] == 2
    assert stats["total_entities"] == 3
    assert stats["pending_reviews"] == 1
    assert stats["success_rate"] == 50.0
    assert len(stats["daily_volume"]) == 7

    logs_res = client.get("/api/v3/audit/logs?limit=10", headers=headers_a)
    assert logs_res.status_code == 200
    logs = logs_res.json()
    assert logs["total"] == 2
    by_name = {item["name"]: item for item in logs["logs"]}
    assert by_name["kyc_march.pdf"]["has_download"] is True
    assert by_name["kyc_march.pdf"]["job_id"] == job1.id
    assert by_name["blurry_scan.png"]["status"] == "Review Required"
    assert by_name["blurry_scan.png"]["has_download"] is False

    # User B must not see User A's records or access Org A
    assert client.get("/api/v3/audit/stats", headers=headers_b).json()["total_documents"] == 0
    assert client.get(f"/api/v3/audit/stats?org_id={org_a.id}", headers=headers_b).status_code == 403
    assert client.delete(f"/api/v3/audit/{doc1.id}", headers=headers_b).status_code == 403

    # User A (owner) can delete their document
    del_res = client.delete(f"/api/v3/audit/{doc1.id}", headers=headers_a)
    assert del_res.status_code == 200
    assert client.get("/api/v3/audit/stats", headers=headers_a).json()["total_documents"] == 1


def test_upload_rejects_spoofed_pdf_magic_bytes(client, test_db_session):
    _, org, token = _seed_user_and_org(test_db_session, "uploader@corp.test", "Upload Org")
    res = client.post(
        f"/api/v3/documents/upload?org_id={org.id}",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("malware.pdf", b"<html><script>alert(1)</script></html>", "application/pdf")},
    )
    assert res.status_code == 400
    assert "Invalid PDF file signature" in res.json()["detail"]


def test_production_secret_validation():
    prod_bad = Settings(ENV="production", SECRET_KEY="super-secret-key-change-me")
    with pytest.raises(RuntimeError):
        prod_bad.validate_production_secrets()

    prod_good = Settings(ENV="production", SECRET_KEY="a" * 40)
    prod_good.validate_production_secrets()
