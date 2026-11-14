# Fase 9 — checklist de aceite humano

**Estado inicial: pendente.** Copie este checklist para um arquivo privado antes de preencher. A execução automatizada pode sustentar a avaliação técnica, mas não assina o aceite de uma pessoa, não mede operação real e não autoriza uso de dados de clientes. Não coloque senhas, chaves, CSV, arquivos de backup, nome de cliente ou capturas sensíveis no Git.

| Registro privado          | Preencher no ensaio                      |
| ------------------------- | ---------------------------------------- |
| Data/hora (Fortaleza)     | —                                        |
| Commit e ambiente isolado | —                                        |
| Facilitador e perfis      | —                                        |
| Computador, tela e zoom   | —                                        |
| Teclado/leitor de tela    | —                                        |
| Decisão do proprietário   | Pendente; registrar data e escopo no fim |

Para cada tarefa, anote **passou**, **falhou** ou **não feito**; registre o resultado observado, se houve ajuda, o tempo quando útil e a referência da evidência privada. Não marque por antecipação. Use o [roteiro de turno](PILOT_OPERATOR_GUIDE.pt-BR.md), em base isolada e sem pagamentos reais.

## Operação e usabilidade

- [ ] **Acesso:** o responsável instala com chave privada, a pessoa entra e sai, identifica seu perfil e usa o endereço certo. Caixa não aprova reembolso; Produção não vê pagamentos/clientes. Não compartilhe conta.
- [ ] **Abertura e balcão:** abre com fundo contado, registra a venda anônima com troco correto e reconhece que o comprovante é não fiscal. No exercício de conexão, consulta o resultado antes de repetir.
- [ ] **Estoque:** distingue planejado, produzido, comprado, perdido, físico, reservado e disponível. Confere a perda e o saldo por lote. Em exercício separado, item vencido fica indisponível; responsável valida o procedimento de validade da loja.
- [ ] **Retirada:** distingue rascunho, reserva, pagamento e entrega. Tenta entregar sem pagamento, recebe orientação, registra pagamento integral simulado, entrega e confere consumo de reserva.
- [ ] **Cancelamento/reembolso:** proprietário cancela pedido pago não entregue com devolução simulada pelo meio original; operador confirma que a reserva foi liberada e o físico preservado. Confirmação manual não executa nem verifica a transação bancária.
- [ ] **Fechamento e gestão:** justifica diferença, confere que Pix/cartão não inflaram a gaveta, localiza fechamento preservado e reconcilia os quatro valores do painel com as fontes.
- [ ] **1366×768 e teclado:** uma pessoa não técnica segue o guia e completa fluxo sem instruções passo a passo do facilitador. Verifica foco visível, Tab/Shift+Tab, Escape, diálogo de confirmação, leitura de erro/estado vazio, scroll e retorno ao ponto anterior. Registra cliques confusos e termos incompreendidos. Testa tecnologia assistiva usada pela equipe quando aplicável; qualquer etapa não feita fica explícita.

## Rede e recuperação

- [ ] **Desconexão física em máquina/horário autorizados:** com o app instalado e PostgreSQL ativo, desconecte apenas o equipamento de ensaio por procedimento autorizado. Abra o endereço local e faça uma venda e uma consulta (sintéticas). Verifique que não depende de WhatsApp, Pix, fontes/CDN ou autenticação remota. Reconecte após o teste. Bloqueio em navegador comprova outro escopo; não preenche esta linha.
- [ ] **Reinício:** responsável anota um pedido, saldo e fechamento; para e reinicia somente a instalação isolada; verifica login, três dados anteriores e saúde local sem mudar a instalação ou a chave. Se o banco for compartilhado, não o pare neste ensaio.
- [ ] **Procedimento de falha:** operador localiza o último backup válido, reconhece tentativa inválida/falha, sabe a quem avisar e preserva evidência. Responsável explica o que fica fora do backup e quais registros externos revisar antes de retomar. Nenhum reset improvisado.
- [ ] **Cópia em dispositivo separado e restauração:** responsável usa mídia protegida aprovada, verifica cópia, restaura em um novo banco isolado e confere sessão revogada, login, fechamento, venda e estoque. Mede data do backup e tempo do exercício; não declare garantia de RPO/RTO a partir de uma amostra. Consulte [guia de backup e recuperação](BACKUP_RECOVERY_OPERATOR_GUIDE.pt-BR.md) e [ensaio técnico](RESTORE_REHEARSAL.md).

## Decisões do proprietário

- [ ] Aprovar ou ajustar perfis/escala, fundo/fechamento de caixa, tratamento de validade, política de dados e limites de pagamento conforme [as premissas](ASSUMPTIONS.md) e [permissões](PERMISSIONS.md).
- [ ] Escolher responsável e substituto, destino privado, proteção da mídia, frequência, retenção, capacidade e objetivos de perda/tempo de recuperação conforme [política proposta](BACKUP_POLICY.md). Registrar localmente sem credenciais. Agendamento é opcional e exige autorização e verificação próprias; nenhum agendamento é instalado por este roteiro.
- [ ] Registrar limitações e ação para cada falha. Bloqueie a liberação se houver venda duplicada, estoque/caixa incorreto, acesso indevido, risco ao dado existente, recuperabilidade não demonstrada ou fluxo crítico impraticável. Corrija e repita os cenários afetados antes de decidir. Uma diferença de contagem registrada corretamente é parte do exercício, não falha de integridade.
- [ ] Assinar **aceito dentro do escopo** ou **não aceito**, com data, versão, ambientes, responsáveis, pendências e próximos passos. Permitir uso real e eventual migração de dados são decisões explícitas separadas.

| Passo e perfil | Resultado esperado / observado | Evidência privada | Gravidade, ação, responsável e reteste |
| -------------- | ------------------------------ | ----------------- | -------------------------------------- |
| —              | —                              | —                 | —                                      |
