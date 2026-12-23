import datetime

from app.agents.gcp.service import MAX_DATASETS, check_names, friendly, get_client

MAX_TABLES = 500

# BigQuery ke table types ko wahi naam dete hain jo screen pehle se jaanti hai
TYPES = {
    "TABLE": "MANAGED",
    "EXTERNAL": "EXTERNAL",
    "VIEW": "VIEW",
    "MATERIALIZED_VIEW": "MATERIALIZED_VIEW",
}

# BigQuery ke purane type naam se aaj ke naam
TYPE_NAMES = {
    "INTEGER": "int64",
    "FLOAT": "float64",
    "BOOLEAN": "bool",
    "RECORD": "struct",
}

PUBLIC = {
    "allUsers": "All users",
    "allAuthenticatedUsers": "All authenticated users",
}

OWNER_ROLES = {"OWNER", "roles/bigquery.dataOwner"}
OWNER_KINDS = {"userByEmail", "groupByEmail", "domain"}


def _ts(dt):
    if not dt:
        return ""
    try:
        return dt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    except Exception:
        return ""


def _day(dt):
    if not dt:
        return ""
    try:
        return dt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%d UTC")
    except Exception:
        return ""


def _type_text(field):
    base = TYPE_NAMES.get(field.field_type, (field.field_type or "").lower())
    return f"array<{base}>" if field.mode == "REPEATED" else base


def _only_project(project, catalog):
    if catalog != project:
        raise ValueError("Only datasets of the connected project can be opened.")


def list_projects(project, key):
    """Project ke saare datasets. Har dataset ek 'project' hai (screen ki zubaan mein)."""
    try:
        check_names(project)
        client = get_client(project, key)
        projects = [
            {"catalog": project, "schema": d.dataset_id, "name": f"{project}.{d.dataset_id}"}
            for d in client.list_datasets(max_results=MAX_DATASETS)
        ]
        projects.sort(key=lambda p: p["name"].lower())
        return {"ok": True, "projects": projects}
    except Exception as e:
        print("GCP projects error:", type(e).__name__)
        return {"ok": False, "projects": [], "message": friendly(e)}


def list_tables(project, key, catalog, schema):
    """Ek dataset ki saari tables (naam aur type)."""
    try:
        check_names(project, schema)
        _only_project(project, catalog)
        from google.cloud import bigquery

        client = get_client(project, key)
        ref = bigquery.DatasetReference(project, schema)
        tables = []
        for t in client.list_tables(ref, max_results=MAX_TABLES + 1):
            tables.append({"name": t.table_id, "type": TYPES.get(t.table_type, t.table_type or "")})
        capped = len(tables) > MAX_TABLES
        tables = tables[:MAX_TABLES]
        tables.sort(key=lambda t: t["name"].lower())
        return {"ok": True, "tables": tables, "capped": capped}
    except Exception as e:
        print("GCP tables error:", type(e).__name__)
        return {"ok": False, "tables": [], "message": friendly(e)}


def _owner(labels, dataset):
    """BigQuery mein table ka owner nahi hota: label 'owner', warna dataset ka owner."""
    for k, v in (labels or {}).items():
        if k.lower() == "owner" and v:
            return v, False
    if dataset is not None:
        for entry in dataset.access_entries or []:
            if entry.role in OWNER_ROLES and entry.entity_type in OWNER_KINDS and entry.entity_id:
                return str(entry.entity_id), True
    return "", False


def _extra(table, dataset):
    """GCP ki apni khaas maloomat, jo Databricks mein nahi hoti. Khali cheezein nahi dikhti."""
    rows = []

    def add(label, value):
        if value not in (None, ""):
            rows.append({"label": label, "value": str(value)})

    add("Region", table.location)
    add("Rows", f"{table.num_rows:,}" if table.num_rows is not None else "")

    tp = table.time_partitioning
    rp = table.range_partitioning
    if tp is not None:
        text = f"{tp.field or 'ingestion time'} ({(tp.type_ or 'DAY').lower()})"
    elif rp is not None:
        text = f"{rp.field} (range)"
    else:
        text = ""
    if text and table.require_partition_filter:
        text += ", filter required"
    add("Partitioned by", text)

    add("Clustered by", ", ".join(table.clustering_fields or []))
    add("Expires", _day(table.expires))

    if table.encryption_configuration is not None and table.encryption_configuration.kms_key_name:
        add("Encryption", "Your own key (CMEK)")
    else:
        add("Encryption", "Google-managed key")

    if dataset is not None and getattr(dataset, "max_time_travel_hours", None):
        add("Time travel", f"{dataset.max_time_travel_hours} hours")
    return rows


def table_details(project, key, catalog, schema, table):
    """Table ki metadata aur governance: owner, size, labels, permissions, masle."""
    try:
        check_names(project, schema, table)
        _only_project(project, catalog)
        from google.cloud import bigquery

        client = get_client(project, key)
        dataset_ref = bigquery.DatasetReference(project, schema)
        t = client.get_table(bigquery.TableReference(dataset_ref, table))
        full = f"{project}.{schema}.{table}"

        notes = []
        dataset = None
        try:
            dataset = client.get_dataset(dataset_ref)
        except Exception:
            notes.append("The dataset could not be read, so the owner and dataset access were skipped.")

        owner, from_dataset = _owner(t.labels, dataset)
        if from_dataset:
            notes.append("BigQuery tables have no owner. The owner shown is the dataset owner.")

        external = t.table_type == "EXTERNAL"
        ext = t.external_data_configuration
        details = {
            "owner": owner,
            "type": TYPES.get(t.table_type, t.table_type or ""),
            "format": (ext.source_format if external and ext is not None else "BigQuery") or "",
            "created_at": _ts(t.created),
            "created_by": "",
            "updated_at": _ts(t.modified),
            "updated_by": "",
            "comment": t.description or "",
            "location": ", ".join((ext.source_uris or [])[:3]) if external and ext is not None else "",
            "size_bytes": t.num_bytes,
            "files": None,
            "extra": _extra(t, dataset),
        }

        columns = []
        protected = 0
        for f in t.schema or []:
            columns.append({"name": f.name, "type": _type_text(f), "comment": f.description or ""})
            if f.policy_tags is not None and f.policy_tags.names:
                protected += 1

        # Labels tags ban jaate hain. Expiry aur policy tags ko bhi tag dikhate hain,
        # taake retention aur sensitivity ke checks unhein pehchan sakein.
        tags = [{"name": k, "value": v} for k, v in sorted((t.labels or {}).items())]
        if t.expires:
            tags.append({"name": "expires", "value": _day(t.expires)})
        if protected:
            tags.append({
                "name": "policy_tags (column-level sensitivity)",
                "value": f"{protected} of {len(columns)} columns",
            })

        # Table ki apni permissions (IAM)
        grants = []
        try:
            by = {}
            for b in client.get_iam_policy(t).bindings or []:
                role = str(b.get("role", "")).replace("roles/", "")
                for m in b.get("members", []):
                    by.setdefault(PUBLIC.get(m, m), set()).add(role)
            grants = [{"principal": p, "privileges": sorted(v)} for p, v in sorted(by.items())]
        except Exception:
            notes.append("Permissions could not be read. You may need the bigquery.tables.getIamPolicy permission.")

        # Dataset ki taraf se sab ko khuli ijazat
        dataset_public = []
        if dataset is not None:
            for entry in dataset.access_entries or []:
                if entry.entity_id in PUBLIC and entry.entity_type in ("specialGroup", "iamMember"):
                    dataset_public.append(PUBLIC[entry.entity_id])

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
            if g["principal"] == "All users":
                findings.append("Anyone on the internet (all users) can access this table.")
            elif g["principal"] == "All authenticated users":
                findings.append("Anyone with a Google account (all authenticated users) can access this table.")
        for who in sorted(set(dataset_public)):
            findings.append(f"The dataset gives access to {who.lower()}, so this table can be reached too.")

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
    except Exception as e:
        print("GCP details error:", type(e).__name__)
        return {"ok": False, "message": friendly(e)}