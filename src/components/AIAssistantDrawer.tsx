import React, { useState } from 'react';
import { Send, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { Button } from './ui';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTIONS = [
  'What are the judging criteria and weights?',
  'When does the current round end?',
  'What are the rules on team size and open-source code?',
  'How do I join a virtual meeting room?',
];

export function AIAssistantDrawer({
  open,
  onClose,
  hackathonId,
}: {
  open: boolean;
  onClose: () => void;
  hackathonId?: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const send = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;
    setError('');
    setInput('');
    const nextHistory = [...messages, { role: 'user' as const, content: q }];
    setMessages(nextHistory);
    setLoading(true);
    try {
      const res = await apiRequest<{ answer: string }>('/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          question: q,
          hackathonId,
          history: messages,
        }),
      });
      setMessages([...nextHistory, { role: 'assistant', content: res.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md glass-panel-strong border-l flex flex-col">
      <div className="px-5 py-4 border-b glass-divider flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            Event Assistant
          </h3>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Grounded strictly in authorized event rules and schedules
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close assistant"
          className="p-1.5 rounded-xl text-[#475569] dark:text-[#94A3B8] hover:bg-white/50 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4 hs-scrollbar">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              Ask about deadlines, eligibility, judging criteria, round schedules, or submission instructions for your current organization workspace.
            </p>
            <div className="space-y-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void send(s)}
                  className="w-full text-left px-3.5 py-2.5 text-xs rounded-xl glass-subtle glass-card-hover text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'glass-btn-primary text-white'
                  : 'glass-subtle text-[#0F172A] dark:text-[#F1F5F9]'
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}

        {loading && (
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Checking event context...</p>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-[#F97373]/12 border border-[#F97373]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5] backdrop-blur-md">
            {error}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="p-4 border-t glass-divider flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about rules, deadlines, rounds..."
          className="flex-1 px-3.5 py-2 text-xs rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35"
        />
        <Button type="submit" variant="primary" size="sm" disabled={loading || !input.trim()}>
          <Send className="w-3.5 h-3.5" />
          Send
        </Button>
      </form>
    </div>
  );
}
