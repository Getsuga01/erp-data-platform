# Arquitetura

```mermaid
flowchart LR
    subgraph ERP["ERP (Protheus)"]
        SA1["SA1 Clientes"]
        SB1["SB1 Produtos"]
        SC5["SC5/SC6 Pedidos"]
        SE1["SE1/SE2 Títulos"]
        SM0["SM0 Filiais"]
        REST["REST (ADVPL/TL++)"]
    end

    subgraph PLATFORM["ERP Data Platform (Next.js)"]
        API["API REST /api/erp/v1\n(paginação + since)"]
        ETL["Motor de ETL\n(watermark incremental)"]
        subgraph DW["Data Warehouse (star schema)"]
            FV["fat_vendas"]
            FF["fat_financeiro"]
            DC["dim_*"]
        end
        SEM["Camada semântica\n(views + guard-rails)"]
        COPILOT["Copiloto de Dados\n(text-to-SQL)"]
        MCP["MCP Server\n(:3030)"]
        BI["Dashboards & Relatórios"]
    end

    USER["Gestor / Analista"] --> BI
    USER --> COPILOT
    AGENT["Agentes de IA\n(Claude Code, Cursor)"] <--> MCP

    SA1 & SB1 & SC5 & SE1 & SM0 --> REST
    REST -->|"JSON paginado\nupdatedAt > watermark"| API
    API --> ETL
    ETL -->|"extract → transform → load\nruns auditadas"| FV & FF & DC
    FV & FF & DC --> SEM
    SEM --> BI
    SEM --> COPILOT
    SEM -->|"SELECT only + LIMIT"| MCP
    COPILOT -->|"LLM gera SQL"| SEM
```

## Decisões de arquitetura (e o porquê)

### 1. DW separado do OLTP — o ERP nunca serve ao BI
Todas as consultas analíticas (dashboard, copiloto, console, MCP) leem **apenas** o star schema. O ERP simulado só é tocado pelo extrator do ETL. Isso protege a base transacional de scans pesados — padrão obrigatório quando o ERP roda o faturamento da empresa.

### 2. Extração via contrato REST, não acesso direto ao banco
O ETL consome a API `/api/erp/v1/*` (as mesmas funções que o endpoint expõe). Em produção, o `rest_pedidos.prw` (ADVPL) fornece esse contrato no Protheus. Trocar a fonte = trocar a URL base, sem mudar o pipeline. É também o que permite testar a integração com o ERP simulado de ponta a ponta neste repositório.

### 3. Carga incremental por watermark
Cada pipeline guarda o maior `updatedAt` processado e extrai apenas `updatedAt > watermark` (CDC-like). A execução é **idempotente**: o load é delete+insert por chave de negócio — reprocessar um lote nunca duplica. Runs e etapas ficam auditadas (`pipeline_run` / `pipeline_step`), como o monitor de um Azure Data Factory.

### 4. Star schema com surrogate keys e dimensão de tempo materializada
Joins por chave simples e `GROUP BY` em colunas prontas (`mes_ano`) — sem funções sobre colunas de data (que invalidam índices). No PostgreSQL de produção ([sql/](../sql/)) os fatos são particionados por mês.

### 5. Guard-rails em toda camada de consulta
Console SQL, Copiloto e MCP passam pelo mesmo validador: apenas `SELECT`/`WITH`, statement único, `LIMIT` forçado. A IA **gera** SQL, mas não **decide** o que pode executar.

### 6. LGPD por design
O DW não recebe CNPJ/CPF (minimização). Direitos do titular (acesso/anonimização) são endpoints funcionais com trilha de auditoria; a anonimização **propaga ao DW** reexecutando os pipelines — o "esquecimento" também vale para a camada analítica.

### 7. MCP como interface para agentes
O mesmo warehouse é consumível por Claude Code/Cursor via MCP (`mini-services/mcp-erp`). Ferramentas: `warehouse_query`, `schema`, `pipeline_status`, `pipeline_run`, `kpi_resumo`. É o caminho para o time de TI operar dados por linguagem natural com segurança.

## Componentes

| Camada | Onde | Papel |
|---|---|---|
| ERP simulado | `src/lib/data/seed.ts` | 24 meses de operação fictícia (9k+ pedidos, 32k+ itens, 13k+ títulos) |
| Extração | `src/lib/erp/client.ts` | Única porta de leitura do OLTP (contrato REST) |
| Orquestração | `src/lib/etl.ts` | Pipelines incremental/full com runs auditadas |
| Warehouse | `prisma/schema.prisma` (camada `Dim*`/`Fat*`) + `sql/` (DDL PostgreSQL) | Star schema |
| Camada semântica | `src/lib/dw/queries.ts` | KPIs, séries, aging, DSO, console com guard-rails |
| Copiloto | `src/app/api/assistant/route.ts` | Text-to-SQL em 2 etapas (gerar → resumir) |
| MCP | `mini-services/mcp-erp` | JSON-RPC 2.0 / Streamable HTTP :3030 |
| LGPD | `src/app/api/lgpd/*` + `src/lib/lgpd/catalog.ts` | Inventário, DSAR, anonimização, auditoria |

## Evoluções naturais (roadmap)

- **Agendamento**: cron do app dispara os pipelines (hoje: manual ou via API/MCP).
- **SCD Type 2** nas dimensões (histórico de mudanças de cliente/produto).
- **Qualidade de dados**: checks pós-carga (row counts, not-null, regras de negócio) bloqueando o publish.
- **Streaming**: eventos do ERP (consome_etl.prw) alimentando fila (Kafka/Rabbit) para carga quase em tempo real.
