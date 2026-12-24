"""PINT AE / UBL 2.1 XML generation.

IMPORTANT: CustomizationID/ProfileID below are clearly-labelled placeholders.
They MUST be replaced with the exact values from the current MoF PINT AE
specification / the chosen ASP's onboarding pack, and the output validated
against the official MoF/ASP schema, before any production use.
This module prepares ASP-ready output; it does not transmit to the FTA.
"""
from decimal import Decimal
from xml.etree import ElementTree as ET

from models import Invoice
from validate import validate_invoice

NS = {
    "": "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
    "cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
    "cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
}
for prefix, uri in NS.items():
    ET.register_namespace(prefix, uri)

CUSTOMIZATION_ID_PLACEHOLDER = "PLACEHOLDER-PINT-AE-CUSTOMIZATION-ID-VERIFY-WITH-MOF-ASP"
PROFILE_ID_PLACEHOLDER = "PLACEHOLDER-PINT-AE-PROFILE-ID-VERIFY-WITH-MOF-ASP"
ELECTRONIC_ADDRESS_SCHEME = "0235"  # UAE TRN-based participant scheme


class InvalidInvoiceError(ValueError):
    """Raised when XML is requested for an invoice that fails validation."""

    def __init__(self, errors: list[str]):
        self.errors = errors
        super().__init__("; ".join(errors))


def _q(prefix: str, tag: str) -> str:
    return f"{{{NS[prefix]}}}{tag}"


def _sub(parent, prefix, tag, text=None, **attrib):
    el = ET.SubElement(parent, _q(prefix, tag), attrib)
    if text is not None:
        el.text = str(text)
    return el


def _money(value: Decimal) -> str:
    return f"{value:.2f}"


def _endpoint_value(electronic_address: str | None) -> str:
    """Stored form is scheme+id (0235 + first 10 TRN digits); UBL carries
    the scheme in schemeID, so emit only the identifier part."""
    addr = electronic_address or ""
    return addr[4:] if addr.startswith(ELECTRONIC_ADDRESS_SCHEME) else addr


def _party(parent, tag, name, trn, emirate, electronic_address):
    party_wrap = _sub(parent, "cac", tag)
    party = _sub(party_wrap, "cac", "Party")
    _sub(party, "cbc", "EndpointID", _endpoint_value(electronic_address),
         schemeID=ELECTRONIC_ADDRESS_SCHEME)
    party_name = _sub(party, "cac", "PartyName")
    _sub(party_name, "cbc", "Name", name)
    if emirate:
        address = _sub(party, "cac", "PostalAddress")
        _sub(address, "cbc", "CityName", emirate)
        country = _sub(address, "cac", "Country")
        _sub(country, "cbc", "IdentificationCode", "AE")
    if trn:
        tax_scheme = _sub(party, "cac", "PartyTaxScheme")
        _sub(tax_scheme, "cbc", "CompanyID", trn)
        scheme = _sub(tax_scheme, "cac", "TaxScheme")
        _sub(scheme, "cbc", "ID", "VAT")
    legal = _sub(party, "cac", "PartyLegalEntity")
    _sub(legal, "cbc", "RegistrationName", name)
    return party_wrap


def invoice_to_xml(inv: Invoice) -> str:
    """Return UBL 2.1 XML for a valid invoice; block invalid ones by name."""
    errors = validate_invoice(inv)
    if errors:
        raise InvalidInvoiceError(errors)

    root = ET.Element(_q("", "Invoice"))
    _sub(root, "cbc", "CustomizationID", CUSTOMIZATION_ID_PLACEHOLDER)
    _sub(root, "cbc", "ProfileID", PROFILE_ID_PLACEHOLDER)
    _sub(root, "cbc", "ID", inv.invoice_number)
    _sub(root, "cbc", "IssueDate", inv.issue_date)
    _sub(root, "cbc", "InvoiceTypeCode", "380")  # commercial invoice
    _sub(root, "cbc", "DocumentCurrencyCode", inv.currency)
    if inv.currency != "AED":
        _sub(root, "cbc", "TaxCurrencyCode", "AED")

    _party(root, "AccountingSupplierParty", inv.seller.name, inv.seller.trn,
           inv.seller.emirate, inv.seller.electronic_address)
    _party(root, "AccountingCustomerParty", inv.buyer.name, inv.buyer.trn,
           inv.buyer.emirate, inv.buyer.electronic_address)

    # Tax total with one subtotal per (category, rate) group.
    tax_total = _sub(root, "cac", "TaxTotal")
    _sub(tax_total, "cbc", "TaxAmount", _money(inv.total_vat), currencyID=inv.currency)
    groups: dict[tuple[str, str], dict[str, Decimal]] = {}
    for line in inv.lines:
        key = (line.tax_category or "S", str(line.vat_rate_percent or Decimal("0")))
        g = groups.setdefault(key, {"taxable": Decimal("0"), "tax": Decimal("0")})
        g["taxable"] += line.quantity * line.unit_price
        g["tax"] += (line.quantity * line.unit_price
                     * (line.vat_rate_percent or Decimal("0")) / Decimal("100"))
    for (category, rate), g in groups.items():
        subtotal = _sub(tax_total, "cac", "TaxSubtotal")
        _sub(subtotal, "cbc", "TaxableAmount", _money(g["taxable"]), currencyID=inv.currency)
        _sub(subtotal, "cbc", "TaxAmount", _money(g["tax"]), currencyID=inv.currency)
        cat = _sub(subtotal, "cac", "TaxCategory")
        _sub(cat, "cbc", "ID", category)
        _sub(cat, "cbc", "Percent", rate)
        scheme = _sub(cat, "cac", "TaxScheme")
        _sub(scheme, "cbc", "ID", "VAT")

    monetary = _sub(root, "cac", "LegalMonetaryTotal")
    _sub(monetary, "cbc", "LineExtensionAmount", _money(inv.total_excl_vat), currencyID=inv.currency)
    _sub(monetary, "cbc", "TaxExclusiveAmount", _money(inv.total_excl_vat), currencyID=inv.currency)
    _sub(monetary, "cbc", "TaxInclusiveAmount", _money(inv.total_incl_vat), currencyID=inv.currency)
    _sub(monetary, "cbc", "PayableAmount", _money(inv.total_incl_vat), currencyID=inv.currency)

    for i, line in enumerate(inv.lines, start=1):
        line_el = _sub(root, "cac", "InvoiceLine")
        _sub(line_el, "cbc", "ID", i)
        _sub(line_el, "cbc", "InvoicedQuantity", line.quantity,
             unitCode=line.unit_of_measure or "EA")
        _sub(line_el, "cbc", "LineExtensionAmount",
             _money(line.quantity * line.unit_price), currencyID=inv.currency)
        item = _sub(line_el, "cac", "Item")
        _sub(item, "cbc", "Name", line.description)
        cat = _sub(item, "cac", "ClassifiedTaxCategory")
        _sub(cat, "cbc", "ID", line.tax_category or "S")
        if line.vat_rate_percent is not None:
            _sub(cat, "cbc", "Percent", line.vat_rate_percent)
        scheme = _sub(cat, "cac", "TaxScheme")
        _sub(scheme, "cbc", "ID", "VAT")
        price = _sub(line_el, "cac", "Price")
        _sub(price, "cbc", "PriceAmount", _money(line.unit_price), currencyID=inv.currency)

    ET.indent(root)
    return ET.tostring(root, encoding="unicode", xml_declaration=True)
