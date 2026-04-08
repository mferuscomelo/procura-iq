"use client";

import { useCallback, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useDropzone } from "react-dropzone";
import ChatBot from "@/components/ChatBot";
import {
  AnalyzeInsights,
  AnalyzeResult,
  IngredientMatch,
  SubstituteResult,
  WeightConfig,
  WeightLevel,
  DEFAULT_WEIGHTS,
} from "@/lib/types";

const LEVELS: WeightLevel[] = ["low", "medium", "high"];

const SURFACE = {
  panel: {
    background: "linear-gradient(180deg, #181d24 0%, #13181f 100%)",
    border: "1px solid rgba(150, 171, 255, 0.1)",
    boxShadow:
      "inset 0 1px 0 rgba(255,255,255,0.03), 0 18px 60px rgba(0,0,0,0.24)",
  },
  muted: {
    background: "rgba(255,255,255,0.025)",
    border: "1px solid rgba(255,255,255,0.055)",
  },
  line: "rgba(255,255,255,0.06)",
};

function WeightToggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: WeightLevel;
  onChange: (v: WeightLevel) => void;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 py-3"
      style={{ borderBottom: `1px solid ${SURFACE.line}` }}
    >
      <span className="text-sm text-[#e7e8eb]">{label}</span>
      <div className="flex gap-1.5">
        {LEVELS.map((level) => {
          const active = value === level;
          return (
            <button
              key={level}
              onClick={() => onChange(level)}
              className="px-3 py-1.5 rounded-full text-xs font-medium capitalize transition-all duration-150"
              style={{
                background: active
                  ? "rgba(145,165,255,0.12)"
                  : "rgba(255,255,255,0.025)",
                border: `1px solid ${active ? "rgba(145,165,255,0.38)" : "rgba(255,255,255,0.06)"}`,
                color: active ? "#dbe5ff" : "#8b8d96",
                boxShadow: active ? "0 0 0 1px rgba(102,126,255,0.12)" : "none",
              }}
            >
              {level}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ScoreBar({ score, delay = 0 }: { score: number; delay?: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 80 ? "#b8f08c" : pct >= 50 ? "#8eb6ff" : "#8b8d96";

  return (
    <div className="flex items-center gap-2">
      <div
        className="flex-1 h-[3px] rounded-full overflow-hidden"
        style={{ background: "rgba(255,255,255,0.055)" }}
      >
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: color }}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.7, ease: "easeOut", delay }}
        />
      </div>
      <span className="text-xs font-mono w-8 text-right tabular-nums" style={{ color }}>
        {pct}%
      </span>
    </div>
  );
}

const GRADE_COLOR: Record<string, string> = {
  a: "#b8f08c",
  b: "#d9ef8d",
  c: "#efd98d",
  d: "#f0b37c",
  e: "#ef8686",
};

function GradeBadge({ label, grade }: { label: string; grade: string | null }) {
  const key = grade?.toLowerCase() ?? "?";
  const color = GRADE_COLOR[key] ?? "#8b8d96";

  return (
    <div className="flex flex-col items-center gap-0.5 shrink-0">
      <span className="text-[9px] uppercase tracking-wide text-[#8b8d96]">
        {label}
      </span>
      <span
        className="text-[11px] font-bold w-5 h-5 flex items-center justify-center rounded-sm"
        style={{
          color,
          background: `${color}10`,
          border: `1px solid ${color}26`,
        }}
      >
        {key.toUpperCase()}
      </span>
    </div>
  );
}

function SubstituteRow({
  sub,
  rank,
  delay,
}: {
  sub: SubstituteResult;
  rank: number;
  delay: number;
}) {
  const pct = Math.round(sub.score * 100);
  const isTop = pct >= 75;

  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.25 }}
      className="flex flex-col gap-3 px-4 py-3 rounded-xl"
      style={{
        background: isTop
          ? "linear-gradient(180deg, rgba(111,136,255,0.09) 0%, rgba(255,255,255,0.02) 100%)"
          : "rgba(255,255,255,0.02)",
        border: `1px solid ${isTop ? "rgba(143,166,255,0.22)" : "rgba(255,255,255,0.05)"}`,
      }}
    >
      <div className="flex items-center gap-3">
        <span className="text-[10px] font-mono text-[#8b8d96] w-4 shrink-0">
          #{rank}
        </span>
        <span className="font-mono text-[12px] text-[#eef2ff] flex-1 truncate tracking-wide">
          {sub.candidateSku}
        </span>
        <span
          className="rounded-full px-2 py-1 text-[10px] font-medium"
          style={{
            color: isTop ? "#dce7ff" : "#97a0ad",
            background: isTop ? "rgba(122,146,255,0.12)" : "rgba(255,255,255,0.03)",
            border: `1px solid ${isTop ? "rgba(122,146,255,0.28)" : "rgba(255,255,255,0.05)"}`,
          }}
        >
          {pct}% fit
        </span>
      </div>

      <div className="ml-7 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[9px] font-semibold uppercase tracking-[0.22em] text-[#7f8896]">
            Spherecast Match
          </span>
          {sub.location && (
            <span className="text-[10px] text-[#8b8d96]">
              {sub.location}
              {sub.distance != null && ` · ${sub.distance.toLocaleString()} km`}
            </span>
          )}
        </div>
        <ScoreBar score={sub.score} delay={delay + 0.1} />
      </div>

      <div
        className="ml-7 grid grid-cols-2 gap-3 pt-2"
        style={{ borderTop: `1px solid ${SURFACE.line}` }}
      >
        <div className="space-y-1">
          <p className="text-[9px] uppercase tracking-[0.2em] text-[#6f7885]">
            Supplier Reach
          </p>
          <p className="text-xs text-[#d7dce4]">
            {sub.supplierCount} supplier{sub.supplierCount !== 1 ? "s" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 ml-auto shrink-0">
          <GradeBadge label="Quality" grade={sub.qualityScore} />
          <GradeBadge label="Sustain" grade={sub.sustainabilityScore} />
        </div>
      </div>
    </motion.div>
  );
}

function IngredientCard({
  match,
  index,
}: {
  match: IngredientMatch;
  index: number;
}) {
  const [open, setOpen] = useState(index === 0);
  const hasMatch = match.matchedProductId !== null;
  const hasSubs = match.substitutes.length > 0;
  const topScore = match.substitutes[0]?.score ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04, duration: 0.35 }}
      className="rounded-2xl overflow-hidden"
      style={SURFACE.panel}
    >
      <button
        className="w-full text-left px-5 py-4 flex items-center justify-between gap-3"
        onClick={() => setOpen((value) => !value)}
        style={{ background: open ? "rgba(255,255,255,0.015)" : "transparent" }}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              background: hasMatch
                ? topScore >= 0.8
                  ? "#b8f08c"
                  : "#8eb6ff"
                : "#8b8d96",
              boxShadow: hasMatch
                ? topScore >= 0.8
                  ? "0 0 8px rgba(184,240,140,0.55)"
                  : "0 0 8px rgba(142,182,255,0.55)"
                : "none",
            }}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-medium text-[#eef2ff] truncate">
                {match.ingredient}
              </span>
              {hasSubs && (
                <span
                  className="hidden sm:inline rounded-full px-2 py-0.5 text-[10px]"
                  style={{
                    color: "#95a0af",
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.06)",
                  }}
                >
                  {match.substitutes.length} option
                  {match.substitutes.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-[#727c89]">
              {hasMatch ? "Mapped into supplier graph" : "Pending database match"}
            </p>
          </div>
          {hasMatch && (
            <span
              className="hidden sm:inline text-[10px] font-mono px-2.5 py-1 rounded-full truncate max-w-[180px]"
              style={{
                color: "#cfe0ff",
                background: "rgba(122,146,255,0.1)",
                border: "1px solid rgba(122,146,255,0.24)",
              }}
            >
              {match.matchedSku}
            </span>
          )}
          {!hasMatch && <span className="text-[10px] text-[#8b8d96]">no DB match</span>}
        </div>

        <motion.span
          className="text-[#8b8d96] text-[10px]"
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2 }}
        >
          ▼
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div
              className="px-5 pb-4 pt-2 space-y-2"
              style={{ borderTop: `1px solid ${SURFACE.line}` }}
            >
              {hasSubs ? (
                match.substitutes.map((sub, i) => (
                  <SubstituteRow
                    key={sub.candidateId}
                    sub={sub}
                    rank={i + 1}
                    delay={i * 0.05}
                  />
                ))
              ) : (
                <p className="text-xs text-[#8b8d96] py-1">
                  No substitutes found above threshold.
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function InsightsPanel({ insights }: { insights: AnalyzeInsights }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="rounded-[28px] overflow-hidden"
      style={SURFACE.panel}
    >
      <div
        className="h-24"
        style={{
          background:
            "radial-gradient(60% 160% at 50% 0%, rgba(110,165,255,0.5) 0%, rgba(71,112,255,0.15) 36%, rgba(19,24,31,0) 78%)",
        }}
      />
      <div className="-mt-10 grid grid-cols-1 lg:grid-cols-[1.18fr,0.82fr] gap-0">
        <div className="px-6 pb-6">
          <div
            className="rounded-[24px] overflow-hidden"
            style={{
              background: "linear-gradient(180deg, #1a2129 0%, #151b22 100%)",
              border: "1px solid rgba(155,177,255,0.1)",
              boxShadow: "0 10px 36px rgba(0,0,0,0.22)",
            }}
          >
            <div className="px-5 py-4" style={{ borderBottom: `1px solid ${SURFACE.line}` }}>
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-[0.24em] text-[#a7bbff]">
                    Gemini Recommendations
                  </p>
                  <h2 className="text-lg font-semibold text-[#eef2ff]">
                    {insights.headline}
                  </h2>
                </div>
                <span
                  className="rounded-full px-3 py-1 text-[11px]"
                  style={{
                    color: "#d6e1ff",
                    background: "rgba(122,146,255,0.1)",
                    border: "1px solid rgba(122,146,255,0.24)",
                  }}
                >
                  AI Review
                </span>
              </div>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b7c0cd]">
                {insights.summary}
              </p>
            </div>

            <div className="divide-y" style={{ borderColor: SURFACE.line }}>
              {insights.recommendations.map((item, index) => (
                <div
                  key={`${item.title}-${index}`}
                  className="grid grid-cols-1 gap-4 px-5 py-4 md:grid-cols-[160px,1fr]"
                >
                  <div className="space-y-2">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-[#7b8594]">
                      Recommendation {index + 1}
                    </p>
                    <p className="text-sm font-medium text-[#eef2ff]">
                      {item.title}
                    </p>
                    {item.impactedIngredients.length > 0 && (
                      <span
                        className="inline-flex rounded-full px-2.5 py-1 text-[10px]"
                        style={{
                          color: "#dce6ff",
                          background: "rgba(255,255,255,0.03)",
                          border: "1px solid rgba(255,255,255,0.06)",
                        }}
                      >
                        {item.impactedIngredients.join(", ")}
                      </span>
                    )}
                  </div>
                  <div className="space-y-3">
                    <p className="text-sm leading-6 text-[#edf2ff]">
                      {item.recommendation}
                    </p>
                    <p className="text-xs leading-5 text-[#8d98a7]">
                      {item.rationale}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-6 pb-6 lg:pl-0">
          <div
            className="rounded-[24px] overflow-hidden h-full"
            style={{
              background: "linear-gradient(180deg, #171d24 0%, #141a20 100%)",
              border: "1px solid rgba(255,255,255,0.06)",
            }}
          >
            <div
              className="px-5 py-4 flex items-center justify-between gap-3"
              style={{ borderBottom: `1px solid ${SURFACE.line}` }}
            >
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-[0.24em] text-[#7f8896]">
                  Analyzed Data
                </p>
                <p className="text-sm font-medium text-[#eef2ff]">
                  Procurement signals surfaced from the extract.
                </p>
              </div>
              <span
                className="rounded-full px-2.5 py-1 text-[10px]"
                style={{
                  color: "#b8f08c",
                  background: "rgba(184,240,140,0.08)",
                  border: "1px solid rgba(184,240,140,0.18)",
                }}
              >
                Active
              </span>
            </div>

            <div className="px-5 py-3">
              <div
                className="grid grid-cols-[1fr,auto] gap-x-4 gap-y-0 rounded-2xl overflow-hidden"
                style={SURFACE.muted}
              >
                {insights.signals.map((signal, index) => (
                  <div key={`${signal}-${index}`} className="contents">
                    <div
                      className="px-4 py-3 text-sm text-[#d6dde9]"
                      style={{
                        borderBottom:
                          index === insights.signals.length - 1
                            ? "none"
                            : `1px solid ${SURFACE.line}`,
                      }}
                    >
                      {signal}
                    </div>
                    <div
                      className="px-4 py-3 text-right text-[11px] uppercase tracking-[0.2em] text-[#768090]"
                      style={{
                        borderLeft: `1px solid ${SURFACE.line}`,
                        borderBottom:
                          index === insights.signals.length - 1
                            ? "none"
                            : `1px solid ${SURFACE.line}`,
                      }}
                    >
                      Signal {index + 1}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 pb-5">
              <div
                className="rounded-2xl p-4"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,0.025) 0%, rgba(255,255,255,0.015) 100%)",
                  border: "1px solid rgba(255,255,255,0.05)",
                }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#788293]">
                    Review State
                  </p>
                  <span className="text-xs text-[#d6dde9]">Ready for sourcing</span>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#8b95a3]">Recommendation rows</span>
                    <span className="font-mono text-[#eef2ff]">
                      {insights.recommendations.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#8b95a3]">Signals captured</span>
                    <span className="font-mono text-[#eef2ff]">
                      {insights.signals.length}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default function Home() {
  const [tab, setTab] = useState<"analyze" | "settings">("analyze");
  const [weights, setWeights] = useState<WeightConfig>(DEFAULT_WEIGHTS);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onDrop = useCallback((files: File[]) => {
    const file = files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPreview(reader.result as string);
    reader.readAsDataURL(file);
    setResult(null);
    setError(null);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "image/jpeg": [], "image/png": [], "image/webp": [] },
    maxFiles: 1,
  });

  async function analyze() {
    if (!preview) return;
    setLoading(true);
    setError(null);

    try {
      const [header, data] = preview.split(",");
      const mimeType = header.match(/data:(.*?);/)?.[1] ?? "image/png";
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: data, mimeType, weights }),
      });
      const json = (await res.json()) as AnalyzeResult & { error?: string };
      if (json.error) throw new Error(json.error);
      setResult(json);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  }

  const matchedCount =
    result?.matches.filter((match) => match.matchedProductId !== null).length ??
    0;
  const subsCount =
    result?.matches.reduce((sum, match) => sum + match.substitutes.length, 0) ??
    0;

  return (
    <main
      className="min-h-screen relative overflow-x-hidden"
      style={{
        background:
          "linear-gradient(180deg, #09111a 0%, #0d131b 14%, #0c1016 30%, #0d0f13 100%)",
        color: "#e7e8eb",
      }}
    >
      <div
        className="fixed pointer-events-none"
        style={{
          top: "-12%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 860,
          height: 520,
          background:
            "radial-gradient(ellipse at center, rgba(113,173,255,0.3) 0%, rgba(77,101,255,0.12) 28%, transparent 70%)",
          filter: "blur(44px)",
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none opacity-30"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)",
          backgroundSize: "100% 88px, 88px 100%",
          maskImage: "linear-gradient(180deg, rgba(0,0,0,0.5), transparent 85%)",
        }}
      />

      <div className="relative max-w-6xl mx-auto px-4 py-10 space-y-8">
        <motion.div
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="rounded-[28px] overflow-hidden"
          style={SURFACE.panel}
        >
          <div
            className="h-16"
            style={{
              background:
                "radial-gradient(55% 160% at 50% 0%, rgba(113,173,255,0.45) 0%, rgba(77,101,255,0.12) 35%, rgba(18,24,31,0) 80%)",
            }}
          />
          <div className="-mt-8 px-6 pb-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/spherecast-icon.svg"
                    alt="Spherecast"
                    className="w-9 h-9 rounded-full shrink-0"
                    style={{ filter: "drop-shadow(0 0 12px rgba(122,146,255,0.45))" }}
                  />
                  <div>
                    <p className="text-sm font-medium text-[#d7e2ff]">Spherecast</p>
                    <h1
                      className="text-[28px] font-semibold tracking-tight text-[#eef2ff]"
                      style={{ letterSpacing: "-0.03em" }}
                    >
                      ProcuraIQ
                    </h1>
                  </div>
                </div>
                <p className="max-w-2xl text-sm leading-6 text-[#93a0b0]">
                  Extract ingredients from a supplier label, map them into the
                  sourcing graph, and surface substitute actions in the same
                  operating style as Spherecast planning surfaces.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  { label: "Mode", value: "Agent Assist" },
                  { label: "Status", value: result ? "Analyzed" : "Waiting" },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl px-4 py-2"
                    style={SURFACE.muted}
                  >
                    <p className="text-[10px] uppercase tracking-[0.2em] text-[#75808f]">
                      {item.label}
                    </p>
                    <p className="mt-1 text-sm text-[#eef2ff]">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {(["analyze", "settings"] as const).map((value) => (
                <button
                  key={value}
                  onClick={() => setTab(value)}
                  className="px-3.5 py-2 rounded-full text-xs font-medium capitalize transition-all duration-150"
                  style={{
                    background:
                      tab === value
                        ? "rgba(122,146,255,0.12)"
                        : "rgba(255,255,255,0.02)",
                    color: tab === value ? "#e4ebff" : "#8b8d96",
                    border: `1px solid ${tab === value ? "rgba(122,146,255,0.24)" : "rgba(255,255,255,0.06)"}`,
                    boxShadow:
                      tab === value ? "0 0 0 1px rgba(122,146,255,0.12)" : "none",
                  }}
                >
                  {value === "settings" ? "Score Weights" : "Analyze"}
                </button>
              ))}
            </div>
          </div>
        </motion.div>

        {tab === "settings" && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="rounded-[28px] p-6 space-y-1"
            style={SURFACE.panel}
          >
            <p className="text-[11px] uppercase tracking-[0.24em] mb-4 text-[#7d8795]">
              Match Score Weights
            </p>
            <WeightToggle
              label="Spherecast Quality"
              value={weights.quality}
              onChange={(value) => setWeights((current) => ({ ...current, quality: value }))}
            />
            <WeightToggle
              label="Sustainability Score"
              value={weights.sustainability}
              onChange={(value) =>
                setWeights((current) => ({ ...current, sustainability: value }))
              }
            />
            <WeightToggle
              label="Distance"
              value={weights.distance}
              onChange={(value) => setWeights((current) => ({ ...current, distance: value }))}
            />
            <WeightToggle
              label="Location Zone"
              value={weights.location}
              onChange={(value) => setWeights((current) => ({ ...current, location: value }))}
            />
            <p className="text-[10px] pt-2 text-[#8b8d96]">
              Weights are applied on the next analysis run.
            </p>
          </motion.div>
        )}

        {tab === "analyze" && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className={`grid gap-4 ${preview ? "grid-cols-1 xl:grid-cols-[1.3fr,0.9fr]" : "grid-cols-1"}`}
          >
            <div
              {...getRootProps()}
              className="relative rounded-[28px] p-8 cursor-pointer transition-all duration-300 select-none overflow-hidden"
              style={{
                border: isDragActive
                  ? "1.5px solid rgba(142,182,255,0.55)"
                  : "1.5px solid rgba(255,255,255,0.06)",
                background: isDragActive
                  ? "linear-gradient(180deg, rgba(122,146,255,0.12) 0%, rgba(19,24,31,0.92) 100%)"
                  : "linear-gradient(180deg, #181d24 0%, #13181f 100%)",
                boxShadow: isDragActive
                  ? "0 0 48px rgba(122,146,255,0.14), inset 0 0 20px rgba(122,146,255,0.06)"
                  : "none",
              }}
            >
              <div
                className="absolute inset-x-0 top-0 h-24 pointer-events-none"
                style={{
                  background:
                    "radial-gradient(50% 100% at 50% 0%, rgba(114,171,255,0.28) 0%, transparent 80%)",
                }}
              />
              <input {...getInputProps()} />
              <motion.div
                animate={{ y: isDragActive ? -4 : 0 }}
                transition={{ duration: 0.2 }}
                className="relative space-y-5 text-left"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2">
                    <p className="text-[11px] uppercase tracking-[0.22em] text-[#7c8795]">
                      Extract Workspace
                    </p>
                    <p className="text-2xl font-semibold text-[#eef2ff]">
                      {isDragActive ? "Drop the supplier label" : "Upload product label"}
                    </p>
                    <p className="max-w-md text-sm leading-6 text-[#92a0af]">
                      Spherecast-style extract flow for ingredient recognition,
                      substitute discovery, and procurement review.
                    </p>
                  </div>
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center text-lg shrink-0"
                    style={{
                      background: "rgba(122,146,255,0.12)",
                      border: "1px solid rgba(122,146,255,0.24)",
                    }}
                  >
                    ↑
                  </div>
                </div>
                <div
                  className="grid grid-cols-2 gap-3 rounded-2xl p-4"
                  style={SURFACE.muted}
                >
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-[#717b89]">
                      Input
                    </p>
                    <p className="mt-1 text-sm text-[#dbe3ef]">JPEG · PNG · WebP</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-[#717b89]">
                      Output
                    </p>
                    <p className="mt-1 text-sm text-[#dbe3ef]">
                      Ingredients · substitutes
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>

            <AnimatePresence>
              {preview && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.25 }}
                  className="relative rounded-[28px] overflow-hidden"
                  style={SURFACE.panel}
                >
                  <div className="px-5 py-4" style={{ borderBottom: `1px solid ${SURFACE.line}` }}>
                    <p className="text-[10px] uppercase tracking-[0.22em] text-[#7a8594]">
                      Source Preview
                    </p>
                    <p className="mt-1 text-sm text-[#edf2ff]">
                      Uploaded label ready for extraction
                    </p>
                  </div>
                  <img
                    src={preview}
                    alt="Preview"
                    className="w-full h-full object-contain"
                    style={{
                      maxHeight: 260,
                      background: "rgba(255,255,255,0.02)",
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {tab === "analyze" && (
          <>
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.15 }}
            >
              <button
                onClick={analyze}
                disabled={!preview || loading}
                className="relative w-full py-4 px-6 rounded-[24px] text-sm font-medium text-white overflow-hidden transition-all duration-300 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background:
                    "linear-gradient(180deg, #85b4ff 0%, #6a90ff 18%, #4565ea 52%, #2f4ccf 100%)",
                  boxShadow:
                    preview && !loading
                      ? "0 0 0 1px rgba(143,166,255,0.34), 0 12px 44px rgba(77,101,255,0.32)"
                      : "none",
                }}
                onMouseEnter={(e) => {
                  if (preview && !loading) {
                    (e.currentTarget as HTMLElement).style.boxShadow =
                      "0 0 0 1px rgba(143,166,255,0.46), 0 12px 50px rgba(77,101,255,0.4)";
                  }
                }}
                onMouseLeave={(e) => {
                  if (preview && !loading) {
                    (e.currentTarget as HTMLElement).style.boxShadow =
                      "0 0 0 1px rgba(143,166,255,0.34), 0 12px 44px rgba(77,101,255,0.32)";
                  }
                }}
              >
                <span
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      "linear-gradient(105deg, transparent 35%, rgba(255,255,255,0.16) 50%, transparent 64%)",
                    backgroundSize: "200% 100%",
                    animation: loading ? "shimmer 1.5s linear infinite" : "none",
                  }}
                />
                <span className="relative flex items-center justify-between gap-3">
                  <span className="text-left">
                    <span className="block text-[11px] uppercase tracking-[0.2em] text-white/75">
                      Agent Action
                    </span>
                    <span className="block mt-1 text-sm font-medium">
                      {loading
                        ? "Running extract and substitute analysis"
                        : "Extract Ingredients & Find Substitutes"}
                    </span>
                  </span>
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-full border-2"
                        style={{
                          borderColor: "rgba(255,255,255,0.3)",
                          borderTopColor: "white",
                          animation: "spin 0.8s linear infinite",
                          display: "inline-block",
                        }}
                      />
                      <span className="text-sm">Analyzing…</span>
                    </span>
                  ) : (
                    <span style={{ opacity: 0.8 }}>→</span>
                  )}
                </span>
              </button>
            </motion.div>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="rounded-2xl px-4 py-3 text-sm"
                  style={{
                    background: "rgba(255,77,77,0.06)",
                    border: "1px solid rgba(255,77,77,0.2)",
                    color: "#ff8080",
                  }}
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {result?.insights && <InsightsPanel insights={result.insights} />}
            </AnimatePresence>

            <AnimatePresence>
              {result && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-5 rounded-[28px] p-6"
                  style={SURFACE.panel}
                >
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35 }}
                    className="grid gap-3 md:grid-cols-3"
                  >
                    {[
                      { value: result.ingredients.length, label: "ingredients" },
                      { value: matchedCount, label: "matched in DB" },
                      { value: subsCount, label: "substitutes" },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="rounded-2xl px-4 py-4 text-xs"
                        style={SURFACE.muted}
                      >
                        <p className="text-[10px] uppercase tracking-[0.18em] text-[#788293]">
                          {item.label}
                        </p>
                        <div className="mt-2 flex items-baseline gap-2">
                          <span className="font-semibold font-mono text-2xl text-[#eaf0ff]">
                            {item.value}
                          </span>
                        </div>
                      </div>
                    ))}
                  </motion.div>

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-px" style={{ background: SURFACE.line }} />
                    <span className="text-[10px] uppercase tracking-[0.24em] text-[#798392]">
                      Ingredient Match Table
                    </span>
                    <div className="flex-1 h-px" style={{ background: SURFACE.line }} />
                  </div>

                  <div className="space-y-2">
                    {result.matches.map((match, index) => (
                      <IngredientCard
                        key={match.ingredient + index}
                        match={match}
                        index={index}
                      />
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>

      <ChatBot result={result} />
    </main>
  );
}
