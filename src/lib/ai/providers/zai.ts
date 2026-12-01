// Fallback do ambiente: usa a IA incluída no sandbox via z-ai-web-dev-sdk,
// sem nenhuma configuração. Mantém o comportamento histórico do copiloto.

import ZAI from 'z-ai-web-dev-sdk';

import type { ChatMessage, CompleteOptions, LlmProvider } from '../types';

export async function createZaiProvider(): Promise<LlmProvider> {
  const zai = await ZAI.create();
  return {
    label: 'Z.ai (incluída no ambiente)',
    kind: 'zai',
    async complete(messages: ChatMessage[], _opts?: CompleteOptions): Promise<string> {
      // O SDK do ambiente espera role 'assistant' para o prompt de sistema.
      const mapped = messages.map((m) => ({
        role: m.role === 'system' ? ('assistant' as const) : m.role,
        content: m.content,
      }));
      const completion = await zai.chat.completions.create({
        messages: mapped,
        thinking: { type: 'disabled' },
      });
      const text = completion.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error('provedor retornou resposta vazia');
      return text;
    },
  };
}
