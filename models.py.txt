from decimal import Decimal
from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field

class InvoiceType(str, Enum):
    tax = "tax"            # 51 mandatory fields (MoF v1.1)
    commercial = "commercial"  # 49 mandatory fields

class Seller(BaseModel):
    name: str
    trn: Optional[str] = None
    trade_licence_number: Optional[str] = None
    licence_type: Optional[str] = None
    licence_issuing_authority: Optional[str] = None
    emirate: Optional[str] = None
    electronic_address: Optional[str] = None  # 0235 + first 10 digits of TRN

class Buyer(BaseModel):
    name: str
    trn: Optional[str] = None
    emirate: Optional[str] = None
    electronic_address: Optional[str] = None

class InvoiceLine(BaseModel):
    description: str
    quantity: Decimal
    unit_price: Decimal
    unit_of_measure: Optional[str] = None
    tax_category: Optional[str] = None
    vat_rate_percent: Optional[Decimal] = None
    line_vat_aed: Optional[Decimal] = None
    line_total_aed: Optional[Decimal] = None

class Invoice(BaseModel):
    invoice_type: InvoiceType = InvoiceType.tax
    invoice_number: str
    issue_date: str
    currency: str = "AED"
    seller: Seller
    buyer: Buyer
    lines: list[InvoiceLine] = Field(min_length=1)
    total_excl_vat: Decimal
    total_vat: Decimal
    total_incl_vat: Decimal
    # Transaction flags as 1/0 (MoF): free_zone, deemed_supply, margin_scheme,
    # summary, continuous_supply, disclosed_agent, e_commerce, exports
    transaction_flags: dict[str, int] = {}
