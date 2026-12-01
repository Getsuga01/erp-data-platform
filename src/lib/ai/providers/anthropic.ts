// Adaptador para a Messages API da Anthropic (Claude).
// Formato: system separado das mensagens; max_tokens obrigatório.

import type { ChatMessage, CompleteOptions, LlmProvider } from '../types';

const TIMEOUT_MS = 120_000;
const ANTHROPIC_VERSION = '2023-06-01';

export interface AnthropicConfig {
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export class AnthropicProvider implements LlmProvider {
  readonly kind = 'anthropic' as const;
  readonly label: string;

  constructor(private cfg: AnthropicConfig) {
    this.label = cfg.label;
  }

  async complete(messages: ChatMessage[], opts?: CompleteOptions): Promise<string> {
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const chat = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    const url = `${this.cfg.baseUrl.replace(/\/+$/, '')}/v1/messages`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.cfg.apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model: this.cfg.model,
          max_tokens: opts?.maxTokens ?? 2048,
          ...(system ? { system } : {}),
          messages: chat,
          ...(opts?.temperature !== undefined ? { temperature: opts.temperature } : {}),
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}${body ? ` — ${body.slice(0, 300)}` : ''}`);
      }
      const json = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = (json.content ?? [])
        .filter((b) => b.type === 'text' && b.text)
        .map((b) => b.text as string)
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
