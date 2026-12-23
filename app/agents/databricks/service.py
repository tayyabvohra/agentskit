import os
import re
import json
import time
from urllib.parse import urlparse
from dotenv import load_dotenv
from anthropic import Anthropic
from databricks.sdk import WorkspaceClient
from databricks.sdk.service.catalog import VolumeType
from databricks.sdk.service.sql import StatementState
from app.agents.databricks.system_prompt import DATABRICKS_SYSTEM_PROMPT, CLARIFICATION_REQUIREMENT
from app.agents.databricks.memory import save_interaction, get_recent_successful_examples

load_dotenv()

anthropic_client = Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))

ALLOWED_HOST_SUFFIXES = (".databricks.com", ".azuredatabricks.net")
HIDDEN_CATALOGS = {"system", "samples", "__databricks_internal"}
NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
DELIMITERS = {"Comma (,)": ",", "Tab": "\\t", "Pipe (|)": "|", "Semicolon (;)": ";"}
UPLOAD_VOLUME = "raw_files"


# ---------------- Connection (per user: host + token) ----------------

def clean_host(host: str) -> str:
    """User ka workspace URL check karta hai (sirf https aur Databricks domains)."""
    host = (host or "").strip().rstrip("/")
    if not host.startswith("https://"):
        raise ValueError("Workspace URL must start with https://")
    hostname = urlparse(host).hostname or ""
    if not hostname.endswith(ALLOWED_HOST_SUFFIXES):
        raise ValueError("This does not look like a Databricks workspace URL.")
    return f"https://{hostname}"


def _workspace(host: str, token: str):
    if not token or not token.strip():
        raise ValueError("Access token is required.")
    return WorkspaceClient(host=clean_host(host), token=token.strip(), auth_type="pat")


def connect_workspace(host: str, token: str) -> dict:
    """User ke workspace se connect karke uske catalogs laata hai."""
    try:
        w = _workspace(host, token)
        me = w.current_user.me()
        catalogs = [c.name for c in w.catalogs.list() if c.name not in HIDDEN_CATALOGS]
        return {"ok": True, "user": me.user_name, "catalogs": catalogs, "message": "Connected."}
    except ValueError as e:
        return {"ok": False, "message": str(e)}
    except Exception as e:
        print("Connect error:", type(e).__name__)
        return {"ok": False, "message": "Could not connect. Check the workspace URL and token."}


def list_schemas(host: str, token: str, catalog: str) -> dict:
    """Ek catalog ke andar ke schemas."""
    try:
        w = _workspace(host, token)
        schemas = [
            s.name for s in w.schemas.list(catalog_name=catalog)
            if s.name != "information_schema"
        ]
        return {"ok": True, "schemas": schemas}
    except ValueError as e:
        return {"ok": False, "schemas": [], "message": str(e)}
    except Exception as e:
        print("Schema list error:", type(e).__name__)
        return {"ok": False, "schemas": [], "message": "Could not load schemas."}


def discover_workspace_context(workspace_url: str, token: str) -> dict:
    """LLM planning ke liye catalogs ki list."""
    try:
        w = _workspace(workspace_url, token)
        catalogs = [c.name for c in w.catalogs.list() if c.name not in HIDDEN_CATALOGS]
        return {"catalogs": catalogs}
    except Exception as e:
        print("Databricks connection error:", type(e).__name__)
        return {"catalogs": [], "error": "not connected"}


# ---------------- Files ----------------

def test_volume_path(host: str, token: str, path: str) -> dict:
    """Check karta hai ke UC Volume path (file ya folder) maujood hai."""
    if not path.startswith("/Volumes/"):
        return {"ok": False, "message": "Path must start with /Volumes/"}

    try:
        w = _workspace(host, token)
        try:
            w.files.get_metadata(path)
            return {"ok": True, "message": "File found."}
        except Exception:
            w.files.get_directory_metadata(path)
            return {"ok": True, "message": "Folder found."}
    except ValueError as e:
        return {"ok": False, "message": str(e)}
    except Exception:
        return {"ok": False, "message": "Not found or no access."}


def upload_file_to_volume(host: str, token: str, catalog: str, schema: str, filename: str, file_obj) -> dict:
    """File ko user ke chune hue catalog.schema ke volume mein upload karta hai."""
    for part in (catalog, schema):
        if not NAME_RE.match(part or ""):
            return {"ok": False, "message": "Select a valid catalog and schema first."}

    try:
        w = _workspace(host, token)
        try:
            w.schemas.create(name=schema, catalog_name=catalog)
        except Exception:
            pass
        try:
            w.volumes.create(
                catalog_name=catalog,
                schema_name=schema,
                name=UPLOAD_VOLUME,
                volume_type=VolumeType.MANAGED
            )
        except Exception:
            pass
        path = f"/Volumes/{catalog}/{schema}/{UPLOAD_VOLUME}/{os.path.basename(filename)}"
        w.files.upload(path, file_obj, overwrite=True)
        return {"ok": True, "path": path, "message": "Uploaded."}
    except ValueError as e:
        return {"ok": False, "message": str(e)}
    except Exception as e:
        print("Upload error:", e)
        return {"ok": False, "message": f"Upload failed: {e}"}


# ---------------- Load data (source -> Delta table) ----------------

def _get_warehouse_id(w):
    for wh in w.warehouses.list():
        return wh.id
    raise RuntimeError("No SQL warehouse found in this workspace.")


def _run_sql(w, warehouse_id, sql):
    res = w.statement_execution.execute_statement(
        warehouse_id=warehouse_id, statement=sql, wait_timeout="30s"
    )
    while res.status.state in (StatementState.PENDING, StatementState.RUNNING):
        time.sleep(2)
        res = w.statement_execution.get_statement(res.statement_id)
    if res.status.state != StatementState.SUCCEEDED:
        msg = res.status.error.message if res.status.error else str(res.status.state)
        raise RuntimeError(msg)
    return res


def run_load(host: str, token: str, req) -> dict:
    """Source file ko Delta table mein save karta hai."""
    if req.connection_type not in ("UC Volume", "Upload from PC"):
        return {"ok": False, "message": "Only UC Volume and Upload from PC can be loaded right now."}
    if req.file_format not in ("CSV", "JSON", "Parquet"):
        return {"ok": False, "message": "Only CSV, JSON and Parquet sources are supported right now."}
    if not req.path.startswith("/Volumes/"):
        return {"ok": False, "message": "Source path must start with /Volumes/ (upload the file first)."}
    for part in (req.catalog, req.schema_name, req.table):
        if not NAME_RE.match(part or ""):
            return {"ok": False, "message": "Catalog, schema and table names can only use letters, numbers and underscores."}
    if req.write_mode == "Merge/Upsert" and not NAME_RE.match(req.merge_key or ""):
        return {"ok": False, "message": "Enter a valid merge key column."}

    fmt = req.file_format.lower()
    path = req.path.replace("'", "''")
    header = "true" if req.has_header else "false"
    delim = DELIMITERS.get(req.delimiter, ",")
    opts = f"format => '{fmt}'"
    if fmt == "csv":
        opts += f", header => {header}, delimiter => '{delim}'"
    source = f"read_files('{path}', {opts})"
    table = f"`{req.catalog}`.`{req.schema_name}`.`{req.table}`"

    try:
        w = _workspace(host, token)
        wid = _get_warehouse_id(w)
        _run_sql(w, wid, f"CREATE SCHEMA IF NOT EXISTS `{req.catalog}`.`{req.schema_name}`")

        if req.write_mode == "Overwrite":
            _run_sql(w, wid, f"CREATE OR REPLACE TABLE {table} AS SELECT * FROM {source}")
        else:
            _run_sql(w, wid, f"CREATE TABLE IF NOT EXISTS {table} AS SELECT * FROM {source} LIMIT 0")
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

        count = _run_sql(w, wid, f"SELECT COUNT(*) FROM {table}")
        rows = count.result.data_array[0][0]
        return {
            "ok": True,
            "message": "Data saved to Delta table.",
            "table": f"{req.catalog}.{req.schema_name}.{req.table}",
            "rows": rows
        }
    except ValueError as e:
        return {"ok": False, "message": str(e)}
    except Exception as e:
        print("Load error:", e)
        return {"ok": False, "message": f"Load failed: {e}"}


# ---------------- LLM planning (code generation) ----------------

def generate_plan(user_task: str, workspace_context: dict, conversation_context: str = "", full_detail: bool = False) -> dict:
    """Agent pehle decide karta hai: zaroori info hai ya nahi, aur pichle
    successful examples ko context mein use karta hai consistency ke liye."""

    past_examples = get_recent_successful_examples(limit=3)
    examples_text = ""
    if past_examples:
        examples_text = "\n\nPast successful tasks for reference (maintain consistent style/approach):\n"
        for ex in past_examples:
            examples_text += f"- Task: {ex['task']}\n  Approach: {ex['summary']}\n"

    if full_detail:
        format_instruction = """
Respond ONLY with valid JSON in exactly this structure, no other text before or after:
{
  "status": "ready",
  "steps": ["Step 1 short label", "Step 2 short label"],
  "code": "the full, complete, working code here — keep it concise and minimal",
  "notes": "any important notes as plain text"
}
Keep the code as short as possible while still being correct and complete.
Do not wrap the JSON in markdown code fences.
"""
    else:
        format_instruction = """
Respond ONLY with valid JSON, no other text before or after, no markdown fences.

If you need more information before proceeding, respond EXACTLY in this structure:
{
  "status": "needs_info",
  "questions": ["Short question?", "Short question?"]
}
CRITICAL: each question must be ONE short sentence (max ~12 words), like a real person
would ask in conversation. No parentheses, no embedded defaults, no examples, no explanations.
Ask at most 3 questions at a time, the most important ones first.

If you have enough information to proceed, respond EXACTLY in this structure:
{
  "status": "ready",
  "steps": ["Step 1 short label", "Step 2 short label"],
  "summary": "1-2 sentence plain summary of the approach, no code"
}
"""

    max_tokens = 300

    full_task_context = user_task
    if conversation_context:
        full_task_context += f"\n\nAdditional context from clarification Q&A:\n{conversation_context}"

    response = anthropic_client.messages.create(
        model="claude-sonnet-5-5",
        max_tokens=max_tokens,
        system=DATABRICKS_SYSTEM_PROMPT + CLARIFICATION_REQUIREMENT + examples_text + format_instruction,
        messages=[{
            "role": "user",
            "content": f"Existing workspace context: {workspace_context}\n\nTask: {full_task_context}"
        }]
    )

    raw_text = ""
    for block in response.content:
        if block.type == "text":
            raw_text = block.text
            break

    cleaned_text = raw_text.strip()
    if cleaned_text.startswith("```"):
        cleaned_text = cleaned_text.split("```")[1]
        if cleaned_text.startswith("json"):
            cleaned_text = cleaned_text[4:]
        cleaned_text = cleaned_text.strip()

    try:
        plan = json.loads(cleaned_text)
    except json.JSONDecodeError:
        plan = {"status": "ready", "steps": [], "summary": raw_text}

    if plan.get("status") == "ready":
        save_interaction(user_task, conversation_context, plan)

    return plan


def is_destructive(plan: dict) -> bool:
    """Plan ke code mein destructive keywords hain to True return karta hai."""
    code = plan.get("code", "")
    destructive_keywords = ["DROP", "DELETE", "TRUNCATE", "OVERWRITE"]
    return any(kw in code.upper() for kw in destructive_keywords)


def run_databricks_task(user_task: str, workspace_url: str, token: str, conversation_context: str = "", full_detail: bool = False) -> dict:
    """Main orchestrator."""
    context = discover_workspace_context(workspace_url, token)
    plan = generate_plan(user_task, context, conversation_context, full_detail=full_detail)

    if plan.get("status") == "needs_info":
        return plan

    if full_detail and is_destructive(plan):
        return {"status": "confirmation_required", **plan}

    return {"status": "plan_generated", **plan}