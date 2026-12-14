"""
Ciphera V3.4 — main.py
Adds: Google OAuth (feature17)
"""

from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        if request.url.path in ("/docs", "/docs/oauth2-redirect", "/redoc"):
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; "
                "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
                "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
                "img-src 'self' data: https://fastapi.tiangolo.com"
            )
        else:
            response.headers["Content-Security-Policy"] = "default-src 'self'"
        return response
from dotenv import load_dotenv

load_dotenv()

from feature1_pipeline_upgrade import (
    DetectionPipeline, AnalyzeRequest, AnalyzeResponse, EntityResponse
)
import feature1_pipeline_upgrade as f1

from feature2_pdf_multipage     import router as pdf_router,      set_pipeline as pdf_set_pipeline
from feature6_image_redaction   import router as image_router
from feature7_ml_scoring        import router as scoring_router
from feature8_api_keys          import api_router, public_router
from feature9_synthetic         import router as synthetic_router
from feature11_doc_classifier   import router as classifier_router
from feature12_hindi_support    import router as hindi_router
from feature13_ocr_hindi        import router as ocr_hindi_router
from feature14_audit_report     import router as report_router
from app.api.auth                 import router as auth_router
from app.api.org                  import router as org_router
from app.api.documents            import router as doc_router
from app.api.audit                import router as audit_router
from app.core.config              import settings
from app.core.database            import engine
from sqlalchemy                   import text
from feature17_social_auth      import router as social_router     
from feature18_webhooks         import router as webhook_router, fire_webhook

pipeline: Optional[DetectionPipeline] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global pipeline
    settings.validate_production_secrets()
    pipeline = DetectionPipeline(use_transformer=True)
    pdf_set_pipeline(pipeline)
    f1.pipeline = pipeline
    yield


_is_prod = settings.ENV.lower() == "production"
app = FastAPI(
    title="Ciphera API",
    version="1.0.0",
    docs_url=None if _is_prod else "/docs",
    redoc_url=None if _is_prod else "/redoc",
    lifespan=lifespan,
)

import os
 
_raw_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8000,http://127.0.0.1:8000,http://10.0.2.2:3000,http://10.0.2.2:8000,capacitor://localhost"
)
ALLOWED_ORIGINS = [o.strip() for o in _raw_origins.split(",") if o.strip()]

# Support mobile emulators (10.0.2.2 is Android host loopback), local devices, and capacitor/hybrid mobile wrappers
ALLOW_ORIGIN_REGEX = os.getenv(
    "CORS_ORIGIN_REGEX",
    r"^https?://(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?$|^capacitor://localhost$"
)

app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=ALLOW_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["X-Ciphera-Report-ID", "X-Ciphera-Content-Hash"],
)

app.include_router(auth_router)
app.include_router(social_router)       # NEW — mount before org so /auth prefix works
app.include_router(org_router)
app.include_router(doc_router)
app.include_router(pdf_router)
app.include_router(image_router)
app.include_router(scoring_router)
app.include_router(api_router)
app.include_router(public_router)
app.include_router(synthetic_router)
app.include_router(audit_router)
app.include_router(classifier_router)
app.include_router(hindi_router)
app.include_router(ocr_hindi_router)
app.include_router(report_router)
app.include_router(webhook_router)


@app.post("/api/v3/analyze", response_model=AnalyzeResponse)
async def analyze(request: AnalyzeRequest):
    if pipeline is None:
        raise HTTPException(503, "Pipeline not ready")
    entities = pipeline.run(
        request.text, request.threshold,
        request.enabled_stages, request.clean_ocr,
    )
    dicts = [e.to_dict() for e in entities]
    if not request.include_context:
        for d in dicts: d["context"] = ""
    type_counts:   dict[str, int] = {}
    source_counts: dict[str, int] = {}
    for e in entities:
        type_counts[e.entity_type]    = type_counts.get(e.entity_type, 0) + 1
        source_counts[e.source.value] = source_counts.get(e.source.value, 0) + 1
    return AnalyzeResponse(
        entity_count=len(entities),
        entities=[EntityResponse(**d) for d in dicts],
        stats={"by_type": type_counts, "by_source": source_counts, "text_length": len(request.text)},
    )


@app.get("/api/v3/health")
async def health():
    from app.core.rate_limit import check_redis_health
    db_ok = False
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False
    redis_ok = check_redis_health()

    status = "ok" if (pipeline and db_ok) else ("loading" if db_ok else "degraded")
    return {
        "status": status,
        "version": settings.VERSION,
        "dependencies": {
            "database": db_ok,
            "redis": redis_ok,
            "pipeline": bool(pipeline),
        },
        "features": {
            "auth": True,
            "google_oauth": True,
            "organisations": True,
            "rbac": True,
            "english_pipeline": bool(pipeline),
            "signed_audit_report": True,
            "api_key_auth": True,
        },
    }


@app.get("/api/v3/entities")
async def list_entity_types():
    return {"entity_types": [
        "PERSON","EMAIL_ADDRESS","PHONE_NUMBER","AADHAAR_NUMBER","PAN_NUMBER",
        "GST_NUMBER","IFSC_CODE","VOTER_ID","IN_PASSPORT","IN_VEHICLE_REG",
        "CREDIT_CARD","DATE_TIME","DATE_OF_BIRTH","LOCATION","ORGANIZATION",
        "URL","IP_ADDRESS","UPI_ID","BANK_ACCOUNT","DRIVING_LICENCE","PIN_CODE",
    ]}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)