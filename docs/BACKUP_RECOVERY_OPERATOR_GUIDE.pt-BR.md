# Backup e recuperação — operação local

Este procedimento é de manutenção autorizada pelo proprietário, com acesso privado ao Windows e ao PostgreSQL. Não é uma função de caixa/gerente no navegador. Não cole senhas, URLs de conexão ou chaves em mensagens, argumentos, capturas ou terminais gravados. Não restaure sobre o banco em uso. O aceite humano da loja continua na Fase 9.

## Preparar ferramentas e destino

Use Node 24 e clientes PostgreSQL 17 configurados por PG_TOOLS_DIRECTORY. Consulte INSTALLATION_UPDATE.pt-BR.md para aquisição/verificação, ACLs e instalação. O servidor atual é 17.10; clientes 17.11 foram exercitados com ele. A ferramenta recusa versão principal diferente, cliente mais antigo que o servidor, executável ausente ou identidade inesperada. Não copie uma pasta PostgreSQL em execução como se fosse backup consistente.

Escolha um **novo diretório privado**, fora do projeto e de qualquer pasta servida pela web. O diretório pai já deve existir e ter acesso restrito. Exemplo de estrutura proposta, sem credenciais reais:

```text
C:\LePommier\app                     código/build
C:\LePommier-tools                   Node/PostgreSQL verificados
C:\LePommier-private\store.env       configuração privada da aplicação
C:\LePommier-private\backup.env      configuração privada de manutenção
C:\LePommier-private\archives        destino novo, inicializado pela ferramenta
C:\LePommier-private\runtime         controle/log privado da aplicação
```

No arquivo backup.env, configure os nomes reais abaixo em editor privado. DATABASE_URL aponta ao **banco exato escolhido**; não reutilize TEST_DATABASE_URL nem confunda bancos que compartilham o mesmo cluster. PG_TOOLS_DIRECTORY e BACKUP_DIRECTORY são caminhos absolutos. Exemplos são conceitos a preencher, não credenciais padrão:

```dotenv
DATABASE_URL=postgresql://USUARIO:SENHA_CODIFICADA@127.0.0.1:5432/BANCO_ESCOLHIDO?schema=public
PG_TOOLS_DIRECTORY=C:/LePommier-tools/postgresql17/bin
BACKUP_DIRECTORY=C:/LePommier-private/archives
BACKUP_KEEP_LATEST=14
BACKUP_KEEP_WEEKS=4
BACKUP_RESERVE_BYTES=268435456
```

O caminho pode estar em outro disco local. UNC, links/junctions, raiz de unidade e diretórios dentro do código são recusados. A ferramenta inicializa uma pasta nova com ACL privada ao operador atual. Não aponte para uma pasta existente com documentos ou backups de outro sistema. A política de destino/frequência/retenção ainda precisa de aprovação do proprietário em BACKUP_POLICY.md.

```powershell
Set-Location 'C:\LePommier\app'
$pommierNode = 'C:\LePommier-tools\node24\node.exe'
$pommierConfig = 'C:\LePommier-private\backup.env'
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/backup.ts init --confirm-private-directory
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/backup.ts create
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/backup.ts status
```

Equivalente com variáveis já carregadas **privadamente**: npm run backup -- create. Os scripts npm não carregam automaticamente o .env antigo da raiz. A aplicação pode continuar escrevendo durante pg_dump: o arquivo usa um snapshot consistente e não inclui transações posteriores. Não execute migrações simultaneamente. Sem uploads persistentes nesta versão; nenhuma cópia de fotos/arquivos foi exercitada.

Anote o backupId retornado, sem abrir o conteúdo do banco. Verifique explicitamente:

```powershell
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/backup.ts verify 'UUID_DO_BACKUP'
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/backup.ts retention
# Só depois de conferir os IDs selecionados:
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/backup.ts retention --apply-retention
```

Status COMPLETE depende de manifesto/arquivos/tamanhos/hashes válidos, não apenas da existência de um arquivo. FAILED/INCOMPLETE/INVALID ou ausência de execução esperada exige atenção. Readiness do banco não informa backup nem cópia externa. O arquivo não é criptografado: contém dados pessoais, hashes de senha e histórico. Restrinja acesso; copie o diretório backup-UUID inteiro para dispositivo separado sob custódia aprovada e confira os hashes novamente. A loja deve escolher proteção estabelecida para esse dispositivo. Não guarde o único material de recuperação junto do arquivo. Mesmo disco não protege contra perda do disco.

## Falha, interrupção e retenção

A criação usa incomplete-UUID, credencial temporária privada e bloqueio exclusivo. Só vira backup-UUID depois de sucesso e verificação. Falta de espaço, erro da ferramenta ou interrupção não elimina o último backup bom. Ctrl+C encerra o filho pertencente à operação e limpa sua credencial antes de liberar o bloqueio. Uma queda de energia/encerramento forçado pode deixar staging/credencial e operation.lock; não apague o bloqueio enquanto houver processo ativo. Pare, confira a operação/horário/processos autorizados, proteja os arquivos e peça manutenção. Não há --force ou remoção automática de bloqueio.

Retenção é explícita e tem prévia. Conserva pelo menos uma cópia válida, ignora falhas para seleção e recusa conteúdo desconhecido/corrompido antes de excluir. Não remove diretórios incompletos, arquivos de outro sistema ou bancos. A inspeção/remoção de tentativas antigas e credenciais residuais é manutenção separada e delimitada. Nunca use um comando recursivo genérico no diretório inteiro.

## Agendamento opcional — documentado, não instalado

Nenhuma tarefa/serviço foi criado por este checkpoint. Para o operador Windows, uma tarefa no **Agendador de Tarefas** da própria conta pode executar diariamente o comando abaixo, depois de testar manualmente os mesmos caminhos e ACLs. Abra o programa e crie uma tarefa básica/normal com:

1. Conta do operador autorizado, sem solicitar privilégios elevados desnecessários. Execução quando a conta estiver conectada é a proposta inicial; executar sem login exige decisão separada sobre credenciais/segurança.
2. Nome LePommier-Backup; gatilho diário em horário aprovado após o trabalho, sem pressupor que o caixa fecha automaticamente.
3. Programa C:\LePommier-tools\node24\node.exe; argumentos: --env-file=C:\LePommier-private\backup.env --import tsx scripts/backup.ts create; iniciar em C:\LePommier\app. Se caminhos contiverem espaços, use as aspas adequadas no campo de argumentos.
4. Nas configurações, não iniciar nova instância se uma estiver ativa; considerar executar assim que possível após horário perdido. Mantenha PC ligado/acordado no horário aprovado; nenhuma execução acontece com host desligado.
5. Execute uma vez pela tarefa, confira Último Resultado 0, histórico do Agendador e o novo COMPLETE/horário em backup status. Um resultado da tarefa não prova cópia em outro dispositivo nem restauração. Código diferente de zero ou ausência exige ação do operador.

Conferir/desabilitar uma tarefa que você criou:

```powershell
Get-ScheduledTask -TaskName 'LePommier-Backup'
Get-ScheduledTaskInfo -TaskName 'LePommier-Backup'
Disable-ScheduledTask -TaskName 'LePommier-Backup'
```

Não instale a tarefa nesta máquina sem a aprovação operacional correspondente. Retenção/cópia externa não ocorrem automaticamente nesse comando; revise-as separadamente. Testar a agenda em outro ambiente não comprova que o computador real estará ligado nem que o operador respondeu à falha.

## Restauração isolada

Use somente arquivos de origem confiável. Hashes detectam corrupção, mas não autenticação contra alguém capaz de substituir arquivo e manifesto. Arquivos PostgreSQL podem executar SQL/funções. Confira dispositivo/origem, ferramentas, manifesto/hashes e código correspondente antes de restaurar. Nunca execute um arquivo recebido de origem desconhecida.

Prepare uma conexão privada de manutenção ao banco postgres local, com permissão CREATE DATABASE e capacidade de SET ROLE para o proprietário de destino. Crie previamente um login dedicado **sem SUPERUSER/CREATEDB/CREATEROLE**; defina sua senha privadamente por \password no psql. Não há senha padrão. Adicione ao backup.env, sem expor seus valores:

```dotenv
RESTORE_ADMIN_DATABASE_URL=CONEXAO_PRIVADA_AO_BANCO_POSTGRES_LOCAL
RESTORE_OWNER_ROLE=NOME_DO_LOGIN_DEDICADO_EXISTENTE
```

Selecione um nome novo começando por pommier_restore_, usando somente letras minúsculas/números/sublinhado. Não use o banco fonte, manual, preview ou um teste já existente. Confirme digitando o mesmo nome:

```powershell
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/backup.ts restore 'UUID_DO_BACKUP' 'pommier_restore_conferencia_20261018' --confirm-target 'pommier_restore_conferencia_20261018'
```

Não existe sobrescrita, drop, reset, --clean ou --force. Banco existente é recusado; equivalências locais são tratadas conservadoramente. O novo banco/objetos pertencem ao login dedicado e CONNECT público é revogado. Migrações, funções/triggers, constraints e sequências vêm do dump; os hashes das migrações devem corresponder ao prefixo do código. Extensões fora de plpgsql exigem procedimento adicional, não são ignoradas.

RESTORED_PENDING_ACCEPTANCE significa restauração técnica preparada, **ainda não liberada para operação**. Todos os acessos restaurados são revogados e DATABASE_RESTORED é acrescentado à auditoria com ID/método/contagem. Senhas das contas, papéis, história e instalação encerrada são preservados. Entre novamente com credenciais já escolhidas; a chave não é senha de login e não reabre instalação. Se necessário, use a recuperação local controlada do guia de acesso, com app parado, sem editar hashes ou criar administrador oculto.

Falha depois da criação mantém o banco novo em quarentena, ALLOW_CONNECTIONS false, e registra o resultado privado em restore-UUID. A fonte não é apagada/alterada. Não habilite conexões ou tente reutilizar esse nome automaticamente; diagnóstico e eventual descarte desse banco específico exigem decisão separada de manutenção. Falha antes de criar o destino não cria banco.

## Conferência antes de liberar uma cópia recuperada

1. Mantenha o banco original preservado e o app antigo fora de qualquer troca automática de configuração.
2. Confira versão/migrações/status/diff compatíveis, contagens/hashes significativos, referências, sequências e proteções SQL; não aceite só pg_restore exit 0.
3. Confira fechamento de instalação, contas/roles, política de sessões e login; não restaure acesso antigo nem redefina setup.
4. Reconcilie estoque, reservas, caixa e relatórios por suas definições. Diferença operacional de contagem não justifica falha de integridade.
5. Reveja pedidos/pagamentos externos ocorridos depois do backup e pedidos/lotas vencidos. Recuperar estado antigo não desfaz Pix/cartão/reembolso físico; não cobre outra vez automaticamente.
6. Reveja anonimizações/restrições ocorridas depois do backup, sem ressuscitar PII indevidamente. Backups antigos podem ter informações já removidas do ativo.
7. Inicie uma aplicação separada somente em loopback, com build compatível e outro estado/origem privados. Teste operações autorizadas sintéticas/reconciliação, parada e reinício. Não reutilize cookies entre apps.
8. Registre o resultado e peça liberação humana do proprietário para uma futura troca de serviço. Voltar arquivos do app não desfaz migração do banco.

RESTORE_REHEARSAL.md registra somente o ensaio sintético realmente executado. Ele não é um teste de restauração dos bancos manuais, um backup em dispositivo separado ou aceite de um turno real desconectado.
