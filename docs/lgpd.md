# LGPD aplicada — governança funcional, não teoria

Este projeto implementa o ciclo LGPD como **funcionalidade auditável**, no
mesmo espírito do art. 38 (registro das operações de tratamento).

## 1. Minimização por design

O data warehouse **não recebe CNPJ/CPF** — a chave fiscal permanece na camada
OLTP (ERP). A camada analítica (que alimenta dashboards, copiloto e MCP)
opera com razão social, região e segmento. Resultado: o risco de exposição
na camada mais acessada é drasticamente menor.

## 2. Inventário de dados (RIPD-friendly)

`GET /api/lgpd/catalogo` (aba **LGPD** na plataforma) responde às perguntas
de uma auditoria: *o que* é dado pessoal, *onde* está, *para quê* (finalidade),
*com que base legal*, *por quanto tempo* (retenção) e *qual controle técnico*
protege. Tudo em uma tabela consultável.

## 3. Direitos do titular (art. 18) — funcionando

| Direito | Endpoint | Comportamento |
|---|---|---|
| **Acesso** | `GET /api/lgpd/subject?documento=` | Relatório consolidado do titular: cadastro, histórico de pedidos, títulos e saldos — registrado na trilha de auditoria |
| **Anonimização** (art. 18, IV) | `POST /api/lgpd/anonymize` | PII substituída por hash no OLTP e **propagada ao DW reexecutando os pipelines** (o "esquecimento" também vale para a camada analítica). Lançamentos fiscais preservados por obrigação legal (art. 11, II) |

A anonimização é irreversível (hash unidirecional) e idempotente (409 se já aplicada).

## 4. Trilha de auditoria

Todo exercício de direito gera evento (`lgpd_evento`) com titular
**mascarado** (ex.: `12.***.***/****-90`), ação, detalhe e timestamp —
comprovante de atendimento pronto para o encarregado (DPO).

## 5. Mascaramento na superfície pública

Consultas abertas (ex.: `GET /api/erp/v1/clientes`) mascaram o documento.
O dado completo existe apenas onde a obrigação fiscal exige (OLTP, acesso
restrito).

## Limites desta demonstração

- Ambiente single-tenant de demonstração; produção exigiria autenticação/RBAC por papel (analista × DPO × auditor).
- Retenção é política documentada; a purga automática por idade seria um job adicional (indicado no inventário).
- Sem dados sensíveis (art. 5º, II) em nenhuma camada — a classificação existe para provar o processo.
