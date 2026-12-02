import os

# Point the app at the test database before any app module is imported.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://renewals:renewals@localhost:5433/renewals_test"
)
os.environ["DEMO_MODE"] = "true"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ.setdefault("JWT_SECRET", "test-secret-0123456789abcdef0123456789abcdef")
