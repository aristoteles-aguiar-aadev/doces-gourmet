# Piloto de gestão na development

## Acesso e limites

Em /admin, Visão geral abre após a autenticação. A aba Gestão registra encomendas, fichas, custos e lançamentos. A tela de consulta exibe apenas dados agregados e nomes de produtos. O responsável vê os dez eventos mais recentes da gestão. A auditoria armazena até 500 operações de /api/admin/kitchen, com data, ator e ação, no mesmo documento. Não é uma trilha inviolável.

Vendas incluem pedidos online atualmente pagos e encomendas recebidas. A referência é o pagamento, com criação como alternativa, no fuso de São Paulo. Saldo inclui lançamentos manuais. Um estorno pode mudar o mês histórico. O ranking agrupa por nome. A operação atual independe do mês selecionado. Saldo não mede lucro líquido.

## Empresas no Preview

Sem configuração adicional, permanece a loja piloto com seu armazenamento atual. O ambiente Production ignora PREVIEW_WORKSPACES. Para um piloto separado, defina a variável secreta PREVIEW_WORKSPACES apenas em Preview para a branch desejada. O valor é um objeto JSON indexado por domínio exato em minúsculas. Cada entrada exige id único e estável de 2 a 48 caracteres minúsculos, dígitos ou hífens, iniciado por letra, name, password (senha exclusiva do admin com no mínimo 12 caracteres) e opcionalmente viewers (objeto de login para senha). Não coloque segredos no repositório ou no frontend.

Vincule os domínios na Vercel antes de ativar. Ao ativar, inclua cada domínio necessário. Hosts desconhecidos recebem 404 na API. A vitrine estática ainda usa a marca Dois Amores. Cobranças externas são desabilitadas para empresas deste modo. Cada empresa usa tenants/<id>/previews/<branch>/ para estado, sessões e arquivos privados. O armazenamento Blob e a credencial de infraestrutura ainda são compartilhados. Não reutilize IDs. O isolamento lógico não substitui políticas de banco por empresa.

## Verificação e reversão

Execute node --test no diretório cafe-delicias com Node 24 e dados sintéticos em ambiente sem credenciais reais. Confira acesso negado de visitante, consulta sem acesso ao backup, lançamentos e troca de mês. Exporte o backup administrativo privado de cada empresa antes de alterar domínios. O JSON não inclui os arquivos de imagem. Preserve os objetos Blob separadamente. Não há migração destrutiva. Para retornar ao piloto, desative a variável no Preview e faça novo deploy. Para reverter código, use o Preview anterior ou reverta o commit de integração com git revert -m 1 na development. Os registros continuam em seus caminhos originais.


## Operação no piloto

Em Gestão, cadastre ingredientes com unidade de referência e fornecedores. Registre entradas em Estoque, incluindo validade e preço. O preço da última compra atualiza as sugestões, sem publicar preços automaticamente. Desmarque a saída de caixa se o pagamento será lançado à parte. O cadastro de ingrediente por si só não cria saldo. Embalagens podem usar un. Evite contar a mesma embalagem também nos extras da ficha.

Configure os limites diários e por hora em Delivery. O limite diário é em unidades e inclui a produção manual. Fretes por região valem para novas encomendas administrativas. As propostas de eventos são para retirada. Um link privado dá a quem o possuir acesso à proposta e ao botão de aprovação. Entregue-o somente ao destinatário. O Preview exige ainda autenticação Vercel. Um orçamento sem aprovação não reserva capacidade.

As novas encomendas com ficha preservam as quantidades e os extras previstos. A prioridade de reserva é a data de produção e depois o lote que vence primeiro. Faltas aparecem nas compras e impedem o início. O início baixa insumos. Após a baixa, um cancelamento lança perda. Os pedidos anteriores e os criados sem ficha continuam manuais. A venda avulsa no PDV baixa o saldo acabado, sem duplicar o consumo de insumos. Confirme apenas pagamentos já recebidos. Sinais e saldo entram no caixa nas datas de registro. Desfazer recebimento corrige o registro local e não emite reembolso bancário.

A margem exibida para encomendas concluídas considera lotes consumidos, extras e taxas previstas, sem frete, impostos ou rateio de despesas não informadas. Não equivale a lucro líquido. A recompra considera contatos iguais com mais de uma encomenda paga no mês. O sistema não importa contatos da loja para esse cálculo.

Os novos campos do documento são aditivos. Antes de reverter, exporte o backup, preserve os arquivos privados e pause lançamentos. O Preview anterior fd88880 não processa sinais nem reservas. Não use duas versões para escrever no mesmo estoque. Reative o Preview atualizado para retomar essas operações.
