"""Create a sample shared trip once, with an operator-supplied password."""
import os
from datetime import date,timedelta
from .auth import hash_password
from .models import Session,User,Trip,Member,Checklist,Task,Day,Activity,Expense,Split

def seed():
    password=os.environ.get("SEED_PASSWORD","")
    if len(password)<12:
        raise SystemExit("Set SEED_PASSWORD to at least 12 characters.")
    with Session.begin() as db:
        if db.query(User).filter_by(email="aarav@example.test").first():
            return
        people=[]
        for name in ["Aarav Sharma","Maya Gurung","Rohan Thapa","Sita Rai"]:
            u=User(name=name,email=name.split()[0].lower()+"@example.test",password=hash_password(password))
            db.add(u)
            people.append(u)
        start=date.today()+timedelta(days=12)
        trip=Trip(title="Kathmandu to Pokhara",destination="Pokhara, Nepal",start=start,end=start+timedelta(days=4),budget=6000000,description="A lakeside escape with friends, from Kathmandu to the foothills of Annapurna.")
        db.add(trip)
        db.flush()
        for i,p in enumerate(people):
            db.add(Member(trip_id=trip.id,user_id=p.id,role="owner" if i==0 else "editor"))
        c=Checklist(trip_id=trip.id)
        days=[Day(trip_id=trip.id,date=start+timedelta(days=i)) for i in range(2)]
        db.add_all([c,*days])
        db.flush()
        for i,title in enumerate(["Book tourist bus tickets","Confirm hotel reservation","Pack hiking essentials","Download offline maps"]):
            db.add(Task(checklist_id=c.id,title=title,assignee=people[i].id,due=start-timedelta(days=5-i),done=i==3))
        for i,(title,kind,location,at) in enumerate([("Drive to Pokhara","Transport","Kathmandu → Pokhara","07:00"),("Check in at Lakeside","Stay","Lakeside, Pokhara","14:00"),("Boating on Phewa Lake","Activity","Phewa Lake","16:00"),("Sunrise at Sarangkot","Destination","Sarangkot","05:30")]):
            db.add(Activity(day_id=days[int(i==3)].id,title=title,kind=kind,location=location,time=at,position=i,author=people[1].id,editor=people[1].id))
        for i,(title,amount,category) in enumerate([("Lakeside hotel deposit",1200000,"Stay"),("Bus reservations",480000,"Transport")]):
            e=Expense(trip_id=trip.id,title=title,amount=amount,category=category,payer=people[1-i].id,date=date.today(),request_id="seed-expense-"+str(i))
            db.add(e)
            db.flush()
            db.add_all([Split(expense_id=e.id,user_id=p.id,amount=amount//4) for p in people])
if __name__=="__main__":
    seed()
