// ─────────────────────────────────────────────────────────────────────────────
// Inventário de dados pessoais (LGPD · art. 38, V — "registro das operações
// de tratamento"). Estruturado para responder auditorias: o que é pessoal,
// onde está, por quê (finalidade/base legal), por quanto tempo (retenção) e
// qual o controle técnico aplicado.
// ─────────────────────────────────────────────────────────────────────────────

export interface InventarioItem {
  tabela: string;
  campo: string;
  dado: string;
  classificacao: 'pessoal' | 'sensível' | 'não-pessoal';
  finalidade: string;
  baseLegal: string;
  retencao: string;
  controle: string;
}

export const INVENTARIO_LGPD: InventarioItem[] = [
  {
    tabela: 'erp_cliente',
    campo: 'documento',
    dado: 'CNPJ/CPF do cliente',
    classificacao: 'pessoal',
    finalidade: 'Emissão de nota fiscal e cobrança (obrigação fiscal)',
    baseLegal: 'Obrigação legal (art. 7º, II e art. 11 do CTN)',
    retencao: '5 anos após encerramento do relacionamento (decreto 20.910/32 + fiscal)',
    controle: 'Acesso restrito à camada OLTP; NÃO é carregado ao DW (minimização). Anonimizado em PS de LGPD.',
  },
  {
    tabela: 'erp_cliente',
    campo: 'nome',
    dado: 'Razão social do cliente',
    classificacao: 'pessoal',
    finalidade: 'Identificação comercial e análise de receita por cliente',
    baseLegal: 'Execução de contrato (art. 7º, V)',
    retencao: '5 anos após encerramento',
    controle: 'No DW apenas para análise; substituído por "TITULAR ANONIMIZADO" quando exercido o direito.',
  },
  {
    tabela: 'erp_cliente',
    campo: 'cidade, uf, segmento',
    dado: 'Localização e segmento',
    classificacao: 'não-pessoal',
    finalidade: 'Análise regional e de portfólio',
    baseLegal: 'Legítimo interesse (art. 7º, IX)',
    retencao: 'Indeterminada (dados agregados)',
    controle: 'Sem restrição — não identifica titular isoladamente.',
  },
  {
    tabela: 'erp_titulo',
    campo: 'emissao, vencimento, valor, baixa',
    dado: 'Histórico financeiro do relacionamento',
    classificacao: 'não-pessoal',
    finalidade: 'Contas a receber/pagar, DSO, aging',
    baseLegal: 'Execução de contrato (art. 7º, V)',
    retencao: '5 anos (prescrição tributária)',
    controle: 'Carregado ao DW apenas como fato agregável por cliente.',
  },
  {
    tabela: 'fat_financeiro / fat_vendas',
    campo: 'todas as colunas',
    dado: 'Fatos analíticos',
    classificacao: 'não-pessoal',
    finalidade: 'BI e relatórios gerenciais',
    baseLegal: 'Legítimo interesse (art. 7º, IX)',
    retencao: 'Indeterminada (dados agregados/anonimizados por design)',
    controle: 'Sem CNPJ/CPF no DW (privacy by design); acesso somente leitura.',
  },
  {
    tabela: 'lgpd_evento',
    campo: 'acao, titular, detalhe, createdAt',
    dado: 'Trilha de auditoria de direitos do titular',
    classificacao: 'não-pessoal',
    finalidade: 'Comprovar atendimento a direitos (acesso/anonimização) — art. 18',
    baseLegal: 'Obrigação legal (art. 37/38)',
    retencao: '5 anos',
    controle: 'Documento do titular armazenado mascarado (ex.: 12.***.***/0001-90).',
  },
];

export function maskDocumento(doc: string): string {
  const limpo = doc.replace(/\D/g, '');
  if (limpo.length < 12) return doc;
  return `${limpo.slice(0, 2)}.***.***/****-${limpo.slice(-2)}`;
}
