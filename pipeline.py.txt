"""Pipeline: validate -> XML -> approval -> ASP-ready output.

Failed invoices go to the failure queue with named errors (no silent fixes).
Only an approved invoice exposes its XML as ASP-ready output.
"""
from models import Invoice
from pint_xml import invoice_to_xml
from store import Store
from validate import validate_invoice


class PipelineError(ValueError):
    pass


def submit_invoice(store: Store, inv: Invoice, source: str = "json") -> dict:
    payload = inv.model_dump(mode="json")
    errors = validate_invoice(inv)
    if errors:
        invoice_id = store.save_invoice(inv.invoice_number, "failed", payload,
                                        xml=None, errors=errors)
        store.record_event("invoice_failed", invoice_id,
                           {"source": source, "errors": errors})
        return {"id": invoice_id, "invoice_number": inv.invoice_number,
                "status": "failed", "errors": errors}
    xml = invoice_to_xml(inv)
    invoice_id = store.save_invoice(inv.invoice_number, "pending_approval",
                                    payload, xml=xml, errors=[])
    store.record_event("invoice_validated", invoice_id, {"source": source})
    store.record_event("xml_generated", invoice_id, {"source": source})
    store.record_event("pending_approval", invoice_id, {})
    return {"id": invoice_id, "invoice_number": inv.invoice_number,
            "status": "pending_approval", "errors": []}


def decide(store: Store, invoice_id: int, approve: bool, reason: str = "") -> dict:
    record = store.get_invoice(invoice_id)
    if record is None:
        raise PipelineError("invoice_not_found")
    if record["status"] != "pending_approval":
        raise PipelineError(f"invoice_not_pending:{record['status']}")
    status = "approved" if approve else "rejected"
    updated = store.set_status(invoice_id, status)
    store.record_event(f"invoice_{status}", invoice_id, {"reason": reason})
    return {"id": invoice_id, "invoice_number": updated["invoice_number"],
            "status": status, "errors": updated["errors"]}


def asp_ready_xml(store: Store, invoice_id: int) -> str:
    record = store.get_invoice(invoice_id)
    if record is None:
        raise PipelineError("invoice_not_found")
    if record["status"] != "approved":
        raise PipelineError(f"invoice_not_approved:{record['status']}")
    store.record_event("asp_ready_output_retrieved", invoice_id, {})
    return record["xml"]
