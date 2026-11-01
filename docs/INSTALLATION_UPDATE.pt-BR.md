# Instalação nativa, início, parada e atualização

O caminho nativo local é a alternativa verificada nesta Fase 8. Não instala serviço global, não publica LAN e não usa o cache de desenvolvimento como única opção. O sistema ainda precisa do piloto humano da Fase 9. Consulte RUNTIME_SUPPORT.md para limites e BACKUP_RECOVERY_OPERATOR_GUIDE.pt-BR.md antes de manutenção de dados.

## Pré-requisitos e aquisição

Windows x64, Node 24 LTS, PostgreSQL 17, navegador atual e armazenamento persistente privado. Foram executados Node 24.19.0, servidor 17.10/17.11 e clientes 17.11. Reserve inicialmente pelo menos 5 GiB livres **além dos dados atuais**, mais espaço para dependências/build, cada banco restaurado e retenção. Isso é uma hipótese de instalação pequena, não dimensionamento da loja; backup faz estimativa adicional e ainda pode falhar por falta de espaço. Verifique capacidade e dispositivo separado antes do piloto.

Na retomada de 01/11/2026, o executável Node já configurado nesta máquina reporta **24.22.1**. Os checks finais registram essa versão; 24.19.0 é evidência anterior. O suporte continua no major 24 declarado, sem instalar/trocar runtime silenciosamente. Os atributos Git mantêm SQL de migração em LF para não alterar checksums em novos checkouts Windows; não converta arquivos de migração manualmente.

1. Obtenha o ZIP Windows x64 do [Node 24.19.0 oficial](https://nodejs.org/en/download/archive/v24.19.0), confira o arquivo com o SHA-256 da lista oficial assinada e extraia em diretório de ferramentas da própria instalação. A verificação de assinatura segue as instruções oficiais; não use binário recebido por mensagem. Em outra máquina mantenha a versão explicitamente verificada, sem trocar silenciosamente Node.
2. Obtenha o ZIP de binários PostgreSQL a partir dos [downloads Windows oficiais](https://www.postgresql.org/download/windows/) que remetem à [EDB](https://www.enterprisedb.com/download-postgresql-binaries). Nesta execução foi usado postgresql-17.11-5-windows-x64-binaries.zip, SHA-256 **80379b2c04d51c30225532e0ae04509899141e9957ed096fe749d7fd9df8f82f**, publicado pela [EDB](https://github.com/EnterpriseDB/edb-installers/issues/731). O arquivo foi conferido antes de executar; pg_dump/pg_restore reportaram 17.11. Os executáveis não têm assinatura Authenticode; não alegamos que tenham.
3. Extraia bin/lib/share e licenças em diretório próprio, mantendo DLLs compatíveis. Configure PG_TOOLS_DIRECTORY para bin. Não misture DLLs de outra versão, não copie binários para System32 e não registre serviço sem autorização. A extração do ZIP não altera o cluster existente. Bibliotecas nativas C/C++ precisam estar disponíveis; um runtime Microsoft ausente exige aquisição oficial/autorização separada, não instalação silenciosa.
4. Obtenha o código do repositório autorizado e um commit revisado. Não inclua data, backups, .env nem conteúdo de teste privado no pacote de código. Preserve package-lock.json e dependências opcionais do Argon2. Internet é necessária para aquisição/npm ci; operação instalada não usa CDN/fontes/auth/pagamentos remotos.

Os caminhos abaixo são exemplos portáteis. Escolha pastas graváveis pela conta autorizada; criar pastas protegidas na raiz do disco pode exigir intervenção do administrador. Nenhuma instalação global é obrigatória para rodar o app. Nunca use caminhos dos previews desta máquina como um instalador genérico.

## Diretórios privados e PostgreSQL novo

Crie C:\LePommier\app para código, C:\LePommier-tools para ferramentas e **um novo** C:\LePommier-private para configuração/cluster/logs. Restrinja o último à conta operadora antes de gerar segredos:

```powershell
$pommierAccount = whoami
icacls.exe 'C:\LePommier-private' /inheritance:r /grant:r "${pommierAccount}:(OI)(CI)F"
$pommierNode = 'C:\LePommier-tools\node24\node.exe'
$pommierPg = 'C:\LePommier-tools\postgresql17\bin'
& $pommierNode --version
& "$pommierPg\pg_dump.exe" --version
& "$pommierPg\pg_restore.exe" --version
```

Não aplique ACLs recursivamente a pastas pessoais/compartilhadas existentes. Não inicialize um diretório PG_VERSION existente. Para um **cluster realmente novo**, gere uma senha aleatória em arquivo privado sem exibi-la e inicialize scram/UTF-8:

```powershell
& $pommierNode -e "require('fs').writeFileSync('C:/LePommier-private/init-password', require('crypto').randomBytes(32).toString('base64url'), {flag:'wx', mode:0o600})"
& "$pommierPg\initdb.exe" -D 'C:\LePommier-private\postgres' -U pommier_maintenance --auth=scram-sha-256 --pwfile='C:\LePommier-private\init-password' --encoding=UTF8 --locale=C
```

Abra esse arquivo somente em editor privado para transferir a senha ao cofre/procedimento de custódia aprovado. Não cole no terminal. Ele não é credencial padrão; foi gerado por instalação. A senha de manutenção deve ficar separada da configuração do app e de backups comuns. O material temporário só pode ser retirado depois de confirmar custódia/recuperação; não destrua sua única cópia.

Revise postgresql.conf em editor privado, antes do início:

```text
listen_addresses = '127.0.0.1'
port = 5432
timezone = 'UTC'
logging_collector = on
log_directory = 'log'
log_filename = 'postgresql-%a.log'
log_truncate_on_rotation = on
log_rotation_age = '1d'
log_rotation_size = 0
log_statement = 'none'
log_min_error_statement = 'panic'
log_error_verbosity = 'terse'
log_parameter_max_length_on_error = 0
```

Os sete nomes de dia limitam retenção temporal proposta; volume de um dia ainda depende de atividade e espaço. Confira/monitore logs privados, não habilite corpos SQL/parâmetros pessoais. Revise pg_hba.conf para scram apenas nos peers locais necessários; não acrescente trust ou redes externas. Não altere o cluster compartilhado dos ambientes antigos por este exemplo. A proposta de rotação PostgreSQL foi documentada; os testes usaram logs privados/safe settings, sem alegar sete dias observados.

```powershell
& "$pommierPg\pg_ctl.exe" start -D 'C:\LePommier-private\postgres' -l 'C:\LePommier-private\postgres-startup.log' -w -t 30
& "$pommierPg\psql.exe" -h 127.0.0.1 -p 5432 -U pommier_maintenance -d postgres -W
```

Dentro do psql autorizado, crie um papel próprio sem administração de servidor, escolha sua senha por prompt e crie **somente um banco novo**:

```sql
CREATE ROLE pommier_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password pommier_app
CREATE DATABASE le_pommier OWNER pommier_app;
REVOKE ALL ON DATABASE le_pommier FROM PUBLIC;
\q
```

Os nomes são exemplos a escolher, não logins de funcionários ou senha padrão. Banco existente exige inspeção separada; não há DROP/reset neste procedimento. O app é proprietário apenas dos próprios objetos para migrações, sem SUPERUSER/CREATEDB/CREATEROLE. Mantenha senha de manutenção separada e não use-a no app.

## Configuração, build e primeiro acesso

Em editor privado, prepare C:\LePommier-private\store.env usando os nomes reais da .env.example: DATABASE_URL do banco/app role escolhidos, HOST=127.0.0.1, PORT=3333, NODE_ENV=production, PUBLIC_ORIGIN=http://127.0.0.1:3333, WEB_DIST=apps/web/dist, INSTALLATION_SECRET_FILE=C:/LePommier-private/installation-secret e LOCAL_STATE_DIRECTORY=C:/LePommier-private/runtime. Codifique caracteres especiais de usuário/senha na URL; não use exemplos CHANGE_ME. Não inclua credencial de manutenção nessa configuração.

```powershell
Set-Location 'C:\LePommier\app'
$pommierNode = 'C:\LePommier-tools\node24\node.exe'
$pommierNpm = 'C:\LePommier-tools\node24\node_modules\npm\bin\npm-cli.js'
$pommierConfig = 'C:\LePommier-private\store.env'
$env:PATH = (Split-Path $pommierNode) + ';' + $env:PATH
& $pommierNode $pommierNpm ci
& $pommierNode $pommierNpm run db:generate
& $pommierNode $pommierNpm run db:validate
# Banco novo correto, ou upgrade explicitamente revisado/protegido:
& $pommierNode "--env-file=$pommierConfig" node_modules/prisma/build/index.js migrate deploy
& $pommierNode $pommierNpm run build
& $pommierNode "--env-file=$pommierConfig" scripts/setup-secret.mjs
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/local.ts init --confirm-private-directory
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/local.ts start
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/local.ts status
```

Use npm ci completo: tsx/Prisma/build são dependências da instalação por código, inclusive manutenção; --omit=dev não é um pacote de distribuição suportado aqui. Não copie node_modules de outro OS/arquitetura. Nunca execute o .env do repositório desta máquina para esse novo procedimento: ele pertence ao antigo banco manual. Pré-voo local recusa papel administrativo, migrações pendentes, origem divergente, chave/build ausentes e porta ocupada sem controle próprio. Não migra automaticamente.

Abra a origem exata, leia a chave **privadamente** no arquivo configurado e crie o primeiro proprietário pelo fluxo seguro. Nenhuma conta é semeada. A chave não é a senha de login; o encerramento de setup é permanente. Origin/Host, CSRF, cookies HttpOnly/SameSite e CSP continuam ativos; não troque localhost/IPv4/IPv6 nem acrescente exceções para facilitar acesso. HTTP loopback mantém a exceção documentada de Secure. Sem TLS/LAN/proxy validado.

## Início/parada/status posteriores

Inicie primeiro o PostgreSQL correto, depois o app. O supervisor destacado mantém o app sem terminal aberto, com application.log privado e quatro rotações, até 5 MiB por arquivo. Status verifica página/readiness/CSP e ownership de processo; backup continua separado. Não registra senhas/corpos/URLs de conexão. Nenhum PID desconhecido ou cluster é encerrado pelo comando local.

```powershell
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/local.ts start
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/local.ts status
& $pommierNode "--env-file=$pommierConfig" --import tsx scripts/local.ts stop
# Somente depois de parar TODOS os apps dependentes do cluster próprio:
& "$pommierPg\pg_ctl.exe" stop -D 'C:\LePommier-private\postgres' -m fast -w -t 60
```

Stop usa solicitação privada vinculada à execução e IPC para o handler normal de encerramento. Não força finalização nem para o banco. Falha de início tem código seguro e application.log; estado/bloqueio após queda exige inspeção, não remoção automática ou taskkill arbitrário. Mantenha computador ligado/acordado; não há auto-start após boot nem serviço/scheduler instalado. Em cluster compartilhado, considere todos os dependentes antes de pg_ctl stop.

## Atualização e recuperação

1. Com autorização do proprietário, confirme branch/commit/diff, espaço, ferramentas, custódia/configuração e horário de manutenção. Preserve arquivos privados e dados.
2. Faça backup real, verifique hashes e restaure uma cópia em banco novo. Teste a cópia com build compatível, migrações/constraints/sequências, login/setup/sessões e reconciliação. Backup criado sem restore não prova recuperação.
3. Pare só o app a atualizar. Confira processos dependentes; não pare banco compartilhado desnecessariamente. git fetch origin, git status e git diff antes de git merge --ff-only origin/main. Divergência/trabalho local exigem reconciliação humana; não use reset --hard, force-push ou sobrescrita.
4. Revise novas migrações e resultados de upgrade isolado; npm ci/generate/validate/build. Só então execute explicitamente migrate deploy no banco correto com o arquivo privado escolhido. Não há atualização/migração automática.
5. Execute migrate status e migrate diff --from-config-datasource --to-schema apps/api/prisma/schema.prisma --exit-code com o mesmo --env-file. Diff não valida sozinho triggers customizados. Inicie/status, confira login/estoque/caixa/relatórios e registre o resultado.
6. Se falhar, preserve banco/logs privados/backup e investigue. Reverter arquivos não desfaz migração. Recuperação por backup perde transações posteriores; restaure em **novo banco**, verifique/reconcilie pagamentos externos e privacidade, e só depois decida uma troca controlada de configuração/build. Não há rollback universal prometido.

BACKUP_RECOVERY_OPERATOR_GUIDE.pt-BR.md define custódia, cópia separada, falhas e recuperação. O ensaio verificado foi sintético/local; não foi upgrade ou restore dos bancos manuais existentes, nem aceite humano da loja.
