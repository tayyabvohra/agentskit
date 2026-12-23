import datetime
import math
import re

from app.agents.databricks.service import (
    NAME_RE,
    _get_warehouse_id,
    _run_sql,
    _workspace,
)

FULL_LIMIT = 5_000_000          # isse chhoti table par auto mode poora scan karta hai
SAMPLE_ROWS = 1_000_000         # sample mode mein itni rows dekhi jati hain
EXACT_DISTINCT_LIMIT = 1_000_000
MAX_COLUMNS = 200
NULL_WARN_PERCENT = 20
TYPE_LIKE_PERCENT = 95
SAMPLE_SEED = 42

# Databricks ke apne banaye hue columns, jo checks mein nahi ginte
SYSTEM_COLUMNS = {"_rescued_data"}

NUMERIC = {"tinyint", "smallint", "int", "bigint", "float", "double", "decimal", "byte", "short", "long"}
TEXT = {"string", "varchar", "char"}
DATES = {"date"}
STAMPS = {"timestamp", "timestamp_ntz"}
SKIP_DISTINCT = {"array", "map", "struct", "variant", "binary", "interval", "object"}


def _check_name(catalog, schema, table):
    for part in (catalog, schema, table):
        if not NAME_RE.match(part or ""):
            raise ValueError("Invalid table name.")


def _q(name):
    """Column ya table ka naam backticks mein (andar ke backtick double kar ke)."""
    return "`" + name.replace("`", "``") + "`"


def _base(type_text):
    """'decimal(10,2)' se 'decimal', 'array<int>' se 'array'."""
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


def _last_modified(w, wid, full, info):
    """Table kab aakhri baar badli: pehle Delta ka lastModified, warna Unity Catalog ka updated_at."""
    try:
        res = _run_sql(w, wid, f"DESCRIBE DETAIL {full}")
        names = [c.name.lower() for c in res.manifest.schema.columns]
        row = dict(zip(names, res.result.data_array[0]))
        raw = str(row.get("lastmodified") or "")[:19].replace("T", " ")
        return datetime.datetime.strptime(raw, "%Y-%m-%d %H:%M:%S").replace(tzinfo=datetime.timezone.utc)
    except Exception:
        pass
    if info.updated_at:
        try:
            return datetime.datetime.fromtimestamp(info.updated_at / 1000, tz=datetime.timezone.utc)
        except Exception:
            return None
    return None


def table_quality(host, token, catalog, schema, table, mode="auto"):
    """Table ki quality: 10 checks, 4 groups. mode: auto, sample ya full."""
    try:
        _check_name(catalog, schema, table)
        if mode not in ("auto", "sample", "full"):
            mode = "auto"
        w = _workspace(host, token)
        wid = _get_warehouse_id(w)
        full = f"{_q(catalog)}.{_q(schema)}.{_q(table)}"
        name = f"{catalog}.{schema}.{table}"

        info = w.tables.get(full_name=name)
        cols = [(c.name, (c.type_text or "").lower()) for c in (info.columns or [])]
        capped = len(cols) > MAX_COLUMNS
        cols = cols[:MAX_COLUMNS]
        cols = [c for c in cols if c[0] not in SYSTEM_COLUMNS]

        total = _int(_run_sql(w, wid, f"SELECT COUNT(*) FROM {full}").result.data_array[0][0])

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

        # Poora scan ya sample
        if mode == "full":
            sampled = False
        elif mode == "sample":
            sampled = total > SAMPLE_ROWS
        else:
            sampled = total > FULL_LIMIT

        if sampled:
            percent = max(0.0001, min(100.0, SAMPLE_ROWS * 100.0 / total))
            source = (
                f"(SELECT * FROM {full} TABLESAMPLE ({percent:.6f} PERCENT) "
                f"REPEATABLE ({SAMPLE_SEED})) AS s"
            )
            expected = SAMPLE_ROWS
        else:
            source = f"{full} AS s"
            expected = total
        exact = expected <= EXACT_DISTINCT_LIMIT

        # Ek hi query mein saari profiling
        parts = ["COUNT(*) AS total"]
        for i, (cname, ctype) in enumerate(cols):
            c = _q(cname)
            base = _base(ctype)
            parts.append(f"SUM(CASE WHEN {c} IS NULL THEN 1 ELSE 0 END) AS n{i}")
            if base not in SKIP_DISTINCT:
                fn = f"COUNT(DISTINCT {c})" if exact else f"approx_count_distinct({c})"
                parts.append(f"{fn} AS d{i}")
            if base in TEXT:
                parts.append(f"SUM(CASE WHEN TRIM({c}) = '' THEN 1 ELSE 0 END) AS b{i}")
                parts.append(f"MIN(LENGTH({c})) AS lmin{i}")
                parts.append(f"MAX(LENGTH({c})) AS lmax{i}")
                parts.append(
                    f"SUM(CASE WHEN TRIM({c}) <> '' AND TRY_CAST({c} AS DOUBLE) IS NOT NULL "
                    f"THEN 1 ELSE 0 END) AS num{i}"
                )
                parts.append(
                    f"SUM(CASE WHEN TRIM({c}) <> '' AND TRY_CAST({c} AS DOUBLE) IS NULL "
                    f"AND TRY_CAST({c} AS DATE) IS NOT NULL THEN 1 ELSE 0 END) AS dt{i}"
                )
            elif base in NUMERIC:
                parts.append(f"CAST(MIN({c}) AS STRING) AS mn{i}")
                parts.append(f"CAST(MAX({c}) AS STRING) AS mx{i}")
                parts.append(f"AVG({c}) AS av{i}")
                parts.append(f"STDDEV_POP({c}) AS sd{i}")
            elif base in DATES or base in STAMPS:
                now = "current_date()" if base in DATES else "current_timestamp()"
                parts.append(f"CAST(MIN({c}) AS STRING) AS mn{i}")
                parts.append(f"CAST(MAX({c}) AS STRING) AS mx{i}")
                parts.append(f"SUM(CASE WHEN {c} > {now} THEN 1 ELSE 0 END) AS fut{i}")

        res = _run_sql(w, wid, f"SELECT {', '.join(parts)} FROM {source}")
        names = [c.name.lower() for c in res.manifest.schema.columns]
        values = dict(zip(names, res.result.data_array[0]))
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

        # Duplicate rows (sirf poore scan par reliable)
        duplicates = None
        duplicates_note = ""
        if sampled:
            duplicates_note = "Needs a full scan to be reliable."
        else:
            try:
                d = _run_sql(w, wid, f"SELECT {scanned} - COUNT(*) FROM (SELECT DISTINCT * FROM {full})")
                duplicates = _int(d.result.data_array[0][0])
            except Exception:
                duplicates_note = "Could not be checked for this table."

        # Extreme values (doosri query, wahi sample)
        outliers = []
        outliers_ok = True
        if num_stats:
            try:
                oparts = [
                    f"SUM(CASE WHEN ABS({_q(cols[i][0])} - {av!r}) > {3 * sd!r} THEN 1 ELSE 0 END) AS o{i}"
                    for i, (av, sd) in num_stats.items()
                ]
                ores = _run_sql(w, wid, f"SELECT {', '.join(oparts)} FROM {source}")
                onames = [c.name.lower() for c in ores.manifest.schema.columns]
                ovals = dict(zip(onames, ores.result.data_array[0]))
                for i in num_stats:
                    cnt = _int(ovals.get(f"o{i}"))
                    if cnt > 0:
                        outliers.append((cols[i][0], cnt))
            except Exception:
                outliers_ok = False

        modified = _last_modified(w, wid, full, info)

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
    except ValueError as e:
        return {"ok": False, "message": str(e)}
    except Exception as e:
        print("Quality error:", e)
        return {"ok": False, "message": f"Quality check failed: {e}"}


def table_preview(host, token, catalog, schema, table, limit=10):
    """Table ki pehli kuch rows."""
    try:
        _check_name(catalog, schema, table)
        limit = max(1, min(int(limit), 50))
        w = _workspace(host, token)
        wid = _get_warehouse_id(w)
        full = f"{_q(catalog)}.{_q(schema)}.{_q(table)}"

        res = _run_sql(w, wid, f"SELECT * FROM {full} LIMIT {limit}")
        columns = [c.name for c in res.manifest.schema.columns]
        rows = res.result.data_array if res.result and res.result.data_array else []
        return {"ok": True, "columns": columns, "rows": rows}
    except ValueError as e:
        return {"ok": False, "message": str(e)}
    except Exception as e:
        print("Preview error:", e)
        return {"ok": False, "message": f"Preview failed: {e}"}