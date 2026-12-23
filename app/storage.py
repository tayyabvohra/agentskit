"""Saved results (cache): SQLAlchemy ke zariye ek chhota database.

Abhi SQLite (ek file), baad mein Cloud SQL Postgres: sirf DATABASE_URL badalna hai.
Yahan sirf natije aur metadata jate hain. Table ki rows, token ya password kabhi nahi.
"""
import copy
import datetime
import hashlib
import json
import os
import re

from sqlalchemy import Column, Integer, String, Text, UniqueConstraint, create_engine, select
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///agentsarea.db")

# Quality ke column stats mein min, max aur mean asal data ki values hain.
# Default: save nahi hoti. Sirf tab "1" karo jab tum chaho ke report mein range bhi save ho.
KEEP_VALUE_STATS = os.getenv("KEEP_VALUE_STATS", "0") == "1"
VALUE_STATS = ("min", "max", "mean")

KINDS = ("quality", "details")

# Tumhare jawab (Yes, No, N/A). Org wale sawal "*" par, table wale table ke naam par save hote hain.
ANSWERS = ("yes", "no", "na")
ORG_SCOPE = "*"
_NAME = re.compile(r"^[a-z0-9_.-]{1,64}$")

_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=_args, pool_pre_ping=True)
Session = sessionmaker(bind=engine)
Base = declarative_base()


class SavedResult(Base):
    __tablename__ = "saved_results"
    __table_args__ = (UniqueConstraint("workspace", "technology", "object_name", "kind", name="one_per_object"),)

    id = Column(Integer, primary_key=True)
    workspace = Column(String(32), index=True, nullable=False)  # workspace address ka hash
    technology = Column(String(32), nullable=False)             # databricks, gcp, ...
    object_name = Column(String(512), nullable=False)           # catalog.schema.table
    kind = Column(String(32), nullable=False)                   # quality ya details
    payload = Column(Text, nullable=False)                      # natija (JSON)
    saved_at = Column(String(40), nullable=False)               # UTC, ISO


class SavedAnswer(Base):
    __tablename__ = "saved_answers"
    __table_args__ = (
        UniqueConstraint("workspace", "technology", "framework", "control", "scope_key", name="one_answer"),
    )

    id = Column(Integer, primary_key=True)
    workspace = Column(String(32), index=True, nullable=False)
    technology = Column(String(32), nullable=False)
    framework = Column(String(64), nullable=False)    # jaise ksa-pdpl
    control = Column(String(64), nullable=False)      # jaise dpo
    scope_key = Column(String(512), nullable=False)   # "*" ya catalog.schema.table
    answer = Column(String(8), nullable=False)        # yes, no, na
    answered_at = Column(String(40), nullable=False)  # UTC, ISO


def _init():
    try:
        Base.metadata.create_all(engine)
    except Exception as e:
        print("Storage setup failed:", e)


_init()


def workspace_id(host):
    """Workspace ke address se ek chhota nishan. Address ya token khud kahin save nahi hota."""
    h = (host or "").strip().lower()
    for prefix in ("https://", "http://"):
        if h.startswith(prefix):
            h = h[len(prefix):]
    return hashlib.sha256(h.rstrip("/").encode("utf-8")).hexdigest()[:32]


def clean_for_storage(kind, payload):
    """Save karne se pehle wo cheezein hata deta hai jo save nahi honi chahiye."""
    data = copy.deepcopy(payload)
    if kind == "quality" and not KEEP_VALUE_STATS:
        for column in data.get("columns") or []:
            stats = column.get("stats")
            if isinstance(stats, dict):
                column["stats"] = {k: v for k, v in stats.items() if k not in VALUE_STATS}
    return data


def save_result(technology, host, object_name, kind, payload):
    """Natija save karta hai (purana ho to badal deta hai). Fail ho to app nahi rukti."""
    if kind not in KINDS or not isinstance(payload, dict) or not payload.get("ok"):
        return None
    try:
        text = json.dumps(clean_for_storage(kind, payload), default=str)
        when = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
        ws = workspace_id(host)
        with Session() as s:
            row = s.execute(
                select(SavedResult).where(
                    SavedResult.workspace == ws,
                    SavedResult.technology == technology,
                    SavedResult.object_name == object_name,
                    SavedResult.kind == kind,
                )
            ).scalar_one_or_none()
            if row is None:
                row = SavedResult(workspace=ws, technology=technology, object_name=object_name, kind=kind)
                s.add(row)
            row.payload = text
            row.saved_at = when
            s.commit()
        return when
    except Exception as e:
        print("Storage save failed:", e)
        return None


def load_results(technology, host, object_name):
    """Is table ke saare saved natije: {kind: {"data": ..., "saved_at": ...}}."""
    found = {}
    try:
        with Session() as s:
            rows = s.execute(
                select(SavedResult).where(
                    SavedResult.workspace == workspace_id(host),
                    SavedResult.technology == technology,
                    SavedResult.object_name == object_name,
                )
            ).scalars()
            for row in rows:
                found[row.kind] = {"data": json.loads(row.payload), "saved_at": row.saved_at}
    except Exception as e:
        print("Storage load failed:", e)
    return found


def forget_results(technology, host, object_name):
    """Ek table ke saare saved natije hata deta hai (naya data load hone par)."""
    try:
        with Session() as s:
            rows = s.execute(
                select(SavedResult).where(
                    SavedResult.workspace == workspace_id(host),
                    SavedResult.technology == technology,
                    SavedResult.object_name == object_name,
                )
            ).scalars()
            for row in rows:
                s.delete(row)
            s.commit()
    except Exception as e:
        print("Storage forget failed:", e)


def save_answer(technology, host, framework, control, scope_key, answer):
    """Ek jawab save karta hai. answer khali ho to jawab hata deta hai. Kamyab ho to waqt wapas deta hai."""
    if not _NAME.match(framework or "") or not _NAME.match(control or ""):
        return None
    if not scope_key or len(scope_key) > 512 or answer not in ANSWERS + ("",):
        return None
    try:
        ws = workspace_id(host)
        with Session() as s:
            row = s.execute(
                select(SavedAnswer).where(
                    SavedAnswer.workspace == ws,
                    SavedAnswer.technology == technology,
                    SavedAnswer.framework == framework,
                    SavedAnswer.control == control,
                    SavedAnswer.scope_key == scope_key,
                )
            ).scalar_one_or_none()
            if answer == "":
                if row is not None:
                    s.delete(row)
                    s.commit()
                return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
            when = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
            if row is None:
                row = SavedAnswer(
                    workspace=ws, technology=technology, framework=framework, control=control, scope_key=scope_key
                )
                s.add(row)
            row.answer = answer
            row.answered_at = when
            s.commit()
            return when
    except Exception as e:
        print("Storage answer save failed:", e)
        return None


def load_answers(technology, host, table_name):
    """Org ke jawab aur is table ke jawab: {"org": {"framework.control": {...}}, "table": {...}}."""
    out = {"org": {}, "table": {}}
    try:
        with Session() as s:
            rows = s.execute(
                select(SavedAnswer).where(
                    SavedAnswer.workspace == workspace_id(host),
                    SavedAnswer.technology == technology,
                    SavedAnswer.scope_key.in_([ORG_SCOPE, table_name]),
                )
            ).scalars()
            for row in rows:
                bucket = "org" if row.scope_key == ORG_SCOPE else "table"
                out[bucket][row.framework + "." + row.control] = {
                    "answer": row.answer,
                    "answered_at": row.answered_at,
                }
    except Exception as e:
        print("Storage answers load failed:", e)
    return out