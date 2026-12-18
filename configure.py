"""Create private Compose settings on first use. No external packages needed."""
from pathlib import Path
import secrets

path = Path(__file__).with_name(".env")
if path.exists():
    print("Keeping existing .env")
else:
    with path.open("x", encoding="utf8") as f:
        f.write("PUBLIC_URL=http://localhost:8090\nBIND=127.0.0.1:8090\n")
        for key in ("POSTGRES_PASSWORD", "KC_PASSWORD", "APP_PASSWORD", "OIDC_SECRET", "SERVICE_SECRET"):
            f.write(f"{key}={secrets.token_hex(32)}\n")
    print("Created .env. Keep it private and back it up with your database.")
