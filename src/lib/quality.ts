import { db } from '@/lib/db';

// ─────────────────────────────────────────────────────────────────────────────
// Data Quality — regras validadas após cada carga do ETL (e sob demanda).
//
// Mesmo padrão de um great_expectations/dbt test, implementado nativo:
//  · completude      — colunas críticas sempre preenchidas e plausíveis;
//  · unicidade       — chaves de negócio sem duplicidade no fato;
//  · integridade     — referências dos fatos sempre resolvem nas dimensões;
//  · consistência    — regras de negócio (margem, status, pagamento);
//  · frescor         — watermark do pipeline recente (dados atualizados);
//  · reconciliação   — contagem OLTP ↔ DW fecha (nenhuma venda perdida).
//
// Cada checagem é persistida em quality_check (trilha de auditoria) e vira um
// score 0–100 por pipeline. Regras de severidade "erro" que falham marcam a
// etapa de qualidade do run como falha (o gate alerta sem bloquear a carga —
// em produção a policy pode promover o gate a bloqueio de publicação).
// ─────────────────────────────────────────────────────────────────────────────

export type QualityCategoria =
  | 'completude'
  | 'unicidade'
  | 'integridade'
  | 'consistencia'
  | 'frescor'
  | 'reconciliacao';

export interface CheckResult {
  regra: string;
  categoria: QualityCategoria;
  severidade: 'erro' | 'alerta';
  passed: boolean;
  encontrados: number;
  esperado: number;
  detalhe: string;
}

export interface QualityReport {
  pipeline: string;
  score: number; // 0–100
  total: number;
  aprovadas: number;
  falhasErro: number;
  checks: CheckResult[];
  executadoEm: string;
}

interface Rule {
  regra: string;
  categoria: QualityCategoria;
  severidade: 'erro' | 'alerta';
  // Retorna [encontrados, esperado, detalhe]
  run: () => Promise<[number, number, string]>;
}

function check(rule: Rule, encontrados: number, esperado: number, detalhe: string): CheckResult {
  return {
    regra: rule.regra,
    categoria: rule.categoria,
    severidade: rule.severidade,
    passed: encontrados === 0,
    encontrados,
    esperado,
    detalhe,
  };
}

async function count(sql: string): Promise<number> {
  const rows = (await db.$queryRawUnsafe<Array<Record<string, unknown>>>(sql)) as Array<Record<string, unknown>>;
  const first = rows[0];
  if (!first) return 0;
  const v = Object.values(first)[0];
  return typeof v === 'bigint' ? Number(v) : Number(v ?? 0);
}

const PIPELINES_QUALITY = ['dimensoes', 'vendas', 'financeiro'] as const;
export type PipelineComQualidade = (typeof PIPELINES_QUALITY)[number];

async function frescorRule(pipelineNome: string, maxHoras: number): Promise<Rule> {
  return {
    regra: 'frescor_watermark',
    categoria: 'frescor',
    severidade: 'alerta',
    run: async () => {
      const p = await db.pipeline.findUnique({ where: { nome: pipelineNome } });
      if (!p?.watermark) {
        return [1, 1, 'Pipeline sem watermark registrado — execute a carga.'];
      }
      const idadeH = (Date.now() - p.watermark.getTime()) / 3600000;
      const st = await db.pipelineRun.findFirst({
        where: { pipelineId: p.id },
        orderBy: { inicio: 'desc' },
      });
      const ultimaRun = st ? `${st.status} em ${st.inicio.toLocaleString('pt-BR')}` : 'nunca executado';
      if (idadeH > maxHoras) {
        return [1, 1, `Watermark há ${Math.round(idadeH)} h (limite ${maxHoras} h) — última run: ${ultimaRun}.`];
      }
      return [0, 1, `Watermark há ${Math.max(0, Math.round(idadeH))} h · última run ${ultimaRun}.`];
    },
  };
}

function rulesFor(pipeline: string): Rule[] {
  if (pipeline === 'vendas') {
    return [
      {
        regra: 'completude_valor_vendas',
        categoria: 'completude',
        severidade: 'erro',
        run: async () => {
          const total = await count('SELECT COUNT(*) FROM fat_vendas');
          const ruins = await count('SELECT COUNT(*) FROM fat_vendas WHERE valorLiquido IS NULL OR valorLiquido <= 0');
          return [ruins, total, `${total} linhas em fat_vendas; ${ruins} com valor líquido nulo ou não positivo.`];
        },
      },
      {
        regra: 'unicidade_pedido_produto',
        categoria: 'unicidade',
        severidade: 'erro',
        run: async () => {
          const total = await count('SELECT COUNT(*) FROM fat_vendas');
          const dups = await count(
            'SELECT COUNT(*) FROM (SELECT pedidoNumero, produtoId, COUNT(*) AS c FROM fat_vendas GROUP BY pedidoNumero, produtoId HAVING c > 1)'
          );
          return [dups, total, `${dups} chave(s) (pedido, produto) duplicada(s) — a carga delete+insert deve garantir unicidade.`];
        },
      },
      {
        regra: 'integridade_tempo_vendas',
        categoria: 'integridade',
        severidade: 'erro',
        run: async () => {
          const total = await count('SELECT COUNT(*) FROM fat_vendas');
          const orfas = await count(
            'SELECT COUNT(*) FROM fat_vendas f LEFT JOIN dim_tempo t ON t.id = f.tempoId WHERE t.id IS NULL'
          );
          return [orfas, total, `${orfas} linha(s) de fat_vendas sem correspondência em dim_tempo.`];
        },
      },
      {
        regra: 'consistencia_margem',
        categoria: 'consistencia',
        severidade: 'erro',
        run: async () => {
          const total = await count('SELECT COUNT(*) FROM fat_vendas');
          const ruins = await count(
            'SELECT COUNT(*) FROM fat_vendas WHERE ABS(margem - (valorLiquido - custo)) > 0.05'
          );
          return [ruins, total, `${ruins} linha(s) com margem ≠ valorLiquido − custo (tolerância R$ 0,05).`];
        },
      },
      {
        regra: 'reconciliacao_pedidos',
        categoria: 'reconciliacao',
        severidade: 'alerta',
        run: async () => {
          const dw = await count('SELECT COUNT(DISTINCT pedidoNumero) FROM fat_vendas');
          const oltp = await count(
            "SELECT COUNT(DISTINCT p.id) FROM erp_pedido p WHERE p.status != 'cancelado' AND EXISTS (SELECT 1 FROM erp_pedido_item i WHERE i.pedidoId = p.id)"
          );
          const diff = Math.abs(dw - oltp);
          return [diff, oltp, `DW: ${dw} pedidos · OLTP: ${oltp} pedidos válidos (cancelados excluídos) — diferença ${diff}.`];
        },
      },
    ];
  }

  if (pipeline === 'financeiro') {
    return [
      {
        regra: 'completude_valor_titulos',
        categoria: 'completude',
        severidade: 'erro',
        run: async () => {
          const total = await count('SELECT COUNT(*) FROM fat_financeiro');
          const ruins = await count('SELECT COUNT(*) FROM fat_financeiro WHERE valor IS NULL OR valor <= 0');
          return [ruins, total, `${total} linhas em fat_financeiro; ${ruins} com valor nulo ou não positivo.`];
        },
      },
      {
        regra: 'unicidade_titulo_tipo',
        categoria: 'unicidade',
        severidade: 'erro',
        run: async () => {
          const total = await count('SELECT COUNT(*) FROM fat_financeiro');
          const dups = await count(
            'SELECT COUNT(*) FROM (SELECT titulo, tipo, COUNT(*) AS c FROM fat_financeiro GROUP BY titulo, tipo HAVING c > 1)'
          );
          return [dups, total, `${dups} chave(s) (título, tipo) duplicada(s) em fat_financeiro.`];
        },
      },
      {
        regra: 'integridade_cliente_receber',
        categoria: 'integridade',
        severidade: 'alerta',
        run: async () => {
          const total = await count("SELECT COUNT(*) FROM fat_financeiro WHERE tipo = 'receber'");
          const orfas = await count(
            "SELECT COUNT(*) FROM fat_financeiro f LEFT JOIN dim_cliente c ON c.id = f.clienteId WHERE f.tipo = 'receber' AND f.clienteId IS NOT NULL AND c.id IS NULL"
          );
          return [orfas, total, `${orfas} título(s) a receber com cliente sem correspondência em dim_cliente.`];
        },
      },
      {
        regra: 'consistencia_pagamento',
        categoria: 'consistencia',
        severidade: 'erro',
        run: async () => {
          const total = await count('SELECT COUNT(*) FROM fat_financeiro');
          const ruins = await count(
            "SELECT COUNT(*) FROM fat_financeiro WHERE (status = 'pago' AND valorPago + 0.005 < valor) OR valorPago > valor + 0.005"
          );
          return [ruins, total, `${ruins} linha(s) com status 'pago' e valor em aberto, ou valorPago > valor.`];
        },
      },
      {
        regra: 'consistencia_atraso',
        categoria: 'consistencia',
        severidade: 'erro',
        run: async () => {
          const total = await count("SELECT COUNT(*) FROM fat_financeiro WHERE status = 'atrasado'");
          const ruins = await count("SELECT COUNT(*) FROM fat_financeiro WHERE status = 'atrasado' AND diasAtraso <= 0");
          return [ruins, total, `${ruins} título(s) atrasado(s) com diasAtraso = 0 (aging inconsistente).`];
        },
      },
    ];
  }

  // dimensoes
  return [
    {
      regra: 'completude_dim_cliente',
      categoria: 'completude',
      severidade: 'erro',
      run: async () => {
        const total = await count('SELECT COUNT(*) FROM dim_cliente');
        const ruins = await count(
          "SELECT COUNT(*) FROM dim_cliente WHERE nome IS NULL OR nome = '' OR vendedor IS NULL OR vendedor = '' OR unidade IS NULL OR unidade = ''"
        );
        return [ruins, total, `${total} clientes em dim_cliente; ${ruins} sem nome, vendedor ou unidade.`];
      },
    },
    {
      regra: 'cobertura_dim_tempo',
      categoria: 'completude',
      severidade: 'erro',
      run: async () => {
        const dias = await count('SELECT COUNT(*) FROM dim_tempo');
        const minimo = 400;
        const faltam = Math.max(0, minimo - dias);
        return [faltam, dias, `${dias} dias em dim_tempo (mínimo esperado ${minimo}: 24 meses + horizonte de vencimentos).`];
      },
    },
    {
      regra: 'unicidade_erp_id',
      categoria: 'unicidade',
      severidade: 'erro',
      run: async () => {
        const dups =
          (await count('SELECT COUNT(*) FROM (SELECT erpId FROM dim_cliente GROUP BY erpId HAVING COUNT(*) > 1)')) +
          (await count('SELECT COUNT(*) FROM (SELECT erpId FROM dim_produto GROUP BY erpId HAVING COUNT(*) > 1)')) +
          (await count('SELECT COUNT(*) FROM (SELECT erpId FROM dim_unidade GROUP BY erpId HAVING COUNT(*) > 1)'));
        const total = (await count('SELECT COUNT(*) FROM dim_cliente')) + (await count('SELECT COUNT(*) FROM dim_produto')) + (await count('SELECT COUNT(*) FROM dim_unidade'));
        return [dups, total, `${dups} erpId(s) duplicado(s) nas dimensões de negócio.`];
      },
    },
  ];
}

/** Executa e persiste as checagens de qualidade de um pipeline. */
export async function runQualityChecks(
  pipeline: string,
  runId?: string | null
): Promise<QualityReport> {
  const regras = [...rulesFor(pipeline)];
  if (pipeline === 'vendas' || pipeline === 'financeiro') {
    regras.push(await frescorRule(pipeline, 48));
  }

  const checks: CheckResult[] = [];
  for (const rule of regras) {
    try {
      const [encontrados, esperado, detalhe] = await rule.run();
      checks.push(check(rule, encontrados, esperado, detalhe));
    } catch (e) {
      checks.push({
        regra: rule.regra,
        categoria: rule.categoria,
        severidade: rule.severidade,
        passed: false,
        encontrados: 1,
        esperado: 0,
        detalhe: `Erro ao executar a regra: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  }

  const aprovadas = checks.filter((c) => c.passed).length;
  const falhasErro = checks.filter((c) => !c.passed && c.severidade === 'erro').length;
  const score = checks.length > 0 ? Math.round((aprovadas / checks.length) * 100) : 100;

  await db.qualityCheck.createMany({
    data: checks.map((c) => ({
      runId: runId ?? null,
      pipeline,
      regra: c.regra,
      categoria: c.categoria,
      severidade: c.severidade,
      passed: c.passed,
      encontrados: c.encontrados,
      esperado: c.esperado,
      detalhe: c.detalhe,
    })),
  });

  return { pipeline, score, total: checks.length, aprovadas, falhasErro, checks, executadoEm: new Date().toISOString() };
}

/** Executa a qualidade de todos os pipelines, na ordem de dependência. */
export async function runAllQualityChecks(runIdByPipeline?: Record<string, string>): Promise<QualityReport[]> {
  const out: QualityReport[] = [];
  for (const p of PIPELINES_QUALITY) {
    out.push(await runQualityChecks(p, runIdByPipeline?.[p] ?? null));
  }
  return out;
}

export interface QualityStatus {
  pipelines: Array<{
    pipeline: string;
    score: number;
    aprovadas: number;
    total: number;
    falhasErro: number;
    executadoEm: string | null;
    checks: CheckResult[];
  }>;
  scoreGeral: number;
}

/** Estado atual: regra mais recente de cada pipeline (persistido). */
export async function getQualityStatus(): Promise<QualityStatus> {
  const recentes = await db.qualityCheck.findMany({
    orderBy: { createdAt: 'desc' },
    take: 300,
  });

  const porPipeline = new Map<string, Map<string, (typeof recentes)[number]>>();
  for (const c of recentes) {
    let m = porPipeline.get(c.pipeline);
    if (!m) porPipeline.set(c.pipeline, (m = new Map()));
    if (!m.has(c.regra)) m.set(c.regra, c);
  }

  const pipelines = PIPELINES_QUALITY.map((p) => {
    const regras = [...(porPipeline.get(p)?.values() ?? [])].sort((a, b) => a.regra.localeCompare(b.regra));
    const aprovadas = regras.filter((c) => c.passed).length;
    const falhasErro = regras.filter((c) => !c.passed && c.severidade === 'erro').length;
    return {
      pipeline: p,
      score: regras.length > 0 ? Math.round((aprovadas / regras.length) * 100) : 0,
      aprovadas,
      total: regras.length,
      falhasErro,
      executadoEm: regras.length > 0 ? regras[0].createdAt.toISOString() : null,
      checks: regras.map((c) => ({
        regra: c.regra,
        categoria: c.categoria as QualityCategoria,
        severidade: c.severidade as 'erro' | 'alerta',
        passed: c.passed,
        encontrados: c.encontrados,
        esperado: c.esperado,
        detalhe: c.detalhe,
      })),
    };
  });

  const comChecks = pipelines.filter((p) => p.total > 0);
  const scoreGeral = comChecks.length > 0
    ? Math.round(comChecks.reduce((s, p) => s + p.score, 0) / comChecks.length)
    : 0;

  return { pipelines, scoreGeral };
}
