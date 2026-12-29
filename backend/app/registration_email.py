import json
import os
from urllib.error import URLError
from urllib.request import Request, urlopen

from fastapi import HTTPException


def send_code(email: str, code: str):
    key = os.getenv("RESEND_API_KEY")
    sender = os.getenv("RESEND_FROM", "").strip() or "onboarding@resend.dev"
    if not key:
        raise HTTPException(503, "Registration email is not configured yet.")
    payload = {
        "from": sender, "to": [email], "subject": "Verify your Ghumna registration",
        "text": f"Your Ghumna verification code is {code}. Enter it in the registration window within 15 minutes. If you did not request this, ignore this email.",
    }
    request = Request("https://api.resend.com/emails", data=json.dumps(payload).encode(),
                      headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "Ghumna/1.0"})
    try:
        with urlopen(request, timeout=10) as response:
            if response.status != 200:
                raise HTTPException(503, "Email delivery is unavailable. Try again later.")
    except (URLError, TimeoutError, OSError):
        raise HTTPException(503, "Email delivery is unavailable. Try again later.") from None
