# Integridade financeira do SplitUai

Checkpoint de 30/12/2026. Base consultada em JotaChina/SplitUai, main 9050f4d881e29b3a61f349907fefb86e960e8b87. PRs #7 a #9 integrados e Pages bem-sucedido. Para confirmar a versão publicada, consultar o run do Pages do commit integrado.

| Entrega | Situação | Dependências e critérios de aceite |
| --- | --- | --- |
| 1. Saldos mensais | Implementada, validação visual pendente | Preservar #7 e #8, fechar débitos e créditos por mês, reconciliar acumulado e adiantamentos, garantir FIFO e validar build e interface. |
| 2. Carregamento | Pendente | Reutilizar contrato da 1. Paginar dados e relações com ordem estável, detectar falhas, omissões, duplicação e alterações concorrentes. Testar acima de 1.000, 5.000 e 10.000 registros. |
| 3. Pagamentos | Pendente | Usar leituras confiáveis da 2. Garantir idempotência transacional, reenvio seguro e confirmação concorrente, mantendo pagamentos legítimos iguais. Validar RLS. |
| 4. Quitações e devoluções | Pendente | Preservar #7 e garantias da 3. Prévia de edições e rateios, devolução parcial limitada ao original, histórico imutável e sem dupla compensação. |
| 5. Tempo real | Pendente | Usar leituras completas e eventos da 2 à 4. Reconciliar cards, grupos e perfis em reconexões, descartar respostas antigas e testar fallback e subscriptions. |
| 6. Auditoria | Pendente | Cobrir 1 a 5. Conferir parcelas, centavos e rateios, bloquear sugestões inconsistentes, medir desempenho e segurança, consolidar regressão e auditoria agregada somente leitura. |

## Entrega 1

[Regra, diagnóstico, roteiro e rollback](saldos-mensais.md). A tela antiga descartava créditos e atribuía a diferença aos demais períodos. A nova separa competência, acertos, posições abertas, futuro, adiantamentos e acumulado.

Branch de origem fix/saldos-mensais-fifo, baseada em 9050f4d. A entrega não exige alteração no Supabase. O workflow Group card balance checks valida o build em Linux. O deploy é separado e ocorre após integração na main.

Node 22.23.4. Passaram 48 testes anteriores e 30 novos, inclusive 500 cenários sintéticos, validação de 31 categorias e 11 descrições ambíguas, TypeScript e verificação de espaços do patch. No primeiro teste local, Vite ficou bloqueado por falta do binário Linux do Rollup nas dependências locais de Windows e indisponibilidade do registro npm. Reinstalar pelo lockfile em checkout limpo com rede e repetir build. Conferência visual, SQL e sessões de RLS não executados. A entrega 2 pode ser desenvolvida na mesma base revisada sem presumir publicação da 1.

[Prompt de continuidade](prompt-integridade-02.md)
