"use client";

// MCP & Agentes — playground do Model Context Protocol (JSON-RPC 2.0).

import * as React from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Hammer,
  Loader2,
  Plug,
  ServerCog,
  Terminal,
  Workflow,
} from "lucide-react";

import {
  Chip,
  CodeBlock,
  SectionCard,
} from "@/components/dataplatform/bits";
import {
  McpOfflineError,
  mcpCallTool,
  mcpListTools,
  type JsonRpcResponse,
  type McpTool,
} from "@/lib/client/dataplatform";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const CASOS_DE_USO = [
  {
    titulo: "Agente revisa pipelines que falharam às 7h e abre incidente",
    descricao:
      "Um agente agendado consulta o histórico de runs, identifica falhas e abre um card com o log de etapas anexado.",
  },
  {
    titulo: "Copiloto de dados no Cursor escrevendo consultas com o schema real",
    descricao:
      "O agente descobre as ferramentas via tools/list e valida o SQL contra o warehouse antes de propor código.",
  },
  {
    titulo: "Automação de fechamento mensal disparando cargas",
    descricao:
      "Orquestradores (n8n, Claude, scripts) chamam a tool de execução de pipeline e confirmam o watermark avançado.",
  },
];

function schemaResumido(tool: McpTool): { nome: string; tipo: string }[] {
  const props = (tool.inputSchema as { properties?: Record<string, { type?: string }> } | undefined)
    ?.properties;
  if (!props) return [];
  return Object.entries(props).map(([nome, def]) => ({
    nome,
    tipo: def?.type ?? "unknown",
  }));
}

export default function McpView() {
  const [tools, setTools] = React.useState<McpTool[] | null>(null);
  const [loadingTools, setLoadingTools] = React.useState(false);
  const [offline, setOffline] = React.useState(false);
  const [toolsError, setToolsError] = React.useState<string | null>(null);

  const [sql, setSql] = React.useState("SELECT COUNT(*) AS total FROM fat_vendas");
  const [calling, setCalling] = React.useState(false);
  const [callResult, setCallResult] = React.useState<JsonRpcResponse | null>(null);
  const [callError, setCallError] = React.useState<string | null>(null);

  const listar = React.useCallback(async () => {
    setLoadingTools(true);
    setOffline(false);
    setToolsError(null);
    try {
      const t = await mcpListTools();
      setTools(t);
      if (t.length === 0) setToolsError("O servidor respondeu, mas não expôs nenhuma tool.");
    } catch (e) {
      if (e instanceof McpOfflineError) {
        setOffline(true);
        setTools(null);
      } else {
        setToolsError((e as Error).message);
      }
    } finally {
      setLoadingTools(false);
    }
  }, []);

  const chamar = React.useCallback(async () => {
    const consulta = sql.trim();
    if (!consulta || calling) return;
    setCalling(true);
    setCallError(null);
    setCallResult(null);
    try {
      const r = await mcpCallTool("warehouse_query", { sql: consulta });
      if (r.error) {
        setCallError(r.error.message);
      } else {
        setCallResult(r);
      }
    } catch (e) {
      if (e instanceof McpOfflineError) {
        setOffline(true);
      } else {
        setCallError((e as Error).message);
      }
    } finally {
      setCalling(false);
    }
  }, [calling, sql]);

  const warehouseTool = tools?.find((t) => t.name === "warehouse_query");

  return (
    <div className="space-y-4">
      <SectionCard title="O que é MCP aqui" icon={Bot}>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          O projeto expõe um{" "}
          <span className="font-medium text-zinc-200">MCP server</span> (Model Context Protocol) —
          um serviço HTTP com JSON-RPC 2.0 na porta{" "}
          <code className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-[11.5px] text-teal-400">
            3030
          </code>{" "}
          que permite a Claude Code, Cursor e outros agentes de IA consultar o warehouse e
          disparar pipelines com segurança: as mesmas guard-rails do copiloto (somente SELECT,
          LIMIT automático) valem para os agentes.
        </p>
      </SectionCard>

      <SectionCard
        title="Conectar no Claude Code / Cursor"
        description="Um comando para registrar o servidor no Claude Code; para o Cursor, aponte o mcp.json para a mesma URL."
        icon={Plug}
      >
        <div className="space-y-3">
          <CodeBlock
            code={"claude mcp add erp-data --transport http http://localhost:3030/mcp"}
            lang="code"
            title="claude code — terminal"
            maxHeight="max-h-none"
          />
          <CodeBlock
            code={'// .cursor/mcp.json\n{\n  "mcpServers": {\n    "erp-data": {\n      "url": "http://localhost:3030/mcp"\n    }\n  }\n}'}
            lang="json"
            title=".cursor/mcp.json"
            maxHeight="max-h-none"
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Playground MCP"
        description="Chamadas JSON-RPC reais contra o serviço: tools/list para descobrir as ferramentas e tools/call para executar."
        icon={Terminal}
        action={
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-2 border-zinc-700 text-xs hover:border-emerald-500/40 hover:text-emerald-600 dark:hover:text-emerald-400"
            onClick={listar}
            disabled={loadingTools}
            aria-label="Listar ferramentas do servidor MCP"
          >
            {loadingTools ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Plug className="size-3.5" aria-hidden />
            )}
            {loadingTools ? "Chamando tools/list…" : "Listar ferramentas"}
          </Button>
        }
      >
        {offline ? (
          <div
            role="alert"
            className="mb-4 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
            <div className="text-xs leading-relaxed">
              <p className="font-medium text-amber-600 dark:text-amber-400">
                Serviço MCP offline — inicie com bun run dev em mini-services/mcp-erp
              </p>
              <p className="mt-1 text-muted-foreground">
                Para subir o playground localmente:
              </p>
              <code className="mt-1.5 inline-block rounded bg-zinc-800 px-2 py-1 font-mono text-[11px] text-teal-400">
                cd mini-services/mcp-erp && bun install && bun run dev
              </code>
            </div>
          </div>
        ) : null}

        {toolsError && !offline ? (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground"
          >
            {toolsError}
          </div>
        ) : null}

        {loadingTools ? (
          <div className="grid gap-3 md:grid-cols-2" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg border bg-zinc-900/40" />
            ))}
          </div>
        ) : null}

        {tools && tools.length > 0 ? (
          <div className="mb-4 grid gap-3 md:grid-cols-2">
            {tools.map((t) => (
              <div key={t.name} className="rounded-lg border bg-zinc-900/40 p-3.5">
                <div className="flex items-center gap-2">
                  <ServerCog className="size-4 shrink-0 text-emerald-500 dark:text-emerald-400" aria-hidden />
                  <code className="truncate font-mono text-[12.5px] font-medium text-emerald-500 dark:text-emerald-400">
                    {t.name}
                  </code>
                </div>
                {t.description ? (
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                    {t.description}
                  </p>
                ) : null}
                {schemaResumido(t).length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {schemaResumido(t).map((p) => (
                      <Chip
                        key={p.nome}
                        mono
                        className="border-zinc-800 bg-zinc-900/60 px-1.5 py-0.5 text-[10.5px] text-zinc-400"
                      >
                        {p.nome}: <span className="text-teal-400">{p.tipo}</span>
                      </Chip>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {warehouseTool ? (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3.5">
            <p className="mb-2 flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Hammer className="size-3.5" aria-hidden />
              Chamar warehouse_query
            </p>
            <Textarea
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              spellCheck={false}
              rows={2}
              aria-label="SQL para a tool warehouse_query"
              className="resize-y border-zinc-800 bg-[var(--code-bg)] font-mono text-[12.5px] text-zinc-200 focus-visible:ring-emerald-500/40"
            />
            <Button
              size="sm"
              className="mt-2.5 h-8 gap-2 bg-emerald-700 text-xs font-medium text-white hover:bg-emerald-800"
              onClick={chamar}
              disabled={calling || !sql.trim()}
              aria-label="Chamar tool warehouse_query"
            >
              {calling ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Workflow className="size-3.5" aria-hidden />
              )}
              {calling ? "Executando tools/call…" : "Chamar tool"}
            </Button>
          </div>
        ) : null}

        {callError ? (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-muted-foreground"
          >
            <span className="font-medium text-amber-600 dark:text-amber-400">A tool retornou um erro:</span>{" "}
            {callError}
          </div>
        ) : null}

        {callResult ? (
          <div className="mt-3 space-y-2">
            <p className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-3.5" aria-hidden />
              tools/call respondido
            </p>
            <CodeBlock
              code={JSON.stringify(callResult, null, 2)}
              lang="json"
              title="resposta JSON-RPC"
            />
          </div>
        ) : null}
      </SectionCard>

      <SectionCard title="Casos de uso com agentes" icon={Bot}>
        <ul className="space-y-3">
          {CASOS_DE_USO.map((c) => (
            <li key={c.titulo} className="flex items-start gap-2.5">
              <Badge
                variant="outline"
                className="mt-0.5 shrink-0 border-zinc-700 bg-zinc-800/40 text-[10px] tabular-nums text-zinc-400"
              >
                MCP
              </Badge>
              <div>
                <p className="text-[13px] font-medium text-zinc-200">{c.titulo}</p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  {c.descricao}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
