#include "protheus.ch"

/*═══════════════════════════════════════════════════════════════════════════════
  consome_etl.prw — Consumidor ADVPL: o Protheus chamando uma API REST externa.

  Caso de uso: após cada baixa de título (SE1), o ERP notifica o Data Platform
  para que o pipeline financeiro processe o delta imediatamente (event-driven,
  complementando a carga periódica por watermark).

  Transporte: FWRest (framework TOTVS, disponível também em TL++).
═══════════════════════════════════════════════════════════════════════════════*/

User Function notifBaixaSE1(cPrefixo, cNumero, cParcela)
  Local oClient   := FWRest():New("http://etl.empresa.local")   // base URL
  Local oPayload  := JsonObject():New()
  Local aHeader   := {}
  Local lOk       := .F.

  Default cPrefixo := ""
  Default cNumero  := ""
  Default cParcela := ""

  // ── Monta o payload do evento ─────────────────────────────────────────────
  DbSelectArea("SE1")
  SE1->(DbSetOrder(1))                       // E1_FILIAL+E1_PREFIXO+E1_NUM+E1_PARCELA
  If SE1->(DbSeek(xFilial("SE1") + cPrefixo + cNumero + cParcela))
     oPayload['evento']      := "titulo.baixado"
     oPayload['tipo']        := "receber"
     oPayload['numero']      := AllTrim(SE1->E1_NUM) + "/" + AllTrim(SE1->E1_PARCELA)
     oPayload['valor']       := SE1->E1_VALOR
     oPayload['valorPago']   := SE1->E1_VALOR - SE1->E1_SALDO
     oPayload['baixa']       := sToDate(SE1->E1_BAIXA)
     oPayload['atualizadoEm']:= TimeStamp2()
     oPayload['origem']      := "PROTHEUS"
  Else
     ConOut("[notifBaixaSE1] Título não encontrado: " + cPrefixo + cNumero + cParcela)
     Return .F.
  EndIf

  // ── Chamada HTTP POST com JSON ────────────────────────────────────────────
  AAdd(aHeader, "Content-Type: application/json")
  oClient:SetPath("/api/erp/v1/eventos")     // endpoint do barramento do DW
  oClient:SetPostParams(oPayload:ToJson())

  lOk := oClient:Post(aHeader)
  If lOk
     ConOut("[notifBaixaSE1] Evento enviado: " + oPayload['numero'])
  Else
     // Falha de rede não pode travar a rotina do usuário: registra para reprocesso
     ConOut("[notifBaixaSE1] FALHA ao notificar (" + Str(oClient:GetHTTPCode()) + "). Enfileirando reprocesso.")
     uFilaReprocesso("ETL_NOTIF", oPayload:ToJson())
  EndIf
Return lOk

/*──────────────────────────────────────────────────────────────────────────────
  Fila de reprocesso — eventos que falharam são gravados em tabela própria
  (ZZ1) e reenviados por job agendado a cada 5 minutos. Padrão "outbox":
  garante entrega ao menos uma vez (at-least-once).
──────────────────────────────────────────────────────────────────────────────*/
User Function FilaReprocesso(cTipo, cBody)
  Local aArea := GetArea()

  DbSelectArea("ZZ1")
  RecLock("ZZ1", .T.)
    ZZ1->ZZ1_FILIAL := xFilial("ZZ1")
    ZZ1->ZZ1_TIPO   := cTipo
    ZZ1->ZZ1_BODY   := cBody
    ZZ1->ZZ1_STATUS := "P"                     // pendente
    ZZ1->ZZ1_DATA   := Date()
    ZZ1->ZZ1_HORA   := Time()
  ZZ1->(MsUnLock())

  RestArea(aArea)
Return .T.

/* Job agendado (agendador de processos do appserver): reenvia pendências */
User Function reenviaEventos()
  Local oClient := FWRest():New("http://etl.empresa.local")
  Local aHeader := {"Content-Type: application/json"}
  Local nEnvi   := 0

  DbSelectArea("ZZ1")
  ZZ1->(DbSetOrder(1))
  ZZ1->(DbGoTop())
  While !ZZ1->(EoF()) .And. ZZ1->ZZ1_STATUS == "P"
     oClient:SetPath("/api/erp/v1/eventos")
     oClient:SetPostParams(ZZ1->ZZ1_BODY)
     If oClient:Post(aHeader)
        RecLock("ZZ1", .F.)
          ZZ1->ZZ1_STATUS := "E"               // enviado
        ZZ1->(MsUnLock())
        nEnvi++
     EndIf
     ZZ1->(DbSkip())
  EndDo

  If nEnvi > 0
     ConOut("[reenviaEventos] " + Str(nEnvi) + " evento(s) reenviado(s) ao Data Platform.")
  EndIf
Return .T.

Static Function sToDate(dDate)
Return StrZero(Year(dDate),4) + "-" + StrZero(Month(dDate),2) + "-" + StrZero(Day(dDate),2)

Static Function TimeStamp2()
  Local d := Date()
  Local t := Time()
Return StrZero(Year(d),4)+"-"+StrZero(Month(d),2)+"-"+StrZero(Day(d),2)+"T"+t+"-03:00"
