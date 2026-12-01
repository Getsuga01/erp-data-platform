"use client";

// LGPD — inventário de dados, painel do titular (DSAR) e trilha de auditoria.

import * as React from "react";
import {
  ChevronRight,
  ChevronsUpDown,
  ClipboardList,
  EyeOff,
  Fingerprint,
  Loader2,
  ScrollText,
  Search,
  ShieldCheck,
  User,
} from "lucide-react";

import { useToast } from "@/hooks/use-toast";
import {
  Chip,
  DataTable,
  ErrorState,
  KpiCard,
  SectionCard,
} from "@/components/dataplatform/bits";
import {
  DataApi,
  brl,
  dateBR,
  dateTimeBR,
  int,
  type LgpdAuditoria,
  type LgpdCatalogo,
  type LgpdExamples,
  type LgpdSubject,
} from "@/lib/client/dataplatform";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

function ClassificacaoBadge({ classificacao }: { classificacao: string }) {
  const cls =
    classificacao === "sensível"
      ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
      : classificacao === "pessoal"
        ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "border-zinc-700 bg-zinc-800/40 text-zinc-400";
  return (
    <Badge variant="outline" className={`text-[10.5px] ${cls}`}>
      {classificacao}
    </Badge>
  );
}

function TabelaColapsavel({
  titulo,
  contador,
  children,
}: {
  titulo: string;
  contador: number;
  children: React.ReactNode;
}) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 rounded-lg border bg-zinc-900/40 px-3 py-2.5 text-left transition-colors hover:bg-zinc-900/70">
        <span className="flex items-center gap-2 text-[13px] font-medium text-zinc-200">
          {titulo}
          <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[11px] tabular-nums text-zinc-400">
            {int(contador)}
          </span>
        </span>
        <ChevronsUpDown
          className="size-4 text-zinc-500 transition-transform group-data-[state=open]:rotate-180"
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">{children}</CollapsibleContent>
    </Collapsible>
  );
}

export default function LgpdView({ version }: { version: number }) {
  const { toast } = useToast();
  const [catalogo, setCatalogo] = React.useState<LgpdCatalogo | null>(null);
  const [auditoria, setAuditoria] = React.useState<LgpdAuditoria | null>(null);
  const [examples, setExamples] = React.useState<LgpdExamples | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [documento, setDocumento] = React.useState("");
  const [subject, setSubject] = React.useState<LgpdSubject | null>(null);
  const [subjectLoading, setSubjectLoading] = React.useState(false);
  const [subjectError, setSubjectError] = React.useState<string | null>(null);
  const [anonLoading, setAnonLoading] = React.useState(false);
  const [confirmarAnon, setConfirmarAnon] = React.useState(false);

  const load = React.useCallback(() => {
    let cancelled = false;
    setError(null);
    Promise.all([
      DataApi.lgpdCatalogo(),
      DataApi.lgpdAuditoria(),
      DataApi.lgpdExamples(),
    ])
      .then(([cat, aud, ex]) => {
        if (cancelled) return;
        setCatalogo(cat);
        setAuditoria(aud);
        setExamples(ex);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => load(), [load, version]);

  const exportar = React.useCallback(async () => {
    const doc = documento.trim();
    if (!doc || subjectLoading) return;
    setSubjectLoading(true);
    setSubjectError(null);
    setSubject(null);
    try {
      const s = await DataApi.lgpdSubject(doc);
      setSubject(s);
    } catch (e) {
      setSubjectError((e as Error).message);
    } finally {
      setSubjectLoading(false);
    }
  }, [documento, subjectLoading]);

  const anonimizar = React.useCallback(async () => {
    const doc = documento.trim();
    if (!doc || anonLoading) return;
    setAnonLoading(true);
    try {
      const r = await DataApi.lgpdAnonymize(doc);
      toast({
        title: `Titular ${r.titular} anonimizado`,
        description: r.nota,
      });
      // revalida auditoria + painel do titular
      DataApi.lgpdAuditoria().then(setAuditoria).catch(() => undefined);
      DataApi.lgpdSubject(doc)
        .then(setSubject)
        .catch(() => undefined);
    } catch (e) {
      toast({
        title: "Não foi possível anonimizar",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setAnonLoading(false);
      setConfirmarAnon(false);
    }
  }, [anonLoading, documento, toast]);

  if (error) {
    return <ErrorState message={error} onRetry={load} />;
  }

  const docPreenchido = documento.trim().length > 0;

  return (
    <div className="space-y-4">
      {/* Resumo */}
      <section aria-label="Resumo de governança" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard
          label="Itens inventariados"
          value={catalogo ? int(catalogo.resumo.itens) : "…"}
          icon={ClipboardList}
          sub={<span>rota de dados mapeada</span>}
        />
        <KpiCard
          label="Dados pessoais"
          value={catalogo ? int(catalogo.resumo.dadosPessoais) : "…"}
          icon={User}
          sub={<span>com base legal definida</span>}
        />
        <KpiCard
          label="Dados sensíveis"
          value={catalogo ? int(catalogo.resumo.dadosSensiveis) : "…"}
          icon={Fingerprint}
          sub={<span>nenhum no warehouse</span>}
        />
        <KpiCard
          label="Eventos de auditoria"
          value={auditoria ? int(auditoria.eventos.length) : "…"}
          icon={ScrollText}
          sub={<span>acessos e anonimizações</span>}
        />
      </section>

      {/* Inventário */}
      <SectionCard
        title="Inventário de dados (art. 38, LGPD)"
        description="Dados tratados pela plataforma, finalidade, base legal, retenção e controles — o CNPJ/CPF nunca é carregado ao warehouse (minimização)."
        icon={ShieldCheck}
        contentClassName="px-0 pb-0"
      >
        {catalogo ? (
          <DataTable
            rows={catalogo.inventario}
            maxHeight="max-h-96"
            columns={[
              {
                key: "campo",
                label: "Tabela.campo",
                mono: true,
                render: (r) => (
                  <span className="text-zinc-300">
                    {r.tabela}.{r.campo}
                  </span>
                ),
              },
              {
                key: "classificacao",
                label: "Classificação",
                render: (r) => <ClassificacaoBadge classificacao={r.classificacao} />,
              },
              { key: "dado", label: "Dado" },
              {
                key: "finalidade",
                label: "Finalidade",
                render: (r) => (
                  <span className="whitespace-normal text-muted-foreground">{r.finalidade}</span>
                ),
              },
              {
                key: "baseLegal",
                label: "Base legal",
                render: (r) => (
                  <span className="whitespace-normal text-muted-foreground">{r.baseLegal}</span>
                ),
              },
              {
                key: "retencao",
                label: "Retenção",
                render: (r) => (
                  <span className="whitespace-normal text-muted-foreground">{r.retencao}</span>
                ),
              },
              {
                key: "controle",
                label: "Controle",
                render: (r) => (
                  <span className="whitespace-normal text-muted-foreground">{r.controle}</span>
                ),
              },
            ]}
          />
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">Carregando inventário…</p>
        )}
      </SectionCard>

      {/* DSAR */}
      <SectionCard
        title="Painel do titular (DSAR)"
        description="Direitos de acesso (exportação) e de exclusão (anonimização) — fluxos exigidos pelo art. 18 da LGPD, com trilha de auditoria automática."
        icon={User}
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            value={documento}
            onChange={(e) => setDocumento(e.target.value)}
            placeholder="Documento do titular (ex.: 12.000.000/0059-79)"
            aria-label="Documento do titular"
            className="h-9 flex-1 border-zinc-800 bg-zinc-950/60 font-mono text-[13px] focus-visible:ring-emerald-500/40"
          />
          <Button
            size="sm"
            variant="outline"
            className="h-9 gap-2 border-teal-500/40 text-teal-400 hover:bg-teal-500/10 hover:text-teal-300"
            onClick={exportar}
            disabled={!docPreenchido || subjectLoading}
            aria-label="Exportar dados (acesso) — direito do titular"
          >
            {subjectLoading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Search className="size-4" aria-hidden />
            )}
            {subjectLoading ? "Consultando…" : "Exportar dados (acesso)"}
          </Button>

          <AlertDialog open={confirmarAnon} onOpenChange={setConfirmarAnon}>
            <AlertDialogTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-2 border-rose-500/40 text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                disabled={!docPreenchido || anonLoading}
                aria-label="Anonimizar (esquecimento) — direito ao esquecimento"
              >
                {anonLoading ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <EyeOff className="size-4" aria-hidden />
                )}
                {anonLoading ? "Anonimizando (~8 s)…" : "Anonimizar (esquecimento)"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="border-zinc-800 bg-zinc-900 sm:max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle>Anonimizar o titular deste documento?</AlertDialogTitle>
                <AlertDialogDescription className="leading-relaxed">
                  A anonimização remove nome, documento e vínculos identificáveis nas camadas OLTP
                  e no warehouse (o ETL é reexecutado). Registros fiscais agregados são preservados
                  por obrigação legal (art. 11 do CTN): nenhum valor financeiro é perdido, apenas a
                  associação ao titular. A ação é irreversível e registrada na trilha de auditoria.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel
                  disabled={anonLoading}
                  className="border-zinc-700 bg-transparent text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
                >
                  Cancelar
                </AlertDialogCancel>
                <AlertDialogAction
                  className="bg-rose-600 text-white hover:bg-rose-500"
                  disabled={anonLoading}
                  onClick={(e) => {
                    e.preventDefault();
                    void anonimizar();
                  }}
                >
                  {anonLoading ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      Anonimizando (~8 s)…
                    </span>
                  ) : (
                    "Confirmar anonimização"
                  )}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        {examples ? (
          <div className="mt-3">
            <p className="mb-1.5 text-[11px] text-muted-foreground">
              Titulares de exemplo (dados fictícios):
            </p>
            <div className="flex flex-wrap gap-2">
              {examples.exemplos.map((ex) => (
                <button
                  key={ex.documento}
                  type="button"
                  onClick={() => setDocumento(ex.documento)}
                  className="group flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5 text-xs transition-colors hover:border-emerald-500/40"
                >
                  <span className="text-zinc-300 group-hover:text-emerald-500 dark:group-hover:text-emerald-400">
                    {ex.nome}
                  </span>
                  <span className="font-mono text-[10.5px] text-zinc-500">{ex.documento}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {subjectError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-muted-foreground"
          >
            <span className="font-medium text-amber-600 dark:text-amber-400">
              Titular não encontrado:
            </span>{" "}
            {subjectError}
          </div>
        ) : null}

        {subject ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border bg-zinc-900/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 dark:text-emerald-400">
                    <User className="size-4" aria-hidden />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-zinc-100">{subject.titular.nome}</p>
                    <p className="font-mono text-[11px] text-zinc-500">
                      {subject.titular.codigo} · {subject.titular.documento}
                    </p>
                  </div>
                </div>
                {subject.titular.anonimizado ? (
                  <Badge
                    variant="outline"
                    className="border-zinc-600 bg-zinc-800/50 text-zinc-400"
                  >
                    <EyeOff className="size-3" aria-hidden />
                    titular anonimizado
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  >
                    ativo
                  </Badge>
                )}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3 lg:grid-cols-4">
                {[
                  ["Segmento", subject.titular.segmento],
                  ["Cidade", `${subject.titular.cidade}/${subject.titular.uf}`],
                  ["Vendedor", subject.titular.vendedor],
                  ["Unidade", subject.titular.unidade],
                  ["Cliente desde", dateBR(subject.titular.clienteDesde)],
                ].map(([label, valor]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-[10.5px] uppercase tracking-wider text-zinc-500">{label}</dt>
                    <dd className="mt-0.5 truncate text-zinc-300">{valor}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-zinc-800 pt-3 sm:grid-cols-4">
                {[
                  ["Pedidos (hist.)", int(subject.resumo.pedidos)],
                  ["Receita histórica", brl(subject.resumo.totalHistorico)],
                  ["Títulos (hist.)", int(subject.resumo.titulos)],
                  ["Saldo em aberto", brl(subject.resumo.saldoAberto)],
                ].map(([label, valor]) => (
                  <div key={label}>
                    <p className="text-[10.5px] uppercase tracking-wider text-zinc-500">{label}</p>
                    <p className="mt-0.5 text-[13px] font-medium tabular-nums text-zinc-200">
                      {valor}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <TabelaColapsavel titulo="Pedidos do titular" contador={subject.pedidos.length}>
              <DataTable
                rows={subject.pedidos}
                maxHeight="max-h-72"
                columns={[
                  {
                    key: "numero",
                    label: "Pedido",
                    mono: true,
                    render: (r) => <span className="text-zinc-300">{r.numero}</span>,
                  },
                  {
                    key: "status",
                    label: "Status",
                    render: (r) => (
                      <span className={r.status === "aberto" ? "text-amber-500" : "text-zinc-300"}>
                        {r.status}
                      </span>
                    ),
                  },
                  { key: "emissao", label: "Emissão", render: (r) => dateBR(r.emissao) },
                  { key: "condicao", label: "Condição" },
                  {
                    key: "itens",
                    label: "Itens",
                    align: "right",
                    render: (r) => int(r.itens),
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
            </TabelaColapsavel>

            <TabelaColapsavel titulo="Títulos do titular" contador={subject.titulos.length}>
              <DataTable
                rows={subject.titulos}
                maxHeight="max-h-72"
                columns={[
                  {
                    key: "numero",
                    label: "Título",
                    mono: true,
                    render: (r) => <span className="text-zinc-300">{r.numero}</span>,
                  },
                  {
                    key: "vencimento",
                    label: "Vencimento",
                    render: (r) => dateBR(r.vencimento),
                  },
                  {
                    key: "valor",
                    label: "Valor",
                    align: "right",
                    render: (r) => brl(r.valor),
                  },
                  {
                    key: "valorPago",
                    label: "Pago",
                    align: "right",
                    render: (r) => brl(r.valorPago),
                  },
                  {
                    key: "status",
                    label: "Status",
                    render: (r) => (
                      <span
                        className={
                          r.status === "pago"
                            ? "text-emerald-500 dark:text-emerald-400"
                            : r.status === "aberto"
                              ? "text-amber-500"
                              : "text-zinc-300"
                        }
                      >
                        {r.status}
                      </span>
                    ),
                  },
                ]}
              />
            </TabelaColapsavel>
          </div>
        ) : null}
      </SectionCard>

      {/* Auditoria */}
      <SectionCard
        title="Trilha de auditoria"
        description="Cada operação de acesso ou anonimização gera um evento imutável com titular mascarado."
        icon={ScrollText}
      >
        {auditoria && auditoria.eventos.length > 0 ? (
          <ol className="relative space-y-5 border-l border-zinc-800 pl-5">
            {auditoria.eventos.map((ev) => (
              <li key={ev.id} className="relative">
                <span
                  className="absolute -left-[25px] top-1 size-2.5 rounded-full ring-4 ring-card"
                  style={{
                    backgroundColor: ev.acao === "anonimizacao" ? "#f43f5e" : "#2dd4bf",
                  }}
                  aria-hidden
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={
                      ev.acao === "anonimizacao"
                        ? "border-rose-500/30 bg-rose-500/10 text-[10.5px] text-rose-600 dark:text-rose-400"
                        : "border-teal-500/30 bg-teal-500/10 text-[10.5px] text-teal-400"
                    }
                  >
                    {ev.acao}
                  </Badge>
                  <span className="font-mono text-[11.5px] text-zinc-400">{ev.titular}</span>
                  <span className="text-[11px] text-muted-foreground">{dateTimeBR(ev.quando)}</span>
                </div>
                <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                  <ChevronRight className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden />
                  {ev.detalhe}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Nenhum evento registrado ainda — exporte os dados de um titular acima para gerar um
            evento de acesso.
          </p>
        )}
      </SectionCard>
    </div>
  );
}
