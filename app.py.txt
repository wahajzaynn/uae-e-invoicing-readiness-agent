"""FastAPI app: intake -> validation -> XML -> approval -> ASP-ready output.

Run: uvicorn app:app --reload   (DB path via EINVOICE_DB, default data/einvoicing.db)
"""
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel

from intake import invoices_from_csv
from models import Invoice
from pipeline import PipelineError, asp_ready_xml, decide, submit_invoice
from store import DEFAULT_DB, Store
from validate import validate_invoice


class ValidationResult(BaseModel):
    valid: bool
    errors: list[str]


class Decision(BaseModel):
    reason: str = ""


def create_app(db_path: str = DEFAULT_DB) -> FastAPI:
    app = FastAPI(title="UAE E-Invoicing Readiness Agent")
    store = Store(db_path)
    app.state.store = store

    @app.get("/health")
    def health():
        return {"status": "ok", "asp": False,
                "note": "Readiness layer only; does not transmit to the FTA."}

    @app.post("/validate", response_model=ValidationResult)
    def validate(inv: Invoice) -> ValidationResult:
        errors = validate_invoice(inv)
        return ValidationResult(valid=not errors, errors=errors)

    @app.post("/intake/json")
    @app.post("/invoices")
    def intake_json(inv: Invoice):
        result = submit_invoice(store, inv, source="json")
        if result["status"] == "failed":
            raise HTTPException(status_code=422, detail=result)
        return result

    @app.post("/intake/csv")
    async def intake_csv(file: UploadFile = File(...)):
        text = (await file.read()).decode("utf-8-sig")
        try:
            invoices = invoices_from_csv(text)
        except Exception as exc:  # named intake error, nothing stored
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return {"results": [submit_invoice(store, inv, source="csv")
                             for inv in invoices]}

    @app.get("/invoices/{invoice_id}")
    def get_invoice(invoice_id: int):
        record = store.get_invoice(invoice_id)
        if record is None:
            raise HTTPException(status_code=404, detail="invoice_not_found")
        return {k: record[k] for k in
                ("id", "invoice_number", "status", "errors",
                 "created_at", "updated_at")}

    def _decide(invoice_id: int, approve: bool, body: Decision):
        try:
            return decide(store, invoice_id, approve, body.reason)
        except PipelineError as exc:
            code = 404 if str(exc) == "invoice_not_found" else 409
            raise HTTPException(status_code=code, detail=str(exc)) from exc

    @app.post("/invoices/{invoice_id}/approve")
    def approve(invoice_id: int, body: Decision = Decision()):
        return _decide(invoice_id, True, body)

    @app.post("/invoices/{invoice_id}/reject")
    def reject(invoice_id: int, body: Decision = Decision()):
        return _decide(invoice_id, False, body)

    @app.get("/invoices/{invoice_id}/xml", response_class=PlainTextResponse)
    def xml_output(invoice_id: int):
        """ASP-ready XML. Only for approved invoices."""
        try:
            return PlainTextResponse(asp_ready_xml(store, invoice_id),
                                     media_type="application/xml")
        except PipelineError as exc:
            code = 404 if str(exc) == "invoice_not_found" else 409
            raise HTTPException(status_code=code, detail=str(exc)) from exc

    @app.get("/failures")
    def failures():
        return {"failures": store.list_failures()}

    @app.get("/audit")
    def audit(invoice_id: int | None = None):
        return {"events": store.list_audit(invoice_id)}

    return app


app = create_app()
