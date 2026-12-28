from datetime import date as Date
from typing import Literal
from pydantic import BaseModel, Field, model_validator

class Credentials(BaseModel):
    email: str = Field(pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$", max_length=254)
    password: str = Field(min_length=8,max_length=128)
    name: str = Field(default="Traveller",min_length=1,max_length=100)

class TripInput(BaseModel):
    title: str = Field(min_length=1,max_length=120)
    destination: str = Field(min_length=1,max_length=120)
    start: Date
    end: Date
    budget: int = Field(default=0,ge=0,le=2000000000)
    description: str = Field(default="",max_length=1500)
    cover: str = Field(default="",pattern=r"^(https://|$)",max_length=2000)
    archived: bool = False
    @model_validator(mode="after")
    def dates(self):
        if self.end < self.start:
            raise ValueError("Return date must follow departure")
        return self

class ActivityInput(BaseModel):
    title: str = Field(min_length=1,max_length=160)
    date: Date
    time: str = Field(default="",pattern=r"^(|([01]\d|2[0-3]):[0-5]\d)$")
    departure: str = Field(default="",pattern=r"^(|([01]\d|2[0-3]):[0-5]\d)$")
    location: str = Field(default="",max_length=160)
    kind: Literal["Transport","Stay","Food","Activity","Destination"]
    notes: str = Field(default="",max_length=1500)
    cost: int = Field(default=0,ge=0,le=2000000000)
    position: int = Field(default=0,ge=0,le=2000000000)

class TaskInput(BaseModel):
    title: str = Field(min_length=1,max_length=160)
    assignee: int
    due: Date | None = None
    done: bool = False
    personal: bool = False

class ExpenseInput(BaseModel):
    title: str = Field(min_length=1,max_length=160)
    amount: int = Field(gt=0,le=2000000000)
    payer: int
    category: Literal["Transport","Stay","Food","Activity","Miscellaneous"]
    date: Date
    request_id: str = Field(min_length=8,max_length=64)

class InviteInput(BaseModel):
    role: Literal["editor","viewer"]

class Profile(BaseModel):
    name: str = Field(min_length=1,max_length=100)
    picture: str = Field(default="",pattern=r"^(https://|$)",max_length=2000)
