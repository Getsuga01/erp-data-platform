// Cliente tipado da ERP Data Platform. Todas as chamadas usam caminhos
// relativos ("/api/..."). Em erro HTTP, o corpo {error} é convertido em
// Error com a mensagem pt-BR vinda do backend.

// ---------------------------------------------------------------------------
// Fetch helpers
// ---------------------------------------------------------------------------

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    cache: "no-store",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) {
    const message =
      (json as { error?: string } | null)?.error ??
      `Falha na requisição (${res.status}). Tente novamente.`;
    throw new Error(message);
  }
  return json as T;
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  return api<T>(path, {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function del<T>(path: string): Promise<T> {
  return api<T>(path, { method: "DELETE" });
}

// ---------------------------------------------------------------------------
// Tipos — Dashboard
// ---------------------------------------------------------------------------

export interface DashboardKpis {
  mesAno: string;
  mesParcial: boolean;
  receitaMes: number;
  receitaMesAnterior: number;
  deltaReceitaPct: number;
  pedidosMes: number;
  ticketMedio: number;
  margemPct: number;
  aReceber: number;
  aReceberEmAtraso: number;
  titulosEmAtraso: number;
  dso: number;
}

export interface ReceitaMensal {
  mesAno: string;
  receita: number;
  margem: number;
  margemPct: number;
}

export interface UnidadeReceita {
  unidade: string;
  receita: number;
  margemPct: number;
}

export interface TopCliente {
  cliente: string;
  segmento: string;
  receita: number;
}

export interface TopProduto {
  produto: string;
  categoria: string;
  quantidade: number;
  receita: number;
}

export interface AgingFaixa {
  faixa: string;
  valor: number;
  titulos: number;
}

export interface VencimentoTitulo {
  titulo: string;
  cliente: string;
  vencimento: string;
  valor: number;
}

export interface PipelineSaude {
  nome: string;
  status: string;
  ultimaRun: {
    fim: string;
    status: string;
    linhasCarregadas: number;
    duracaoMs: number;
  } | null;
}

export interface DashboardData {
  kpis: DashboardKpis;
  receita12m: ReceitaMensal[];
  unidades: UnidadeReceita[];
  topClientes: TopCliente[];
  topProdutos: TopProduto[];
  aging: AgingFaixa[];
  vencimentos: VencimentoTitulo[];
  pipelines: PipelineSaude[];
}

// ---------------------------------------------------------------------------
// Tipos — Pipelines / ETL
// ---------------------------------------------------------------------------

export type RunStatus = "sucesso" | "falha" | "executando";
export type Estrategia = "incremental" | "full";

export interface RunEtapa {
  etapa: string;
  status: string;
  duracaoMs: number;
  mensagem: string;
  contagem: number | null;
}

export interface PipelineRun {
  id: string;
  status: RunStatus;
  inicio: string;
  fim: string | null;
  duracaoMs: number;
  linhasExtraidas: number;
  linhasCarregadas: number;
  watermarkAntes: string | null;
  watermarkDepois: string | null;
  erro: string | null;
  etapas: RunEtapa[];
  qualidade?: { score: number; aprovadas: number; total: number; falhasErro: number } | null;
}

export interface Pipeline {
  id: string;
  nome: string;
  descricao: string;
  fonte: string;
  alvo: string;
  estrategia: Estrategia;
  watermark: string | null;
  ativo: boolean;
  runs: PipelineRun[];
}

export interface PipelinesData {
  pipelines: Pipeline[];
}

// ---------------------------------------------------------------------------
// Tipos — Qualidade de dados (gate pós-carga do ETL)
// ---------------------------------------------------------------------------

export type QualityCategoria =
  | "completude"
  | "unicidade"
  | "integridade"
  | "consistencia"
  | "frescor"
  | "reconciliacao";

export interface QualityCheck {
  regra: string;
  categoria: QualityCategoria;
  severidade: "erro" | "alerta";
  passed: boolean;
  encontrados: number;
  esperado: number;
  detalhe: string;
}

export interface QualityPipelineStatus {
  pipeline: string;
  score: number;
  aprovadas: number;
  total: number;
  falhasErro: number;
  executadoEm: string | null;
  checks: QualityCheck[];
}

export interface QualityStatus {
  pipelines: QualityPipelineStatus[];
  scoreGeral: number;
}

export interface QualityRunResult {
  relatorios: Array<{
    pipeline: string;
    score: number;
    total: number;
    aprovadas: number;
    falhasErro: number;
    checks: QualityCheck[];
    executadoEm: string;
  }>;
  scoreGeral: number;
}

// ---------------------------------------------------------------------------
// Tipos — Warehouse
// ---------------------------------------------------------------------------

export interface DwColuna {
  nome: string;
  tipo: string;
  descricao: string;
}

export interface DwTabela {
  tabela: string;
  tipo: string;
  descricao: string;
  origemErp: string;
  colunas: DwColuna[];
}

export interface DwSchema {
  tabelas: DwTabela[];
  volumes: Record<string, number>;
}

export interface DwQueryResult {
  sql: string;
  colunas: string[];
  linhas: Record<string, unknown>[];
  ms: number;
  rowcount: number;
}

// ---------------------------------------------------------------------------
// Tipos — Copiloto (text-to-SQL)
// ---------------------------------------------------------------------------

export interface AssistantOk {
  pergunta: string;
  sql: string;
  colunas: string[];
  linhas: Record<string, unknown>[];
  rowcount: number;
  ms: number;
  resposta: string;
  /** Rótulo do provedor de IA que gerou a resposta (IA plugável). */
  ia?: string;
}

export interface AssistantSqlFail {
  pergunta: string;
  sql: string;
  erroExecucao: string;
}

export type AssistantResponse = AssistantOk | AssistantSqlFail;

export function isAssistantOk(r: AssistantResponse): r is AssistantOk {
  return "resposta" in r && Array.isArray((r as AssistantOk).linhas);
}

// ---------------------------------------------------------------------------
// Tipos — IA plugável (provedor do copiloto)
// ---------------------------------------------------------------------------

export type AiSource = "banco" | "env" | "fallback";

export interface AiStatus {
  source: AiSource;
  preset: string;
  label: string;
  kind: string;
  model: string | null;
  baseUrl: string | null;
  apiKeyMascarada: string | null;
  updatedAt: string | null;
}

export interface AiPreset {
  id: string;
  label: string;
  kind: string;
  baseUrl: string | null;
  model: string | null;
  keyOptional: boolean;
  hint: string | null;
}

export interface AiConfigData {
  status: AiStatus;
  presets: AiPreset[];
}

export interface AiSavePayload {
  preset: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export interface AiTestPayload {
  preset?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export interface AiTestResult {
  ok: true;
  resposta: string;
  ms: number;
  fonte: AiSource;
  preset: string;
  label: string;
}

// ---------------------------------------------------------------------------
// Tipos — ERP REST (estilo TOTVS)
// ---------------------------------------------------------------------------

export interface ErpMeta {
  page: number;
  pageSize: number;
  total: number;
  hasNext: boolean;
}

export interface ErpListResponse {
  data: Record<string, unknown>[];
  meta: ErpMeta;
}

// ---------------------------------------------------------------------------
// Tipos — LGPD
// ---------------------------------------------------------------------------

export interface LgpdItem {
  tabela: string;
  campo: string;
  dado: string;
  classificacao: string;
  finalidade: string;
  baseLegal: string;
  retencao: string;
  controle: string;
}

export interface LgpdCatalogo {
  inventario: LgpdItem[];
  resumo: { itens: number; dadosPessoais: number; dadosSensiveis: number };
}

export interface LgpdTitular {
  codigo: string;
  nome: string;
  documento: string;
  segmento: string;
  cidade: string;
  uf: string;
  vendedor: string;
  unidade: string;
  anonimizado: boolean;
  clienteDesde: string;
}

export interface LgpdPedido {
  numero: string;
  status: string;
  emissao: string;
  condicao: string;
  valor: number;
  itens: number;
}

export interface LgpdTitulo {
  numero: string;
  vencimento: string;
  valor: number;
  valorPago: number;
  status: string;
}

export interface LgpdSubject {
  titular: LgpdTitular;
  pedidos: LgpdPedido[];
  titulos: LgpdTitulo[];
  resumo: {
    pedidos: number;
    totalHistorico: number;
    titulos: number;
    saldoAberto: number;
  };
}

export interface LgpdAnonymizeResult {
  sucesso: boolean;
  titular: string;
  pipelines: {
    pipeline: string;
    status: string;
    linhasCarregadas: number;
    duracaoMs: number;
  }[];
  nota: string;
}

export interface LgpdEvento {
  id: string;
  acao: string;
  titular: string;
  detalhe: string;
  quando: string;
}

export interface LgpdAuditoria {
  eventos: LgpdEvento[];
}

export interface LgpdExemplo {
  nome: string;
  documento: string;
  segmento: string;
}

export interface LgpdExamples {
  exemplos: LgpdExemplo[];
}

// ---------------------------------------------------------------------------
// Tipos — Seed
// ---------------------------------------------------------------------------

export interface SeedResult {
  oltp: {
    pedidos: number;
    itens: number;
    titulosReceber: number;
    titulosPagar: number;
  };
  warehouse: { fat_vendas: number; fat_financeiro: number };
  pipelines: {
    pipeline: string;
    status: string;
    linhasExtraidas: number;
    linhasCarregadas: number;
    duracaoMs: number;
    etapas: string[];
  }[];
}

// ---------------------------------------------------------------------------
// Tipos — MCP (JSON-RPC 2.0)
// ---------------------------------------------------------------------------

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number | string | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export class McpOfflineError extends Error {
  constructor(message = "Serviço MCP offline — inicie com bun run dev em mini-services/mcp-erp") {
    super(message);
    this.name = "McpOfflineError";
  }
}

const MCP_URL = "/mcp?XTransformPort=3030";

export async function mcpRequest(req: JsonRpcRequest): Promise<JsonRpcResponse> {
  let res: Response;
  try {
    res = await fetch(MCP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      cache: "no-store",
    });
  } catch {
    throw new McpOfflineError();
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !contentType.includes("application/json")) {
    throw new McpOfflineError();
  }
  try {
    return (await res.json()) as JsonRpcResponse;
  } catch {
    throw new McpOfflineError();
  }
}

export async function mcpListTools(): Promise<McpTool[]> {
  const resp = await mcpRequest({
    jsonrpc: "2.0",
    id: Date.now(),
    method: "tools/list",
  });
  const tools = (resp.result as { tools?: McpTool[] } | undefined)?.tools;
  return Array.isArray(tools) ? tools : [];
}

export async function mcpCallTool(
  name: string,
  args: Record<string, unknown>
): Promise<JsonRpcResponse> {
  return mcpRequest({
    jsonrpc: "2.0",
    id: Date.now(),
    method: "tools/call",
    params: { name, arguments: args },
  });
}

// ---------------------------------------------------------------------------
// API surface
// ---------------------------------------------------------------------------

export const DataApi = {
  dashboard: () => api<DashboardData>("/api/dashboard"),
  pipelines: () => api<PipelinesData>("/api/pipelines"),
  runPipeline: (nome: string) =>
    post<PipelineRun>("/api/pipelines/run", { nome }),
  quality: () => api<QualityStatus>("/api/quality"),
  qualityRun: (pipeline?: string) =>
    post<QualityRunResult>("/api/quality", pipeline ? { pipeline } : {}),
  seed: () => post<SeedResult>("/api/seed"),
  dwSchema: () => api<DwSchema>("/api/dw/schema"),
  dwQuery: (sql: string) => post<DwQueryResult>("/api/dw/query", { sql }),
  assistant: (pergunta: string) =>
    post<AssistantResponse>("/api/assistant", { pergunta }),
  aiConfig: () => api<AiConfigData>("/api/ai/config"),
  aiSave: (payload: AiSavePayload) => post<AiConfigData>("/api/ai/config", payload),
  aiReset: () => del<AiConfigData>("/api/ai/config"),
  aiTest: (payload?: AiTestPayload) => post<AiTestResult>("/api/ai/test", payload ?? {}),
  erp: (path: string) => api<ErpListResponse>(path),
  lgpdCatalogo: () => api<LgpdCatalogo>("/api/lgpd/catalogo"),
  lgpdSubject: (documento: string) =>
    api<LgpdSubject>(
      `/api/lgpd/subject?documento=${encodeURIComponent(documento)}`
    ),
  lgpdAnonymize: (documento: string) =>
    post<LgpdAnonymizeResult>("/api/lgpd/anonymize", { documento }),
  lgpdAuditoria: () => api<LgpdAuditoria>("/api/lgpd/auditoria"),
  lgpdExamples: () => api<LgpdExamples>("/api/lgpd/examples"),
};

// ---------------------------------------------------------------------------
// Formatadores (pt-BR)
// ---------------------------------------------------------------------------

const brlFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const brlCompactFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

const numFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const intFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export function brl(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return brlFmt.format(value);
}

export function brlCompact(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return brlCompactFmt.format(value);
}

export function num(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return numFmt.format(value);
}

export function int(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return intFmt.format(value);
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits).replace(".", ",")}%`;
}

function parseDate(value: string): Date | null {
  const d = new Date(
    value.length === 10 ? `${value}T12:00:00` : value.replace("Z", "")
  );
  return Number.isNaN(d.getTime()) ? null : d;
}

export function dateBR(value: string | null | undefined): string {
  if (!value) return "—";
  const d = parseDate(value);
  if (!d) return value;
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function dateTimeBR(value: string | null | undefined): string {
  if (!value) return "—";
  const d = parseDate(value);
  if (!d) return value;
  const date = d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const time = d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${date} ${time}`;
}

const MESES_CURTOS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

/** "2026-11" → "nov/26" */
export function mesAnoLabel(mesAno: string): string {
  if (!/^\d{4}-\d{2}$/.test(mesAno)) return mesAno;
  const mes = Number(mesAno.slice(5, 7));
  const abrev = MESES_CURTOS[mes - 1] ?? mesAno.slice(5);
  return `${abrev}/${mesAno.slice(2, 4)}`;
}

export function msFmt(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}

/** Encurta nome de unidade para eixo de gráfico. */
export function unidadeCurta(unidade: string): string {
  return unidade
    .split("—")[0]
    .replace("Filial", "Fil.")
    .trim();
}
