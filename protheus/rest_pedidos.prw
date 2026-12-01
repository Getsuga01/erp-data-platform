#include "protheus.ch"
#include "restful.ch"

/*═══════════════════════════════════════════════════════════════════════════════
  rest_pedidos.prw — Serviço REST no Protheus que expõe os pedidos de venda
  (SC5/SC6) para o pipeline de ETL do Data Platform.

  É a versão ADVPL do contrato consumido por este projeto em
  /api/erp/v1/pedidos — mesmos parâmetros (?page&pageSize&since) e mesmo
  formato de resposta (data + meta), o que permite trocar o ERP simulado
  pelo Protheus real sem alterar o pipeline.

  Deploy: compilar no TDS (TOTVS Developer Studio) e publicar no appserver.
  A URL final fica: http://<appserver>:8080/rest/pedidos
═══════════════════════════════════════════════════════════════════════════════*/

WSRESTFUL pedidos DESCRIPTION "Pedidos de venda (SC5/SC6) para o ERP Data Platform"
  WSDATA pageSize AS INTEGER OPTIONAL        // registros por página (máx. 500)
  WSDATA page     AS INTEGER OPTIONAL        // página (1-based)
  WSDATA since    AS CHARACTER OPTIONAL      // updatedAt > since (CDC/watermark)

  WSMETHOD GET DESCRIPTION "Lista pedidos com paginação e filtro incremental"
END WSRESTFUL

WSMETHOD GET WSRECEIVE pageSize, page, since WSSERVICE pedidos
  Local cAlias   := GetNextAlias()
  Local cJson    := ""
  Local aPedidos := {}
  Local aItens   := {}
  Local nPage    := 1
  Local nSize    := 500
  Local nTotal   := 0
  Local cPedido  := ""
  Local nI       := 0

  // ── Parâmetros com defaults seguros ──────────────────────────────────────
  If !Empty(::page)
     nPage := Max(1, Val(::page))
  EndIf
  If !Empty(::pageSize)
     nSize := Min(500, Max(1, Val(::pageSize)))
  EndIf

  // ── Contagem total (meta da resposta) ────────────────────────────────────
  BeginSql Alias "TRB"
    SELECT COUNT(*) AS TOTAL
    FROM %Table:SC5% SC5
    WHERE SC5.C5_FILIAL = %xFilial:SC5%
      AND SC5.%NotDel%
      AND (%Exp:montaWhere(::since)%)       // C5_UPDATED > since (quando houver)
  EndSql
  nTotal := (TRB)->TOTAL
  (TRB)->(DbCloseArea())

  // ── Cabeçalhos dos pedidos (página) ──────────────────────────────────────
  BeginSql Alias cAlias
    SELECT SC5.C5_NUM,     SC5.C5_EMISSAO, SC5.C5_CONDPAG,
           SC5.C5_STATUS,  SA1.A1_COD,     SA1.A1_LOJA,
           SA1.A1_NOME,    SA1.A1_GRPSEG,  SA1.A1_UF,
           SM0.M0_CODFIL
    FROM %Table:SC5% SC5
    JOIN %Table:SA1% SA1 ON SA1.A1_FILIAL = %xFilial:SA1%
                        AND SA1.A1_COD + SA1.A1_LOJA = SC5.C5_CLIENTE + SC5.C5_LOJACLI
                        AND SA1.%NotDel%
    JOIN %Table:SM0% SM0 ON SM0.M0_CODIGO = %Exp:cEmpAnt%
                        AND SM0.M0_CODFIL = SC5.C5_FILIAL
    WHERE SC5.C5_FILIAL = %xFilial:SC5%
      AND SC5.%NotDel%
      AND (%Exp:montaWhere(::since)%)
    ORDER BY SC5.C5_NUM
    OFFSET %Exp:(nPage - 1) * nSize% ROWS FETCH NEXT %Exp:nSize% ROWS ONLY
  EndSql

  While !(cAlias)->(EoF())
     cPedido := (cAlias)->C5_NUM

     // ── Itens do pedido (SC6) + produto (SB1) ─────────────────────────────
     aItens := {}
     BeginSql Alias "ITR"
       SELECT SC6.C6_PRODUTO, SB1.B1_DESC,    SB1.B1_GRUPO,
              SC6.C6_QTDVEN,  SC6.C6_PRCVEN,  SC6.C6_VALOR,
              SB1.B1_CUSTD
       FROM %Table:SC6% SC6
       JOIN %Table:SB1% SB1 ON SB1.B1_FILIAL = %xFilial:SB1%
                           AND SB1.B1_COD = SC6.C6_PRODUTO
                           AND SB1.%NotDel%
       WHERE SC6.C6_FILIAL = %xFilial:SC6%
         AND SC6.C6_NUM = %Exp:cPedido%
         AND SC6.%NotDel%
     EndSql
     While !("ITR")->(EoF())
        AAdd(aItens, JsonObject():New())
        nI := Len(aItens)
        aItens[nI]['B1_COD']    := ("ITR")->C6_PRODUTO
        aItens[nI]['B1_DESC']   := AllTrim(("ITR")->B1_DESC)
        aItens[nI]['B1_GRUPO']  := AllTrim(("ITR")->B1_GRUPO)
        aItens[nI]['B1_CUSTD']  := ("ITR")->B1_CUSTD
        aItens[nI]['C6_QTDVEN'] := ("ITR")->C6_QTDVEN
        aItens[nI]['C6_PRCVEN'] := ("ITR")->C6_PRCVEN
        aItens[nI]['C6_VALOR']  := ("ITR")->C6_VALOR
        ("ITR")->(DbSkip())
     EndDo
     ("ITR")->(DbCloseArea())

     // ── Payload do pedido no mesmo contrato do Data Platform ─────────────
     AAdd(aPedidos, JsonObject():New())
     nI := Len(aPedidos)
     aPedidos[nI]['C5_NUM']     := cPedido
     aPedidos[nI]['C5_EMISSAO'] := sToDate((cAlias)->C5_EMISSAO)
     aPedidos[nI]['C5_CONDPAG'] := AllTrim((cAlias)->C5_CONDPAG)
     aPedidos[nI]['C5_STATUS']  := statusPedido((cAlias)->C5_STATUS)
     aPedidos[nI]['A1_COD']     := (cAlias)->A1_COD + "-" + (cAlias)->A1_LOJA
     aPedidos[nI]['A1_NOME']    := AllTrim((cAlias)->A1_NOME)
     aPedidos[nI]['A1_GRPSEG']  := AllTrim((cAlias)->A1_GRPSEG)
     aPedidos[nI]['A1_UF']      := (cAlias)->A1_UF
     aPedidos[nI]['M0_CODFIL']  := (cAlias)->M0_CODFIL
     aPedidos[nI]['C6_ITENS']   := aItens

     (cAlias)->(DbSkip())
  EndDo
  (cAlias)->(DbCloseArea())

  // ── Envelope padrão (data + meta) ────────────────────────────────────────
  cJson := JsonObject():New()
  cJson['data'] := aPedidos
  cJson['meta'] := JsonObject():New()
  cJson['meta']['page']     := nPage
  cJson['meta']['pageSize'] := nSize
  cJson['meta']['total']    := nTotal
  cJson['meta']['hasNext']  := (nPage * nSize) < nTotal

  ::SetContentType("application/json; charset=utf-8")
  ::SetStatus(200)
  ::SetResponse(cJson:ToJson())
Return .T.

/*──────────────────────────────────────────────────────────────────────────────
  montaWhere — filtro incremental por watermark. Em produção, recomenda-se
  manter um campo D_E_L_A_T_E_M_/X5_UPD ou usar o RECNO + timestamp de
  atualização (ou CDC via banco). Aqui usamos a emissão como proxy didático.
──────────────────────────────────────────────────────────────────────────────*/
Static Function montaWhere(cSince)
  If Empty(cSince)
     Return "1=1"
  EndIf
  Return "SC5.C5_EMISSAO >= " + ValToSql(cToD(cSince))
Return

Static Function sToDate(dDate)
  Local cRet := ""
  If !Empty(dDate)
     cRet := StrZero(Year(dDate), 4) + "-" + StrZero(Month(dDate), 2) + "-" + StrZero(Day(dDate), 2)
  EndIf
Return cRet

Static Function statusPedido(cStatus)
  // SC5 não traz status pronto — deriva do liberado/faturado (didático)
  If cStatus == "F"
     Return "faturado"
  EndIf
Return "aberto"
