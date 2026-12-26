import os, re
from urllib.parse import unquote
from sqlalchemy import create_engine, URL
from sqlalchemy.orm import sessionmaker, declarative_base
from sqlalchemy.pool import NullPool

db_url = os.getenv("DATABASE_URL", "").strip()

if db_url:
    m = re.match(r"^postgres(?:ql)?://([^:]+):([^@]+)@", db_url)
    if m:
        pg_url = URL.create(
            drivername="postgresql",
            username=unquote(m.group(1)),
            password=unquote(m.group(2)),
            host="aws-0-ap-south-1.pooler.supabase.com",
            port=6543,
            database="postgres",
        )
        engine = create_engine(
            pg_url,
            connect_args={"sslmode": "require", "connect_timeout": 10},
            poolclass=NullPool,
            pool_pre_ping=True,
        )
    else:
        engine = create_engine(
            db_url,
            connect_args={"sslmode": "require", "connect_timeout": 10},
            poolclass=NullPool,
            pool_pre_ping=True,
        )
else:
    LOCAL_URL = "mssql+pyodbc://@localhost\\SQLEXPRESS/MilkDeliveryDB?driver=ODBC+Driver+17+for+SQL+Server&trusted_connection=yes"
    engine = create_engine(LOCAL_URL, pool_pre_ping=True)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
