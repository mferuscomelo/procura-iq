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
  coBuyerCount: number;          // other companies in DB ordering the same ingredient
}

export interface AnalyzeRecommendation {
  title: string;
  recommendation: string;
  rationale: string;
  impactedIngredients: string[];
}

export interface AnalyzeInsights {
  headline: string;
  summary: string;
  signals: string[];
  recommendations: AnalyzeRecommendation[];
}

export interface AnalyzeResult {
  ingredients: string[];
  matches: IngredientMatch[];
  insights?: AnalyzeInsights | null;
}

export type WeightLevel = 'low' | 'medium' | 'high';

export interface WeightConfig {
  quality: WeightLevel;
  sustainability: WeightLevel;
  distance: WeightLevel;
  location: WeightLevel;
}

export const DEFAULT_WEIGHTS: WeightConfig = {
  quality: 'high',
  sustainability: 'high',
  distance: 'medium',
  location: 'low',
};
