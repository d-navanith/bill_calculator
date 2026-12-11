from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models import Category

DEFAULT_CATEGORIES: list[tuple[str, str]] = [
    ("Water Bill", "sky"),
    ("Electricity Bill", "amber"),
    ("Internet & Telecom", "indigo"),
    ("Mobile Phone Purchase", "violet"),
    ("PC & Laptop Purchase", "blue"),
    ("IT Accessories & Hardware", "cyan"),
    ("Software & Cloud", "teal"),
    ("Office Rent & Maintenance", "emerald"),
    ("Fuel & Transport", "orange"),
    ("Stationery & Office Supplies", "pink"),
    ("Other", "slate"),
]


def seed_default_categories(db: Session) -> None:
    existing = {
        row[0].lower() for row in db.query(Category.name).all()
    }
    added = False
    for name, color in DEFAULT_CATEGORIES:
        if name.lower() not in existing:
            db.add(Category(name=name, color=color, is_default=True))
            added = True
    if added:
        db.commit()


def list_categories(db: Session) -> list[Category]:
    seed_default_categories(db)
    return db.query(Category).order_by(Category.is_default.desc(), Category.name.asc()).all()


def create_category(db: Session, name: str, color: str = "sky") -> Category:
    clean = name.strip()
    existing = db.query(Category).filter(func.lower(Category.name) == clean.lower()).first()
    if existing:
        return existing
    cat = Category(name=clean, color=color or "sky", is_default=False)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


def delete_category(db: Session, category_id: int) -> bool:
    cat = db.query(Category).filter(Category.id == category_id).first()
    if not cat or cat.is_default:
        return False
    db.delete(cat)
    db.commit()
    return True
