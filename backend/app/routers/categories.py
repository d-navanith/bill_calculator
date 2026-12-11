from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..services.category_service import create_category, delete_category, list_categories

router = APIRouter(prefix="/api/categories", tags=["Categories"])


class CategoryCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    color: str = Field(default="sky", max_length=30)


class CategoryResponse(BaseModel):
    id: int
    name: str
    color: str
    is_default: bool

    model_config = ConfigDict(from_attributes=True)


@router.get("", response_model=list[CategoryResponse])
def get_categories(db: Session = Depends(get_db)):
    return list_categories(db)


@router.post("", response_model=CategoryResponse, status_code=201)
def add_category(payload: CategoryCreate, db: Session = Depends(get_db)):
    return create_category(db, payload.name, payload.color)


@router.delete("/{category_id}")
def remove_category(category_id: int, db: Session = Depends(get_db)):
    ok = delete_category(db, category_id)
    if not ok:
        raise HTTPException(
            status_code=400,
            detail="Category not found or cannot delete a built-in default category.",
        )
    return {"deleted": True, "id": category_id}
