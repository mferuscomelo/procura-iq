import { AnalyzeResult } from "./types";

export interface ChatContext {
  hasData: boolean;
  summary: {
    totalIngredients: number;
    matchedIngredients: number;
    totalSubstitutes: number;
    ingredientsWithNoMatch: string[];
  };
  ingredients: Array<{
    name: string;
    matched: boolean;
    matchedSku: string | null;
    matchConfidence: string; // "high" | "medium" | "low" | "none"
    substitutes: Array<{
      rank: number;
      sku: string;
      matchScore: number;
      matchLabel: string;
      location: string | null;
      distanceKm: number | null;
      sustainabilityGrade: string | null;
      spherecastQualityGrade: string | null;
      suppliers: string[];
      totalSupplierCount: number;
    }>;
  }>;
}

export function buildChatContext(result: AnalyzeResult | null): ChatContext {
  if (!result) {
    return {
      hasData: false,
      summary: {
        totalIngredients: 0,
        matchedIngredients: 0,
        totalSubstitutes: 0,
        ingredientsWithNoMatch: [],
      },
      ingredients: [],
    };
  }

  const matched = result.matches.filter((m) => m.matchedProductId !== null);
  const unmatched = result.matches.filter((m) => m.matchedProductId === null);

  return {
    hasData: true,
    summary: {
      totalIngredients: result.ingredients.length,
      matchedIngredients: matched.length,
      totalSubstitutes: result.matches.reduce(
        (s, m) => s + m.substitutes.length,
        0,
      ),
      ingredientsWithNoMatch: unmatched.map((m) => m.ingredient),
    },
    ingredients: result.matches.map((m) => ({
      name: m.ingredient,
      matched: m.matchedProductId !== null,
      matchedSku: m.matchedSku,
      matchConfidence:
        m.matchScore >= 0.8
          ? "high"
          : m.matchScore >= 0.5
            ? "medium"
            : m.matchScore > 0
              ? "low"
              : "none",
      substitutes: m.substitutes.map((sub, i) => ({
        rank: i + 1,
        sku: sub.candidateSku,
        matchScore: Math.round(sub.score * 100),
        matchLabel:
          sub.score >= 0.9
            ? "excellent"
            : sub.score >= 0.7
              ? "good"
              : sub.score >= 0.5
                ? "fair"
                : "low",
        location: sub.location,
        distanceKm: sub.distance,
        sustainabilityGrade: sub.sustainabilityScore,
        spherecastQualityGrade: sub.qualityScore,
        suppliers: sub.supplierNames,
        totalSupplierCount: sub.supplierCount,
      })),
    })),
  };
}

export function getSuggestedPrompts(context: ChatContext): string[] {
  if (!context.hasData) {
    return [
      "What can ProcuraIQ help me with?",
      "How does ingredient substitution work?",
      "What data do I need to upload?",
    ];
  }

  const mostSubs = [...context.ingredients]
    .filter((i) => i.substitutes.length > 0)
    .sort((a, b) => b.substitutes.length - a.substitutes.length)[0];

  const noMatch = context.ingredients.filter((i) => !i.matched);

  return [
    mostSubs
      ? `Which substitute for ${mostSubs.name} is cheapest?`
      : "Find cheaper raw material alternatives",
    "Which ingredient has the highest optimization potential?",
    noMatch.length > 0
      ? `Why wasn't ${noMatch[0].name} matched?`
      : "Show EU-based supplier options",
  ];
}
