import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { buildChatContext } from "@/lib/context-builder";
import { SubstituteEngine } from "@/lib/substitute-engine";
import {
  AnalyzeInsights,
  AnalyzeResult,
  WeightConfig,
  DEFAULT_WEIGHTS,
} from "@/lib/types";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

async function extractIngredients(
  imageBase64: string,
  mimeType: string,
): Promise<string[]> {
  const model = genAI.getGenerativeModel({ model: "gemini-flash-lite-latest" });

  const result = await model.generateContent([
    {
      inlineData: {
        data: imageBase64,
        mimeType: mimeType as "image/jpeg" | "image/png" | "image/webp",
      },
    },
    'Extract only the ingredient list from this product label image. The text may be in German or English. Look for sections such as Ingredients, Ingredient list, Zutaten, Zutatenliste. Translate every ingredient name to English. Return valid JSON only in exactly this format: {"ingredients":["item 1","item 2"]}. Do not include explanations or nutrition facts. Split ingredients into separate list items. If no ingredients are visible, return {"ingredients":[]}.',
  ]);

  const raw = result.response.text().trim();
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return [];
  const data = JSON.parse(jsonMatch[0]) as { ingredients?: unknown };
  return Array.isArray(data.ingredients)
    ? data.ingredients.filter(
        (s): s is string => typeof s === "string" && s.trim().length > 0,
      )
    : [];
}

function buildFallbackInsights(result: AnalyzeResult): AnalyzeInsights {
  const matchedCount = result.matches.filter(
    (match) => match.matchedProductId !== null,
  ).length;
  const sortedBySubs = [...result.matches].sort(
    (a, b) => b.substitutes.length - a.substitutes.length,
  );
  const topOpportunity = sortedBySubs[0];
  const unmatched = result.matches.filter((match) => match.matchedProductId === null);

  const recommendations = sortedBySubs
    .filter((match) => match.substitutes.length > 0)
    .slice(0, 3)
    .map((match) => ({
      title: `${match.ingredient} alternatives`,
      recommendation: `Review ${match.substitutes[0].candidateSku} as the lead substitute for ${match.ingredient}.`,
      rationale: `${match.substitutes.length} substitute options were identified for this ingredient.`,
      impactedIngredients: [match.ingredient],
    }));

  return {
    headline: topOpportunity
      ? `${topOpportunity.ingredient} has the strongest substitution potential`
      : "Analysis complete",
    summary:
      matchedCount > 0
        ? `Matched ${matchedCount} of ${result.ingredients.length} extracted ingredients against the supplier database.`
        : `Extracted ${result.ingredients.length} ingredients, but no confident database matches were found.`,
    signals: [
      `${result.ingredients.length} ingredients extracted from the label`,
      `${matchedCount} ingredients matched to the database`,
      `${result.matches.reduce((sum, match) => sum + match.substitutes.length, 0)} substitute options identified`,
      unmatched.length > 0
        ? `${unmatched.length} ingredients need manual review or more source data`
        : "All extracted ingredients found a database match",
    ],
    recommendations:
      recommendations.length > 0
        ? recommendations
        : [
            {
              title: "Expand source coverage",
              recommendation:
                "Run a broader supplier search for the unmatched ingredients before making substitution decisions.",
              rationale:
                "The current analysis did not return substitute options above threshold.",
              impactedIngredients: unmatched.map((match) => match.ingredient).slice(0, 3),
            },
          ],
  };
}

async function generateInsights(result: AnalyzeResult): Promise<AnalyzeInsights> {
  const fallback = buildFallbackInsights(result);
  const context = buildChatContext(result);
  const model = genAI.getGenerativeModel({ model: "gemini-flash-lite-latest" });

  const prompt = `
You are generating UI widgets for a procurement analysis screen.
Use only the structured JSON data provided.
Return valid JSON only in this exact shape:
{
  "headline": "short headline",
  "summary": "1-2 sentence business summary",
  "signals": ["signal 1", "signal 2", "signal 3"],
  "recommendations": [
    {
      "title": "short title",
      "recommendation": "specific substitution or sourcing action",
      "rationale": "brief evidence-based explanation",
      "impactedIngredients": ["ingredient 1"]
    }
  ]
}

Rules:
- Keep recommendations grounded in the substitute and ingredient data.
- Provide 2 to 3 recommendations when possible.
- Do not mention data that does not exist in the JSON.
- Keep every field concise and UI-ready.

Analysis JSON:
${JSON.stringify(context, null, 2)}
`.trim();

  try {
    const response = await model.generateContent(prompt);
    const raw = response.response.text().trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;

    const parsed = JSON.parse(jsonMatch[0]) as Partial<AnalyzeInsights>;
    const headline =
      typeof parsed.headline === "string" && parsed.headline.trim()
        ? parsed.headline.trim()
        : fallback.headline;
    const summary =
      typeof parsed.summary === "string" && parsed.summary.trim()
        ? parsed.summary.trim()
        : fallback.summary;
    const signals = Array.isArray(parsed.signals)
      ? parsed.signals
          .filter((signal): signal is string => typeof signal === "string" && signal.trim().length > 0)
          .slice(0, 4)
      : fallback.signals;
    const recommendations = Array.isArray(parsed.recommendations)
      ? parsed.recommendations
          .map((item) => {
            const title =
              typeof item?.title === "string" && item.title.trim()
                ? item.title.trim()
                : null;
            const recommendation =
              typeof item?.recommendation === "string" &&
              item.recommendation.trim()
                ? item.recommendation.trim()
                : null;
            const rationale =
              typeof item?.rationale === "string" && item.rationale.trim()
                ? item.rationale.trim()
                : null;
            if (!title || !recommendation || !rationale) return null;

            return {
              title,
              recommendation,
              rationale,
              impactedIngredients: Array.isArray(item?.impactedIngredients)
                ? item.impactedIngredients.filter(
                    (value): value is string =>
                      typeof value === "string" && value.trim().length > 0,
                  )
                : [],
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
          .slice(0, 3)
      : fallback.recommendations;

    return {
      headline,
      summary,
      signals: signals.length > 0 ? signals : fallback.signals,
      recommendations:
        recommendations.length > 0 ? recommendations : fallback.recommendations,
    };
  } catch (error) {
    console.error("Gemini insights failed", error);
    return fallback;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { imageBase64, mimeType, weights } = body;

    if (!imageBase64 || !mimeType) {
      return NextResponse.json(
        { error: "Missing imageBase64 or mimeType" },
        { status: 400 },
      );
    }

    const weightConfig: WeightConfig = weights ?? DEFAULT_WEIGHTS;

    const ingredients = await extractIngredients(imageBase64, mimeType);
    if (ingredients.length === 0) {
      return NextResponse.json({ ingredients: [], matches: [] });
    }

    const engine = SubstituteEngine.getInstance();
    const matches = engine.analyzeIngredients(ingredients, weightConfig);
    const result: AnalyzeResult = { ingredients, matches };
    const insights = await generateInsights(result);

    return NextResponse.json({ ...result, insights });
  } catch (err: unknown) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal error" },
      { status: 500 },
    );
  }
}
