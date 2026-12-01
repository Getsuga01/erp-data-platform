"use client";

// Integração Protheus — mapa ERP → DW, testador da API REST estilo TOTVS e exemplos ADVPL/TL++.

import * as React from "react";
import {
  ArrowRight,
  Code2,
  Loader2,
  Plug,
  Send,
  Webhook,
} from "lucide-react";

import {
  Chip,
  CodeBlock,
  SectionCard,
} from "@/components/dataplatform/bits";
import { DataApi, int, type ErpListResponse } from "@/lib/client/dataplatform";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface EndpointConfig {
  id: string;
  label: string;
  descricao: string;
  path: string;
  params: string[];
}

const ENDPOINTS: EndpointConfig[] = [
  {
    id: "pedidos",
    label: "pedidos",
    descricao: "Pedidos de venda com itens (SC5/SC6 + SA1).",
    path: "/api/erp/v1/pedidos?page=1&pageSize=5",
    params: ["page", "pageSize"],
  },
  {
    id: "clientes",
    label: "clientes",
    descricao: "Cadastro de clientes com vendedor e filial (SA1/SA3/SM0).",
    path: "/api/erp/v1/clientes?pageSize=5",
    params: ["pageSize"],
  },
  {
    id: "produtos",
    label: "produtos",
    descricao: "Catálogo de produtos com preço de venda e custo (SB1/DA1).",
    path: "/api/erp/v1/produtos?pageSize=5",
    params: ["pageSize"],
  },
  {
    id: "titulos",
    label: "titulos",
    descricao: "Títulos a receber com status de baixa (SE1).",
    path: "/api/erp/v1/titulos?tipo=receber&pageSize=5",
    params: ["tipo", "pageSize"],
  },
];

const MAPEAMENTOS: { erp: string; destino: string; descricao: string }[] = [
  {
    erp: "SA1",
    destino: "dim_cliente",
    descricao: "Cadastro de clientes: razão social, segmento, cidade/UF.",
  },
  {
    erp: "SA3",
    destino: "dim_cliente.vendedor",
    descricao: "Vendedores desnormalizados na dimensão de cliente.",
  },
  {
    erp: "SB1",
    destino: "dim_produto",
    descricao: "Catálogo de produtos, categoria e custo padrão.",
  },
  {
    erp: "SC5/SC6",
    destino: "fat_vendas",
    descricao: "Cabeçalho + itens de pedidos: fato de vendas granular.",
  },
  {
    erp: "SE1",
    destino: "fat_financeiro (receber)",
    descricao: "Contas a receber com vencimento, baixa e aging.",
  },
  {
    erp: "SE2",
    destino: "fat_financeiro (pagar)",
    descricao: "Contas a pagar de fornecedores e despesas.",
  },
  {
    erp: "SM0",
    destino: "dim_unidade",
    descricao: "Filiais / unidades de negócio do grupo.",
  },
];

const ADVPL_WSRESTFUL = `// api_pedidos.prw — WSRESTFUL exposto pelo Protheus
// (a mesma API REST que a plataforma consome nos pipelines)
#include "totvs.ch"
#include "restful.ch"

WSRESTFUL pedidos DESCRIPTION "Pedidos de venda do ERP (SC5/SC6)"
  WSMETHOD GET DESCRIPTION "Lista pedidos com paginação"
END WSRESTFUL

WSMETHOD GET WSSERVICE pedidos
  Local cAlias := GetNextAlias()
  Local cJson  := ""
  Local nPage  := Val(Self:getQueryParam("page")    ?: "1")
  Local nSize  := Val(Self:getQueryParam("pageSize") ?: "10")

  Self:SetContentType("application/json")
  BeginSql Alias cAlias
    SELECT SC5.C5_NUM, SC5.C5_EMISSAO, SC5.C5_TOTAL,
           SA1.A1_COD, SA1.A1_NOME, SA1.A1_GRPSEG, SA1.A1_UF
      FROM %Table:SC5% SC5
      JOIN %Table:SA1% SA1 ON SA1.A1_FILIAL = SC5.C5_FILIAL
           AND SA1.A1_COD  = SC5.C5_CLIENTE
           AND SA1.%NotDel%
     WHERE SC5.%NotDel%
     ORDER BY SC5.C5_EMISSAO DESC
  EndSql
  cJson := BuildPedidosJson(cAlias, nPage, nSize) // monta {data:[...], meta:{...}}
  DBUseArea(.F., , cAlias, , .T.) // fecha o alias
  Self:SetResponse(cJson)
Return .T.`;

const ADVPL_FWREST = `// sync_vendas.prw — consome a API REST da plataforma de dados
Static Function SyncVendas()
  Local oRest   := FWRest():New("http://dataplatform.internal:3000")
  Local oJson   := Nil
  Local cResult := ""

  oRest:SetPath("/api/erp/v1/pedidos?page=1&pageSize=100")
  If oRest:Get()
    cResult := oRest:GetResult()
    If FWJsonDeserialize(@oJson, cResult)
      ConOut("SyncVendas: " + cValToChar(Len(oJson:data)) + " pedidos recebidos")
      // enfileira apenas registros com updatedAt > watermark (CDC)
      GravaFilaCarga(oJson:data)
    EndIf
  Else
    ConOut("SyncVendas: falha HTTP " + cValToChar(oRest:GetHTTPCode()))
  EndIf
Return Nil`;

const TLPP_SERVICE = `// srv-integracao.tlpp — serviço TL++ do pipeline de vendas
#include 'totvs.ch'

class VendasPipeline from LongNameClass
  data watermark as character
  method New(cWatermark) constructor
  method Sync() as array
  method AdvanceWatermark(cNovo) as logical
endclass

method New(cWatermark) class VendasPipeline
  _Super:New()
  ::watermark := cWatermark
return _Self

method Sync() as array class VendasPipeline
  local aRows   as array
  local oClient as object
  // extrai somente o que mudou desde a última carga (padrão CDC)
  oClient := ErpDataClient():New()
  aRows   := oClient:Query("updatedAt > '" + ::watermark + "'")
  ConOut('VendasPipeline:Sync() -> ' + cValToChar(Len(aRows)) + ' linhas')
return aRows

method AdvanceWatermark(cNovo) as logical class VendasPipeline
  ::watermark := cNovo
  PutMv('MV_SYNC_VDA', cNovo) // persiste o watermark no dicionário
return .T.`;

function EndpointTester({ config }: { config: EndpointConfig }) {
  const [loading, setLoading] = React.useState(false);
  const [response, setResponse] = React.useState<ErpListResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const testar = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await DataApi.erp(config.path);
      setResponse(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [config.path]);

  return (
    <div className="flex flex-col rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Badge
          variant="outline"
          className="border-emerald-500/40 bg-emerald-500/10 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400"
        >
          GET
        </Badge>
        <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-zinc-300">
          {config.path}
        </code>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{config.descricao}</p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {config.params.map((p) => (
          <Chip key={p} mono className="border-zinc-800 bg-zinc-900/50 px-1.5 py-0.5 text-[10.5px] text-zinc-400">
            {p}
          </Chip>
        ))}
      </div>
      <Button
        size="sm"
        variant="outline"
        className="mt-3 h-8 w-full gap-2 border-zinc-700 text-xs hover:border-emerald-500/40 hover:text-emerald-600 dark:hover:text-emerald-400"
        onClick={testar}
        disabled={loading}
        aria-label={`Testar endpoint ${config.label}`}
      >
        {loading ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <Send className="size-3.5" aria-hidden />
        )}
        {loading ? "Consultando ERP…" : "Testar"}
      </Button>
      {response ? (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {int(response.meta.total)} registros no ERP · página {response.meta.page} ·{" "}
            {int(response.meta.pageSize)} por página
            {response.meta.hasNext ? " · há próxima página" : ""}
          </p>
          <CodeBlock
            code={JSON.stringify(response, null, 2)}
            lang="json"
            title={`200 OK · ${config.path.split("?")[0]}`}
            maxHeight="max-h-72"
          />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-xs text-rose-500">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export default function ProtheusView() {
  return (
    <div className="space-y-4">
      <SectionCard
        title="Mapa de integração ERP → Warehouse"
        description="Tabelas do Protheus consumidas pelo ETL e seus destinos no modelo dimensional. A extração usa a camada REST do ERP com filtro updatedAt > watermark."
        icon={Plug}
      >
        <div className="grid gap-2 md:grid-cols-2">
          {MAPEAMENTOS.map((m) => (
            <div
              key={m.erp}
              className="flex items-start gap-2.5 rounded-lg border bg-zinc-900/40 px-3 py-2.5"
            >
              <code className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[12px] font-bold text-zinc-200">
                {m.erp}
              </code>
              <ArrowRight className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0">
                <p className="truncate font-mono text-[12px] font-medium text-emerald-500 dark:text-emerald-400">
                  {m.destino}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  {m.descricao}
                </p>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="Testador de API REST (estilo TOTVS)"
        description="Os endpoints abaixo replicam o padrão das APIs REST do Protheus: campos com prefixo de tabela (C5_NUM, A1_NOME, E1_VALOR…), envelope {data, meta} e paginação."
        icon={Webhook}
      >
        <div className="grid gap-3 md:grid-cols-2">
          {ENDPOINTS.map((e) => (
            <EndpointTester key={e.id} config={e} />
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="Exemplos ADVPL / TL++"
        description="Estes exemplos acompanham o repositório em protheus/ — o WSRESTFUL de pedidos expõe exatamente a query que a API acima serve."
        icon={Code2}
      >
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              (a) WSRESTFUL de pedidos com BeginSql — ADVPL
            </p>
            <CodeBlock code={ADVPL_WSRESTFUL} lang="code" title="protheus/api_pedidos.prw" maxHeight="max-h-none" />
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              (b) Consumo de REST externo com FWRest — ADVPL
            </p>
            <CodeBlock code={ADVPL_FWREST} lang="code" title="protheus/sync_vendas.prw" maxHeight="max-h-none" />
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              (c) Serviço de integração com classe — TL++ (TLPP)
            </p>
            <CodeBlock code={TLPP_SERVICE} lang="code" title="protheus/srv-integracao.tlpp" maxHeight="max-h-none" />
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
