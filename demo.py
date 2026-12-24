"""2-minute demo: valid invoice -> XML -> approve -> ASP-ready output,
plus one failed invoice in the failure queue and the audit trail.

Usage: python demo.py   (uses a throwaway temp DB; sample data only)
"""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(__file__))
from models import Invoice
from pipeline import asp_ready_xml, decide, submit_invoice
from store import Store


def main() -> None:
    cases = json.load(open(os.path.join(
        os.path.dirname(__file__), "fixtures", "sample_invoices.json")))
    good = next(c for c in cases if c["expected_valid"])
    bad = next(c for c in cases if not c["expected_valid"])
    with tempfile.TemporaryDirectory() as tmp:
        store = Store(os.path.join(tmp, "demo.db"))

        result = submit_invoice(store, Invoice(**good["invoice"]), source="demo")
        print("1) Valid invoice submitted:", result)
        print("2) Approved:", decide(store, result["id"], approve=True,
                                      reason="demo approval"))
        xml = asp_ready_xml(store, result["id"])
        print("3) ASP-ready XML (first 12 lines):")
        print("\n".join(xml.splitlines()[:12]))

        failed = submit_invoice(store, Invoice(**bad["invoice"]), source="demo")
        print("\n4) Invalid invoice blocked:", failed)
        print("5) Failure queue:", store.list_failures())
        print("6) Audit events:",
              [e["event"] for e in store.list_audit()])


if __name__ == "__main__":
    main()
