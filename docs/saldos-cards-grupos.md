# Saldos nos cards dos grupos

Os cards substituem os metadados genéricos pelo saldo líquido da conta e pelo **Total em aberto**, ambos de todo o período. Saldo negativo: Você deve; positivo: Você recebe; zero: Seu saldo · em dia. O total é a soma dos débitos líquidos (lado negativo), sem somar novamente créditos.

A busca usa o mesmo cliente autenticado, membros, despesas, acertos e cálculo da tela interna. Inclui participantes inativos quando ainda têm saldo histórico; exige que a conta que está lendo seja membro ativo. Acertos pendentes não contam. Movimentos retirados do ledger ativo não devem ser adicionados de volta; a correção de histórico/reembolsos é independente e precisa estar integrada/aplicada para excluir os acertos reembolsados também nos cards.

## Atualização e limites

Somente os grupos da aba visível são consultados, em lotes de até três. A entrada na página, Atualizar, troca de aba, foco, reconexão e a verificação a cada dois minutos com a tela visível disparam consultas. A função existente de leitura de despesas também materializa recorrências até o mês atual, exatamente como ao abrir o grupo. Nenhuma nova RPC, tabela, permissão ou publicação Realtime é necessária. Uma falha de acesso ou de cálculo mostra Saldos indisponíveis, não R$ 0,00. Não se promete atualização instantânea. O custo das consultas cresce com o número de grupos e lançamentos; permanecem os limites de leitura existentes das consultas da tela interna.

## Antes de integrar

- Executar node --test scripts/group-card-balances.test.mjs, npm run test:notifications e npm run build.
- Conferir card devedor, credor, em dia, grupo arquivado, falha de rede e troca de conta.
- Comparar os saldos com a tela interna em desktop e celular; confirmar os casos de reembolso, recorrência e acerto pendente.
- Integrar por PR somente após autorização de publicação; main dispara Pages. Sem alteração de banco nesta funcionalidade.
- Retorno: reverter o commit da funcionalidade via PR; o saldo e os lançamentos não são alterados pela apresentação dos cards. As recorrências geradas pelo mecanismo já existente são registros legítimos e não devem ser apagadas no rollback visual.
