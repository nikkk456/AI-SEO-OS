"""
Provision (or reset) an admin panel operator — the ONLY way an admin is created.

There is deliberately no public/HTTP enrolment route: an admin's credentials and
TOTP secret are minted here, on the server, and the QR + backup codes are shown
exactly once. Run it inside the API container so it shares the app's settings/DB:

    docker compose run --rm \
      -e ADMIN_EMAIL=nikhil@opsyra.com -e ADMIN_PASSWORD='a-long-passphrase' \
      api python scripts/seed_admin.py

Prerequisites (set in the environment / .env first):
    ADMIN_TOTP_ENC_KEY   Fernet key that encrypts the TOTP secret at rest. Make one:
        python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    ADMIN_JWT_SECRET     long random value used to sign admin sessions.

Flags:
    --reset   overwrite an existing admin (new password, new TOTP, new backup codes).

On success it prints the otpauth URI, an ASCII QR to scan with Google/Microsoft
Authenticator, and 10 one-time backup codes. Store the backup codes somewhere
safe — they are shown ONCE and let you in if you lose your phone.
"""

from __future__ import annotations

import argparse
import os
import sys

import qrcode
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

# Ensure repo root on path when run as a file.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.config import settings  # noqa: E402
from core.database.models import AdminUser  # noqa: E402
from modules.admin import security as sec  # noqa: E402


def _print_qr(uri: str) -> None:
    qr = qrcode.QRCode(border=1)
    qr.add_data(uri)
    qr.make(fit=True)
    qr.print_ascii(invert=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Provision an admin panel operator")
    parser.add_argument("--email", default=os.environ.get("ADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.environ.get("ADMIN_PASSWORD", ""))
    parser.add_argument("--reset", action="store_true", help="overwrite an existing admin")
    args = parser.parse_args()

    email = args.email.strip().lower()
    password = args.password

    if not email or not password:
        print("ERROR: provide ADMIN_EMAIL and ADMIN_PASSWORD (env or --email/--password).")
        return 2
    if len(password) < 10:
        print("ERROR: choose a password of at least 10 characters.")
        return 2

    # Fail fast if TOTP encryption is not configured — otherwise the secret can't
    # be stored/decrypted later.
    try:
        sec.encrypt_totp_secret(sec.new_totp_secret())
    except sec.TotpKeyError as exc:
        print(f"ERROR: {exc}")
        return 2

    engine = create_engine(settings.database_url_sync, future=True)
    with Session(engine) as db:
        existing = db.execute(
            select(AdminUser).where(AdminUser.email == email)
        ).scalar_one_or_none()

        if existing and not args.reset:
            print(f"An admin with email {email} already exists. Re-run with --reset to overwrite.")
            return 1

        secret = sec.new_totp_secret()
        plain_codes, code_hashes = sec.generate_backup_codes()

        admin = existing or AdminUser(email=email)
        admin.email = email
        admin.password_hash = sec.hash_password(password)
        admin.totp_secret = sec.encrypt_totp_secret(secret)
        admin.totp_enabled = True
        admin.backup_codes = code_hashes
        admin.disabled = False
        db.add(admin)
        db.commit()

    uri = sec.provisioning_uri(secret, email)

    action = "reset" if existing else "created"
    print()
    print(f"Admin {action}: {email}")
    print("-" * 64)
    print("1) Scan this QR in Google Authenticator / Microsoft Authenticator:")
    print()
    _print_qr(uri)
    print()
    print("   ...or add it manually with this secret / URI:")
    print(f"   secret: {secret}")
    print(f"   uri:    {uri}")
    print()
    print("2) Backup recovery codes (each works ONCE — store them safely):")
    for c in plain_codes:
        print(f"     {c}")
    print("-" * 64)
    print("Done. Sign in at /admin with your email, password, then the 6-digit code.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
