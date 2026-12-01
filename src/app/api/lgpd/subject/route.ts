import { db } from '@/lib/db';
import { ok, fail, handleRouteError } from '@/lib/api-helpers';
import { maskDocumento } from '@/lib/lgpd/catalog';

export const dynamic = 'force-dynamic';

// GET /api/lgpd/subject?documento=... — direito de ACESSO do titular (art. 18).
// Agrega tudo o que o sistema trata sobre o titular (dados cadastrais,
// pedidos, títulos) em um único relatório exportável.
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const documento = (url.searchParams.get('documento') ?? '').trim();
    if (!documento) return fail('Informe o parâmetro ?documento=', 400);

    const cliente = await db.erpCliente.findFirst({
      where: { documento },
      include: { vendedor: { include: { unidade: true } } },
    });
    if (!cliente) return fail('Titular não encontrado na base', 404);

    const [pedidos, titulos] = await Promise.all([
      db.erpPedido.findMany({
        where: { clienteId: cliente.id },
        orderBy: { emissao: 'desc' },
        take: 200,
        include: { itens: true },
      }),
      db.erpTitulo.findMany({
        where: { clienteId: cliente.id },
        orderBy: { vencimento: 'desc' },
        take: 200,
      }),
    ]);

    const totalPedidos = pedidos.reduce((s, p) => s + p.itens.reduce((x, i) => x + i.valorTotal, 0), 0);
    const aberto = titulos.filter((t) => t.valorPago < t.valor).reduce((s, t) => s + (t.valor - t.valorPago), 0);

    await db.lgpdEvento.create({
      data: {
        acao: 'acesso',
        titular: maskDocumento(documento),
        detalhe: `Relatório de acesso exportado: ${pedidos.length} pedidos, ${titulos.length} títulos.`,
      },
    });

    return ok({
      titular: {
        codigo: cliente.codigo,
        nome: cliente.nome,
        documento: cliente.anonimizado ? 'ANONIMIZADO' : maskDocumento(cliente.documento),
        segmento: cliente.segmento,
        cidade: cliente.cidade,
        uf: cliente.uf,
        vendedor: cliente.vendedor.nome,
        unidade: cliente.vendedor.unidade.nome,
        anonimizado: cliente.anonimizado,
        clienteDesde: cliente.criadoEm.toISOString(),
      },
      pedidos: pedidos.map((p) => ({
        numero: p.numero,
        status: p.status,
        emissao: p.emissao.toISOString().slice(0, 10),
        condicao: p.condicaoPagamento,
        valor: Math.round(p.itens.reduce((s, i) => s + i.valorTotal, 0) * 100) / 100,
        itens: p.itens.length,
      })),
      titulos: titulos.map((t) => ({
        numero: t.numero,
        vencimento: t.vencimento.toISOString().slice(0, 10),
        valor: t.valor,
        valorPago: t.valorPago,
        status: t.status,
      })),
      resumo: {
        pedidos: pedidos.length,
        totalHistorico: Math.round(totalPedidos * 100) / 100,
        titulos: titulos.length,
        saldoAberto: Math.round(aberto * 100) / 100,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
