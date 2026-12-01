// Catálogo de provedores conhecidos — alimenta o select da UI e serve de
// padrão para baseUrl/modelo quando o usuário não informa valores próprios.

import type { ProviderKind } from './types';

export interface ProviderPreset {
  /** Identificador estável (salvo em AiSetting.preset e usado pela UI). */
  id: string;
  label: string;
  kind: ProviderKind;
  baseUrl?: string;
  model?: string;
  /** Provedores locais (Ollama/LM Studio) rodam sem chave. */
  keyOptional?: boolean;
  /** Texto de apoio exibido no formulário de configuração. */
  hint?: string;
}

export const AI_PRESETS: ProviderPreset[] = [
  {
    id: 'sandbox',
    label: 'Incluída do ambiente (Z.ai)',
    kind: 'zai',
    hint: 'Zero configuração — a IA que já vem no ambiente de execução.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    kind: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hint: 'Chave em platform.openai.com/api-keys.',
  },
  {
    id: 'zai-api',
    label: 'Z.ai (GLM)',
    kind: 'openai_compatible',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    model: 'glm-4.6',
    hint: 'API pública da Z.ai no formato OpenAI.',
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5',
    hint: 'Chave em console.anthropic.com.',
  },
  {
    id: 'gemini',
    label: 'Google (Gemini)',
    kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    hint: 'Chave em aistudio.google.com/apikey.',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    kind: 'openai_compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    id: 'groq',
    label: 'Groq',
    kind: 'openai_compatible',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    kind: 'openai_compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    hint: 'Roteia centenas de modelos — informe "org/modelo".',
  },
  {
    id: 'ollama',
    label: 'Ollama (local)',
    kind: 'openai_compatible',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.1',
    keyOptional: true,
    hint: 'Roda 100% na sua máquina — rode `ollama serve` e informe o modelo instalado.',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio (local)',
    kind: 'openai_compatible',
    baseUrl: 'http://localhost:1234/v1',
    keyOptional: true,
    hint: 'Suba o servidor local do LM Studio e informe o modelo carregado.',
  },
];

export function findPreset(id: string): ProviderPreset | undefined {
  return AI_PRESETS.find((p) => p.id === id);
}
