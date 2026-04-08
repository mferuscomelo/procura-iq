#!/usr/bin/env python3
"""Trace BOM components and find similar raw materials, companies, and suppliers.

Flow:
1) Input BOM ID.
2) Find consumed product IDs from BOM_Component.
3) Load consumed products from Product.
4) Derive product-name token from SKU (example: RM-C28-glycerin-85e43afb -> glycerin).
5) Find similar products by SKU name match.
6) Print companies using those products and suppliers delivering them.
"""

from __future__ import annotations

import argparse
import sqlite3
from dataclasses import dataclass
from pathlib import Path


@dataclass
class Product:
    id: int
    sku: str | None
    company_id: int | None
    ptype: str | None


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Find similar raw materials for consumed products in a BOM."
    )
    parser.add_argument("bom_id", type=int, help="BOM ID to analyze")
    parser.add_argument(
        "db_path",
        nargs="?",
        default="db.sqlite",
        help="Path to SQLite database file (default: db.sqlite)",
    )
    return parser.parse_args()


def assert_required_tables(conn: sqlite3.Connection) -> None:
    required = {
        "BOM",
        "BOM_Component",
        "Company",
        "Product",
        "Supplier",
        "Supplier_Product",
    }
    rows = conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    existing = {row[0] for row in rows}
    missing = sorted(required - existing)
    if missing:
        raise RuntimeError(f"Missing required tables: {', '.join(missing)}")


def normalize_sku_token(sku: str | None) -> str | None:
    """Extract a likely material name token from a SKU.

    Example expected format: RM-C28-glycerin-85e43afb -> glycerin
    For multi-word names with dashes, keeps middle segments.
    """
    if not sku:
        return None

    parts = [p for p in sku.strip().split("-") if p]
    if not parts:
        return None

    if len(parts) >= 4 and parts[0].upper() == "RM":
        token = "-".join(parts[2:-1])
        return token.lower() if token else None

    if len(parts) >= 3:
        token = "-".join(parts[1:-1])
        return token.lower() if token else None

    return parts[-1].lower()


def fetch_consumed_products(conn: sqlite3.Connection, bom_id: int) -> list[Product]:
    rows = conn.execute(
        """
        SELECT p.Id, p.SKU, p.CompanyId, p.Type
        FROM BOM_Component bc
        JOIN Product p ON p.Id = bc.ConsumedProductId
        WHERE bc.BOMId = ?
        ORDER BY p.Id
        """,
        (bom_id,),
    ).fetchall()
    return [Product(id=r[0], sku=r[1], company_id=r[2], ptype=r[3]) for r in rows]


def fetch_product_by_id(conn: sqlite3.Connection, product_id: int) -> Product | None:
    row = conn.execute(
        "SELECT Id, SKU, CompanyId, Type FROM Product WHERE Id = ?",
        (product_id,),
    ).fetchone()
    if not row:
        return None
    return Product(id=row[0], sku=row[1], company_id=row[2], ptype=row[3])


def find_similar_products(conn: sqlite3.Connection, token: str, exclude_product_id: int) -> list[Product]:
    like_value = f"%{token}%"
    rows = conn.execute(
        """
        SELECT Id, SKU, CompanyId, Type
        FROM Product
        WHERE lower(COALESCE(SKU, '')) LIKE ?
          AND Id <> ?
        ORDER BY Id
        """,
        (like_value, exclude_product_id),
    ).fetchall()
    return [Product(id=r[0], sku=r[1], company_id=r[2], ptype=r[3]) for r in rows]


def company_name(conn: sqlite3.Connection, company_id: int | None) -> str:
    if company_id is None:
        return "(no company)"
    row = conn.execute("SELECT Name FROM Company WHERE Id = ?", (company_id,)).fetchone()
    return row[0] if row else f"(missing company {company_id})"


def suppliers_for_product(conn: sqlite3.Connection, product_id: int) -> list[tuple[int, str]]:
    rows = conn.execute(
        """
        SELECT s.Id, s.Name
        FROM Supplier_Product sp
        JOIN Supplier s ON s.Id = sp.SupplierId
        WHERE sp.ProductId = ?
        ORDER BY s.Name
        """,
        (product_id,),
    ).fetchall()
    return [(r[0], r[1]) for r in rows]


def print_step_header(step_no: int, text: str) -> None:
    print(f"\nStep {step_no}: {text}")
    print("-" * (len(text) + 8))


def main() -> int:
    args = parse_args()
    db_path = Path(args.db_path)
    bom_id = args.bom_id

    if not db_path.exists():
        print(f"Error: database file not found: {db_path}")
        return 1

    conn = sqlite3.connect(str(db_path))
    try:
        assert_required_tables(conn)

        print_step_header(1, f"Validate BOM {bom_id} exists")
        bom_row = conn.execute("SELECT Id, ProducedProductId FROM BOM WHERE Id = ?", (bom_id,)).fetchone()
        if not bom_row:
            print(f"BOM {bom_id} was not found.")
            return 1
        produced_id = bom_row[1]
        produced = fetch_product_by_id(conn, produced_id)
        if produced:
            print(f"Found BOM {bom_id}, produced product: Id={produced.id}, SKU={produced.sku}")
        else:
            print(f"Found BOM {bom_id}, produced product id={produced_id} (missing in Product table)")

        print_step_header(2, "Get consumed products from BOM_Component")
        consumed = fetch_consumed_products(conn, bom_id)
        if not consumed:
            print("No consumed products found for this BOM.")
            return 0
        print(f"Found {len(consumed)} consumed products:")
        for p in consumed:
            print(f"- ProductId={p.id} SKU={p.sku} Type={p.ptype} CompanyId={p.company_id}")

        print_step_header(3, "Extract product-name token from each consumed product SKU")
        consumed_with_tokens: list[tuple[Product, str]] = []
        for p in consumed:
            token = normalize_sku_token(p.sku)
            if not token:
                print(f"- ProductId={p.id}: could not derive token from SKU={p.sku}")
                continue
            consumed_with_tokens.append((p, token))
            print(f"- ProductId={p.id}: token='{token}' from SKU={p.sku}")

        if not consumed_with_tokens:
            print("No valid SKU tokens were extracted, stopping.")
            return 0

        print_step_header(4, "Find similar products by SKU token")
        for source_product, token in consumed_with_tokens:
            print(f"\nSource product: Id={source_product.id} SKU={source_product.sku} token='{token}'")
            similar = find_similar_products(conn, token, source_product.id)
            if not similar:
                print("- No similar products found.")
                continue

            print(f"- Found {len(similar)} similar products:")
            for sp in similar:
                cname = company_name(conn, sp.company_id)
                print(
                    f"  - Similar ProductId={sp.id} SKU={sp.sku} Type={sp.ptype} "
                    f"Company={cname}"
                )

                supplier_rows = suppliers_for_product(conn, sp.id)
                if not supplier_rows:
                    print("    Suppliers: none")
                else:
                    print("    Suppliers:")
                    for sid, sname in supplier_rows:
                        print(f"    - SupplierId={sid} Name={sname}")

        print_step_header(5, "Done")
        print("Analysis complete.")
        return 0
    except Exception as exc:
        print(f"Error: {exc}")
        return 1
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
