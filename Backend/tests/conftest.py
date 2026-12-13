import os
from pathlib import Path
import tempfile

from sqlalchemy.engine import URL

_test_database_path = (
    Path(tempfile.gettempdir()) / f"agent_social_network_tests_{os.getpid()}.db"
)
os.environ["DATABASE_URL"] = URL.create(
    "sqlite", database=str(_test_database_path)
).render_as_string(hide_password=False)
os.environ["AUTO_CREATE_SCHEMA"] = "false"


def pytest_unconfigure(config) -> None:
    from app.database import engine

    engine.dispose()
    for suffix in ("", "-journal", "-shm", "-wal"):
        try:
            Path(f"{_test_database_path}{suffix}").unlink()
        except FileNotFoundError:
            pass
