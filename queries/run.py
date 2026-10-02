"""Run every query in this folder against the Premier League database and print the results.

    python queries/run.py            # all of them
    python queries/run.py 05 10      # just these
"""
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).parent
DB = HERE.parent / "data" / "epl.db"


def main(only):
    conn = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    for f in sorted(HERE.glob("*.sql")):
        if only and not any(f.name.startswith(o) for o in only):
            continue
        sql = f.read_text()
        title = sql.splitlines()[0].lstrip("- ")
        cur = conn.execute(sql)
        cols = [c[0] for c in cur.description]
        rows = cur.fetchall()
        widths = [max(len(str(c)), *(len(str(r[i])) for r in rows)) if rows else len(str(c)) for i, c in enumerate(cols)]
        print(f"\n{f.stem}: {title}")
        print("  " + "  ".join(str(c).ljust(w) for c, w in zip(cols, widths)))
        for r in rows:
            print("  " + "  ".join(str(v).ljust(w) for v, w in zip(r, widths)))


if __name__ == "__main__":
    main(sys.argv[1:])
