"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AnalyzeResult } from "@/lib/types";
import { buildChatContext, getSuggestedPrompts } from "@/lib/context-builder";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
}

function formatMessage(text: string) {
  // Convert **bold** to styled spans and newlines to <br>
  const lines = text.split("\n");
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span key={i}>
        {parts.map((part, j) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={j} style={{ color: "#e7e8eb", fontWeight: 600 }}>
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={j}>{part}</span>
          ),
        )}
        {i < lines.length - 1 && <br />}
      </span>
    );
  });
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-1 px-1 py-1">
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          className="w-1.5 h-1.5 rounded-full"
          style={{ background: "#4d65ff" }}
          animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </div>
  );
}

export default function ChatBot({ result }: { result: AnalyzeResult | null }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceLoadingId, setVoiceLoadingId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const currentAudioUrlRef = useRef<string | null>(null);

  const context = buildChatContext(result);
  const suggestedPrompts = getSuggestedPrompts(context);

  const stopAudio = useCallback(() => {
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current = null;
    }
    if (currentAudioUrlRef.current) {
      URL.revokeObjectURL(currentAudioUrlRef.current);
      currentAudioUrlRef.current = null;
    }
    setVoiceLoadingId(null);
  }, []);

  const playAssistantVoice = useCallback(
    async (messageId: string, text: string) => {
      if (!text.trim()) return;
      stopAudio();
      setVoiceError(null);
      setVoiceLoadingId(messageId);

      try {
        const response = await fetch("/api/voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });

        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          throw new Error(data?.error ?? "Voice playback failed");
        }

        const audioBlob = await response.blob();
        const url = URL.createObjectURL(audioBlob);
        const audio = new Audio(url);
        currentAudioRef.current = audio;
        currentAudioUrlRef.current = url;
        audio.onended = () => stopAudio();
        audio.onerror = () => {
          stopAudio();
          setVoiceError("Agnes voice playback failed.");
        };
        await audio.play();
      } catch (error) {
        stopAudio();
        setVoiceError(
          error instanceof Error ? error.message : "Agnes voice playback failed.",
        );
      }
    },
    [stopAudio],
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          content: context.hasData
            ? `I've analyzed your product. I found **${context.summary.totalIngredients} ingredients**, matched **${context.summary.matchedIngredients}** to our database, and identified **${context.summary.totalSubstitutes} potential substitutes**. What would you like to optimize?`
            : "Upload a product label image to get started. Once analyzed, I can help you find cheaper alternatives, optimize suppliers, and identify substitution opportunities.",
        },
      ]);
    }
  }, [open]);

  // Reset messages when new result comes in
  useEffect(() => {
    if (result) {
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          content: `I've analyzed your product. I found **${context.summary.totalIngredients} ingredients**, matched **${context.summary.matchedIngredients}** to our database, and identified **${context.summary.totalSubstitutes} potential substitutes**. What would you like to optimize?`,
        },
      ]);
    }
  }, [result]);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || loading) return;
      const userMsg: Message = {
        id: Date.now().toString(),
        role: "user",
        content: text.trim(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setLoading(true);

      try {
        const history = messages
          .filter((m) => m.id !== "welcome")
          .map((m) => ({ role: m.role, content: m.content }));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text.trim(), context, history }),
        });
        const data = await res.json();
        const assistantMessage: Message = {
          id: Date.now().toString(),
          role: "assistant",
          content: data.reply ?? data.error ?? "Something went wrong.",
        };
        setMessages((prev) => [
          ...prev,
          assistantMessage,
        ]);
        if (voiceEnabled && assistantMessage.role === "assistant" && data.reply) {
          void playAssistantVoice(assistantMessage.id, assistantMessage.content);
        }
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now().toString(),
            role: "assistant",
            content: "Connection error. Please try again.",
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [messages, context, loading, playAssistantVoice, voiceEnabled],
  );

  return (
    <>
      {/* Chat window */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 16 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className="fixed bottom-24 right-4 z-[9998] flex flex-col"
            style={{
              width: "min(520px, calc(100vw - 2rem))",
              maxWidth: "calc(100vw - 2rem)",
              height: "min(760px, calc(100vh - 8rem))",
              maxHeight: "calc(100vh - 8rem)",
              background: "linear-gradient(180deg, #171d24 0%, #13181f 100%)",
              border: "1px solid rgba(255,255,255,0.07)",
              borderRadius: 28,
              boxShadow:
                "0 30px 90px rgba(0,0,0,0.58), 0 0 0 1px rgba(93,132,255,0.08)",
              overflow: "hidden",
            }}
          >
            <div
              className="h-14 shrink-0"
              style={{
                background:
                  "radial-gradient(55% 150% at 50% 0%, rgba(118,173,255,0.55) 0%, rgba(74,101,255,0.12) 36%, rgba(23,29,36,0) 82%)",
              }}
            />
            <div className="px-7 pb-5 -mt-1 shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <h2
                    className="text-[30px] font-normal tracking-tight"
                    style={{
                      color: "#dbe4f7",
                      letterSpacing: "-0.03em",
                      lineHeight: 1.05,
                    }}
                  >
                    Agnes
                  </h2>
                  <p className="text-sm" style={{ color: "#6f7a88" }}>
                    Procurement copilot
                  </p>
                </div>
                <button
                  onClick={() => setOpen(false)}
                  className="w-9 h-9 flex items-center justify-center rounded-full transition-colors"
                  style={{
                    color: "#7b8594",
                    background: "rgba(255,255,255,0.02)",
                    border: "1px solid rgba(255,255,255,0.05)",
                  }}
                >
                  &#x2715;
                </button>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <button
                  onClick={() => setVoiceEnabled((value) => !value)}
                  className="rounded-full px-3 py-1.5 text-[11px] transition-colors"
                  style={{
                    color: voiceEnabled ? "#dbe4f7" : "#7b8594",
                    background: voiceEnabled
                      ? "rgba(92,123,255,0.14)"
                      : "rgba(255,255,255,0.02)",
                    border: `1px solid ${voiceEnabled ? "rgba(92,123,255,0.26)" : "rgba(255,255,255,0.05)"}`,
                  }}
                >
                  {voiceEnabled ? "Voice on" : "Voice off"}
                </button>
                <span className="text-[11px]" style={{ color: "#6f7a88" }}>
                  ElevenLabs speech for Agnes
                </span>
              </div>
              {voiceError && (
                <p className="mt-3 text-[11px]" style={{ color: "#ef8686" }}>
                  {voiceError}
                </p>
              )}
            </div>

            <div
              className="flex-1 overflow-y-auto px-7 pb-5 space-y-6"
              style={{ minHeight: 0 }}
            >
              {messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`flex ${msg.role === "user" ? "justify-center" : "justify-start"}`}
                >
                  <div
                    className="w-full px-6 py-5 rounded-[28px] text-[13px] leading-[1.4]"
                    style={
                      msg.role === "user"
                        ? {
                            background: "#1d2430",
                            color: "#f1f4fb",
                            maxWidth: "92%",
                          }
                        : {
                            background: "rgba(27,33,43,0.94)",
                            color: "#e2e7f0",
                            border: "1px solid rgba(255,255,255,0.03)",
                            maxWidth: "92%",
                          }
                    }
                  >
                    {msg.role === "assistant"
                      ? formatMessage(msg.content)
                      : msg.content}
                    {msg.role === "assistant" && (
                      <div className="mt-4 flex justify-end">
                        <button
                          onClick={() => playAssistantVoice(msg.id, msg.content)}
                          className="rounded-full px-3 py-1.5 text-[11px] transition-colors"
                          style={{
                            color:
                              voiceLoadingId === msg.id ? "#dbe4f7" : "#7b8594",
                            background:
                              voiceLoadingId === msg.id
                                ? "rgba(92,123,255,0.14)"
                                : "rgba(255,255,255,0.02)",
                            border: `1px solid ${voiceLoadingId === msg.id ? "rgba(92,123,255,0.26)" : "rgba(255,255,255,0.05)"}`,
                          }}
                          disabled={voiceLoadingId !== null}
                        >
                          {voiceLoadingId === msg.id ? "Speaking..." : "Play voice"}
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}

              {loading && (
                <div className="space-y-4">
                  <p className="text-[13px]" style={{ color: "#7d8795" }}>
                    Running scenario analysis...
                  </p>
                  <div
                    className="w-full rounded-[28px] px-6 py-5"
                    style={{
                      background: "rgba(27,33,43,0.94)",
                      border: "1px solid rgba(255,255,255,0.03)",
                    }}
                  >
                    <TypingIndicator />
                  </div>
                </div>
              )}

              {!loading &&
                suggestedPrompts.length > 0 &&
                messages.length <= 1 && (
                  <div className="space-y-3">
                    {suggestedPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        onClick={() => sendMessage(prompt)}
                        disabled={loading}
                        className="w-full text-left rounded-[22px] px-6 py-4 text-[13px] transition-all disabled:opacity-40"
                        style={{
                          background: "rgba(27,33,43,0.94)",
                          color: "#e2e7f0",
                          border: "1px solid rgba(255,255,255,0.03)",
                        }}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

              <div ref={messagesEndRef} />
            </div>

            <div className="px-5 pb-5 shrink-0">
              <div
                className="flex items-end gap-3 rounded-[22px] px-5 py-4"
                style={{
                  background: "rgba(20,25,33,0.88)",
                  border: "1px solid rgba(92,108,133,0.45)",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.03)",
                }}
              >
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage(input);
                    }
                  }}
                  placeholder="Ask Agnes about substitutes, suppliers, or sourcing risk..."
                  rows={1}
                  className="flex-1 bg-transparent text-sm resize-none outline-none"
                  style={{ color: "#edf2ff", maxHeight: 100, lineHeight: 1.55 }}
                />
                <button
                  onClick={() => sendMessage(input)}
                  disabled={!input.trim() || loading}
                  className="shrink-0 w-11 h-11 flex items-center justify-center rounded-full transition-all disabled:opacity-30"
                  style={{
                    color: "#e4ebff",
                    background: "rgba(255,255,255,0.02)",
                    border: "1px solid rgba(255,255,255,0.05)",
                    fontSize: 18,
                  }}
                >
                  &#x27A4;
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating button */}
      <motion.button
        onClick={() => setOpen((o) => !o)}
        className="fixed bottom-6 right-6 z-[9999] w-14 h-14 rounded-full flex items-center justify-center overflow-hidden"
        style={{
          background: "radial-gradient(circle at 35% 35%, #9AC8FF, #4d65ff 60%, #2a3eb1)",
          boxShadow: open
            ? "0 0 0 3px rgba(77,101,255,0.35), 0 8px 32px rgba(77,101,255,0.4)"
            : "0 4px 24px rgba(77,101,255,0.5), 0 0 0 1px rgba(77,101,255,0.3)",
        }}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.95 }}
      >
        <AnimatePresence mode="wait">
          {open ? (
            <motion.div
              key="close"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.15 }}
              className="w-14 h-14 rounded-full flex items-center justify-center"
              style={{
                background:
                  "radial-gradient(circle at 35% 35%, #9AC8FF, #4d65ff 60%, #2a3eb1)",
              }}
            >
              <span className="text-white text-lg">&#x2715;</span>
            </motion.div>
          ) : (
            <motion.img
              key="open"
              src="/spherecast-icon.svg"
              alt="Agnes"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.15 }}
              className="w-14 h-14 rounded-full"
            />
          )}
        </AnimatePresence>
      </motion.button>
    </>
  );
}
