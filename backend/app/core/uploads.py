"""Bounded upload reading shared across file-accepting endpoints."""

from fastapi import HTTPException, UploadFile, status

_CHUNK_SIZE = 64 * 1024  # 64 KiB


async def read_capped(file: UploadFile, max_bytes: int) -> bytes:
    """Read an uploaded file up to ``max_bytes`` bytes, or raise HTTP 413.

    Reads at most ``max_bytes + 1`` bytes in bounded chunks so an oversize
    upload cannot exhaust server memory before rejection.
    """
    if max_bytes <= 0:
        raise ValueError("max_bytes must be positive")

    chunks: list[bytes] = []
    remaining = max_bytes + 1
    while remaining > 0:
        chunk = await file.read(min(_CHUNK_SIZE, remaining))
        if not chunk:
            break
        chunks.append(chunk)
        remaining -= len(chunk)

    data = b"".join(chunks)
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="errors.fileTooLarge",
        )
    return data
