from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.sessions import SessionMiddleware

from app.config import get_settings
from app.database import close_mongo_connection, connect_to_mongo
from app.routers import (
    account_defaults,
    accounts,
    auth,
    bank_import,
    categories,
    email as email_router,
    exchange,
    feedback as feedback_router,
    internal,
    invitations,
    me,
    notifications,
    settings as settings_router,
    staging_login,
    stats,
    subscriptions,
    transactions,
    stocks,
    ai as ai_router,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_to_mongo()
    yield
    await close_mongo_connection()


settings = get_settings()

app = FastAPI(title="PairPocket API", version="0.1.0", lifespan=lifespan)

# Authlib stores the OAuth state/nonce in the session during the login round-trip.
app.add_middleware(SessionMiddleware, secret_key=settings.secret_key)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Retry-After", "Content-Disposition"],
)

app.include_router(accounts.router)
app.include_router(account_defaults.router)
app.include_router(subscriptions.router)
app.include_router(invitations.router)
app.include_router(internal.router)
app.include_router(email_router.router)
app.include_router(feedback_router.router)
app.include_router(auth.router)
app.include_router(me.router)
app.include_router(staging_login.router)
app.include_router(categories.router)
app.include_router(transactions.router)
app.include_router(notifications.router)
app.include_router(stats.router)
app.include_router(settings_router.router)
app.include_router(exchange.router)
app.include_router(stocks.router)
app.include_router(ai_router.router)
app.include_router(bank_import.router)


from app.database import db


@app.get("/", tags=["health"])
@app.get("/health", tags=["health"])
async def health_check() -> dict:
    db_status = "ok"
    if db.database is not None:
        try:
            await db.database.command("ping")
        except Exception as e:
            db_status = f"error: {str(e)}"
    return {"status": "ok", "db": db_status, "service": "PairPocket API"}
