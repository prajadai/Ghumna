import json
from unittest.mock import MagicMock, patch

import pytest
from app.registration_email import send_code


@pytest.mark.parametrize("sender,expected", [
    (None, "onboarding@resend.dev"), ("", "onboarding@resend.dev"),
    ("Ghumna <mail@example.org>", "Ghumna <mail@example.org>"),
])
def test_registration_sender(monkeypatch, sender, expected):
    monkeypatch.setenv("RESEND_API_KEY", "test-only")
    if sender is None:
        monkeypatch.delenv("RESEND_FROM", raising=False)
    else:
        monkeypatch.setenv("RESEND_FROM", sender)
    response = MagicMock()
    response.__enter__.return_value.status = 200
    with patch("app.registration_email.urlopen", return_value=response) as transport:
        send_code("recipient@example.test", "TEST-CODE")
    assert json.loads(transport.call_args.args[0].data)["from"] == expected
