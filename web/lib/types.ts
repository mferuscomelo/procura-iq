export interface SubstituteResult {
  candidateId: number;
  candidateSku: string;
  score: number;
  supplierNames: string[];
  supplierCount: number;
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
