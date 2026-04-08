import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { SubstituteEngine } from "@/lib/substitute-engine";
import { WeightConfig, DEFAULT_WEIGHTS } from "@/lib/types";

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
  const data = JSON.parse(jsonMatch[0]);
  return Array.isArray(data.ingredients)
    ? data.ingredients.filter((s: any) => typeof s === "string" && s.trim())
    : [];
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

    return NextResponse.json({ ingredients, matches });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json(
      { error: err.message ?? "Internal error" },
      { status: 500 },
    );
  }
}
