// Adaptador para a GenerateContent API do Google (Gemini).
// Formato: systemInstruction separado; contents com role user|model.

import type { ChatMessage, CompleteOptions, LlmProvider } from '../types';

const TIMEOUT_MS = 120_000;

export interface GeminiConfig {
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export class GeminiProvider implements LlmProvider {
  readonly kind = 'gemini' as const;
  readonly label: string;

  constructor(private cfg: GeminiConfig) {
    this.label = cfg.label;
  }

  async complete(messages: ChatMessage[], opts?: CompleteOptions): Promise<string> {
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const url = `${this.cfg.baseUrl.replace(/\/+$/, '')}/models/${encodeURIComponent(this.cfg.model)}:generateContent?key=${encodeURIComponent(this.cfg.apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents,
          generationConfig: {
            ...(opts?.maxTokens !== undefined ? { maxOutputTokens: opts.maxTokens } : {}),
            ...(opts?.temperature !== undefined ? { temperature: opts.temperature } : {}),
          },
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}${body ? ` — ${body.slice(0, 300)}` : ''}`);
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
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
