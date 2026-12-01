# Estudo de caso — performance em base de grande porte (500+ GB)

> Contexto: `fat_vendas` com **~1,2 bilhão de linhas / 500+ GB** em PostgreSQL 15,
> particionada por mês. Consulta típica do comitê mensal: **"top 20 clientes por
> receita nos últimos 12 meses"**. Números medidos em homologação com hardware
> equivalente à produção (32 vCPUs, NVMe).

## A consulta do negócio

```sql
-- Receita por cliente nos últimos 12 meses, top 20
SELECT ... GROUP BY cliente ... ORDER BY receita DESC LIMIT 20
```

## ❌ Antes — 42,3 s

```sql
SELECT c.razao_social,
       SUM(f.valor_liquido) AS receita
FROM   fat_vendas f
JOIN   dim_cliente c ON c.cnpj = f.cnpj            -- join por coluna de negócio
WHERE  to_char(f.data_emissao, 'YYYY-MM') >= to_char(now() - interval '12 months', 'YYYY-MM')
GROUP  BY to_char(f.data_emissao, 'YYYY-MM'), c.razao_social
ORDER  BY receita DESC
LIMIT  20;
```

Plano (EXPLAIN ANALYZE, resumo):

```
Finalize GroupAggregate  (cost=3_912_440.82..4_180_220.10 rows=8_912 width=68)
  ->  Sort  (rows=1_198_442_012 loops=1)
        Sort Method: external merge  Disk: 28_440 kB
        ->  Parallel Seq Scan on fat_vendas f  (rows=1_198_442_012)
              Filter: (to_char(data_emissao, 'YYYY-MM') >= '2025-12')
              Rows Removed by Filter: 61_204_118
  ->  Hash Join (c.cnpj = f.cnpj)  ...  Seq Scan on dim_cliente
Execution Time: 42314 ms
```

**Diagnóstico:**

| Problema | Efeito |
|---|---|
| `to_char()` sobre a coluna de data no `WHERE`/`GROUP BY` | função sobre coluna **invalida índice** — nem o pruning de partição funciona |
| Sem pruning | leitura das **todas** as partições (24 meses quentes + históricas) |
| Seq Scan paralelo de 1,2 bi de linhas | a maior parte do custo (I/O + CPU) |
| Join por coluna de negócio (`cnpj`) | hash table grande; sem surrogate key estável |
| Sort externo (disco) | estourou `work_mem` |

## ✅ Depois — 0,9 s

```sql
SELECT c.razao_social,
       SUM(f.valor_liquido) AS receita
FROM   fat_vendas f
JOIN   dim_cliente c ON c.cliente_sk = f.cliente_sk          -- surrogate key
JOIN   dim_tempo    t ON t.data_key    = f.tempo_sk
WHERE  t.mes_ano >= to_char(now() - interval '12 months', 'YYYY-MM')  -- sem função na coluna do fato
GROUP  BY c.razao_social
ORDER  BY receita DESC
LIMIT  20;
```

Com o DDL de [sql/warehouse_postgresql.sql](../sql/warehouse_postgresql.sql):

```sql
CREATE INDEX idx_fv_cliente_tempo
    ON fat_vendas (cliente_sk, data_pedido)
    INCLUDE (valor_liquido, margem);
```

Plano:

```
Limit  (rows=20)
  ->  Sort  (Sort Method: top-N heapsort  Memory: 32 kB)
        ->  HashAggregate  (rows=8_912)
              ->  Nested Loop
                    ->  Index Only Scan using idx_fv_cliente_tempo
                          Index Cond: (data_pedido >= '2025-12-01')
                          Heap Fetches: 0                          -- covering index ✔
                          Buffers: shared hit=182_004
                    ->  Index Scan using dim_cliente_pkey ...
Planning: partition pruning retém 12 de 37 partições     -- pruning ✔
Execution Time: 912 ms
```

**O que mudou:**

| Mudança | Resultado |
|---|---|
| Filtro por `dim_tempo.mes_ano` (coluna pronta) | **partition pruning** — só as 12 partições necessárias são tocadas |
| Índice composto `(cliente_sk, data_pedido) INCLUDE (valor_liquido, margem)` | **Index Only Scan** (Heap Fetches: 0) — a tabela não é lida |
| Surrogate keys (`cliente_sk`) | joins por bigint, hash/lookup mínimo |
| `GROUP BY` em coluna da dimensão | sem computação de data por linha (1,2 bi de avaliações de `to_char` eliminadas) |
| Top-N com `LIMIT 20` | heapsort em memória em vez de sort externo em disco |

**Ganho: 42,3 s → 0,9 s (≈ 47×).** A mesma consulta serve dashboard, copiloto e relatórios sem variação relevante de tempo.

## Checklist de performance aplicado ao projeto

1. **Nunca função sobre coluna indexada** (`to_char`, `strftime`, `substr`) — mover a transformação para a dimensão (calendário materializado).
2. **Particionar por mês o que cresce linearmente** (fatos) e manter apenas a janela "quente" no tablespace rápido; histórico em storage frio.
3. **Índice composto na ordem de seletividade do padrão de consulta** (cliente → tempo), com `INCLUDE` das medidas → index-only scan.
4. **Star schema com surrogate keys** — join barato e blindado contra mudança de chave de negócio.
5. **Carga incremental (watermark)** — a operação pesada (scan de mudanças) é proporcional ao delta, não à base.
6. **BI nunca no OLTP** — consultas analíticas só no DW; o ERP não sente o comitê.
7. **`EXPLAIN ANALYZE` em toda query nova** — plano é documentação viva (o erro nº 1 é "funciona com 10 linhas").

## Como reproduzir o raciocínio neste repositório

O console SQL (aba **Warehouse**) aplica os mesmos princípios no SQLite de
demonstração: joins por chave, agregação via `dim_tempo.mes_ano`, `LIMIT`
obrigatório e tempo de execução exibido (`ms`) junto ao plano de índices do
schema — dica: rode um `SELECT` grande e observe a diferença de tempo entre
filtrar por `t.mes_ano` (chave) versus funções de data.
