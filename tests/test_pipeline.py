import copy, json, os, sqlite3, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from xml.etree import ElementTree as ET

import pytest
from fastapi.testclient import TestClient

from app import create_app
from intake import invoices_from_csv
from models import Invoice
from pint_xml import NS, InvalidInvoiceError, invoice_to_xml
from pipeline import PipelineError, asp_ready_xml, decide, submit_invoice
from store import Store

ROOT = os.path.join(os.path.dirname(__file__), "..")
CASES = json.load(open(os.path.join(ROOT, "fixtures", "sample_invoices.json")))
GOOD = next(c["invoice"] for c in CASES if c["expected_valid"])
BAD = next(c["invoice"] for c in CASES if not c["expected_valid"])


def inv(data=GOOD):
    return Invoice(**copy.deepcopy(data))


# --- XML ---
def test_xml_parses_with_ubl_namespaces_and_placeholders():
    root = ET.fromstring(invoice_to_xml(inv()))
    assert root.tag == f"{{{NS['']}}}Invoice"
    cbc = lambda tag: root.find(f"{{{NS['cbc']}}}{tag}").text
    assert "PLACEHOLDER" in cbc("CustomizationID")
    assert "PLACEHOLDER" in cbc("ProfileID")
    assert cbc("ID") == GOOD["invoice_number"]
    assert cbc("DocumentCurrencyCode") == "AED"


def test_xml_endpoint_scheme_0235_and_totals():
    root = ET.fromstring(invoice_to_xml(inv()))
    endpoints = root.findall(f".//{{{NS['cbc']}}}EndpointID")
    assert endpoints and all(e.get("schemeID") == "0235" for e in endpoints)
    monetary = root.find(f"{{{NS['cac']}}}LegalMonetaryTotal")
    payable = monetary.find(f"{{{NS['cbc']}}}PayableAmount")
    assert payable.text == f"{float(GOOD['total_incl_vat']):.2f}"
    assert payable.get("currencyID") == "AED"
    tax = root.find(f"{{{NS['cac']}}}TaxTotal/{{{NS['cbc']}}}TaxAmount")
    assert tax.text == f"{float(GOOD['total_vat']):.2f}"
    lines = root.findall(f"{{{NS['cac']}}}InvoiceLine")
    assert len(lines) == len(GOOD["lines"])


def test_xml_blocked_for_invalid_invoice_with_named_errors():
    with pytest.raises(InvalidInvoiceError) as exc:
        invoice_to_xml(inv(BAD))
    assert exc.value.errors


def test_fixture_has_20_cases():
    assert len(CASES) == 20
    assert sum(c["expected_valid"] for c in CASES) == 12


# --- Pipeline / store ---
def test_pipeline_approve_then_asp_ready_xml(tmp_path):
    store = Store(str(tmp_path / "t.db"))
    result = submit_invoice(store, inv())
    assert result["status"] == "pending_approval"
    with pytest.raises(PipelineError):
        asp_ready_xml(store, result["id"])  # not approved yet
    assert decide(store, result["id"], True)["status"] == "approved"
    assert "<Invoice" in asp_ready_xml(store, result["id"])
    with pytest.raises(PipelineError):
        decide(store, result["id"], True)  # no double decision


def test_pipeline_reject_blocks_xml(tmp_path):
    store = Store(str(tmp_path / "t.db"))
    result = submit_invoice(store, inv())
    assert decide(store, result["id"], False, "wrong buyer")["status"] == "rejected"
    with pytest.raises(PipelineError):
        asp_ready_xml(store, result["id"])


def test_failure_queue_and_audit_log(tmp_path):
    store = Store(str(tmp_path / "t.db"))
    result = submit_invoice(store, inv(BAD))
    assert result["status"] == "failed" and result["errors"]
    failures = store.list_failures()
    assert len(failures) == 1 and failures[0]["errors"] == result["errors"]
    events = [e["event"] for e in store.list_audit(result["id"])]
    assert events == ["invoice_failed"]


def test_audit_log_is_append_only(tmp_path):
    db = str(tmp_path / "t.db")
    store = Store(db)
    submit_invoice(store, inv())
    assert [e["event"] for e in store.list_audit()] == [
        "invoice_validated", "xml_generated", "pending_approval"]
    raw = sqlite3.connect(db)
    with pytest.raises(sqlite3.Error):
        raw.execute("DELETE FROM audit_log")
    with pytest.raises(sqlite3.Error):
        raw.execute("UPDATE audit_log SET event='x'")


# --- Intake ---
def test_csv_intake_groups_lines():
    text = open(os.path.join(ROOT, "examples", "sample_invoices.csv")).read()
    invoices = invoices_from_csv(text)
    assert [i.invoice_number for i in invoices] == ["CSV-001", "CSV-002"]
    assert invoices[1].buyer.trn is None  # empty cell -> None, then validation names it


def test_csv_intake_rejects_empty():
    with pytest.raises(ValueError):
        invoices_from_csv("invoice_number\n")


# --- API ---
@pytest.fixture()
def client(tmp_path):
    return TestClient(create_app(str(tmp_path / "api.db")))


def test_api_json_pipeline_end_to_end(client):
    r = client.post("/intake/json", json=GOOD)
    assert r.status_code == 200 and r.json()["status"] == "pending_approval"
    invoice_id = r.json()["id"]
    assert client.get(f"/invoices/{invoice_id}/xml").status_code == 409
    assert client.post(f"/invoices/{invoice_id}/approve",
                       json={"reason": "ok"}).json()["status"] == "approved"
    xml = client.get(f"/invoices/{invoice_id}/xml")
    assert xml.status_code == 200 and "Invoice" in xml.text
    events = [e["event"] for e in client.get("/audit").json()["events"]]
    assert "invoice_approved" in events


def test_api_invalid_goes_to_failure_queue(client):
    r = client.post("/intake/json", json=BAD)
    assert r.status_code == 422
    failures = client.get("/failures").json()["failures"]
    assert len(failures) == 1 and failures[0]["errors"]


def test_api_csv_upload(client):
    text = open(os.path.join(ROOT, "examples", "sample_invoices.csv"), "rb").read()
    r = client.post("/intake/csv",
                    files={"file": ("invoices.csv", text, "text/csv")})
    assert r.status_code == 200
    statuses = [x["status"] for x in r.json()["results"]]
    assert statuses == ["pending_approval", "failed"]


def test_api_validate_and_health(client):
    assert client.get("/health").json()["asp"] is False
    assert client.post("/validate", json=GOOD).json() == {"valid": True, "errors": []}
    assert client.get("/invoices/9999").status_code == 404
