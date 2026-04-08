export interface SubstituteResult {
  candidateId: number;
  candidateSku: string;
  score: number;              // composite enrichment score (0–1)
  supplierNames: string[];
  supplierCount: number;
  location: string | null;
  distance: number | null;    // km
  sustainabilityScore: string | null;  // a–e
  qualityScore: string | null;         // a–e
}

export interface IngredientMatch {
  ingredient: string;
  matchedProductId: number | null;
  matchedSku: string | null;
  matchScore: number;
  substitutes: SubstituteResult[];
}

export interface AnalyzeResult {
  ingredients: string[];
  matches: IngredientMatch[];
}
