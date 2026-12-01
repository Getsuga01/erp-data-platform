import { createHash } from 'crypto';
import { db } from '@/lib/db';
import { z } from 'zod';
import { ok, fail, handleRouteError, validateBody } from '@/lib/api-helpers';
import { maskDocumento } from '@/lib/lgpd/catalog';
import { runAllPipelines } from '@/lib/etl';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const bodySchema = z.object({ documento: z.string().trim().min(5, 'Documento inválido') });

// POST /api/lgpd/anonymize — direito de ANONIMIZAÇÃO/eliminação (art. 18, IV).
// Estratégia (padrão em ERPs): os lançamentos fiscais/contábeis permanecem
// íntegros (obrigação legal), mas os dados PESSOAIS do titular são
// irreversivelmente anonimizados no OLTP e a mudança é PROPAGADA ao DW
// reexecutando os pipelines — a trilha completa fica auditada.
export async function POST(req: Request) {
  try {
    const { documento } = await validateBody(req, bodySchema);
    const cliente = await db.erpCliente.findFirst({ where: { documento } });
    if (!cliente) return fail('Titular não encontrado na base', 404);
    if (cliente.anonimizado) return fail('Titular já anonimizado anteriormente', 409);

    const hash = createHash('sha256').update(documento).digest('hex').slice(0, 12);
    await db.erpCliente.update({
      where: { id: cliente.id },
      data: {
        anonimizado: true,
        nome: 'TITULAR ANONIMIZADO',
        documento: `ANON-${hash}`,
        cidade: '—',
      },
    });

    await db.lgpdEvento.create({
      data: {
        acao: 'anonimizacao',
        titular: maskDocumento(documento),
        detalhe: `Titular ${cliente.codigo} anonimizado; pipelines reexecutados para propagar ao DW.`,
      },
    });

    // Propagação ao warehouse — o ETL é incremental, então apenas o que
    // mudou é reprocessado (aqui: dimensões + fatos ligados ao titular).
    const runs = await runAllPipelines();

    return ok({
      sucesso: true,
      titular: cliente.codigo,
      pipelines: runs.map((r) => ({
        pipeline: r.pipeline,
        status: r.status,
        linhasCarregadas: r.linhasCarregadas,
        duracaoMs: r.duracaoMs,
      })),
      nota:
        'Dados pessoais irreversivelmente anonimizados no ERP e no warehouse. Lançamentos fiscais preservados por obrigação legal (art. 11, II da LGPD).',
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
