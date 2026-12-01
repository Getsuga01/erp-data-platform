// Factory de IA plugável — resolução em cascata:
//   1) configuração salva no banco (AiSetting, via UI)
//   2) variáveis de ambiente LLM_PROVIDER/LLM_API_KEY/LLM_BASE_URL/LLM_MODEL
//   3) fallback: IA incluída no ambiente (Z.ai)
// Qualquer módulo que precise de LLM (copiloto hoje, agentes amanhã) resolve o
// provedor por aqui — trocar de IA não exige tocar em código de negócio.

import { db } from '@/lib/db';

import { AI_PRESETS, findPreset, type ProviderPreset } from './presets';
import { AnthropicProvider } from './providers/anthropic';
import { GeminiProvider } from './providers/gemini';
import { OpenAiCompatibleProvider } from './providers/openai-compatible';
import { createZaiProvider } from './providers/zai';
import type { LlmProvider, ProviderKind } from './types';

export { AI_PRESETS, findPreset };
export type { ProviderPreset, ProviderKind, LlmProvider };

export type LlmSource = 'banco' | 'env' | 'fallback';

export interface LlmResolution {
  provider: LlmProvider;
  /** De onde veio a configuração ativa. */
  source: LlmSource;
  /** Identificador do preset (ex.: openai, deepseek, anthropic, sandbox). */
  preset: string;
  model: string | null;
  baseUrl: string | null;
}

interface ProviderConfig {
  kind: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  presetId: string;
}

/** Monta o adaptador a partir de uma configuração qualquer (banco, env ou dry-run). */
export function buildProvider(cfg: ProviderConfig): LlmProvider | null {
  const preset = findPreset(cfg.presetId);
  if (cfg.kind === 'zai') return null; // resolve pelo fallback

  if (cfg.kind === 'openai_compatible') {
    const baseUrl = cfg.baseUrl?.trim() || preset?.baseUrl;
    const model = cfg.model?.trim() || preset?.model;
    if (!baseUrl || !model) {
      throw new Error('Provedor OpenAI-compatible exige baseUrl e model preenchidos.');
    }
    const local = preset?.keyOptional ?? baseUrl.includes('localhost');
    if (!cfg.apiKey?.trim() && !local) {
      throw new Error('Informe a API key do provedor (ou use um provedor local como Ollama).');
    }
    const hostLabel = labelForHost(baseUrl);
    return new OpenAiCompatibleProvider({
      label: `${preset?.label ?? hostLabel} · ${model}`,
      baseUrl,
      apiKey: cfg.apiKey?.trim() || undefined,
      model,
    });
  }

  if (cfg.kind === 'anthropic') {
    if (!cfg.apiKey?.trim()) throw new Error('Informe a API key da Anthropic.');
    const baseUrl = cfg.baseUrl?.trim() || preset?.baseUrl || 'https://api.anthropic.com';
    const model = cfg.model?.trim() || preset?.model || 'claude-sonnet-4-5';
    return new AnthropicProvider({
      label: `Anthropic · ${model}`,
      baseUrl,
      apiKey: cfg.apiKey.trim(),
      model,
    });
  }

  if (cfg.kind === 'gemini') {
    if (!cfg.apiKey?.trim()) throw new Error('Informe a API key do Google (Gemini).');
    const baseUrl =
      cfg.baseUrl?.trim() ||
      preset?.baseUrl ||
      'https://generativelanguage.googleapis.com/v1beta';
    const model = cfg.model?.trim() || preset?.model || 'gemini-2.5-flash';
    return new GeminiProvider({
      label: `Google · ${model}`,
      baseUrl,
      apiKey: cfg.apiKey.trim(),
      model,
    });
  }

  throw new Error(`Tipo de provedor desconhecido: ${cfg.kind}`);
}

function labelForHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

/** Validação de env sem instanciar nada (usada pela rota de status). */
function envConfig(): ProviderConfig | null {
  const kind = process.env.LLM_PROVIDER?.trim();
  if (!kind || kind === 'zai' || kind === 'sandbox') return null;
  return {
    kind,
    apiKey: process.env.LLM_API_KEY,
    baseUrl: process.env.LLM_BASE_URL,
    model: process.env.LLM_MODEL,
    presetId: process.env.LLM_PRESET?.trim() || (kind === 'anthropic' ? 'anthropic' : kind === 'gemini' ? 'gemini' : 'openai'),
  };
}

/** Resolve o provedor ativo de verdade (para uso nas rotas). */
export async function resolveLlm(): Promise<LlmResolution> {
  const saved = await db.aiSetting.findFirst();
  if (saved && saved.kind !== 'zai') {
    const provider = buildProvider({
      kind: saved.kind,
      apiKey: saved.apiKey ?? undefined,
      baseUrl: saved.baseUrl ?? undefined,
      model: saved.model ?? undefined,
      presetId: saved.preset,
    });
    if (provider) {
      return {
        provider,
        source: 'banco',
        preset: saved.preset,
        model: saved.model ?? findPreset(saved.preset)?.model ?? null,
        baseUrl: saved.baseUrl ?? null,
      };
    }
  }

  const env = envConfig();
  if (env) {
    const provider = buildProvider(env);
    if (provider) {
      return {
        provider,
        source: 'env',
        preset: env.presetId,
        model: env.model?.trim() || null,
        baseUrl: env.baseUrl?.trim() || null,
      };
    }
  }

  return {
    provider: await createZaiProvider(),
    source: 'fallback',
    preset: 'sandbox',
    model: null,
    baseUrl: null,
  };
}

/** Estado sem instanciar provedores (GET de configuração — sempre barato). */
export interface AiStatus {
  source: LlmSource;
  preset: string;
  label: string;
  kind: ProviderKind | 'zai';
  model: string | null;
  baseUrl: string | null;
  apiKeyMascarada: string | null;
  updatedAt: string | null;
}

export async function describeLlm(): Promise<AiStatus> {
  const saved = await db.aiSetting.findFirst();
  if (saved && saved.kind !== 'zai') {
    const preset = findPreset(saved.preset);
    return {
      source: 'banco',
      preset: saved.preset,
      label: preset?.label ?? saved.preset,
      kind: saved.kind as ProviderKind,
      model: saved.model ?? preset?.model ?? null,
      baseUrl: saved.baseUrl ?? preset?.baseUrl ?? null,
      apiKeyMascarada: maskKey(saved.apiKey),
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  const env = envConfig();
  if (env) {
    const preset = findPreset(env.presetId);
    return {
      source: 'env',
      preset: env.presetId,
      label: preset?.label ?? env.kind,
      kind: env.kind as ProviderKind,
      model: env.model?.trim() || preset?.model || null,
      baseUrl: env.baseUrl?.trim() || preset?.baseUrl || null,
      apiKeyMascarada: maskKey(env.apiKey),
      updatedAt: null,
    };
  }

  return {
    source: 'fallback',
    preset: 'sandbox',
    label: 'Z.ai (incluída no ambiente)',
    kind: 'zai',
    model: null,
    baseUrl: null,
    apiKeyMascarada: null,
    updatedAt: null,
  };
}

function maskKey(key?: string | null): string | null {
  if (!key) return null;
  const k = key.trim();
  if (k.length <= 8) return `${k.slice(0, 2)}••••`;
  return `${k.slice(0, 5)}••••${k.slice(-4)}`;
}
