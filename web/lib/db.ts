import Database from 'better-sqlite3';
import path from 'path';

const DB_PATH = path.join(process.cwd(), '..', 'db.sqlite');

export interface Product {
  id: number;
  sku: string;
  companyId: number | null;
  type: string;
  location: string | null;
  distance: number | null;
  sustainabilityScore: string | null;
  qualityScore: string | null;
}

export interface SupplierProduct {
  supplierId: number;
  productId: number;
}

export interface BomComponent {
  bomId: number;
  componentId: number;
}

export interface BomRecord {
  id: number;
  producedProductId: number;
}

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!_db) {
    _db = new Database(DB_PATH, { readonly: true });
  }
  return _db;
}

export function loadProducts(): Map<number, Product> {
  const db = getDb();
  const rows = db.prepare(
    'SELECT Id, SKU, CompanyId, Type, location, distance, sustainability_score, spherecast_quality_score FROM Product'
  ).all() as any[];
  const map = new Map<number, Product>();
  for (const r of rows) {
    map.set(r.Id, {
      id: r.Id,
      sku: r.SKU ?? '',
      companyId: r.CompanyId,
      type: r.Type ?? '',
      location: r.location ?? null,
      distance: r.distance ?? null,
      sustainabilityScore: r.sustainability_score ?? null,
      qualityScore: r.spherecast_quality_score ?? null,
    });
  }
  return map;
}

export function loadBomComponents(): BomComponent[] {
  const db = getDb();
  const rows = db.prepare('SELECT BOMId, ConsumedProductId FROM BOM_Component').all() as any[];
  return rows.map(r => ({ bomId: r.BOMId, componentId: r.ConsumedProductId }));
}

export function loadBoms(): BomRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT Id, ProducedProductId FROM BOM').all() as any[];
  return rows.map(r => ({ id: r.Id, producedProductId: r.ProducedProductId }));
}

export function loadSupplierProducts(): SupplierProduct[] {
  const db = getDb();
  const rows = db.prepare('SELECT SupplierId, ProductId FROM Supplier_Product').all() as any[];
  return rows.map(r => ({ supplierId: r.SupplierId, productId: r.ProductId }));
}

export function loadSupplierNames(): Map<number, string> {
  const db = getDb();
  const rows = db.prepare('SELECT Id, Name FROM Supplier').all() as any[];
  const map = new Map<number, string>();
  for (const r of rows) {
    map.set(r.Id, r.Name ?? `Supplier ${r.Id}`);
  }
  return map;
}
