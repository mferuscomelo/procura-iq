'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AnalyzeResult } from '@/lib/types';
import { buildChatContext, getSuggestedPrompts } from '@/lib/context-builder';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

function formatMessage(text: string) {
  // Convert **bold** to styled spans and newlines to <br>
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span key={i}>
        {parts.map((part, j) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={j} style={{ color: '#e7e8eb', fontWeight: 600 }}>
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={j}>{part}</span>
          )
        )}
        {i < lines.length - 1 && <br />}
      </span>
    );
  });
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-1 px-3 py-2">
      {[0, 1, 2].map(i => (
        <motion.div
          key={i}
          className="w-1.5 h-1.5 rounded-full"
          style={{ background: '#4d65ff' }}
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
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<any>(null);

  const context = buildChatContext(result);
  const suggestedPrompts = getSuggestedPrompts(context);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([{
        id: 'welcome',
        role: 'assistant',
        content: context.hasData
          ? `I've analyzed your product. I found **${context.summary.totalIngredients} ingredients**, matched **${context.summary.matchedIngredients}** to our database, and identified **${context.summary.totalSubstitutes} potential substitutes**. What would you like to optimize?`
          : "Upload a product label image to get started. Once analyzed, I can help you find cheaper alternatives, optimize suppliers, and identify substitution opportunities.",
      }]);
    }
  }, [open]);

  // Reset messages when new result comes in
  useEffect(() => {
    if (result) {
      setMessages([{
        id: 'welcome',
        role: 'assistant',
        content: `I've analyzed your product. I found **${context.summary.totalIngredients} ingredients**, matched **${context.summary.matchedIngredients}** to our database, and identified **${context.summary.totalSubstitutes} potential substitutes**. What would you like to optimize?`,
      }]);
    }
  }, [result]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || loading) return;
    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: text.trim() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const history = messages
        .filter(m => m.id !== 'welcome')
        .map(m => ({ role: m.role, content: m.content }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text.trim(), context, history }),
      });
      const data = await res.json();
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'assistant',
        content: data.reply ?? data.error ?? 'Something went wrong.',
      }]);
    } catch {
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'assistant',
        content: 'Connection error. Please try again.',
      }]);
    } finally {
      setLoading(false);
    }
  }, [messages, context, loading]);

  function startVoice() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'en-US';
    rec.onresult = (e: any) => {
      const transcript = e.results[0][0].transcript;
      setInput(transcript);
      setListening(false);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  }

  return (
    <>
      {/* Chat window */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 16 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="fixed bottom-24 right-4 z-50 flex flex-col"
            style={{
              width: 380,
              height: 540,
              background: '#0f1014',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 20,
              boxShadow: '0 24px 80px rgba(0,0,0,0.6), 0 0 0 1px rgba(77,101,255,0.1)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between px-4 py-3 shrink-0"
              style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}
            >
              <div className="flex items-center gap-2.5">
                <img
                  src="/spherecast-icon.svg"
                  alt="Spherecast"
                  className="w-7 h-7 rounded-full shrink-0"
                  style={{ filter: 'drop-shadow(0 0 6px rgba(77,101,255,0.5))' }}
                />
                <div>
                  <p className="text-sm font-semibold" style={{ color: '#e7e8eb', lineHeight: 1.2 }}>Agnes</p>
                  <p className="text-[10px]" style={{ color: '#8b8d96' }}>Supply Chain Copilot</p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="w-7 h-7 flex items-center justify-center rounded-lg transition-colors"
                style={{ color: '#8b8d96' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.06)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                &#x2715;
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3" style={{ minHeight: 0 }}>
              {messages.map(msg => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className="max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed"
                    style={
                      msg.role === 'user'
                        ? { background: '#4d65ff', color: '#fff', borderBottomRightRadius: 6 }
                        : { background: 'rgba(255,255,255,0.04)', color: '#c8cacd', border: '1px solid rgba(255,255,255,0.07)', borderBottomLeftRadius: 6 }
                    }
                  >
                    {msg.role === 'assistant' ? formatMessage(msg.content) : msg.content}
                  </div>
                </motion.div>
              ))}
              {loading && (
                <div className="flex justify-start">
                  <div
                    className="rounded-2xl"
                    style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', borderBottomLeftRadius: 6 }}
                  >
                    <TypingIndicator />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Suggested prompts */}
            <div
              className="px-3 py-2 flex gap-1.5 overflow-x-auto shrink-0 no-scrollbar"
              style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}
            >
              {suggestedPrompts.map(prompt => (
                <button
                  key={prompt}
                  onClick={() => sendMessage(prompt)}
                  disabled={loading}
                  className="shrink-0 text-[10px] px-2.5 py-1.5 rounded-full transition-all disabled:opacity-40 whitespace-nowrap"
                  style={{
                    background: 'rgba(77,101,255,0.1)',
                    border: '1px solid rgba(77,101,255,0.25)',
                    color: '#9AC8FF',
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(77,101,255,0.2)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(77,101,255,0.1)'; }}
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Input area */}
            <div
              className="px-3 py-3 shrink-0"
              style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}
            >
              <div
                className="flex items-end gap-2 rounded-xl px-3 py-2"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
              >
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage(input);
                    }
                  }}
                  placeholder="Ask about suppliers, substitutes, cost..."
                  rows={1}
                  className="flex-1 bg-transparent text-xs resize-none outline-none"
                  style={{ color: '#e7e8eb', maxHeight: 80, lineHeight: 1.5 }}
                />
                {/* Mic button */}
                <button
                  onClick={startVoice}
                  className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg transition-colors text-sm"
                  style={{ color: listening ? '#4d65ff' : '#8b8d96' }}
                  title="Voice input"
                >
                  {listening ? '\u23F9' : '\uD83C\uDF99\uFE0F'}
                </button>
                {/* Send button */}
                <button
                  onClick={() => sendMessage(input)}
                  disabled={!input.trim() || loading}
                  className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg transition-all disabled:opacity-30"
                  style={{ background: '#4d65ff', color: '#fff', fontSize: 12 }}
                >
                  &#x2192;
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating button */}
      <motion.button
        onClick={() => setOpen(o => !o)}
        className="fixed bottom-4 right-4 z-50 w-14 h-14 rounded-full flex items-center justify-center overflow-hidden"
        style={{
          background: 'transparent',
          boxShadow: open
            ? '0 0 0 3px rgba(77,101,255,0.35), 0 8px 32px rgba(77,101,255,0.4)'
            : '0 0 0 1px rgba(255,255,255,0.1), 0 8px 24px rgba(0,0,0,0.4)',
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
              style={{ background: 'radial-gradient(circle at 35% 35%, #9AC8FF, #4d65ff 60%, #2a3eb1)' }}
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
