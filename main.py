import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agents.databricks.routes import router as databricks_router
from app.agents.gcp.routes import router as gcp_router

app = FastAPI(title="AgentsArea")

# Frontend ke addresses jinhein backend se baat karne ki ijazat hai.
# Alag address ho (jaise live server) to CORS_ORIGINS mein comma se likho.
DEFAULT_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
origins = [o.strip() for o in os.getenv("CORS_ORIGINS", DEFAULT_ORIGINS).split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Har technology ka apna agent
app.include_router(databricks_router)
app.include_router(gcp_router)


@app.get("/")
def health():
    return {"status": "ok"}