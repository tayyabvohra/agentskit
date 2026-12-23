import json

from app.agents.databricks.service import (
    DELIMITERS,
    NAME_RE,
    _get_warehouse_id,
    _run_sql,
    _workspace,
)

MODE_LABELS = {
    "Overwrite": "Replacing the table with this file",
    "Append": "Adding rows to the table",
    "Merge/Upsert": "Merging rows into the table",
}


def _event(**data):
    """Ek progress event, ek line mein (NDJSON)."""
    return json.dumps(data) + "\n"


def _validate(req):
    """Galat input par message wapas deta hai, sahi ho to khali string."""
    if req.connection_type not in ("UC Volume", "Upload from PC"):
        return "Only UC Volume and Upload from PC can be loaded right now."
    if req.file_format not in ("CSV", "JSON", "Parquet"):
        return "Only CSV, JSON and Parquet sources are supported right now."
    if not req.path.startswith("/Volumes/"):
        return "Source path must start with /Volumes/ (upload the file first)."
    for part in (req.catalog, req.schema_name, req.table):
        if not NAME_RE.match(part or ""):
            return "Catalog, schema and table names can only use letters, numbers and underscores."
    if req.write_mode not in MODE_LABELS:
        return "Unknown write mode."
    if req.write_mode == "Merge/Upsert" and not NAME_RE.match(req.merge_key or ""):
        return "Enter a valid merge key column."
    return ""


def stream_load(host, token, req):
    """Load ko stages mein chalata hai. Har stage shuru hone par ek event jata hai:
    {"type": "stage", "label": ..., "percent": ab tak kitna ho chuka}
    Aakhir mein {"type": "done", ...} jata hai."""
    problem = _validate(req)
    if problem:
        yield _event(type="done", ok=False, message=problem)
        return

    fmt = req.file_format.lower()
    path = req.path.replace("'", "''")
    header = "true" if req.has_header else "false"
    delim = DELIMITERS.get(req.delimiter, ",")
    opts = f"format => '{fmt}'"
    if fmt == "csv":
        opts += f", header => {header}, delimiter => '{delim}'"
    source = f"read_files('{path}', {opts})"
    table = f"`{req.catalog}`.`{req.schema_name}`.`{req.table}`"
    main_label = MODE_LABELS[req.write_mode]

    try:
        yield _event(type="stage", label="Connecting to your workspace", percent=5)
        w = _workspace(host, token)
        wid = _get_warehouse_id(w)

        yield _event(type="stage", label="Preparing the schema", percent=15)
        _run_sql(w, wid, f"CREATE SCHEMA IF NOT EXISTS `{req.catalog}`.`{req.schema_name}`")

        if req.write_mode == "Overwrite":
            yield _event(type="stage", label=main_label, percent=30)
            _run_sql(w, wid, f"CREATE OR REPLACE TABLE {table} AS SELECT * FROM {source}")
        else:
            yield _event(type="stage", label="Preparing the table", percent=30)
            _run_sql(w, wid, f"CREATE TABLE IF NOT EXISTS {table} AS SELECT * FROM {source} LIMIT 0")

            yield _event(type="stage", label=main_label, percent=45)
            if req.write_mode == "Append":
                _run_sql(w, wid, f"INSERT INTO {table} SELECT * FROM {source}")
            else:
                k = req.merge_key
                _run_sql(
                    w, wid,
                    f"MERGE INTO {table} t USING (SELECT * FROM {source}) s "
                    f"ON t.`{k}` = s.`{k}` "
                    f"WHEN MATCHED THEN UPDATE SET * WHEN NOT MATCHED THEN INSERT *"
                )

        yield _event(type="stage", label="Counting rows", percent=90)
        count = _run_sql(w, wid, f"SELECT COUNT(*) FROM {table}")
        rows = count.result.data_array[0][0]

        yield _event(
            type="done",
            ok=True,
            message="Data saved to Delta table.",
            table=f"{req.catalog}.{req.schema_name}.{req.table}",
            rows=rows,
            percent=100,
        )
    except ValueError as e:
        yield _event(type="done", ok=False, message=str(e))
    except Exception as e:
        print("Load error:", e)
        yield _event(type="done", ok=False, message=f"Load failed: {e}")