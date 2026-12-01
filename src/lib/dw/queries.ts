import { db } from '@/lib/db';

// ─────────────────────────────────────────────────────────────────────────────
// Camada semântica — consultas analíticas sobre o data warehouse.
// Todo dashboard/relatório consome exclusivamente o DW (fatos + dimensões),
// nunca o OLTP: é o padrão que protege o ERP de queries pesadas.
// ─────────────────────────────────────────────────────────────────────────────

export interface Kpis {
  mesAno: string;
  mesParcial: boolean;
  receitaMes: number;
  receitaMesAnterior: number;
  deltaReceitaPct: number | null;
  pedidosMes: number;
  ticketMedio: number;
  margemPct: number;
  aReceber: number;
  aReceberEmAtraso: number;
  titulosEmAtraso: number;
  dso: number | null;
}

export interface SerieMensal { mesAno: string; receita: number; margem: number; margemPct: number }

function mesAno(offset: number): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export async function getKpis(): Promise<Kpis> {
  // Na virada de mês (menos de 5 dias corridos), o mês corrente está parcial
  // e distorce comparações — os KPIs usam o último mês FECHADO como referência.
  const diaDoMes = new Date().getDate();
  const parcial = diaDoMes < 5;
  const mes = parcial ? mesAno(-1) : mesAno(0);
  const mesAnt = parcial ? mesAno(-2) : mesAno(-1);

  const receitaRows = await db.$queryRaw<Array<{ mesAno: string; receita: number; margem: number }>>`
    SELECT t.mesAno, COALESCE(SUM(f.valorLiquido),0) AS receita, COALESCE(SUM(f.margem),0) AS margem
    FROM dim_tempo t LEFT JOIN fat_vendas f ON f.tempoId = t.id
    WHERE t.mesAno IN (${mes}, ${mesAnt}) GROUP BY t.mesAno`;

  const pedidosRow = await db.$queryRaw<Array<{ pedidos: number }>>`
    SELECT COUNT(DISTINCT f.pedidoNumero) AS pedidos
    FROM fat_vendas f JOIN dim_tempo t ON t.id = f.tempoId
    WHERE t.mesAno = ${mes}`;

  const finRows = await db.$queryRaw<Array<{ aberto: number; atrasado: number; qtdAtraso: number }>>`
    SELECT
      COALESCE(SUM(CASE WHEN status != 'pago' THEN valor - valorPago ELSE 0 END), 0) AS aberto,
      COALESCE(SUM(CASE WHEN status = 'atrasado' THEN valor - valorPago ELSE 0 END), 0) AS atrasado,
      COALESCE(SUM(CASE WHEN status = 'atrasado' THEN 1 ELSE 0 END), 0) AS qtdAtraso
    FROM fat_financeiro WHERE tipo = 'receber'`;

  // DSO (Days Sales Outstanding) — fórmula clássica:
  //   contas a receber em aberto ÷ receita média diária (janela 12 meses).
  const receita12mRow = await db.$queryRaw<Array<{ receita: number }>>`
    SELECT COALESCE(SUM(f.valorLiquido), 0) AS receita
    FROM fat_vendas f JOIN dim_tempo t ON t.id = f.tempoId
    WHERE t.mesAno >= ${mesAno(-11)}`;
  const receita12m = Number(receita12mRow[0]?.receita ?? 0);

  const receitaMes = receitaRows.find((r) => r.mesAno === mes)?.receita ?? 0;
  const receitaAnt = receitaRows.find((r) => r.mesAno === mesAnt)?.receita ?? 0;
  const margemMes = receitaRows.find((r) => r.mesAno === mes)?.margem ?? 0;
  const pedidosMes = Number(pedidosRow[0]?.pedidos ?? 0);
  const fin = finRows[0] ?? { aberto: 0, atrasado: 0, qtdAtraso: 0 };

  return {
    mesAno: mes,
    mesParcial: parcial,
    receitaMes,
    receitaMesAnterior: receitaAnt,
    deltaReceitaPct: receitaAnt > 0 ? Math.round(((receitaMes - receitaAnt) / receitaAnt) * 1000) / 10 : null,
    pedidosMes,
    ticketMedio: pedidosMes > 0 ? Math.round((receitaMes / pedidosMes) * 100) / 100 : 0,
    margemPct: receitaMes > 0 ? Math.round((margemMes / receitaMes) * 1000) / 10 : 0,
    aReceber: Number(fin.aberto),
    aReceberEmAtraso: Number(fin.atrasado),
    titulosEmAtraso: Number(fin.qtdAtraso),
    dso: receita12m > 0 ? Math.round((Number(fin.aberto) / (receita12m / 365)) * 10) / 10 : null,
  };
}

export async function getReceita12m(): Promise<SerieMensal[]> {
  const inicio = mesAno(-11);
  const rows = await db.$queryRaw<Array<{ mesAno: string; receita: number; margem: number }>>`
    SELECT t.mesAno, SUM(f.valorLiquido) AS receita, SUM(f.margem) AS margem
    FROM fat_vendas f JOIN dim_tempo t ON t.id = f.tempoId
    WHERE t.mesAno >= ${inicio}
    GROUP BY t.mesAno ORDER BY t.mesAno`;
  return rows.map((r) => ({
    mesAno: r.mesAno,
    receita: Math.round(r.receita * 100) / 100,
    margem: Math.round(r.margem * 100) / 100,
    margemPct: r.receita > 0 ? Math.round((r.margem / r.receita) * 1000) / 10 : 0,
  }));
}

export async function getReceitaPorUnidade(): Promise<Array<{ unidade: string; receita: number; margemPct: number }>> {
  const inicio = mesAno(-11);
  const rows = await db.$queryRaw<Array<{ unidade: string; receita: number; margem: number }>>`
    SELECT u.nome AS unidade, SUM(f.valorLiquido) AS receita, SUM(f.margem) AS margem
    FROM fat_vendas f JOIN dim_unidade u ON u.id = f.unidadeId JOIN dim_tempo t ON t.id = f.tempoId
    WHERE t.mesAno >= ${inicio}
    GROUP BY u.nome ORDER BY receita DESC`;
  return rows.map((r) => ({
    unidade: r.unidade,
    receita: Math.round(r.receita * 100) / 100,
    margemPct: r.receita > 0 ? Math.round((r.margem / r.receita) * 1000) / 10 : 0,
  }));
}

export async function getTopClientes(limit = 5): Promise<Array<{ cliente: string; segmento: string; receita: number }>> {
  const inicio = mesAno(-11);
  const rows = await db.$queryRaw<Array<{ cliente: string; segmento: string; receita: number }>>`
    SELECT c.nome AS cliente, c.segmento, SUM(f.valorLiquido) AS receita
    FROM fat_vendas f JOIN dim_cliente c ON c.id = f.clienteId JOIN dim_tempo t ON t.id = f.tempoId
    WHERE t.mesAno >= ${inicio}
    GROUP BY c.nome, c.segmento ORDER BY receita DESC LIMIT ${limit}`;
  return rows.map((r) => ({ ...r, receita: Math.round(r.receita * 100) / 100 }));
}

export async function getTopProdutos(limit = 5): Promise<Array<{ produto: string; categoria: string; quantidade: number; receita: number }>> {
  const inicio = mesAno(-11);
  const rows = await db.$queryRaw<Array<{ produto: string; categoria: string; quantidade: number; receita: number }>>`
    SELECT p.descricao AS produto, p.categoria, SUM(f.quantidade) AS quantidade, SUM(f.valorLiquido) AS receita
    FROM fat_vendas f JOIN dim_produto p ON p.id = f.produtoId JOIN dim_tempo t ON t.id = f.tempoId
    WHERE t.mesAno >= ${inicio}
    GROUP BY p.descricao, p.categoria ORDER BY receita DESC LIMIT ${limit}`;
  return rows.map((r) => ({ ...r, receita: Math.round(r.receita * 100) / 100, quantidade: Number(r.quantidade) }));
}

export async function getAgingRecebiveis(): Promise<Array<{ faixa: string; valor: number; titulos: number }>> {
  const rows = await db.$queryRaw<Array<{ faixa: string; valor: number; titulos: number }>>`
    SELECT
      CASE
        WHEN status = 'pago' THEN 'Liquidado'
        WHEN diasAtraso = 0 THEN 'A vencer'
        WHEN diasAtraso <= 30 THEN '1–30 dias'
        WHEN diasAtraso <= 60 THEN '31–60 dias'
        ELSE 'Acima de 60 dias'
      END AS faixa,
      SUM(valor - valorPago) AS valor,
      COUNT(*) AS titulos
    FROM fat_financeiro
    WHERE tipo = 'receber'
    GROUP BY faixa`;
  const ordem = ['A vencer', '1–30 dias', '31–60 dias', 'Acima de 60 dias', 'Liquidado'];
  return rows
    .filter((r) => r.faixa !== 'Liquidado')
    .map((r) => ({ faixa: r.faixa, valor: Math.round(r.valor * 100) / 100, titulos: Number(r.titulos) }))
    .sort((a, b) => ordem.indexOf(a.faixa) - ordem.indexOf(b.faixa));
}

export async function getProximosVencimentos(dias = 30): Promise<Array<{ titulo: string; cliente: string | null; vencimento: string; valor: number }>> {
  // Prisma/SQLite armazena DATETIME como epoch millis (INTEGER) — a janela é
  // calculada em ms e a formatação usa o modifier 'unixepoch' do SQLite.
  const agoraMs = Date.now();
  const limiteMs = agoraMs + dias * 86400000;
  const rows = await db.$queryRaw<Array<{ titulo: string; cliente: string | null; vencimento: string; valor: number }>>`
    SELECT f.titulo, c.nome AS cliente,
           date(f.vencimento / 1000, 'unixepoch') AS vencimento,
           (f.valor - f.valorPago) AS valor
    FROM fat_financeiro f LEFT JOIN dim_cliente c ON c.id = f.clienteId
    WHERE f.tipo = 'receber' AND f.status = 'aberto'
      AND f.vencimento BETWEEN ${agoraMs} AND ${limiteMs}
    ORDER BY f.vencimento ASC LIMIT 10`;
  return rows.map((r) => ({ ...r, valor: Math.round(r.valor * 100) / 100 }));
}

export async function getPipelinesHealth(): Promise<Array<{ nome: string; status: string; ultimaRun: { fim: string; status: string; linhasCarregadas: number; duracaoMs: number } | null }>> {
  const pipelines = await db.pipeline.findMany({ orderBy: { nome: 'asc' }, include: { runs: { orderBy: { inicio: 'desc' }, take: 1 } } });
  return pipelines.map((p) => ({
    nome: p.nome,
    status: p.ativo ? 'ativo' : 'inativo',
    ultimaRun: p.runs[0]
      ? {
          fim: (p.runs[0].fim ?? p.runs[0].inicio).toISOString(),
          status: p.runs[0].status,
          linhasCarregadas: p.runs[0].linhasCarregadas,
          duracaoMs: p.runs[0].duracaoMs ?? 0,
        }
      : null,
  }));
}

// Execução guardada de SQL analítico (usada pelo console do Warehouse,
// pelo Copiloto e pelo MCP server). Apenas SELECT/WITH, limite de linhas.
const FORBIDDEN = /\b(insert|update|delete|drop|alter|create|attach|detach|pragma|reindex|vacuum)\b/i;

export interface QueryResult {
  sql: string;
  colunas: string[];
  linhas: Record<string, unknown>[];
  ms: number;
  rowcount: number;
}

export async function runWarehouseQuery(sqlRaw: string, maxRows = 500): Promise<QueryResult> {
  const sql = sqlRaw.trim().replace(/;+\s*$/, '');
  if (!sql) throw new Error('SQL vazio');
  if (sql.includes(';')) throw new Error('Apenas um statement é permitido');
  if (!/^(select|with)\b/i.test(sql)) throw new Error('Apenas consultas SELECT são permitidas nesta camada');
  if (FORBIDDEN.test(sql)) throw new Error('Statement não permitido (somente leitura do warehouse)');

  const sqlLimited = /\blimit\b/i.test(sql) ? sql : `${sql} LIMIT ${maxRows}`;

  const t0 = Date.now();
  const rowsRaw = (await db.$queryRawUnsafe(sqlLimited)) as Record<string, unknown>[];
  const ms = Date.now() - t0;

  // SQLite retorna contadores como BigInt — normaliza para JSON-safe.
  const rows = rowsRaw.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = typeof v === 'bigint' ? Number(v) : v instanceof Date ? v.toISOString() : v;
    }
    return out;
  });

  const colunas = rows.length > 0 ? Object.keys(rows[0]) : [];
  const linhas = rows.slice(0, maxRows);

  return { sql: sqlLimited, colunas, linhas, ms, rowcount: rows.length };
}
