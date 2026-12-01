# MCP Server — seus agentes de IA operando o warehouse

O projeto roda um **MCP server** (Model Context Protocol) em `mini-services/mcp-erp`
que permite a Claude Code, Cursor e outros clientes MCP **consultar o data
warehouse e orquestrar pipelines** com os mesmos guard-rails do console web.

## Conectar

```bash
# Claude Code
claude mcp add erp-data --transport http http://localhost:3030/mcp

# Cursor (.cursor/mcp.json)
{
  "mcpServers": {
    "erp-data": { "url": "http://localhost:3030/mcp" }
  }
}

# Inspect / testes
npx @modelcontextprotocol/inspector  # aponte para http://localhost:3030/mcp
```

## Ferramentas expostas

| Tool | Descrição | Guard-rail |
|---|---|---|
| `warehouse_query` | Executa SQL no DW (SQLite/estrela) | apenas SELECT/WITH, statement único, LIMIT 200 |
| `schema` | Catálogo: tabelas, colunas, tipos, descrições de negócio, volumes | leitura |
| `pipeline_status` | Pipelines, watermark e últimas execuções | leitura |
| `pipeline_run` | Dispara pipeline (`dimensoes` \| `vendas` \| `financeiro`) | enum fixo |
| `kpi_resumo` | Receita, pedidos, margem, a receber/atraso, DSO | leitura |

## Exemplos de uso (Claude Code)

```
> use the erp-data tools: qual cliente teve maior queda de receita
  no último trimestre? gere um resumo para a diretoria
```

O agente chama `schema` → escreve o SQL → `warehouse_query` → responde com
números reais. Ou ainda:

```
> rode o pipeline financeiro e me diga se a carga de hoje trouxe títulos novos
```

`pipeline_run` → `pipeline_status` → comparação de watermark antes/depois.

## Protocolo

- Transporte: **Streamable HTTP** (POST `/mcp`, JSON-RPC 2.0), stateless — sem sessão para manter.
- Métodos: `initialize`, `tools/list`, `tools/call`, `ping`; notifications respondem 202.
- As tools são *thin proxies* da API do app (`/api/dw/query`, `/api/pipelines/...`) — nenhuma lógica de negócio duplicada; o guard-rail mora no backend.
- CORS liberado para o playground web da plataforma (aba **MCP & Agentes**).

## Rodar

```bash
cd mini-services/mcp-erp
bun install        # sem dependências externas — bun puro
bun run dev        # http://localhost:3030  (hot reload)

# variável opcional:
APP_URL=http://127.0.0.1:3000   # onde o app principal está
```

Health check: `curl http://localhost:3030/` → `{status, service, mcp, app}`.

## Por que isso importa

- **Suporte de TI assistido**: o time responde dúvidas de dados em linguagem natural sem abrir o banco.
- **Automações**: rotinas de fechamento ("dispare a carga e me avise se houver falha") viram prompts, não scripts soltos.
- **Segurança**: o agente nunca recebe credenciais do banco — apenas as tools permitidas, com SQL validado e limitado.
