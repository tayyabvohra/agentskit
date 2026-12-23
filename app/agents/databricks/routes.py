from fastapi import APIRouter, UploadFile, File, Form, Header
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from app.agents.databricks.service import (
    run_databricks_task,
    connect_workspace,
    list_schemas,
    test_volume_path,
    upload_file_to_volume,
    run_load,
)
from app.agents.databricks.load_stream import stream_load
from app.agents.databricks.quality import table_quality, table_preview
from app.agents.databricks.explore import list_projects, list_tables, table_details, project_details
from app.storage import save_result, load_results, forget_results, save_answer, load_answers, ORG_SCOPE

router = APIRouter(prefix="/agents/databricks", tags=["Databricks Agent"])

TECH = "databricks"  # saved results ke liye: har technology ka apna nishan


def _name(request):
    return f"{request.catalog}.{request.schema_name}.{request.table}"


def _save(host, request, kind, result):
    """Kamyab natija database mein rakhta hai aur jawab mein 'saved_at' jorta hai."""
    when = save_result(TECH, host, _name(request), kind, result)
    if when and isinstance(result, dict):
        result["saved_at"] = when
    return result


class DatabricksTaskRequest(BaseModel):
    task: str
    workspace_url: str
    token: str
    conversation_context: str = ""
    full_detail: bool = False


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


class ProjectRequest(BaseModel):
    catalog: str
    schema_name: str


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


@router.post("/task")
def create_task(request: DatabricksTaskRequest):
    return run_databricks_task(
        user_task=request.task,
        workspace_url=request.workspace_url,
        token=request.token,
        conversation_context=request.conversation_context,
        full_detail=request.full_detail
    )


@router.post("/connect")
def connect(
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """User ke workspace se connect karke uske catalogs laata hai."""
    return connect_workspace(x_databricks_host, x_databricks_token)


@router.get("/schemas")
def schemas(
    catalog: str,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    return list_schemas(x_databricks_host, x_databricks_token, catalog)


@router.get("/projects")
def projects(
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """Workspace ke saare schemas (catalog.schema). Har schema ek project hai."""
    return list_projects(x_databricks_host, x_databricks_token)


@router.get("/tables")
def tables(
    catalog: str,
    schema_name: str,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """Ek project (schema) ki tables."""
    return list_tables(x_databricks_host, x_databricks_token, catalog, schema_name)


@router.post("/project-details")
def project_info(
    request: ProjectRequest,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """Project ki metadata aur governance: owner, tables ka hisaab, tags, permissions, masle."""
    return project_details(
        x_databricks_host, x_databricks_token,
        request.catalog, request.schema_name
    )


@router.post("/table-details")
def details(
    request: TableRequest,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """Table ki metadata aur governance: owner, size, tags, permissions, masle."""
    result = table_details(
        x_databricks_host, x_databricks_token,
        request.catalog, request.schema_name, request.table
    )
    return _save(x_databricks_host, request, "details", result)


@router.post("/test-connection")
def test_connection(
    request: TestConnectionRequest,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    if request.connection_type != "UC Volume":
        return {"ok": False, "message": "Real test is only available for UC Volume right now."}
    return test_volume_path(x_databricks_host, x_databricks_token, request.path)


@router.post("/upload")
def upload_file(
    file: UploadFile = File(...),
    catalog: str = Form(...),
    schema_name: str = Form(...),
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    return upload_file_to_volume(
        x_databricks_host, x_databricks_token, catalog, schema_name, file.filename, file.file
    )


@router.post("/run")
def run(
    request: RunLoadRequest,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """Purana one-shot endpoint (abhi bhi chalta hai)."""
    result = run_load(x_databricks_host, x_databricks_token, request)
    # Naya data aaya, is liye is table ke purane saved natije ab bharose ke nahi
    forget_results(TECH, x_databricks_host, _name(request))
    return result


@router.post("/run-stream")
def run_stream(
    request: RunLoadRequest,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """Load ko stages mein chalata hai aur har stage ka progress line by line bhejta hai."""
    def stream_then_forget():
        try:
            yield from stream_load(x_databricks_host, x_databricks_token, request)
        finally:
            # Load khatam: is table ke purane saved natije ab bharose ke nahi
            forget_results(TECH, x_databricks_host, _name(request))

    return StreamingResponse(
        stream_then_forget(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/quality")
def quality(
    request: QualityRequest,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """Table ki data quality. mode: auto, sample ya full."""
    result = table_quality(
        x_databricks_host, x_databricks_token,
        request.catalog, request.schema_name, request.table, request.mode
    )
    return _save(x_databricks_host, request, "quality", result)


@router.post("/preview")
def preview(
    request: TableRequest,
    x_databricks_host: str = Header(default=""),
    x_databricks_token: str = Header(default="")
):
    """Table ki pehli 10 rows."""
    return table_preview(
        x_databricks_host, x_databricks_token,
        request.catalog, request.schema_name, request.table
    )


@router.post("/saved")
def saved(
    request: TableRequest,
    x_databricks_host: str = Header(default="")
):
    """Is table ke pehle se save kiye hue natije. Databricks ko koi call nahi, token ki zaroorat nahi."""
    found = load_results(TECH, x_databricks_host, _name(request))
    out = {"ok": True, "quality": None, "details": None}
    for kind, item in found.items():
        data = item["data"]
        data["saved_at"] = item["saved_at"]
        out[kind] = data
    return out


@router.post("/answers")
def answers(
    request: TableRequest,
    x_databricks_host: str = Header(default="")
):
    """Compliance ke sawalon ke tumhare saved jawab: poori company ke aur is table ke."""
    out = load_answers(TECH, x_databricks_host, _name(request))
    return {"ok": True, **out}


@router.post("/answer")
def answer(
    request: AnswerRequest,
    x_databricks_host: str = Header(default="")
):
    """Ek jawab (yes, no, na) save karta hai. answer khali ho to jawab hata deta hai."""
    if request.scope == "table":
        if not (request.catalog and request.schema_name and request.table):
            return {"ok": False, "message": "A table is needed for this answer."}
        scope_key = _name(request)
    else:
        scope_key = ORG_SCOPE
    when = save_answer(TECH, x_databricks_host, request.framework, request.control, scope_key, request.answer)
    if not when:
        return {"ok": False, "message": "The answer could not be saved."}
    return {"ok": True, "answered_at": when}