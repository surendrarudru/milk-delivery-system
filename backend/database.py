import os, re
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base
from sqlalchemy.pool import NullPool

db_url = os.getenv("DATABASE_URL", "").strip()
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql://", 1)

if db_url:
    clean_url = db_url.split("?")[0]
    clean_url = re.sub(r":/(?=[A-Za-z0-9_])", ":6543/", clean_url)
    engine = create_engine(
        clean_url,
        connect_args={"sslmode": "require"},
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