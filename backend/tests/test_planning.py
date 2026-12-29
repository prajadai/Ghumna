import os,tempfile
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
tmp=tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"]=os.getenv("TEST_DATABASE_URL","sqlite:///"+str(Path(tmp.name)/"test.db"))
os.environ["COOKIE_SECURE"]="false"
from alembic.config import Config
from alembic import command
from app.main import app
from app.models import Session,Expense,Split
from app.seed import seed

@pytest.fixture(scope="module",autouse=True)
def schema():
    command.upgrade(Config("alembic.ini"),"head")

@pytest.fixture(autouse=True)
def email_transport(monkeypatch):
    from app import registration_email, main
    main.hits.clear()
    sent_codes.clear()
    monkeypatch.setattr(registration_email, "send_code", lambda email,code: sent_codes.update({email:code}))

sent_codes = {}

def account(c,name):
    r=c.post("/api/auth/register",json={"name":name,"email":name+"@example.test","password":"ExamplePass123!"})
    assert r.status_code==202,r.text
    r=c.post("/api/auth/verify",json={"challenge":r.json()["challenge"],"code":sent_codes[name+"@example.test"]})
    assert r.status_code==200,r.text
    return {"Authorization":"Bearer "+r.json()["access"]},r.json()["user"]["id"]

def test_group_workflow():
    c=TestClient(app)
    owner,uid=account(c,"owner")
    viewer,vid=account(c,"viewer")
    editor,eid=account(c,"editor")
    body=dict(title="Lakeside weekend",destination="Pokhara",start="2027-03-01",end="2027-03-04")
    trip=c.post("/api/trips",json=body,headers=owner).json()
    path="/api/trips/"+str(trip["id"])
    def headers(auth):
        t=c.get("/api/trips",headers=owner).json()[0]
        return {**auth,"If-Match":str(t["version"])}
    assert c.get("/api/trips",headers=viewer).json()==[]
    assert c.post(path+"/tasks",headers={**viewer,"If-Match":"1"},json={"title":"Private","assignee":vid}).status_code==404
    for auth,role in [(viewer,"viewer"),(editor,"editor")]:
        token=c.post(path+"/invitations",headers=owner,json={"role":role}).json()["token"]
        assert c.post("/api/invitations/"+token+"/accept",headers=auth).status_code==200
    task={"title":"Book tickets","assignee":eid}
    assert c.post(path+"/tasks",headers=headers(viewer),json=task).status_code==403
    stale=headers(editor)
    assert c.post(path+"/tasks",headers=stale,json=task).status_code==200
    assert c.post(path+"/tasks",headers=stale,json=task).status_code==409
    assert c.post(path+"/tasks",headers=headers(editor),json={**task,"personal":True}).status_code==200
    assert len(c.get("/api/trips",headers=owner).json()[0]["tasks"])==1
    activity={"title":"Breakfast","date":body["start"],"kind":"Food"}
    ids=[c.post(path+"/activities",headers=headers(editor),json=activity).json()["id"] for _ in range(2)]
    assert c.post(path+"/reorder",headers=headers(owner),json={"date":body["start"],"ids":ids[::-1]}).status_code==200
    expense={"title":"Lunch","amount":10001,"payer":uid,"category":"Food","date":body["start"],"request_id":"lunchexpense"}
    assert c.post(path+"/expenses",headers=headers(editor),json=expense).status_code==200
    assert c.post(path+"/expenses",headers=headers(editor),json=expense).status_code==409
    t=c.get("/api/trips",headers=editor).json()[0]
    assert [a["id"] for a in t["activities"]]==ids[::-1]
    assert sorted(t["expenses"][0]["splits"].values())==[3333,3334,3334]
    assert c.delete(path,headers=headers(editor)).status_code==403
    assert c.delete(path,headers=headers(owner)).status_code==200
    with Session() as db:
        assert db.query(Expense).count()==db.query(Split).count()==0

def test_refresh_rotation_and_seed(monkeypatch):
    monkeypatch.setenv("SEED_PASSWORD","seed-password-for-tests")
    seed()
    seed()
    c=TestClient(app)
    response=c.post("/api/auth/login",json={"email":"aarav@example.test","password":"seed-password-for-tests"})
    assert response.status_code==200
    old=c.cookies.get("refresh")
    assert c.post("/api/auth/refresh").status_code==200
    assert c.cookies.get("refresh")!=old
    replay=TestClient(app)
    replay.cookies.set("refresh",old)
    assert replay.post("/api/auth/refresh").status_code==401
    assert c.post("/api/auth/logout").status_code==200
    assert c.post("/api/auth/refresh").status_code==401
    data=c.get("/api/trips",headers={"Authorization":"Bearer "+response.json()["access"]}).json()[0]
    assert len(data["members"])==4 and len(data["activities"])==4 and len(data["expenses"])==2

def test_group_board_and_persistence():
    c=TestClient(app)
    owner,_=account(c,"pollowner")
    editor,_=account(c,"poleditor")
    trip=c.post("/api/trips",headers=owner,json=dict(title="Hike",destination="Nepal",start="2027-01-01",end="2027-01-03")).json()
    path="/api/trips/"+str(trip["id"])
    assert c.get(path+"/board",headers=editor).status_code==404
    token=c.post(path+"/invitations",headers=owner,json={"role":"editor"}).json()["token"]
    assert c.post("/api/invitations/"+token+"/accept",headers=editor).is_success
    def headers(auth):
        return {**auth,"If-Match":str(c.get("/api/trips",headers=owner).json()[0]["version"])}
    assert c.post(path+"/polls",headers=headers(owner),json={"question":"Lunch?","options":["Cafe","Picnic"]}).is_success
    poll=c.get(path+"/board",headers=editor).json()["polls"][0]
    for o in poll["options"]:
        assert c.put(path+"/polls/"+str(poll["id"])+"/vote/"+str(o["id"]),headers=headers(editor)).is_success
    assert c.post(path+"/comments",headers=headers(editor),json={"body":"Bring a picnic blanket."}).is_success
    result=TestClient(app).get(path+"/board",headers=owner).json()
    assert [o["count"] for o in result["polls"][0]["options"]]==[0,1]
    assert result["comments"][0]["body"]=="Bring a picnic blanket."
    assert c.get(path+"/board?offset=20",headers=owner).json()=={"polls":[],"comments":[]}

def test_hosted_origin_and_errors(monkeypatch):
    import app.main as main
    monkeypatch.setattr(main,"origin","https://frontend.example")
    c=TestClient(app)
    assert c.post("/api/auth/logout",headers={"Origin":"https://unrelated.example"}).status_code==403
    assert c.get("/healthz").json()=={"status":"ok"}
    assert c.get("/api/ready").json()=={"ready":True}
    r=c.post("/api/auth/register",json={"email":"bad","password":"secret!"})
    assert r.status_code==422 and "secret!" not in r.text
    assert r.headers["cache-control"]=="private, no-store"

def test_expired_invite_and_conflicting_edits():
    from app.models import Invitation
    from app.auth import digest
    c=TestClient(app)
    owner,_=account(c,"inviteowner")
    guest,_=account(c,"inviteguest")
    t=c.post("/api/trips",headers=owner,json={"title":"Walk","destination":"Valley","start":"2027-03-01","end":"2027-03-02"}).json()
    path="/api/trips/"+str(t["id"])
    token=c.post(path+"/invitations",headers=owner,json={"role":"editor"}).json()["token"]
    with Session.begin() as db:
        db.get(Invitation,digest(token)).expires=0
    assert c.post("/api/invitations/"+token+"/accept",headers=guest).status_code==404
    assert c.get("/api/trips",headers=guest).json()==[]
    activity={"title":"First stop","kind":"Destination","date":t["start"]}
    version={**owner,"If-Match":str(t["version"])}
    item=c.post(path+"/activities",headers=version,json=activity).json()["id"]
    assert c.put(path+"/activities/"+str(item),headers=version,json={**activity,"title":"Old edit"}).status_code==409
    assert c.get("/api/trips",headers=owner).json()[0]["activities"][0]["title"]=="First stop"

def test_registration_requires_mailbox_code():
    c=TestClient(app)
    data={"email":"verify@example.test","password":"TestPassword12","name":"Verifier"}
    pending=c.post("/api/auth/register",json=data)
    assert pending.status_code==202
    assert "access" not in pending.json() and not c.cookies.get("refresh")
    assert c.post("/api/auth/login",json=data).status_code==401
    assert c.post("/api/auth/register",json=data).status_code==429
    payload={**pending.json(),"code":"badbadbadbad"}
    assert c.post("/api/auth/verify",json=payload).status_code==400
    payload["code"]=sent_codes[data["email"]]
    assert c.post("/api/auth/verify",json=payload).status_code==200
    assert c.post("/api/auth/verify",json=payload).status_code==400
    assert c.post("/api/auth/login",json=data).status_code==200

def test_expired_verification():
    from app.models import PendingRegistration
    c=TestClient(app)
    data={"email":"expired@example.test","password":"TestPassword12"}
    pending=c.post("/api/auth/register",json=data).json()
    with Session.begin() as db:
        db.get(PendingRegistration,data["email"]).expires=0
    assert c.post("/api/auth/verify",json={**pending,"code":sent_codes[data["email"]]}).status_code==400
    assert c.post("/api/auth/register",json=data).status_code==202
