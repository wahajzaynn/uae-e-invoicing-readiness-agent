# UAE E-Invoicing Readiness Agent

UAE SMEs below AED 50M revenue must appoint an Accredited Service Provider (ASP)
by 31 March 2027 and issue structured PINT AE e-invoices from 1 July 2027.
Most will fail on data, not software: missing TRNs, wrong electronic addresses,
unclean customer/VAT masters, invoices rejected for missing mandatory fields.

This agent helps SMEs get ready for their ASP: validate every invoice against
the Ministry of Finance mandatory fields (51 for a tax invoice, 49 commercial)
before submission, generate PINT AE (UBL 2.1) XML, hold it for human approval,
and route failures to a human queue with named errors. No silent fixes.

**Not an ASP.** This project does not transmit invoices to the FTA, is not
MoF-accredited, and does not send anything over Peppol. It prepares clean,
ASP-ready structured output for a human/ASP to submit.

## Architecture
```
Intake (JSON / CSV upload)
  -> extraction into typed Invoice model (models.py, intake.py)
  -> validation with named errors (validate.py)
       -> invalid: failure queue (store.py) + audit event, XML blocked
       -> valid:   PINT AE UBL 2.1 XML (pint_xml.py)
  -> human approval: pending_approval -> approved / rejected (pipeline.py)
  -> ASP-ready XML output (approved invoices only)
  -> append-only audit log for every step (SQLite, store.py)
```

| File | Purpose |
|---|---|
| `models.py` | Pydantic Seller / Buyer / InvoiceLine / Invoice |
| `validate.py` | Named-error validation (TRN, totals, electronic address, AED line totals) |
| `pint_xml.py` | UBL 2.1 XML generator; blocks invalid invoices |
| `intake.py` | CSV upload parsing (one row per line, grouped by invoice number) |
| `pipeline.py` | Submit / approve / reject / ASP-ready output state machine |
| `store.py` | SQLite invoices + failure queue + append-only audit log |
| `app.py` | FastAPI endpoints |
| `fixtures/sample_invoices.json` | 20 sample invoices (12 valid, 8 invalid) |
| `examples/sample_invoices.csv` | CSV intake example |
| `evaluate.py` | Runs all 20 samples, reports pass/fail counts |
| `demo.py` | End-to-end demo on a throwaway database |

## API
| Endpoint | What it does |
|---|---|
| `GET /health` | Status; states plainly this is not an ASP |
| `POST /validate` | Validate one invoice JSON, return named errors |
| `POST /intake/json` (alias `POST /invoices`) | Submit invoice: 200 `pending_approval`, or 422 + failure-queue entry |
| `POST /intake/csv` | Upload CSV (see `examples/sample_invoices.csv`), per-invoice results |
| `GET /invoices/{id}` | Status and errors |
| `POST /invoices/{id}/approve` / `/reject` | Human decision (optional `{"reason": "..."}`) |
| `GET /invoices/{id}/xml` | ASP-ready XML, approved invoices only (409 otherwise) |
| `GET /failures` | Failure queue with named errors |
| `GET /audit` (`?invoice_id=`) | Append-only audit events |

## Run
```bash
pip install -r requirements.txt
pytest -q                 # 19 tests
python evaluate.py        # 20 samples: 12 valid / 8 invalid, 20/20 expectations
python demo.py            # valid -> XML -> approve -> output, plus a failure
uvicorn app:app --reload  # API on http://127.0.0.1:8000/docs
```
Database path: `EINVOICE_DB` env var, default `data/einvoicing.db` (git-ignored).

## Honest limits / production gaps
- **Not an ASP, no FTA transmission, no Peppol sending.** Output still needs a
  MoF-accredited ASP to submit.
- **XML is not yet schema-certified.** `CustomizationID`/`ProfileID` in
  `pint_xml.py` are clearly-labelled placeholders. Replace them with the exact
  values from the current MoF PINT AE specification / chosen ASP onboarding
  pack and validate against the official MoF/ASP XSD + schematron before
  production. Address/party fields are minimal (name, emirate, TRN, endpoint);
  full PINT AE mandatory-field coverage must be checked field-by-field.
- Validation covers the core named errors implemented in `validate.py`, not
  yet all 51/49 MoF mandatory fields or every VAT scenario (credit notes,
  reverse charge, margin scheme calculations, etc.).
- Intake is JSON + CSV only. No email/OCR/PDF extraction, no Tally/Zoho/Excel
  connectors yet — those are the next build steps.
- Approval is an API state change, not yet a Telegram/WhatsApp approval flow,
  and there is no authentication/authorization on the API.
- SQLite is fine for a single-node demo; production needs PostgreSQL, backups,
  access control, and retention/archiving policy for invoices and audit logs.
- Sample data only — no real client invoices or TRNs in this repo.

Built by Wahaj Hussain, Dubai. Background: supported 50+ UAE accounting-software clients.
