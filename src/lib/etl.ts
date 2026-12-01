import { db } from '@/lib/db';
import { extractPedidos, extractTitulos, type PedidoExtractDTO, type TituloExtractDTO } from '@/lib/erp/client';
import { runQualityChecks } from '@/lib/quality';

// ─────────────────────────────────────────────────────────────────────────────
// Motor de ETL — OLTP (ERP) → Data Warehouse (star schema).
//
// Características de produção implementadas aqui:
//  · Carga INCREMENTAL por watermark (updatedAt), como um ADF/Synapse pipeline;
//  · Orquestração com registro de execução (PipelineRun) e log por etapa
//    (extract → transform → load) com duração e contagem de linhas;
//  · Idempotência: reprocessar um lote substitui as linhas antigas do fato
//    (delete+insert por chave de negócio), nunca duplica;
//  · Dimensão de tempo materializada (evita funções de data no GROUP BY).
// ─────────────────────────────────────────────────────────────────────────────

export const PIPELINES = [
  {
    nome: 'dimensoes',
    descricao: 'Carga completa das dimensões (tempo, cliente, produto, unidade) a partir do ERP.',
    fonte: 'ERP · SA1/SB1/SM0 + calendário',
    alvo: 'dim_tempo, dim_cliente, dim_produto, dim_unidade',
    estrategia: 'full',
  },
  {
    nome: 'vendas',
    descricao: 'Carga incremental do fato de vendas (pedidos faturados), com margem e custo.',
    fonte: 'ERP · SC5/SC6 via REST (updatedAt > watermark)',
    alvo: 'fat_vendas',
    estrategia: 'incremental',
  },
  {
    nome: 'financeiro',
    descricao: 'Carga incremental do fato financeiro (contas a receber/pagar SE1/SE2) com aging.',
    fonte: 'ERP · SE1/SE2 via REST (updatedAt > watermark)',
    alvo: 'fat_financeiro',
    estrategia: 'incremental',
  },
] as const;

export type PipelineNome = (typeof PIPELINES)[number]['nome'];

export async function ensurePipelines(): Promise<void> {
  for (const p of PIPELINES) {
    await db.pipeline.upsert({
      where: { nome: p.nome },
      create: { nome: p.nome, descricao: p.descricao, fonte: p.fonte, alvo: p.alvo, estrategia: p.estrategia },
      update: { descricao: p.descricao, fonte: p.fonte, alvo: p.alvo, estrategia: p.estrategia },
    });
  }
}

interface StepReport {
  etapa: 'extract' | 'transform' | 'load' | 'quality';
  status: 'sucesso' | 'falha';
  duracaoMs: number;
  mensagem: string;
  contagem: number;
}

export interface RunResult {
  runId: string;
  pipeline: string;
  status: 'sucesso' | 'falha';
  duracaoMs: number;
  linhasExtraidas: number;
  linhasCarregadas: number;
  watermarkAntes: string | null;
  watermarkDepois: string | null;
  etapas: StepReport[];
  qualidade: { score: number; aprovadas: number; total: number; falhasErro: number } | null;
  erro?: string;
}

// Executa um pipeline ponta a ponta com auditoria completa.
export async function runPipeline(nome: string): Promise<RunResult> {
  await ensurePipelines();
  const pipeline = await db.pipeline.findUnique({ where: { nome } });
  if (!pipeline) throw new Error(`Pipeline desconhecido: ${nome}`);

  const run = await db.pipelineRun.create({
    data: { pipelineId: pipeline.id, status: 'executando', inicio: new Date(), watermarkAntes: pipeline.watermark },
  });

  const t0 = Date.now();
  const etapas: StepReport[] = [];
  const result: RunResult = {
    runId: run.id,
    pipeline: nome,
    status: 'sucesso',
    duracaoMs: 0,
    linhasExtraidas: 0,
    linhasCarregadas: 0,
    watermarkAntes: pipeline.watermark ? pipeline.watermark.toISOString() : null,
    watermarkDepois: pipeline.watermark ? pipeline.watermark.toISOString() : null,
    etapas,
    qualidade: null,
  };

  try {
    if (nome === 'dimensoes') {
      Object.assign(result, await runDimensoes(run.id, etapas));
    } else if (nome === 'vendas') {
      Object.assign(result, await runVendas(run.id, pipeline.watermark, etapas, result));
    } else if (nome === 'financeiro') {
      Object.assign(result, await runFinanceiro(run.id, pipeline.watermark, etapas, result));
    } else {
      throw new Error(`Pipeline sem implementação: ${nome}`);
    }

    // GATE DE QUALIDADE — valida a carga recém-concluída (data quality).
    // Regras de severidade "erro" falham a etapa (o run segue registrado como
    // sucesso; em produção a policy pode promover o gate a bloqueio).
    const tq = Date.now();
    const quality = await runQualityChecks(nome, run.id);
    const alertas = quality.total - quality.aprovadas - quality.falhasErro;
    const stepQuality: StepReport = {
      etapa: 'quality',
      status: quality.falhasErro === 0 ? 'sucesso' : 'falha',
      duracaoMs: Date.now() - tq,
      mensagem: `Score ${quality.score}/100 — ${quality.aprovadas}/${quality.total} regras aprovadas (${quality.falhasErro} erro(s), ${alertas} alerta(s)).`,
      contagem: quality.checks.filter((c) => !c.passed).length,
    };
    etapas.push(stepQuality);
    await logStep(run.id, stepQuality);
    result.qualidade = {
      score: quality.score,
      aprovadas: quality.aprovadas,
      total: quality.total,
      falhasErro: quality.falhasErro,
    };

    result.duracaoMs = Date.now() - t0;
    await db.pipelineRun.update({
      where: { id: run.id },
      data: {
        status: 'sucesso',
        fim: new Date(),
        duracaoMs: result.duracaoMs,
        linhasExtraidas: result.linhasExtraidas,
        linhasCarregadas: result.linhasCarregadas,
        watermarkDepois: result.watermarkDepois ? new Date(result.watermarkDepois) : null,
      },
    });
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    result.status = 'falha';
    result.erro = msg;
    result.duracaoMs = Date.now() - t0;
    await db.pipelineRun.update({
      where: { id: run.id },
      data: { status: 'falha', fim: new Date(), duracaoMs: result.duracaoMs, erro: msg },
    });
    return result;
  }
}

async function logStep(runId: string, report: StepReport): Promise<void> {
  await db.pipelineStep.create({
    data: {
      runId,
      etapa: report.etapa,
      status: report.status,
      inicio: new Date(Date.now() - report.duracaoMs),
      fim: new Date(),
      duracaoMs: report.duracaoMs,
      mensagem: report.mensagem,
      contagem: report.contagem,
    },
  });
}

// ── Pipeline 1 · Dimensões (full) ────────────────────────────────────────────

const MESES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

async function runDimensoes(runId: string, etapas: StepReport[]) {
  // EXTRACT
  let t = Date.now();
  const [unidades, clientesRaw, produtos] = await Promise.all([
    db.erpUnidade.findMany({ orderBy: { codigo: 'asc' } }),
    db.erpCliente.findMany({ include: { vendedor: { include: { unidade: true } } }, orderBy: { codigo: 'asc' } }),
    db.erpProduto.findMany({ orderBy: { codigo: 'asc' } }),
  ]);
  const oldest = await db.erpPedido.findFirst({ orderBy: { emissao: 'asc' } });
  const horizonEnd = new Date();
  horizonEnd.setDate(horizonEnd.getDate() + 150); // vencimentos futuros
  const start = oldest ? new Date(oldest.emissao.getFullYear(), oldest.emissao.getMonth(), 1) : new Date();
  const dias = Math.ceil((horizonEnd.getTime() - start.getTime()) / 86400000) + 1;
  const stepExtract: StepReport = {
    etapa: 'extract',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: `Fontes: SM0 (${unidades.length} filiais), SA1 (${clientesRaw.length} clientes), SB1 (${produtos.length} produtos), calendário ${dias} dias`,
    contagem: unidades.length + clientesRaw.length + produtos.length,
  };
  etapas.push(stepExtract);
  await logStep(runId, stepExtract);

  // TRANSFORM + LOAD — dimensão tempo
  t = Date.now();
  const tempos: Array<{ data: Date; ano: number; mes: number; dia: number; mesAno: string; trimestre: number; nomeMes: string }> = [];
  for (let i = 0; i < dias; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12, 0, 0);
    tempos.push({
      data: d, ano: d.getFullYear(), mes: d.getMonth() + 1, dia: d.getDate(),
      mesAno: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      trimestre: Math.floor(d.getMonth() / 3) + 1,
      nomeMes: MESES_PT[d.getMonth()],
    });
  }
  const stepTransform: StepReport = {
    etapa: 'transform',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: 'Normalização de datas (dim_tempo), desnormalização cliente↔vendedor↔filial, custo unitário atualizado por produto.',
    contagem: tempos.length,
  };
  etapas.push(stepTransform);
  await logStep(runId, stepTransform);

  t = Date.now();
  // Carga FK-safe da dimensão tempo (SCD Type 1): os atributos são derivados
  // deterministicamente da data, então linhas existentes nunca precisam ser
  // atualizadas — basta inserir os dias novos. Re-chavear (delete+insert) uma
  // dimensão conformada violaria as FKs dos fatos já carregados.
  const datasExistentes = new Set(
    (await db.dimTempo.findMany({ select: { data: true } })).map((d) =>
      d.data.toISOString().slice(0, 10)
    )
  );
  const temposNovos = tempos.filter((trow) => !datasExistentes.has(trow.data.toISOString().slice(0, 10)));
  const BATCH = 700;
  for (let i = 0; i < temposNovos.length; i += BATCH) {
    await db.dimTempo.createMany({ data: temposNovos.slice(i, i + BATCH) });
  }

  // LOAD — dimensões de negócio (upsert por erpId garante idempotência)
  for (const u of unidades) {
    await db.dimUnidade.upsert({
      where: { erpId: u.id },
      create: { erpId: u.id, codigo: u.codigo, nome: u.nome, cidade: u.cidade, uf: u.uf },
      update: { codigo: u.codigo, nome: u.nome, cidade: u.cidade, uf: u.uf },
    });
  }
  for (const c of clientesRaw) {
    await db.dimCliente.upsert({
      where: { erpId: c.id },
      create: {
        erpId: c.id, codigo: c.codigo,
        nome: c.anonimizado ? 'TITULAR ANONIMIZADO' : c.nome,
        segmento: c.segmento, cidade: c.cidade, uf: c.uf,
        vendedor: c.vendedor.nome, unidade: c.vendedor.unidade.nome,
      },
      update: {
        nome: c.anonimizado ? 'TITULAR ANONIMIZADO' : c.nome,
        segmento: c.segmento, cidade: c.cidade, uf: c.uf,
        vendedor: c.vendedor.nome, unidade: c.vendedor.unidade.nome,
      },
    });
  }
  for (const p of produtos) {
    await db.dimProduto.upsert({
      where: { erpId: p.id },
      create: { erpId: p.id, codigo: p.codigo, descricao: p.descricao, categoria: p.categoria, unidadeMedida: p.unidadeMedida, precoUnit: p.precoUnit, custoUnit: p.custoUnit },
      update: { descricao: p.descricao, categoria: p.categoria, precoUnit: p.precoUnit, custoUnit: p.custoUnit },
    });
  }
  const stepLoad: StepReport = {
    etapa: 'load',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: `dim_tempo (+${temposNovos.length} dias novos), dim_unidade (${unidades.length}), dim_cliente (${clientesRaw.length}), dim_produto (${produtos.length}) — upsert idempotente, FK-safe.`,
    contagem: temposNovos.length + unidades.length + clientesRaw.length + produtos.length,
  };
  etapas.push(stepLoad);
  await logStep(runId, stepLoad);

  return { linhasExtraidas: stepExtract.contagem, linhasCarregadas: stepLoad.contagem };
}

// ── Pipeline 2 · Vendas (incremental) ────────────────────────────────────────

async function runVendas(runId: string, watermark: Date | null, etapas: StepReport[], _outer: RunResult) {
  // EXTRACT — pagina até consumir tudo que mudou desde o watermark
  let t = Date.now();
  const pedidos: PedidoExtractDTO[] = [];
  let page = 1;
  for (;;) {
    const res = await extractPedidos({ since: watermark, page, pageSize: 500 });
    pedidos.push(...res.data);
    if (!res.meta.hasNext) break;
    page++;
  }
  const maxUpdatedAt = pedidos.reduce<Date | null>((m, p) => (!m || p.atualizadoEm > m.toISOString() ? new Date(p.atualizadoEm) : m), null);
  const stepExtract: StepReport = {
    etapa: 'extract',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: `${pedidos.length} pedidos extraídos via REST (SC5/SC6${watermark ? `, updatedAt > ${watermark.toISOString()}` : ', carga completa'}) em ${page} página(s).`,
    contagem: pedidos.length,
  };
  etapas.push(stepExtract);
  await logStep(runId, stepExtract);

  // TRANSFORM — achata itens em linhas de fato com margem; cancelados fora.
  t = Date.now();
  const dimTempo = await loadDimTempoMap();
  const dimClientes = new Map((await db.dimCliente.findMany()).map((d) => [d.codigo, d.id]));
  const dimProdutos = new Map((await db.dimProduto.findMany()).map((d) => [d.codigo, d.id]));
  const dimUnidades = new Map((await db.dimUnidade.findMany()).map((d) => [d.codigo, d.id]));

  interface FatRow {
    tempoId: string; clienteId: string; produtoId: string; unidadeId: string;
    pedidoNumero: string; quantidade: number; valorLiquido: number; custo: number; margem: number;
  }
  const rows: FatRow[] = [];
  let descartados = 0;
  for (const ped of pedidos) {
    if (ped.status === 'cancelado') { descartados++; continue; }
    const clienteId = dimClientes.get(ped.cliente.codigo);
    const unidadeId = dimUnidades.get(ped.unidade.codigo);
    const tempoId = dimTempo.get(ped.emissao.slice(0, 10));
    if (!clienteId || !unidadeId || !tempoId) continue;
    for (const item of ped.itens) {
      const produtoId = dimProdutos.get(item.produto.codigo);
      if (!produtoId) continue;
      const custo = Math.round(item.quantidade * item.produto.custoUnit * 100) / 100;
      rows.push({
        tempoId, clienteId, produtoId, unidadeId,
        pedidoNumero: ped.numero,
        quantidade: item.quantidade,
        valorLiquido: item.valorTotal,
        custo,
        margem: Math.round((item.valorTotal - custo) * 100) / 100,
      });
    }
  }
  const stepTransform: StepReport = {
    etapa: 'transform',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: `${rows.length} linhas de fato (pedido×produto) com margem calculada; ${descartados} pedido(s) cancelado(s) descartado(s).`,
    contagem: rows.length,
  };
  etapas.push(stepTransform);
  await logStep(runId, stepTransform);

  // LOAD — idempotente: substitui fatos dos pedidos reprocessados
  t = Date.now();
  const numeros = [...new Set(rows.map((r) => r.pedidoNumero))];
  for (let i = 0; i < numeros.length; i += 400) {
    const lote = numeros.slice(i, i + 400);
    await db.fatVendas.deleteMany({ where: { pedidoNumero: { in: lote } } });
  }
  for (let i = 0; i < rows.length; i += 500) {
    await db.fatVendas.createMany({ data: rows.slice(i, i + 500) });
  }
  const stepLoad: StepReport = {
    etapa: 'load',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: `${rows.length} linhas carregadas em fat_vendas (${numeros.length} pedidos substituídos — delete+insert idempotente).`,
    contagem: rows.length,
  };
  etapas.push(stepLoad);
  await logStep(runId, stepLoad);

  await updateWatermark('vendas', maxUpdatedAt);
  return {
    linhasExtraidas: pedidos.length,
    linhasCarregadas: rows.length,
    watermarkDepois: maxUpdatedAt ? maxUpdatedAt.toISOString() : null,
  };
}

// ── Pipeline 3 · Financeiro (incremental) ────────────────────────────────────

async function runFinanceiro(runId: string, watermark: Date | null, etapas: StepReport[], _outer: RunResult) {
  let t = Date.now();
  const titulos: TituloExtractDTO[] = [];
  let page = 1;
  for (;;) {
    const res = await extractTitulos({ since: watermark, page, pageSize: 500 });
    titulos.push(...res.data);
    if (!res.meta.hasNext) break;
    page++;
  }
  const maxUpdatedAt = titulos.reduce<Date | null>((m, x) => (!m || x.atualizadoEm > m.toISOString() ? new Date(x.atualizadoEm) : m), null);
  const stepExtract: StepReport = {
    etapa: 'extract',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: `${titulos.length} títulos extraídos via REST (SE1/SE2${watermark ? `, updatedAt > ${watermark.toISOString()}` : ', carga completa'}) em ${page} página(s).`,
    contagem: titulos.length,
  };
  etapas.push(stepExtract);
  await logStep(runId, stepExtract);

  t = Date.now();
  const dimTempo = await loadDimTempoMap();
  const dimClientes = new Map((await db.dimCliente.findMany()).map((d) => [d.codigo, d.id]));
  const dimUnidades = new Map((await db.dimUnidade.findMany()).map((d) => [d.codigo, d.id]));
  const hoje = new Date();

  interface FatRow {
    tempoId: string; clienteId: string | null; unidadeId: string; tipo: string; titulo: string;
    emissao: Date; vencimento: Date; valor: number; valorPago: number; status: string; diasAtraso: number; pedidoNumero: string | null;
  }
  const rows: FatRow[] = [];
  for (const tit of titulos) {
    const unidadeId = dimUnidades.get(tit.unidade.codigo);
    const tempoId = dimTempo.get(tit.vencimento.slice(0, 10));
    if (!unidadeId || !tempoId) continue;
    const venc = new Date(tit.vencimento);
    const statusEfetivo = tit.valorPago >= tit.valor && tit.valor > 0
      ? 'pago'
      : venc < hoje ? 'atrasado' : 'aberto';
    const diasAtraso = statusEfetivo === 'atrasado'
      ? Math.ceil((hoje.getTime() - venc.getTime()) / 86400000)
      : 0;
    rows.push({
      tempoId,
      clienteId: tit.cliente ? dimClientes.get(tit.cliente.codigo) ?? null : null,
      unidadeId,
      tipo: tit.tipo,
      titulo: tit.numero,
      emissao: new Date(tit.emissao),
      vencimento: venc,
      valor: tit.valor,
      valorPago: tit.valorPago,
      status: statusEfetivo,
      diasAtraso,
      pedidoNumero: tit.pedidoNumero,
    });
  }
  const stepTransform: StepReport = {
    etapa: 'transform',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: `${rows.length} linhas em fat_financeiro; status e dias de atraso recalculados na carga (regra de negócio centralizada).`,
    contagem: rows.length,
  };
  etapas.push(stepTransform);
  await logStep(runId, stepTransform);

  t = Date.now();
  const titulosKeys = [...new Set(rows.map((r) => r.titulo))];
  for (let i = 0; i < titulosKeys.length; i += 400) {
    const lote = titulosKeys.slice(i, i + 400);
    await db.fatFinanceiro.deleteMany({ where: { titulo: { in: lote } } });
  }
  for (let i = 0; i < rows.length; i += 500) {
    await db.fatFinanceiro.createMany({ data: rows.slice(i, i + 500) });
  }
  const stepLoad: StepReport = {
    etapa: 'load',
    status: 'sucesso',
    duracaoMs: Date.now() - t,
    mensagem: `${rows.length} linhas carregadas em fat_financeiro (${titulosKeys.length} títulos substituídos).`,
    contagem: rows.length,
  };
  etapas.push(stepLoad);
  await logStep(runId, stepLoad);

  await updateWatermark('financeiro', maxUpdatedAt);
  return {
    linhasExtraidas: titulos.length,
    linhasCarregadas: rows.length,
    watermarkDepois: maxUpdatedAt ? maxUpdatedAt.toISOString() : null,
  };
}

async function updateWatermark(nome: string, novo: Date | null): Promise<void> {
  if (!novo) return;
  const pipeline = await db.pipeline.findUnique({ where: { nome } });
  if (!pipeline) return;
  // watermark só avança (never backwards)
  if (!pipeline.watermark || novo > pipeline.watermark) {
    await db.pipeline.update({ where: { id: pipeline.id }, data: { watermark: novo } });
  }
}

async function loadDimTempoMap(): Promise<Map<string, string>> {
  const rows = await db.dimTempo.findMany({ select: { id: true, data: true } });
  const map = new Map<string, string>();
  for (const r of rows) map.set(r.data.toISOString().slice(0, 10), r.id);
  return map;
}

// Executa todos os pipelines em ordem de dependência (dims → fatos).
export async function runAllPipelines(): Promise<RunResult[]> {
  const ordem: PipelineNome[] = ['dimensoes', 'vendas', 'financeiro'];
  const out: RunResult[] = [];
  for (const nome of ordem) {
    out.push(await runPipeline(nome));
  }
  return out;
}
