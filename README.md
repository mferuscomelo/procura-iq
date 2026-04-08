# ProcuraIQ

ProcuraIQ is a procurement-focused demo app for extracting ingredients from a product label, matching those ingredients to raw materials in a local supplier database, surfacing substitute options, and letting a chat agent explain the results.

The project currently combines:

- `Next.js` for the web app
- `Gemini` for ingredient extraction, recommendations, and chat
- `ElevenLabs` for optional Agnes voice playback
- `SQLite` for product and supplier data
- a local substitute engine for candidate matching and ranking

## What The App Does

1. A user uploads a product label image.
2. Gemini extracts and normalizes the ingredient list.
3. The app matches each ingredient against raw materials in `db.sqlite`.
4. The substitute engine finds alternative raw materials and scores them using enrichment fields like location, distance, sustainability, and quality.
5. Gemini generates UI-ready procurement insights.
6. Agnes, the embedded copilot, answers follow-up questions grounded in the analysis data.
7. If ElevenLabs is configured, Agnes can speak assistant replies.

## Repository Layout

```text
procura-iq/
├── db.sqlite                     # Local product / supplier database
├── extract_ingredients.py        # Standalone OpenAI image extraction script
├── scripts/
│   └── enrich_products.py        # Adds demo enrichment data into Product table
├── data/
│   └── test.PNG                  # Sample image
├── README.md                     # Main documentation
└── web/
    ├── app/
    │   ├── api/
    │   │   ├── analyze/route.ts  # Main analysis endpoint
    │   │   ├── chat/route.ts     # Agnes chat endpoint
    │   │   └── voice/route.ts    # ElevenLabs proxy endpoint
    │   ├── globals.css           # Global styling
    │   ├── layout.tsx            # App shell
    │   └── page.tsx              # Main UI
    ├── components/
    │   └── ChatBot.tsx           # Agnes chat window
    ├── lib/
    │   ├── context-builder.ts    # Chat context shaping
    │   ├── db.ts                 # SQLite access helpers
    │   ├── substitute-engine.ts  # Ingredient/product matching logic
    │   └── types.ts              # Shared TS types
    ├── package.json
    └── .env.local
```

## Requirements

- `Node.js 20+` recommended
- `npm` (the repo uses `package-lock.json`)
- an internet connection for Gemini and ElevenLabs calls
- API credentials for the services you want to enable

Optional:

- `Python 3.11+` if you want to run the standalone Python scripts

## Initialization

### 1. Clone and enter the repo

```bash
git clone <your-repo-url>
cd procura-iq
```

### 2. Install web dependencies

```bash
cd web
npm install
```

### 3. Configure environment variables

Create or update `web/.env.local`:

```env
GEMINI_API_KEY=your_gemini_key

ELEVENLABS_API_KEY=your_elevenlabs_key
ELEVENLABS_VOICE_ID=your_voice_id
ELEVENLABS_MODEL_ID=eleven_flash_v2_5
```

Notes:

- `GEMINI_API_KEY` is required for ingredient extraction, insights, and chat.
- `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` are optional. Without them, Agnes text chat still works, but voice playback does not.
- `ELEVENLABS_MODEL_ID` defaults to `eleven_flash_v2_5` if omitted.

### 4. Start the web app

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

## Available Commands

From `web/`:

```bash
npm run dev
npm run build
npm run start
npm run lint
```

## Environment Variables

### Required

- `GEMINI_API_KEY`
  Purpose:
  Ingredient extraction from images, procurement insights generation, and Agnes chat.

### Optional

- `ELEVENLABS_API_KEY`
  Purpose:
  Server-side text-to-speech requests for Agnes voice playback.

- `ELEVENLABS_VOICE_ID`
  Purpose:
  Selects the ElevenLabs voice used by Agnes.

- `ELEVENLABS_MODEL_ID`
  Purpose:
  TTS model selection. Defaults to `eleven_flash_v2_5`.

## How The System Works

### 1. Image analysis

The main request starts in:

- `web/app/page.tsx`

When the user clicks the extract button, the browser sends the image as base64 to:

- `web/app/api/analyze/route.ts`

That route:

- calls Gemini to extract ingredients from the label
- loads local product data through the substitute engine
- matches extracted ingredients to raw materials
- finds substitute candidates
- generates procurement insights for the UI

### 2. Ingredient and substitute logic

The core matching logic lives in:

- `web/lib/substitute-engine.ts`

It does two different things:

- matches ingredient text to an existing raw material SKU using token similarity
- finds substitute candidates by token containment and ranks them by enrichment score

The enrichment score uses:

- `spherecast_quality_score`
- `sustainability_score`
- `distance`
- `location`

The user-configurable weights come from the UI and are normalized before scoring.

### 3. Database access

Database access helpers live in:

- `web/lib/db.ts`

This module reads from `db.sqlite` and loads:

- `Product`
- `Supplier_Product`
- `Supplier`
- BOM-related tables

Current substitute rows use product-level enrichment and supplier linkage data from the DB.

### 4. Chat context

Agnes does not receive raw UI state directly. The app first shapes the analysis result into a smaller structured context in:

- `web/lib/context-builder.ts`

That context includes:

- summary counts
- matched/unmatched ingredients
- substitute metadata
- suggested follow-up prompts

### 5. Agnes chat

Chat requests go to:

- `web/app/api/chat/route.ts`

That route:

- builds a Gemini system prompt
- injects the structured procurement analysis context
- sends user history plus the latest message
- returns a grounded assistant reply

### 6. Agnes voice with ElevenLabs

Voice requests go to:

- `web/app/api/voice/route.ts`

That route:

- strips markdown from assistant text
- sends plain text to ElevenLabs TTS
- returns audio bytes to the browser

The client-side integration is in:

- `web/components/ChatBot.tsx`

Current voice behavior:

- voice can be toggled on or off in the chat window
- assistant replies can be played back manually
- new assistant replies can auto-play when voice is enabled

## Data Model Notes

The project currently relies on enrichment columns in the `Product` table:

- `location`
- `distance`
- `sustainability_score`
- `spherecast_quality_score`

There is also supplier linkage data in:

- `Supplier_Product`

Important limitation:

- supplier linkage is real table data
- some enrichment values may be demo or randomly generated depending on how `db.sqlite` was prepared

## Demo Data Enrichment Script

To populate enrichment columns for demo use:

```bash
python scripts/enrich_products.py
```

This script:

- adds missing enrichment columns to `Product`
- assigns random location/distance/grade data
- is intended for demo data, not production scoring

## Standalone Extraction Script

There is also a Python helper:

- `extract_ingredients.py`

It is separate from the Next.js app and uses OpenAI instead of Gemini to extract ingredients from an image file.

Typical use:

```bash
export OPENAI_API_KEY=your_openai_key
python extract_ingredients.py
```

This is mainly useful for local experimentation or model comparison.

## Initialization Walkthrough For A New Machine

If you want the shortest clean setup path:

```bash
git clone <your-repo-url>
cd procura-iq
cd web
npm install
cp .env.local .env.local.local-backup 2>/dev/null || true
```

Then populate `web/.env.local` with at least:

```env
GEMINI_API_KEY=your_gemini_key
```

If you want voice:

```env
ELEVENLABS_API_KEY=your_elevenlabs_key
ELEVENLABS_VOICE_ID=your_voice_id
```

Then run:

```bash
npm run dev
```

## Known Limitations

- The app depends on external APIs for Gemini and ElevenLabs.
- Build may fail in restricted environments if Google Fonts cannot be fetched.
- Some lint warnings already exist in the repo and are not all related to current feature work.
- The substitute engine is heuristic and demo-oriented, not a production-grade sourcing optimizer.
- Some scoring fields may reflect synthetic enrichment data if `scripts/enrich_products.py` was used.

## Troubleshooting

### The app starts but analysis fails

Check:

- `GEMINI_API_KEY` exists in `web/.env.local`
- the dev server was restarted after editing env vars
- the image is `jpeg`, `png`, or `webp`

### Agnes text chat works but voice does not

Check:

- `ELEVENLABS_API_KEY` is set
- `ELEVENLABS_VOICE_ID` is set
- the selected voice exists in your ElevenLabs account
- your browser allows audio playback

### Build fails with font fetch errors

This can happen in restricted or offline environments because the app uses `next/font/google`. Either:

- run with internet access
- or switch fonts to a local/self-hosted setup

### SQLite issues

Check that:

- `db.sqlite` exists at the repository root
- the web app is run from `web/`
- the relative DB path resolution in `web/lib/db.ts` is unchanged

## Main Files To Read First

If you are new to the codebase, start here:

1. `web/app/page.tsx`
2. `web/app/api/analyze/route.ts`
3. `web/lib/substitute-engine.ts`
4. `web/lib/context-builder.ts`
5. `web/components/ChatBot.tsx`
6. `web/app/api/chat/route.ts`
7. `web/app/api/voice/route.ts`

## Future Improvements

- add a proper voice picker for Agnes
- move from demo substitute heuristics to a stronger semantic/material matching model
- expose richer supplier metadata in the DB
- persist analysis history
- add tests around parsing, scoring, and API routes
- replace remote font dependency with local font assets

## License / Usage

No license file is currently included in this repository. If this project is intended for reuse or distribution, add an explicit license before sharing it outside your team.
