import copy, sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from decimal import Decimal
from models import Invoice
from validate import validate_invoice

BASE = {
    "invoice_type": "tax", "invoice_number": "INV-001", "issue_date": "2026-12-22",
    "currency": "AED",
    "seller": {"name": "Sample Trading LLC", "trn": "100123456700003",
               "trade_licence_number": "123456", "licence_type": "Commercial",
               "licence_issuing_authority": "Dubai DED", "emirate": "Dubai",
               "electronic_address": "02351001234567"},
    "buyer": {"name": "Sample Buyer LLC", "trn": "100987654300003",
              "emirate": "Dubai", "electronic_address": "02351009876543"},
    "lines": [{"description": "Consulting", "quantity": "2", "unit_price": "500",
               "unit_of_measure": "HUR", "tax_category": "S", "vat_rate_percent": "5",
               "line_vat_aed": "50", "line_total_aed": "1050"}],
    "total_excl_vat": "1000", "total_vat": "50", "total_incl_vat": "1050",
}

def make(mut=None):
    d = copy.deepcopy(BASE)
    if mut: mut(d)
    return Invoice(**d)

def test_valid_tax_invoice_passes():
    assert validate_invoice(make()) == []

def test_missing_buyer_trn_fails():
    errs = validate_invoice(make(lambda d: d["buyer"].update(trn=None)))
    assert "missing_mandatory_field:buyer.trn" in errs

def test_totals_mismatch_fails():
    errs = validate_invoice(make(lambda d: d.update(total_incl_vat="9999")))
    assert any(e.startswith("totals_mismatch") for e in errs)

def test_foreign_currency_without_aed_totals_fails():
    def mut(d):
        d["currency"] = "USD"
        d["lines"][0]["line_vat_aed"] = None
        d["lines"][0]["line_total_aed"] = None
    assert any("missing_aed_line_totals" in e for e in validate_invoice(make(mut)))

def test_commercial_invoice_passes_without_tax_fields():
    def mut(d):
        d["invoice_type"] = "commercial"
        d["seller"]["trn"] = None; d["buyer"]["trn"] = None
        d["buyer"]["electronic_address"] = "02351009876543"
        d["lines"][0]["tax_category"] = None
    errs = validate_invoice(make(mut))
    assert not any("trn" in e or "tax_category" in e for e in errs)
