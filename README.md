# UAE E-Invoicing Readiness Agent

UAE SMEs below AED 50M revenue must appoint an Accredited Service Provider (ASP)
by 31 March 2027 and issue structured PINT AE e-invoices from 1 July 2027.
Most will fail on data, not software: missing TRNs, wrong electronic addresses,
unclean customer/VAT masters, invoices rejected for missing mandatory fields.

This agent helps SMEs get ready for their ASP: validate every invoice against
the Ministry of Finance mandatory fields (51 for a tax invoice, 49 commercial)
before submission, and route failures to a human queue with named errors.

**Not an ASP.** This project does not transmit invoices to the FTA and is not
MoF-accredited. It prepares clean, ASP-ready structured output.

## Architecture
```
Invoice intake (email/upload) -> structured extraction -> validation (this repo)
  -> PINT AE XML -> human approval -> ASP-ready output -> audit log
  -> failures: human queue with named errors, no silent fixes
```

## Status
- [x] Pydantic models: Seller / Buyer / InvoiceLine / Invoice
- [x] Validation with named errors (TRN format, totals, electronic address, AED line totals)
- [x] FastAPI `POST /validate`
- [x] 5 tests passing
- [ ] Intake + extraction, PINT AE XML, approval, audit log, failure queue

## Run
```bash
pip install -r requirements.txt
pytest -q
uvicorn app:app --reload
```

Sample data only — no real client invoices or TRNs in this repo.
Built by Wahaj Hussain, Dubai. Background: supported 50+ UAE accounting-software clients.
