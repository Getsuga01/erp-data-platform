"use client";

// Visão Geral — dashboard executivo do data warehouse.

import * as React from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from "recharts";
import {
  CalendarClock,
  CircleDollarSign,
  Landmark,
  Layers,
  Package,
  ReceiptText,
  ShoppingCart,
  TrendingUp,
  Users,
  Workflow,
} from "lucide-react";

import {
  CHART_COLORS,
  BarraProporcional,
  ChartSkeleton,
  Chip,
  DataTable,
  ErrorState,
  KpiCard,
  KpiSkeletonRow,
  ListSkeleton,
  SectionCard,
  StatusBadge,
} from "@/components/dataplatform/bits";
import {
  brl,
  brlCompact,
  dateBR,
  int,
  mesAnoLabel,
  msFmt,
  pct,
  unidadeCurta,
  type DashboardData,
  type ReceitaMensal,
  DataApi,
} from "@/lib/client/dataplatform";
import { Badge } from "@/components/ui/badge";

const AGING_COLORS: Record<string, string> = {
  "A vencer": CHART_COLORS.emerald,
  "1–30 dias": CHART_COLORS.amber,
  "31–60 dias": CHART_COLORS.amberDark,
  "Acima de 60 dias": CHART_COLORS.rose,
};

function mesAnteriorLabel(mesAno: string): string {
  const [ano, mes] = mesAno.split("-").map(Number);
  const prev = mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, "0")}`;
  return mesAnoLabel(prev);
}

function TooltipBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      {children}
    </div>
  );
}

function DotLegend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <span className="size-2 rounded-[2px]" style={{ backgroundColor: color }} aria-hidden />
      {label}
    </span>
  );
}

function ReceitaTooltip({
  active,
  payload,
  label,
}: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as ReceitaMensal | undefined;
  if (!row) return null;
  return (
    <TooltipBox>
      <p className="mb-1 font-medium text-zinc-200">{mesAnoLabel(row.mesAno)}</p>
      <p className="flex items-center gap-2 text-zinc-300">
        <span className="size-2 rounded-[2px] bg-emerald-500" aria-hidden />
        Receita <span className="ml-auto font-medium text-zinc-100 tabular-nums">{brl(row.receita)}</span>
      </p>
      <p className="mt-0.5 flex items-center gap-2 text-zinc-300">
        <span className="size-2 rounded-[2px] bg-teal-400" aria-hidden />
        Margem <span className="ml-auto font-medium text-zinc-100 tabular-nums">{brl(row.margem)}</span>
      </p>
      <p className="mt-0.5 text-zinc-400">
        Margem líquida <span className="font-medium text-teal-300 tabular-nums">{pct(row.margemPct)}</span>
      </p>
    </TooltipBox>
  );
}

function UnidadeTooltip({ active, payload }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as { unidade: string; receita: number; margemPct: number } | undefined;
  if (!row) return null;
  return (
    <TooltipBox>
      <p className="mb-1 font-medium text-zinc-200">{row.unidade}</p>
      <p className="text-zinc-300">
        Receita <span className="ml-2 font-medium text-zinc-100 tabular-nums">{brl(row.receita)}</span>
      </p>
      <p className="text-zinc-300">
        Margem <span className="ml-2 font-medium text-emerald-400 tabular-nums">{pct(row.margemPct)}</span>
      </p>
    </TooltipBox>
  );
}

function AgingTooltip({ active, payload }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as { faixa: string; valor: number; titulos: number } | undefined;
  if (!row) return null;
  return (
    <TooltipBox>
      <p className="mb-1 font-medium text-zinc-200">{row.faixa}</p>
      <p className="text-zinc-300">
        Valor <span className="ml-2 font-medium text-zinc-100 tabular-nums">{brl(row.valor)}</span>
      </p>
      <p className="text-zinc-300">
        Títulos <span className="ml-2 font-medium text-zinc-100 tabular-nums">{int(row.titulos)}</span>
      </p>
    </TooltipBox>
  );
}

const miTick = (v: number) => `${Math.round(v / 1_000_000)} mi`;

export default function OverviewView({ version }: { version: number }) {
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    let cancelled = false;
    DataApi.dashboard()
      .then((d) => {
        if (!cancelled) {
          setData(d);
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

  if (error) {
    return <ErrorState message={error} onRetry={load} />;
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <KpiSkeletonRow />
        <ChartSkeleton className="h-80" />
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
      </div>
    );
  }

  const { kpis } = data;
  const maxCliente = data.topClientes[0]?.receita ?? 1;
  const maxProduto = data.topProdutos[0]?.receita ?? 1;
  const totalAgingTitulos = data.aging.reduce((acc, f) => acc + f.titulos, 0);

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <section aria-label="Indicadores do mês" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <KpiCard
          label="Receita do mês"
          value={brlCompact(kpis.receitaMes)}
          icon={CircleDollarSign}
          delta={kpis.deltaReceitaPct}
          deltaLabel={`vs ${mesAnteriorLabel(kpis.mesAno)}`}
          tooltip={
            <>
              Mês corrente parcial: KPIs do último mês fechado ({mesAnoLabel(kpis.mesAno)}).
              {" "}Valor cheio: {brl(kpis.receitaMes)}.
            </>
          }
        />
        <KpiCard
          label="Pedidos"
          value={int(kpis.pedidosMes)}
          icon={ShoppingCart}
          sub={<span>faturados em {mesAnoLabel(kpis.mesAno)}</span>}
          tooltip={`Referência: último mês fechado (${mesAnoLabel(kpis.mesAno)}).`}
        />
        <KpiCard
          label="Ticket médio"
          value={brlCompact(kpis.ticketMedio)}
          icon={ReceiptText}
          sub={<span>margem {pct(kpis.margemPct)}</span>}
          tooltip={`Ticket médio = receita ÷ pedidos. Valor cheio: ${brl(kpis.ticketMedio)}.`}
        />
        <KpiCard
          label="A receber"
          value={brlCompact(kpis.aReceber)}
          icon={Landmark}
          sub={
            <span className="text-amber-500 dark:text-amber-400">
              {brlCompact(kpis.aReceberEmAtraso)} em atraso · {int(kpis.titulosEmAtraso)} títulos
            </span>
          }
          tooltip={`Saldo total em aberto: ${brl(kpis.aReceber)}, dos quais ${brl(kpis.aReceberEmAtraso)} estão vencidos.`}
        />
        <KpiCard
          label="DSO"
          value={kpis.dso == null ? '—' : `${kpis.dso.toFixed(1).replace(".", ",")} dias`}
          icon={CalendarClock}
          sub={<span>prazo médio de recebimento</span>}
          tooltip="Days Sales Outstanding: tempo médio entre a emissão da nota e a entrada do dinheiro."
        />
      </section>

      {/* Receita 12m */}
      <SectionCard
        title="Receita e margem — últimos 12 meses"
        description="Fato de vendas consolidado por mês (fat_vendas × dim_tempo)."
        icon={TrendingUp}
        action={
          <div className="flex items-center gap-3">
            <DotLegend color={CHART_COLORS.emerald} label="Receita" />
            <DotLegend color={CHART_COLORS.teal} label="Margem %" />
          </div>
        }
      >
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data.receita12m} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="gradReceita" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART_COLORS.emerald} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={CHART_COLORS.emerald} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="mesAno"
                tickFormatter={mesAnoLabel}
                tick={{ fill: CHART_COLORS.zinc500, fontSize: 11 }}
                axisLine={{ stroke: CHART_COLORS.grid }}
                tickLine={false}
              />
              <YAxis
                yAxisId="receita"
                tickFormatter={miTick}
                tick={{ fill: CHART_COLORS.zinc500, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={46}
              />
              <YAxis
                yAxisId="margem"
                orientation="right"
                domain={[30, 40]}
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fill: CHART_COLORS.zinc500, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={36}
              />
              <RechartsTooltip
                content={<ReceitaTooltip />}
                cursor={{ stroke: CHART_COLORS.zinc400, strokeDasharray: "3 3" }}
              />
              <Area
                yAxisId="receita"
                type="monotone"
                dataKey="receita"
                stroke={CHART_COLORS.emerald}
                strokeWidth={2}
                fill="url(#gradReceita)"
                activeDot={{ r: 4, fill: CHART_COLORS.emerald, stroke: "#09090b", strokeWidth: 2 }}
              />
              <Line
                yAxisId="margem"
                type="monotone"
                dataKey="margemPct"
                stroke={CHART_COLORS.teal}
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
                activeDot={{ r: 3, fill: CHART_COLORS.teal, stroke: "#09090b", strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        {kpis.mesParcial ? (
          <p className="mt-2 text-[11px] text-muted-foreground">
            {mesAnoLabel(data.receita12m[data.receita12m.length - 1]?.mesAno ?? "")} aparece
            parcial — carga incremental do mês em andamento. Os KPIs acima referem-se ao último
            mês fechado ({mesAnoLabel(kpis.mesAno)}).
          </p>
        ) : null}
      </SectionCard>

      {/* Unidades + Aging */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Receita por unidade"
          description="Volume acumulado do período por filial (dim_unidade)."
          icon={Layers}
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.unidades} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="unidade"
                  tickFormatter={unidadeCurta}
                  tick={{ fill: CHART_COLORS.zinc500, fontSize: 11 }}
                  axisLine={{ stroke: CHART_COLORS.grid }}
                  tickLine={false}
                  interval={0}
                />
                <YAxis
                  tickFormatter={miTick}
                  tick={{ fill: CHART_COLORS.zinc500, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={46}
                />
                <RechartsTooltip
                  content={<UnidadeTooltip />}
                  cursor={{ fill: CHART_COLORS.cursor }}
                />
                <Bar
                  dataKey="receita"
                  fill={CHART_COLORS.emerald}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={56}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="Aging de recebíveis"
          description={`Carteira de títulos a receber por faixa de atraso — ${int(totalAgingTitulos)} títulos analisados.`}
          icon={Landmark}
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.aging}
                layout="vertical"
                margin={{ top: 4, right: 52, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke={CHART_COLORS.grid} strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={miTick}
                  tick={{ fill: CHART_COLORS.zinc500, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="faixa"
                  width={84}
                  tickFormatter={(v: string) => (v === "Acima de 60 dias" ? "+60 dias" : v)}
                  tick={{ fill: CHART_COLORS.zinc400, fontSize: 11 }}
                  axisLine={{ stroke: CHART_COLORS.grid }}
                  tickLine={false}
                />
                <RechartsTooltip
                  content={<AgingTooltip />}
                  cursor={{ fill: CHART_COLORS.cursor }}
                />
                <Bar dataKey="valor" radius={[0, 4, 4, 0]} maxBarSize={26}>
                  {data.aging.map((f) => (
                    <Cell key={f.faixa} fill={AGING_COLORS[f.faixa] ?? CHART_COLORS.zinc400} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {data.aging.map((f) => (
              <Chip key={f.faixa} className="border-zinc-800 bg-transparent">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: AGING_COLORS[f.faixa] ?? CHART_COLORS.zinc400 }}
                  aria-hidden
                />
                {f.faixa}: <span className="tabular-nums text-zinc-200">{int(f.titulos)}</span> títulos
              </Chip>
            ))}
          </div>
        </SectionCard>
      </div>

      {/* Top clientes + produtos */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Top clientes"
          description="Maiores receitas acumuladas do período (dim_cliente)."
          icon={Users}
        >
          <ul className="space-y-3.5">
            {data.topClientes.map((c) => (
              <li key={c.cliente}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[13px] text-zinc-200">{c.cliente}</span>
                    <Badge
                      variant="outline"
                      className="hidden shrink-0 border-zinc-700 bg-zinc-800/40 text-[10px] text-zinc-400 sm:inline-flex"
                    >
                      {c.segmento}
                    </Badge>
                  </div>
                  <span className="shrink-0 text-[13px] font-medium tabular-nums text-emerald-500 dark:text-emerald-400">
                    {brlCompact(c.receita)}
                  </span>
                </div>
                <BarraProporcional
                  className="mt-1.5"
                  pct={(c.receita / maxCliente) * 100}
                />
              </li>
            ))}
          </ul>
        </SectionCard>

        <SectionCard
          title="Top produtos"
          description="Produtos com maior receita acumulada (dim_produto)."
          icon={Package}
        >
          <ul className="space-y-3.5">
            {data.topProdutos.map((p) => (
              <li key={p.produto}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-[13px] text-zinc-200">{p.produto}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {p.categoria} · <span className="tabular-nums">{int(p.quantidade)}</span> un.
                    </span>
                  </div>
                  <span className="shrink-0 text-[13px] font-medium tabular-nums text-emerald-500 dark:text-emerald-400">
                    {brlCompact(p.receita)}
                  </span>
                </div>
                <BarraProporcional
                  className="mt-1.5"
                  pct={(p.receita / maxProduto) * 100}
                  barClassName="bg-gradient-to-r from-teal-600 to-teal-400"
                />
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>

      {/* Vencimentos + pipelines */}
      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard
          title="Próximos vencimentos (30 dias)"
          description="Títulos a receber ordenados por data de vencimento."
          icon={CalendarClock}
          className="lg:col-span-2"
          contentClassName="px-0 pb-0"
        >
          <DataTable
            rows={data.vencimentos}
            maxHeight="max-h-72"
            columns={[
              {
                key: "titulo",
                label: "Título",
                mono: true,
                render: (r) => <span className="text-zinc-300">{r.titulo}</span>,
              },
              { key: "cliente", label: "Cliente" },
              {
                key: "vencimento",
                label: "Vencimento",
                render: (r) => dateBR(r.vencimento),
              },
              {
                key: "valor",
                label: "Valor",
                align: "right",
                render: (r) => (
                  <span className="font-medium text-zinc-200">{brl(r.valor)}</span>
                ),
              },
            ]}
          />
        </SectionCard>

        <SectionCard
          title="Saúde dos pipelines"
          description="Última execução de cada pipeline de ETL."
          icon={Workflow}
        >
          <div className="space-y-2.5">
            {data.pipelines.map((p) => (
              <div
                key={p.nome}
                className="flex items-center justify-between gap-2 rounded-lg border bg-zinc-900/40 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={
                        p.ultimaRun?.status === "falha"
                          ? "size-2 shrink-0 rounded-full bg-rose-500"
                          : "size-2 shrink-0 animate-pulse rounded-full bg-emerald-500"
                      }
                      aria-hidden
                    />
                    <span className="truncate font-mono text-xs text-zinc-200">{p.nome}</span>
                    <StatusBadge status={p.ultimaRun?.status ?? "pendente"} />
                  </div>
                  <p className="mt-1 pl-4 text-[11px] text-muted-foreground tabular-nums">
                    {int(p.ultimaRun?.linhasCarregadas ?? 0)} linhas · {msFmt(p.ultimaRun?.duracaoMs ?? 0)}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Execuções completas, watermarks e etapas (extract → transform → load) na aba{" "}
            <span className="text-zinc-300">Pipelines</span>.
          </p>
        </SectionCard>
      </div>
    </div>
  );
}
