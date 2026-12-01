import { z } from 'zod';
import { fail, ok, handleRouteError, validateBody } from '@/lib/api-helpers';
import { resolveLlm, type LlmResolution } from '@/lib/ai';
import { buildSqlPromptSchema } from '@/lib/dw/catalog';
import { runWarehouseQuery, type QueryResult } from '@/lib/dw/queries';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// ─────────────────────────────────────────────────────────────────────────────
// Copiloto de Dados — text-to-SQL governado.
//   pergunta (PT-BR) → LLM gera SQL → guard-rails → executa no DW →
//   LLM resume o resultado em linguagem de negócio.
// O SQL é sempre exibido ao usuário (transparência) e passa pelas mesmas
// restrições do console: apenas SELECT, statement único, LIMIT aplicado.
// ─────────────────────────────────────────────────────────────────────────────

const bodySchema = z.object({ pergunta: z.string().trim().min(3, 'Digite uma pergunta') });

const SQL_SYSTEM = `Você é um engenheiro de dados sênior. Gere UM comando SQL (dialeto SQLite) que responda à pergunta do usuário sobre o data warehouse de uma indústria de embalagens.

MODELO DE DADOS:
${buildSqlPromptSchema()}

REGRAS:
- Apenas SELECT/WITH; nunca DML/DDL.
- JOINS (única forma correta, por surrogate keys): fat_vendas.clienteId=dim_cliente.id, fat_vendas.produtoId=dim_produto.id, fat_vendas.unidadeId=dim_unidade.id, fat_vendas.tempoId=dim_tempo.id, fat_financeiro.tempoId=dim_tempo.id, fat_financeiro.clienteId=dim_cliente.id, fat_financeiro.unidadeId=dim_unidade.id. NUNCA compare dim.codigo com fat.*Id.
- Receita = fat_vendas.valorLiquido; margem R$ = fat_vendas.margem; quantidade = fat_vendas.quantidade.
- Atraso financeiro: fat_financeiro.tipo='receber' AND status='atrasado' (diasAtraso > 0). Inadimplência/atraso e saldos em aberto são sobre TODOS os períodos — NÃO filtre por mês salvo se o usuário pedir um período específico.
- DATAS: fat_financeiro.emissao/vencimento são epoch millis (INTEGER). Para qualquer análise temporal use SEMPRE a dim_tempo (mesAno 'YYYY-MM', ano, mes, nomeMes) via JOIN — nunca strftime() direto nas colunas de data dos fatos. Para "hoje": t.mesAno = strftime('%Y-%m','now'). "Últimos N meses": t.mesAno >= strftime('%Y-%m','now','-N months').
- Valores monetários em reais (REAL). Sempre use LIMIT (máx. 200) e agregue (GROUP BY) em vez de listar milhares de linhas.
- Responda SOMENTE com o SQL, sem explicações, sem markdown, sem crases.

EXEMPLOS:
Pergunta: receita por mês nos últimos 12 meses
SQL: SELECT t.mesAno, ROUND(SUM(f.valorLiquido),2) AS receita FROM fat_vendas f JOIN dim_tempo t ON t.id=f.tempoId WHERE t.mesAno >= strftime('%Y-%m','now','-11 months') GROUP BY t.mesAno ORDER BY t.mesAno
Pergunta: top 5 clientes por receita no ano
SQL: SELECT c.nome AS cliente, ROUND(SUM(f.valorLiquido),2) AS receita FROM fat_vendas f JOIN dim_cliente c ON c.id=f.clienteId JOIN dim_tempo t ON t.id=f.tempoId WHERE t.ano = CAST(strftime('%Y','now') AS INTEGER) GROUP BY c.nome ORDER BY receita DESC LIMIT 5
Pergunta: margem média por categoria de produto no último ano
SQL: SELECT p.categoria, ROUND(AVG(f.margem),2) AS margemMedia, ROUND(SUM(f.valorLiquido),2) AS receita FROM fat_vendas f JOIN dim_produto p ON p.id=f.produtoId JOIN dim_tempo t ON t.id=f.tempoId WHERE t.mesAno >= strftime('%Y-%m','now','-11 months') GROUP BY p.categoria ORDER BY margemMedia DESC`;

const ANSWER_SYSTEM =
  'Você é um analista de BI. Receba o resultado de uma consulta SQL (JSON) e a pergunta original do usuário. Responda em português do Brasil, em no máximo 4 frases, com os números corretos (valores em R$, formatados com pt-BR). Seja direto e útil para um gestor. Não invente dados além do que foi fornecido.';

function extractSql(text: string): string | null {
  const fence = text.match(/```(?:sql)?\s*([\s\S]*?)```/i);
  const candidate = (fence ? fence[1] : text).trim();
  if (/^(select|with)\b/i.test(candidate)) return candidate.replace(/;+\s*$/, '');
  return null;
}

export async function POST(req: Request) {
  try {
    const { pergunta } = await validateBody(req, bodySchema);

    // 1) Geração do SQL pelo LLM (provedor plugável: banco → env → fallback)
    let llm: LlmResolution | undefined;
    let sql: string;
    try {
      llm = await resolveLlm();
      const raw = await llm.provider.complete([
        { role: 'system', content: SQL_SYSTEM },
        { role: 'user', content: pergunta },
      ]);
      const parsed = extractSql(raw);
      if (!parsed) {
        return fail('Não consegui gerar uma consulta segura para essa pergunta. Tente reformular (ex.: "receita por mês", "top clientes por faturamento").', 422);
      }
      sql = parsed;
    } catch (sdkError) {
      console.error('[copiloto] erro ao gerar SQL:', sdkError);
      const detalhe = sdkError instanceof Error ? sdkError.message : '';
      return fail(`O provedor de IA configurado (${llm?.provider.label ?? 'desconhecido'}) está indisponível: ${detalhe}. Configure outro provedor no cartão "Provedor de IA" ou use o console SQL da aba Warehouse.`, 503);
    }

    // 2) Guard-rails + execução
    let result: QueryResult;
    try {
      result = await runWarehouseQuery(sql, 200);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return ok({
        pergunta,
        sql,
        erroExecucao: `O SQL gerado falhou: ${msg}. Tente reformular a pergunta.`,
      });
    }

    // 3) Resposta em linguagem de negócio (mesmo provedor resolvido)
    let resposta = '';
    try {
      const resumo = {
        colunas: result.colunas,
        linhas: result.linhas.slice(0, 25),
        totalLinhas: result.rowcount,
      };
      const rawResumo = await llm.provider.complete([
        { role: 'system', content: ANSWER_SYSTEM },
        { role: 'user', content: `Pergunta: ${pergunta}\n\nResultado da consulta (JSON):\n${JSON.stringify(resumo)}` },
      ]);
      resposta = rawResumo.trim();
    } catch (sdkError) {
      console.error('[copiloto] erro ao resumir:', sdkError);
      resposta = `${result.rowcount} linha(s) retornada(s) — veja a tabela abaixo.`;
    }

    return ok({ pergunta, sql, colunas: result.colunas, linhas: result.linhas, rowcount: result.rowcount, ms: result.ms, resposta, ia: llm.provider.label });
  } catch (error) {
    return handleRouteError(error);
  }
}
