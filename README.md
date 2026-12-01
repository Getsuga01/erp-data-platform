# ERP Data Platform

**Plataforma de engenharia de dados + IA** — integra um ERP (estilo TOTVS Protheus) a um **data warehouse dimensional**, com pipelines incrementais auditados, dashboard de BI, **copiloto de dados (text-to-SQL)**, **MCP server** para agentes de IA e **governança LGPD** funcional.

> Domínio de demonstração: indústria de embalagens · 24 meses de operação · ~9.300 pedidos · ~32.500 itens · ~13.400 títulos · receita mensal ≈ R$ 40 mi.

![Dashboard](screens/01-dashboard.png)

## Veja em 2 minutos

Não é preciso clonar para avaliar:

| # | O que olhar | Onde |
|---|---|---|
| 1 | KPIs, receita/margem 12 m, aging e DSO | [`screens/01-dashboard.png`](screens/01-dashboard.png) |
| 2 | ETL incremental com watermark, log por etapa e gate de qualidade | aba **Pipelines** · [`src/lib/etl.ts`](src/lib/etl.ts) |
| 3 | Star schema e console SQL com guard-rails | aba **Warehouse** · [`src/lib/dw/`](src/lib/dw) |
| 4 | Decisões, trade-offs e o que eu faria diferente | [`docs/case-tecnico.md`](docs/case-tecnico.md) |
| 5 | Rodar local | [Quickstart](#quickstart) — 4 comandos, sem Docker |

## Mapa de competências

| Competência | Onde ver no projeto |
|---|---|
| **SQL avançado & performance (500+ GB)** | [`sql/warehouse_postgresql.sql`](sql/warehouse_postgresql.sql) — star schema particionado por mês, índices compostos + `INCLUDE`; [`docs/performance.md`](docs/performance.md) — estudo de caso 42,3 s → 0,9 s (≈47×) com EXPLAIN antes/depois |
| **Modelagem de dados & pipelines** | [`prisma/schema.prisma`](prisma/schema.prisma) (OLTP + DW) e [`src/lib/etl.ts`](src/lib/etl.ts) — carga incremental por **watermark** (CDC-like), idempotente, dimensões FK-safe (SCD Type 1), com runs e etapas auditadas |
| **APIs REST & JSON** | Contrato estilo TOTVS em [`/api/erp/v1`](src/app/api/erp/v1/pedidos/route.ts) (paginação + filtro `since`) — o mesmo padrão que o exemplo ADVPL expõe |
| **Protheus / ADVPL / TL++** | [`protheus/`](protheus/README.md) — WSRESTFUL SC5/SC6, consumo REST com outbox pattern e classe TL++ com injeção de dependência |
| **Agentes de IA (uso avançado)** | Copiloto text-to-SQL com guard-rails ([rota](src/app/api/assistant/route.ts) + prompt auditável) e **MCP server** ([`mini-services/mcp-erp`](mini-services/mcp-erp)) conectável a Claude Code/Cursor |
| **LGPD** | Inventário de dados, DSAR (acesso/anonimização) com propagação ao DW e trilha de auditoria — [`docs/lgpd.md`](docs/lgpd.md) |
| **Qualidade de dados** | Gate pós-carga no ETL ([`src/lib/quality.ts`](src/lib/quality.ts)) — 15 regras em 6 categorias (completude, unicidade, integridade, consistência, frescor, reconciliação OLTP↔DW) com score auditável por run e tool `data_quality` no MCP |
| **Comunicação com áreas não técnicas** | Glossário de negócio no catálogo, respostas do copiloto em linguagem de gestor, docs escritas para leitores técnicos e não técnicos |

## Telas

| | | |
|---|---|---|
| ![Pipelines](screens/02-pipelines.png) | ![Warehouse](screens/03-warehouse.png) | ![Copiloto](screens/04-copiloto.png) |
| ![Protheus](screens/05-protheus.png) | ![LGPD](screens/06-lgpd.png) | ![MCP](screens/07-mcp.png) |

**8 módulos:** Visão Geral (KPIs, receita/margem 12m, aging, DSO) · Pipelines (execução, log por etapa e **gate de qualidade de dados**) · Warehouse (star schema + console SQL) · Copiloto de Dados (IA) · Integração Protheus (mapa SA1/SC5/SE1 + testador REST) · Performance SQL (estudo de caso) · LGPD (DSAR) · MCP & Agentes (playground).

> **Interface:** tema claro e escuro com contraste **AA (WCAG 1.4.3)** medido em todas as 8 telas — 755 elementos de texto por tema, zero falhas —, `prefers-reduced-motion` respeitado e Lighthouse **100** em Acessibilidade, Boas Práticas e SEO.

## Arquitetura

```mermaid
flowchart LR
    subgraph ERP["ERP (Protheus)"]
        REST["REST ADVPL/TL++"]
    end
    subgraph PLAT["ERP Data Platform (Next.js)"]
        API["/api/erp/v1 (paginado + since)"]
        ETL["ETL watermark incremental"]
        DW["Warehouse (star schema)"]
        SEM["Camada semântica + guard-rails"]
        COPILOT["Copiloto text-to-SQL"]
        MCP["MCP :3030"]
    end
    USER["Gestor"] --> SEM
    AGENT["Claude Code / Cursor"] <--> MCP
    REST -->|JSON| API --> ETL --> DW --> SEM
    COPILOT -->|LLM| SEM
    SEM --> MCP
```

Detalhes e justificativas: [docs/arquitetura.md](docs/arquitetura.md).

## Quickstart

Requisito: **Node.js 20+** (testado com Node 22). Nenhum serviço externo — o banco é SQLite local, criado no passo 3.

```bash
npm install
cp .env.example .env      # Windows (PowerShell): Copy-Item .env.example .env
npm run db:push           # cria o schema (SQLite)
npm run dev               # app em http://localhost:3000
```

Funciona igual com Bun (`bun install`, `bun run db:push`, `bun run dev`). Build de produção: `npm run build && npm start`.

Na primeira execução, gere os dados: **Recarregar dados** na sidebar (ou `curl -X POST localhost:3000/api/seed` — ~20 s, sempre os mesmos números). O ETL roda de verdade — cada carga fica registrada em `pipeline_run`/`pipeline_step`.

> O **copiloto** precisa de um provedor de LLM. Use **Ollama** ou **LM Studio** (locais, sem custo e sem chave) ou cole a chave de OpenAI/Anthropic/Gemini no card *Provedor de IA*. Sem provedor, a aba Copiloto avisa que falta configuração e o console SQL da aba Warehouse continua funcionando — o repositório não embute chave de terceiros.

MCP server (para conectar Claude Code/Cursor):

```bash
cd mini-services/mcp-erp && bun install && bun run dev   # :3030
claude mcp add erp-data --transport http http://localhost:3030/mcp
```

## Copiloto de Dados (text-to-SQL)

Pergunta em português → LLM gera SQL sobre o star schema → **guard-rails** (apenas SELECT, statement único, LIMIT) → execução → resposta em linguagem de negócio. O SQL gerado é sempre exibido — transparência total. O prompt com schema semântico e few-shots está versionado na rota.

**IA plugável** — o provedor de LLM é escolhido por você, sem tocar em código ([`src/lib/ai`](src/lib/ai)):

| Camada | Como configura |
|---|---|
| UI | Aba Copiloto → card "Provedor de IA": OpenAI · Z.ai (GLM) · Claude · Gemini · DeepSeek · Groq · OpenRouter · **Ollama/LM Studio (locais, sem custo)** — com botão "Testar conexão" |
| Env | `LLM_PROVIDER` + `LLM_API_KEY` + `LLM_BASE_URL` + `LLM_MODEL` |
| Sem chave | Rota responde 503 com instrução de configuração; console SQL segue operante |

Resolução em cascata (UI → env), chave armazenada só no servidor e nunca retornada ao cliente (apenas máscara). Adapters fetch puros — o app não depende de SDK pago ou proprietário: com Ollama/LM Studio o copiloto roda local e sem custo.

## MCP — agentes operando o warehouse

`tools`: `warehouse_query` (SQL guardado) · `schema` · `pipeline_status` · `pipeline_run` · `kpi_resumo`. Documentação: [docs/mcp.md](docs/mcp.md).

## Protheus (ADVPL/TL++)

| Arquivo | O que demonstra |
|---|---|
| [`rest_pedidos.prw`](protheus/rest_pedidos.prw) | WSRESTFUL SC5/SC6 paginado com watermark — o contrato que o pipeline consome |
| [`consome_etl.prw`](protheus/consome_etl.prw) | Notificação de baixa SE1 + fila de reprocesso (outbox, at-least-once) |
| [`integracao_dw.tlpp`](protheus/integracao_dw.tlpp) | POO em TL++: interface, injeção de dependência, DAO, retry/backoff |

> **Escopo da demo:** a plataforma roda com a base local (SQLite) — o ETL não abre conexão com um appserver Protheus. O adaptador HTTP que consome este `WSRESTFUL` (bearer + `?since`) é o próximo passo; o contrato, o DTO e a paginação já são exatamente os mesmos. Detalhes no [case técnico](docs/case-tecnico.md).

## LGPD na prática

- **Minimização**: CNPJ/CPF nunca vai ao warehouse
- **DSAR**: `GET /api/lgpd/subject` (acesso) e `POST /api/lgpd/anonymize` (esquecimento — propaga ao DW reexecutando pipelines)
- **Auditoria**: trilha de eventos com titular mascarado

Docs: [docs/lgpd.md](docs/lgpd.md).

## Stack

Next.js (App Router) · TypeScript · Tailwind + shadcn/ui · Prisma (SQLite na demo / DDL PostgreSQL de produção em `sql/`) · recharts · LLM plugável (adapters fetch puros: OpenAI-compatible — cobre DeepSeek/Groq/OpenRouter/Ollama/LM Studio —, Anthropic e Gemini) · Node.js 20+

## Estrutura

```
src/
├── app/api/
│   ├── erp/v1/        # REST "TOTVS" (pedidos, clientes, produtos, títulos)
│   ├── pipelines/      # definição, execução e histórico
│   ├── dw/             # schema (catálogo) + query console (guard-rails)
│   ├── assistant/      # copiloto text-to-SQL
│   ├── lgpd/           # inventário, DSAR, auditoria
│   ├── dashboard/      # camada semântica do BI
│   └── seed/           # dados de demonstração + carga inicial
├── lib/
│   ├── etl.ts          # motor de ETL (watermark, idempotência, auditoria)
│   ├── erp/client.ts   # extração (única porta de leitura do OLTP)
│   ├── dw/             # queries analíticas + catálogo semântico
│   └── data/seed.ts    # gerador determinístico (24 meses)
├── components/dataplatform/  # 8 views + shell
mini-services/mcp-erp/        # MCP server (JSON-RPC 2.0, :3030)
protheus/                     # ADVPL/TLPP
sql/                          # DDL PostgreSQL (particionado)
docs/                         # arquitetura, case técnico, performance, mcp, lgpd
```

## Notas

- Dados 100% fictícios e reproduzíveis (PRNG semeado) — nenhuma informação real de empresas ou pessoas.
- O SQLite serve à demonstração; o DDL de produção (particionamento, índices, views) está em [`sql/`](sql/) e o estudo de performance em [`docs/performance.md`](docs/performance.md).

MIT
