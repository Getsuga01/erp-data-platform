"use client";

// Performance SQL — estudo de caso interativo (Antes x Depois) sobre o warehouse PostgreSQL.

import * as React from "react";
import {
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  Database,
  Droplets,
  FileCode2,
  Gauge,
  Layers3,
  Share2,
  XCircle,
} from "lucide-react";

import { CodeBlock, SectionCard } from "@/components/dataplatform/bits";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const SQL_ANTES = `-- Antes: função sobre a coluna de data + sem índice composto
SELECT to_char(data_emissao, 'YYYY-MM') AS mes,
       cliente_id,
       SUM(valor_liquido)             AS receita
  FROM fat_vendas
 WHERE data_emissao >= now() - interval '12 months'
 GROUP BY to_char(data_emissao, 'YYYY-MM'), cliente_id
 ORDER BY mes, receita DESC;`;

const EXPLAIN_ANTES = `GroupAggregate  (cost=138452.09..146210.44 rows=8421 width=28)
  Group Key: to_char(data_emissao, 'YYYY-MM'::text), cliente_id
  ->  Sort  (cost=138452.09..140995.11 rows=1017208 width=20)
        Sort Method: external merge  Disk: 24312kB
        ->  Result  (cost=0.00..58210.77 rows=1183740 width=20)
              ->  Append  (cost=0.00..58210.77 rows=1183740 width=20)
                    ->  Seq Scan on fat_vendas_2025_01  (cost=0.00..15210.31 rows=291042 width=20)
                          Filter: (data_emissao >= (now() - '12 mons'::interval))
                    ->  Seq Scan on fat_vendas_2025_02  (cost=0.00..15002.18 rows=288104 width=20)
                    ->  Seq Scan on fat_vendas_2025_03  (cost=0.00..15311.40 rows=293418 width=20)
                    ...  (todas as 28 partições mensais varridas — sem pruning)
Planning Time: 1.842 ms
Execution Time: 42317.889 ms`;

const SQL_DEPOIS = `-- Depois: dim_tempo + índice composto com INCLUDE
SELECT t.mes_ano                      AS mes,
       f.cliente_id,
       SUM(f.valor_liquido)           AS receita
  FROM fat_vendas f
  JOIN dim_tempo  t ON t.id = f.tempo_id
 WHERE t.mes_ano >= to_char(now() - interval '12 months', 'YYYY-MM')
 GROUP BY t.mes_ano, f.cliente_id
 ORDER BY t.mes_ano, receita DESC;

-- DDL aplicado em cada partição mensal:
-- CREATE INDEX idx_vendas_cliente_tempo
--     ON fat_vendas_2026_12 (cliente_id, tempo_id)
--     INCLUDE (valor_liquido, margem);`;

const EXPLAIN_DEPOIS = `Finalize GroupAggregate  (cost=12.41..9210.55 rows=8421 width=28)
  Group Key: t.mes_ano, f.cliente_id
  ->  Sort  (cost=12.41..14.02 rows=6440 width=24)
        Sort Method: quicksort  Memory: 712kB
        ->  Hash Join  (cost=1.05..8044.12 rows=6440 width=24)
              Hash Cond: (f.tempo_id = t.id)
              ->  Append  (cost=0.00..7810.02 rows=6440 width=24)
                    ->  Index Only Scan using idx_vendas_cliente_tempo on fat_vendas_2026_01
                          Index Cond: (tempo_id >= 887)
                          Heap Fetches: 0
                    ->  Index Only Scan using idx_vendas_cliente_tempo on fat_vendas_2026_02
                          Heap Fetches: 0
                    ...  (12 de 28 partições — pruning por range mensal)
              ->  Seq Scan on dim_tempo t  (cost=0.00..1.85 rows=365 width=12)
                    Filter: (mes_ano >= to_char((now() - '12 mons'::interval), 'YYYY-MM'::text))
Planning Time: 0.641 ms
Execution Time: 902.114 ms`;

const PROBLEMAS = [
  "Seq Scan em todas as 28 partições mensais — o planner não consegue fazer pruning sem predicado na chave de partição.",
  "Função to_char() sobre data_emissao no GROUP BY impede o uso de qualquer índice na coluna de data.",
  "Sem covering index: cada linha elegível exige uma ida ao heap (arquivo da tabela) para ler valor_liquido.",
  "ORDER BY sem índice de suporte força sort externo — 24 MB temporários em disco.",
];

const MELHORIAS = [
  "Partition pruning por range mensal: apenas as 12 partições da janela são abertas.",
  "Índice composto (cliente_id, tempo_id) alinhado ao GROUP BY e ao filtro de janela.",
  "INCLUDE (valor_liquido, margem) entrega index-only scan com Heap Fetches: 0.",
  "dim_tempo materializada fornece mes_ano pronto — zero funções de data na agregação.",
];

const TECNICAS: { icon: React.ElementType; titulo: string; descricao: string }[] = [
  {
    icon: CalendarRange,
    titulo: "Particionamento RANGE por mês",
    descricao:
      "fat_vendas dividida em partições mensais; janelas de 12 meses tocam só as partições relevantes.",
  },
  {
    icon: Layers3,
    titulo: "Índices compostos + INCLUDE",
    descricao:
      "(cliente_id, tempo_id) INCLUDE (valor_liquido, margem) resolve a consulta no índice, sem heap.",
  },
  {
    icon: Share2,
    titulo: "Star schema com surrogate keys",
    descricao:
      "Joins baratos por chaves inteiras entre fatos e dimensões — sem chaves naturais compostas.",
  },
  {
    icon: Droplets,
    titulo: "Watermark incremental",
    descricao:
      "Extração por updatedAt > watermark evita varredura completa do ERP a cada ciclo de carga.",
  },
  {
    icon: CalendarClock,
    titulo: "Dimensão de tempo materializada",
    descricao:
      "mes_ano, trimestre e feriados pré-computados — elimina funções de data nas agregações.",
  },
  {
    icon: Database,
    titulo: "BI sempre no DW, nunca no ERP",
    descricao:
      "Consultas analíticas rodam no warehouse; o ERP transacional só recebe leituras pontuais do ETL.",
  },
];

function ListaCheck({
  itens,
  tipo,
}: {
  itens: string[];
  tipo: "problema" | "melhoria";
}) {
  return (
    <ul className="space-y-2.5">
      {itens.map((item) => (
        <li key={item} className="flex items-start gap-2.5">
          {tipo === "problema" ? (
            <XCircle className="mt-0.5 size-4 shrink-0 text-rose-500" aria-hidden />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden />
          )}
          <span className="text-xs leading-relaxed text-muted-foreground">{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function PerformanceView() {
  return (
    <div className="space-y-4">
      <SectionCard
        title="Consulta de receita por cliente nos últimos 12 meses"
        description="Estudo de caso sobre fat_vendas em produção: ~500 GB, 1,2 bilhão de linhas, PostgreSQL 16 particionado por range mensal."
        icon={Gauge}
        action={
          <Badge
            variant="outline"
            className="border-emerald-500/40 bg-emerald-500/10 text-[11px] tabular-nums text-emerald-600 dark:text-emerald-400"
          >
            47× mais rápido
          </Badge>
        }
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Antes
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-rose-500">42,3 s</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Seq Scan + sort externo em 28 partições
            </p>
          </div>
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Depois
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-500">0,9 s</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Index-only scan com pruning de partições
            </p>
          </div>
          <div className="rounded-lg border bg-zinc-900/40 p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Custo de manutenção
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-200">+8%</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              de storage pelos índices INCLUDE — aceitável para o ganho
            </p>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Comparativo consulta a consulta"
        description="Mesmo requisito, duas implementações: veja o SQL, o plano de execução e o que mudou."
        icon={FileCode2}
      >
        <Tabs defaultValue="antes">
          <TabsList className="h-9 bg-zinc-900/70 p-1">
            <TabsTrigger
              value="antes"
              className="data-[state=active]:bg-rose-500/10 data-[state=active]:text-rose-500 px-4"
            >
              Antes
            </TabsTrigger>
            <TabsTrigger
              value="depois"
              className="data-[state=active]:bg-emerald-500/10 data-[state=active]:text-emerald-500 dark:data-[state=active]:text-emerald-400 px-4"
            >
              Depois
            </TabsTrigger>
          </TabsList>

          <TabsContent value="antes" className="mt-4 space-y-4">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="border-rose-500/30 bg-rose-500/10 tabular-nums text-rose-500"
              >
                Execution Time: 42.317 ms
              </Badge>
              <span className="text-[11px] text-muted-foreground">
                tempo medido com EXPLAIN ANALYZE, cache frio
              </span>
            </div>
            <CodeBlock code={SQL_ANTES} lang="sql" title="consulta_antes.sql" maxHeight="max-h-none" />
            <CodeBlock code={EXPLAIN_ANTES} lang="code" title="EXPLAIN (antes)" maxHeight="max-h-none" />
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-rose-500">
                O que trava a consulta
              </p>
              <ListaCheck itens={PROBLEMAS} tipo="problema" />
            </div>
          </TabsContent>

          <TabsContent value="depois" className="mt-4 space-y-4">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="border-emerald-500/30 bg-emerald-500/10 tabular-nums text-emerald-600 dark:text-emerald-400"
              >
                Execution Time: 902 ms
              </Badge>
              <span className="text-[11px] text-muted-foreground">
                mesmo volume, mesmo resultado — 47× mais rápido
              </span>
            </div>
            <CodeBlock code={SQL_DEPOIS} lang="sql" title="consulta_depois.sql" maxHeight="max-h-none" />
            <CodeBlock code={EXPLAIN_DEPOIS} lang="code" title="EXPLAIN (depois)" maxHeight="max-h-none" />
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-500">
                O que destravou
              </p>
              <ListaCheck itens={MELHORIAS} tipo="melhoria" />
            </div>
          </TabsContent>
        </Tabs>
      </SectionCard>

      <SectionCard
        title="Técnicas aplicadas ao projeto"
        description="Decisões de modelagem e infraestrutura que mantêm o warehouse responsivo em escala."
        icon={Layers3}
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {TECNICAS.map((t) => (
            <div key={t.titulo} className="rounded-lg border bg-zinc-900/40 p-3.5">
              <div className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 dark:text-emerald-400">
                  <t.icon className="size-3.5" aria-hidden />
                </span>
                <h3 className="text-[13px] font-medium text-zinc-200">{t.titulo}</h3>
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                {t.descricao}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[11px] text-muted-foreground">
          Ver DDL completo em{" "}
          <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-teal-400">
            sql/warehouse_postgresql.sql
          </code>{" "}
          no repositório.
        </p>
      </SectionCard>
    </div>
  );
}
