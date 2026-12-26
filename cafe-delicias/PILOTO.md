# Piloto de gestão na development

## Acesso e limites

Em /admin, Visão geral abre após a autenticação. A aba Gestão registra encomendas, fichas, custos e lançamentos. A tela de consulta exibe apenas dados agregados e nomes de produtos. O responsável vê os dez eventos mais recentes da gestão. A auditoria armazena até 500 operações de /api/admin/kitchen, com data, ator e ação, no mesmo documento. Não é uma trilha inviolável.

Vendas incluem pedidos online atualmente pagos e encomendas recebidas. A referência é o pagamento, com criação como alternativa, no fuso de São Paulo. Saldo inclui lançamentos manuais. Um estorno pode mudar o mês histórico. O ranking agrupa por nome. A operação atual independe do mês selecionado. Saldo não mede lucro líquido.

## Empresas no Preview

Sem configuração adicional, permanece a loja piloto com seu armazenamento atual. O ambiente Production ignora PREVIEW_WORKSPACES. Para um piloto separado, defina a variável secreta PREVIEW_WORKSPACES apenas em Preview para a branch desejada. O valor é um objeto JSON indexado por domínio exato em minúsculas. Cada entrada exige id único e estável de 2 a 48 caracteres minúsculos, dígitos ou hífens, iniciado por letra, name, password (senha exclusiva do admin com no mínimo 12 caracteres) e opcionalmente viewers (objeto de login para senha). Não coloque segredos no repositório ou no frontend.

Vincule os domínios na Vercel antes de ativar. Ao ativar, inclua cada domínio necessário. Hosts desconhecidos recebem 404 na API. A vitrine estática ainda usa a marca Dois Amores. Cobranças externas são desabilitadas para empresas deste modo. Cada empresa usa tenants/<id>/previews/<branch>/ para estado, sessões e arquivos privados. O armazenamento Blob e a credencial de infraestrutura ainda são compartilhados. Não reutilize IDs. O isolamento lógico não substitui políticas de banco por empresa.

## Verificação e reversão

Execute node --test no diretório cafe-delicias com Node 24 e dados sintéticos em ambiente sem credenciais reais. Confira acesso negado de visitante, consulta sem acesso ao backup, lançamentos e troca de mês. Exporte o backup administrativo privado de cada empresa antes de alterar domínios. O JSON não inclui os arquivos de imagem. Preserve os objetos Blob separadamente. Não há migração destrutiva. Para retornar ao piloto, desative a variável no Preview e faça novo deploy. Para reverter código, use o Preview anterior ou reverta o commit de integração com git revert -m 1 na development. Os registros continuam em seus caminhos originais.
