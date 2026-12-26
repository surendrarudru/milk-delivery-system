from sqlalchemy.pool import NullPool
import os
from sqlalchemy import create_engine
from sqlalchemy.engine import URL

if os.getenv("RENDER") or os.getenv("DATABASE_URL"):
    pg_url = URL.create(
        drivername="postgresql+psycopg2",
        username="postgres.ypepebjequwuotrpaalk",
        password=os.getenv("DB_PASSWORD", ""),
        host="aws-0-ap-south-1" + ".pooler." + "supabase.com",
        port=6543,
        database="postgres",
        query={"sslmode": "require"},
    )
    engine = create_engine(pg_url, poolclass=NullPool, pool_pre_ping=True, pool_recycle=300)
else:
    SQL_SERVER_URL = (
        "mssql+pyodbc://localhost\\SQLEXPRESS/MilkDeliveryDB"
        "?driver=ODBC+Driver+17+for+SQL+Server&trusted_connection=yes"
    )
    engine = create_engine(SQL_SERVER_URL)
