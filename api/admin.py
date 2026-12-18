"""Grant or revoke local app administration from the trusted Docker host."""
import argparse
import psycopg

parser = argparse.ArgumentParser()
parser.add_argument("email")
parser.add_argument("--revoke", action="store_true")
args = parser.parse_args()
with psycopg.connect() as db:
    row = db.execute("UPDATE people SET admin=%s WHERE email=%s RETURNING id",
                     (not args.revoke, args.email.lower())).fetchone()
    if not row:
        raise SystemExit("Сначала зарегистрируйтесь на сайте с этим адресом")
    db.execute("DELETE FROM links WHERE owner=%s OR issuer=%s", (row[0], row[0]))
    if args.revoke:
        db.execute("DELETE FROM sessions WHERE owner=%s", (row[0],))
print("Права сняты" if args.revoke else "Права выданы. Обновите страницу.")
