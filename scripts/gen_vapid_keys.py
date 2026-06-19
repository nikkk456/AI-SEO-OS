"""
Generate a VAPID keypair for Web Push and print it ready to paste into env.

Run ONCE (e.g. `docker compose run --rm api python scripts/gen_vapid_keys.py`),
then set the printed values in your environment / .env:

    VAPID_PUBLIC_KEY=...     # also served to the browser to subscribe
    VAPID_PRIVATE_KEY=...     # server-side only — keep secret
    VAPID_SUBJECT=mailto:support@opsyra.in

Both keys are base64url (no padding): the public key is the uncompressed EC
point the browser's PushManager.subscribe needs as applicationServerKey, and the
private key is the raw P-256 scalar that pywebpush signs with. Rotating the keys
invalidates every existing browser subscription (users simply re-opt-in).
"""

import base64

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def _b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def main() -> None:
    private_key = ec.generate_private_key(ec.SECP256R1())

    priv_scalar = private_key.private_numbers().private_value.to_bytes(32, "big")
    pub_point = private_key.public_key().public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )

    print("# --- VAPID keys: add to your environment / .env ---")
    print(f"VAPID_PUBLIC_KEY={_b64u(pub_point)}")
    print(f"VAPID_PRIVATE_KEY={_b64u(priv_scalar)}")
    print("VAPID_SUBJECT=mailto:support@opsyra.in")


if __name__ == "__main__":
    main()
