import { db } from '@/lib/db';
import { Rng } from '@/lib/data/rng';

// ─────────────────────────────────────────────────────────────────────────────
// Seed de demonstração — base operacional do ERP (domínio: indústria de
// embalagens). Dados 100% fictícios e reproduzíveis (PRNG semeado).
//
// Volume gerado: 4 filiais · 7 vendedores · 26 clientes · 24 produtos ·
// ~11 mil pedidos · ~44 mil itens · ~23 mil títulos em 24 meses de operação.
// ─────────────────────────────────────────────────────────────────────────────

const SEED = 20260301;

const UNIDADES = [
  { codigo: '01', nome: 'Matriz — Vale do Itajaí', cidade: 'Içara', uf: 'SC' },
  { codigo: '02', nome: 'Filial Sul Metropolitana', cidade: 'Curitiba', uf: 'PR' },
  { codigo: '03', nome: 'Filial Sudeste', cidade: 'Campinas', uf: 'SP' },
  { codigo: '04', nome: 'Filial Nordeste', cidade: 'Recife', uf: 'PE' },
];

const VENDEDORES = [
  'Ana Kirsch', 'Bruno Salles', 'Carla Menezes', 'Diego Okamoto',
  'Elaine Prado', 'Fábio Berger', 'Gisele Duarte',
];

const CLIENTES = [
  // nome, segmento, cidade, uf, peso na receita (Pareto)
  { nome: 'Alimentos Serra Azul S.A.', segmento: 'Alimentos', cidade: 'Chapecó', uf: 'SC', peso: 10 },
  { nome: 'Bebidas Vale do Sol Ltda.', segmento: 'Bebidas', cidade: 'Videira', uf: 'SC', peso: 9 },
  { nome: 'Metalúrgica Horizonte S.A.', segmento: 'Metalurgia', cidade: 'Joinville', uf: 'SC', peso: 8 },
  { nome: 'Pharma Vida Indústria Ltda.', segmento: 'Farmacêutica', cidade: 'São José', uf: 'SC', peso: 7 },
  { nome: 'Cosméticos Aurora S.A.', segmento: 'Cosméticos', cidade: 'Guarulhos', uf: 'SP', peso: 7 },
  { nome: 'Distribuidora Pampa Norte', segmento: 'Distribuição', cidade: 'Canoas', uf: 'RS', peso: 6 },
  { nome: 'E-commerce Rápido Log', segmento: 'E-commerce', cidade: 'Barueri', uf: 'SP', peso: 6 },
  { nome: 'Agro Sementes Campo Belo', segmento: 'Agro', cidade: 'Londrina', uf: 'PR', peso: 5 },
  { nome: 'Química Marítima Ltda.', segmento: 'Química', cidade: 'Aratu', uf: 'BA', peso: 5 },
  { nome: 'Vidros Império S.A.', segmento: 'Vidros', cidade: 'Recife', uf: 'PE', peso: 4 },
  { nome: 'Laticínios Boa Vista', segmento: 'Alimentos', cidade: 'Castro', uf: 'PR', peso: 4 },
  { nome: 'Ferramentas Precisão ZN', segmento: 'Metalurgia', cidade: 'Campinas', uf: 'SP', peso: 4 },
  { nome: 'Móveis Araribá Ltda.', segmento: 'Móveis', cidade: 'Araranguá', uf: 'SC', peso: 3 },
  { nome: 'Higiene Lar Cristalino', segmento: 'Higiene', cidade: 'Jundiaí', uf: 'SP', peso: 3 },
  { nome: 'Pescados Litoral Sul', segmento: 'Alimentos', cidade: 'Itajaí', uf: 'SC', peso: 3 },
  { nome: 'Pet Food Amigo Fiel', segmento: 'Pet', cidade: 'Anápolis', uf: 'GO', peso: 3 },
  { nome: 'Auto Peças Delta Ltda.', segmento: 'Automotivo', cidade: 'Betim', uf: 'MG', peso: 2 },
  { nome: 'Brinquedos Imagina+', segmento: 'Brinquedos', cidade: 'Manaus', uf: 'AM', peso: 2 },
  { nome: 'Textil Ondina S.A.', segmento: 'Têxtil', cidade: 'Blumenau', uf: 'SC', peso: 2 },
  { nome: 'Cerâmica Poty Claro', segmento: 'Cerâmica', cidade: 'Tijucas', uf: 'SC', peso: 2 },
  { nome: 'Gráfica Editorial Página 1', segmento: 'Gráfica', cidade: 'Curitiba', uf: 'PR', peso: 2 },
  { nome: 'Instaladora Solar BF', segmento: 'Energia', cidade: 'Petrolina', uf: 'PE', peso: 1 },
  { nome: 'Nutricosméticos Verde Mar', segmento: 'Cosméticos', cidade: 'Florianópolis', uf: 'SC', peso: 1 },
  { nome: 'Condimentos TemperArte', segmento: 'Alimentos', cidade: 'São Miguel', uf: 'SC', peso: 1 },
  { nome: 'Bebidas Frigor Estação', segmento: 'Bebidas', cidade: 'Novo Hamburgo', uf: 'RS', peso: 1 },
  { nome: 'Rações Equilíbrio Animal', segmento: 'Pet', cidade: 'Concórdia', uf: 'SC', peso: 1 },
];

const PRODUTOS = [
  { codigo: 'OND-3020-15', descricao: 'Caixa ondalada 30×20×15 cm (kraft)', categoria: 'Papelão Ondulado', unidadeMedida: 'UN', precoUnit: 2.35, custoUnit: 1.42 },
  { codigo: 'OND-4030-20', descricao: 'Caixa ondalada 40×30×20 cm (kraft)', categoria: 'Papelão Ondulado', unidadeMedida: 'UN', precoUnit: 3.9, custoUnit: 2.31 },
  { codigo: 'OND-5040-30', descricao: 'Caixa ondalada 50×40×30 cm (dupla)', categoria: 'Papelão Ondulado', unidadeMedida: 'UN', precoUnit: 6.8, custoUnit: 4.05 },
  { codigo: 'OND-6040-40', descricao: 'Caixa ondalada 60×40×40 cm (dupla)', categoria: 'Papelão Ondulado', unidadeMedida: 'UN', precoUnit: 9.4, custoUnit: 5.75 },
  { codigo: 'OND-SUP-ESC', descricao: 'Caixa sob medida — projeto estrutural', categoria: 'Papelão Ondulado', unidadeMedida: 'UN', precoUnit: 14.2, custoUnit: 8.3 },
  { codigo: 'FIT-48-90', descricao: 'Fita adesiva 48 mm × 90 m (transparente)', categoria: 'Insumos', unidadeMedida: 'RL', precoUnit: 4.1, custoUnit: 2.6 },
  { codigo: 'FIT-48-CUS', descricao: 'Fita adesiva personalizada (logotipo)', categoria: 'Insumos', unidadeMedida: 'RL', precoUnit: 7.9, custoUnit: 4.7 },
  { codigo: 'FLM-STR-500', descricao: 'Filme stretch 500 mm × 17 µm', categoria: 'Insumos', unidadeMedida: 'RL', precoUnit: 28.5, custoUnit: 19.2 },
  { codigo: 'FLM-BOL-100', descricao: 'Filme bolha 100 cm × 100 m', categoria: 'Insumos', unidadeMedida: 'RL', precoUnit: 42.0, custoUnit: 26.4 },
  { codigo: 'SAC-COU-40', descricao: 'Saco couro serragem 40×60 cm', categoria: 'Flexíveis', unidadeMedida: 'ML', precoUnit: 1.15, custoUnit: 0.68 },
  { codigo: 'SAC-RAF-90', descricao: 'Saco de ráfia 90×120 cm (reforçado)', categoria: 'Flexíveis', unidadeMedida: 'UN', precoUnit: 8.7, custoUnit: 5.4 },
  { codigo: 'BIG-BAG-1000', descricao: 'Big bag 1000 kg (tubular)', categoria: 'Flexíveis', unidadeMedida: 'UN', precoUnit: 79.0, custoUnit: 52.5 },
  { codigo: 'PAL-PBR-120', descricao: 'Pallet PBR madeira 120×100 cm', categoria: 'Paletização', unidadeMedida: 'UN', precoUnit: 92.0, custoUnit: 61.0 },
  { codigo: 'PAL-DESC-110', descricao: 'Pallet descartável 110×110 cm', categoria: 'Paletização', unidadeMedida: 'UN', precoUnit: 48.5, custoUnit: 30.2 },
  { codigo: 'CAN-KRA-90', descricao: 'Cantoneira kraft 90×90 mm', categoria: 'Paletização', unidadeMedida: 'MT', precoUnit: 2.4, custoUnit: 1.45 },
  { codigo: 'ETQ-TERM-100', descricao: 'Etiqueta térmica 100×150 mm (rolo 500)', categoria: 'Identificação', unidadeMedida: 'RL', precoUnit: 21.9, custoUnit: 13.4 },
  { codigo: 'ETQ-ADH-60', descricao: 'Etiqueta adesiva coated 60×40 (milheiro)', categoria: 'Identificação', unidadeMedida: 'ML', precoUnit: 34.5, custoUnit: 21.0 },
  { codigo: 'FIT-IMP-06C', descricao: 'Fita impressa 6 cores (metro linear)', categoria: 'Identificação', unidadeMedida: 'MT', precoUnit: 0.98, custoUnit: 0.57 },
  { codigo: 'LON-TAR-200', descricao: 'Lona tarpada 200 g/m² (sob medida)', categoria: 'Flexíveis', unidadeMedida: 'M2', precoUnit: 18.9, custoUnit: 11.7 },
  { codigo: 'OND-DIV-25', descricao: 'Divisória interna ondalada (jogo)', categoria: 'Papelão Ondulado', unidadeMedida: 'JG', precoUnit: 3.2, custoUnit: 1.88 },
  { codigo: 'SUP-AMR-2L', descricao: 'Separador de garrafas 2 litros (papelão)', categoria: 'Papelão Ondulado', unidadeMedida: 'UN', precoUnit: 1.85, custoUnit: 1.06 },
  { codigo: 'FIL-TUB-PVC', descricao: 'Tubo filme PVC 30 cm × 300 m', categoria: 'Insumos', unidadeMedida: 'RL', precoUnit: 36.4, custoUnit: 23.8 },
  { codigo: 'OND-CX-PZ-25', descricao: 'Caixa pizza 35×35×5 impressa 4 cores', categoria: 'Papelão Ondulado', unidadeMedida: 'UN', precoUnit: 2.75, custoUnit: 1.6 },
  { codigo: 'KIT-EMB-ECO', descricao: 'Kit embalagem e-commerce (caixa+fita+etq)', categoria: 'Insumos', unidadeMedida: 'KIT', precoUnit: 8.9, custoUnit: 5.5 },
];

const CONDICOES = ['À vista', '28 dias', '28/56 dias', '28/56/84 dias'];

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86400000);
}

function mesInicio(offsetAtras: number, base = new Date()): Date {
  const d = new Date(base.getFullYear(), base.getMonth() - offsetAtras, 1, 9, 0, 0);
  return d;
}

function fmtCnpj(rng: Rng, idx: number): string {
  const base = (12_000_000 + idx * 137_711).toString().padStart(8, '0');
  const filial = (1 + rng.int(0, 99)).toString().padStart(4, '0');
  const dv = rng.int(10, 99).toString();
  return `${base.slice(0, 2)}.${base.slice(2, 5)}.${base.slice(5, 8)}/${filial}-${dv}`;
}

export interface SeedStats {
  pedidos: number;
  itens: number;
  titulosReceber: number;
  titulosPagar: number;
}

export async function seedErpData(): Promise<SeedStats> {
  const rng = new Rng(SEED);
  const now = new Date();

  // 1) Dimensões operacionais ------------------------------------------------
  const unidades = await Promise.all(
    UNIDADES.map((u) => db.erpUnidade.create({ data: u })),
  );
  const unidadeIds = unidades.map((u) => u.id);

  const vendedores = await Promise.all(
    VENDEDORES.map((nome, i) =>
      db.erpVendedor.create({
        data: { codigo: `V${String(i + 1).padStart(3, '0')}`, nome, unidadeId: unidadeIds[i % unidadeIds.length] },
      }),
    ),
  );

  const clientes = await Promise.all(
    CLIENTES.map((c, i) =>
      db.erpCliente.create({
        data: {
          codigo: `C${String(i + 1).padStart(4, '0')}-01`,
          nome: c.nome,
          documento: fmtCnpj(rng, i),
          segmento: c.segmento,
          cidade: c.cidade,
          uf: c.uf,
          vendedorId: vendedores[i % vendedores.length].id,
          criadoEm: addDays(mesInicio(26), i),
          atualizadoEm: addDays(mesInicio(26), i),
        },
      }),
    ),
  );
  const pesos = CLIENTES.map((c) => c.peso);

  const produtos = await Promise.all(
    PRODUTOS.map((p) => db.erpProduto.create({ data: p })),
  );

  // 2) Pedidos + itens (24 meses, sazonalidade + crescimento) -----------------
  interface PedidoRow {
    key: string;
    numero: string;
    clienteId: string;
    unidadeId: string;
    status: string;
    emissao: Date;
    entregaPrevista: Date;
    condicao: string;
    criadoEm: Date;
    atualizadoEm: Date;
    valorTotal: number;
    itens: { produtoId: string; quantidade: number; precoUnit: number; desconto: number; valorTotal: number }[];
  }

  const pedidosData: PedidoRow[] = [];
  let seq = 0;

  for (let m = 23; m >= 0; m--) {
    const inicio = mesInicio(m);
    const mesAtual = m === 0;
    const diasNoMes = new Date(inicio.getFullYear(), inicio.getMonth() + 1, 0).getDate();
    const diaLimite = mesAtual ? now.getDate() : diasNoMes;

    // Crescimento de ~1%/mês + sazonalidade (pico outono/natal)
    const base = 340 + (23 - m) * 4.2;
    const sazonal = [0.92, 1.0, 1.05, 1.02, 1.08, 0.98, 0.95, 1.0, 1.06, 1.12, 1.18, 1.22][inicio.getMonth()];
    const qtd = Math.max(20, Math.round(base * sazonal * (diaLimite / diasNoMes)));

    for (let i = 0; i < qtd; i++) {
      seq++;
      const emissao = new Date(inicio.getFullYear(), inicio.getMonth(), rng.int(1, diaLimite), rng.int(8, 17), rng.int(0, 59));
      const cliente = rng.weighted(clientes, pesos);
      const unidadeId = unidadeIds[rng.int(0, unidadeIds.length - 1)];
      const condicao = rng.weighted(CONDICOES, [2, 5, 4, 2]);

      const r = rng.float(0, 1);
      const status = mesAtual ? (r < 0.35 ? 'aberto' : 'faturado') : r < 0.88 ? 'faturado' : r < 0.96 ? 'aberto' : 'cancelado';

      const nItens = rng.int(1, 6);
      const itens: PedidoRow['itens'] = [];
      let valorTotal = 0;
      const usados = new Set<number>();
      for (let k = 0; k < nItens; k++) {
        let pi = rng.int(0, produtos.length - 1);
        // evita duplicar produto no mesmo pedido
        let tentativas = 0;
        while (usados.has(pi) && tentativas < 8) { pi = rng.int(0, produtos.length - 1); tentativas++; }
        if (usados.has(pi)) continue;
        usados.add(pi);
        const prod = produtos[pi];
        const quantidade = rng.int(50, 2400);
        const desconto = rng.chance(0.35) ? rng.float(0.01, 0.09) : 0;
        const preco = prod.precoUnit * (1 + rng.float(-0.02, 0.05));
        const valor = Math.round(quantidade * preco * (1 - desconto) * 100) / 100;
        valorTotal += valor;
        itens.push({ produtoId: prod.id, quantidade, precoUnit: Math.round(preco * 100) / 100, desconto: Math.round(desconto * 10000) / 10000, valorTotal: valor });
      }
      if (itens.length === 0) continue;
      valorTotal = Math.round(valorTotal * 100) / 100;

      // updatedAt (watermark do ETL): faturamento ocorre 1-3 dias após emissão.
      // Os últimos pedidos recebem updatedAt = agora (simula movimento no dia).
      const atualizadoEm = mesAtual && i % 9 === 0 ? now : addDays(emissao, rng.int(1, 3));

      pedidosData.push({
        key: `P${seq}`,
        numero: String(100000 + seq),
        clienteId: cliente.id,
        unidadeId,
        status,
        emissao,
        entregaPrevista: addDays(emissao, rng.int(5, 20)),
        condicao,
        criadoEm: emissao,
        atualizadoEm,
        valorTotal,
        itens,
      });
    }
  }

  // 3) Títulos a receber (por pedido faturado) e a pagar (insumos) -----------
  interface TituloRow {
    tipo: 'receber' | 'pagar';
    numero: string;
    pedidoId: string | null;
    clienteId: string | null;
    unidadeId: string;
    descricao: string;
    emissao: Date;
    vencimento: Date;
    valor: number;
    valorPago: number;
    baixa: Date | null;
    status: string;
    criadoEm: Date;
    atualizadoEm: Date;
  }

  const titulosData: TituloRow[] = [];
  let seqTit = 0;
  const diasPorCondicao: Record<string, number[]> = {
    'À vista': [0],
    '28 dias': [28],
    '28/56 dias': [28, 56],
    '28/56/84 dias': [28, 56, 84],
  };

  for (const ped of pedidosData) {
    if (ped.status !== 'faturado') continue;
    const parcelas = diasPorCondicao[ped.condicao] ?? [28];
    parcelas.forEach((dias, idx) => {
      seqTit++;
      const vencimento = addDays(ped.emissao, dias);
      const valor = Math.round((ped.valorTotal / parcelas.length) * 100) / 100;
      const pago = vencimento < now ? rng.chance(0.93) : rng.chance(0.12);
      const atrasado = !pago && vencimento < now;
      const baixaBruta = pago ? addDays(vencimento, rng.int(-4, 6)) : null;
      const baixa = baixaBruta && baixaBruta > now ? now : baixaBruta;
      titulosData.push({
        tipo: 'receber',
        numero: `${ped.numero}/${idx + 1}`,
        pedidoId: null, // ligado abaixo após insert dos pedidos
        clienteId: null,
        unidadeId: ped.unidadeId,
        descricao: `NF pedido ${ped.numero}`,
        emissao: ped.emissao,
        vencimento,
        valor,
        valorPago: pago ? valor : 0,
        baixa,
        status: pago ? 'pago' : atrasado ? 'atrasado' : 'aberto',
        criadoEm: ped.emissao,
        // baixas recentes geram movimento incremental para o pipeline
        atualizadoEm: pago && baixa && baixa > addDays(now, -1) ? now : (baixa ?? addDays(ped.emissao, 1)),
      });
      // referência fraca por número — resolvida no insert
    });
  }

  const insumos = ['Papel kraft rebobinado', 'Cola silicato', 'Parafina', 'Filme BOPP', 'Tinta flexográfica', 'Madeira pinus', 'Fita adesiva (revenda)'];
  for (let m = 23; m >= 0; m--) {
    const inicio = mesInicio(m);
    const nPagar = rng.int(5, 9);
    for (let i = 0; i < nPagar; i++) {
      seqTit++;
      const emissao = new Date(inicio.getFullYear(), inicio.getMonth(), rng.int(1, 28), 10, 0, 0);
      const vencimento = addDays(emissao, rng.int(15, 45));
      const valor = Math.round(rng.float(4000, 68000) * 100) / 100;
      const pago = vencimento < now ? true : rng.chance(0.4);
      const baixaBruta = pago ? addDays(vencimento, rng.int(-3, 3)) : null;
      const baixa = baixaBruta && baixaBruta > now ? now : baixaBruta;
      titulosData.push({
        tipo: 'pagar',
        numero: `PAG-${String(seqTit).padStart(6, '0')}`,
        pedidoId: null,
        clienteId: null,
        unidadeId: unidadeIds[rng.int(0, unidadeIds.length - 1)],
        descricao: rng.pick(insumos),
        emissao,
        vencimento,
        valor,
        valorPago: pago ? valor : 0,
        baixa,
        status: pago ? 'pago' : vencimento < now ? 'atrasado' : 'aberto',
        criadoEm: emissao,
        atualizadoEm: baixa ?? addDays(emissao, 1),
      });
    }
  }

  // 4) Persistência em lotes --------------------------------------------------
  const BATCH = 800;
  const pedidosGravados = new Map<string, string>(); // numero → id

  for (let i = 0; i < pedidosData.length; i += BATCH) {
    const lote = pedidosData.slice(i, i + BATCH);
    const criados = await db.erpPedido.createManyAndReturn({
      data: lote.map((p) => ({
        numero: p.numero,
        clienteId: p.clienteId,
        unidadeId: p.unidadeId,
        status: p.status,
        emissao: p.emissao,
        entregaPrevista: p.entregaPrevista,
        condicaoPagamento: p.condicao,
        criadoEm: p.criadoEm,
        atualizadoEm: p.atualizadoEm,
      })),
    });
    criados.forEach((row) => pedidosGravados.set(row.numero, row.id));
  }

  const itensFlat = pedidosData.flatMap((p) => {
    const pedidoId = pedidosGravados.get(p.numero)!;
    return p.itens.map((it) => ({ pedidoId, ...it }));
  });
  for (let i = 0; i < itensFlat.length; i += BATCH) {
    await db.erpPedidoItem.createMany({ data: itensFlat.slice(i, i + BATCH) });
  }

  // liga títulos ao pedido/cliente
  const clienteByCodigo = new Map(clientes.map((c) => [c.codigo, c]));
  const pedidoToCliente = new Map(pedidosData.map((p) => [p.numero, p.clienteId]));
  const titulosComRef = titulosData.map((t) => {
    if (t.tipo !== 'receber') return t;
    const pedNum = t.numero.split('/')[0];
    const pedidoId = pedidosGravados.get(pedNum) ?? null;
    const clienteId = pedidoToCliente.get(pedNum) ?? null;
    return { ...t, pedidoId, clienteId };
  });

  for (let i = 0; i < titulosComRef.length; i += BATCH) {
    await db.erpTitulo.createMany({ data: titulosComRef.slice(i, i + BATCH) });
  }

  return {
    pedidos: pedidosData.length,
    itens: itensFlat.length,
    titulosReceber: titulosComRef.filter((t) => t.tipo === 'receber').length,
    titulosPagar: titulosComRef.filter((t) => t.tipo === 'pagar').length,
  };
}

// Limpa todas as camadas (OLTP, DW, pipelines e auditoria) na ordem de FK.
export async function wipeAllData(): Promise<void> {
  await db.pipelineStep.deleteMany();
  await db.pipelineRun.deleteMany();
  await db.pipeline.deleteMany();
  await db.fatFinanceiro.deleteMany();
  await db.fatVendas.deleteMany();
  await db.dimCliente.deleteMany();
  await db.dimProduto.deleteMany();
  await db.dimUnidade.deleteMany();
  await db.dimTempo.deleteMany();
  await db.erpTitulo.deleteMany();
  await db.erpPedidoItem.deleteMany();
  await db.erpPedido.deleteMany();
  await db.erpCliente.deleteMany();
  await db.erpProduto.deleteMany();
  await db.erpVendedor.deleteMany();
  await db.erpUnidade.deleteMany();
  await db.lgpdEvento.deleteMany();
}
