# Acesso local neste computador — Fase 7

## Turno de treinamento separado — Fase 9

Use **[http://127.0.0.1:3338/](http://127.0.0.1:3338/)** para o [roteiro do piloto](PILOT_OPERATOR_GUIDE.pt-BR.md). Não é nenhuma das três instalações abaixo. Tem PostgreSQL 17.11 próprio, `127.0.0.1:55440`, banco `le_pommier_phase9_pilot` e oito migrações. O PostgreSQL compartilhado na porta 55438 não é necessário. Os dados de treinamento persistem em `work/phase9-pilot/postgres`, fora do repositório, e não foram copiados de outras instalações. Não cadastre dados pessoais, estoque ou pagamentos reais.

Para preparar o primeiro proprietário, o instalador autorizado abre **em privado** `C:\Users\Ryzen\Documents\Codex\2026-10-17\si\work\phase9-pilot\installation-secret` no Bloco de Notas. Digite a chave no campo da tela **Preparar o acesso da loja**, escolha credenciais exclusivas de treinamento e conclua. Se aparecer login, a instalação já foi feita; use as credenciais escolhidas. Não exiba o arquivo `.env`, a chave ou credenciais em chat, Git ou captura. Não navegue alternando entre `127.0.0.1:3333` e `127.0.0.1:3338` no mesmo perfil: cookies não se isolam pela porta. Use um perfil de navegador exclusivo para treino.

O lançador local desta máquina fica na pasta privada de trabalho. Abra PowerShell no diretório do repositório e use:

```powershell
$pommierNode = 'C:\Users\Ryzen\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
$pommierPilot = 'C:\Users\Ryzen\Documents\Codex\2026-10-17\si\work\phase9-pilot.mjs'
& $pommierNode $pommierPilot start
& $pommierNode $pommierPilot status
# Ao fim, para app e banco do treinamento, nessa ordem:
& $pommierNode $pommierPilot stop
```

Nenhuma janela precisa ficar aberta, mas o computador deve permanecer ligado. Não execute `init` novamente para reiniciar; isso é uma instalação nova dedicada, não uma rotina de reset. Após praticar, registre o resultado no [checklist de aceite humano](PILOT_ACCEPTANCE.pt-BR.md). Preparar a base não preenche esse checklist.

## Instalações preservadas — referência

Atualização da Fase 8 em 01/11/2026: as três instalações existentes continuam preservadas e inicializadas. A conferência atual permanece na interface operacional da Fase 7; backup/recuperação da Fase 8 são comandos administrativos, sem novo módulo de negócio. O Node no caminho abaixo agora reporta **24.22.1**, no major 24 suportado; o relato anterior de 24.19.0 é histórico. Verifique `--version` ao iniciar. Estado final efetivamente executado: PROGRESS.md.

Diretório do projeto: C:/Users/Ryzen/Documents/Codex/2026-10-17/si/outputs/le-pommier.

Existem três aplicações e três bancos distintos no **mesmo cluster PostgreSQL 17.10**, somente em 127.0.0.1:55438. Bancos separados não são instalações separadas de PostgreSQL. Os testes automatizados usam outro cluster, na porta 55437; o harness encerra esse cluster de testes e não serve como ambiente manual persistente.

| Aplicação          | Endereço exato         | Banco persistente         | Estado de migração/runtime                                           |
| ------------------ | ---------------------- | ------------------------- | -------------------------------------------------------------------- |
| Fase 4 preservada  | http://127.0.0.1:3333/ | le_pommier_manual         | Quatro migrações, runtime privado data/manual-testing/phase4-runtime |
| Fase 5 preservada  | http://[::1]:3335/     | le_pommier_phase5_preview | Cinco migrações, runtime privado data/phase5-preview/phase5-runtime  |
| Conferência Fase 7 | http://localhost:3336/ | le_pommier_phase6_preview | Oito migrações, build atual, vínculo somente IPv6 loopback ::1       |

O estado efetivamente verificado aparece em PROGRESS.md. Os comandos não garantem processos ativos depois de reiniciar o Windows. Nenhuma aplicação é publicada na rede. Não troque localhost/IPv4/IPv6: Origin e Host são exatos. Cookies não se isolam pela porta; os três nomes de host distintos evitam compartilhar o cookie de autenticação entre estes ambientes.

## Primeiro acesso e chave privada

Nas Fases 4 e 5, use os usuários/senhas já escolhidos. A instalação foi encerrada e não é reaberta. A chave de instalação **não é senha de login**. O runtime compatível da Fase 5 foi preservado antes da nova geração/build; seus dados e credenciais não foram copiados para a Fase 7.

A conferência da Fase 7 agora tem um proprietário e instalação encerrada, conforme reinspeção da Fase 8. Abra http://localhost:3336/ e use usuário/senha já escolhidos; não crie outro proprietário nem tente reiniciar setup. Para consultar a localização do material de instalação, o responsável pode abrir **privadamente no Bloco de Notas** o arquivo:

```text
C:\Users\Ryzen\Documents\Codex\2026-10-17\si\outputs\le-pommier\data\phase6-preview\installation-secret
```

Informe essa chave mascarada em **Preparar o acesso da loja**, escolha nome, usuário e senha do primeiro proprietário e conclua uma única vez. Nenhuma credencial padrão ou conta automática é criada. A chave não é fornecida por API pública; não envie seu conteúdo, fotografe a tela ou cole-o em terminal registrado. Após a preparação, entre com o usuário/senha escolhidos; a instalação fecha permanentemente.

As chaves antigas permanecem em data/manual-testing/installation-secret e data/phase5-preview/installation-secret. Elas não reabrem a instalação nem recuperam senha. Recuperação exige o procedimento local controlado do guia de acesso/AUTH_SECURITY.md; não modifique hashes nem crie administrador oculto.

## Iniciar no PowerShell

```powershell
Set-Location 'C:\Users\Ryzen\Documents\Codex\2026-10-17\si\outputs\le-pommier'
$pommierNode = 'C:\Users\Ryzen\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
& $pommierNode data/manual-testing/manage.mjs start
& $pommierNode data/phase5-preview/manage.mjs start
& $pommierNode data/phase6-preview/manage.mjs start
& $pommierNode data/manual-testing/manage.mjs status
& $pommierNode data/phase5-preview/manage.mjs status
& $pommierNode data/phase6-preview/manage.mjs status
```

O primeiro lançador inicia/reutiliza o cluster persistente e a aplicação compatível da Fase 4. Os outros iniciam somente suas aplicações, com bancos dedicados no cluster já ativo. Os lançadores privados usam o entrypoint de produção real e Node **24.19.0**, validam banco/porta/host e não instalam serviço global. Os processos ficam em segundo plano: **nenhuma janela de terminal precisa permanecer aberta**. Mantenha o computador ligado e acordado.

Não execute o novo npm start com o .env da raiz: ele ainda aponta ao banco antigo e deve usar seu runtime congelado. O arquivo privado da Fase 7 é data/phase6-preview/.env; o da Fase 5 é data/phase5-preview/.env. Não mostre arquivos de configuração em relatórios e não troque os destinos de banco.

## Parar com segurança

Para parar somente a Fase 7, mantendo os outros ambientes e o PostgreSQL:

```powershell
Set-Location 'C:\Users\Ryzen\Documents\Codex\2026-10-17\si\outputs\le-pommier'
$pommierNode = 'C:\Users\Ryzen\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
& $pommierNode data/phase6-preview/manage.mjs stop
```

Para parar tudo, primeiro pare as duas conferências e por último o ambiente anterior e o cluster compartilhado:

```powershell
& $pommierNode data/phase6-preview/manage.mjs stop
& $pommierNode data/phase5-preview/manage.mjs stop
& $pommierNode data/manual-testing/manage.mjs stop
```

O lançador do PostgreSQL recusa encerrá-lo enquanto uma conferência dependente estiver ativa. Não pare o cluster por fora dessa proteção. Para pausar apenas a aplicação em 3333 durante o teste automatizado: & $pommierNode data/manual-testing/manage.mjs stop-app. Depois restaure-a com start. Nenhum lançador mata processo desconhecido; encerramento pendente exige conferir status/log privado, nunca apagar controle ou forçar PostgreSQL.

## Persistência e proteção de dados

Todos os três bancos persistem no diretório físico:

```text
C:\Users\Ryzen\Documents\Codex\2026-10-17\si\outputs\le-pommier\data\manual-testing\postgres
```

Cada aplicação tem banco/usuário/instalação dedicados. Reiniciar não remove registros. Configuração, chave, logs e controle da Fase 7 ficam em data/phase6-preview, com acesso local restrito e fora do Git; os equivalentes anteriores permanecem em seus diretórios. Não apague esses diretórios para reiniciar. A conferência da Fase 7 não contém cópia de clientes nem produtos/estoque/caixa/vendas automáticos. Use somente dados sintéticos até o aceite operacional.

As bases das Fases 4 e 5 **não foram migradas**. A ferramenta portátil antiga não inclui pg_dump/pg_restore. A Fase 8 acrescentou clientes EDB 17.11 locais com hash verificado e ensaio sintético de restauração em banco/cluster separado; nenhum desses bancos manuais foi restaurado ou migrado. Hashes de linhas e cópias JSON não são backup completo. Migrar dados importantes exige procedimento separado de backup e restauração realmente testado; não foi instalada ferramenta global. Não pare o cluster compartilhado para proteger uma aplicação sem considerar as outras.

Autenticação, cookies HttpOnly/SameSite, Origin/Host exatos, CSRF e CSP permanecem ativos. HTTP local tem a exceção documentada de Secure; TLS/proxy/LAN/Docker não foram validados. Para caixa, consulte CASH_OPERATOR_GUIDE.pt-BR.md e CASH_SESSION_POLICY.md; vendas/pedidos permanecem no guia correspondente. Relatórios e painel da Fase 7 estão implementados; consulte REPORTING_OPERATOR_GUIDE.pt-BR.md. Ferramentas de backup/instalação e evidência sintética da Fase 8 estão nos novos guias; aceite humano/política/dispositivo da Fase 9 continua pendente. Este não é um lançamento operacional de loja.

A conferência atual reutiliza a prévia anterior que foi novamente comprovada vazia e não inicializada (25 tabelas de negócio sem linhas) antes da migração 008, depois dos testes isolados de upgrade. Os nomes físicos data/phase6-preview e le_pommier_phase6_preview foram mantidos deliberadamente; agora executam a Fase 7 com oito migrações. Não é um quarto servidor nem outra instalação PostgreSQL. A chave/configuração anteriores foram preservadas; não há conta ou dado de negócio automático. As bases preservadas continuam com quatro/cinco migrações. HTTP, readiness, CSP e arquivos locais foram conferidos após reinício. Hashes de tabelas confirmaram a preservação anterior, mas não são backup. Nenhuma migração importante fica protegida por restauração comprovada nesta fase.

## Atualização de segurança operacional — Fase 8

Reinspeção confirmou os três apps disponíveis, PostgreSQL 17.10 apenas em 127.0.0.1:55438, bancos separados e um proprietário em cada ambiente. A conferência em localhost:3336 já foi inicializada pelo usuário: o antigo relato de zero contas era histórico. Não alteramos credenciais/chaves, esquema, dados ou encerramento de instalação de nenhum banco manual. Os comandos privados start/stop/status acima continuam os mesmos. A CLI portável nova não substitui silenciosamente esses lançadores privados.

Os clientes pg_dump/pg_restore 17.11 verificados estão disponíveis para um backup lógico deliberado de cada banco correto, inclusive prefixos antigos de migração; isso não exige migrar a fonte. Configure um arquivo privado próprio e um destino novo/restrito seguindo BACKUP_RECOVERY_OPERATOR_GUIDE.pt-BR.md. **Nenhum backup de dados manuais foi criado neste checkpoint**; só bancos sintéticos isolados foram arquivados/restaurados. Não copie cliente real para um teste, não restaure sobre as bases existentes e não chame hashes de linhas de backup.

O ensaio próprio usou PostgreSQL 17.11 na porta 55439, app 127.0.0.1:3337, diretório de dados e bancos novos fora de data/manual-testing/postgres. Apenas esse cluster próprio foi parado/reiniciado para persistência e encerrado ao fim; ele não é dependência dos três ambientes manuais. Testes de regressão continuam no cluster próprio 55437, que também é encerrado pelo harness. O compartilhado 55438 não foi parado; durante o gate só o app em 3333 pode ser pausado e restaurado pelo seu runtime compatível. Nenhuma chave/senha é exibida aqui.

Consulte RESTORE_REHEARSAL.md/PROGRESS.md para o estado final efetivamente verificado. Políticas e agendamento são propostas/documentação, sem tarefa ou serviço instalado. Nenhuma cópia em outro dispositivo, criptografia de arquivo, RPO/RTO da loja, TLS/LAN/Docker ou aceite humano foi estabelecido.

### Estado final conferido em 01/11/2026

As páginas e readiness dos três endereços responderam **200**, com CSP e dois assets locais conferidos por app. Bancos/chaves/configuração e hashes significativos preservados; isso não substitui backup. Os três apps e o cluster compartilhado 55438 ficaram em execução. O app antigo 3333 foi pausado durante regressões e restaurado. Os clusters próprios de teste 55437 e ensaio 55439 e o app de ensaio 3337 terminaram parados. Nenhum terminal precisa ficar aberto. Não foi executada migração/restauração nem criado backup com dados manuais. Os comandos start/stop/status acima continuam válidos, usando o major Node 24 (24.22.1 no executável atual).
