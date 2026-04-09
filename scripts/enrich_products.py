"""
Add location, distance, sustainability_score, and spherecast_quality_score
to ALL products in db.sqlite with randomly generated data.

Run from the project root:
    python scripts/enrich_products.py
"""

import sqlite3
import random
from pathlib import Path

DB_PATH = Path(__file__).parent.parent / "db.sqlite"

# (country, min_km, max_km) — distances from central Europe reference
LOCATIONS = [
    ("Germany",        100,   800),
    ("Netherlands",    100,   600),
    ("France",         500,  1300),
    ("Poland",         600,  1500),
    ("Spain",         1500,  2500),
    ("Italy",         1000,  2000),
    ("Austria",        500,  1100),
    ("Belgium",        200,   700),
    ("Sweden",         900,  1600),
    ("Czech Republic", 400,  1000),
    ("Switzerland",    600,  1200),
    ("Denmark",        700,  1300),
    ("USA",           7500,  9500),
    ("Canada",        7000,  9000),
    ("Brazil",        9000, 11000),
    ("Mexico",        9000, 10500),
    ("China",         7000,  9500),
    ("India",         6500,  8500),
    ("Japan",         9000, 11000),
    ("South Korea",   8500, 10500),
]

# Weighted toward middle grades (realistic distribution)
GRADES  = ["a", "b", "c", "d", "e"]
WEIGHTS = [0.10, 0.30, 0.35, 0.20, 0.05]

# 55 % EU, 25 % Asia, 20 % Americas
LOCATION_WEIGHTS = [
    14, 12, 10, 8, 6, 6, 5, 5, 5, 4, 4, 3,  # EU (12 entries)
     8,  6,  4,  4,                           # Americas (4 entries)
     8,  7,  5,  4,                           # Asia (4 entries)
]


def add_columns(conn: sqlite3.Connection) -> None:
    cols = {r[1] for r in conn.execute("PRAGMA table_info(Product)").fetchall()}
    additions = [
        ("location",                "TEXT"),
        ("distance",                "REAL"),
        ("sustainability_score",    "TEXT"),
        ("spherecast_quality_score","TEXT"),
    ]
    for col, col_type in additions:
        if col not in cols:
            conn.execute(f"ALTER TABLE Product ADD COLUMN {col} {col_type}")
            print(f"  Added column: {col}")
        else:
            print(f"  Column already exists: {col}")


def populate(conn: sqlite3.Connection) -> int:
    rows = conn.execute("SELECT Id FROM Product").fetchall()

    updates = []
    for (product_id,) in rows:
        country, min_km, max_km = random.choices(LOCATIONS, weights=LOCATION_WEIGHTS)[0]
        distance = round(random.uniform(min_km, max_km), 1)
        sustain  = random.choices(GRADES, weights=WEIGHTS)[0]
        quality  = random.choices(GRADES, weights=WEIGHTS)[0]
        updates.append((country, distance, sustain, quality, product_id))

    conn.executemany(
        """UPDATE Product
           SET location = ?, distance = ?,
               sustainability_score = ?, spherecast_quality_score = ?
           WHERE Id = ?""",
        updates,
    )
    conn.commit()
    return len(updates)


def main() -> None:
    print(f"Database: {DB_PATH}")
    if not DB_PATH.exists():
        raise FileNotFoundError(f"db.sqlite not found at {DB_PATH}")

    conn = sqlite3.connect(DB_PATH)
    try:
        print("Adding columns…")
        add_columns(conn)

        print("Populating data…")
        n = populate(conn)
        print(f"Done — enriched {n} raw-material products.")

        # Quick sanity check
        sample = conn.execute(
            """SELECT SKU, location, distance, sustainability_score, spherecast_quality_score
               FROM Product WHERE Type='raw-material' LIMIT 5"""
        ).fetchall()
        print("\nSample rows:")
        for row in sample:
            print(f"  {row[0][:35]:<35}  {row[1]:<15}  {row[2]:>7.1f} km  "
                  f"sustain={row[3]}  quality={row[4]}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
