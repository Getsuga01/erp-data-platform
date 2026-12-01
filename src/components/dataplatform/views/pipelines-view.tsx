"use client";

// Pipelines — execução, watermark incremental e histórico de runs ETL.

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  History,
  Info,
  ListChecks,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Terminal,
  XCircle,
} from "lucide-react";

import { useToast } from "@/hooks/use-toast";
import {
  DataApi,
  dateTimeBR,
  int,
  msFmt,
  type Pipeline,
  type PipelineRun,
  type QualityCheck,
  type QualityStatus,
  type RunEtapa,
} from "@/lib/client/dataplatform";
import {
  DataTable,
  ErrorState,
  EstrategiaBadge,
  SectionCard,
  StatusBadge,
} from "@/components/dataplatform/bits";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const ETAPA_ICONS: Record<string, React.ElementType> = {
  extract: Download,
  transform: Shuffle,
  load: Database,
  quality: ListChecks,
};

function EtapaStatusIcon({ status }: { status: string }) {
  if (status === "sucesso")
    return <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" aria-hidden />;
  if (status === "falha")
    return <XCircle className="size-3.5 shrink-0 text-rose-500" aria-hidden />;
  return <Loader2 className="size-3.5 shrink-0 animate-spin text-amber-500" aria-hidden />;
}

function EtapasLog({ etapas, run }: { etapas: RunEtapa[]; run: PipelineRun }) {
  return (
    <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-[var(--code-bg)] p-3">
      <p className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        <Terminal className="size-3" aria-hidden /> run {run.id.slice(-8)} · log de etapas
      </p>
      {etapas.map((etapa) => {
        const Icon = ETAPA_ICONS[etapa.etapa.toLowerCase()] ?? Shuffle;
        return (
          <div key={etapa.etapa} className="flex items-start gap-2 font-mono text-[11.5px] leading-relaxed">
            <Icon className="mt-0.5 size-3.5 shrink-0 text-zinc-500" aria-hidden />
            <span className="shrink-0 text-zinc-500">[{etapa.etapa}]</span>
            <EtapaStatusIcon status={etapa.status} />
            <div className="min-w-0 flex-1">
              <span
                className={
                  etapa.status === "falha"
                    ? "text-rose-400"
                    : etapa.status === "sucesso"
                      ? "text-emerald-400"
                      : "text-amber-400"
                }
              >
                {etapa.status}
              </span>
              <span className="text-muted-foreground"> · {msFmt(etapa.duracaoMs)}</span>
              {etapa.contagem != null ? (
                <span className="text-muted-foreground"> · {int(etapa.contagem)} linhas</span>
              ) : null}
              <p className="whitespace-pre-wrap text-zinc-400">{etapa.mensagem}</p>
            </div>
          </div>
        );
      })}
      {run.erro ? (
        <p className="font-mono text-[11.5px] text-rose-400">erro: {run.erro}</p>
      ) : null}
      {run.watermarkDepois ? (
        <p className="font-mono text-[11px] text-teal-400">
          watermark: {run.watermarkAntes ? dateTimeBR(run.watermarkAntes) : "null"} →{" "}
          {dateTimeBR(run.watermarkDepois)}
        </p>
      ) : null}
    </div>
  );
}

function CheckItem({ check }: { check: QualityCheck }) {
  return (
    <li className="flex items-start gap-2">
      {check.passed ? (
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" aria-hidden />
      ) : check.severidade === "erro" ? (
        <XCircle className="mt-0.5 size-3.5 shrink-0 text-rose-500" aria-hidden />
      ) : (
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" aria-hidden />
      )}
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-zinc-300">
          {check.regra}
          <span className="rounded bg-zinc-800 px-1 py-px font-sans text-[10px] uppercase tracking-wide text-zinc-400">
            {check.categoria}
          </span>
          {!check.passed && check.severidade === "alerta" ? (
            <span className="rounded bg-amber-500/10 px-1 py-px font-sans text-[10px] uppercase tracking-wide text-amber-500">
              alerta
            </span>
          ) : null}
        </p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500">{check.detalhe}</p>
      </div>
    </li>
  );
}

function ScoreBadge({ score, compacto = false }: { score: number; compacto?: boolean }) {
  const cor =
    score === 100
      ? "text-emerald-500 dark:text-emerald-400"
      : score >= 70
        ? "text-amber-500"
        : "text-rose-500";
  return (
    <span
      className={cn(
        "font-mono font-semibold tabular-nums",
        compacto ? "text-sm" : "text-2xl",
        cor
      )}
    >
      {score}
      <span className="text-xs font-normal text-muted-foreground">/100</span>
    </span>
  );
}

function QualityPanel({
  quality,
  revalidando,
  onRevalidar,
}: {
  quality: QualityStatus | null;
  revalidando: boolean;
  onRevalidar: () => void;
}) {
  return (
    <SectionCard
      title="Qualidade de dados (gate pós-carga)"
      description="Cada carga do ETL executa regras de completude, unicidade, integridade referencial, consistência de negócio, frescor e reconciliação OLTP↔DW — com trilha de auditoria por run."
      icon={ShieldCheck}
      contentClassName="px-0 pb-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">score geral</span>
          {quality ? (
            <ScoreBadge score={quality.scoreGeral} />
          ) : (
            <Skeleton className="h-8 w-20" />
          )}
          {quality?.pipelines.some((p) => p.executadoEm) ? (
            <span className="text-[11px] text-muted-foreground">
              regras avaliadas ·{" "}
              {dateTimeBR(
                quality.pipelines.find((p) => p.executadoEm)?.executadoEm ?? null
              )}
            </span>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-2 border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
          onClick={onRevalidar}
          disabled={revalidando}
          aria-label="Revalidar agora — qualidade de todos os pipelines"
        >
          {revalidando ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden />
          )}
          {revalidando ? "Revalidando…" : "Revalidar agora"}
        </Button>
      </div>

      {!quality ? (
        <div className="grid gap-3 p-4 md:grid-cols-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 p-4 md:grid-cols-3">
          {quality.pipelines.map((p) => (
            <div
              key={p.pipeline}
              className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-zinc-200">
                  {p.pipeline}
                </span>
                {p.total > 0 ? (
                  <ScoreBadge score={p.score} compacto />
                ) : (
                  <span className="text-[11px] text-muted-foreground">sem checagens</span>
                )}
              </div>
              {p.total > 0 ? (
                <ul className="mt-2.5 space-y-2">
                  {p.checks.map((c) => (
                    <CheckItem key={c.regra} check={c} />
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  Execute este pipeline (ou revalide) para gerar as checagens.
                </p>
              )}
              {p.total > 0 ? (
                <p className="mt-2.5 border-t border-zinc-800 pt-2 text-[10.5px] text-muted-foreground">
                  {p.aprovadas}/{p.total} regras aprovadas ·{" "}
                  {p.falhasErro > 0 ? (
                    <span className="text-rose-500">{p.falhasErro} erro(s)</span>
                  ) : (
                    <span className="text-emerald-500">sem erros</span>
                  )}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function PipelineCard({
  pipeline,
  running,
  onRun,
}: {
  pipeline: Pipeline;
  running: boolean;
  onRun: (nome: string) => void;
}) {
  const ultima = pipeline.runs[0];
  return (
    <div className="flex flex-col rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-sm font-semibold text-zinc-100">{pipeline.nome}</h2>
            <EstrategiaBadge estrategia={pipeline.estrategia} />
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            {pipeline.descricao}
          </p>
        </div>
        {pipeline.ativo ? (
          <span className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] text-emerald-500 dark:text-emerald-400">
            <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden />
            ativo
          </span>
        ) : null}
      </div>

      <div className="mt-3 space-y-2 rounded-lg border bg-zinc-900/40 p-3 text-xs">
        <div className="flex items-start gap-2">
          <span className="w-14 shrink-0 text-zinc-500">fonte</span>
          <span className="min-w-0 flex-1 break-words text-zinc-300">{pipeline.fonte}</span>
        </div>
        <div className="flex items-start gap-2">
          <span className="w-14 shrink-0 text-zinc-500">alvo</span>
          <span className="min-w-0 flex-1 break-words font-mono text-[11.5px] text-emerald-500 dark:text-emerald-400">
            {pipeline.alvo}
          </span>
        </div>
        <div className="flex items-start gap-2">
          <span className="w-14 shrink-0 text-zinc-500">watermark</span>
          <span className="min-w-0 flex-1 font-mono text-[11.5px] text-teal-400">
            {pipeline.watermark ? dateTimeBR(pipeline.watermark) : "— (carga full)"}
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
        {ultima ? (
          <>
            <StatusBadge status={ultima.status} />
            <span>
              última run: {int(ultima.linhasCarregadas)} linhas · {msFmt(ultima.duracaoMs)}
            </span>
          </>
        ) : (
          <span>nenhuma execução registrada</span>
        )}
      </div>

      <Button
        size="sm"
        className="mt-3 h-9 w-full gap-2 bg-emerald-700 font-medium text-white hover:bg-emerald-800"
        disabled={running}
        onClick={() => onRun(pipeline.nome)}
        aria-label={`Executar agora — pipeline ${pipeline.nome}`}
      >
        {running ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Executando…
          </>
        ) : (
          <>
            <Play className="size-4" aria-hidden />
            Executar agora
          </>
        )}
      </Button>
    </div>
  );
}

export default function PipelinesView({ version }: { version: number }) {
  const { toast } = useToast();
  const [pipelines, setPipelines] = React.useState<Pipeline[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [running, setRunning] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [quality, setQuality] = React.useState<QualityStatus | null>(null);
  const [revalidando, setRevalidando] = React.useState(false);

  const load = React.useCallback(() => {
    let cancelled = false;
    DataApi.pipelines()
      .then((d) => {
        if (!cancelled) {
          setPipelines(d.pipelines);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => load(), [load, version]);

  const loadQuality = React.useCallback(() => {
    let cancelled = false;
    DataApi.quality()
      .then((d) => {
        if (!cancelled) setQuality(d);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => loadQuality(), [loadQuality, version]);

  const revalidar = React.useCallback(async () => {
    if (revalidando) return;
    setRevalidando(true);
    try {
      const r = await DataApi.qualityRun();
      toast({
        title: "Qualidade revalidada",
        description: `Score geral ${r.scoreGeral}/100 em ${r.relatorios.length} pipeline(s).`,
      });
      loadQuality();
    } catch (e) {
      toast({
        title: "Falha na revalidação",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setRevalidando(false);
    }
  }, [loadQuality, revalidando, toast]);

  const executar = React.useCallback(
    async (nome: string) => {
      setRunning(nome);
      try {
        const run = await DataApi.runPipeline(nome);
        toast({
          title: `Pipeline ${nome} concluído`,
          description: run.qualidade
            ? `${int(run.linhasCarregadas)} linhas em ${msFmt(run.duracaoMs)} · qualidade ${run.qualidade.score}/100.`
            : `${int(run.linhasCarregadas)} linhas carregadas em ${msFmt(run.duracaoMs)}.`,
        });
        load();
        loadQuality();
      } catch (e) {
        toast({
          title: `Falha no pipeline ${nome}`,
          description: (e as Error).message,
          variant: "destructive",
        });
      } finally {
        setRunning(null);
      }
    },
    [load, loadQuality, toast]
  );

  if (error) {
    return <ErrorState message={error} onRetry={load} />;
  }
  if (!pipelines) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-3 rounded-xl border bg-card p-4">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  const todasRuns = pipelines
    .flatMap((p) => p.runs.map((r) => ({ ...r, pipeline: p.nome })))
    .sort((a, b) => (a.inicio < b.inicio ? 1 : -1));

  return (
    <div className="space-y-4">
      <section aria-label="Pipelines" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {pipelines.map((p) => (
          <PipelineCard
            key={p.id}
            pipeline={p}
            running={running === p.nome}
            onRun={executar}
          />
        ))}
      </section>

      <QualityPanel
        quality={quality}
        revalidando={revalidando}
        onRevalidar={() => void revalidar()}
      />

      <SectionCard
        title="Histórico de execuções"
        description="Todas as runs registradas, com log de etapas de cada execução."
        icon={History}
        contentClassName="px-0 pb-0"
      >
        <DataTable
          rows={todasRuns}
          emptyMessage="Nenhuma execução registrada ainda."
          maxHeight="max-h-[28rem]"
          isExpanded={(r) => r.id === expanded}
          renderExpanded={(r) => <EtapasLog run={r} etapas={r.etapas} />}
          columns={[
            {
              key: "pipeline",
              label: "Pipeline",
              mono: true,
              render: (r) => <span className="text-zinc-200">{r.pipeline}</span>,
            },
            {
              key: "status",
              label: "Status",
              render: (r) => <StatusBadge status={r.status} />,
            },
            {
              key: "inicio",
              label: "Início",
              render: (r) => dateTimeBR(r.inicio),
            },
            {
              key: "duracao",
              label: "Duração",
              align: "right",
              render: (r) => msFmt(r.duracaoMs),
            },
            {
              key: "linhas",
              label: "Extraídas → carregadas",
              align: "right",
              render: (r) => (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  {int(r.linhasExtraidas)}
                  <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
                  <span className="font-medium text-zinc-200">{int(r.linhasCarregadas)}</span>
                </span>
              ),
            },
            {
              key: "detalhes",
              label: "",
              align: "right",
              render: (r) => (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label={expanded === r.id ? "Ocultar etapas" : "Ver etapas da execução"}
                  aria-expanded={expanded === r.id}
                  onClick={() => setExpanded(expanded === r.id ? null : r.id)}
                >
                  {expanded === r.id ? (
                    <ChevronDown className="size-4 text-zinc-400" aria-hidden />
                  ) : (
                    <ChevronRight className="size-4 text-zinc-400" aria-hidden />
                  )}
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      <SectionCard title="Como funciona a carga incremental" icon={Info} className="border-dashed">
        <p className="text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium text-zinc-300">Carga incremental por watermark:</span> o
          pipeline extrai apenas registros com{" "}
          <code className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-[11px] text-teal-400">
            updatedAt &gt; watermark
          </code>{" "}
          — o mesmo padrão de CDC (change data capture) usado em integrações ADF/Fabric. A cada
          execução bem-sucedida o watermark avança para o timestamp da extração, garantindo
          idempotência e recarga mínima em caso de falha. O pipeline{" "}
          <span className="font-mono text-[11px] text-zinc-300">dimensoes</span> usa carga full
          (dimensões pequenas e mutáveis), enquanto{" "}
          <span className="font-mono text-[11px] text-zinc-300">vendas</span> e{" "}
          <span className="font-mono text-[11px] text-zinc-300">financeiro</span> são incrementais.
        </p>
      </SectionCard>
    </div>
  );
}
