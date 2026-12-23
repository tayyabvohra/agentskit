"""GCP agent ke buniyadi kaam: key padhna, BigQuery client banana, query chalana, galtiyan saaf karna.

Project id aur service account key sirf request headers mein aate hain.
Key kahin save nahi hoti, na log hoti hai, na kisi error message mein jaati hai.
"""

import base64
import json
import os
import re

# GCP project id: chhote haroof, hyphen, 6 se 30 lambai. Domain wale project "example.com:my-project" bhi chalte hain.
PROJECT_RE = re.compile(
    r"^(?:[a-z][a-z0-9\-]{4,28}[a-z0-9]|[a-z0-9.\-]+\.[a-z]{2,}:[a-z][a-z0-9\-]{4,28}[a-z0-9])$"
)
DATASET_RE = re.compile(r"^[A-Za-z0-9_]{1,1024}$")
TABLE_RE = re.compile(r"^[\w\- ]{1,1024}$")

SCOPES = ["https://www.googleapis.com/auth/cloud-platform"]

# Key ka token sirf Google ke apne addresses par jaana chahiye
ALLOWED_TOKEN_URIS = {
    "https://oauth2.googleapis.com/token",
    "https://accounts.google.com/o/oauth2/token",
}

MAX_KEY_CHARS = 20_000
MAX_DATASETS = 500


def _max_bytes():
    """Ek query kitna data scan kar sakti hai (BigQuery scan par paisa leta hai). Default 10 GB."""
    try:
        value = int(os.getenv("GCP_MAX_BYTES_BILLED", str(10 * 1024**3)))
    except ValueError:
        value = 10 * 1024**3
    return value if value > 0 else 10 * 1024**3


MAX_BYTES = _max_bytes()


def check_names(project, dataset=None, table=None):
    """Galat naam par ValueError. Backtick ya quote wale naam yahin rok diye jaate hain."""
    if not PROJECT_RE.match(project or ""):
        raise ValueError("Enter a valid GCP project ID.")
    if dataset is not None and not DATASET_RE.match(dataset or ""):
        raise ValueError("Invalid dataset name.")
    if table is not None:
        name = table or ""
        if not TABLE_RE.match(name) or name != name.strip():
            raise ValueError("Invalid table name.")


def q(project, dataset, table=None):
    """SQL ke liye poora naam, ek hi backtick jodi mein: `project.dataset.table`. Pehle check_names chalao."""
    parts = [project, dataset] + ([table] if table is not None else [])
    return "`" + ".".join(parts) + "`"


def parse_key(key_b64):
    """Header se aayi key (base64 mein JSON) ko dict banata hai. Galat ho to ValueError, key ka koi hissa nahi dikhata."""
    bad = ValueError("Enter a valid service account key (the JSON file from Google Cloud).")
    if not key_b64 or len(key_b64) > MAX_KEY_CHARS:
        raise bad
    try:
        info = json.loads(base64.b64decode(key_b64, validate=True).decode("utf-8"))
    except Exception:
        raise bad from None
    if not isinstance(info, dict) or info.get("type") != "service_account":
        raise bad
    for field in ("client_email", "private_key", "token_uri"):
        if not isinstance(info.get(field), str) or not info[field].strip():
            raise bad
    if info["token_uri"] not in ALLOWED_TOKEN_URIS:
        raise bad
    return info


def get_client(project, key_b64):
    """BigQuery client. Network ka koi call yahan nahi hota."""
    check_names(project)
    info = parse_key(key_b64)
    try:
        from google.cloud import bigquery
        from google.oauth2 import service_account
    except ImportError:
        raise ValueError("The GCP libraries are not installed. Run: pip install google-cloud-bigquery") from None
    try:
        creds = service_account.Credentials.from_service_account_info(info, scopes=SCOPES)
    except Exception:
        raise ValueError("The private key in this file could not be read. Download a new key from Google Cloud.") from None
    return bigquery.Client(project=project, credentials=creds)


def run_query(client, sql, params=None, max_bytes=None, timeout=300):
    """Query chalata hai. Scan ki had se zyada data par BigQuery khud rok deta hai (paisa kharch nahi hota)."""
    from google.cloud import bigquery

    cfg = bigquery.QueryJobConfig(use_legacy_sql=False, maximum_bytes_billed=max_bytes or MAX_BYTES)
    if params:
        cfg.query_parameters = params
    return client.query(sql, job_config=cfg).result(timeout=timeout)


def rows_as_dicts(rows):
    return [dict(r.items()) for r in rows]


def estimate_bytes(client, sql):
    """Query chalaye baghair batata hai ke kitna data scan hoga."""
    from google.cloud import bigquery

    cfg = bigquery.QueryJobConfig(use_legacy_sql=False, dry_run=True, use_query_cache=False)
    return int(client.query(sql, job_config=cfg).total_bytes_processed or 0)


def friendly(e):
    """Google ki galti ko seedhe lafzon mein badalta hai. Raw message kam se kam, key kabhi nahi."""
    if isinstance(e, ValueError):
        return str(e)
    try:
        from google.api_core import exceptions as gex
        from google.auth import exceptions as aex
    except ImportError:
        return "The GCP libraries are not installed. Run: pip install google-cloud-bigquery"

    text = str(getattr(e, "message", "") or e)
    low = text.lower()

    if isinstance(e, aex.GoogleAuthError):
        return "Google did not accept this key. Check that it is valid and not disabled."
    if "bytes billed" in low or "bytesbilled" in low:
        gb = round(MAX_BYTES / 1024**3, 1)
        return f"This would scan more than the safety limit of {gb} GB. Use a sample, or raise GCP_MAX_BYTES_BILLED."
    if isinstance(e, gex.Forbidden):
        if "bigquery api has not been used" in low or "has not been enabled" in low:
            return "The BigQuery API is not enabled for this project."
        return "This key does not have permission for that. Ask for the BigQuery Data Viewer and Job User roles."
    if isinstance(e, gex.Unauthorized):
        return "Google did not accept this key. Check that it is valid and not disabled."
    if isinstance(e, gex.NotFound):
        return "Not found. Check the project, dataset and table names."
    if isinstance(e, (gex.ServiceUnavailable, gex.GatewayTimeout, gex.RetryError, gex.DeadlineExceeded)):
        return "Google Cloud did not answer in time. Try again."
    if isinstance(e, gex.TooManyRequests):
        return "Google Cloud says too many requests. Wait a moment and try again."
    try:
        import requests

        if isinstance(e, requests.exceptions.RequestException):
            return "Could not reach Google Cloud."
    except ImportError:
        pass
    first = text.strip().splitlines()[0] if text.strip() else type(e).__name__
    return first[:300]


def connect_project(project, key_b64):
    """Key aur project check karta hai. Jawab Databricks ke /connect jaisa: {ok, user, catalogs}."""
    try:
        client = get_client(project, key_b64)
        # Ek chhota asli call, taake galat key ya band API yahin pakdi jaye
        list(client.list_datasets(max_results=1))
        email = parse_key(key_b64)["client_email"]
        return {"ok": True, "user": email, "catalogs": [project]}
    except Exception as e:
        print("GCP connect error:", type(e).__name__)
        return {"ok": False, "message": friendly(e)}


def list_schemas(project, key_b64, catalog):
    """Project ke datasets. Databricks ke /schemas jaisa: {ok, schemas}."""
    try:
        check_names(project)
        if catalog != project:
            return {"ok": True, "schemas": []}
        client = get_client(project, key_b64)
        names = []
        for d in client.list_datasets(max_results=MAX_DATASETS):
            names.append(d.dataset_id)
        return {"ok": True, "schemas": sorted(names, key=str.lower)}
    except Exception as e:
        print("GCP datasets error:", type(e).__name__)
        return {"ok": False, "schemas": [], "message": friendly(e)}