import os
from fastapi import HTTPException, Request

_REDIS_URL = os.getenv("CELERY_BROKER_URL", "redis://redis:6379/0")
_redis_client = None


def _get_redis():
    global _redis_client
    if _redis_client is None:
        try:
            import redis
            _redis_client = redis.from_url(
                _REDIS_URL,
                socket_connect_timeout=0.5,
                socket_timeout=0.5,
                decode_responses=True,
            )
        except Exception:
            return None
    return _redis_client


def check_redis_health() -> bool:
    client = _get_redis()
    if client is None:
        return False
    try:
        return bool(client.ping())
    except Exception:
        return False


def enforce_rate_limit(request: Request, scope: str, limit: int, window_seconds: int = 60) -> None:
    """Sliding-window fixed-bucket Redis rate limiter; fails open if Redis is unavailable."""
    client = _get_redis()
    if client is None:
        return
    client_ip = request.client.host if request.client else "unknown"
    key = f"rl:{scope}:{client_ip}"
    try:
        count = client.incr(key)
        if count == 1:
            client.expire(key, window_seconds)
        if count > limit:
            raise HTTPException(
                status_code=429,
                detail=f"Rate limit exceeded for {scope}. Please retry shortly.",
            )
    except HTTPException:
        raise
    except Exception:
        return
