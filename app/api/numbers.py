
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.schemas.numbers import (
    ReportRequest,
    ReportResponse,
    NumberLookupResponse,
)
from app.services import number_service

router = APIRouter(
    prefix="/api/numbers",
    tags=["Numbers"]
)


@router.post(
    "/report",
    response_model=ReportResponse,
    status_code=201
)
def report_number(
    payload: ReportRequest,
    db: Session = Depends(get_db)
):
    return number_service.report_number(
        db=db,
        raw_phone=payload.phone_number,
        category=payload.category,
        description=payload.description
    )


@router.get(
    "/{phone_number}",
    response_model=NumberLookupResponse
)
def lookup_number(
    phone_number: str,
    db: Session = Depends(get_db)
):
    return number_service.lookup_number(
        db=db,
        raw_phone=phone_number
    )
