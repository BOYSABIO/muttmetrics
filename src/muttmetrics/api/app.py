"""FastAPI application factory and ASGI entrypoint."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from muttmetrics import __version__
from muttmetrics.api.routes.add_ons import router as add_ons_router
from muttmetrics.api.routes.bookings import router as bookings_router
from muttmetrics.api.routes.breeds import router as breeds_router
from muttmetrics.api.routes.health import router as health_router
from muttmetrics.api.routes.metrics import router as metrics_router
from muttmetrics.api.routes.money import router as money_router
from muttmetrics.api.routes.owners import router as owners_router
from muttmetrics.api.routes.pets import router as pets_router
from muttmetrics.api.routes.photos import router as photos_router
from muttmetrics.api.routes.ping import router as ping_router
from muttmetrics.api.routes.services import router as services_router
from muttmetrics.api.routes.visits import router as visits_router
from muttmetrics.config import get_settings


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Load settings when the server starts — refuse insecure API_KEY (#187)."""
    get_settings()
    yield


def create_app() -> FastAPI:
    """Build and return the API app (used by uvicorn and tests)."""
    app = FastAPI(
        title="MuttMetrics",
        version=__version__,
        description="Duration intelligence API - capture and priors",
        lifespan=lifespan,
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
        """Unexpected crashes → JSON body the SPA can read (not plain text)."""
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error"},
        )

    app.include_router(health_router)
    app.include_router(ping_router)
    app.include_router(visits_router)
    app.include_router(owners_router)
    app.include_router(pets_router)
    app.include_router(photos_router)
    app.include_router(services_router)
    app.include_router(add_ons_router)
    app.include_router(breeds_router)
    app.include_router(metrics_router)
    app.include_router(money_router)
    app.include_router(bookings_router)
    return app


app = create_app()
