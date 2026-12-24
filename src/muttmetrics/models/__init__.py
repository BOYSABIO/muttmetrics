"""ORM models - import all tables so metadata is complete for Alembic."""

from muttmetrics.models.add_on import AddOn
from muttmetrics.models.booking import Booking, BookingPet
from muttmetrics.models.breed import Breed
from muttmetrics.models.fixed_cost import FixedCost
from muttmetrics.models.ledger import (
    BooksSetting,
    CashCount,
    Document,
    DocumentFile,
    EntryDocument,
    LedgerCategory,
    LedgerEntry,
)
from muttmetrics.models.owner import Owner
from muttmetrics.models.pet import Pet
from muttmetrics.models.pet_change import PetChange
from muttmetrics.models.photo import Photo
from muttmetrics.models.service import Service
from muttmetrics.models.visit import Visit
from muttmetrics.models.visit_add_on import VisitAddOn

__all__ = [
    "AddOn",
    "Booking",
    "BookingPet",
    "BooksSetting",
    "Breed",
    "CashCount",
    "Document",
    "DocumentFile",
    "EntryDocument",
    "FixedCost",
    "LedgerCategory",
    "LedgerEntry",
    "Owner",
    "Pet",
    "PetChange",
    "Photo",
    "Service",
    "Visit",
    "VisitAddOn",
]
