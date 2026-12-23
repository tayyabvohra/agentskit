from fastapi import APIRouter, UploadFile, File, Form, Header
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.agents.gcp.explore import list_projects, list_tables, table_details
from app.agents.gcp.load_stream import GCS_TYPE, check_gcs_path, stream_load, upload_to_stage
from app.agents.gcp.quality import estimate_scan, table_preview, table_quality
from app.agents.gcp.service import PROJECT_RE, connect_project, list_schemas
from app.storage import ORG_SCOPE, forget_results, load_answers, load_results, save_answer, save_result

router = APIRouter(prefix="/agents/gcp", tags=["GCP Agent"])

TECH = "gcp"  # saved results ke liye: har technology ka apna nishan

# Project id yahan "host" ki jagah kaam karta hai. Key (service account) kabhi save ya log nahi hoti.


def _name(request):
    return f"{request.catalog}.{request.schema_name}.{request.table}"


def _save(project, request, kind, result):
    """Kamyab natija database mein rakhta hai aur jawab mein 'saved_at' jorta hai."""
    when = save_result(TECH, project, _name(request), kind, result)
    if when and isinstance(result, dict):
        result["saved_at"] = when
    return result


def _bad_project(project):
    """Saved cheezon ke liye bhi project id sahi honi chahiye."""
    if PROJECT_RE.match(project or ""):
        return None
    return {"ok": False, "message": "Enter a valid GCP project ID."}


class TestConnectionRequest(BaseModel):
    connection_type: str
    path: str


class RunLoadRequest(BaseModel):
    task: str = ""
    connection_type: str
    path: str
    file_format: str = "CSV"
    has_header: bool = True
    delimiter: str = "Comma (,)"
    catalog: str
    schema_name: str
    table: str
    write_mode: str = "Overwrite"
    merge_key: str = ""
    location: str = ""        # naya dataset banana ho to uska region (khali = server ka default)


class TableRequest(BaseModel):
    catalog: str
    schema_name: str
    table: str


class QualityRequest(TableRequest):
    mode: str = "auto"  # auto | sample | full


class AnswerRequest(BaseModel):
    framework: str            # jaise ksa-pdpl
    control: str              # jaise dpo
    scope: str = "org"        # org (poori company) ya table
    catalog: str = ""
    schema_name: str = ""
    table: str = ""
    answer: str = ""          # yes, no, na, ya khali (jawab hatao)


@router.post("/connect")
def connect(
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Key aur project check karke project ka naam (catalog) wapas deta hai."""
    return connect_project(x_gcp_project, x_gcp_key)


@router.get("/schemas")
def schemas(
    catalog: str,
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Project ke datasets."""
    return list_schemas(x_gcp_project, x_gcp_key, catalog)


@router.get("/projects")
def projects(
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Project ke saare datasets. Har dataset ek 'project' hai (screen ki zubaan mein)."""
    return list_projects(x_gcp_project, x_gcp_key)


@router.get("/tables")
def tables(
    catalog: str,
    schema_name: str,
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Ek dataset ki tables."""
    return list_tables(x_gcp_project, x_gcp_key, catalog, schema_name)


@router.post("/table-details")
def details(
    request: TableRequest,
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Table ki metadata aur governance: owner, size, labels, permissions, masle."""
    result = table_details(
        x_gcp_project, x_gcp_key,
        request.catalog, request.schema_name, request.table
    )
    return _save(x_gcp_project, request, "details", result)


@router.post("/test-connection")
def test_connection(request: TestConnectionRequest):
    """Source path ki shakal check. Google Cloud Storage ke liye hi hai."""
    if request.connection_type != GCS_TYPE:
        return {"ok": False, "message": "Path check is only available for Google Cloud Storage."}
    return check_gcs_path(request.path)


@router.post("/upload")
def upload_file(
    file: UploadFile = File(...),
    catalog: str = Form(...),
    schema_name: str = Form(...),
    file_format: str = Form("CSV"),
    has_header: bool = Form(True),
    delimiter: str = Form("Comma (,)"),
    location: str = Form(""),
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """File ko dataset mein 1 din ki chhoti table bana kar rakhta hai. Jawab mein path milta hai."""
    return upload_to_stage(
        x_gcp_project, x_gcp_key, catalog, schema_name,
        file.filename, file.file, file_format, has_header, delimiter, location
    )


@router.post("/run-stream")
def run_stream(
    request: RunLoadRequest,
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Load ko stages mein chalata hai aur har stage ka progress line by line bhejta hai."""
    def stream_then_forget():
        try:
            yield from stream_load(x_gcp_project, x_gcp_key, request)
        finally:
            # Load khatam: is table ke purane saved natije ab bharose ke nahi
            forget_results(TECH, x_gcp_project, _name(request))

    return StreamingResponse(
        stream_then_forget(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/quality")
def quality(
    request: QualityRequest,
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Table ki data quality. mode: auto, sample ya full."""
    result = table_quality(
        x_gcp_project, x_gcp_key,
        request.catalog, request.schema_name, request.table, request.mode
    )
    return _save(x_gcp_project, request, "quality", result)


@router.post("/quality-size")
def quality_size(
    request: QualityRequest,
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Quality check kitna data padhega (andaza, muft). Check chalane se pehle dikhane ke liye."""
    return estimate_scan(
        x_gcp_project, x_gcp_key,
        request.catalog, request.schema_name, request.table, request.mode
    )


@router.post("/preview")
def preview(
    request: TableRequest,
    x_gcp_project: str = Header(default=""),
    x_gcp_key: str = Header(default="")
):
    """Table ki pehli 10 rows."""
    return table_preview(
        x_gcp_project, x_gcp_key,
        request.catalog, request.schema_name, request.table
    )


@router.post("/saved")
def saved(
    request: TableRequest,
    x_gcp_project: str = Header(default="")
):
    """Is table ke pehle se save kiye hue natije. Google ko koi call nahi, key ki zaroorat nahi."""
    bad = _bad_project(x_gcp_project)
    if bad:
        return bad
    found = load_results(TECH, x_gcp_project, _name(request))
    out = {"ok": True, "quality": None, "details": None}
    for kind, item in found.items():
        data = item["data"]
        data["saved_at"] = item["saved_at"]
        out[kind] = data
    return out


@router.post("/answers")
def answers(
    request: TableRequest,
    x_gcp_project: str = Header(default="")
):
    """Compliance ke sawalon ke tumhare saved jawab: poori company ke aur is table ke."""
    bad = _bad_project(x_gcp_project)
    if bad:
        return bad
    out = load_answers(TECH, x_gcp_project, _name(request))
    return {"ok": True, **out}


@router.post("/answer")
def answer(
    request: AnswerRequest,
    x_gcp_project: str = Header(default="")
):
    """Ek jawab (yes, no, na) save karta hai. answer khali ho to jawab hata deta hai."""
    bad = _bad_project(x_gcp_project)
    if bad:
        return bad
    if request.scope == "table":
        if not (request.catalog and request.schema_name and request.table):
            return {"ok": False, "message": "A table is needed for this answer."}
        scope_key = _name(request)
    else:
        scope_key = ORG_SCOPE
    when = save_answer(TECH, x_gcp_project, request.framework, request.control, scope_key, request.answer)
    if not when:
        return {"ok": False, "message": "The answer could not be saved."}
    return {"ok": True, "answered_at": when}