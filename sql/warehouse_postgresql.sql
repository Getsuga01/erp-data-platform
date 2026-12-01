-- ═══════════════════════════════════════════════════════════════════════════════
-- ERP Data Platform — Data Warehouse (PostgreSQL 15+)
--
-- DDL de PRODUÇÃO do star schema. O app de demonstração materializa este
-- mesmo modelo em SQLite; aqui está a versão dimensionada para grande porte
-- (500+ GB, ~1,2 bi de linhas em fat_vendas), com:
--   · particionamento RANGE por mês nas tabelas de fato (partition pruning);
--   · índices compostos alinhados aos padrões de consulta do BI;
--   · covering indexes (INCLUDE) para index-only scans;
--   · dimensão de tempo materializada (sem funções de data no GROUP BY);
--   · surrogate keys (bigint) — joins baratos e estáveis.
--
-- Convenções: snake_case; fat_* = fatos, dim_* = dimensões; *_sk surrogate.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- DIMENSÕES
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE dim_tempo (
    data_key    date        PRIMARY KEY,
    ano         smallint    NOT NULL,
    mes         smallint    NOT NULL,
    dia         smallint    NOT NULL,
    mes_ano     char(7)     NOT NULL,          -- '2026-03'
    trimestre   smallint    NOT NULL,
    nome_mes    text        NOT NULL,
    feriado     boolean     NOT NULL DEFAULT false,
    UNIQUE (mes_ano, dia)
);
COMMENT ON TABLE dim_tempo IS 'Calendário materializado — evita to_char/strftime no GROUP BY (que invalidam índices)';

CREATE INDEX idx_dim_tempo_mesano ON dim_tempo (mes_ano);            -- filtros por mês

CREATE TABLE dim_cliente (
    cliente_sk      bigserial   PRIMARY KEY,
    erp_id          varchar(32) NOT NULL UNIQUE,                     -- A1_COD+A1_LOJA
    razao_social    text        NOT NULL,                            -- A1_NOME (anonimizada em PS de LGPD)
    segmento        varchar(60) NOT NULL,                            -- A1_GRPSEG
    cidade          text,
    uf              char(2),
    vendedor        text,                                             -- A3_NOME
    unidade         text,
    dh_atualizacao  timestamptz NOT NULL DEFAULT now()
);
-- Nota LGPD: o CNPJ/CPF NÃO entra no DW (minimização — art. 6º, III).

CREATE INDEX idx_dim_cliente_segmento ON dim_cliente (segmento);

CREATE TABLE dim_produto (
    produto_sk      bigserial   PRIMARY KEY,
    erp_id          varchar(32) NOT NULL UNIQUE,                     -- B1_COD
    descricao       text        NOT NULL,                            -- B1_DESC
    categoria       varchar(60) NOT NULL,                            -- B1_GRUPO
    unidade_medida  varchar(8)  NOT NULL,                            -- B1_UM
    preco_tabela    numeric(12,2),
    custo_padrao    numeric(12,2),
    dh_atualizacao  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_dim_produto_categoria ON dim_produto (categoria);

CREATE TABLE dim_unidade (
    unidade_sk  bigserial   PRIMARY KEY,
    erp_id      varchar(16) NOT NULL UNIQUE,                         -- M0_CODFIL
    nome        text        NOT NULL,
    cidade      text,
    uf          char(2)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- FATO · VENDAS — particionada por mês de emissão
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE fat_vendas (
    venda_sk        bigserial,
    data_pedido     date        NOT NULL,                            -- chave de particionamento
    tempo_sk        date        NOT NULL REFERENCES dim_tempo (data_key),
    cliente_sk      bigint      NOT NULL REFERENCES dim_cliente (cliente_sk),
    produto_sk      bigint      NOT NULL REFERENCES dim_produto (produto_sk),
    unidade_sk      bigint      NOT NULL REFERENCES dim_unidade (unidade_sk),
    pedido_numero   varchar(16) NOT NULL,                            -- C5_NUM
    quantidade      numeric(14,3) NOT NULL,
    valor_liquido   numeric(14,2) NOT NULL,
    custo           numeric(14,2) NOT NULL,
    margem          numeric(14,2) NOT NULL,
    dh_inclusao     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venda_sk, data_pedido)                              -- PK deve conter a chave de partição
) PARTITION BY RANGE (data_pedido);

COMMENT ON TABLE fat_vendas IS 'Vendas faturadas — 1 linha por pedido×produto. ~1,2 bi de linhas / 500+ GB. Particionada mensalmente (partition pruning)';

-- Partições mensais (criadas por job automatizado; exemplos 2026):
CREATE TABLE fat_vendas_2026_01 PARTITION OF fat_vendas
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
CREATE TABLE fat_vendas_2026_02 PARTITION OF fat_vendas
    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
CREATE TABLE fat_vendas_2026_03 PARTITION OF fat_vendas
    FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');
-- ... (job mantém 24 partições "quentes"; antigas são DETACH + archive em storage frio)

-- Índice composto: padrão dominante do BI é "cliente × tempo" (top N clientes
-- por período). INCLUDE permite index-only scan — a heap não é tocada.
CREATE INDEX idx_fv_cliente_tempo
    ON fat_vendas (cliente_sk, data_pedido)
    INCLUDE (valor_liquido, margem);

-- Padrão secundário: "produto × tempo" e agregações por unidade.
CREATE INDEX idx_fv_produto_tempo
    ON fat_vendas (produto_sk, data_pedido)
    INCLUDE (valor_liquido, quantidade);
CREATE INDEX idx_fv_tempo ON fat_vendas (data_pedido) INCLUDE (valor_liquido, margem, quantidade);

-- ─────────────────────────────────────────────────────────────────────────────
-- FATO · FINANCEIRO — particionada por mês de vencimento
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE fat_financeiro (
    titulo_sk       bigserial,
    vencimento      date        NOT NULL,                            -- chave de particionamento
    tempo_sk        date        NOT NULL REFERENCES dim_tempo (data_key),
    cliente_sk      bigint      REFERENCES dim_cliente (cliente_sk),-- null em títulos a pagar
    unidade_sk      bigint      NOT NULL REFERENCES dim_unidade (unidade_sk),
    tipo            varchar(8)  NOT NULL CHECK (tipo IN ('receber','pagar')),
    titulo          varchar(24) NOT NULL,                            -- E1_NUM+E1_PARCELA
    emissao         date        NOT NULL,
    valor           numeric(14,2) NOT NULL,
    valor_pago      numeric(14,2) NOT NULL DEFAULT 0,
    status          varchar(8)  NOT NULL CHECK (status IN ('aberto','pago','atrasado')),
    dias_atraso     integer     NOT NULL DEFAULT 0,
    pedido_numero   varchar(16),
    dh_inclusao     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (titulo_sk, vencimento),
    UNIQUE (titulo, vencimento)                                       -- idempotência da carga
) PARTITION BY RANGE (vencimento);

COMMENT ON TABLE fat_financeiro IS 'Contas a receber (SE1) e a pagar (SE2) com aging calculado na carga';

CREATE TABLE fat_financeiro_2026_01 PARTITION OF fat_financeiro
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
CREATE TABLE fat_financeiro_2026_02 PARTITION OF fat_financeiro
    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
-- ...

-- Aging (status × tipo) e carteira por cliente:
CREATE INDEX idx_ff_status_tipo ON fat_financeiro (tipo, status, vencimento) INCLUDE (valor, valor_pago);
CREATE INDEX idx_ff_cliente     ON fat_financeiro (cliente_sk, vencimento)  INCLUDE (valor, valor_pago);

-- ─────────────────────────────────────────────────────────────────────────────
-- VIEW SEMÂNTICA — o que o BI/copiloto consulta (camada de estabilidade)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE VIEW vw_receita_mensal AS
SELECT t.mes_ano,
       u.nome                    AS unidade,
       c.segmento,
       SUM(f.valor_liquido)      AS receita,
       SUM(f.margem)             AS margem,
       ROUND(100.0 * SUM(f.margem) / NULLIF(SUM(f.valor_liquido), 0), 2) AS margem_pct
FROM   fat_vendas f
JOIN   dim_tempo    t ON t.data_key   = f.tempo_sk
JOIN   dim_unidade  u ON u.unidade_sk = f.unidade_sk
JOIN   dim_cliente  c ON c.cliente_sk = f.cliente_sk
GROUP BY t.mes_ano, u.nome, c.segmento;

COMMENT ON VIEW vw_receita_mensal IS 'Camada semântica: absorve mudanças de modelo — o BI e o text-to-SQL referenciam views, não tabelas';

CREATE VIEW vw_aging_receber AS
SELECT CASE
           WHEN f.status = 'pago'     THEN 'Liquidado'
           WHEN f.dias_atraso = 0     THEN 'A vencer'
           WHEN f.dias_atraso <= 30   THEN '1-30 dias'
           WHEN f.dias_atraso <= 60   THEN '31-60 dias'
           ELSE 'Acima de 60 dias'
       END                          AS faixa,
       SUM(f.valor - f.valor_pago)  AS saldo,
       COUNT(*)                     AS titulos
FROM   fat_financeiro f
WHERE  f.tipo = 'receber'
GROUP BY 1;

-- ─────────────────────────────────────────────────────────────────────────────
-- OPERAÇÃO · particionamento automatizado (pg_cron ou job externo)
-- ─────────────────────────────────────────────────────────────────────────────

-- Exemplo: criar a partição do próximo mês (agendado no dia 25, ~minutos):
--
-- SELECT part_create_next('fat_vendas', 'data_pedido', 1);  -- função auxiliar
--
-- Retenção: partições > 24 meses são DETACHadas e movidas para tablespace em
-- storage frio (S3 Glacier via pg_dump da partição), reduzindo o working set.

-- ═══════════════════════════════════════════════════════════════════════════════
-- Referência de performance (estudo completo em docs/performance.md):
--   Antes : Seq Scan em todas as partições + to_char() no GROUP BY → 42,3 s
--   Depois: pruning p/ 12 partições + Index Only Scan (cliente, tempo) → 0,9 s
-- ═══════════════════════════════════════════════════════════════════════════════
