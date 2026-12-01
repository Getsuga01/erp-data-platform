"use client";

// Shell da ERP Data Platform — sidebar (desktop), bottom nav (mobile), footer e seed.

import * as React from "react";
import {
  Bot,
  BrainCircuit,
  Database,
  Gauge,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  Moon,
  Plug,
  RefreshCw,
  ShieldCheck,
  Sun,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";

import { useToast } from "@/hooks/use-toast";
import { DataApi, int } from "@/lib/client/dataplatform";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import OverviewView from "@/components/dataplatform/views/overview-view";
import PipelinesView from "@/components/dataplatform/views/pipelines-view";
import WarehouseView from "@/components/dataplatform/views/warehouse-view";
import CopilotView from "@/components/dataplatform/views/copilot-view";
import ProtheusView from "@/components/dataplatform/views/protheus-view";
import PerformanceView from "@/components/dataplatform/views/performance-view";
import LgpdView from "@/components/dataplatform/views/lgpd-view";
import McpView from "@/components/dataplatform/views/mcp-view";

interface ViewDef {
  id: string;
  label: string;
  short: string;
  subtitle: string;
  icon: LucideIcon;
  mobile?: boolean;
  render: (version: number) => React.ReactNode;
}

const VIEWS: ViewDef[] = [
  {
    id: "overview",
    label: "Visão Geral",
    short: "Geral",
    subtitle: "KPIs do mês, receita e margem 12 meses, aging, tops e saúde dos pipelines.",
    icon: LayoutDashboard,
    mobile: true,
    render: (v) => <OverviewView version={v} />,
  },
  {
    id: "pipelines",
    label: "Pipelines",
    short: "Pipelines",
    subtitle: "ETL incremental por watermark — execute cargas e inspecione cada etapa.",
    icon: Workflow,
    mobile: true,
    render: (v) => <PipelinesView version={v} />,
  },
  {
    id: "warehouse",
    label: "Warehouse",
    short: "DW",
    subtitle: "Modelo dimensional (star schema) e console SQL somente-leitura.",
    icon: Database,
    render: (v) => <WarehouseView version={v} />,
  },
  {
    id: "copilot",
    label: "Copiloto de Dados",
    short: "Copiloto",
    subtitle: "Text-to-SQL com IA: pergunte em português e receba SQL + análise.",
    icon: BrainCircuit,
    mobile: true,
    render: () => <CopilotView />,
  },
  {
    id: "protheus",
    label: "Integração Protheus",
    short: "Protheus",
    subtitle: "Mapa ERP → DW, testador da API REST estilo TOTVS e exemplos ADVPL/TL++.",
    icon: Plug,
    render: () => <ProtheusView />,
  },
  {
    id: "performance",
    label: "Performance SQL",
    short: "Perf.",
    subtitle: "Estudo de caso: de 42,3 s para 0,9 s em tabela de 500 GB particionada.",
    icon: Gauge,
    render: () => <PerformanceView />,
  },
  {
    id: "lgpd",
    label: "LGPD",
    short: "LGPD",
    subtitle: "Inventário de dados, painel do titular (DSAR) e trilha de auditoria.",
    icon: ShieldCheck,
    mobile: true,
    render: (v) => <LgpdView version={v} />,
  },
  {
    id: "mcp",
    label: "MCP & Agentes",
    short: "MCP",
    subtitle: "Playground do Model Context Protocol para Claude Code, Cursor e afins.",
    icon: Bot,
    mobile: true,
    render: () => <McpView />,
  },
];

function Logo({ compacto = false }: { compacto?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-emerald-800 bg-emerald-950 text-emerald-400"
        aria-hidden
      >
        <Database className="size-4" />
      </span>
      {!compacto ? (
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold leading-tight text-zinc-100">
            ERP Data Platform
          </p>
          <p className="text-[10.5px] leading-tight text-zinc-500">ERP → DW → IA</p>
        </div>
      ) : null}
    </div>
  );
}

function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label="Alternar tema claro/escuro"
      className={cn("h-8 w-8 p-0 text-zinc-400 hover:text-zinc-200", className)}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      {mounted && resolvedTheme === "light" ? (
        <Moon className="size-4" aria-hidden />
      ) : (
        <Sun className="size-4" aria-hidden />
      )}
    </Button>
  );
}

function RecarregarDados({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const [seeding, setSeeding] = React.useState(false);

  const recarregar = React.useCallback(async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      const r = await DataApi.seed();
      toast({
        title: "Dados recriados",
        description: `OLTP: ${int(r.oltp.pedidos)} pedidos · DW: ${int(r.warehouse.fat_vendas)} linhas em fat_vendas e ${int(r.warehouse.fat_financeiro)} em fat_financeiro.`,
      });
      onDone();
    } catch (e) {
      toast({
        title: "Falha ao recarregar dados",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setSeeding(false);
    }
  }, [onDone, seeding, toast]);

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={seeding}
          className="h-7 w-full gap-1.5 px-2 text-[11px] text-zinc-400 hover:text-zinc-200"
          aria-label="Recarregar dados de demonstração"
        >
          {seeding ? (
            <Loader2 className="size-3 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-3" aria-hidden />
          )}
          {seeding ? "Recriando (~8 s)…" : "Recarregar dados"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="border-zinc-800 bg-zinc-900 sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Recriar todos os dados de demonstração?</AlertDialogTitle>
          <AlertDialogDescription className="leading-relaxed">
            O seed recria o ERP (pedidos, itens, títulos), executa os três pipelines de ETL e
            reconstrói o warehouse. Leva cerca de 8 segundos; os dados atuais são descartados.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="border-zinc-700 bg-transparent text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100">
            Cancelar
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-emerald-700 text-white hover:bg-emerald-800"
            onClick={() => void recarregar()}
          >
            Recriar dados
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function NavItem({
  view,
  ativa,
  onClick,
  className,
}: {
  view: ViewDef;
  ativa: boolean;
  onClick: () => void;
  className?: string;
}) {
  const Icon = view.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={ativa ? "page" : undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
        ativa
          ? "bg-emerald-500/10 text-emerald-500 dark:text-emerald-400"
          : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200",
        className
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{view.label}</span>
    </button>
  );
}

export default function DataPlatformShell() {
  const [ativa, setAtiva] = React.useState("overview");
  const [version, setVersion] = React.useState(1);
  const [maisAberto, setMaisAberto] = React.useState(false);

  const view = VIEWS.find((v) => v.id === ativa) ?? VIEWS[0];
  const mobileViews = VIEWS.filter((v) => v.mobile);
  const bumpVersion = React.useCallback(() => setVersion((v) => v + 1), []);

  const irPara = React.useCallback((id: string) => {
    setAtiva(id);
    setMaisAberto(false);
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Sidebar (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-zinc-800 bg-zinc-950 lg:flex dark:border-zinc-800">
        <div className="flex h-16 shrink-0 items-center border-b border-zinc-800 px-4">
          <Logo />
        </div>
        <nav aria-label="Navegação principal" className="scrollbar-thin flex-1 space-y-1 overflow-y-auto p-3">
          {VIEWS.map((v) => (
            <NavItem
              key={v.id}
              view={v}
              ativa={v.id === ativa}
              onClick={() => irPara(v.id)}
            />
          ))}
        </nav>
        <div className="space-y-2 border-t border-zinc-800 p-3">
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
            <p className="text-[11px] font-medium text-zinc-300">
              Dados fictícios de demonstração
            </p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-zinc-500">
              Indústria de embalagens · receita mensal ~R$ 40 mi
            </p>
            <RecarregarDados onDone={bumpVersion} />
          </div>
          <div className="flex items-center justify-between px-1">
            <span className="text-[10.5px] text-muted-foreground">tema escuro / claro</span>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      {/* Header mobile */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950/95 px-4 backdrop-blur lg:hidden">
        <Logo />
        <ThemeToggle />
      </header>

      {/* Conteúdo */}
      <div className="flex flex-1 flex-col lg:pl-60">
        <main className="flex-1 px-4 py-5 lg:px-8 lg:py-6">
          <div className="mx-auto w-full max-w-7xl">
            <header className="mb-5">
              <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
                {view.label}
              </h1>
              <p className="mt-0.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                {view.subtitle}
              </p>
            </header>
            {view.render(version)}
          </div>
        </main>

        <footer className="mt-auto border-t border-zinc-800 px-4 py-3 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:px-8 lg:pb-3">
          <p className="mx-auto max-w-7xl text-[11px] leading-relaxed text-muted-foreground">
            ERP Data Platform — plataforma de demonstração com dados fictícios · integração ERP →
            data warehouse → BI + IA · Next.js · Prisma · recharts
          </p>
        </footer>
      </div>

      {/* Bottom nav (mobile) */}
      <nav
        aria-label="Navegação mobile"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-zinc-800 bg-zinc-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {mobileViews.map((v) => {
          const Icon = v.icon;
          const ativaView = v.id === ativa;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => irPara(v.id)}
              aria-current={ativaView ? "page" : undefined}
              aria-label={v.label}
              className={cn(
                "flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 transition-colors",
                ativaView ? "text-emerald-500 dark:text-emerald-400" : "text-zinc-500 hover:text-zinc-300"
              )}
            >
              <Icon className="size-5" aria-hidden />
              <span className="text-[10px] font-medium leading-none">{v.short}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMaisAberto(true)}
          aria-label="Mais views"
          aria-expanded={maisAberto}
          className={cn(
            "flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 transition-colors",
            !VIEWS.some((v) => v.id === ativa && v.mobile)
              ? "text-emerald-500 dark:text-emerald-400"
              : "text-zinc-500 hover:text-zinc-300"
          )}
        >
          <LayoutGrid className="size-5" aria-hidden />
          <span className="text-[10px] font-medium leading-none">Mais</span>
        </button>
      </nav>

      {/* Sheet "mais" (mobile) */}
      <Sheet open={maisAberto} onOpenChange={setMaisAberto}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl border-zinc-800 bg-zinc-950 px-4 pb-8 pt-2"
        >
          <SheetHeader className="pb-1 text-left">
            <SheetTitle className="text-sm text-zinc-200">Todas as views</SheetTitle>
            <SheetDescription className="sr-only">
              Escolha uma das oito views da plataforma de dados.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {VIEWS.map((v) => (
              <NavItem
                key={v.id}
                view={v}
                ativa={v.id === ativa}
                onClick={() => irPara(v.id)}
                className="border border-zinc-800 bg-zinc-900/50"
              />
            ))}
          </div>
          <div className="mt-3 border-t border-zinc-800 pt-3">
            <RecarregarDados onDone={bumpVersion} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
