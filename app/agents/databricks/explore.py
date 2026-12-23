import datetime

from app.agents.databricks.service import (
    HIDDEN_CATALOGS,
    NAME_RE,
    _get_warehouse_id,
    _run_sql,
    _workspace,
)
from app.agents.databricks.quality import _check_name, _q

MAX_TABLES = 500


def _value(v):
    """Enum ho to uski value, warna string."""
    return str(getattr(v, "value", v) or "")


def _ts(ms):
    if not ms:
        return ""
    try:
        t = datetime.datetime.fromtimestamp(ms / 1000, tz=datetime.timezone.utc)
        return t.strftime("%Y-%m-%d %H:%M UTC")
    except Exception:
        return ""


def _rows(res):
    """SQL result ko list of dict mein badalta hai (column naam lowercase)."""
    if not res.result or not res.result.data_array:
        return []
    names = [c.name.lower() for c in res.manifest.schema.columns]
    return [dict(zip(names, r)) for r in res.result.data_array]


def list_projects(host, token):
    """Workspace ke saare schemas (catalog.schema). Har schema ek 'project' hai."""
    try:
        w = _workspace(host, token)
        projects = []
        for c in w.catalogs.list():
            if c.name in HIDDEN_CATALOGS:
                continue
            try:
                for s in w.schemas.list(catalog_name=c.name):
                    if s.name == "information_schema":
                        continue
                    projects.append({
                        "catalog": c.name,
                        "schema": s.name,
                        "name": f"{c.name}.{s.name}",
                    })
            except Exception:
                continue  # jis catalog ka access na ho
        projects.sort(key=lambda p: p["name"])
        return {"ok": True, "projects": projects}
    except ValueError as e:
        return {"ok": False, "projects": [], "message": str(e)}
    except Exception as e:
        print("Projects error:", type(e).__name__)
        return {"ok": False, "projects": [], "message": "Could not load projects."}


def list_tables(host, token, catalog, schema):
    """Ek schema ki saari tables (naam aur type)."""
    try:
        w = _workspace(host, token)
        tables = []
        for t in w.tables.list(catalog_name=catalog, schema_name=schema):
            tables.append({"name": t.name, "type": _value(t.table_type)})
            if len(tables) >= MAX_TABLES:
                break
        tables.sort(key=lambda t: t["name"].lower())
        return {"ok": True, "tables": tables, "capped": len(tables) >= MAX_TABLES}
    except ValueError as e:
        return {"ok": False, "tables": [], "message": str(e)}
    except Exception as e:
        print("Tables error:", type(e).__name__)
        return {"ok": False, "tables": [], "message": "Could not load tables."}


def table_details(host, token, catalog, schema, table):
    """Table ki metadata aur governance: owner, size, tags, permissions, masle."""
    try:
        _check_name(catalog, schema, table)
        w = _workspace(host, token)
        full = f"{catalog}.{schema}.{table}"
        full_q = f"{_q(catalog)}.{_q(schema)}.{_q(table)}"
        info = w.tables.get(full_name=full)

        notes = []
        details = {
            "owner": info.owner or "",
            "type": _value(info.table_type),
            "format": _value(info.data_source_format),
            "created_at": _ts(info.created_at),
            "created_by": info.created_by or "",
            "updated_at": _ts(info.updated_at),
            "updated_by": info.updated_by or "",
            "comment": info.comment or "",
            "location": info.storage_location or "",
            "size_bytes": None,
            "files": None,
        }
        columns = [
            {"name": c.name, "type": (c.type_text or "").lower(), "comment": c.comment or ""}
            for c in (info.columns or [])
        ]

        wid = None
        try:
            wid = _get_warehouse_id(w)
        except Exception:
            notes.append("No SQL warehouse was found, so size, tags and permissions were skipped.")

        tags, grants = [], []
        if wid:
            # Size (sirf Delta tables par chalta hai)
            try:
                rows = _rows(_run_sql(w, wid, f"DESCRIBE DETAIL {full_q}"))
                if rows:
                    details["size_bytes"] = rows[0].get("sizeinbytes")
                    details["files"] = rows[0].get("numfiles")
            except Exception:
                pass

            # Tags
            try:
                res = _run_sql(
                    w, wid,
                    f"SELECT tag_name, tag_value FROM {_q(catalog)}.information_schema.table_tags "
                    f"WHERE schema_name = '{schema}' AND table_name = '{table}'"
                )
                tags = [{"name": r.get("tag_name", ""), "value": r.get("tag_value", "")} for r in _rows(res)]
            except Exception:
                notes.append("Tags could not be read.")

            # Direct permissions
            try:
                by = {}
                for r in _rows(_run_sql(w, wid, f"SHOW GRANTS ON TABLE {full_q}")):
                    by.setdefault(r.get("principal", ""), []).append(r.get("actiontype", ""))
                grants = [
                    {"principal": p, "privileges": sorted(set(v))}
                    for p, v in sorted(by.items())
                ]
            except Exception:
                notes.append("Permissions could not be read. You may need to own the table or have MANAGE access.")

        # Governance ke masle (seedhi rules)
        findings = []
        if not details["comment"]:
            findings.append("The table has no description.")
        missing = [c for c in columns if not c["comment"]]
        if columns and len(missing) == len(columns):
            findings.append(f"None of the {len(columns)} columns have a description.")
        elif missing:
            findings.append(f"{len(missing)} of {len(columns)} columns have no description.")
        for g in grants:
            if g["principal"].lower() == "account users":
                findings.append("Everyone in the account (account users) has access to this table.")
                break

        return {
            "ok": True,
            "table": full,
            "details": details,
            "columns": columns,
            "tags": tags,
            "grants": grants,
            "findings": findings,
            "notes": notes,
        }
    except ValueError as e:
        return {"ok": False, "message": str(e)}
    except Exception as e:
        print("Details error:", e)
        return {"ok": False, "message": f"Could not load table details: {e}"}


def project_details(host, token, catalog, schema):
    """Project (schema) ki metadata aur governance: owner, tables ka hisaab, tags, permissions, masle."""
    try:
        for part in (catalog, schema):
            if not NAME_RE.match(part or ""):
                raise ValueError("Invalid project name.")

        w = _workspace(host, token)
        full = f"{catalog}.{schema}"
        full_q = f"{_q(catalog)}.{_q(schema)}"
        info = w.schemas.get(full_name=full)

        notes = []
        details = {
            "owner": info.owner or "",
            "comment": info.comment or "",
            "created_at": _ts(info.created_at),
            "created_by": info.created_by or "",
            "updated_at": _ts(info.updated_at),
            "updated_by": info.updated_by or "",
            "location": getattr(info, "storage_location", "") or getattr(info, "storage_root", "") or "",
        }

        # Tables ka hisaab (naam, type, description, columns ki descriptions)
        tables = []
        capped = False
        tables_described = 0
        columns_total = 0
        columns_described = 0
        for t in w.tables.list(catalog_name=catalog, schema_name=schema):
            if len(tables) >= MAX_TABLES:
                capped = True
                break
            cols = t.columns or []
            described = sum(1 for c in cols if c.comment)
            has_comment = bool(t.comment)
            if has_comment:
                tables_described += 1
            columns_total += len(cols)
            columns_described += described
            tables.append({
                "name": t.name,
                "type": _value(t.table_type),
                "owner": t.owner or "",
                "has_comment": has_comment,
                "columns": len(cols),
                "described_columns": described,
                "updated_at": _ts(t.updated_at),
            })
        tables.sort(key=lambda x: x["name"].lower())

        coverage = {
            "tables_total": len(tables),
            "tables_described": tables_described,
            "columns_total": columns_total,
            "columns_described": columns_described,
        }
        details["views"] = sum(1 for t in tables if "VIEW" in t["type"].upper())

        wid = None
        try:
            wid = _get_warehouse_id(w)
        except Exception:
            notes.append("No SQL warehouse was found, so tags and permissions were skipped.")

        tags, grants = [], []
        if wid:
            # Tags
            try:
                res = _run_sql(
                    w, wid,
                    f"SELECT tag_name, tag_value FROM {_q(catalog)}.information_schema.schema_tags "
                    f"WHERE schema_name = '{schema}'"
                )
                tags = [{"name": r.get("tag_name", ""), "value": r.get("tag_value", "")} for r in _rows(res)]
            except Exception:
                notes.append("Tags could not be read.")

            # Direct permissions
            try:
                by = {}
                for r in _rows(_run_sql(w, wid, f"SHOW GRANTS ON SCHEMA {full_q}")):
                    by.setdefault(r.get("principal", ""), []).append(r.get("actiontype", ""))
                grants = [
                    {"principal": p, "privileges": sorted(set(v))}
                    for p, v in sorted(by.items())
                ]
            except Exception:
                notes.append("Permissions could not be read. You may need to own the project or have MANAGE access.")

        # Governance ke masle (seedhi rules)
        findings = []
        if not details["comment"]:
            findings.append("The project has no description.")
        missing_tables = len(tables) - tables_described
        if tables and missing_tables:
            findings.append(f"{missing_tables} of {len(tables)} tables have no description.")
        missing_columns = columns_total - columns_described
        if columns_total and missing_columns:
            findings.append(f"{missing_columns} of {columns_total} columns have no description.")
        for g in grants:
            if g["principal"].lower() == "account users":
                findings.append("Everyone in the account (account users) has access to this project.")
                break

        return {
            "ok": True,
            "project": full,
            "details": details,
            "tables": tables,
            "capped": capped,
            "coverage": coverage,
            "tags": tags,
            "grants": grants,
            "findings": findings,
            "notes": notes,
        }
    except ValueError as e:
        return {"ok": False, "message": str(e)}
    except Exception as e:
        print("Project details error:", e)
        return {"ok": False, "message": f"Could not load project details: {e}"}