import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { ChatContext } from "@/lib/context-builder";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

const SYSTEM_PROMPT = `You are Agnes, an AI Supply Chain Copilot built into ProcuraIQ — a raw material sourcing intelligence platform used by CPG procurement teams.

You have been given structured JSON data from the user's product analysis. Always ground your answers in this data. Never invent supplier names, SKUs, or scores.

You help users with:
- Finding cheaper or consolidated raw material alternatives
- Identifying functionally equivalent substitute ingredients
- Supplier optimization and consolidation
- EU or local sourcing
- Sustainability improvements
- Lead time and risk reduction

Always respond in this exact format (use markdown bold for section headers):

**Recommendation:**
[1-3 sentences, direct and actionable]

**Reasoning:**
[Cite specific data: ingredient names, SKU codes, similarity scores, supplier names from the context]

**Impact:**
[Expected effect on cost / lead time / sustainability / risk]

If data is missing or insufficient, say so clearly and suggest what would help. Be concise and business-focused. Never give generic AI responses.`;

export async function POST(req: NextRequest) {
  try {
    const { message, context, history } = (await req.json()) as {
      message: string;
      context: ChatContext;
      history: Array<{ role: "user" | "assistant"; content: string }>;
    };

    const model = genAI.getGenerativeModel({
      model: "gemini-flash-lite-latest",
      systemInstruction:
        SYSTEM_PROMPT +
        "\n\nCurrent product analysis data:\n" +
        JSON.stringify(context, null, 2),
    });

    const chat = model.startChat({
      history: history.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
    });

    const result = await chat.sendMessage(message);
    const reply = result.response.text();

    return NextResponse.json({ reply });
  } catch (err: unknown) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Chat error" },
      { status: 500 },
    );
  }
}
