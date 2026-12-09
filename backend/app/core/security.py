from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import get_settings
from app.database import get_database
from app.models.user import CURRENT_TERMS_VERSION, UserOut

bearer_scheme = HTTPBearer(auto_error=True)


def create_access_token(subject: str, session_id: str) -> str:
    """Issue an app JWT whose `sub` is the user's Mongo id (as a string).

    `sid` names the sign-in session family that issued it.
    """
    settings = get_settings()
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=settings.access_token_expire_minutes
    )
    payload = {"sub": subject, "sid": session_id, "exp": expire}
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    settings = get_settings()
    try:
        return jwt.decode(
            token, settings.secret_key, algorithms=[settings.jwt_algorithm]
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )


def _decode_token(token: str) -> str:
    payload = decode_access_token(token)
    subject = payload.get("sub")
    if not subject:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload."
        )
    return subject


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncIOMotorDatabase = Depends(get_database),
) -> UserOut:
    from bson import ObjectId
    from bson.errors import InvalidId

    user_id = _decode_token(credentials.credentials)
    try:
        object_id = ObjectId(user_id)
    except InvalidId:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject."
        )

    document = await db["users"].find_one({"_id": object_id})
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found."
        )

    return UserOut(
        id=str(document["_id"]),
        google_id=document["google_id"],
        email=document["email"],
        name=document["name"],
        picture=document.get("picture"),
        shared_group_id=document.get("shared_group_id"),
        terms_accepted=document.get("terms_version") == CURRENT_TERMS_VERSION,
        is_guest=bool(document.get("is_guest")),
    )


async def reject_guest(current_user: UserOut = Depends(get_current_user)) -> None:
    """Guests try the app without reaching anyone: no mail, no AI calls."""
    if current_user.is_guest:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="errors.guestNotAllowed"
        )
