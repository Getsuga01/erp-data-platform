import { z } from 'zod';

import { AI_PRESETS, describeLlm, findPreset } from '@/lib/ai';
import { db } from '@/lib/db';
import { fail, handleRouteError, ok, validateBody } from '@/lib/api-helpers';

export const dynamic = 'force-dynamic';

// ─────────────────────────────────────────────────────────────────────────────
// GET  /api/ai/config — provedor de IA ativo + catálogo de presets.
// POST /api/ai/config — salva a configuração escolhida na UI (linha única).
// DELETE /api/ai/config — volta para a IA incluída do ambiente (fallback).
// A apiKey é salva no servidor e nunca retornada — apenas máscara.
// ─────────────────────────────────────────────────────────────────────────────

const bodySchema = z.object({
  preset: z.string().trim().min(1, 'Escolha um provedor'),
  apiKey: z.string().trim().optional(),
  baseUrl: z.string().trim().optional(),
  model: z.string().trim().optional(),
});

export async function GET() {
  try {
    const status = await describeLlm();
    return ok({
      status,
      presets: AI_PRESETS.map((p) => ({
        id: p.id,
        label: p.label,
        kind: p.kind,
        baseUrl: p.baseUrl ?? null,
        model: p.model ?? null,
        keyOptional: p.keyOptional ?? false,
        hint: p.hint ?? null,
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  try {
    const body = await validateBody(req, bodySchema);
    const preset = findPreset(body.preset);
    if (!preset) return fail('Provedor desconhecido.', 400);

    if (preset.kind === 'zai') {
      // Sandbox: remove qualquer config custom e volta ao fallback.
      await db.aiSetting.deleteMany({});
      return ok(await describeLlm());
    }

    const apiKey = body.apiKey?.trim() || undefined;
    if (!apiKey && !preset.keyOptional) {
      return fail(`Informe a API key para ${preset.label}.`, 400);
    }
    const baseUrl = body.baseUrl?.trim() || preset.baseUrl;
    const model = body.model?.trim() || preset.model;
    if (preset.kind === 'openai_compatible' && (!baseUrl || !model)) {
      return fail('Para provedores OpenAI-compatible, informe base URL e modelo.', 400);
    }

    await db.aiSetting.upsert({
      where: { singleton: true },
      create: {
        singleton: true,
        preset: preset.id,
        kind: preset.kind,
        apiKey: apiKey ?? null,
        baseUrl: baseUrl ?? null,
        model: model ?? null,
      },
      update: {
        preset: preset.id,
        kind: preset.kind,
        apiKey: apiKey ?? null, // salvar sem a chave substitui a antiga (intencional)
        baseUrl: baseUrl ?? null,
        model: model ?? null,
      },
    });
    return ok(await describeLlm());
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE() {
  try {
    await db.aiSetting.deleteMany({});
    return ok(await describeLlm());
  } catch (error) {
    return handleRouteError(error);
  }
}
