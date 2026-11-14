# Le Pommier — roteiro de um turno de treinamento

Use apenas a **instalação isolada indicada pelo responsável técnico**. Este roteiro não libera o uso na loja. Nomes, produtos, pedidos, dinheiro e comprovantes são fictícios. Não envie WhatsApp, faça Pix, use maquininha ou informe dados reais no exercício. Se já havia venda, saldo ou caixa aberto na base, confirme com o responsável que a instalação correta está aberta antes de iniciar.

## Antes de abrir a loja fictícia

1. Abra o endereço local informado pelo responsável. No primeiro acesso, só o responsável pela instalação usa a chave; cada pessoa entra com a própria conta. Não compartilhe senha ou chave. O proprietário cria contas fictícias pelos perfis **Gerente**, **Caixa** e **Produção** em **Configurações → Equipe e acessos**. Para simular papéis distintos, saia e entre com a conta correspondente ou use perfis de navegador separados.
2. Em **Produtos**, cadastre a categoria **Treinamento** e os produtos a seguir. Em **Clientes**, cadastre **Cliente fictício do turno**, sem contato ou documento real.

| Produto fictício | Código sugerido | Origem          | Preço    |
| ---------------- | --------------- | --------------- | -------- |
| Bolo de teste    | PILOTO-A        | Produzido       | R$ 12,50 |
| Quiche de teste  | PILOTO-B        | Comprado pronto | R$ 18,00 |

3. O proprietário ou gerente abre **Caixa → Abrir caixa**. Digite `100,00` no fundo inicial contado. Se aparecer que já há uma sessão aberta, não abra outra nem feche uma sessão de origem desconhecida.

## Preparar o estoque

1. Em **Produção → Planejar produção**, selecione Bolo, informe **12 unidades planejadas** e a data de hoje. **Iniciar produção** e depois **Concluir produção** com **10 unidades reais** e lote fictício `PILOTO-FAB`. Para o exercício, use validade cinco dias depois da data do sistema. Somente 10 devem entrar. A diferença de duas unidades é rendimento do processo, não descarte de estoque.
2. Em **Estoque → Receber produto comprado**, informe **6 Quiches**, uma referência fictícia de fornecedor e o lote `PILOTO-REC` com a mesma validade do exercício.
3. Em **Estoque → Ver lotes** do Bolo, abra `PILOTO-FAB` e use **Registrar perda** para uma unidade danificada. Confirme que restam **9 Bolos** e **6 Quiches**, sem reservas. Não informe uma perda maior que o saldo livre.

## Vender, entregar e cancelar

1. Em **Vendas → Nova venda de balcão**, adicione **2 Bolos** sem cliente. Escolha **Dinheiro**, informe `30,00` e confirme o recebimento simulado. Antes de confirmar, confira total **R$ 25,00** e troco **R$ 5,00**. Depois, confira **Entregue** e o comprovante interno não fiscal. Anote o número fictício do pedido; o sistema deve registrar **R$ 25,00** no caixa, não R$ 30,00.
2. Em **Pedidos → Novo pedido manual**, selecione o cliente fictício, **2 Quiches** e uma retirada futura no horário de Fortaleza. Salve o rascunho, depois use **Confirmar pedido e reservar**. Confira 6 físicas e 2 reservadas. Passe por **Iniciar preparação** e **Marcar como pronto**. Verifique que **Entregar pedido** ainda está indisponível. Na retirada simulada, use **Registrar pagamento integral** por **Débito** de R$ 36,00; em seguida entregue. Agora são 4 Quiches físicas e 0 reservadas.
3. Registre outro pedido manual de **1 Bolo** para o mesmo cliente. Confirme a reserva e registre Pix fictício de **R$ 12,50**. Ainda sem entregar, peça ao proprietário que use **Cancelar e registrar reembolso**, com motivo e confirmação fictícia de devolução pelo mesmo meio. A reserva deve voltar a zero; o físico permanece **7 Bolos**. No perfil de Caixa, confira que esse reembolso não pode ser aprovado.
4. Faça uma nova venda de balcão de **1 Bolo**, em Pix fictício de **R$ 12,50**. Para exercitar a tela de resposta incerta, use somente uma interrupção preparada pelo responsável técnico em um ambiente de treino. Se aparecer **Resultado ainda não confirmado**, mantenha o diálogo aberto e use **Verificar resultado** ou **Repetir mesma solicitação**. Se já fechou ou recarregou, consulte o histórico antes de iniciar outra venda. **Nunca repita a cobrança bancária por causa de falha na tela.** O saldo final esperado é **6 Bolos**, **4 Quiches**, sem reservas. O teste automatizado simula a perda da resposta após o servidor registrar a venda.

## Fechar e conferir o dia

1. Em **Caixa**, registre **suprimento de R$ 10,00** e **sangria de R$ 5,00**, com motivos fictícios. Confira **R$ 130,00** de dinheiro físico esperado: `100 + 25 + 10 − 5`. Os pagamentos por Pix e débito não entram nessa soma.
2. Use **Atualizar e revisar caixa → Fechar caixa**. Informe `129,50` para simular que faltaram cinquenta centavos. Tente confirmar sem justificativa e confira a orientação. Informe a justificativa fictícia e confirme. O fechamento fica preservado; diferença esperada **−R$ 0,50**. O proprietário pode revisar sem alterar a contagem registrada.
3. Em **Visão geral**, compare com a tabela. Em **Relatórios**, abra os registros de origem de uma venda e de um reembolso. Em **Estoque**, confira os movimentos dos lotes. Os números abaixo valem para este exercício em uma base nova; se houver outros exercícios no mesmo dia, compare os incrementos, não o total acumulado.

| Conferência                  | Resultado esperado                 |
| ---------------------------- | ---------------------------------- |
| Pedidos entregues            | 3                                  |
| Vendas entregues             | R$ 73,50                           |
| Recebimentos registrados     | R$ 86,00 (4 pagamentos)            |
| Reembolsos registrados       | R$ 12,50 (1 reembolso Pix)         |
| Recebimentos líquidos        | R$ 73,50; não equivale a lucro     |
| Caixa esperado / contado     | R$ 130,00 / R$ 129,50              |
| Produção / compra / descarte | 10 / 6 / 1 unidades                |
| Estoque final do exercício   | 6 Bolos e 4 Quiches; zero reservas |

## Conferir teclado e registrar dificuldades

Use 1366×768 a 100% de zoom. Faça pelo menos uma operação sem mouse: Tab e Shift+Tab mudam o foco; Enter ativa o botão em foco; Escape fecha um diálogo comum e deve devolver o foco ao botão que o abriu. Na tela de resultado incerto, Escape pode ser bloqueado para preservar a consulta. Observe se o foco e os erros são visíveis, se os campos e totais cabem e se consegue recuperar-se sem ajuda. Repita a leitura de um aviso e os campos principais com a tecnologia assistiva usada pela equipe, se houver. Um teste de navegador não substitui essa avaliação.

Em caso de travamento ou valor diferente, pare no passo e anote a tela, a hora, o perfil e a diferença no [checklist de aceite](PILOT_ACCEPTANCE.pt-BR.md). Não reabra caixa, force saldo, apague registros nem repita pagamento para contornar. Os guias de [acesso](ACCESS_OPERATOR_GUIDE.pt-BR.md), [estoque](INVENTORY_OPERATOR_GUIDE.pt-BR.md), [vendas](SALES_OPERATOR_GUIDE.pt-BR.md), [caixa](CASH_OPERATOR_GUIDE.pt-BR.md) e [relatórios](REPORTING_OPERATOR_GUIDE.pt-BR.md) detalham cada área.
