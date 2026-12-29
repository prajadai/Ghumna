import secrets, time
from collections import defaultdict, deque
from threading import Lock
from fastapi import FastAPI, Depends, Header, HTTPException, Request, Response
from sqlalchemy import update, delete
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy import text
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from urllib.parse import urlsplit
from . import registration_email
from .models import *
from .schemas import *
from .auth import digest, hash_password, identity, issue, verify

app = FastAPI(title="TripTogether",version="1.0")
origin = os.getenv("FRONTEND_ORIGIN", "").rstrip("/")
if os.getenv("APP_ENV") == "hosted" and (urlsplit(origin).scheme != "https" or not urlsplit(origin).hostname or urlsplit(origin).path):
    raise RuntimeError("Set FRONTEND_ORIGIN to the frontend HTTPS origin")
if origin:
    app.add_middleware(CORSMiddleware, allow_origins=[origin], allow_credentials=True,
                       allow_methods=["GET","POST","PUT","DELETE"],
                       allow_headers=["Authorization","Content-Type","If-Match"])
app.add_middleware(GZipMiddleware, minimum_size=1500)

@app.middleware("http")
async def api_headers(request, call_next):
    if origin and request.method in ("POST","PUT","DELETE") and request.headers.get("origin") not in (None, origin):
        return JSONResponse({"detail":"Unrecognized request origin"},status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"]="private, no-store"
    response.headers["X-Content-Type-Options"]="nosniff"
    return response

@app.exception_handler(RequestValidationError)
async def invalid_input(request,error):
    return JSONResponse({"detail":[{"loc":e["loc"],"msg":e["msg"]} for e in error.errors()]},status_code=422)

@app.exception_handler(OperationalError)
async def recovering(request, error):
    return JSONResponse({"detail":"Database temporarily unavailable"},status_code=503,headers={"Retry-After":"3"})

@app.get("/healthz")
def health():
    return {"status":"ok"}

def database():
    with Session() as session:
        yield session
DB = Depends(database)

@app.get("/api/ready")
def ready(db=DB):
    db.execute(text("SELECT 1"))
    return {"ready":True}

def user_id(authorization: str = Header(default="")):
    return identity(authorization)
UID = Depends(user_id)
hits = defaultdict(deque)
lock = Lock()
def limit(request: Request):
    with lock:
        key = request.client.host if request.client else "local"
        now = time.monotonic()
        if len(hits)>4096:
            for stale in list(hits):
                if not hits[stale] or hits[stale][-1]<now-60:
                    del hits[stale]
            if len(hits)>4096 and key not in hits:
                raise HTTPException(429,"Try again in a minute")
        queue = hits[key]
        while queue and queue[0]<now-60:
            queue.popleft()
        if len(queue)>=25:
            raise HTTPException(429,"Try again in a minute")
        queue.append(now)

@app.post("/api/auth/register", dependencies=[Depends(limit)], status_code=202)
def register(data: Credentials,db=DB):
    email = data.email.lower()
    if db.query(User.id).filter_by(email=email).first():
        raise HTTPException(409,"Email already registered")
    now = int(time.time())
    db.execute(delete(PendingRegistration).where(PendingRegistration.expires <= now))
    db.execute(delete(PendingRegistration).where(PendingRegistration.email == email,
               PendingRegistration.expires <= now + 900 - 60))
    challenge = secrets.token_urlsafe(32)
    code = secrets.token_hex(6).upper()
    db.add(PendingRegistration(email=email, name=data.name, password=hash_password(data.password),
           challenge=challenge, code_hash=digest(challenge + code), expires=now+900))
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(429,"Please wait a minute before requesting another verification code.")
    registration_email.send_code(email, code)
    db.commit()
    return {"challenge":challenge}

class Verification(BaseModel):
    challenge: str = Field(min_length=40,max_length=64)
    code: str = Field(pattern=r"^[a-fA-F0-9]{12}$")

@app.post("/api/auth/verify", dependencies=[Depends(limit)])
def confirm_registration(data: Verification,response: Response,db=DB):
    row = db.execute(delete(PendingRegistration).where(
        PendingRegistration.challenge==data.challenge,
        PendingRegistration.code_hash==digest(data.challenge + data.code.upper()),
        PendingRegistration.expires>int(time.time())
    ).returning(PendingRegistration.name, PendingRegistration.email, PendingRegistration.password)).first()
    if not row:
        raise HTTPException(400,"Invalid or expired code. Check your email or register again.")
    user = User(**row._mapping)
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409,"Email already registered")
    return issue(db,user,response)

@app.post("/api/auth/login",dependencies=[Depends(limit)])
def login(data: Credentials,response: Response,db=DB):
    user = db.query(User).filter_by(email=data.email.lower()).first()
    if not user or not verify(data.password,user.password):
        raise HTTPException(401,"Check your email and password")
    return issue(db,user,response)

@app.post("/api/auth/refresh",dependencies=[Depends(limit)])
def refresh(request: Request,response: Response,db=DB):
    row = db.execute(delete(Refresh).where(Refresh.token==digest(request.cookies.get("refresh","")),Refresh.expires>time.time()).returning(Refresh.user_id)).scalar()
    if not row:
        raise HTTPException(401,"Session expired")
    return issue(db,db.get(User,row),response)

@app.post("/api/auth/logout")
def logout(request: Request,response: Response,db=DB):
    db.query(Refresh).filter_by(token=digest(request.cookies.get("refresh",""))).delete()
    db.commit()
    response.delete_cookie("refresh",path="/api/auth")
    return {"ok":True}

@app.put("/api/profile")
def profile(data:Profile,uid=UID,db=DB):
    db.query(User).filter_by(id=uid).update(data.model_dump())
    db.commit()
    return data

def member(db,tid,uid):
    m=db.query(Member).filter_by(trip_id=tid,user_id=uid).first()
    if not m:
        raise HTTPException(404,"Trip unavailable")
    return m

def access(tid:int,uid=UID,db=DB):
    return member(db,tid,uid)

def editable(tid:int,m=Depends(access),version:int=Header(alias="If-Match"),db=DB):
    if m.role=="viewer":
        raise HTTPException(403,"An editor role is required")
    updated=db.execute(update(Trip).where(Trip.id==tid,Trip.version==version).values(version=Trip.version+1))
    if not updated.rowcount:
        raise HTTPException(409,"This trip changed. Review the latest version and retry.")
    return m
EDIT=Depends(editable)

def fields(obj,*names):
    return {k:getattr(obj,k) for k in names}

def workspaces(db, rows, uid):
    result={t.id:dict(**fields(t,"id","title","destination","start","end","cover","budget","description","archived","version"),
                      members=[],activities=[],tasks=[],expenses=[]) for t in rows}
    if not result:
        return []
    ids=list(result)
    for m,u in db.query(Member,User).join(User,User.id==Member.user_id).filter(Member.trip_id.in_(ids)).order_by(User.id):
        result[m.trip_id]["members"].append(dict(**fields(u,"id","name","picture"),role=m.role))
    for a,d in db.query(Activity,Day).join(Day).filter(Day.trip_id.in_(ids)).order_by(Day.date,Activity.position,Activity.id):
        result[d.trip_id]["activities"].append(dict(**fields(a,"id","title","time","departure","location","kind","notes","cost","author","editor","position"),date=d.date))
    for k,tid in db.query(Task,Checklist.trip_id).join(Checklist).filter(Checklist.trip_id.in_(ids),(Task.personal==False)|(Task.assignee==uid)).order_by(Task.id):
        result[tid]["tasks"].append(fields(k,"id","title","assignee","due","done","personal"))
    splits=defaultdict(dict)
    for split in db.query(Split).join(Expense).filter(Expense.trip_id.in_(ids)):
        splits[split.expense_id][split.user_id]=split.amount
    for e in db.query(Expense).filter(Expense.trip_id.in_(ids)).order_by(Expense.date.desc(),Expense.id.desc()):
        result[e.trip_id]["expenses"].append(dict(**fields(e,"id","title","date","amount","payer","category"),splits=splits[e.id]))
    return list(result.values())

@app.get("/api/trips")
def trips(uid=UID,db=DB,offset:int=0):
    rows=db.query(Trip).join(Member).filter(Member.user_id==uid).order_by(Trip.start,Trip.id).offset(max(0,offset)).limit(50)
    return workspaces(db, rows, uid)

@app.post("/api/trips")
def create(data:TripInput,uid=UID,db=DB):
    t=Trip(**data.model_dump())
    db.add(t)
    db.flush()
    db.add_all([Member(trip_id=t.id,user_id=uid,role="owner"),Checklist(trip_id=t.id)])
    db.commit()
    return workspaces(db,[t],uid)[0]

@app.put("/api/trips/{tid}")
def edit_trip(tid:int,data:TripInput,m=EDIT,db=DB):
    if m.role!="owner":
        raise HTTPException(403,"Owner access required")
    if db.query(Day).join(Activity).filter(Day.trip_id==tid,(Day.date<data.start)|(Day.date>data.end)).first():
        raise HTTPException(422,"Move existing activities inside the new dates first")
    db.query(Trip).filter_by(id=tid).update(data.model_dump())
    db.commit()
    return {"ok":True}

@app.delete("/api/trips/{tid}")
def remove(tid:int,m=EDIT,db=DB):
    if m.role!="owner":
        raise HTTPException(403,"Owner access required")
    db.query(Trip).filter_by(id=tid).delete()
    db.commit()
    return {"ok":True}

@app.post("/api/trips/{tid}/invitations")
def invite(tid:int,data:InviteInput,m=Depends(access),db=DB):
    if m.role!="owner":
        raise HTTPException(403,"Owner access required")
    token=secrets.token_urlsafe(32)
    db.add(Invitation(token=digest(token),trip_id=tid,role=data.role,expires=int(time.time())+604800))
    db.commit()
    return {"token":token}

@app.post("/api/invitations/{token}/accept")
def accept(token:str,uid=UID,db=DB):
    inv=db.get(Invitation,digest(token))
    if not inv or inv.expires<time.time():
        raise HTTPException(404,"Invitation expired or invalid")
    db.query(Trip).filter_by(id=inv.trip_id).with_for_update().one()
    if not db.query(Member).filter_by(trip_id=inv.trip_id,user_id=uid).first():
        db.add(Member(trip_id=inv.trip_id,user_id=uid,role=inv.role))
        db.execute(update(Trip).where(Trip.id==inv.trip_id).values(version=Trip.version+1))
        db.commit()
    return {"id":inv.trip_id}

@app.post("/api/trips/{tid}/activities")
@app.put("/api/trips/{tid}/activities/{item}")
def activity(tid:int,data:ActivityInput,item:int|None=None,m=EDIT,db=DB):
    trip=db.get(Trip,tid)
    if not trip.start<=data.date<=trip.end:
        raise HTTPException(422,"Choose a day during the trip")
    d=db.query(Day).filter_by(trip_id=tid,date=data.date).first()
    if not d:
        d=Day(trip_id=tid,date=data.date)
        db.add(d)
        db.flush()
    a=Activity(author=m.user_id) if item is None else db.query(Activity).join(Day).filter(Day.trip_id==tid,Activity.id==item).first()
    if a is None:
        raise HTTPException(404,"Activity unavailable")
    for k,v in data.model_dump(exclude={"date"}).items():
        setattr(a,k,v)
    a.day_id,a.editor=d.id,m.user_id
    db.add(a)
    db.commit()
    return {"id":a.id}

@app.post("/api/trips/{tid}/tasks")
@app.put("/api/trips/{tid}/tasks/{item}")
def task(tid:int,data:TaskInput,item:int|None=None,m=EDIT,db=DB):
    member(db,tid,data.assignee)
    c=db.query(Checklist).filter_by(trip_id=tid).first()
    k=Task(checklist_id=c.id) if item is None else db.query(Task).filter_by(id=item,checklist_id=c.id).first()
    if k is None or (k.personal and k.assignee!=m.user_id) or (data.personal and data.assignee!=m.user_id):
        raise HTTPException(403,"Private task")
    for key,value in data.model_dump().items():
        setattr(k,key,value)
    db.add(k)
    db.commit()
    return {"id":k.id}

@app.post("/api/trips/{tid}/expenses")
def expense(tid:int,data:ExpenseInput,m=EDIT,db=DB):
    member(db,tid,data.payer)
    e=Expense(trip_id=tid,**data.model_dump())
    db.add(e)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409,"Expense already recorded")
    members=db.query(Member).filter_by(trip_id=tid).order_by(Member.user_id).all()
    share,extra=divmod(data.amount,len(members))
    for i,p in enumerate(members):
        db.add(Split(expense_id=e.id,user_id=p.user_id,amount=share+int(i<extra)))
    db.commit()
    return {"id":e.id}

class Reorder(BaseModel):
    date: Date
    ids: list[int] = Field(min_length=1,max_length=2000)

@app.post("/api/trips/{tid}/reorder")
def reorder(tid:int,data:Reorder,m=EDIT,db=DB):
    d=db.query(Day).filter_by(trip_id=tid,date=data.date).first()
    if not d:
        raise HTTPException(422,"Choose an existing itinerary day")
    rows=db.query(Activity).join(Day).filter(Day.trip_id==tid,Activity.id.in_(data.ids)).all()
    existing={a.id for a in db.query(Activity).filter_by(day_id=d.id)}
    if len(rows)!=len(data.ids) or not existing.issubset(data.ids):
        raise HTTPException(422,"Invalid itinerary order")
    indexed={a.id:a for a in rows}
    for i,k in enumerate(data.ids):
        indexed[k].position,indexed[k].day_id,indexed[k].editor=i,d.id,m.user_id
    db.commit()
    return {"ok":True}

class PollInput(BaseModel):
    question: str = Field(min_length=1,max_length=160)
    options: list[str] = Field(min_length=2,max_length=8)

class MessageInput(BaseModel):
    body: str = Field(min_length=1,max_length=1200)

@app.get("/api/trips/{tid}/board")
def board(tid:int,offset:int=0,m=Depends(access),db=DB):
    offset=max(0,offset)
    polls=db.query(Poll).filter_by(trip_id=tid).order_by(Poll.id.desc()).offset(offset).limit(20).all()
    ids=[p.id for p in polls]
    options=defaultdict(list)
    from sqlalchemy import func
    counts=dict(db.query(Vote.option_id,func.count(Vote.id)).filter(Vote.poll_id.in_(ids)).group_by(Vote.option_id).all())
    mine=dict(db.query(Vote.poll_id,Vote.option_id).filter(Vote.poll_id.in_(ids),Vote.user_id==m.user_id).all())
    for o in db.query(Option).filter(Option.poll_id.in_(ids)).order_by(Option.id):
        options[o.poll_id].append(dict(id=o.id,label=o.label,count=counts.get(o.id,0)))
    comments=db.query(Comment,User.name).join(User).filter(Comment.trip_id==tid).order_by(Comment.id.desc()).offset(offset).limit(20)
    return {"polls":[dict(id=p.id,question=p.question,options=options[p.id],selected=mine.get(p.id)) for p in polls],
            "comments":[dict(id=c.id,name=name,body=c.body) for c,name in comments]}

@app.post("/api/trips/{tid}/polls")
def add_poll(tid:int,data:PollInput,m=EDIT,db=DB):
    labels=[v.strip() for v in data.options]
    if len(set(labels))!=len(labels) or any(not v or len(v)>100 for v in labels):
        raise HTTPException(422,"Use distinct options of 1–100 characters")
    p=Poll(trip_id=tid,question=data.question)
    db.add(p)
    db.flush()
    db.add_all([Option(poll_id=p.id,label=v) for v in labels])
    db.commit()
    return {"id":p.id}

@app.put("/api/trips/{tid}/polls/{pid}/vote/{oid}")
def vote(tid:int,pid:int,oid:int,m=EDIT,db=DB):
    if not db.query(Option).join(Poll).filter(Poll.trip_id==tid,Poll.id==pid,Option.id==oid).first():
        raise HTTPException(404,"Option unavailable")
    row=db.query(Vote).filter_by(poll_id=pid,user_id=m.user_id).first()
    if not row:
        row=Vote(poll_id=pid,user_id=m.user_id)
        db.add(row)
    row.option_id=oid
    db.commit()
    return {"ok":True}

@app.post("/api/trips/{tid}/comments")
def comment(tid:int,data:MessageInput,m=EDIT,db=DB):
    db.add(Comment(trip_id=tid,user_id=m.user_id,body=data.body))
    db.commit()
    return {"ok":True}
