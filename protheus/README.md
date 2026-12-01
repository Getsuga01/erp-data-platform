# Integração Protheus (TOTVS) — ADVPL / TL++

Exemplos de código para o lado **ERP** da integração com o ERP Data Platform.
O projeto consome o ERP via contrato REST paginado com filtro incremental
(`?page&pageSize&since`) — exatamente o contrato destes exemplos.

> Exemplos educacionais bem comentados, alinhados às práticas do TOTVS
> (WSRESTFUL, BeginSql/EndSql, FWRest, FWJsonSerialize). Validar em
> ambiente de testes antes de produção.

## Arquivos

| Arquivo | Linguagem | O que demonstra |
|---|---|---|
| `rest_pedidos.prw` | ADVPL | WSRESTFUL expondo SC5/SC6 com paginação e watermark — a "fonte" real que o pipeline de vendas consumiria |
| `consome_etl.prw` | ADVPL | Protheus como **cliente** REST: notificação de baixa de títulos (SE1) + fila de reprocesso com entrega garantida (padrão outbox) |
| `integracao_dw.tlpp` | TL++ | POO moderna: interfaces, injeção de dependência, DAO e serviço de publicação de eventos com retry/backoff |

## Mapa de tabelas Protheus → Warehouse

| Protheus | Conteúdo | Destino no DW |
|---|---|---|
| `SA1` | Clientes | `dim_cliente` |
| `SA3` | Vendedores | `dim_cliente.vendedor` |
| `SB1` | Produtos | `dim_produto` |
| `SC5` / `SC6` | Pedidos de venda (cabeçalho/itens) | `fat_vendas` |
| `SE1` | Contas a receber | `fat_financeiro` (tipo = receber) |
| `SE2` | Contas a pagar | `fat_financeiro` (tipo = pagar) |
| `SM0` | Filiais | `dim_unidade` |
| `SD1`/`SD2`, `SF2` | Movimentos/NF | (extensão) fat_compras, fat_notas |

## Deploy

1. **Compilar**: importar os fontes no TDS (TOTVS Developer Studio) e compilar para o appserver (o `.tlpp` exige appserver com TL++ habilitado).
2. **Publicar o REST**: o `WSRESTFUL pedidos` fica disponível em `http://<appserver>:8080/rest/pedidos?page=1&pageSize=500`.
3. **Apontar o pipeline**: no Data Platform, a URL base da fonte (`src/lib/erp/client.ts`) troca o ERP simulado pelo endereço real — o contrato é o mesmo.
4. **Segurança**: em produção, proteger o REST com OAuth2/bearer (Protheus suporta via `WSRESTFUL` + `SECURITY`) e HTTPS.

## Boas práticas aplicadas

- **Carga incremental por watermark** (`updatedAt > since`) — nunca varrer a base inteira a cada execução.
- **Idempotência** — a resposta alimenta um delete+insert por chave de negócio no DW; reprocessar nunca duplica.
- **Outbox pattern** — falhas de rede não travam a rotina do usuário: o evento vai para fila (`ZZ1`) e um job reenvia (at-least-once).
- **Consulta indexada** — `BeginSql` com `ORDER BY` por `R_E_C_N_O_` e filtros sargáveis (funções aplicadas ao parâmetro, nunca à coluna).
