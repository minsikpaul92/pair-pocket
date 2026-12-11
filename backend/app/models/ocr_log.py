from datetime import datetime
from pydantic import BaseModel, Field

class OCRLogBase(BaseModel):
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    file_name: str
    model_used: str | None = None
    parsed_data: dict | list | None = None
    feedback: str | None = None  # "thumbs_up", "thumbs_down", or None
    status: str = "success"  # "success" or "failed"
    error_message: str | None = None

class OCRLogOut(BaseModel):
    id: str
    owner_id: str
    timestamp: datetime
    file_name: str
    # Whether an AI model ran. The model name is not sent to the app.
    ai_used: bool = False
    parsed_data: dict | list | None = None
    feedback: str | None = None
    status: str = "success"
    error_message: str | None = None
    # network | hourLimit | dayLimit | other, for failed scans.
    error_code: str | None = None
    # True when the entry saved from this scan has since been deleted.
    deleted: bool = False
    # The transaction saved from this scan, if it still exists.
    transaction_id: str | None = None

class FeedbackUpdateBody(BaseModel):
    feedback: str | None = None  # "thumbs_up" or "thumbs_down" or None

class LinkTransactionBody(BaseModel):
    transaction_id: str
