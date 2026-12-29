import os
from sqlalchemy import (Column, Integer, String, Boolean, ForeignKey, Date,
                        UniqueConstraint, CheckConstraint, create_engine, event)
from sqlalchemy.orm import declarative_base, sessionmaker

Base = declarative_base()
from sqlalchemy.engine import make_url

def db_url(value):
    parsed = make_url(value)
    if parsed.drivername in ("postgresql", "postgres"):
        parsed = parsed.set(drivername="postgresql+psycopg")
    if os.getenv("APP_ENV") == "hosted":
        if parsed.drivername != "postgresql+psycopg" or parsed.query.get("sslmode") not in ("require", "verify-ca", "verify-full"):
            raise RuntimeError("Hosted PostgreSQL requires an SSL-enabled connection string")
    return parsed

url = db_url(os.getenv("DATABASE_URL", "sqlite:///./trips.db"))
if url.drivername.startswith("sqlite"):
    engine = create_engine(url, connect_args={"check_same_thread": False})
else:
    engine = create_engine(url, hide_parameters=True, pool_size=2, max_overflow=2, pool_pre_ping=True,
                           pool_timeout=12, connect_args={"connect_timeout": 10, "prepare_threshold": None})
if url.drivername.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")
Session = sessionmaker(engine, expire_on_commit=False)

def pk():
    return Column(Integer, primary_key=True)

def fk(target):
    return Column(Integer, ForeignKey(target, ondelete="CASCADE"), nullable=False, index=True)

class User(Base):
    __tablename__ = "users"
    id = pk()
    name = Column(String(100), nullable=False)
    email = Column(String(254), unique=True, nullable=False)
    password = Column(String, nullable=False)
    picture = Column(String, default="")

class Refresh(Base):
    __tablename__ = "refresh_sessions"
    token = Column(String(64), primary_key=True)
    user_id = fk("users.id")
    expires = Column(Integer, nullable=False)

class Trip(Base):
    __tablename__ = "trips"
    id = pk()
    title = Column(String(120), nullable=False)
    destination = Column(String(120), nullable=False)
    start = Column(Date, nullable=False)
    end = Column(Date, nullable=False)
    description = Column(String(1500), default="")
    cover = Column(String, default="")
    budget = Column(Integer, default=0)
    version = Column(Integer, default=1, nullable=False)
    archived = Column(Boolean, default=False)
    __table_args__ = (CheckConstraint('"end" >= start'), CheckConstraint("budget >= 0"))

class Member(Base):
    __tablename__ = "trip_members"
    id = pk()
    trip_id = fk("trips.id")
    user_id = fk("users.id")
    role = Column(String(8), nullable=False)
    __table_args__ = (UniqueConstraint("trip_id","user_id"),)

class Invitation(Base):
    __tablename__ = "invitations"
    token = Column(String(64), primary_key=True)
    trip_id = fk("trips.id")
    role = Column(String(8), nullable=False)
    expires = Column(Integer, nullable=False)

class Day(Base):
    __tablename__ = "itinerary_days"
    id = pk()
    trip_id = fk("trips.id")
    date = Column(Date, nullable=False)
    __table_args__ = (UniqueConstraint("trip_id","date"),)

class Activity(Base):
    __tablename__ = "activities"
    id = pk()
    day_id = fk("itinerary_days.id")
    title = Column(String(160), nullable=False)
    time = Column(String(5), default="")
    departure = Column(String(5), default="")
    kind = Column(String(30), nullable=False)
    location = Column(String(160), default="")
    notes = Column(String(1500), default="")
    cost = Column(Integer, default=0)
    position = Column(Integer, default=0)
    author = fk("users.id")
    editor = fk("users.id")

class Expense(Base):
    __tablename__ = "expenses"
    id = pk()
    trip_id = fk("trips.id")
    title = Column(String(160), nullable=False)
    amount = Column(Integer, nullable=False)
    category = Column(String(30), nullable=False)
    date = Column(Date, nullable=False)
    payer = fk("users.id")
    request_id = Column(String(64), nullable=False)
    __table_args__ = (UniqueConstraint("trip_id","request_id"),CheckConstraint("amount > 0"))

class Split(Base):
    __tablename__ = "expense_splits"
    id = pk()
    expense_id = fk("expenses.id")
    user_id = fk("users.id")
    amount = Column(Integer, nullable=False)
    __table_args__ = (UniqueConstraint("expense_id","user_id"),)

class Checklist(Base):
    __tablename__ = "checklists"
    id = pk()
    trip_id = fk("trips.id")
    title = Column(String(100), default="Trip checklist")

class Task(Base):
    __tablename__ = "tasks"
    id = pk()
    checklist_id = fk("checklists.id")
    title = Column(String(160), nullable=False)
    assignee = fk("users.id")
    due = Column(Date)
    done = Column(Boolean, default=False)
    personal = Column(Boolean, default=False)

class Poll(Base):
    __tablename__ = "polls"
    id = pk()
    trip_id = fk("trips.id")
    question = Column(String(160),nullable=False)

class Option(Base):
    __tablename__ = "poll_options"
    id = pk()
    poll_id = fk("polls.id")
    label = Column(String(100),nullable=False)

class Vote(Base):
    __tablename__ = "votes"
    id = pk()
    poll_id = fk("polls.id")
    option_id = fk("poll_options.id")
    user_id = fk("users.id")
    __table_args__ = (UniqueConstraint("poll_id","user_id"),)

class Comment(Base):
    __tablename__ = "comments"
    id = pk()
    trip_id = fk("trips.id")
    user_id = fk("users.id")
    body = Column(String(1200),nullable=False)

class PendingRegistration(Base):
    __tablename__ = "pending_registrations"
    email = Column(String(254), primary_key=True)
    challenge = Column(String(64), unique=True, nullable=False)
    code_hash = Column(String(64), nullable=False)
    name = Column(String(100), nullable=False)
    password = Column(String, nullable=False)
    expires = Column(Integer, nullable=False, index=True)
