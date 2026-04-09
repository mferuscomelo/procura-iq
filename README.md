# ProcuraIQ

ProcuraIQ is an AI-powered procurement intelligence platform built for the Spherecast ecosystem. It lets a buyer photograph any product label, automatically extracts every ingredient, matches each one against a live supplier database, surfaces ranked substitute materials, identifies other companies in the network ordering the same ingredients (enabling volume batching), and provides an AI procurement copilot named Agnes that can answer follow-up questions in text or voice.

---

## Table of Contents

1. [What It Does](#1-what-it-does)
2. [How It Works — End to End](#2-how-it-works--end-to-end)
3. [Repository Layout](#3-repository-layout)
4. [Database](#4-database)
5. [Environment Variables](#5-environment-variables)
6. [Setup and Installation](#6-setup-and-installation)
7. [Running the App](#7-running-the-app)
8. [API Routes](#8-api-routes)
9. [Core Libraries](#9-core-libraries)
10. [UI Components](#10-ui-components)
11. [Scoring Algorithms](#11-scoring-algorithms)
12. [Batching Feature](#12-batching-feature)
13. [Agnes — The AI Copilot](#13-agnes--the-ai-copilot)
14. [Certificate of Analysis](#14-certificate-of-analysis)
15. [External Services](#15-external-services)
16. [Python Utilities](#16-python-utilities)
17. [Data Sources and Limitations](#17-data-sources-and-limitations)
18. [Troubleshooting](#18-troubleshooting)
19. [Known Limitations and Future Work](#19-known-limitations-and-future-work)
20. [n8n Automation — CoA Request and Parsing Workflow](#20-n8n-automation--coa-request-and-parsing-workflow)

---

## 1. What It Does

ProcuraIQ solves a specific problem in raw material procurement: a buyer receives a finished product (a supplement, food product, cosmetic, etc.) and needs to know what raw materials are inside, whether their current supplier is the best option, and who else in their network is buying the same thing so they can consolidate orders.

**Step by step, the app does this:**

1. The buyer uploads a photo of a product label.
2. The app uses Gemini (Google's multimodal AI) to read the label, extract all ingredients, and normalize their names into English.
3. Each ingredient is matched against raw materials in a local SQLite database using token-based similarity against product SKUs.
4. For every matched ingredient, the engine finds up to 5 substitute raw materials from the database ranked by a composite score covering Spherecast quality grade, sustainability score, distance, and geographic zone.
5. The engine also counts how many other companies in the database are ordering the same ingredient, which drives the batching savings estimate.
6. Gemini generates structured procurement insights: a headline, summary, key signals from the label, and actionable recommendations.
7. Agnes, the embedded AI copilot, is pre-loaded with the analysis results and can answer sourcing questions in plain language.
8. Optional: Agnes speaks her replies out loud using ElevenLabs text-to-speech.

---

## 2. How It Works — End to End

```
┌─────────────────────────────────────────────────────────────────────┐
│  BROWSER                                                            │
│                                                                     │
│  1. User drags product label image onto upload zone                 │
│  2. Image encoded as base64                                         │
│  3. POST /api/analyze { imageBase64, mimeType, weights }            │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│  /api/analyze  (Next.js Server Route)                               │
│                                                                     │
│  Step 1: Gemini (gemini-flash-lite-latest)                          │
│          → reads image                                              │
│          → returns JSON array of normalized ingredient names        │
│                                                                     │
│  Step 2: SubstituteEngine.getInstance()                             │
│          → loads all products from db.sqlite (singleton, cached)    │
│          → for each ingredient:                                     │
│              a. tokenise ingredient name                            │
│              b. compare against all raw-material product SKU tokens │
│              c. pick best Jaccard match above 0.1 threshold         │
│              d. find up to 5 substitutes (token containment filter) │
│              e. score each substitute on enrichment fields          │
│              f. count co-buyers (other companies, same ingredient)  │
│                                                                     │
│  Step 3: Gemini                                                     │
│          → receives ingredient + substitute data as JSON            │
│          → returns AnalyzeInsights (headline, summary,              │
│             signals, recommendations)                               │
│                                                                     │
│  Returns: AnalyzeResult JSON                                        │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│  BROWSER — Results rendered                                         │
│                                                                     │
│  • InsightsPanel: headline, signals, Agnes recommendations          │
│  • IngredientCards: one per ingredient, expandable                  │
│      - matched SKU badge                                            │
│      - units needed input                                           │
│      - batch opportunity panel (co-buyers → savings estimate)       │
│      - substitute rows ranked by score                              │
│          - View Certificate of Analysis button per substitute       │
│  • Agnes chat widget (bottom-right)                                 │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
              User asks Agnes a question
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│  /api/chat  (Next.js Server Route)                                  │
│                                                                     │
│  • context-builder shapes AnalyzeResult → compact ChatContext       │
│  • Gemini receives system prompt + context + full chat history      │
│  • Returns grounded answer (never invents data)                     │
│                                                                     │
│  Optional: POST /api/voice → ElevenLabs TTS → MP3 audio stream     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 3. Repository Layout

```
procura-iq/
│
├── db.sqlite                        # SQLite database — products, suppliers, BOMs
├── COA DMG95 PELLET-ENGLISH.pdf     # Sample Certificate of Analysis document
├── extract_ingredients.py           # Standalone OpenAI-based ingredient extractor
├── scripts/
│   └── enrich_products.py           # Populates demo enrichment data into db.sqlite
├── data/
│   └── test.PNG                     # Sample product label for testing
├── README.md                        # This file
│
└── web/                             # Next.js application
    ├── .env.local                   # API keys (not committed)
    ├── next.config.ts               # Next.js configuration
    ├── tsconfig.json                # TypeScript configuration
    ├── package.json                 # Dependencies
    ├── components.json              # shadcn/ui configuration
    │
    ├── app/
    │   ├── layout.tsx               # Root HTML shell, fonts, metadata
    │   ├── page.tsx                 # Entire main UI (upload, results, weights, batching)
    │   ├── globals.css              # Tailwind v4 imports and custom theme variables
    │   └── api/
    │       ├── analyze/
    │       │   └── route.ts         # POST /api/analyze — main analysis pipeline
    │       ├── chat/
    │       │   └── route.ts         # POST /api/chat — Agnes copilot
    │       └── voice/
    │           └── route.ts         # POST /api/voice — ElevenLabs TTS proxy
    │
    ├── components/
    │   ├── ChatBot.tsx              # Agnes chat window UI
    │   └── ui/                      # shadcn/ui base components
    │       ├── badge.tsx
    │       ├── button.tsx
    │       ├── card.tsx
    │       ├── progress.tsx
    │       ├── separator.tsx
    │       └── table.tsx
    │
    ├── lib/
    │   ├── types.ts                 # All shared TypeScript interfaces
    │   ├── db.ts                    # SQLite connection and query helpers
    │   ├── substitute-engine.ts     # Core matching and scoring logic
    │   ├── context-builder.ts       # Shapes analysis results for Agnes chat
    │   └── utils.ts                 # cn() class merging utility
    │
    └── public/
        ├── CoA.pdf                  # Certificate of Analysis PDF (placeholder)
        ├── spherecast-icon.svg      # Spherecast logo
        └── *.svg                    # Other icons
```

---

## 4. Database

The database is a single SQLite file at `db.sqlite` in the repository root. The web app connects to it from `web/lib/db.ts` using `better-sqlite3` in read-only mode.

### Tables

#### Product (1,025 rows)

The central table. Every row is a single product SKU owned by a company. Products are either finished goods or raw materials.

| Column | Type | Description |
|---|---|---|
| `Id` | INTEGER PK | Unique product identifier |
| `SKU` | TEXT | Structured identifier, e.g. `RM-C14-inulin-extract-c130b713` |
| `CompanyId` | INTEGER | Which company owns this product record |
| `Type` | TEXT | `raw-material` or `finished-good` |
| `location` | TEXT | Country of supplier, e.g. `Germany`, `Netherlands` |
| `distance` | REAL | Estimated distance in km from a central European reference point |
| `sustainability_score` | TEXT | Grade `a` through `e` (a = best) |
| `spherecast_quality_score` | TEXT | Grade `a` through `e` (a = best) |

**SKU format:** `{TYPE}-{COMPANY_CODE}-{INGREDIENT_TOKENS}-{HEX_HASH}`

Examples:
- `RM-C14-inulin-extract-c130b713` → raw material, company C14, ingredient: inulin extract
- `FG-C01-protein-bar-chocolate-a7f2b4e1` → finished good, company C01

#### Supplier

| Column | Type | Description |
|---|---|---|
| `Id` | INTEGER PK | Unique supplier identifier |
| `Name` | TEXT | Display name, e.g. `Supplier 42` |

#### Supplier_Product

Junction table linking suppliers to the products they can supply.

| Column | Type | Description |
|---|---|---|
| `SupplierId` | INTEGER | FK → Supplier.Id |
| `ProductId` | INTEGER | FK → Product.Id |

#### BOM (Bill of Materials)

| Column | Type | Description |
|---|---|---|
| `Id` | INTEGER PK | BOM identifier |
| `ProducedProductId` | INTEGER UNIQUE | The finished product this BOM produces |

#### BOM_Component

| Column | Type | Description |
|---|---|---|
| `BOMId` | INTEGER | FK → BOM.Id |
| `ConsumedProductId` | INTEGER | FK → Product.Id — a raw material consumed |

### How the DB is used

- **Ingredient matching:** The app loads all `raw-material` products and tokenises their SKUs. When an ingredient is extracted from an image, it is compared against these token sets using Jaccard similarity to find the best match.
- **Substitute finding:** The matched product's token set is used to filter other raw materials that contain all the same tokens (potentially a superset — e.g. "agave inulin" contains all tokens from "inulin").
- **Supplier count:** `Supplier_Product` is used to count how many suppliers offer each substitute.
- **Co-buyer count:** Products with the same ingredient tokens but belonging to a different `CompanyId` represent other companies buying the same raw material. This count drives the batching savings estimate.

### Where the data comes from

The SQLite file ships with the repository. Enrichment columns (`location`, `distance`, `sustainability_score`, `spherecast_quality_score`) were populated using `scripts/enrich_products.py`, which assigns synthetic but plausible values for demo purposes. Real deployments would replace these with actual supplier data from Spherecast.

---

## 5. Environment Variables

All environment variables belong in `web/.env.local`. This file is not committed to the repository.

### Required

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | Google Generative AI API key. Used for ingredient extraction, insights generation, and Agnes chat. Get it at [aistudio.google.com](https://aistudio.google.com). |

### Optional — Voice (ElevenLabs)

| Variable | Default | Description |
|---|---|---|
| `ELEVENLABS_API_KEY` | — | ElevenLabs API key. Required for Agnes voice playback. |
| `ELEVENLABS_VOICE_ID` | — | The voice ID for Agnes. Find yours in the ElevenLabs dashboard. |
| `ELEVENLABS_MODEL_ID` | `eleven_flash_v2_5` | TTS model. `eleven_flash_v2_5` is fast and low-latency. |

If `ELEVENLABS_API_KEY` is missing, the voice toggle and playback buttons are still shown but requests will fail silently. Agnes text chat continues to work normally.

### Example `.env.local`

```env
GEMINI_API_KEY=AIza...

ELEVENLABS_API_KEY=sk_...
ELEVENLABS_VOICE_ID=cTZ5gl9yM1oNQw2CbjiZ
ELEVENLABS_MODEL_ID=eleven_flash_v2_5
```

---

## 6. Setup and Installation

### Prerequisites

- Node.js 20 or later
- npm (a `package-lock.json` is committed)
- Internet access for Gemini and ElevenLabs API calls
- Python 3.11+ only if you want to run the data enrichment or standalone extraction scripts

### Step 1 — Clone the repository

```bash
git clone <your-repo-url>
cd procura-iq
```

### Step 2 — Install Node dependencies

```bash
cd web
npm install
```

`better-sqlite3` includes a native Node.js addon. `npm install` compiles it automatically. If compilation fails, make sure you have a working C++ build toolchain:
- **macOS:** `xcode-select --install`
- **Linux:** `sudo apt install build-essential`
- **Windows:** Install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)

### Step 3 — Configure environment variables

```bash
cp .env.local.example .env.local   # if an example file exists
# or create it manually:
```

Populate `web/.env.local` with at minimum:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

Add ElevenLabs variables if you want Agnes voice playback.

### Step 4 — Verify the database

The database file `db.sqlite` must exist at the repository root (one level above `web/`). The path is resolved in `web/lib/db.ts` as:

```typescript
const DB_PATH = path.join(process.cwd(), '..', 'db.sqlite');
```

This means the `web/` directory is the working directory when the Next.js process runs, and the database is expected one level up. Do not move `db.sqlite` without updating this path.

---

## 7. Running the App

From the `web/` directory:

```bash
# Development (with hot reload via Turbopack)
npm run dev

# Production build
npm run build
npm run start

# Linting
npm run lint
```

The development server starts at `http://localhost:3000`.

---

## 8. API Routes

All routes are Next.js App Router route handlers located under `web/app/api/`.

### POST /api/analyze

The main pipeline. Takes an image and user weight preferences, returns the full analysis.

**Request body:**

```json
{
  "imageBase64": "<base64 encoded image, without the data:... prefix>",
  "mimeType": "image/jpeg",
  "weights": {
    "quality": "high",
    "sustainability": "high",
    "distance": "medium",
    "location": "low"
  }
}
```

`weights` is optional. If omitted, defaults to `{ quality: high, sustainability: high, distance: medium, location: low }`.

**Response:**

```json
{
  "ingredients": ["Agave Inulin", "Cellulose", "Vitamin B12"],
  "matches": [
    {
      "ingredient": "Agave Inulin",
      "matchedProductId": 123,
      "matchedSku": "RM-C14-inulin-extract-c130b713",
      "matchScore": 0.75,
      "coBuyerCount": 3,
      "substitutes": [
        {
          "candidateId": 456,
          "candidateSku": "RM-C22-agave-inulin-powder-d4e5f6a7",
          "score": 0.891,
          "supplierNames": ["Supplier 12", "Supplier 34"],
          "supplierCount": 5,
          "location": "Germany",
          "distance": 450,
          "sustainabilityScore": "a",
          "qualityScore": "b"
        }
      ]
    },
    {
      "ingredient": "Vitamin B12",
      "matchedProductId": null,
      "matchedSku": null,
      "matchScore": 0,
      "coBuyerCount": 0,
      "substitutes": []
    }
  ],
  "insights": {
    "headline": "Strong substitution opportunities for inulin",
    "summary": "2 of 3 ingredients matched in the Spherecast database...",
    "signals": [
      "Inulin available from 3 EU suppliers within 600 km",
      "Vitamin B12 not found in current database"
    ],
    "recommendations": [
      {
        "title": "Switch to German inulin supplier",
        "recommendation": "Consolidate inulin sourcing with RM-C22...",
        "rationale": "Lower distance reduces transport cost and carbon footprint.",
        "impactedIngredients": ["Agave Inulin"]
      }
    ]
  }
}
```

**Error response:**

```json
{ "error": "Description of what went wrong" }
```

---

### POST /api/chat

Agnes chat endpoint. Accepts a user message plus the current analysis context and returns a grounded response.

**Request body:**

```json
{
  "message": "Which substitute has the best sustainability score?",
  "context": { /* ChatContext object from context-builder.ts */ },
  "history": [
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ]
}
```

**Response:**

```json
{
  "reply": "**Recommendation:** RM-C22-agave-inulin-powder has a sustainability score of A...\n\n**Reasoning:** ..."
}
```

Agnes is instructed to never invent data not present in the context. If asked about something outside the analysis, she acknowledges the limitation.

---

### POST /api/voice

ElevenLabs TTS proxy. Strips markdown from text, sends it to ElevenLabs, and returns raw audio bytes.

**Request body:**

```json
{
  "text": "Recommendation: switch to the German supplier for inulin."
}
```

**Response:** Binary MP3 audio stream (`Content-Type: audio/mpeg`)

**Voice settings used:**
- `stability`: 0.45
- `similarity_boost`: 0.8
- `style`: 0.2
- `speed`: 1.0
- `output_format`: mp3_44100_128

Returns HTTP 503 if ElevenLabs is not configured.

---

## 9. Core Libraries

### `web/lib/types.ts`

Defines all shared TypeScript interfaces used across the app and API routes.

```typescript
// A single substitute candidate found in the database
interface SubstituteResult {
  candidateId: number;
  candidateSku: string;
  score: number;                      // composite enrichment score 0–1
  supplierNames: string[];            // up to 3 supplier names
  supplierCount: number;              // total suppliers for this product
  location: string | null;            // country
  distance: number | null;            // km
  sustainabilityScore: string | null; // 'a' through 'e'
  qualityScore: string | null;        // 'a' through 'e' (Spherecast quality)
}

// One ingredient from the label and its database match
interface IngredientMatch {
  ingredient: string;
  matchedProductId: number | null;
  matchedSku: string | null;
  matchScore: number;                 // Jaccard similarity score 0–1
  substitutes: SubstituteResult[];
  coBuyerCount: number;              // other companies ordering same ingredient
}

// A single procurement recommendation from Agnes
interface AnalyzeRecommendation {
  title: string;
  recommendation: string;
  rationale: string;
  impactedIngredients: string[];
}

// Full insights block from Gemini
interface AnalyzeInsights {
  headline: string;
  summary: string;
  signals: string[];
  recommendations: AnalyzeRecommendation[];
}

// Full response from /api/analyze
interface AnalyzeResult {
  ingredients: string[];
  matches: IngredientMatch[];
  insights?: AnalyzeInsights | null;
}

// Weight configuration — controls scoring formula
type WeightLevel = 'low' | 'medium' | 'high';

interface WeightConfig {
  quality: WeightLevel;
  sustainability: WeightLevel;
  distance: WeightLevel;
  location: WeightLevel;
}
```

---

### `web/lib/db.ts`

SQLite access layer using `better-sqlite3`. Opens the database once as a singleton in read-only mode.

| Function | Returns | Description |
|---|---|---|
| `getDb()` | `Database` | Singleton connection to `db.sqlite` |
| `loadProducts()` | `Map<number, Product>` | All products indexed by ID |
| `loadSupplierProducts()` | `SupplierProduct[]` | All supplier–product links |
| `loadSupplierNames()` | `Map<number, string>` | Supplier IDs to display names |
| `loadBomComponents()` | `BomComponent[]` | BOM ingredient decomposition |
| `loadBoms()` | `BomRecord[]` | BOM header records |

The DB path is resolved relative to the Next.js process working directory:

```typescript
const DB_PATH = path.join(process.cwd(), '..', 'db.sqlite');
```

---

### `web/lib/substitute-engine.ts`

The core intelligence layer. This is where ingredient names are matched to database SKUs and substitutes are ranked.

**Key functions:**

#### `normalizeText(text: string): string`
Lowercases, removes punctuation, collapses whitespace. Used before tokenizing ingredient names extracted from labels.

#### `extractIngredientTokens(sku: string): Set<string>`
Parses a product SKU into its meaningful ingredient tokens by stripping structural parts:

```
"RM-C14-inulin-extract-c130b713"
  1. Split on [-_] → ["RM", "C14", "inulin", "extract", "c130b713"]
  2. Drop RM/FG prefix → ["C14", "inulin", "extract", "c130b713"]
  3. Drop company code (letter + digits) → ["inulin", "extract", "c130b713"]
  4. Drop trailing hex hash → ["inulin", "extract"]
  Result: {"inulin", "extract"}
```

#### `jaccard(a: Set, b: Set): number`
Computes Jaccard similarity: `|intersection| / |union|`. Returns 0–1.

#### `computeEnrichmentScore(location, distance, sustainability, quality, weights): number`
See Section 11 for full details.

#### `SubstituteEngine` class

Instantiated once (singleton via `getInstance()`). Pre-loads all product data into memory maps on construction for fast repeated queries.

**`matchIngredientToProduct(ingredient)`**
- Tokenizes the ingredient name
- Compares against all raw-material SKU token sets using Jaccard
- Returns the best match if score > 0.1, otherwise null

**`findSubstitutes(targetId, topK, weights)`**
- Takes the matched product's token set
- Filters candidates: must be raw-material, must contain ALL target tokens
- Scores each candidate using `computeEnrichmentScore`
- Returns top K sorted by score descending

**`findCoBuyerCount(targetId)`**
- For the matched product, finds other raw-material products with the same ingredient tokens
- Counts unique `CompanyId` values among those products (excluding the matched product's own company)
- This count represents other companies in the Spherecast network buying the same ingredient

**`analyzeIngredients(ingredients[], weights)`**
- Runs match + substitutes + co-buyer count for every ingredient
- Returns array of `IngredientMatch`

---

### `web/lib/context-builder.ts`

Converts the full `AnalyzeResult` into a compact `ChatContext` object that Agnes receives. This avoids sending the raw API response (too large) and instead structures only what Agnes needs to answer questions accurately.

The context includes:
- `hasData` — whether there is any analysis to discuss
- `summary` — counts of total ingredients, matched, unmatched, total substitutes
- `ingredients` — array of `{ name, matched, matchedSku, matchScore, matchConfidence, substitutes[] }`
- Each substitute includes SKU, score, quality classification, location, distance, sustainability

Also exports `getSuggestedPrompts(context)` which generates 3 contextual follow-up prompts shown below the first Agnes message (e.g. "Which substitute for inulin scores highest?").

---

## 10. UI Components

All UI lives in `web/app/page.tsx` except the chatbot widget.

### `WeightToggle`
Three-button selector (Low / Medium / High) for one scoring criterion. The active button is color-coded: grey for Low, blue for Medium, green for High.

### `ScoreBar`
Animated horizontal bar showing a 0–100% score. Color-coded: green ≥ 80%, blue ≥ 50%, grey below.

### `GradeBadge`
Small badge showing a letter grade A–E with color: A = green, B = lime, C = yellow, D = orange, E = red.

### `SubstituteRow`
Shows one substitute candidate inside an expanded ingredient card:
- Rank number and SKU
- **View Certificate of Analysis** button (opens CoA modal for that substitute)
- ProcuraIQ match score bar
- Location, distance
- Spherecast Quality and Sustainability grade badges

### `BatchPanel`
Appears inside an ingredient card once the ingredient has a database match. Shows:
- Number of co-buyers found in the Spherecast network
- Combined batch volume (user units × (1 + co-buyers))
- Estimated savings percentage (~7% per co-buyer, capped at 30%)
- Explanatory text that updates based on whether units have been entered

### `IngredientCard`
Collapsible card for one ingredient:
- Header: status dot, ingredient name, matched SKU badge, substitute count
- Expanded: units needed input, `BatchPanel`, list of `SubstituteRow`s

### `CoAModal`
Full-screen modal with backdrop blur. Shows the Certificate of Analysis PDF in an iframe. The title reflects which substitute or recommendation was clicked.

### `InsightsPanel`
Two-column layout:
- Left: Agnes recommendations from Gemini (headline, summary, individual recommendation cards each with a **View CoA** button)
- Right: Procurement signals extracted from the label

### `ChatBot` (in `web/components/ChatBot.tsx`)
Floating Agnes widget:
- Toggle button fixed at bottom-right (always `z-[9999]`, visible above all modals)
- Chat window with spring animation
- Message history with markdown rendering (bold, line breaks)
- Typing indicator (three animated dots)
- Suggested prompts shown below first message
- Voice toggle (on/off)
- Per-message "Play voice" button
- Auto-plays voice for new assistant messages when voice is enabled
- Text input with send button (Enter to send, Shift+Enter for newline)

---

## 11. Scoring Algorithms

### Jaccard Similarity (ingredient → product matching)

Used both for matching an extracted ingredient to a database product and for finding substitute candidates.

```
jaccard(A, B) = |A ∩ B| / |A ∪ B|
```

Where A and B are sets of string tokens from the ingredient name and the product SKU respectively.

An ingredient match is accepted only if score > 0.1. For substitute finding, the filter is stricter: ALL tokens in the target must be present in the candidate (candidate may have additional tokens, e.g. "agave inulin" satisfies "inulin").

### Enrichment Score (substitute ranking)

The enrichment score is a weighted sum of four criteria, with weights normalized to sum to 1:

```
score = (wQ / total) × quality_score
      + (wS / total) × sustainability_score
      + (wD / total) × distance_score
      + (wL / total) × location_zone_score

Where:
  wQ, wS, wD, wL ∈ {1, 2, 3}  (Low=1, Medium=2, High=3)
  total = wQ + wS + wD + wL
```

**Grade conversion** (applies to quality and sustainability):

| Grade | Score |
|---|---|
| A | 1.00 |
| B | 0.75 |
| C | 0.50 |
| D | 0.25 |
| E | 0.00 |
| missing | 0.50 (neutral) |

**Distance score:**

```
distance_score = max(0, 1 - distance_km / 12000)
```

Maximum distance is 12,000 km. Beyond that, score is 0. Missing distance = 0.5.

**Location zone score:**

| Zone | Score |
|---|---|
| EU countries | 1.00 |
| USA, Canada, Brazil, Mexico, Argentina | 0.60 |
| Asia / other | 0.45 |
| missing | 0.50 |

EU countries recognized: Germany, Netherlands, France, Poland, Spain, Italy, Austria, Belgium, Sweden, Czech Republic, Denmark, Finland, Portugal, Hungary, Romania, Switzerland, Norway, Slovakia, Slovenia, Croatia, Bulgaria, Greece.

**Score display:** The final score is shown as a percentage (0–100%) in the UI. Color thresholds: green ≥ 80%, blue ≥ 50%, grey below 50%.

---

## 12. Batching Feature

The batching feature helps buyers understand whether they can reduce costs by combining their order with other companies in the Spherecast network who are purchasing the same raw material.

### How co-buyers are found

For each matched product (e.g. "RM-C14-inulin-extract-..."), the engine:

1. Extracts the ingredient tokens from the matched SKU (e.g. `{"inulin", "extract"}`)
2. Scans all other raw-material products in the database
3. Finds products where ALL matched tokens are present in the candidate SKU
4. Groups these by `CompanyId` — each unique company = one co-buyer
5. Excludes the matched product's own company

### How savings are estimated

This is a heuristic model for demonstration purposes:

```
combined_volume = user_units × (1 + co_buyer_count)
savings_pct = min(30%, co_buyer_count × 7%)
```

So 1 co-buyer → ~7% discount, 2 → ~14%, 3 → ~21%, up to a cap of 30%.

The UI shows the combined volume only once the user has entered a non-zero unit quantity. The savings percentage is always shown based on the co-buyer count alone.

### How to use it

1. Analyze a label image
2. Expand any ingredient card
3. Enter the number of units you need in the **Units needed** field
4. The **Batch Opportunity** panel updates with combined volume and estimated savings

---

## 13. Agnes — The AI Copilot

Agnes is the embedded procurement copilot. She is powered by Gemini and speaks using ElevenLabs.

### What Agnes knows

Agnes is grounded strictly in the analysis context built by `context-builder.ts`. She knows:
- Which ingredients were extracted from the label
- Which were matched to the database and with what confidence
- All substitute candidates and their enrichment data
- Counts and rankings

She does not know anything outside this context and is instructed to say so if asked.

### Suggested prompts

Agnes generates 3 contextual prompts based on what was found:
- Targets the ingredient with the most substitutes
- Highlights any unmatched ingredients
- Suggests EU sourcing or optimization angles

These appear as clickable buttons below her first message.

### Voice

When voice is enabled, Agnes auto-plays each of her responses using ElevenLabs. The voice settings are tuned for a professional, clear delivery:
- `stability: 0.45` — balanced between consistency and expression
- `similarity_boost: 0.8` — strong adherence to the selected voice
- `style: 0.2` — slight stylistic variation for naturalness
- `speed: 1.0` — normal pace

Markdown is stripped from the text before sending to ElevenLabs (bold markers, asterisks, etc.) so the audio sounds natural.

---

## 14. Certificate of Analysis

Each substitute row has a **View Certificate of Analysis** button. Clicking it opens a modal showing `CoA.pdf` from `web/public/`.

The current CoA is `COA DMG95 PELLET-ENGLISH.pdf` (a real CoA for a food-grade ingredient), copied into `web/public/CoA.pdf` as a universal placeholder. In a production integration, each product SKU would have its own CoA fetched from the Spherecast supplier database or a document storage system.

The same CoA button appears on Agnes's procurement recommendations in the `InsightsPanel`.

---

## 15. External Services

### Google Generative AI (Gemini)

- **Model:** `gemini-flash-lite-latest`
- **SDK:** `@google/generative-ai`
- **Used for:**
  - Extracting and normalizing ingredient names from label images (multimodal OCR)
  - Generating procurement insights (headline, signals, recommendations)
  - Powering Agnes chat responses
- **Get a key:** [Google AI Studio](https://aistudio.google.com)

### ElevenLabs Text-to-Speech

- **Endpoint:** `https://api.elevenlabs.io/v1/text-to-speech/{voiceId}`
- **Used for:** Agnes voice playback
- **Output format:** MP3 at 44.1kHz, 128kbps
- **Get a key:** [ElevenLabs](https://elevenlabs.io)

---

## 16. Python Utilities

These scripts are not part of the Next.js app. They run directly against `db.sqlite`.

### `scripts/enrich_products.py`

Populates synthetic enrichment data into the `Product` table. Run this once to set up a demo-ready database.

What it does:
- Adds `location`, `distance`, `sustainability_score`, `spherecast_quality_score` columns if missing
- Assigns location: 55% chance EU, 25% Asia, 20% Americas
- Assigns distance: EU → 100–2,000 km, Americas → 7,000–10,000 km, Asia → 4,000–9,000 km
- Assigns grades: weighted toward C (most common), with A and E rare

```bash
cd procura-iq
python scripts/enrich_products.py
```

**This data is synthetic.** Real deployments should replace it with actual Spherecast supplier data.

### `extract_ingredients.py`

Standalone script for testing ingredient extraction using OpenAI instead of Gemini. Reads `data/test.PNG` and prints a JSON array of ingredient names.

```bash
export OPENAI_API_KEY=your_key
python extract_ingredients.py
```

Useful for comparing model outputs or testing extraction logic independently from the web app.

---

## 17. Data Sources and Limitations

| Data | Source | Notes |
|---|---|---|
| Product SKUs | `db.sqlite` — `Product` table | Real SKU format from Spherecast |
| Supplier names | `db.sqlite` — `Supplier` table | Generic names like "Supplier 42" |
| Quality scores | Synthetic (`enrich_products.py`) | Not real Spherecast quality data |
| Sustainability scores | Synthetic | Not real sustainability ratings |
| Location / distance | Synthetic | Plausible but not real supplier geography |
| Ingredients on label | Gemini vision API | Real extraction from real images |
| Procurement insights | Gemini generative API | Grounded in analysis data |

**Important:** The enrichment columns (`location`, `distance`, `sustainability_score`, `spherecast_quality_score`) were populated with randomly generated values for demo purposes. In a real deployment these would be populated from Spherecast's supplier management data. The scoring formulas are already production-ready — only the data underneath is synthetic.

---

## 18. Troubleshooting

### Analysis fails immediately after uploading

- Check that `GEMINI_API_KEY` is set in `web/.env.local`
- Restart the dev server after editing `.env.local` (`Ctrl+C` then `npm run dev`)
- Check the terminal output for the full error message
- Image must be JPEG, PNG, or WebP

### Agnes chat works but voice does not play

- Confirm `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` are set in `.env.local`
- Check that the voice ID exists in your ElevenLabs account
- Open browser DevTools → Network tab → look for the `/api/voice` request and inspect the response
- Some browsers block autoplay — click "Play voice" manually on a message first

### `better-sqlite3` fails to install or crashes on startup

- Run `npm install` again — it compiles a native addon
- Ensure you have a C++ build toolchain: `xcode-select --install` (macOS) or `build-essential` (Linux)
- Check Node.js version: 20+ recommended

### Database not found (SQLITE_CANTOPEN)

- Confirm `db.sqlite` exists at the repository root (not inside `web/`)
- Confirm you are running `npm run dev` from the `web/` directory
- Do not rename or move `db.sqlite` without updating the path in `web/lib/db.ts`

### Build fails with Google Fonts error

The app uses `next/font/google` (Inter, JetBrains Mono). This requires outbound internet access at build time. If building in a restricted environment, replace the font imports in `web/app/layout.tsx` with locally hosted font files.

### No substitutes found for an ingredient

- The ingredient name Gemini extracted may not match any tokens in the database SKUs
- Check the SKU format: ingredient tokens are in the middle of the SKU, e.g. `RM-C14-**inulin-extract**-c130b713`
- The Jaccard threshold is 0.1 — very short ingredient names with few tokens may not reach it

---

## 19. Known Limitations and Future Work

### Current limitations

- **Synthetic enrichment data** — all quality, sustainability, location, and distance values are randomly generated for demo purposes. Real Spherecast data would make scoring meaningful.
- **Token-based matching only** — the ingredient → SKU matching uses Jaccard token similarity, which works well for structured SKUs but will miss synonyms, chemical names, or multi-word ingredient names that don't token-overlap cleanly. Semantic embedding-based matching would improve recall significantly.
- **No cost data** — the database has no pricing information. The scoring system uses distance and location as cost proxies but cannot compute actual price savings.
- **No lead time data** — supplier lead times are not modeled.
- **No analysis history** — each session is ephemeral. There is no persistence layer for previous analyses.
- **No authentication** — the app has no user accounts or access control.
- **Batching is estimated** — the co-buyer count is real (from the database), but the savings percentage (7% per co-buyer, capped at 30%) is a heuristic demonstration formula.

### Future improvements

- Replace synthetic enrichment with real Spherecast supplier data
- Add semantic embedding-based ingredient matching (e.g. via Gemini embeddings or a vector database)
- Include actual supplier pricing in the database and compute real cost savings
- Add lead time and supply risk scoring
- Persist analysis history with a database or file storage layer
- Add user authentication
- Add export to PDF or CSV
- Build a proper voice picker UI for Agnes
- Add integration tests for the scoring engine and API routes
- Replace Google Fonts dependency with self-hosted fonts for offline / restricted builds
- Link each substitute's CoA button to a real document per SKU rather than a universal placeholder

---

## 20. n8n Automation — CoA Request and Parsing Workflow

ProcuraIQ integrates with [n8n](https://n8n.io) to automate the full Certificate of Analysis (CoA) lifecycle. Instead of manually emailing suppliers and copy-pasting data, this n8n workflow watches for incoming CoA emails, uses Gemini to extract structured data from the attached document, pushes the parsed result into ProcuraIQ, and sends the buyer a formatted summary email — all automatically.

### Overview

The automation is split into two n8n workflows that hand off to each other:

```
WORKFLOW 1 — Inbound CoA Parsing
─────────────────────────────────────────────────────────────────
Gmail Trigger  →  Analyze Document (Gemini)  →  HTTP Request
                                                 POST localhost:4200

WORKFLOW 2 — Result Notification
─────────────────────────────────────────────────────────────────
Webhook (POST)  →  Generate HTML Template  →  Send Email (Gmail)
```

### Workflow 1 — Inbound CoA Parsing

**Purpose:** Watches a Gmail inbox for supplier emails containing a Certificate of Analysis. When one arrives, Gemini reads the attached PDF and extracts the structured data. The result is posted to ProcuraIQ.

#### Node 1 — Gmail Trigger

| Setting | Value |
|---|---|
| Trigger | New email received |
| Filters | Emails with attachments (supplier CoA emails) |
| Credentials | Gmail OAuth2 |

This node fires whenever a new email lands in the configured mailbox. It outputs the full email payload including sender, subject, body, and any base64-encoded attachments.

#### Node 2 — Analyze Document

| Setting | Value |
|---|---|
| Operation | `analyze: document` |
| Model | Gemini (Google Generative AI) |
| Input | Email attachment (PDF or image) from Gmail Trigger |

This is a Gemini document analysis node. It receives the CoA PDF or image attachment from the email and is prompted to extract the following structured fields:

- **Product name** — the material being certified
- **Supplier / manufacturer** — issuing company
- **Batch / lot number**
- **Manufacturing date** and **expiry date**
- **Test results** — individual parameters (e.g. moisture content, heavy metals, microbial counts) with their values, units, and pass/fail status
- **Overall result** — Approved / Rejected / Pending
- **Certifications referenced** — ISO, organic, food-grade, etc.

The node outputs a structured JSON object containing all extracted fields. If a field is not present in the document, it is returned as `null`.

**Example output:**

```json
{
  "productName": "DMG95 Pellet",
  "supplier": "ACME Raw Materials GmbH",
  "batchNumber": "B2024-0391",
  "manufacturingDate": "2024-11-01",
  "expiryDate": "2026-10-31",
  "testResults": [
    { "parameter": "Moisture", "value": "4.2", "unit": "%", "spec": "≤5.0%", "status": "PASS" },
    { "parameter": "Lead (Pb)", "value": "0.03", "unit": "mg/kg", "spec": "≤0.1 mg/kg", "status": "PASS" },
    { "parameter": "Total Plate Count", "value": "<100", "unit": "CFU/g", "spec": "≤1000 CFU/g", "status": "PASS" }
  ],
  "overallResult": "Approved",
  "certifications": ["ISO 22000", "Organic EU"]
}
```

#### Node 3 — HTTP Request

| Setting | Value |
|---|---|
| Method | POST |
| URL | `http://localhost:4200` |
| Body | JSON (Gemini-parsed CoA data from Node 2) |
| Auth | None (local) |

Posts the extracted CoA data to ProcuraIQ running on port 4200. This triggers Workflow 2 via the webhook listener.

In production this URL would point to your deployed ProcuraIQ instance.

---

### Workflow 2 — Result Notification

**Purpose:** Receives the parsed CoA data from Workflow 1, renders a professional HTML email summary, and sends it to the buyer.

#### Node 1 — Webhook

| Setting | Value |
|---|---|
| Method | POST |
| Path | Configured in n8n (auto-generated or custom) |
| Response | Immediately (`1 item`) |

Listens for the POST from Workflow 1's HTTP Request node. Outputs the full parsed CoA JSON body.

#### Node 2 — Generate HTML Template

| Setting | Value |
|---|---|
| Operation | `generateHtmlTemplate` |
| Input | Parsed CoA JSON from Webhook |

This node uses an n8n Code or HTML node to render the CoA data into a structured HTML email. The template includes:

- Product name and supplier at the top
- Batch number, manufacturing date, expiry date
- A formatted table of all test parameters with color-coded pass/fail rows (green = pass, red = fail)
- Overall result as a prominent badge (Approved / Rejected)
- Any certifications listed
- Footer with timestamp and source email metadata

**Example HTML output (simplified):**

```html
<h2>Certificate of Analysis — DMG95 Pellet</h2>
<p><strong>Supplier:</strong> ACME Raw Materials GmbH</p>
<p><strong>Batch:</strong> B2024-0391 &nbsp;|&nbsp; <strong>Expires:</strong> 2026-10-31</p>
<p><strong>Overall Result:</strong> <span style="color:green">✓ Approved</span></p>

<table>
  <tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Spec</th><th>Status</th></tr>
  <tr style="background:#d4edda"><td>Moisture</td><td>4.2</td><td>%</td><td>≤5.0%</td><td>PASS</td></tr>
  <tr style="background:#d4edda"><td>Lead (Pb)</td><td>0.03</td><td>mg/kg</td><td>≤0.1</td><td>PASS</td></tr>
  <tr style="background:#d4edda"><td>Total Plate Count</td><td>&lt;100</td><td>CFU/g</td><td>≤1000</td><td>PASS</td></tr>
</table>
```

#### Node 3 — Send Email

| Setting | Value |
|---|---|
| Operation | `send: message` |
| Provider | Gmail (OAuth2) |
| To | Configured buyer email address |
| Subject | `CoA Parsed: {productName} — {overallResult}` |
| Body | HTML from Node 2 |
| Credentials | Gmail OAuth2 |

Sends the formatted HTML email to the buyer. The subject line includes the product name and overall result so the buyer can triage at a glance without opening the message.

---

### Full Data Flow

```
Supplier sends CoA email (PDF attachment)
        │
        ▼
Gmail Trigger fires in n8n
        │
        ▼
Gemini reads PDF attachment
→ Extracts: product, supplier, batch, dates, test results, overall result
        │
        ▼
HTTP POST to ProcuraIQ (localhost:4200)
        │
        ▼
ProcuraIQ Webhook receives parsed CoA JSON
        │
        ▼
HTML Template rendered (pass/fail table, result badge)
        │
        ▼
Gmail sends formatted CoA summary to buyer
```

---

### Setting Up the n8n Workflows

#### Prerequisites

- n8n installed and running (self-hosted or n8n Cloud)
- Gmail OAuth2 credentials configured in n8n
- Google Generative AI (Gemini) credentials configured in n8n
- ProcuraIQ running and reachable at the HTTP Request target URL

#### Step 1 — Configure Gmail OAuth2 in n8n

1. In n8n, go to **Settings → Credentials → New**
2. Select **Gmail OAuth2**
3. Follow the Google OAuth consent flow
4. Use this credential in both the Gmail Trigger node (Workflow 1) and the Send Email node (Workflow 2)

#### Step 2 — Configure Gemini credentials in n8n

1. In n8n, go to **Settings → Credentials → New**
2. Select **Google Generative AI** (or equivalent AI node)
3. Paste your `GEMINI_API_KEY`

#### Step 3 — Import Workflow 1

1. In n8n, click **Workflows → New**
2. Add nodes in this order:
   - **Gmail Trigger** — set to trigger on new emails, filter for attachments if desired
   - **Analyze Document** — connect to Gmail Trigger, configure with Gemini credentials, set the prompt to extract the fields listed above
   - **HTTP Request** — method POST, URL pointing to your ProcuraIQ instance, body type JSON, map the Gemini output as the body

#### Step 4 — Import Workflow 2

1. In n8n, click **Workflows → New**
2. Add nodes:
   - **Webhook** — set method to POST, note the generated webhook URL
   - **HTML Template / Code node** — write the HTML rendering logic using the webhook body fields
   - **Send Email (Gmail)** — configure recipient, subject template, and set body to the HTML output

#### Step 5 — Connect the workflows

In Workflow 1's **HTTP Request** node, set the URL to the Webhook URL generated by Workflow 2's Webhook node. This chains the two workflows together when a CoA arrives.

#### Step 6 — Activate both workflows

Toggle both workflows to **Active** in n8n. From this point on, any supplier email containing a CoA attachment will be parsed automatically and a summary sent to the buyer.

---

### Prompt Used for Gemini Document Analysis

The Analyze Document node sends the following system prompt to Gemini along with the attached file:

```
You are a document parsing assistant for a procurement platform.

Extract all relevant data from this Certificate of Analysis document and return it as a single JSON object with the following fields:

{
  "productName": string,
  "supplier": string,
  "batchNumber": string | null,
  "manufacturingDate": string | null,   // ISO 8601 date
  "expiryDate": string | null,          // ISO 8601 date
  "testResults": [
    {
      "parameter": string,
      "value": string,
      "unit": string | null,
      "spec": string | null,
      "status": "PASS" | "FAIL" | "UNKNOWN"
    }
  ],
  "overallResult": "Approved" | "Rejected" | "Pending" | "Unknown",
  "certifications": string[]
}

Return only valid JSON. Do not add any explanation or markdown code fences.
If a field is not present in the document, return null for that field.
```

---

### Notes

- **Port 4200** is used in the workflow screenshots as the ProcuraIQ target. Update this to match wherever ProcuraIQ is actually running (`localhost:3000` for the default Next.js dev server, or your production URL).
- The Gmail trigger polls or uses push notifications depending on your n8n configuration. Push notifications require a publicly reachable n8n instance.
- Gemini's document analysis is multimodal — it handles both native PDF text and scanned image-based PDFs equally well.
- If a CoA contains multiple pages, Gemini processes the entire document in a single pass.
- The HTML email template can be extended to include a direct link to the ProcuraIQ analysis for the same ingredient, connecting the CoA result back to the substitute scoring view.
