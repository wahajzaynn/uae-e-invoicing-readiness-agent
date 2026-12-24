"""Named-error validation. No silent fixes: every problem is reported by name."""
from decimal import Decimal
from models import Invoice, InvoiceType

TOL = Decimal("0.01")

def _trn_ok(trn: str) -> bool:
    return trn.isdigit() and len(trn) == 15

def validate_invoice(inv: Invoice) -> list[str]:
    errors: list[str] = []
    tax = inv.invoice_type == InvoiceType.tax

    if tax:
        if not inv.seller.trn:
            errors.append("missing_mandatory_field:seller.trn")
        elif not _trn_ok(inv.seller.trn):
            errors.append("bad_trn_format:seller.trn")
        if not inv.buyer.trn:
            errors.append("missing_mandatory_field:buyer.trn")
        elif not _trn_ok(inv.buyer.trn):
            errors.append("bad_trn_format:buyer.trn")
        for f in ("trade_licence_number", "licence_type", "licence_issuing_authority", "emirate"):
            if not getattr(inv.seller, f):
                errors.append(f"missing_mandatory_field:seller.{f}")

    if not inv.buyer.electronic_address:
        errors.append("missing_buyer_electronic_address")
    elif inv.buyer.trn and inv.buyer.electronic_address != "0235" + inv.buyer.trn[:10]:
        errors.append("buyer_electronic_address_mismatch")

    lines_total = sum((l.quantity * l.unit_price for l in inv.lines), Decimal("0"))
    if abs(lines_total - inv.total_excl_vat) > TOL:
        errors.append("totals_mismatch:lines_vs_total_excl_vat")
    if abs(inv.total_excl_vat + inv.total_vat - inv.total_incl_vat) > TOL:
        errors.append("totals_mismatch:excl_plus_vat_vs_incl")

    for i, line in enumerate(inv.lines):
        if tax and not line.tax_category:
            errors.append(f"missing_mandatory_field:lines[{i}].tax_category")
        if not line.unit_of_measure:
            errors.append(f"missing_mandatory_field:lines[{i}].unit_of_measure")
        if inv.currency != "AED" and (line.line_vat_aed is None or line.line_total_aed is None):
            errors.append(f"missing_aed_line_totals:lines[{i}]")
    return errors
