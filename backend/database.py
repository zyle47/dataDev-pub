from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base
import os

# Ensure data directory exists
os.makedirs("data", exist_ok=True)

DATABASE_URL = "sqlite:///./data/datadev.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def prepare_database(engine):
    """Create what is missing, also in a database from before images had names."""
    Base.metadata.create_all(bind=engine)
    if "name" not in {column["name"] for column in inspect(engine).get_columns("images")}:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE images ADD COLUMN name VARCHAR"))
