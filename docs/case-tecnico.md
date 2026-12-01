# Case técnico — ERP Data Platform

> Documento de uma página para avaliação técnica. Código: [github.com/Getsuga01/erp-data-platform](https://github.com/Getsuga01/erp-data-platform)

**Em uma frase:** uma plataforma que leva os dados de um ERP transacional (estilo TOTVS Protheus) a um data warehouse dimensional e os entrega a três consumidores — BI, SQL ad-hoc e agentes de IA — com qualidade de dados e LGPD no caminho.

**Stack:** Next.js (App Router) · TypeScript estrito · Prisma · SQLite na demo / PostgreSQL particionado em `sql/` · Tailwind + shadcn/ui · recharts · MCP (JSON-RPC 2.0)

---

## O problema

Pergunta de gestão ("qual a margem por categoria?", "qual o DSO?", "o que vence em 30 dias?") não se responde no ERP: as tabelas são normalizadas, a consulta analítica compete com a operação e cada pergunta vira trabalho artesanal. O caminho padrão é extrair para um warehouse — e é aí que aparecem os problemas reais: extração que varre a base inteira, carga que duplica ao reprocessar, dashboard que quebra por dado sujo e dado pessoal que não deveria ter saído do ERP.

## Decisões que definem o projeto

| Decisão | Por quê |
|---|---|
| **Extração incremental por watermark**, não full load | O custo cresce com o volume *novo*, não com o histórico. Cada pipeline persiste o último `updatedAt` processado em `pipeline.watermark`. |
| **Idempotência por chave de negócio** (delete + insert no DW) | Reprocessar uma janela nunca duplica fato; falha no meio da carga não exige correção manual. |
| **Gate de qualidade antes do dashboard** | 15 regras em 6 categorias (completude, unicidade, integridade, consistência, frescor, reconciliação OLTP↔DW). Carga que falha o gate não é promovida, e o score fica auditado por run. |
| **Guard-rails no SQL gerado por LLM** | Apenas `SELECT`/`WITH`, statement único, `LIMIT` forçado. O SQL aparece para o usuário em vez de ficar escondido atrás da resposta. |
| **Minimização na origem (LGPD)** | CPF/CNPJ não é copiado para o warehouse. O DSAR de exclusão propaga ao DW reexecutando os pipelines, e cada acesso fica na trilha de auditoria. |
| **Contrato REST no formato do Protheus** (`C5_NUM`, `A1_NOME`, `{data, meta}`, `?since`) | O ETL consome o mesmo formato que um `WSRESTFUL` expõe: trocar a fonte não muda a camada de transformação. |

## Evidências

- **Volume:** 9.280 pedidos · 32.538 itens · 13.226 títulos · 31.243 linhas em `fat_vendas`, gerados de forma determinística em 24 meses de operação.
- **Os números fecham:** receita do mês de R$ 42.300.499,26 · margem 35,9% · ticket médio R$ 85.455,55 · DSO 75,8 dias · R$ 79,45 mi a receber — reconciliados entre OLTP e DW pelo próprio gate (score 100).
- **Performance:** estudo de caso com `EXPLAIN` antes/depois em [`docs/performance.md`](performance.md) — 42,3 s → 0,9 s (~47×) no modelo particionado.
- **Superfície:** 8 telas e 22 rotas de API; build com TypeScript estrito, sem `ignoreBuildErrors`.
- **Acessibilidade:** contraste AA medido em 755 elementos de texto nos dois temas, zero falhas; Lighthouse 100 em Acessibilidade, Boas Práticas e SEO nas 8 telas.

## O que eu faria diferente (e já sei que falta)

1. **O ETL da demo lê o SQLite direto.** O próximo passo é o adaptador HTTP que consome o `WSRESTFUL` do appserver (`ERP_BASE_URL` + bearer), preservando o DTO e a paginação que já existem.
2. **`C5_UPDATED` é convenção minha, não existe no dicionário Protheus.** Em produção o watermark vem de campo de controle com gatilho (SX7), de log de auditoria, ou de janela de reprocesso sobre `R_E_C_N_O_` — o recno cresce em insert, não em alteração.
3. **SQLite não vai para produção multi-instância.** Para deploy serverless o caminho é Turso/libSQL (mesmo dialeto, zero reescrita de SQL) ou o DDL PostgreSQL que já está no repositório.

## Como avaliar em 5 minutos

1. `screens/01-dashboard.png` — o resultado final.
2. Aba **Pipelines** — ETL com log por etapa, watermark e gate de qualidade.
3. `src/lib/etl.ts` — o motor (watermark, idempotência, auditoria).
4. Aba **Warehouse** — star schema e console SQL com guard-rails.
5. `protheus/` — o lado ERP em ADVPL/TL++.
