from fastapi import FastAPI
from pydantic import BaseModel
from models import Invoice
from validate import validate_invoice

app = FastAPI(title="UAE E-Invoicing Readiness Agent")

class ValidationResult(BaseModel):
    valid: bool
    errors: list[str]

@app.post("/validate", response_model=ValidationResult)
def validate(inv: Invoice) -> ValidationResult:
    errors = validate_invoice(inv)
    return ValidationResult(valid=not errors, errors=errors)
