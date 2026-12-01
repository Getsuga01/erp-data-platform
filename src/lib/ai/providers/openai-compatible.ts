// Adaptador para qualquer API no formato /chat/completions da OpenAI:
// OpenAI, GLM/Z.ai, DeepSeek, Groq, OpenRouter, Ollama, LM Studio, vLLM…

import type { ChatMessage, CompleteOptions, LlmProvider } from '../types';

const TIMEOUT_MS = 120_000;

export interface OpenAiCompatibleConfig {
  label: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
  /** Headers extras (ex.: HTTP-Referer/X-Title do OpenRouter). */
  extraHeaders?: Record<string, string>;
}

export class OpenAiCompatibleProvider implements LlmProvider {
  readonly kind = 'openai_compatible' as const;
  readonly label: string;

  constructor(private cfg: OpenAiCompatibleConfig) {
    this.label = cfg.label;
  }

  async complete(messages: ChatMessage[], opts?: CompleteOptions): Promise<string> {
    const url = `${this.cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(this.cfg.apiKey ? { Authorization: `Bearer ${this.cfg.apiKey}` } : {}),
          ...(this.cfg.extraHeaders ?? {}),
        },
        body: JSON.stringify({
          model: this.cfg.model,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          ...(opts?.temperature !== undefined ? { temperature: opts.temperature } : {}),
          ...(opts?.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}${body ? ` — ${body.slice(0, 300)}` : ''}`);
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const text = json.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error('provedor retornou resposta vazia');
      return text;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        throw new Error(`timeout após ${TIMEOUT_MS / 1000}s`);
      }
      throw e instanceof Error ? e : new Error(String(e));
    } finally {
      clearTimeout(timer);
    }
  }
}
