# Saldos em aberto por competência

## Diagnóstico de 30/12/2026

Em `9050f4d`, o componente Group limitava cada dívida ao acumulado e substituía todo crédito mensal por zero. A diferença calculada para outros meses incluía esses créditos. Uma compra de R$ 300 em três partes aparecia com duas dívidas de R$ 100 e nenhum crédito. Agora o pagador recebe R$ 200 no mesmo mês, os demais meses ficam zerados e o total aberto é R$ 200.

Os PRs #7, #8 e #9 foram integrados. Os respectivos runs do Pages 52853768513, 52854456235 e 52855217148 terminaram com sucesso. Uma consulta agregada ao Supabase encontrou 708 despesas, 715 parcelas, nenhuma despesa sem parcela, 23 acertos pagos ativos, 8 reembolsos e uma política restritiva em group_settlements. Isso não comprova completude de uma consulta do cliente nem substitui teste de acesso com sessões distintas.

## Leitura dos valores

- A data da compra continua disponível no histórico. A competência original usa o vencimento de cada parcela. O ajuste do pagador entra na última parcela pelo número, independentemente da ordem de leitura.
- A movimentação mensal dos acertos é paga menos recebida, pela data financeira informada (settlement_date). A confirmação técnica pode ocorrer depois. Um acerto pendente fica fora do cálculo.
- O acumulado inclui todo o cronograma, mesmo futuro. O valor aberto futuro é o que resta após a compensação. O total em aberto soma somente o lado devedor. O saldo líquido do grupo é zero.
- A tela usa o mês local do dispositivo. Relatórios e CSV preservam datas de movimentação. Perfis, cards, prévias de reembolso e sugestões continuam usando o acumulado. Cobranças entre amigos não participam da alocação.

## Regra de alocação

A função pura reconcilePeriods em src/lib/periodBalances.ts recebe apenas despesas e acertos ativos e todos os IDs do grupo, inclusive inativos. Usa calculateBalances de expenses.ts, como os cards. O banco mantém o histórico de exclusões e filtra reembolsos pela política restritiva do PR #7. Nunca somar os snapshots aos movimentos ativos. A exclusão isolada preserva o pagamento até que haja devolução registrada.

1. Conferir soma, numeração e posição individual das parcelas contra a despesa. Uma parcela contribui pelo seu valor líquido por pessoa. Não somar o principal outra vez.
2. Compensar posições opostas de cada pessoa, com prioridade para as mais antigas. Para isso, reservar nas parcelas mais novas do sinal final apenas a parte ainda respaldada pelo saldo líquido das despesas. Os acertos líquidos reduzem essa reserva. Inversão de sinal ou excesso de pagamento gera posição sem mês. Um pagamento antecipado também pode reduzir mês futuro.
3. Ordenar os dois lados restantes por competência e ID, deixando excessos por último. Parear os valores mais antigos, fracionando em centavos. Registrar cada fração simultaneamente para devedor e credor no mês mais recente dos dois. Uma ponta sem mês herda a competência da outra. Duas pontas sem mês formam adiantamento separado. Os pares servem apenas para alocação, sem alterar sugestões ou afirmar qual despesa alguém pagou.
4. Cada pessoa permanece com um único sinal. Somando meses e adiantamentos chega-se ao acumulado individual. Cada mês fecha em zero. Cálculos internos usam BigInt e o total do grupo rejeita conversão insegura.

Exemplo FIFO — R$ 100 de novembro e R$ 150 de dezembro, com R$ 150 pagos em dezembro, deixam R$ 100 em dezembro. Se A deve R$ 100 a B em novembro e B deve R$ 100 a C em dezembro, B zera e A e C ficam em dezembro. Se A paga R$ 120 para uma dívida única de R$ 100, restam R$ 20 a receber sem competência. Alterações retroativas recalculam a distribuição. O aplicativo não movimenta dinheiro.

## Validação e limites

Com Node 22.23.4, executar cada arquivo scripts/*.test.mjs com node, npm run validate:category-suggestions, tsc -b --force, npm run build e git diff --check. O teste period-balances cobre os 26 cenários da entrega, antecipação, limites, ordem de membros e 500 carteiras com semente 30122026. Os testes de devolução usam prévia e simulam o filtro de leitura ativa. Não exercitam RLS real.

Em ambiente descartável, com dados sintéticos e usuários distintos, validar o seguinte em 360 px e desktop, temas claro e escuro.

1. Registrar a compra em três partes e conferir cada perfil, card, detalhes e total do mês. Abrir os valores originais e confirmar que outros meses estão vazios.
2. Reproduzir o exemplo FIFO no mês corrente e anterior. Conferir o pagamento pendente, depois pago, na data informada. Comparar acumulado com sugestões, histórico e CSV.
3. Adicionar uma parcela futura com diferença de um centavo e antecipar parte. Conferir o saldo futuro restante. Repetir com três pessoas em cadeia e um membro inativo.
4. Excluir a compra em grupo de teste mantendo o acerto, conferir adiantamento, simular devolução integral e validar que o histórico continua disponível e o saldo zera. Não executar em produção.

Sem cronograma conciliável a seção mensal informa indisponibilidade. Uma página inteira ausente ainda pode passar despercebida. A garantia depende do conjunto carregado e não trata concorrência ou sincronização. O quadro de valores anteriores e futuros reflete apenas posições abertas. A interface não vincula um pagamento histórico a uma compra.

## Revisão e retorno

Proposta de PR — Corrigir créditos mensais e distribuir saldos em aberto por FIFO. Inclui apresentação, reconciliação, total seguro, testes e documentação. Sem migração, alteração de RLS, novos serviços ou dependências. Verificar o build antes da integração e conferir a interface com dados sintéticos. Estado e pendências no roadmap.

Antes da integração basta deixar de aplicar o patch. Se já aplicado em cópia limpa, conferir git apply -R --check antes de reverter o patch. Após integração, preparar PR de reversão da mudança isolada e repetir os testes. Publicar apenas com autorização e verificar o Pages. O retorno restaura a limitação visual anterior. Não remover histórico nem reverter o banco.
