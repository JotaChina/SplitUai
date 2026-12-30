# Gás de cozinha

Em 30/12/2026, a migração 20261230223943 foi aplicada no Supabase de produção. As duas restrições foram validadas e testadas com tabelas temporárias. A função privada mudou apenas na lista de categorias. RLS e permissões foram mantidas. Não houve reclassificação de dados.

Nos grupos, gas_cozinha integra Contas da Casa no cadastro, nos gráficos e nos filtros. Entre amigos, aparece no resumo individual. A escolha manual prevalece sobre a sugestão. Um administrador pode editar um lançamento antigo pelo título e selecionar Gás de cozinha. Confira valor, pagador e divisão antes de salvar.

Para validar, execute npm run validate:category-suggestions e npm run build. Confira gás de cozinha, GLP, GNV e gasolina. O deploy do frontend ocorre pelo workflow Deploy to GitHub Pages na main. Confirme o resultado pelo SHA integrado.

Para reverter, retire a sugestão e a opção de cadastro mantendo a leitura da categoria. Preserve o banco compatível enquanto houver registros ou recorrências com gas_cozinha. Sem referências e sem clientes gravando esse valor, uma migração inversa pode retirar apenas gas_cozinha das duas restrições e da função privada. Não apague lançamentos.
