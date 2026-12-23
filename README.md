# AgentsArea

> **First step: rename `dev-env` to `.env` and put your own environment settings in it.**
> `.env` is ignored by git, so your passwords and keys are never committed. Do not put secrets in `dev-env` itself, because it is part of the repository.

AgentsArea is a platform of specialized agents, one per technology. Each agent connects to your own account, loads files into tables, and shows data quality, metadata, governance and security for what is there.

| Agent | Works with | Status |
| --- | --- | --- |
| Databricks Agent | Databricks workspace (Delta tables) | Ready |
| GCP Agent | Google Cloud BigQuery | Ready |
| Azure, AWS | | Planned |

## What an agent can do

- **Connect** to your account. Databricks uses the workspace URL and an access token. GCP uses a service account key.
- **Load a file into a table.** Sources: upload from your computer, a Databricks UC Volume, or Google Cloud Storage. Write modes: overwrite, append, merge.
- **Browse** projects (catalogs or datasets) and tables on one page, with the table list on the left and the table details on the right.
- **Data quality**, grouped as completeness, uniqueness, validity and freshness. It never runs by itself: the agent asks first. On GCP it also shows how much data a check will read before it starts.
- **Metadata, governance and security** views for each table, with compliance questions you can answer once and reuse.

## Privacy and security

- Your Databricks token or GCP key is sent to the backend only in request headers (`x-databricks-host`, `x-databricks-token`, `x-gcp-project`, `x-gcp-key`) and lives only in the memory of the browser tab. It is never written to the database or to any file.
- Row data is never saved and never sent to an AI model.
- Only check results and your compliance answers are saved (see `DATABASE_URL`).

## Requirements

- Python 3.11
- Node.js 20 or newer
- A Databricks workspace and/or a Google Cloud project to connect to

## Getting started

### 1. Configure

Rename `dev-env` to `.env` and edit the values you need (see [Configuration](#configuration)). The defaults work for local development.

Keep `.env` in the **project root**, in the same folder as `main.py`:

```
agentsarea/
├── main.py
└── .env        <- here
```

### 2. Backend

Windows (PowerShell or Command Prompt), from the project folder:

```
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app
```

macOS or Linux:

```
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app
```

The backend runs at `http://127.0.0.1:8000`. Open `http://127.0.0.1:8000/docs` to see all endpoints. After you change a backend file or `.env`, stop the server with `Ctrl + C` and start it again.

### 3. Frontend

```
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The frontend expects the backend at `http://127.0.0.1:8000`.

## Configuration

Settings are read from system environment variables first, then from `.env`, then from `dev-env`. Empty values are ignored, so the default is used.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///agentsarea.db` | Where results and answers are saved. Use a Postgres URL (for example Cloud SQL) to move off SQLite. Install the matching database driver. |
| `KEEP_VALUE_STATS` | `0` | `1` also saves column value statistics such as min and max. |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Frontend addresses allowed to call the backend, separated by commas. |
| `GCP_LOCATION` | `US` | Default location for a new BigQuery dataset when no region is sent. |
| `GCP_MAX_UPLOAD_MB` | `200` | Size limit for "Upload from PC" on GCP. Bigger files should go through Google Cloud Storage. |
| `GCP_MAX_BYTES_BILLED` | `10737418240` (10 GB) | Limit for one BigQuery query. The quality check shows the expected size first. |

## Connecting to Google Cloud

1. In Google Cloud, create a service account and download its key as a JSON file.
2. Give the service account access to your project. Typically: **BigQuery Job User** (run queries and load jobs), **BigQuery Data Editor** (create and write tables), and **BigQuery Data Owner** only if the agent should create new datasets. For files in Cloud Storage, add **Storage Object Viewer**.
3. **Save the key file outside this project folder.** For example:

   | System | Example location |
   | --- | --- |
   | Windows | `C:\Users\<your-name>\keys\my-project-key.json` |
   | macOS or Linux | `~/keys/my-project-key.json` |

   Never save it inside `agentsarea/` (not in the root, not in `frontend/`, not in `app/`). A key inside the project can end up in git, and GitHub blocks a push that contains one.
4. In the app, open the GCP Agent. In the connect step choose **Choose the key file** and pick the file from the folder above (or choose **Paste the key text**). The project ID is filled in from the key. Press **Connect**.

The app does not store the key. It stays in the memory of the browser tab only, so you choose it again after you reload the page. The same rule applies to a Databricks access token.

As a safety net, `.gitignore` already ignores every `.json` file in the project root (and `.pem`, `.key`, `.p12` files). Do not rely on it. Keep keys outside the folder.

Supported file formats on GCP: CSV, JSON (newline delimited) and Parquet. When you create a new dataset you choose its region.

## Project layout

```
agentsarea/
├── main.py                  Backend entry point (FastAPI)
├── dev-env                  Settings template. Rename to .env
├── .env                     Your own settings (created by you, ignored by git)
├── .gitignore
├── COMPONENTS.md            Reusable frontend components
├── app/
│   ├── storage.py           Saved results and answers (SQLAlchemy)
│   └── agents/
│       ├── databricks/      Databricks agent (routes, explore, load, quality)
│       └── gcp/             GCP agent (routes, explore, load, quality)
└── frontend/
    └── src/
        ├── App.jsx              Agent cards and agent switching
        ├── AgentWorkspace.jsx   One agent's chat, projects and load wizard
        ├── agents.jsx           Per-agent names, sources and wording
        ├── api.jsx              All backend calls
        ├── components/          UI components
        └── frameworks/          Compliance questions (regulations.json)
```

Each agent has its own backend folder and its own route prefix: `/agents/databricks/...` and `/agents/gcp/...`. The backend keeps no session state.

## Notes

- Running fixes automatically (Apply) is intentionally not included yet. The agents read and load data, they do not change your existing tables except through the load you start.
- If a request ends with "Endpoint not found. Restart the backend server", the running backend is older than the code. Restart it.
