import { Product, loadProducts, loadBomComponents, loadSupplierProducts, loadSupplierNames } from './db';
import { SubstituteResult, IngredientMatch } from './types';

// ─── text helpers (used only for candidate finding, not scoring) ─────────────

function normalizeText(text: string): string {
  return text.toLowerCase()
    .replace(/[_/\\-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'the','and','for','with','of','in','to','a','an',
  'material','raw','product','item','component','rm','fg',
]);

/**
 * Extract ingredient name tokens from a SKU by stripping:
 *   - type prefix (RM / FG)
 *   - company code (e.g. C14)
 *   - trailing hex hash (e.g. c130b713)
 */
function extractIngredientTokens(sku: string): Set<string> {
  const parts = sku.toLowerCase().split(/[-_]+/);
  let start = 0;
  let end = parts.length;
  if (start < end && (parts[start] === 'rm' || parts[start] === 'fg')) start++;
  if (start < end && /^[a-z]\d+$/.test(parts[start])) start++;
  if (end > start && /^[0-9a-f]{6,10}$/.test(parts[end - 1])) end--;
  return new Set(parts.slice(start, end).filter(p => p.length >= 1));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  const inter = new Set([...a].filter(x => b.has(x)));
  return inter.size / new Set([...a, ...b]).size;
}

// ─── enrichment score ────────────────────────────────────────────────────────

const GRADE: Record<string, number> = { a: 1.0, b: 0.75, c: 0.5, d: 0.25, e: 0.0 };
const MAX_DISTANCE = 12_000; // km — beyond this distance score = 0

const EU_COUNTRIES = new Set([
  'germany','netherlands','france','poland','spain','italy','austria','belgium',
  'sweden','czech republic','denmark','finland','portugal','hungary','romania',
  'switzerland','norway','slovakia','slovenia','croatia','bulgaria','greece',
]);

function locationZoneScore(location: string | null): number {
  if (!location) return 0.5;
  const loc = location.toLowerCase();
  if (EU_COUNTRIES.has(loc)) return 1.0;
  if (['usa','canada','brazil','mexico','argentina'].some(c => loc.includes(c))) return 0.6;
  return 0.45; // Asia / other
}

/**
 * Composite substitution match score using ONLY the enrichment fields.
 * Weights: quality 35 % · sustainability 30 % · distance 20 % · location 15 %
 */
export function computeEnrichmentScore(
  location: string | null,
  distance: number | null,
  sustainabilityScore: string | null,
  qualityScore: string | null,
): number {
  const quality  = GRADE[qualityScore?.toLowerCase() ?? '']  ?? 0.5;
  const sustain  = GRADE[sustainabilityScore?.toLowerCase() ?? ''] ?? 0.5;
  const distScore = distance != null
    ? Math.max(0, 1 - distance / MAX_DISTANCE)
    : 0.5;
  const locScore = locationZoneScore(location);

  return (
    0.35 * quality +
    0.30 * sustain +
    0.20 * distScore +
    0.15 * locScore
  );
}

// ─── engine ──────────────────────────────────────────────────────────────────

let _engineCache: SubstituteEngine | null = null;

export class SubstituteEngine {
  private products: Map<number, Product>;
  private supplierMap: Map<number, Set<number>>;
  private supplierNames: Map<number, string>;
  private ingredientTokens: Map<number, Set<string>>;

  constructor() {
    this.products    = loadProducts();
    this.supplierNames = loadSupplierNames();

    this.supplierMap = new Map();
    for (const { supplierId, productId } of loadSupplierProducts()) {
      if (!this.supplierMap.has(productId)) this.supplierMap.set(productId, new Set());
      this.supplierMap.get(productId)!.add(supplierId);
    }

    this.ingredientTokens = new Map();
    for (const [pid, prod] of this.products) {
      this.ingredientTokens.set(pid, extractIngredientTokens(prod.sku));
    }
  }

  private isRawMaterial(id: number): boolean {
    return this.products.get(id)?.type === 'raw-material';
  }

  /** SKU-based jaccard — used only to FIND functionally similar candidates */
  private skuSimilarity(targetId: number, candId: number): number {
    const a = this.ingredientTokens.get(targetId) ?? new Set<string>();
    const b = this.ingredientTokens.get(candId)   ?? new Set<string>();
    return jaccard(a, b);
  }

  findSubstitutes(targetId: number, topK = 5): SubstituteResult[] {
    const targetToks = this.ingredientTokens.get(targetId) ?? new Set<string>();
    const results: SubstituteResult[] = [];

    for (const [candId, prod] of this.products) {
      if (candId === targetId) continue;
      if (!this.isRawMaterial(candId)) continue;

      // Filter: ALL target tokens must be present in candidate
      // (candidate may have extra tokens — "agave inulin" matches "inulin",
      //  but "vitamin b12" does NOT match "vitamin b6")
      if (targetToks.size === 0) continue;
      const candToks = this.ingredientTokens.get(candId) ?? new Set<string>();
      if (![...targetToks].every(t => candToks.has(t))) continue;

      // Score purely on enrichment data
      const score = computeEnrichmentScore(
        prod.location,
        prod.distance,
        prod.sustainabilityScore,
        prod.qualityScore,
      );

      const supplierIds = [...(this.supplierMap.get(candId) ?? new Set())];
      results.push({
        candidateId: candId,
        candidateSku: prod.sku,
        score: Math.round(score * 1000) / 1000,
        supplierNames: supplierIds.slice(0, 3).map(id => this.supplierNames.get(id) ?? `S${id}`),
        supplierCount: supplierIds.length,
        location: prod.location,
        distance: prod.distance != null ? Math.round(prod.distance) : null,
        sustainabilityScore: prod.sustainabilityScore,
        qualityScore: prod.qualityScore,
      });
    }

    // Rank by enrichment score (best first)
    return results.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  matchIngredientToProduct(ingredient: string): { productId: number; sku: string; score: number } | null {
    const ingTokens = new Set(
      normalizeText(ingredient).split(' ').filter(t => t.length >= 1)
    );
    let best: { productId: number; sku: string; score: number } | null = null;

    for (const [pid] of this.products) {
      if (!this.isRawMaterial(pid)) continue;
      const score = jaccard(ingTokens, this.ingredientTokens.get(pid) ?? new Set());
      if (score > (best?.score ?? 0)) {
        best = { productId: pid, sku: this.products.get(pid)!.sku, score };
      }
    }
    return best && best.score > 0.1 ? best : null;
  }

  analyzeIngredients(ingredients: string[]): IngredientMatch[] {
    return ingredients.map(ingredient => {
      const match = this.matchIngredientToProduct(ingredient);
      if (!match) {
        return { ingredient, matchedProductId: null, matchedSku: null, matchScore: 0, substitutes: [] };
      }
      return {
        ingredient,
        matchedProductId: match.productId,
        matchedSku: match.sku,
        matchScore: match.score,
        substitutes: this.findSubstitutes(match.productId),
      };
    });
  }

  static getInstance(): SubstituteEngine {
    if (!_engineCache) _engineCache = new SubstituteEngine();
    return _engineCache;
  }

  static resetCache(): void {
    _engineCache = null;
  }
}
