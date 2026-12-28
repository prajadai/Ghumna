import base64, hashlib, hmac, os, secrets, time
import jwt
from fastapi import HTTPException, Response
from .models import Refresh

secret = os.environ.get("JWT_SECRET") or secrets.token_hex(48)
secure = os.getenv("COOKIE_SECURE", "true").lower() == "true"

if os.getenv("APP_ENV") == "hosted" and (
    len(os.environ.get("JWT_SECRET", "")) < 32 or not secure
    or secret.startswith("local-development")
):
    raise RuntimeError("Hosted sessions require a private signing secret and secure cookies")

from threading import BoundedSemaphore
hash_slots = BoundedSemaphore(2)

def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()

def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    with hash_slots:
        key = hashlib.scrypt(password.encode(), salt=salt.encode(), n=2**15, r=8, p=1, maxmem=64*1024*1024)
    return salt + "." + base64.b64encode(key).decode()

def verify(password, encoded):
    return hmac.compare_digest(hash_password(password, encoded.split(".")[0]), encoded)

def issue(db, user, response: Response):
    token = secrets.token_urlsafe(48)
    db.query(Refresh).filter(Refresh.user_id==user.id, Refresh.expires<=int(time.time())).delete()
    db.add(Refresh(token=digest(token), user_id=user.id, expires=int(time.time())+2592000))
    db.commit()
    response.set_cookie("refresh", token, max_age=2592000, httponly=True, secure=secure, samesite="strict", path="/api/auth")
    access = jwt.encode({"sub":str(user.id),"exp":int(time.time())+900}, secret, algorithm="HS256")
    return {"access":access,"user":{"id":user.id,"name":user.name,"email":user.email,"picture":user.picture}}

def identity(header):
    try:
        scheme, token = header.split()
        if scheme.lower() != "bearer":
            raise ValueError()
        return int(jwt.decode(token,secret,algorithms=["HS256"])["sub"])
    except (ValueError, jwt.InvalidTokenError):
        raise HTTPException(401,"Please sign in again")
