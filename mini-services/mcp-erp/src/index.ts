// ─────────────────────────────────────────────────────────────────────────────
// ERP Data Platform — MCP Server (Model Context Protocol)
//
// Expõe o data warehouse e a orquestração de pipelines para agentes de IA
// (Claude Code, Cursor, etc.) via Streamable HTTP:
//
//   claude mcp add erp-data --transport http http://localhost:3030/mcp
//
// Protocolo: JSON-RPC 2.0 sobre HTTP POST /mcp (stateless).
// As ferramentas (tools) chamam a API REST do app principal, que aplica os
// mesmos guard-rails (SELECT only, LIMIT) do console SQL e do Copiloto.
// ─────────────────────────────────────────────────────────────────────────────

const PORT = 3030;
const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:3000';
const SERVER_INFO = { name: 'erp-data-platform', version: '1.0.0' };
const SUPPORTED_PROTOCOL = '2025-03-26';

// ── Chamadas à API do app principal ─────────────────────────────────────────

async function appFetch(path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${APP_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (body as { error?: string }).error ?? `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return body;
}

// ── Formatação de resultados para texto (tokens eficientes p/ o agente) ─────

interface QueryResultShape {
  sql: string;
  colunas: string[];
  linhas: Record<string, unknown>[];
  rowcount: number;
  ms: number;
}

function toMarkdownTable(r: QueryResultShape, maxRows = 25): string {
  if (r.colunas.length === 0) return `Consulta executada (0 linhas) em ${r.ms}ms.\nSQL: ${r.sql}`;
  const head = `| ${r.colunas.join(' | ')} |`;
  const sep = `| ${r.colunas.map(() => '---').join(' | ')} |`;
  const rows = r.linhas
    .slice(0, maxRows)
    .map((linha) => `| ${r.colunas.map((c) => fmt(linha[c])).join(' | ')} |`);
  const extra = r.rowcount > maxRows ? `\n_(mostrando ${maxRows} de ${r.rowcount} linhas)_` : '';
  return `${head}\n${sep}\n${rows.join('\n')}${extra}\n\n${r.rowcount} linha(s) em ${r.ms}ms.`;
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') {
    const isMoney = Math.abs(v) > 1000 && !Number.isInteger(v);
    return isMoney ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : v.toLocaleString('pt-BR');
  }
  return String(v);
}

// ── Definição das tools ──────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'warehouse_query',
    description:
      'Executa uma consulta SQL SOMENTE-LEITURA no data warehouse (dialeto SQLite, star schema: fat_vendas, fat_financeiro, dim_cliente, dim_produto, dim_unidade, dim_tempo). Apenas SELECT/WITH; LIMIT 200 aplicado automaticamente. Use a tool schema() para conhecer as colunas.',
    inputSchema: {
      type: 'object',
      properties: {
        sql: { type: 'string', description: 'Consulta SELECT em SQL (dialeto SQLite). Joins por chaves *_Id; análise temporal via dim_tempo (mesAno, ano, mes).' },
      },
      required: ['sql'],
    },
  },
  {
    name: 'schema',
    description: 'Retorna o catálogo do data warehouse: tabelas (fatos e dimensões), colunas, tipos, descrições de negócio e volume atual de linhas.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pipeline_status',
    description: 'Status dos pipelines de ETL (dimensoes, vendas, financeiro): watermark atual, última execução e histórico recente com métricas por etapa.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pipeline_run',
    description: 'Dispara a execução de um pipeline de ETL. Use pipeline_status primeiro para ver os nomes disponíveis (dimensoes | vendas | financeiro). A carga é incremental (watermark).',
    inputSchema: {
      type: 'object',
      properties: {
        nome: { type: 'string', enum: ['dimensoes', 'vendas', 'financeiro'], description: 'Nome do pipeline a executar' },
      },
      required: ['nome'],
    },
  },
  {
    name: 'kpi_resumo',
    description: 'Resumo executivo: KPIs do mês (receita, pedidos, ticket médio, margem), a receber/em atraso, DSO e saúde dos pipelines.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'data_quality',
    description:
      'Relatório de qualidade de dados do warehouse: score 0–100 por pipeline e resultado das regras (completude, unicidade, integridade, consistência, frescor, reconciliação OLTP↔DW). Passe revalidar=true para reexecutar as checagens antes de reportar.',
    inputSchema: {
      type: 'object',
      properties: {
        revalidar: { type: 'boolean', description: 'Reexecutar as regras antes de responder (default: false — usa a última avaliação persistida).' },
      },
    },
  },
] as const;

type ToolName = (typeof TOOLS)[number]['name'];

async function callTool(name: string, args: Record<string, unknown>): Promise<{ text: string; isError?: boolean }> {
  switch (name as ToolName) {
    case 'warehouse_query': {
      const r = (await appFetch('/api/dw/query', {
        method: 'POST',
        body: JSON.stringify({ sql: String(args.sql ?? '') }),
      })) as QueryResultShape;
      return { text: toMarkdownTable(r) };
    }
    case 'schema': {
      const r = (await appFetch('/api/dw/schema')) as {
        tabelas: Array<{ tabela: string; tipo: string; descricao: string; origemErp: string; colunas: Array<{ nome: string; tipo: string; descricao: string }> }>;
        volumes: Record<string, number>;
      };
      const linhas = r.tabelas
        .map((t) => {
          const cols = t.colunas.map((c) => `${c.nome} (${c.tipo})`).join(', ');
          return `### ${t.tabela} [${t.tipo}] — ${r.volumes[t.tabela] ?? '?'} linhas\nOrigem ERP: ${t.origemErp}\n${t.descricao}\nColunas: ${cols}`;
        })
        .join('\n\n');
      return { text: `Catálogo do data warehouse (ERP de embalagens):\n\n${linhas}` };
    }
    case 'pipeline_status': {
      const r = (await appFetch('/api/pipelines')) as {
        pipelines: Array<{ nome: string; estrategia: string; watermark: string | null; runs: Array<{ status: string; inicio: string; duracaoMs: number | null; linhasCarregadas: number; erro: string | null }> }>;
      };
      const resumo = r.pipelines
        .map((p) => {
          const ult = p.runs[0];
          return `• ${p.nome} (${p.estrategia}) — watermark: ${p.watermark ?? '—'} | última run: ${ult ? `${ult.status}, ${ult.linhasCarregadas} linhas, ${ult.duracaoMs ?? 0}ms` : 'nunca executado'}${ult?.erro ? ` | erro: ${ult.erro}` : ''}`;
        })
        .join('\n');
      return { text: `Pipelines de ETL:\n${resumo}` };
    }
    case 'pipeline_run': {
      const r = (await appFetch('/api/pipelines/run', {
        method: 'POST',
        body: JSON.stringify({ nome: String(args.nome ?? '') }),
      })) as { pipeline: string; status: string; linhasExtraidas: number; linhasCarregadas: number; duracaoMs: number };
      return { text: `Pipeline "${r.pipeline}" concluído: ${r.status} — ${r.linhasExtraidas} linha(s) extraída(s), ${r.linhasCarregadas} carregada(s) em ${r.duracaoMs}ms.` };
    }
    case 'kpi_resumo': {
      const r = (await appFetch('/api/dashboard')) as {
        kpis: { mesAno: string; receitaMes: number; deltaReceitaPct: number | null; pedidosMes: number; ticketMedio: number; margemPct: number; aReceber: number; aReceberEmAtraso: number; titulosEmAtraso: number; dso: number | null };
        pipelines: Array<{ nome: string; ultimaRun: { status: string } | null }>;
      };
      const k = r.kpis;
      const pipes = r.pipelines.map((p) => `${p.nome}: ${p.ultimaRun?.status ?? '—'}`).join(', ');
      return {
        text: `KPIs (${k.mesAno}):\n• Receita do mês: ${fmt(k.receitaMes)} (${k.deltaReceitaPct !== null ? `${k.deltaReceitaPct > 0 ? '+' : ''}${k.deltaReceitaPct}% vs anterior` : 'sem base'})\n• Pedidos: ${k.pedidosMes} | Ticket médio: ${fmt(k.ticketMedio)} | Margem: ${k.margemPct}%\n• A receber: ${fmt(k.aReceber)} (em atraso: ${fmt(k.aReceberEmAtraso)} em ${k.titulosEmAtraso} títulos)\n• DSO: ${k.dso ?? '—'} dias\n• Pipelines: ${pipes}`,
      };
    }
    case 'data_quality': {
      const revalidar = args.revalidar === true;
      if (revalidar) {
        await appFetch('/api/quality', { method: 'POST', body: JSON.stringify({}) });
      }
      const r = (await appFetch('/api/quality')) as {
        scoreGeral: number;
        pipelines: Array<{
          pipeline: string;
          score: number;
          aprovadas: number;
          total: number;
          checks: Array<{ regra: string; categoria: string; severidade: string; passed: boolean; detalhe: string }>;
        }>;
      };
      if (r.pipelines.every((p) => p.total === 0)) {
        return { text: 'Nenhuma checagem de qualidade registrada ainda. Execute um pipeline (pipeline_run) ou revalide com revalidar=true.' };
      }
      const corpo = r.pipelines
        .filter((p) => p.total > 0)
        .map((p) => {
          const falhas = p.checks.filter((c) => !c.passed);
          const linhas = falhas.length
            ? falhas.map((c) => `  ✗ ${c.regra} [${c.categoria}/${c.severidade}]: ${c.detalhe}`).join('\n')
            : `  ✓ ${p.checks.length} regras aprovadas (${p.checks.map((c) => c.regra).join(', ')})`;
          return `• ${p.pipeline}: score ${p.score}/100 (${p.aprovadas}/${p.total})\n${linhas}`;
        })
        .join('\n');
      return { text: `Qualidade de dados (score geral ${r.scoreGeral}/100):\n${corpo}` };
    }
    default:
      return { text: `Ferramenta desconhecida: ${name}`, isError: true };
  }
}

// ── Servidor HTTP (JSON-RPC 2.0 / MCP Streamable HTTP stateless) ─────────────

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version, MCP-Session-Id, Authorization',
  'Access-Control-Expose-Headers': 'MCP-Session-Id',
};

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);

    // CORS preflight
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // Health check simples (GET /)
    if (req.method === 'GET' && url.pathname === '/') {
      return Response.json(
        { status: 'ok', service: SERVER_INFO.name, mcp: `${url.origin}/mcp`, app: APP_URL },
        { headers: CORS_HEADERS },
      );
    }

    if (url.pathname === '/mcp' && req.method === 'POST') {
      let msg: { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown>; result?: unknown };
      try {
        msg = await req.json();
      } catch {
        return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400, headers: CORS_HEADERS });
      }

      // Notifications (sem id) — apenas confirmam recebimento.
      if (msg.id === undefined || msg.id === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }

      const jsonHeaders = {
        ...CORS_HEADERS,
        'Content-Type': 'application/json',
      };

      try {
        switch (msg.method) {
          case 'initialize': {
            const requested = (msg.params as { protocolVersion?: string } | undefined)?.protocolVersion;
            return Response.json(
              {
                jsonrpc: '2.0',
                id: msg.id,
                result: {
                  protocolVersion: requested ?? SUPPORTED_PROTOCOL,
                  capabilities: { tools: { listChanged: false } },
                  serverInfo: SERVER_INFO,
                  instructions:
                    'ERP Data Platform: data warehouse de uma indústria de embalagens (receita ~R$ 40 mi/mês). Use schema() para conhecer as tabelas, warehouse_query para análises SQL, pipeline_status/pipeline_run para orquestrar ETL e kpi_resumo para o resumo executivo.',
                },
              },
              { headers: jsonHeaders },
            );
          }
          case 'tools/list': {
            return Response.json(
              { jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } },
              { headers: jsonHeaders },
            );
          }
          case 'tools/call': {
            const params = msg.params as { name?: string; arguments?: Record<string, unknown> } | undefined;
            if (!params?.name) {
              return Response.json(
                { jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'params.name é obrigatório' } },
                { headers: jsonHeaders },
              );
            }
            try {
              const { text, isError } = await callTool(params.name, params.arguments ?? {});
              return Response.json(
                { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text }], isError: isError ?? false } },
                { headers: jsonHeaders },
              );
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              return Response.json(
                { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: `Erro: ${message}` }], isError: true } },
                { headers: jsonHeaders },
              );
            }
          }
          case 'ping': {
            return Response.json({ jsonrpc: '2.0', id: msg.id, result: {} }, { headers: jsonHeaders });
          }
          default: {
            return Response.json(
              { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Método não suportado: ${msg.method}` } },
              { status: 200, headers: jsonHeaders },
            );
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return Response.json(
          { jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: `Internal error: ${message}` } },
          { status: 500, headers: CORS_HEADERS },
        );
      }
    }

    // GET /mcp (SSE de servidor) não é suportado neste modo stateless.
    if (url.pathname === '/mcp' && req.method === 'GET') {
      return new Response('Method Not Allowed (use POST para JSON-RPC)', {
        status: 405,
        headers: { ...CORS_HEADERS, Allow: 'POST, OPTIONS' },
      });
    }

    return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
  },
});

console.log(`[mcp-erp] MCP server ouvindo em http://localhost:${PORT}/mcp (app: ${APP_URL})`);
