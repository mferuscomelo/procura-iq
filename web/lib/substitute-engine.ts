import { Product, loadProducts, loadBomComponents, loadSupplierProducts, loadSupplierNames } from './db';

function normalizeText(text: string): string {
  return text.toLowerCase()
    .replace(/[_/\\-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set(['the','and','for','with','of','in','to','a','an','material','raw','product','item','component','rm','fg']);

function tokenize(text: string): string[] {
  return normalizeText(text).split(' ').filter(t => !STOP_WORDS.has(t) && t.length > 1);
}

/**
 * Extract only the ingredient name tokens from a SKU, stripping:
 *   - type prefix: RM / FG
 *   - company code: letter + digits (e.g. C14, C7)
 *   - trailing hash: 6-10 lowercase hex chars (e.g. c130b713)
 *
 * e.g. "RM-C14-vitamin-b6-c130b713" → {"vitamin", "b6"}
 *      "RM-C14-omega3-fish-oil-a1b2c3d4" → {"omega3", "fish", "oil"}
 */
function extractIngredientTokens(sku: string): Set<string> {
  const parts = sku.toLowerCase().split(/[-_]+/);
  let start = 0;
  let end = parts.length;

  // Strip type prefix (rm, fg)
  if (start < end && (parts[start] === 'rm' || parts[start] === 'fg')) start++;
  // Strip company code: single letter followed by digits (e.g. c14, c7, c1)
  if (start < end && /^[a-z]\d+$/.test(parts[start])) start++;
  // Strip trailing hash: 6–10 lowercase hex chars
  if (end > start && /^[0-9a-f]{6,10}$/.test(parts[end - 1])) end--;

  return new Set(parts.slice(start, end).filter(p => p.length >= 1));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  const inter = new Set([...a].filter(x => b.has(x)));
  const union = new Set([...a, ...b]);
  return inter.size / union.size;
}

function cosineSim(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  for (const [k, v] of a) { if (b.has(k)) dot += v * b.get(k)!; }
  const da = Math.sqrt([...a.values()].reduce((s, v) => s + v * v, 0));
  const db = Math.sqrt([...b.values()].reduce((s, v) => s + v * v, 0));
  return da === 0 || db === 0 ? 0 : dot / (da * db);
}

export interface SubstituteResult {
  candidateId: number;
  candidateSku: string;
  score: number;
  nameJaccard: number;
  nameSeq: number;
  neighborCos: number;
  supplierOverlap: number;
  usageOverlap: number;
  supplierCount: number;
  supplierNames: string[];
  reason: string;
}

export interface IngredientMatch {
  ingredient: string;
  matchedProductId: number | null;
  matchedSku: string | null;
  matchScore: number;
  substitutes: SubstituteResult[];
}

let _engineCache: SubstituteEngine | null = null;

export class SubstituteEngine {
  private products: Map<number, Product>;
  private componentToBoms: Map<number, Set<number>>;
  private bomToComponents: Map<number, Set<number>>;
  private supplierMap: Map<number, Set<number>>;
  private supplierNames: Map<number, string>;
  private ingredientTokens: Map<number, Set<string>>;   // stripped SKU ingredient tokens
  private neighborTokens: Map<number, Map<string, number>>;

  constructor() {
    this.products = loadProducts();
    this.supplierNames = loadSupplierNames();

    this.componentToBoms = new Map();
    this.bomToComponents = new Map();
    for (const { bomId, componentId } of loadBomComponents()) {
      if (!this.componentToBoms.has(componentId)) this.componentToBoms.set(componentId, new Set());
      if (!this.bomToComponents.has(bomId)) this.bomToComponents.set(bomId, new Set());
      this.componentToBoms.get(componentId)!.add(bomId);
      this.bomToComponents.get(bomId)!.add(componentId);
    }

    this.supplierMap = new Map();
    for (const { supplierId, productId } of loadSupplierProducts()) {
      if (!this.supplierMap.has(productId)) this.supplierMap.set(productId, new Set());
      this.supplierMap.get(productId)!.add(supplierId);
    }

    this.ingredientTokens = new Map();
    this.neighborTokens = new Map();
    this._buildIndexes();
  }

  private _buildIndexes() {
    for (const [pid, prod] of this.products) {
      this.ingredientTokens.set(pid, extractIngredientTokens(prod.sku));
    }
    // BOM neighbor token context (uses full SKU tokens for richer context signal)
    for (const [componentId, bomIds] of this.componentToBoms) {
      const counter = new Map<string, number>();
      for (const bomId of bomIds) {
        for (const otherId of (this.bomToComponents.get(bomId) ?? new Set())) {
          if (otherId === componentId) continue;
          for (const t of (this.ingredientTokens.get(otherId) ?? new Set())) {
            counter.set(t, (counter.get(t) ?? 0) + 1);
          }
        }
      }
      this.neighborTokens.set(componentId, counter);
    }
  }

  private isRawMaterial(id: number): boolean {
    const p = this.products.get(id);
    return p?.type === 'raw-material';
  }

  scoreCandidate(targetId: number, candId: number): Omit<SubstituteResult, 'candidateId' | 'candidateSku' | 'supplierCount' | 'supplierNames' | 'reason'> {
    const targetIng = this.ingredientTokens.get(targetId) ?? new Set<string>();
    const candIng = this.ingredientTokens.get(candId) ?? new Set<string>();

    // Primary: exact ingredient token overlap (stripped SKU, no hash/company noise)
    const ingredientJaccard = jaccard(targetIng, candIng);

    const targetSuppliers = new Set([...(this.supplierMap.get(targetId) ?? new Set())].map(String));
    const candSuppliers = new Set([...(this.supplierMap.get(candId) ?? new Set())].map(String));
    const supplierOverlap = jaccard(targetSuppliers, candSuppliers);

    const targetBoms = new Set([...(this.componentToBoms.get(targetId) ?? new Set())].map(String));
    const candBoms = new Set([...(this.componentToBoms.get(candId) ?? new Set())].map(String));
    const usageOverlap = jaccard(targetBoms, candBoms);

    const neighborCos = cosineSim(
      this.neighborTokens.get(targetId) ?? new Map(),
      this.neighborTokens.get(candId) ?? new Map()
    );

    const score = ingredientJaccard;

    return {
      score: Math.round(score * 1000) / 1000,
      nameJaccard: Math.round(ingredientJaccard * 1000) / 1000,
      nameSeq: 0,
      supplierOverlap: Math.round(supplierOverlap * 1000) / 1000,
      usageOverlap: Math.round(usageOverlap * 1000) / 1000,
      neighborCos: Math.round(neighborCos * 1000) / 1000,
    };
  }

  private explainScore(s: ReturnType<SubstituteEngine['scoreCandidate']>): string {
    const reasons: string[] = [];
    if (s.nameJaccard >= 0.90) reasons.push('exact same ingredient');
    else if (s.nameJaccard >= 0.60) reasons.push('strong ingredient name match');
    else if (s.nameJaccard >= 0.35) reasons.push('partial ingredient name overlap');
    if (s.neighborCos >= 0.40) reasons.push('appears in similar BOM contexts');
    if (s.supplierOverlap > 0) reasons.push('shares supplier with target');
    if (s.usageOverlap > 0) reasons.push('co-occurs in related BOMs');
    if (reasons.length === 0) reasons.push('low-confidence contextual match');
    return reasons.join('; ');
  }

  findSubstitutes(targetId: number, topK = 5, minScore = 0.15): SubstituteResult[] {
    const results: SubstituteResult[] = [];
    for (const [candId] of this.products) {
      if (candId === targetId) continue;
      if (!this.isRawMaterial(candId)) continue;
      const scores = this.scoreCandidate(targetId, candId);
      if (scores.score < minScore) continue;
      const supplierIds = [...(this.supplierMap.get(candId) ?? new Set())];
      results.push({
        candidateId: candId,
        candidateSku: this.products.get(candId)?.sku ?? '',
        supplierCount: supplierIds.length,
        supplierNames: supplierIds.slice(0, 3).map(id => this.supplierNames.get(id) ?? `S${id}`),
        reason: this.explainScore(scores),
        ...scores,
      });
    }
    return results.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  matchIngredientToProduct(ingredient: string): { productId: number; sku: string; score: number } | null {
    // Tokenize the user-provided ingredient text and compare against ingredient tokens
    // extracted from each SKU (stripped of RM/company/hash noise)
    const ingTokens = new Set(
      normalizeText(ingredient).split(' ').filter(t => t.length >= 1)
    );
    let best: { productId: number; sku: string; score: number } | null = null;

    for (const [pid] of this.products) {
      if (!this.isRawMaterial(pid)) continue;
      const skuIngTokens = this.ingredientTokens.get(pid) ?? new Set<string>();
      const score = jaccard(ingTokens, skuIngTokens);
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
      const substitutes = this.findSubstitutes(match.productId, 5);
      return {
        ingredient,
        matchedProductId: match.productId,
        matchedSku: match.sku,
        matchScore: match.score,
        substitutes,
      };
    });
  }

  static getInstance(): SubstituteEngine {
    if (!_engineCache) _engineCache = new SubstituteEngine();
    return _engineCache;
  }
}
