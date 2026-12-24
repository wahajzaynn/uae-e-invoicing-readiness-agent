"""Intake/extraction: turn uploaded CSV rows into Invoice models.

CSV format: one row per invoice line; invoice/seller/buyer fields repeat on
each row and rows are grouped by invoice_number. Required columns:
invoice_number, issue_date, currency, seller_name, seller_trn,
seller_trade_licence_number, seller_licence_type,
seller_licence_issuing_authority, seller_emirate, seller_electronic_address,
buyer_name, buyer_trn, buyer_emirate, buyer_electronic_address,
description, quantity, unit_price, unit_of_measure, tax_category,
vat_rate_percent, total_excl_vat, total_vat, total_incl_vat
Optional: invoice_type (tax|commercial), line_vat_aed, line_total_aed.
Empty cells become None. No silent fixes: bad rows raise with the row number.
"""
import csv
import io

from models import Invoice


def _clean(value):
    value = (value or "").strip()
    return value or None


def invoices_from_csv(text: str) -> list[Invoice]:
    reader = csv.DictReader(io.StringIO(text))
    if reader.fieldnames is None:
        raise ValueError("csv_missing_header")
    grouped: dict[str, dict] = {}
    for row_no, row in enumerate(reader, start=2):
        number = _clean(row.get("invoice_number"))
        if not number:
            raise ValueError(f"csv_row_{row_no}:missing_invoice_number")
        inv = grouped.get(number)
        if inv is None:
            inv = {
                "invoice_type": _clean(row.get("invoice_type")) or "tax",
                "invoice_number": number,
                "issue_date": _clean(row.get("issue_date")),
                "currency": _clean(row.get("currency")) or "AED",
                "seller": {
                    "name": _clean(row.get("seller_name")),
                    "trn": _clean(row.get("seller_trn")),
                    "trade_licence_number": _clean(row.get("seller_trade_licence_number")),
                    "licence_type": _clean(row.get("seller_licence_type")),
                    "licence_issuing_authority": _clean(row.get("seller_licence_issuing_authority")),
                    "emirate": _clean(row.get("seller_emirate")),
                    "electronic_address": _clean(row.get("seller_electronic_address")),
                },
                "buyer": {
                    "name": _clean(row.get("buyer_name")),
                    "trn": _clean(row.get("buyer_trn")),
                    "emirate": _clean(row.get("buyer_emirate")),
                    "electronic_address": _clean(row.get("buyer_electronic_address")),
                },
                "lines": [],
                "total_excl_vat": _clean(row.get("total_excl_vat")),
                "total_vat": _clean(row.get("total_vat")),
                "total_incl_vat": _clean(row.get("total_incl_vat")),
            }
            grouped[number] = inv
        inv["lines"].append({
            "description": _clean(row.get("description")),
            "quantity": _clean(row.get("quantity")),
            "unit_price": _clean(row.get("unit_price")),
            "unit_of_measure": _clean(row.get("unit_of_measure")),
            "tax_category": _clean(row.get("tax_category")),
            "vat_rate_percent": _clean(row.get("vat_rate_percent")),
            "line_vat_aed": _clean(row.get("line_vat_aed")),
            "line_total_aed": _clean(row.get("line_total_aed")),
        })
    if not grouped:
        raise ValueError("csv_no_invoice_rows")
    return [Invoice(**data) for data in grouped.values()]
