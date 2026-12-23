import datetime
import json
import os
import re
import secrets

from app.agents.gcp.service import DATASET_RE, check_names, friendly, get_client, q, run_query

UPLOAD_TYPE = "Upload from PC"
GCS_TYPE = "Google Cloud Storage"

MODE_LABELS = {
    "Overwrite": "Replacing the table with this file",
    "Append": "Adding rows to the table",
    "Merge/Upsert": "Merging rows into the table",
}

DELIMITERS = {"Comma (,)": ",", "Tab": "\t", "Pipe (|)": "|", "Semicolon (;)": ";"}

# Screen ke format naam se BigQuery ka format
FORMATS = {"CSV": "CSV", "JSON": "NEWLINE_DELIMITED_JSON", "Parquet": "PARQUET"}

# Upload ki hui file pehle is naam ki chhoti (1 din ki) table mein rakhi jaati hai
STAGE_PREFIX = "_aq_stage_"
STAGE_PATH_RE = re.compile(r"^bq-stage:([A-Za-z0-9_]{1,1024})\.(_aq_stage_[0-9a-f]{16})$")
GCS_RE = re.compile(r"^gs://([a-z0-9][a-z0-9._\-]{1,220})/([^\x00-\x1f\x7f]{1,1024})$")
COLUMN_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,299}$")
LOCATION_RE = re.compile(r"^[A-Za-z]{2,}(-[A-Za-z0-9]+){0,3}$")

STAGE_DAYS = 1


def _location(requested=""):
    """Naya dataset kis region mein bane. User ne chuna ho to wahi, warna GCP_LOCATION (jaise me-central2), warna US."""
    text = (requested or "").strip()
    if not text:
        text = (os.getenv("GCP_LOCATION") or "US").strip() or "US"
    # BigQuery mein US aur EU bade haroof mein, baaqi regions chhote haroof mein likhe jaate hain
    return text.upper() if text.lower() in ("us", "eu") else text.lower()


def _check_location(requested):
    """Khali theek hai (default istemal hoga). Warna region ka naam sahi shakal ka hona chahiye."""
    text = (requested or "").strip()
    if text and (len(text) > 40 or not LOCATION_RE.fullmatch(text)):
        raise ValueError("Pick a valid region for the new dataset.")


def _max_upload():
    try:
        mb = int(os.getenv("GCP_MAX_UPLOAD_MB", "200"))
    except ValueError:
        mb = 200
    return (mb if mb > 0 else 200) * 1024 * 1024


def _event(**data):
    """Ek progress event, ek line mein (NDJSON)."""
    return json.dumps(data) + "\n"


def _load_error(e):
    """Load ki galti ko seedhe lafzon mein. Pehchani hui galtiyan yahan, baaki service.friendly mein."""
    if isinstance(e, ValueError):
        return str(e)
    low = str(getattr(e, "message", "") or e).lower()
    if "storage.objects" in low:
        return "This key cannot read that file. Ask for the Storage Object Viewer role on the bucket."
    if "not found: uri" in low or "no matching files" in low:
        return "The file was not found in Google Cloud Storage. Check the path."
    if "different locations" in low or "not in the same location" in low or "same region" in low:
        return "The bucket and the dataset are in different regions. Use a dataset in the bucket's region."
    if "at most one source row" in low:
        return "The merge key is not unique in the file. Several rows share the same key."
    if "does not match" in low and "schema" in low:
        return "The columns in the file do not match the existing table."
    return friendly(e)


def _load_config(bigquery, file_format, has_header, delimiter):
    cfg = bigquery.LoadJobConfig(
        source_format=FORMATS[file_format],
        write_disposition=bigquery.WriteDisposition.WRITE_TRUNCATE,
        create_disposition=bigquery.CreateDisposition.CREATE_IF_NEEDED,
    )
    if file_format == "CSV":
        cfg.skip_leading_rows = 1 if has_header else 0
        cfg.field_delimiter = DELIMITERS.get(delimiter, ",")
        cfg.allow_quoted_newlines = True
        cfg.autodetect = True
    elif file_format == "JSON":
        cfg.autodetect = True
    return cfg


def _ensure_dataset(client, bigquery, project, dataset, location=""):
    """Dataset na ho to banata hai (Databricks ke CREATE SCHEMA IF NOT EXISTS jaisa).
    Dataset pehle se ho to uska region wahi rehta hai, location nazar-andaz."""
    from google.api_core import exceptions as gex

    ref = bigquery.DatasetReference(project, dataset)
    try:
        client.get_dataset(ref)
    except gex.NotFound:
        ds = bigquery.Dataset(ref)
        ds.location = _location(location)
        client.create_dataset(ds)
    return ref


def _set_expiry(client, ref, days=STAGE_DAYS):
    t = client.get_table(ref)
    t.expires = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=days)
    client.update_table(t, ["expires"])


def _drop(client, ref):
    try:
        client.delete_table(ref, not_found_ok=True)
    except Exception:
        pass


def _new_stage_name():
    return STAGE_PREFIX + secrets.token_hex(8)


class _BinaryFile:
    """Upload ki file ka sirf padhne wala rooplok. Server ki file ka mode 'w+b' hota hai, aur BigQuery
    use text file samajh kar mana kar deta hai ("Cannot upload files opened in text mode").
    Is rooplok par mode hota hi nahi, aur BigQuery ko sirf read, seek aur tell chahiye."""

    def __init__(self, f):
        self._f = f

    def read(self, *args):
        return self._f.read(*args)

    def seek(self, *args):
        return self._f.seek(*args)

    def tell(self):
        return self._f.tell()

    def readable(self):
        return True

    def seekable(self):
        return True


def upload_to_stage(project, key, catalog, schema, filename, fileobj,
                    file_format="CSV", has_header=True, delimiter="Comma (,)", location=""):
    """Upload ki hui file ko dataset mein 1 din ki chhoti table bana kar rakhta hai.
    Jawab: {ok, path, rows}. Path 'bq-stage:<dataset>.<table>' hota hai."""
    stage_ref = None
    client = None
    try:
        check_names(project, schema)
        if catalog != project:
            raise ValueError("Only the connected project can be used.")
        if file_format not in FORMATS:
            raise ValueError("Only CSV, JSON and Parquet files are supported right now.")
        _check_location(location)

        try:
            fileobj.seek(0, 2)
            size = fileobj.tell()
            fileobj.seek(0)
        except Exception:
            size = None
        if size == 0:
            raise ValueError("The file is empty.")
        if size is not None and size > _max_upload():
            raise ValueError(f"The file is larger than {_max_upload() // 1024**2} MB. Put it in Google Cloud Storage instead.")

        from google.cloud import bigquery

        client = get_client(project, key)
        ds_ref = _ensure_dataset(client, bigquery, project, schema, location)
        stage_ref = bigquery.TableReference(ds_ref, _new_stage_name())

        cfg = _load_config(bigquery, file_format, has_header, delimiter)
        job = client.load_table_from_file(_BinaryFile(fileobj), stage_ref, job_config=cfg, rewind=True)
        job.result(timeout=1800)
        _set_expiry(client, stage_ref)
        return {
            "ok": True,
            "path": f"bq-stage:{schema}.{stage_ref.table_id}",
            "rows": getattr(job, "output_rows", None),
        }
    except Exception as e:
        print("GCP upload error:", type(e).__name__)
        if client is not None and stage_ref is not None:
            _drop(client, stage_ref)
        return {"ok": False, "message": _load_error(e)}


def check_gcs_path(path):
    """Sirf shakal check hoti hai. File hai ya nahi, ye load ke waqt pata chalta hai."""
    if not GCS_RE.match(path or "") or (path or "").count("*") > 1:
        return {"ok": False, "message": "Use a path like gs://bucket/folder/file.csv (one * is allowed)."}
    return {"ok": True, "message": "The path looks right. The file is checked when the load starts."}


def _validate(project, req):
    """Galat input par message wapas deta hai, sahi ho to khali string."""
    if req.connection_type not in (UPLOAD_TYPE, GCS_TYPE):
        return "Only Upload from PC and Google Cloud Storage can be loaded right now."
    if req.file_format not in FORMATS:
        return "Only CSV, JSON and Parquet sources are supported right now."
    if req.catalog != project:
        return "Only the connected project can be used."
    try:
        check_names(project)
    except ValueError as e:
        return str(e)
    for part in (req.schema_name, req.table):
        if not DATASET_RE.match(part or ""):
            return "Dataset and table names can only use letters, numbers and underscores."
    if req.connection_type == UPLOAD_TYPE:
        m = STAGE_PATH_RE.match(req.path or "")
        if not m or m.group(1) != req.schema_name:
            return "The uploaded file is not available. Upload it again."
    else:
        if not GCS_RE.match(req.path or "") or req.path.count("*") > 1:
            return "Source path must look like gs://bucket/folder/file.csv."
    try:
        _check_location(getattr(req, "location", ""))
    except ValueError as e:
        return str(e)
    if req.write_mode not in MODE_LABELS:
        return "Unknown write mode."
    if req.write_mode == "Merge/Upsert" and not COLUMN_RE.match(req.merge_key or ""):
        return "Enter a valid merge key column."
    return ""


def _merge(client, bigquery, dest_ref, stage_ref, key_col):
    """Table mein chunni hui key par update ya naya row. Table na ho to pehli baar bana deta hai."""
    from google.api_core import exceptions as gex

    try:
        dest = client.get_table(dest_ref)
    except gex.NotFound:
        job = client.copy_table(
            stage_ref, dest_ref,
            job_config=bigquery.CopyJobConfig(write_disposition=bigquery.WriteDisposition.WRITE_EMPTY),
        )
        job.result(timeout=600)
        return

    stage = client.get_table(stage_ref)
    file_cols = [f.name for f in stage.schema]
    dest_names = {f.name.lower(): f.name for f in dest.schema}

    key_file = next((n for n in file_cols if n.lower() == key_col.lower()), None)
    if key_file is None:
        raise ValueError(f"The merge key column {key_col} is not in the file.")
    if key_file.lower() not in dest_names:
        raise ValueError(f"The merge key column {key_col} is not in the table.")
    extra = [n for n in file_cols if n.lower() not in dest_names]
    if extra:
        raise ValueError("The file has columns that are not in the table: " + ", ".join(extra[:5]) + ".")

    def col(name):
        return "`" + name.replace("\\", "\\\\").replace("`", "\\`") + "`"

    t_key, s_key = col(dest_names[key_file.lower()]), col(key_file)
    updates = [
        f"{col(dest_names[n.lower()])} = _s.{col(n)}"
        for n in file_cols if n.lower() != key_file.lower()
    ]
    insert_cols = ", ".join(col(dest_names[n.lower()]) for n in file_cols)
    insert_vals = ", ".join(f"_s.{col(n)}" for n in file_cols)

    sql = (
        f"MERGE {q(dest_ref.project, dest_ref.dataset_id, dest_ref.table_id)} AS _t "
        f"USING {q(stage_ref.project, stage_ref.dataset_id, stage_ref.table_id)} AS _s "
        f"ON _t.{t_key} = _s.{s_key} "
    )
    if updates:
        sql += "WHEN MATCHED THEN UPDATE SET " + ", ".join(updates) + " "
    sql += f"WHEN NOT MATCHED THEN INSERT ({insert_cols}) VALUES ({insert_vals})"
    run_query(client, sql)


def stream_load(project, key, req):
    """Load ko stages mein chalata hai. Har stage shuru hone par ek event jata hai:
    {"type": "stage", "label": ..., "percent": ab tak kitna ho chuka}
    Aakhir mein {"type": "done", ...} jata hai."""
    problem = _validate(project, req)
    if problem:
        yield _event(type="done", ok=False, message=problem)
        return

    own_stage = None      # jo stage table is load ne banayi, aakhir mein hata di jaati hai
    client = None
    try:
        yield _event(type="stage", label="Connecting to Google Cloud", percent=5)
        from google.api_core import exceptions as gex
        from google.cloud import bigquery

        client = get_client(project, key)

        yield _event(type="stage", label="Preparing the dataset", percent=15)
        ds_ref = _ensure_dataset(client, bigquery, project, req.schema_name, getattr(req, "location", ""))
        dest_ref = bigquery.TableReference(ds_ref, req.table)

        if req.connection_type == UPLOAD_TYPE:
            stage_ref = bigquery.TableReference(ds_ref, STAGE_PATH_RE.match(req.path).group(2))
            try:
                client.get_table(stage_ref)
            except gex.NotFound:
                raise ValueError("The uploaded file has expired. Upload it again.") from None
        else:
            yield _event(type="stage", label="Reading the file from Google Cloud Storage", percent=30)
            stage_ref = bigquery.TableReference(ds_ref, _new_stage_name())
            own_stage = stage_ref
            cfg = _load_config(bigquery, req.file_format, req.has_header, req.delimiter)
            client.load_table_from_uri(req.path, stage_ref, job_config=cfg).result(timeout=1800)
            _set_expiry(client, stage_ref)

        yield _event(type="stage", label=MODE_LABELS[req.write_mode], percent=55)
        if req.write_mode == "Merge/Upsert":
            _merge(client, bigquery, dest_ref, stage_ref, req.merge_key)
        else:
            disposition = (
                bigquery.WriteDisposition.WRITE_TRUNCATE
                if req.write_mode == "Overwrite"
                else bigquery.WriteDisposition.WRITE_APPEND
            )
            client.copy_table(
                stage_ref, dest_ref,
                job_config=bigquery.CopyJobConfig(write_disposition=disposition),
            ).result(timeout=600)

        yield _event(type="stage", label="Counting rows", percent=90)
        rows = list(run_query(client, f"SELECT COUNT(*) AS n FROM {q(project, req.schema_name, req.table)}"))[0][0]

        yield _event(
            type="done",
            ok=True,
            message="Data saved to BigQuery table.",
            table=f"{project}.{req.schema_name}.{req.table}",
            rows=rows,
            percent=100,
        )
    except Exception as e:
        print("GCP load error:", type(e).__name__)
        yield _event(type="done", ok=False, message=_load_error(e))
    finally:
        if client is not None and own_stage is not None:
            _drop(client, own_stage)