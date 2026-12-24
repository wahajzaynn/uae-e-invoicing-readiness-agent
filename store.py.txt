"""SQLite store: invoices, failure queue, append-only audit log.

Audit events are append-only: no update/delete API, and SQLite triggers
abort any UPDATE/DELETE on audit_log. For production, point EINVOICE_DB at
a managed database and add backups/access control (see README gaps).
"""
import json
import os
import sqlite3
import threading
from datetime import datetime, timezone

DEFAULT_DB = os.environ.get("EINVOICE_DB", "data/einvoicing.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT NOT NULL,
    status TEXT NOT NULL,  -- pending_approval | approved | rejected | failed
    payload_json TEXT NOT NULL,
    xml TEXT,
    errors_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS failure_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL REFERENCES invoices(id),
    invoice_number TEXT NOT NULL,
    errors_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER,
    event TEXT NOT NULL,
    detail_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
"""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Store:
    def __init__(self, db_path: str = DEFAULT_DB):
        self.db_path = db_path
        if db_path != ":memory:":
            os.makedirs(os.path.dirname(db_path) or ".", exist_ok=True)
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.executescript(SCHEMA)
            self._conn.commit()

    def record_event(self, event: str, invoice_id=None, detail=None) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO audit_log (invoice_id, event, detail_json, created_at)"
                " VALUES (?, ?, ?, ?)",
                (invoice_id, event, json.dumps(detail or {}), _now()))
            self._conn.commit()

    def save_invoice(self, invoice_number, status, payload: dict,
                     xml=None, errors=None) -> int:
        now = _now()
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO invoices (invoice_number, status, payload_json, xml,"
                " errors_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (invoice_number, status, json.dumps(payload), xml,
                 json.dumps(errors or []), now, now))
            invoice_id = cur.lastrowid
            if status == "failed":
                self._conn.execute(
                    "INSERT INTO failure_queue (invoice_id, invoice_number,"
                    " errors_json, created_at) VALUES (?, ?, ?, ?)",
                    (invoice_id, invoice_number, json.dumps(errors or []), now))
            self._conn.commit()
        return invoice_id

    def get_invoice(self, invoice_id: int) -> dict | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM invoices WHERE id = ?", (invoice_id,)).fetchone()
        return self._invoice_row(row) if row else None

    def set_status(self, invoice_id: int, status: str) -> dict | None:
        with self._lock:
            self._conn.execute(
                "UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?",
                (status, _now(), invoice_id))
            self._conn.commit()
        return self.get_invoice(invoice_id)

    def list_failures(self) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM failure_queue ORDER BY id").fetchall()
        return [{"id": r["id"], "invoice_id": r["invoice_id"],
                 "invoice_number": r["invoice_number"],
                 "errors": json.loads(r["errors_json"]),
                 "created_at": r["created_at"]} for r in rows]

    def list_audit(self, invoice_id: int | None = None) -> list[dict]:
        query = "SELECT * FROM audit_log"
        params: tuple = ()
        if invoice_id is not None:
            query += " WHERE invoice_id = ?"
            params = (invoice_id,)
        query += " ORDER BY id"
        with self._lock:
            rows = self._conn.execute(query, params).fetchall()
        return [{"id": r["id"], "invoice_id": r["invoice_id"], "event": r["event"],
                 "detail": json.loads(r["detail_json"]),
                 "created_at": r["created_at"]} for r in rows]

    @staticmethod
    def _invoice_row(row) -> dict:
        return {"id": row["id"], "invoice_number": row["invoice_number"],
                "status": row["status"], "payload": json.loads(row["payload_json"]),
                "xml": row["xml"], "errors": json.loads(row["errors_json"]),
                "created_at": row["created_at"], "updated_at": row["updated_at"]}
