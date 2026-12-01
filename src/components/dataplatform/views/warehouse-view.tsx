"use client";

// Warehouse — explorador do modelo dimensional + console SQL (read-only).

import * as React from "react";
import {
  AlertTriangle,
  Database,
  Layers3,
  Loader2,
  Play,
  Table2,
  TerminalSquare,
} from "lucide-react";

import {
  Chip,
  CodeBlock,
  DataTable,
  ErrorState,
  SectionCard,
  SqlResultTable,
} from "@/components/dataplatform/bits";
import {
  DataApi,
  int,
  msFmt,
  type DwQueryResult,
  type DwSchema,
} from "@/lib/client/dataplatform";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

const EXEMPLOS: { label: string; sql: string }[] = [
  {
    label: "Receita por mês",
    sql: "SELECT t.mesAno, ROUND(SUM(f.valorLiquido),2) AS receita FROM fat_vendas f JOIN dim_tempo t ON t.id = f.tempoId GROUP BY t.mesAno ORDER BY t.mesAno",
  },
  {
    label: "Top 10 clientes",
    sql: "SELECT c.nome AS cliente, ROUND(SUM(f.valorLiquido),2) AS receita FROM fat_vendas f JOIN dim_cliente c ON c.id = f.clienteId GROUP BY c.nome ORDER BY receita DESC LIMIT 10",
  },
  {
    label: "Receita por categoria",
    sql: "SELECT categoria, ROUND(SUM(receita),2) AS receita FROM (SELECT p.categoria, f.valorLiquido AS receita FROM fat_vendas f JOIN dim_produto p ON p.id = f.produtoId) GROUP BY categoria ORDER BY receita DESC",
  },
];

function TabelaBadge({ tipo }: { tipo: string }) {
  const fato = tipo === "fato";
  return (
    <Badge
      variant="outline"
      className={
        fato
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          : "border-zinc-700 bg-zinc-800/40 text-zinc-400"
      }
    >
      {tipo}
    </Badge>
  );
}

export default function WarehouseView({ version }: { version: number }) {
  const [schema, setSchema] = React.useState<DwSchema | null>(null);
  const [schemaError, setSchemaError] = React.useState<string | null>(null);

  const [sql, setSql] = React.useState(EXEMPLOS[0].sql);
  const [executando, setExecutando] = React.useState(false);
  const [result, setResult] = React.useState<DwQueryResult | null>(null);
  const [queryError, setQueryError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    let cancelled = false;
    DataApi.dwSchema()
      .then((d) => {
        if (!cancelled) {
          setSchema(d);
          setSchemaError(null);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setSchemaError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => load(), [load, version]);

  const tabelasOrdenadas = React.useMemo(() => {
    if (!schema) return [];
    return [...schema.tabelas].sort((a, b) => {
      if (a.tipo === b.tipo) return a.tabela.localeCompare(b.tabela);
      return a.tipo === "fato" ? -1 : 1;
    });
  }, [schema]);

  const executar = React.useCallback(async () => {
    const consulta = sql.trim();
    if (!consulta || executando) return;
    setExecutando(true);
    setQueryError(null);
    try {
      const r = await DataApi.dwQuery(consulta);
      setResult(r);
    } catch (e) {
      setQueryError((e as Error).message);
    } finally {
      setExecutando(false);
    }
  }, [executando, sql]);

  if (schemaError) {
    return <ErrorState message={schemaError} onRetry={load} />;
  }

  return (
    <div className="space-y-4">
      {/* Volumes */}
      {schema ? (
        <section
          aria-label="Volumes por tabela"
          className="flex flex-wrap items-center gap-2"
        >
          {tabelasOrdenadas.map((t) => (
            <Chip key={t.tabela} mono className="border-zinc-800 bg-card">
              <Table2 className="size-3.5 text-zinc-500" aria-hidden />
              <span className="text-zinc-300">{t.tabela}</span>
              <span className="text-zinc-500">·</span>
              <span className="text-emerald-500 dark:text-emerald-400">
                {int(schema.volumes[t.tabela] ?? 0)}
              </span>
              <span className="text-zinc-500">linhas</span>
            </Chip>
          ))}
        </section>
      ) : (
        <div className="flex flex-wrap gap-2" aria-hidden>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-40 rounded-md" />
          ))}
        </div>
      )}

      {/* Explorador do modelo */}
      <SectionCard
        title="Modelo dimensional (star schema)"
        description="Tabelas de fato e dimensões materializadas pelo ETL, com origem nas tabelas do ERP."
        icon={Layers3}
      >
        {!schema ? (
          <div className="space-y-3" aria-hidden>
            <Skeleton className="h-9 w-full max-w-xl" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <Tabs defaultValue={tabelasOrdenadas[0]?.tabela}>
            <TabsList className="no-scrollbar h-9 w-full max-w-full overflow-x-auto bg-zinc-900/70 p-1">
              {tabelasOrdenadas.map((t) => (
                <TabsTrigger
                  key={t.tabela}
                  value={t.tabela}
                  className="px-3 font-mono text-[11.5px] data-[state=active]:bg-emerald-500/10 data-[state=active]:text-emerald-600 dark:data-[state=active]:text-emerald-400"
                >
                  {t.tabela}
                </TabsTrigger>
              ))}
            </TabsList>
            {tabelasOrdenadas.map((t) => (
              <TabsContent key={t.tabela} value={t.tabela} className="mt-4">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <h2 className="font-mono text-sm font-semibold text-zinc-100">{t.tabela}</h2>
                  <TabelaBadge tipo={t.tipo} />
                  <Chip mono className="border-teal-500/30 bg-teal-500/5 text-[11px] text-teal-400">
                    origem: {t.origemErp}
                  </Chip>
                </div>
                <p className="mb-3 text-xs text-muted-foreground">{t.descricao}</p>
                <DataTable
                  rows={t.colunas}
                  maxHeight="max-h-72"
                  columns={[
                    {
                      key: "nome",
                      label: "Coluna",
                      mono: true,
                      render: (c) => (
                        <span className="text-emerald-500 dark:text-emerald-400">{c.nome}</span>
                      ),
                    },
                    {
                      key: "tipo",
                      label: "Tipo",
                      render: (c) => (
                        <span className="text-[11px] uppercase tracking-wide text-zinc-400">
                          {c.tipo}
                        </span>
                      ),
                    },
                    {
                      key: "descricao",
                      label: "Descrição",
                      render: (c) => (
                        <span className="whitespace-normal text-zinc-300">{c.descricao}</span>
                      ),
                    },
                  ]}
                />
              </TabsContent>
            ))}
          </Tabs>
        )}
      </SectionCard>

      {/* Console SQL */}
      <SectionCard
        title="Console SQL"
        description="Somente SELECT — guard-rails bloqueiam DML/DDL e injetam LIMIT 500. Consultas rodam no SQLite do warehouse."
        icon={TerminalSquare}
      >
        <div className="flex flex-wrap gap-2">
          {EXEMPLOS.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => setSql(ex.sql)}
              className="rounded-md border border-zinc-800 bg-zinc-900/60 px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-500 dark:hover:text-emerald-400"
            >
              {ex.label}
            </button>
          ))}
        </div>
        <Textarea
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              executar();
            }
          }}
          spellCheck={false}
          aria-label="Consulta SQL"
          rows={4}
          className="mt-3 resize-y border-zinc-800 bg-[var(--code-bg)] font-mono text-[12.5px] leading-relaxed text-zinc-200 placeholder:text-muted-foreground focus-visible:ring-emerald-500/40"
          placeholder="SELECT ..."
        />
        <div className="mt-3 flex items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            Ctrl+Enter executa a consulta
          </p>
          <Button
            size="sm"
            className="h-9 gap-2 bg-emerald-700 font-medium text-white hover:bg-emerald-800"
            onClick={executar}
            disabled={executando || !sql.trim()}
            aria-label="Executar consulta SQL"
          >
            {executando ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Play className="size-4" aria-hidden />
            )}
            {executando ? "Executando…" : "Executar"}
          </Button>
        </div>

        {queryError ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
            <div>
              <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
                Consulta bloqueada ou inválida
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{queryError}</p>
            </div>
          </div>
        ) : null}

        {result ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge
                variant="outline"
                className="border-zinc-700 bg-zinc-800/40 text-[11px] tabular-nums text-zinc-300"
              >
                {int(result.rowcount)} {result.rowcount === 1 ? "linha" : "linhas"} · {msFmt(result.ms)}
              </Badge>
              <span className="text-[11px] text-muted-foreground">
                último SQL executado com sucesso
              </span>
            </div>
            <CodeBlock code={result.sql} lang="sql" title="SQL executado" maxHeight="max-h-40" />
            <SqlResultTable colunas={result.colunas} linhas={result.linhas} />
          </div>
        ) : !queryError ? (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-dashed py-8 text-muted-foreground">
            <Database className="size-4" aria-hidden />
            <p className="text-xs">Execute uma consulta para ver o resultado.</p>
          </div>
        ) : null}
      </SectionCard>
    </div>
  );
}
