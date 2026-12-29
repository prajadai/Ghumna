import os
import time
from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.pool import NullPool
from app.models import Base, engine, db_url

direct = os.getenv("MIGRATION_DATABASE_URL") or os.getenv("DATABASE_URL_UNPOOLED")
if os.getenv("APP_ENV") == "hosted" and not direct:
    raise RuntimeError("Set the direct migration connection URL")
if direct:
    engine = create_engine(db_url(direct), poolclass=NullPool,
                           connect_args={"connect_timeout":10}, hide_parameters=True)
# Retry connection establishment only. Each migration runs once.
for attempt in range(3):
    try:
        connection = engine.connect()
        break
    except OperationalError:
        if attempt == 2:
            raise
        time.sleep(2 ** attempt)
with connection:
    context.configure(connection=connection,target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
