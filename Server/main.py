import time
import uuid
from collections.abc import Awaitable, Callable

import anyio.to_thread
import socketio as _socketio
import structlog
import uvicorn
from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy.sql import text

from app.broadcastEndpoints import broadcast_router
from app.common.socket_manager import redis_is_reachable, sio
from app.competition_management.competition_management import (
    competition_management_router,
)
from app.competition_management.pdfEndpoints import pdf_router
from app.config import settings
from app.crud.athlete import athlete_router
from app.crud.athleteheat import athleteheat_router
from app.crud.availablebonuses import availablebonuses_router
from app.crud.availablemoves import availablemoves_router
from app.crud.competition import competition_router
from app.crud.event import event_router
from app.crud.heat import heat_router
from app.crud.phase import phase_router
from app.crud.run_status import run_status_router
from app.crud.scoresheet import scoresheet_router as scoresheet_crud_router
from app.scoresheetEndpoints import scoresheet_router
from app.scoring.customScoringEndpoints import scoring_router
from custom_logging import setup_logging
from db.client import get_transaction_session

frontend_url = f"http://localhost:{settings.port}"
request_origins = [frontend_url]


setup_logging(
    json_logs=settings.log_json_format, log_level=settings.log_level, log_name="server"
)

access_logger = structlog.stdlib.get_logger("api.access")


app = FastAPI()
[
    app.include_router(i)
    for i in [
        competition_management_router,
        scoring_router,
        scoresheet_router,
        pdf_router,
        broadcast_router,
        competition_router,
        event_router,
        phase_router,
        heat_router,
        athlete_router,
        scoresheet_crud_router,
        availablemoves_router,
        availablebonuses_router,
        athleteheat_router,
        run_status_router,
    ]
]


@app.exception_handler(Exception)
async def validation_exception_handler(
    request: Request, exc: Exception
) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={
            "message": (
                f"Failed method {request.method} at URL {request.url}."
                f" Exception message is {exc!r}."
            )
        },
    )


@app.middleware("http")
async def logging_middleware(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    structlog.contextvars.clear_contextvars()
    # These context vars will be added to all log entries emitted during the request
    request_id = str(uuid.uuid4())
    structlog.contextvars.bind_contextvars(request_id=request_id)

    start_time = time.perf_counter_ns()
    # If the call_next raises an error, we still want to return our own 500 response,
    # so we can add headers to it (process time, request ID...)
    response = Response(status_code=500)
    try:
        response = await call_next(request)
    except Exception:
        structlog.stdlib.get_logger("api.error").exception("Uncaught exception")
        # Keep the pre-built 500 response so the logging and timing headers
        # below still get attached before it is returned to the client.
    finally:
        process_time = time.perf_counter_ns() - start_time
        status_code = response.status_code
        url = request.base_url
        client_host = request.client.host
        client_port = request.client.port
        http_method = request.method
        http_version = request.scope["http_version"]
        # Recreate the Uvicorn access log format, but add all parameters as structured information
        msg = f"""{client_host}:{client_port} - "{http_method} {url} HTTP/{http_version}" {status_code}"""
        access_logger.info(
            msg,
            http={
                "url": str(request.url),
                "status_code": status_code,
                "method": http_method,
                "version": http_version,
                "duration": process_time,
            },
            network={"client": {"ip": client_host, "port": client_port}},
        )
        response.headers["X-Process-Time"] = str(process_time / 10**9)
    return response


@app.get("/")
async def root() -> dict[str, str]:
    return {"message": "Go to /docs to see the swagger documentation"}


def _check_database(db: Session) -> str:
    """The DB portion of /health: "healthy", "unknown", or "unhealthy"."""
    try:
        result = db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return "unhealthy"
    return "healthy" if result.scalar() == 1 else "unknown"


@app.get("/livez", tags=["health"])
async def liveness_check() -> dict[str, str]:
    """Answers whenever this worker's event loop runs, without touching the DB or Redis.

    The container healthcheck uses this so that restarting the server only
    happens for faults a restart can fix; /health reports its dependencies.
    """
    return {"status": "alive"}


@app.get("/health", tags=["health"])
async def health_check(db: Session = Depends(get_transaction_session)) -> JSONResponse:
    db_status = await anyio.to_thread.run_sync(_check_database, db)
    if db_status != "healthy":
        return JSONResponse(status_code=503, content={"status": db_status})
    if not await redis_is_reachable():
        return JSONResponse(status_code=503, content={"status": "unhealthy"})
    return JSONResponse(status_code=200, content={"status": "healthy"})


app.add_middleware(
    CORSMiddleware,
    allow_origins=request_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

socket_app = _socketio.ASGIApp(sio, other_asgi_app=app)


async def run_server() -> None:
    config = uvicorn.Config(socket_app, host="0.0.0.0", port=8000, log_config=None)
    server = uvicorn.Server(config)
    await server.serve()
