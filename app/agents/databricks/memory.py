import os
import json
import uuid
from datetime import datetime, timezone
from dotenv import load_dotenv
from google.cloud import bigquery

load_dotenv()

PROJECT_ID = os.getenv("GCP_PROJECT_ID")
DATASET = os.getenv("BIGQUERY_DATASET", "agentskit")
TABLE = f"{PROJECT_ID}.{DATASET}.databricks_task_history"

bq_client = bigquery.Client(project=PROJECT_ID)


def save_interaction(task: str, conversation_context: str, plan: dict, feedback: str = None):
    """Har successful interaction ko BigQuery mein save karta hai."""
    row = {
        "id": str(uuid.uuid4()),
        "task": task,
        "conversation_context": conversation_context,
        "status": plan.get("status", ""),
        "steps": json.dumps(plan.get("steps", [])),
        "code": plan.get("code", ""),
        "summary": plan.get("summary", ""),
        "feedback": feedback,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    try:
        errors = bq_client.insert_rows_json(TABLE, [row])
        if errors:
            print("BigQuery insert errors:", errors)
    except Exception as e:
        print("BigQuery save error:", e)


def get_recent_successful_examples(limit: int = 3) -> list:
    """Pichle successful tasks nikalta hai, taake naye task ke context mein diye ja sakein."""
    query = f"""
        SELECT task, steps, summary
        FROM `{TABLE}`
        WHERE status = 'ready' AND (feedback IS NULL OR feedback != 'bad')
        ORDER BY created_at DESC
        LIMIT {limit}
    """
    try:
        results = bq_client.query(query).result()
        return [dict(row) for row in results]
    except Exception as e:
        print("BigQuery fetch error:", e)
        return []