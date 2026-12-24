"""Evaluate the 20 sample invoices: validation + XML generation.

Usage: python evaluate.py
Prints pass/fail counts against expected outcomes; exit 1 on any mismatch.
Sample data only — this measures the readiness rules, not ASP acceptance.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from models import Invoice
from pint_xml import InvalidInvoiceError, invoice_to_xml
from validate import validate_invoice


def main() -> int:
    path = os.path.join(os.path.dirname(__file__), "fixtures", "sample_invoices.json")
    cases = json.load(open(path))
    matched = valid = invalid = xml_ok = 0
    for case in cases:
        inv = Invoice(**case["invoice"])
        errors = validate_invoice(inv)
        is_valid = not errors
        valid += is_valid
        invalid += not is_valid
        if is_valid:
            invoice_to_xml(inv)
            xml_ok += 1
        else:
            try:
                invoice_to_xml(inv)
                print(f"MISMATCH {case['name']}: XML generated for invalid invoice")
                continue
            except InvalidInvoiceError:
                pass
        ok = is_valid == case["expected_valid"]
        matched += ok
        print(f"{'OK  ' if ok else 'FAIL'} {case['name']}: "
              f"valid={is_valid} expected={case['expected_valid']} errors={errors}")
    print(f"\nTotal: {len(cases)} | valid: {valid} | invalid: {invalid} | "
          f"XML generated: {xml_ok} | expectations matched: {matched}/{len(cases)}")
    return 0 if matched == len(cases) else 1


if __name__ == "__main__":
    raise SystemExit(main())
