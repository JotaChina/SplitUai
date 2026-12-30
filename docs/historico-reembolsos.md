# Exclusões e reembolsos de grupo

Um pagamento confirmado continua válido até que um administrador registre a devolução integral realizada fora do aplicativo. Datas, valores parecidos e saldo anterior zero não comprovam devolução. Não selecionar acertos já compensados por outro lançamento inverso. Devoluções parciais não são suportadas nesta tela.

Ao excluir uma despesa, revisar os pagamentos originais e o saldo previsto. Selecionar somente os integralmente devolvidos. Se a compra já saiu, usar **Registrar reembolsos**. A seleção começa vazia e aceita até 100 acertos por operação. A prévia usa os dados carregados. Após confirmação a tela consulta o banco novamente. Outros participantes devem recarregar o grupo.

## Banco e compatibilidade

A RPC verifica admin ativo, grupo, pagamentos pagos e versão da despesa. A exclusão e o lote são atômicos. Locks por ID em ordem e chave única por grupo, tipo e origem evitam duplicação. O trigger preserva a despesa, rateios e parcelas antes da cascata. O histórico restringe a exclusão definitiva do grupo. Arquivar continua disponível.

O pagamento permanece intacto. A política restritiva o retira das leituras autenticadas de acertos ativos, inclusive perfis e CSV. O histórico é separado e legível por membros ativos. Consultas privilegiadas precisam aplicar a mesma exclusão explicitamente. O horário registrado é o da confirmação no aplicativo. A migração não reconstitui compras antigas nem marca pagamentos automaticamente.

## Validação e publicação

1. Em Supabase descartável com três perfis sintéticos e push externo desligado, aplicar migrations até 20261230222952 e executar scripts/test-group-history.sql com parada em erro. Validar em duas sessões o mesmo lote simultâneo e conferir uma linha de histórico por acerto. Repetir com lote inválido, grupo diferente, cliente anterior, recorrências e reimportação de CSV.
2. Rodar node scripts/group-history.test.mjs, npm run test:notifications, npm run build e git diff --check. Conferir diálogo em celular e desktop.
3. Antes de publicar, verificar versões do banco, permissões e backup. Com autorização específica, publicar banco antes da interface. Confirmar políticas, trigger e acesso com sessões distintas. Registrar execução, commit e resultado. Integrar por PR após autorização de deploy pois main dispara Pages.
4. Se necessário, desativar a nova RPC pelo rollback operacional e voltar a interface. Manter trigger, histórico, política restritiva e filtros. Retirar a política reativaria dívidas. Reabilitar somente após revisão com grant execute para authenticated na mesma assinatura. Não apagar histórico para corrigir seleções equivocadas.

## Registro de produção de 30/12/2026

A migração group_history foi aplicada pelo Supabase com versão 20261230222952 após validação do PR #7 (Actions 52844045319 e 52844045329). O arquivo SQL foi renomeado para coincidir com essa versão. Não reaplicar. RLS e trigger ativos, escrita direta negada ao papel authenticated e execução da RPC negada a anon. A conferência da primeira operação confirmou os registros originais preservados, cópias exatas no histórico e saldos reconciliados. Nenhum lançamento de teste em produção. Para confirmar a versão do frontend, consultar o deploy de Pages do merge do PR #7.
