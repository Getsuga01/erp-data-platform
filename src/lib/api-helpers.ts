import { NextResponse } from 'next/server';
import { ZodError, type ZodType } from 'zod';

export class HttpError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function fail(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export async function parseJsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

export function zodMessage(error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Dados inválidos';
  if (issue.code === 'invalid_type') {
    return 'Dados inválidos: verifique os campos enviados.';
  }
  return issue.message || 'Dados inválidos';
}

export async function validateBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const raw = await parseJsonBody(req);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(zodMessage(parsed.error), 400);
  }
  return parsed.data;
}

export function handleRouteError(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return fail(error.message, error.status);
  }
  console.error('[api] erro inesperado:', error);
  return fail('Erro interno do servidor', 500);
}

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const YM_REGEX = /^\d{4}-\d{2}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
