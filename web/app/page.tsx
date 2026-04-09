"use client";

import { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { motion, AnimatePresence } from "framer-motion";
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
const LEVEL_COLOR: Record<WeightLevel, string> = {
  low: "#8b8d96",
  medium: "#4d65ff",
  high: "#4ade80",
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
      style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}
    >
      <span className="text-sm" style={{ color: "#e7e8eb" }}>
        {label}
      </span>
      <div className="flex gap-1">
        {LEVELS.map((level) => {
          const active = value === level;
          return (
            <button
              key={level}
              onClick={() => onChange(level)}
              className="px-3 py-1 rounded-lg text-xs font-medium transition-all duration-150 capitalize"
              style={{
                background: active
                  ? `${LEVEL_COLOR[level]}18`
                  : "rgba(255,255,255,0.03)",
                border: `1px solid ${active ? LEVEL_COLOR[level] + "60" : "rgba(255,255,255,0.08)"}`,
                color: active ? LEVEL_COLOR[level] : "#8b8d96",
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
import ChatBot from "@/components/ChatBot";

function ScoreBar({ score, delay = 0 }: { score: number; delay?: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 80 ? "#4ade80" : pct >= 50 ? "#4d65ff" : "#8b8d96";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-[3px] bg-white/5 rounded-full overflow-hidden">
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: color }}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.7, ease: "easeOut", delay }}
        />
      </div>
      <span
        className="text-xs font-mono w-8 text-right tabular-nums"
        style={{ color }}
      >
        {pct}%
      </span>
    </div>
  );
}

// Grade badge: A=green, B=lime, C=yellow, D=orange, E=red
const GRADE_COLOR: Record<string, string> = {
  a: "#4ade80",
  b: "#a3e635",
  c: "#fbbf24",
  d: "#f97316",
  e: "#ef4444",
};

function GradeBadge({ label, grade }: { label: string; grade: string | null }) {
  const g = grade?.toLowerCase() ?? "?";
  const color = GRADE_COLOR[g] ?? "#8b8d96";
  return (
    <div className="flex flex-col items-center gap-0.5 shrink-0">
      <span
        className="text-[9px] uppercase tracking-wide"
        style={{ color: "#8b8d96" }}
      >
        {label}
      </span>
      <span
        className="text-[11px] font-bold w-5 h-5 flex items-center justify-center rounded"
        style={{
          color,
          background: `${color}18`,
          border: `1px solid ${color}40`,
        }}
      >
        {g.toUpperCase()}
      </span>
    </div>
  );
}

function SubstituteRow({
  sub,
  rank,
  delay,
  onViewCoA,
}: {
  sub: SubstituteResult;
  rank: number;
  delay: number;
  onViewCoA: () => void;
}) {
  const pct = Math.round(sub.score * 100);
  const isTop = pct >= 75;

  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.25 }}
      className="flex flex-col gap-2 px-3 py-2.5 rounded-lg"
      style={{
        background: isTop ? "rgba(77,101,255,0.06)" : "rgba(255,255,255,0.02)",
        border: `1px solid ${isTop ? "rgba(77,101,255,0.2)" : "rgba(255,255,255,0.05)"}`,
      }}
    >
      {/* Top row: rank · SKU · CoA button */}
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-mono text-[#8b8d96] w-4 shrink-0">
          #{rank}
        </span>
        <span className="font-mono text-xs text-[#e7e8eb] flex-1 truncate">
          {sub.candidateSku}
        </span>
        <button
          onClick={e => { e.stopPropagation(); onViewCoA(); }}
          className="flex items-center gap-1 text-[9px] font-medium px-2 py-0.5 rounded-md transition-colors shrink-0"
          style={{ color: '#9ac8ff', background: 'rgba(77,101,255,0.08)', border: '1px solid rgba(77,101,255,0.18)' }}
        >
          📄 View Certificate of Analysis
        </button>
      </div>

      {/* Match Score row */}
      <div className="ml-6 flex flex-col gap-0.5">
        <span className="text-[9px] font-semibold uppercase tracking-widest text-[#8b8d96]">
          ProcuraIQ Match Score
        </span>
        <ScoreBar score={sub.score} delay={delay + 0.1} />
      </div>

      {/* Bottom row: enrichment fields */}
      <div className="flex items-center gap-3 ml-6">
        {/* Location + distance */}
        {sub.location && (
          <span className="text-[10px] text-[#8b8d96] flex items-center gap-1">
            <span>📍</span>
            {sub.location}
            {sub.distance != null && (
              <span className="text-[#8b8d96]/60">
                · {sub.distance.toLocaleString()} km
              </span>
            )}
          </span>
        )}

        {/* Grade badges */}
        <div className="flex items-center gap-2 ml-auto shrink-0">
          <GradeBadge label="Spherecast Quality" grade={sub.qualityScore} />
          <GradeBadge
            label="Sustainability Score"
            grade={sub.sustainabilityScore}
          />
        </div>
      </div>
    </motion.div>
  );
}

function BatchPanel({ coBuyerCount, units }: { coBuyerCount: number; units: number }) {
  const totalUnits = units + coBuyerCount * units;
  const savingsPct = Math.min(30, coBuyerCount * 7);
  const hasData = units > 0 && coBuyerCount > 0;

  return (
    <div className="mt-2 rounded-xl p-3 space-y-2"
      style={{ background: 'rgba(74,222,128,0.04)', border: '1px solid rgba(74,222,128,0.12)' }}>
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80] shrink-0" style={{ boxShadow: '0 0 5px rgba(74,222,128,0.6)' }} />
        <span className="text-[10px] uppercase tracking-widest" style={{ color: '#4ade80' }}>Batch Opportunity</span>
      </div>
      {coBuyerCount === 0 ? (
        <p className="text-xs" style={{ color: '#8b8d96' }}>No co-buyers found in network for this ingredient.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg px-2 py-1.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
            <p className="text-[9px] uppercase tracking-wide" style={{ color: '#8b8d96' }}>Co-buyers</p>
            <p className="text-sm font-semibold font-mono" style={{ color: '#4ade80' }}>{coBuyerCount}</p>
          </div>
          <div className="rounded-lg px-2 py-1.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
            <p className="text-[9px] uppercase tracking-wide" style={{ color: '#8b8d96' }}>Batch Vol.</p>
            <p className="text-sm font-semibold font-mono" style={{ color: hasData ? '#e7e8eb' : '#8b8d96' }}>
              {hasData ? totalUnits.toLocaleString() : '—'}
            </p>
          </div>
          <div className="rounded-lg px-2 py-1.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
            <p className="text-[9px] uppercase tracking-wide" style={{ color: '#8b8d96' }}>Est. Saving</p>
            <p className="text-sm font-semibold font-mono" style={{ color: '#4ade80' }}>~{savingsPct}%</p>
          </div>
        </div>
      )}
      {coBuyerCount > 0 && (
        <p className="text-[10px] leading-4" style={{ color: '#8b8d96' }}>
          {coBuyerCount} other compan{coBuyerCount === 1 ? 'y' : 'ies'} in the Spherecast network order this ingredient.
          {hasData ? ` Combined batch of ${totalUnits.toLocaleString()} units could unlock ~${savingsPct}% volume discount.` : ' Enter your units above to see batch savings.'}
        </p>
      )}
    </div>
  );
}

function IngredientCard({
  match,
  index,
  units,
  onUnitsChange,
}: {
  match: IngredientMatch;
  index: number;
  units: number;
  onUnitsChange: (v: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [coaSku, setCoaSku] = useState<string | null>(null);
  const hasMatch = match.matchedProductId !== null;
  const hasSubs = match.substitutes.length > 0;
  const topScore = match.substitutes[0]?.score ?? 0;

  return (<>
    <AnimatePresence>
      {coaSku && <CoAModal title={coaSku} onClose={() => setCoaSku(null)} />}
    </AnimatePresence>
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04, duration: 0.35 }}
      className="rounded-xl overflow-hidden"
      style={{
        background: "#0f1014",
        border: "1px solid rgba(255,255,255,0.07)",
      }}
    >
      {/* Header row */}
      <button
        className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
        onClick={() => setOpen((o) => !o)}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {/* Status dot */}
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{
              background: hasMatch
                ? topScore >= 0.8
                  ? "#4ade80"
                  : "#4d65ff"
                : "#8b8d96",
              boxShadow: hasMatch
                ? topScore >= 0.8
                  ? "0 0 6px rgba(74,222,128,0.6)"
                  : "0 0 6px rgba(77,101,255,0.6)"
                : "none",
            }}
          />
          {/* Name */}
          <span className="text-sm font-medium text-[#e7e8eb] truncate">
            {match.ingredient}
          </span>
          {/* Matched SKU */}
          {hasMatch && (
            <span
              className="hidden sm:inline text-[10px] font-mono px-2 py-0.5 rounded truncate max-w-[180px]"
              style={{
                color: "#4d65ff",
                background: "rgba(77,101,255,0.1)",
                border: "1px solid rgba(77,101,255,0.2)",
              }}
            >
              {match.matchedSku}
            </span>
          )}
          {!hasMatch && (
            <span className="text-[10px] text-[#8b8d96]">no DB match</span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {hasSubs && (
            <span className="text-xs text-[#8b8d96]">
              {match.substitutes.length} sub
              {match.substitutes.length !== 1 ? "s" : ""}
            </span>
          )}
          <motion.span
            className="text-[#8b8d96] text-[10px]"
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: 0.2 }}
          >
            ▼
          </motion.span>
        </div>
      </button>

      {/* Expanded body */}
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
              className="px-4 pb-3 pt-2 space-y-3"
              style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}
            >
              {/* Units needed input */}
              {hasMatch && (
                <div className="flex items-center gap-3">
                  <label className="text-[10px] uppercase tracking-widest shrink-0" style={{ color: '#8b8d96' }}>
                    Units needed
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={units || ''}
                    placeholder="0"
                    onChange={e => onUnitsChange(Math.max(0, parseInt(e.target.value) || 0))}
                    onClick={e => e.stopPropagation()}
                    className="w-28 px-3 py-1 rounded-lg text-sm font-mono text-right outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    style={{
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#e7e8eb',
                    }}
                  />
                </div>
              )}

              {/* Batch opportunity */}
              {hasMatch && <BatchPanel coBuyerCount={match.coBuyerCount} units={units} />}

              {/* Substitutes */}
              <div className="space-y-1.5">
                {hasSubs ? (
                  match.substitutes.map((sub, i) => (
                    <SubstituteRow
                      key={sub.candidateId}
                      sub={sub}
                      rank={i + 1}
                      delay={i * 0.05}
                      onViewCoA={() => setCoaSku(sub.candidateSku)}
                    />
                  ))
                ) : (
                  <p className="text-xs text-[#8b8d96] py-1">
                    No substitutes found above threshold.
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  </>);
}

function CoAModal({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)' }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ duration: 0.2 }}
        className="relative rounded-2xl overflow-hidden max-w-lg w-full"
        style={{ background: '#0f1014', border: '1px solid rgba(255,255,255,0.1)' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div>
            <p className="text-[10px] uppercase tracking-widest" style={{ color: '#8b8d96' }}>Certificate of Analysis</p>
            <p className="text-sm font-medium text-[#e7e8eb] mt-0.5">{title}</p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8b8d96] hover:text-[#e7e8eb] transition-colors"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}
          >
            ✕
          </button>
        </div>
        {/* CoA PDF */}
        <div className="p-4">
          <iframe
            src="/CoA.pdf"
            className="w-full rounded-xl"
            style={{ height: 520, border: 'none' }}
            title="Certificate of Analysis"
          />
        </div>
      </motion.div>
    </motion.div>
  );
}

function InsightsPanel({ insights }: { insights: AnalyzeInsights }) {
  const [coaTitle, setCoaTitle] = useState<string | null>(null);
  return (<>
    <AnimatePresence>
      {coaTitle && <CoAModal title={coaTitle} onClose={() => setCoaTitle(null)} />}
    </AnimatePresence>
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="grid grid-cols-1 gap-3 lg:grid-cols-[1.2fr,0.8fr]"
    >
      <div
        className="rounded-2xl p-5 space-y-4"
        style={{
          background:
            "linear-gradient(180deg, rgba(77,101,255,0.08) 0%, rgba(15,16,20,0.96) 100%)",
          border: "1px solid rgba(77,101,255,0.18)",
        }}
      >
        <div className="space-y-1">
          <p
            className="text-[10px] uppercase tracking-[0.24em]"
            style={{ color: "#9ac8ff" }}
          >
            Agnes Recommendations
          </p>
          <h2 className="text-lg font-semibold text-[#e7e8eb]">
            {insights.headline}
          </h2>
          <p className="text-sm leading-6" style={{ color: "#b3b7bf" }}>
            {insights.summary}
          </p>
        </div>

        <div className="space-y-3">
          {insights.recommendations.map((item, index) => (
            <div
              key={`${item.title}-${index}`}
              className="rounded-xl p-4 space-y-2"
              style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.07)",
              }}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-[#e7e8eb]">
                  {item.title}
                </p>
                {item.impactedIngredients.length > 0 && (
                  <span
                    className="text-[10px] px-2 py-1 rounded-full"
                    style={{
                      color: "#9ac8ff",
                      background: "rgba(77,101,255,0.12)",
                      border: "1px solid rgba(77,101,255,0.2)",
                    }}
                  >
                    {item.impactedIngredients.join(", ")}
                  </span>
                )}
              </div>
              <p className="text-sm leading-6 text-[#e7e8eb]">
                {item.recommendation}
              </p>
              <p className="text-xs leading-5" style={{ color: "#8b8d96" }}>
                {item.rationale}
              </p>
              <button
                onClick={() => setCoaTitle(item.title)}
                className="flex items-center gap-1.5 text-[10px] font-medium px-2.5 py-1 rounded-lg transition-colors"
                style={{ color: '#9ac8ff', background: 'rgba(77,101,255,0.08)', border: '1px solid rgba(77,101,255,0.18)' }}
              >
                <span>📄</span> View CoA
              </button>
            </div>
          ))}
        </div>
      </div>

      <div
        className="rounded-2xl p-5 space-y-4"
        style={{
          background: "#0f1014",
          border: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        <div className="space-y-1">
          <p
            className="text-[10px] uppercase tracking-[0.24em]"
            style={{ color: "#8b8d96" }}
          >
            Analyzed Data
          </p>
          <p className="text-sm font-medium text-[#e7e8eb]">
            Procurement signals surfaced from the extracted label.
          </p>
        </div>

        <div className="space-y-2">
          {insights.signals.map((signal, index) => (
            <div
              key={`${signal}-${index}`}
              className="flex items-start gap-3 rounded-xl px-3 py-2.5"
              style={{
                background: "rgba(255,255,255,0.02)",
                border: "1px solid rgba(255,255,255,0.05)",
              }}
            >
              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#4d65ff]" />
              <p className="text-sm leading-6" style={{ color: "#c8cacd" }}>
                {signal}
              </p>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  </>);
}

export default function Home() {
  const [tab, setTab] = useState<"analyze" | "settings">("analyze");
  const [weights, setWeights] = useState<WeightConfig>(DEFAULT_WEIGHTS);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [units, setUnits] = useState<Record<string, number>>({});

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
    result?.matches.filter((m) => m.matchedProductId !== null).length ?? 0;
  const subsCount =
    result?.matches.reduce((s, m) => s + m.substitutes.length, 0) ?? 0;

  return (
    <main
      className="min-h-screen relative overflow-x-hidden"
      style={{ background: "#0d0e11", color: "#e7e8eb" }}
    >
      {/* Background radial glow */}
      <div
        className="fixed pointer-events-none"
        style={{
          top: "-10%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 700,
          height: 400,
          background:
            "radial-gradient(ellipse at center, rgba(77,101,255,0.12) 0%, transparent 70%)",
          filter: "blur(40px)",
        }}
      />

      <div className="relative max-w-2xl mx-auto px-4 py-14 space-y-10">
        {/* ── Header ── */}
        <motion.div
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="space-y-2"
        >
          <div className="flex items-center gap-3">
            {/* Spherecast logo */}
            <img
              src="/spherecast-icon.svg"
              alt="Spherecast"
              className="w-8 h-8 rounded-full shrink-0"
              style={{ filter: "drop-shadow(0 0 10px rgba(77,101,255,0.5))" }}
            />
            <h1
              className="text-2xl font-semibold tracking-tight"
              style={{ letterSpacing: "-0.02em" }}
            >
              ProcuraIQ
            </h1>
          </div>
          <p className="text-sm ml-11" style={{ color: "#8b8d96" }}>
            AI-powered raw material sourcing intelligence by Spherecast
          </p>
          {/* Tab nav */}
          <div className="ml-11 mt-3 flex gap-1">
            {(["analyze", "settings"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className="px-3 py-1 rounded-lg text-xs font-medium capitalize transition-all duration-150"
                style={{
                  background:
                    tab === t ? "rgba(77,101,255,0.15)" : "transparent",
                  color: tab === t ? "#4d65ff" : "#8b8d96",
                  border: `1px solid ${tab === t ? "rgba(77,101,255,0.3)" : "transparent"}`,
                }}
              >
                {t === "settings" ? "Score Weights" : "Analyze"}
              </button>
            ))}
          </div>
        </motion.div>

        {/* ── Settings tab ── */}
        {tab === "settings" && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="rounded-2xl p-5 space-y-1"
            style={{
              background: "#0f1014",
              border: "1px solid rgba(255,255,255,0.07)",
            }}
          >
            <p
              className="text-[11px] uppercase tracking-widest mb-3"
              style={{ color: "#8b8d96" }}
            >
              Match Score Weights
            </p>
            <WeightToggle
              label="Spherecast Quality"
              value={weights.quality}
              onChange={(v) => setWeights((w) => ({ ...w, quality: v }))}
            />
            <WeightToggle
              label="Sustainability Score"
              value={weights.sustainability}
              onChange={(v) => setWeights((w) => ({ ...w, sustainability: v }))}
            />
            <WeightToggle
              label="Distance"
              value={weights.distance}
              onChange={(v) => setWeights((w) => ({ ...w, distance: v }))}
            />
            <WeightToggle
              label="Location Zone"
              value={weights.location}
              onChange={(v) => setWeights((w) => ({ ...w, location: v }))}
            />
            <p className="text-[10px] pt-2" style={{ color: "#8b8d96" }}>
              Weights are applied on next analysis run.
            </p>
          </motion.div>
        )}

        {/* ── Upload + Preview ── */}
        {tab === "analyze" && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className={`grid gap-3 ${preview ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}
          >
            {/* Drop zone */}
            <div
              {...getRootProps()}
              className="relative rounded-2xl p-8 text-center cursor-pointer transition-all duration-300 select-none"
              style={{
                border: isDragActive
                  ? "1.5px solid rgba(77,101,255,0.7)"
                  : "1.5px dashed rgba(255,255,255,0.1)",
                background: isDragActive
                  ? "rgba(77,101,255,0.08)"
                  : "rgba(255,255,255,0.01)",
                boxShadow: isDragActive
                  ? "0 0 40px rgba(77,101,255,0.15), inset 0 0 20px rgba(77,101,255,0.05)"
                  : "none",
              }}
              onMouseEnter={(e) => {
                if (!isDragActive)
                  (e.currentTarget as HTMLElement).style.borderColor =
                    "rgba(77,101,255,0.35)";
              }}
              onMouseLeave={(e) => {
                if (!isDragActive)
                  (e.currentTarget as HTMLElement).style.borderColor =
                    "rgba(255,255,255,0.1)";
              }}
            >
              <input {...getInputProps()} />
              <motion.div
                animate={{ y: isDragActive ? -4 : 0 }}
                transition={{ duration: 0.2 }}
                className="space-y-3"
              >
                <div
                  className="mx-auto w-10 h-10 rounded-xl flex items-center justify-center text-lg"
                  style={{
                    background: "rgba(77,101,255,0.15)",
                    border: "1px solid rgba(77,101,255,0.25)",
                  }}
                >
                  ↑
                </div>
                <div className="space-y-1">
                  <p
                    className="text-sm font-medium"
                    style={{ color: "#e7e8eb" }}
                  >
                    {isDragActive ? "Drop it here" : "Drop a product label"}
                  </p>
                  <p className="text-xs" style={{ color: "#8b8d96" }}>
                    JPEG · PNG · WebP
                  </p>
                </div>
              </motion.div>
            </div>

            {/* Preview */}
            <AnimatePresence>
              {preview && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.25 }}
                  className="relative rounded-2xl overflow-hidden"
                  style={{ border: "1px solid rgba(255,255,255,0.08)" }}
                >
                  <img
                    src={preview}
                    alt="Preview"
                    className="w-full h-full object-contain"
                    style={{
                      maxHeight: 200,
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
            {/* ── Analyze button ── */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.15 }}
            >
              <button
                onClick={analyze}
                disabled={!preview || loading}
                className="relative w-full py-3 px-6 rounded-xl text-sm font-medium text-white overflow-hidden transition-all duration-300 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background:
                    "linear-gradient(135deg, #4d65ff 0%, #3a50d9 100%)",
                  boxShadow:
                    preview && !loading
                      ? "0 0 0 1px rgba(77,101,255,0.4), 0 8px 32px rgba(77,101,255,0.25)"
                      : "none",
                }}
                onMouseEnter={(e) => {
                  if (preview && !loading)
                    (e.currentTarget as HTMLElement).style.boxShadow =
                      "0 0 0 1px rgba(77,101,255,0.6), 0 8px 40px rgba(77,101,255,0.35)";
                }}
                onMouseLeave={(e) => {
                  if (preview && !loading)
                    (e.currentTarget as HTMLElement).style.boxShadow =
                      "0 0 0 1px rgba(77,101,255,0.4), 0 8px 32px rgba(77,101,255,0.25)";
                }}
              >
                {/* Shimmer on hover */}
                <span
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      "linear-gradient(105deg, transparent 40%, rgba(255,255,255,0.12) 50%, transparent 60%)",
                    backgroundSize: "200% 100%",
                    animation: loading
                      ? "shimmer 1.5s linear infinite"
                      : "none",
                  }}
                />
                <span className="relative flex items-center justify-center gap-2">
                  {loading ? (
                    <>
                      <span
                        className="w-3.5 h-3.5 rounded-full border-2"
                        style={{
                          borderColor: "rgba(255,255,255,0.3)",
                          borderTopColor: "white",
                          animation: "spin 0.8s linear infinite",
                          display: "inline-block",
                        }}
                      />
                      Analyzing…
                    </>
                  ) : (
                    <>
                      Extract Ingredients & Find Substitutes
                      <span style={{ opacity: 0.7 }}>→</span>
                    </>
                  )}
                </span>
              </button>
            </motion.div>

            {/* ── Error ── */}
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="rounded-xl px-4 py-3 text-sm"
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

            {/* ── Results ── */}
            <AnimatePresence>
              {result && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-5"
                >
                  {/* Stats row */}
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35 }}
                    className="flex flex-wrap gap-2"
                  >
                    {[
                      {
                        value: result.ingredients.length,
                        label: "ingredients",
                      },
                      { value: matchedCount, label: "matched in DB" },
                      { value: subsCount, label: "substitutes" },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="flex items-baseline gap-1.5 px-3 py-1.5 rounded-lg text-xs"
                        style={{
                          background: "rgba(255,255,255,0.03)",
                          border: "1px solid rgba(255,255,255,0.07)",
                        }}
                      >
                        <span
                          className="font-semibold font-mono text-sm"
                          style={{ color: "#4d65ff" }}
                        >
                          {s.value}
                        </span>
                        <span style={{ color: "#8b8d96" }}>{s.label}</span>
                      </div>
                    ))}
                  </motion.div>

                  {/* Divider label */}
                  <div className="flex items-center gap-3">
                    <div
                      className="flex-1 h-px"
                      style={{ background: "rgba(255,255,255,0.06)" }}
                    />
                    <span
                      className="text-[10px] uppercase tracking-widest"
                      style={{ color: "#8b8d96" }}
                    >
                      Ingredients
                    </span>
                    <div
                      className="flex-1 h-px"
                      style={{ background: "rgba(255,255,255,0.06)" }}
                    />
                  </div>

                  {/* Cards */}
                  <div className="space-y-2">
                    {result.matches.map((match, i) => (
                      <IngredientCard
                        key={match.ingredient + i}
                        match={match}
                        index={i}
                        units={units[match.ingredient] ?? 0}
                        onUnitsChange={v => setUnits(u => ({ ...u, [match.ingredient]: v }))}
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
