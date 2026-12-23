import datetime
import json
import math
import re

from app.agents.gcp.explore import _only_project, _type_text
from app.agents.gcp.service import (
    MAX_BYTES,
    check_names,
    estimate_bytes,
    friendly,
    get_client,
    q,
    run_query,
)

FULL_LIMIT = 5_000_000          # isse chhoti table par auto mode poora scan karta hai
SAMPLE_ROWS = 1_000_000         # sample mode mein itni rows dekhi jati hain
EXACT_DISTINCT_LIMIT = 1_000_000
MAX_COLUMNS = 200
NULL_WARN_PERCENT = 20
TYPE_LIKE_PERCENT = 95
MAX_CELL = 300                  # preview mein ek khane ka zyada se zyada text

NUMERIC = {"int64", "float64", "numeric", "bignumeric"}
TEXT = {"string"}
DATES = {"date"}
STAMPS = {"timestamp", "datetime"}
# Inn types par distinct gina ja sakta hai. Baqi (array, struct, json, geography...) par nahi.
DISTINCT_OK = NUMERIC | TEXT | DATES | STAMPS | {"bool", "bytes", "time"}
NOW = {"date": "CURRENT_DATE()", "timestamp": "CURRENT_TIMESTAMP()", "datetime": "CURRENT_DATETIME()"}

ALIAS = "_aq_t"                 # table ka alias, taake column ke naam se na takraye


def _qc(name):
    """Column ka naam backticks mein (andar ke backtick aur backslash escape kar ke)."""
    return "`" + name.replace("\\", "\\\\").replace("`", "\\`") + "`"


def _base(type_text):
    """'numeric' se 'numeric', 'array<int64>' se 'array'."""
    return re.split(r"[(<\s]", type_text or "")[0].lower()


def _int(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return 0


def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _names(items, limit=4):
    items = list(items)
    shown = ", ".join(items[:limit])
    extra = len(items) - limit
    return f"{shown} and {extra} more" if extra > 0 else shown


def _verb(items, one, many):
    return one if len(list(items)) == 1 else many


def _check(cid, category, title, status, detail):
    return {"id": cid, "category": category, "title": title, "status": status, "detail": detail}


def _one_row(client, sql):
    """Ek row wali query ka jawab dict mein (naam chhote haroof mein)."""
    rows = list(run_query(client, sql))
    if not rows:
        return {}
    return {k.lower(): v for k, v in rows[0].items()}


def _profile_sql(cols, exact, source):
    """Saari profiling ek hi query mein."""
    parts = ["COUNT(*) AS total"]
    for i, (cname, ctype) in enumerate(cols):
        c = _qc(cname)
        base = _base(ctype)
        parts.append(f"COUNTIF({c} IS NULL) AS n{i}")
        if base in DISTINCT_OK:
            fn = f"COUNT(DISTINCT {c})" if (exact or base == "bool") else f"APPROX_COUNT_DISTINCT({c})"
            parts.append(f"{fn} AS d{i}")
        if base in TEXT:
            parts.append(f"COUNTIF(TRIM({c}) = '') AS b{i}")
            parts.append(f"MIN(LENGTH({c})) AS lmin{i}")
            parts.append(f"MAX(LENGTH({c})) AS lmax{i}")
            parts.append(
                f"COUNTIF(TRIM({c}) != '' AND SAFE_CAST({c} AS FLOAT64) IS NOT NULL) AS num{i}"
            )
            parts.append(
                f"COUNTIF(TRIM({c}) != '' AND SAFE_CAST({c} AS FLOAT64) IS NULL "
                f"AND SAFE_CAST({c} AS DATE) IS NOT NULL) AS dt{i}"
            )
        elif base in NUMERIC:
            parts.append(f"CAST(MIN({c}) AS STRING) AS mn{i}")
            parts.append(f"CAST(MAX({c}) AS STRING) AS mx{i}")
            parts.append(f"AVG(CAST({c} AS FLOAT64)) AS av{i}")
            parts.append(f"STDDEV_POP(CAST({c} AS FLOAT64)) AS sd{i}")
        elif base in DATES or base in STAMPS:
            parts.append(f"CAST(MIN({c}) AS STRING) AS mn{i}")
            parts.append(f"CAST(MAX({c}) AS STRING) AS mx{i}")
            parts.append(f"COUNTIF({c} > {NOW[base]}) AS fut{i}")
    return f"SELECT {', '.join(parts)} FROM {source}"


def _reach_sql(cols, full):
    """Sirf andaza lagane ke liye: wahi columns padhti hai jo profiling padhegi."""
    items = [f"COUNTIF({_qc(n)} IS NULL)" for n, _ in cols] or ["COUNT(*)"]
    return f"SELECT {', '.join(items)} FROM {full} AS {ALIAS}"


def _over_limit_message():
    gb = round(MAX_BYTES / 1024**3, 1)
    return f"This would scan more than the safety limit of {gb} GB. Use a sample, or raise GCP_MAX_BYTES_BILLED."


def _choose_sampling(mode, can_sample, total, reach):
    """Poora scan ya sample. Had se bada ho aur sample na ho sake to ValueError."""
    if mode == "full":
        sampled = False
    elif mode == "sample":
        sampled = can_sample and total > SAMPLE_ROWS
    else:
        sampled = can_sample and total > FULL_LIMIT
    if mode != "full" and can_sample and not sampled and reach and reach > MAX_BYTES // 2:
        sampled = True
    if not sampled and reach and reach > MAX_BYTES:
        raise ValueError(_over_limit_message())
    return sampled


def _sample_percent(total, reach):
    """Table ka kitna hissa (percent) sample mein liya jaye."""
    percent = SAMPLE_ROWS * 100.0 / total
    if reach:
        percent = min(percent, (MAX_BYTES // 2) * 100.0 / reach)
    return max(0.0001, min(100.0, percent))


def table_quality(project, key, catalog, schema, table, mode="auto"):
    """Table ki quality: 10 checks, 4 groups. mode: auto, sample ya full."""
    try:
        check_names(project, schema, table)
        _only_project(project, catalog)
        if mode not in ("auto", "sample", "full"):
            mode = "auto"
        from google.cloud import bigquery

        client = get_client(project, key)
        full = q(project, schema, table)
        name = f"{project}.{schema}.{table}"

        info = client.get_table(bigquery.TableReference(bigquery.DatasetReference(project, schema), table))
        if info.require_partition_filter:
            raise ValueError(
                "This table needs a partition filter in every query, so it cannot be checked as a whole."
            )
        cols = [(f.name, _type_text(f)) for f in (info.schema or [])]
        capped = len(cols) > MAX_COLUMNS
        cols = cols[:MAX_COLUMNS]

        total = _int(_one_row(client, f"SELECT COUNT(*) AS total FROM {full}").get("total"))

        if total == 0:
            return {
                "ok": True, "table": name, "rows": 0, "scanned_rows": 0,
                "mode": "full", "sampled": False, "exact_distinct": True,
                "column_count": len(cols), "columns_capped": capped,
                "duplicates": 0, "duplicates_note": "",
                "columns": [
                    {"name": n, "type": t, "nulls": 0, "null_percent": 0,
                     "distinct": 0, "is_key": False, "stats": {}}
                    for n, t in cols
                ],
                "checks": [],
                "summary": {"passed": 0, "warnings": 1, "info": 0, "skipped": 0},
                "issues": ["The table is empty."],
            }

        # Sample sirf asli (native) table par ho sakta hai. View aur external table poori padhi jaati hain.
        can_sample = info.table_type == "TABLE"

        # Poora scan kitna padhega (dry run, muft)
        try:
            reach = estimate_bytes(client, _reach_sql(cols, full))
        except Exception:
            reach = None
        sampled = _choose_sampling(mode, can_sample, total, reach)

        def run_profile(use_sample):
            if use_sample:
                percent = _sample_percent(total, reach)
                source = f"{full} AS {ALIAS} TABLESAMPLE SYSTEM ({percent:.6f} PERCENT)"
                expected = SAMPLE_ROWS
            else:
                source = f"{full} AS {ALIAS}"
                expected = total
            exact = expected <= EXACT_DISTINCT_LIMIT
            return source, exact, _one_row(client, _profile_sql(cols, exact, source))

        source, exact, values = run_profile(sampled)
        scanned = _int(values.get("total"))
        if sampled and scanned == 0:
            # Sample ne koi row nahi di (bohat chhota hissa). Poora scan, jab tak had ke andar ho.
            sampled = False
            if reach and reach > MAX_BYTES:
                raise ValueError(_over_limit_message())
            source, exact, values = run_profile(False)
            scanned = _int(values.get("total"))

        # Har column ka hisaab
        columns = []
        blanks, as_number, as_date, constants, keys, future = [], [], [], [], [], []
        num_stats = {}
        has_text = has_date = False

        for i, (cname, ctype) in enumerate(cols):
            base = _base(ctype)
            nulls = _int(values.get(f"n{i}"))
            raw_distinct = values.get(f"d{i}")
            distinct = _int(raw_distinct) if raw_distinct is not None else None
            stats = {}

            if base in TEXT:
                has_text = True
                blank = _int(values.get(f"b{i}"))
                nonblank = scanned - nulls - blank
                stats = {
                    "blank": blank,
                    "min_length": values.get(f"lmin{i}"),
                    "max_length": values.get(f"lmax{i}"),
                }
                if blank:
                    blanks.append((cname, blank))
                if nonblank > 0:
                    if _int(values.get(f"num{i}")) * 100 >= TYPE_LIKE_PERCENT * nonblank:
                        as_number.append(cname)
                    elif _int(values.get(f"dt{i}")) * 100 >= TYPE_LIKE_PERCENT * nonblank:
                        as_date.append(cname)
            elif base in NUMERIC:
                av, sd = _num(values.get(f"av{i}")), _num(values.get(f"sd{i}"))
                stats = {
                    "min": values.get(f"mn{i}"),
                    "max": values.get(f"mx{i}"),
                    "mean": round(av, 2) if av is not None else None,
                }
                if av is not None and sd:
                    num_stats[i] = (av, sd)
            elif base in DATES or base in STAMPS:
                has_date = True
                stats = {"min": values.get(f"mn{i}"), "max": values.get(f"mx{i}")}
                f = _int(values.get(f"fut{i}"))
                if f:
                    future.append((cname, f))

            is_key = bool(
                exact and distinct is not None and nulls == 0 and scanned > 1 and distinct == scanned
            )
            if is_key:
                keys.append(cname)
            if distinct == 1 and scanned > 1:
                constants.append(cname)

            columns.append({
                "name": cname,
                "type": ctype,
                "nulls": nulls,
                "null_percent": round(nulls * 100 / scanned, 1) if scanned else 0,
                "distinct": distinct,
                "is_key": is_key,
                "stats": {k: v for k, v in stats.items() if v is not None},
            })

        # Duplicate rows (sirf poore scan par reliable). Har row ko JSON text bana kar gintay hain,
        # taake array, struct jaise columns wali tables par bhi chale.
        duplicates = None
        duplicates_note = ""
        if sampled:
            duplicates_note = "Needs a full scan to be reliable."
        else:
            try:
                row = _one_row(
                    client,
                    f"SELECT COUNT(*) - COUNT(DISTINCT TO_JSON_STRING({ALIAS})) AS dups FROM {full} AS {ALIAS}",
                )
                duplicates = max(0, _int(row.get("dups")))
            except Exception as e:
                duplicates_note = (
                    "Skipped to stay under the scan limit."
                    if "safety limit" in friendly(e)
                    else "Could not be checked for this table."
                )

        # Extreme values (doosri query). Sample mode mein BigQuery naya sample leta hai,
        # isliye ye ginti andaza hai.
        outliers = []
        outliers_ok = True
        if num_stats:
            try:
                oparts = [
                    f"COUNTIF(ABS(CAST({_qc(cols[i][0])} AS FLOAT64) - ({av!r})) > {3 * sd!r}) AS o{i}"
                    for i, (av, sd) in num_stats.items()
                ]
                ovals = _one_row(client, f"SELECT {', '.join(oparts)} FROM {source}")
                for i in num_stats:
                    cnt = _int(ovals.get(f"o{i}"))
                    if cnt > 0:
                        outliers.append((cols[i][0], cnt))
            except Exception:
                outliers_ok = False

        # Table kab aakhri baar badli (sirf asli table ka waqt bharosay ka hai)
        modified = info.modified if info.table_type == "TABLE" else None

        # ---------------- Checks ----------------
        checks = []

        # Completeness
        heavy = [c for c in columns if c["null_percent"] >= NULL_WARN_PERCENT]
        if heavy:
            texts = [
                f"{c['name']} is completely empty" if c["nulls"] == scanned
                else f"{c['name']} is {c['null_percent']}% empty"
                for c in heavy
            ]
            checks.append(_check("nulls", "Completeness", "Empty values", "warn", _names(texts, 3) + "."))
        else:
            checks.append(_check(
                "nulls", "Completeness", "Empty values", "pass",
                f"No column is more than {NULL_WARN_PERCENT}% empty."
            ))

        if not has_text:
            checks.append(_check("blanks", "Completeness", "Blank text", "skipped", "No text columns."))
        elif blanks:
            checks.append(_check(
                "blanks", "Completeness", "Blank text", "warn",
                "Blank text values in " + _names([f"{n} ({c})" for n, c in blanks]) + "."
            ))
        else:
            checks.append(_check("blanks", "Completeness", "Blank text", "pass", "No blank text values."))

        # Uniqueness
        if duplicates is None:
            checks.append(_check("duplicates", "Uniqueness", "Duplicate rows", "skipped", duplicates_note))
        elif duplicates > 0:
            checks.append(_check(
                "duplicates", "Uniqueness", "Duplicate rows", "warn",
                f"{duplicates:,} duplicate row{'' if duplicates == 1 else 's'}."
            ))
        else:
            checks.append(_check("duplicates", "Uniqueness", "Duplicate rows", "pass", "No duplicate rows."))

        if not exact:
            checks.append(_check("keys", "Uniqueness", "Key columns", "skipped", "Skipped on large tables."))
        elif keys:
            checks.append(_check(
                "keys", "Uniqueness", "Key columns", "info",
                f"{_names(keys)} {_verb(keys, 'is', 'are')} unique in every row, so can be used as a key."
            ))
        else:
            checks.append(_check(
                "keys", "Uniqueness", "Key columns", "info", "No single column is unique in every row."
            ))

        if constants:
            checks.append(_check(
                "constants", "Uniqueness", "Constant columns", "warn",
                f"{_names(constants)} {_verb(constants, 'has', 'have')} the same value in every row."
            ))
        else:
            checks.append(_check(
                "constants", "Uniqueness", "Constant columns", "pass", "Every column has more than one value."
            ))

        # Validity
        if not has_text:
            checks.append(_check("num_text", "Validity", "Numbers stored as text", "skipped", "No text columns."))
            checks.append(_check("date_text", "Validity", "Dates stored as text", "skipped", "No text columns."))
        else:
            if as_number:
                checks.append(_check(
                    "num_text", "Validity", "Numbers stored as text", "warn",
                    f"{_names(as_number)} {_verb(as_number, 'looks', 'look')} like numbers but "
                    f"{_verb(as_number, 'is', 'are')} stored as text."
                ))
            else:
                checks.append(_check(
                    "num_text", "Validity", "Numbers stored as text", "pass", "No text column holds only numbers."
                ))
            if as_date:
                checks.append(_check(
                    "date_text", "Validity", "Dates stored as text", "warn",
                    f"{_names(as_date)} {_verb(as_date, 'looks', 'look')} like dates but "
                    f"{_verb(as_date, 'is', 'are')} stored as text."
                ))
            else:
                checks.append(_check(
                    "date_text", "Validity", "Dates stored as text", "pass", "No text column holds only dates."
                ))

        if not num_stats:
            checks.append(_check("outliers", "Validity", "Extreme values", "skipped", "No numeric columns to compare."))
        elif not outliers_ok:
            checks.append(_check("outliers", "Validity", "Extreme values", "skipped", "Could not be checked for this table."))
        elif outliers:
            checks.append(_check(
                "outliers", "Validity", "Extreme values", "info",
                "Values far from the average (over 3 standard deviations) in "
                + _names([f"{n} ({c})" for n, c in outliers]) + "."
            ))
        else:
            checks.append(_check("outliers", "Validity", "Extreme values", "pass", "No extreme values found."))

        if not has_date:
            checks.append(_check("future", "Validity", "Future dates", "skipped", "No date columns."))
        elif future:
            checks.append(_check(
                "future", "Validity", "Future dates", "warn",
                "Dates in the future in " + _names([f"{n} ({c})" for n, c in future]) + "."
            ))
        else:
            checks.append(_check("future", "Validity", "Future dates", "pass", "No dates in the future."))

        # Freshness
        if modified is None:
            checks.append(_check("freshness", "Freshness", "Last updated", "skipped", "Update time is not available."))
        else:
            days = (datetime.datetime.now(datetime.timezone.utc) - modified).days
            when = "today" if days <= 0 else "1 day ago" if days == 1 else f"{days} days ago"
            checks.append(_check("freshness", "Freshness", "Last updated", "info", f"Last updated {when}."))

        summary = {
            "passed": sum(1 for c in checks if c["status"] == "pass"),
            "warnings": sum(1 for c in checks if c["status"] == "warn"),
            "info": sum(1 for c in checks if c["status"] == "info"),
            "skipped": sum(1 for c in checks if c["status"] == "skipped"),
        }

        return {
            "ok": True,
            "table": name,
            "rows": total,
            "scanned_rows": scanned,
            "mode": "sample" if sampled else "full",
            "sampled": sampled,
            "exact_distinct": exact,
            "column_count": len(columns),
            "columns_capped": capped,
            "duplicates": duplicates,
            "duplicates_note": duplicates_note,
            "columns": columns,
            "checks": checks,
            "summary": summary,
            "issues": [c["detail"] for c in checks if c["status"] == "warn"],
        }
    except Exception as e:
        print("GCP quality error:", type(e).__name__)
        return {"ok": False, "message": friendly(e)}


def estimate_scan(project, key, catalog, schema, table, mode="auto"):
    """Quality check kitna data padhega (andaza, muft dry run). Check chalane se pehle user ko dikhane ke liye.
    Jawab: {ok, bytes, limit_bytes, will_sample, over_limit, rows}. bytes None ho to andaza nahi lag saka."""
    try:
        check_names(project, schema, table)
        _only_project(project, catalog)
        if mode not in ("auto", "sample", "full"):
            mode = "auto"
        from google.cloud import bigquery

        client = get_client(project, key)
        full = q(project, schema, table)
        info = client.get_table(bigquery.TableReference(bigquery.DatasetReference(project, schema), table))
        if info.require_partition_filter:
            raise ValueError(
                "This table needs a partition filter in every query, so it cannot be checked as a whole."
            )
        cols = [(f.name, _type_text(f)) for f in (info.schema or [])][:MAX_COLUMNS]
        can_sample = info.table_type == "TABLE"
        total = info.num_rows if can_sample else None

        out = {"ok": True, "bytes": None, "limit_bytes": MAX_BYTES, "will_sample": False,
               "over_limit": False, "rows": total}
        if total == 0:
            out["bytes"] = 0
            return out

        try:
            reach = estimate_bytes(client, _reach_sql(cols, full))
        except Exception:
            return out

        try:
            sampled = _choose_sampling(mode, can_sample, total or 0, reach)
        except ValueError:
            out.update(bytes=reach, over_limit=True)
            return out

        # Extreme values wali query sirf number wale columns padhti hai
        numeric = [c for c in cols if _base(c[1]) in NUMERIC]
        try:
            more = estimate_bytes(client, _reach_sql(numeric, full)) if numeric else 0
        except Exception:
            more = reach if numeric else 0

        if sampled:
            frac = _sample_percent(total or SAMPLE_ROWS, reach) / 100.0
            est = (reach + more) * frac          # duplicates sample mein nahi dekhe jaate
        else:
            try:
                dups = estimate_bytes(
                    client, f"SELECT COUNT(*) - COUNT(DISTINCT TO_JSON_STRING({ALIAS})) AS dups FROM {full} AS {ALIAS}"
                )
            except Exception:
                dups = reach
            est = reach + dups + more
        out.update(bytes=int(est), will_sample=sampled)
        return out
    except Exception as e:
        print("GCP estimate error:", type(e).__name__)
        return {"ok": False, "message": friendly(e)}


def _cell(v):
    """Preview ka ek khana: text ya None, taake JSON mein hamesha chale."""
    if v is None:
        return None
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (datetime.datetime, datetime.date, datetime.time)):
        text = v.isoformat()
    elif isinstance(v, (bytes, bytearray)):
        text = f"<{len(v)} bytes>"
    elif isinstance(v, (dict, list, tuple)):
        try:
            text = json.dumps(v, default=str, ensure_ascii=False)
        except Exception:
            text = str(v)
    else:
        text = str(v)
    return text if len(text) <= MAX_CELL else text[:MAX_CELL] + "..."


def table_preview(project, key, catalog, schema, table, limit=10):
    """Table ki pehli kuch rows. Asli table par muft (query nahi chalti)."""
    try:
        check_names(project, schema, table)
        _only_project(project, catalog)
        limit = max(1, min(int(limit), 50))
        from google.cloud import bigquery

        client = get_client(project, key)
        info = client.get_table(bigquery.TableReference(bigquery.DatasetReference(project, schema), table))
        columns = [f.name for f in (info.schema or [])]

        if info.table_type == "TABLE":
            rows = client.list_rows(info, max_results=limit)
        else:
            if info.require_partition_filter:
                raise ValueError("This table needs a partition filter in every query, so it cannot be previewed.")
            rows = run_query(client, f"SELECT * FROM {q(project, schema, table)} LIMIT {limit}")

        out = []
        for r in rows:
            out.append([_cell(v) for v in r.values()])
            if len(out) >= limit:
                break
        return {"ok": True, "columns": columns, "rows": out}
    except Exception as e:
        print("GCP preview error:", type(e).__name__)
        return {"ok": False, "message": friendly(e)}