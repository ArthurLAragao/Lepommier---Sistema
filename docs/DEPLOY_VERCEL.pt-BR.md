# Publicar o Le Pommier no Vercel (computador + celular)

Este guia coloca o sistema na internet, com o banco de dados na nuvem, para que a loja use o mesmo
sistema no computador e no celular. As regras de negócio, permissões, auditoria e proteções de
acesso são as mesmas da instalação local.

## Como fica a arquitetura

| Parte         | Onde roda                                      | Observação                                                   |
| ------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| Telas (React) | CDN do Vercel (`apps/web/dist`)                | Arquivos estáticos, fonte da marca embutida, sem CDN externa |
| API (Fastify) | Uma Vercel Function (`api/index.js`)           | Mesmo código de `apps/api`, modo `hosted`                    |
| Banco         | PostgreSQL gerenciado (Neon, pelo Marketplace) | Conexão _pooled_ para o app, conexão direta para migrações   |
| Migrações     | Durante o build (`npm run vercel-build`)       | Apenas `prisma migrate deploy` (aditivas, nunca reset)       |

No modo hospedado:

- A API aceita apenas o endereço HTTPS configurado em `PUBLIC_ORIGIN` (Host e Origin exatos),
  continua exigindo o cabeçalho anti-CSRF e envia HSTS. O cookie de sessão é `Secure`,
  `HttpOnly` e `SameSite=Strict`.
- O IP do cliente vem do proxy do Vercel (limite de tentativas de login por origem continua valendo).
- O primeiro proprietário pode ser criado pela tela **Preparar o acesso da loja** de qualquer
  lugar, mas somente com a chave de instalação (`INSTALLATION_SECRET`, 43 caracteres aleatórios).
  Depois disso, essa etapa fecha para sempre.

## 1. Criar o projeto e o banco

1. Envie o repositório para o GitHub (privado) e importe no Vercel (**Add New → Project**).
   O `vercel.json` já define instalação, build, pasta de saída e a função da API.
2. No projeto do Vercel, abra **Storage → Create Database → Neon (Postgres)**, região
   **São Paulo (gru1)** ou a mais próxima disponível, e conecte ao projeto. O Vercel cria
   `DATABASE_URL` (pooled) e `DATABASE_URL_UNPOOLED` (direta) automaticamente.
3. Em **Settings → Functions**, escolha a região da função igual à do banco (ex.: `gru1`).

## 2. Variáveis de ambiente (Settings → Environment Variables, ambiente _Production_)

| Variável                | Valor                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `DATABASE_URL`          | Criada pela integração Neon (pooled)                                                    |
| `DATABASE_URL_UNPOOLED` | Criada pela integração Neon (direta, usada só nas migrações)                            |
| `PUBLIC_ORIGIN`         | Endereço final exato, ex.: `https://lepommier.vercel.app` (sem barra no fim)            |
| `INSTALLATION_SECRET`   | Gere uma vez no seu computador (abaixo). Remova depois de criar o primeiro proprietário |

Para gerar a chave sem exibi-la em lugar nenhum além do seu terminal:

```powershell
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" | Set-Clipboard
```

Cole no campo do Vercel e marque como **Sensitive**. Não envie a chave por mensagem.

> Se usar um domínio próprio depois (ex.: `gestao.lepommier.com.br`), troque `PUBLIC_ORIGIN` para
> ele e faça novo deploy. Endereços de _preview_ do Vercel são recusados de propósito.

## 3. Publicar

Faça o deploy (**Deployments → Redeploy** ou um push na branch principal). O build roda as
migrações no banco Neon e gera as telas e a API. Ao terminar, abra o endereço de `PUBLIC_ORIGIN`:

1. Tela **Preparar o acesso da loja**: informe nome, usuário, uma senha longa e a chave de
   instalação. Isso cria a conta da proprietária.
2. Entre com o usuário e a senha escolhidos.
3. Volte ao Vercel, **apague** `INSTALLATION_SECRET` e faça novo deploy (a etapa já fechou; isso só
   reduz o que fica guardado).
4. Em **Configurações**, crie as contas dos funcionários com o perfil adequado.

## 4. Cadastrar os clientes da planilha

A planilha original foi convertida para o modelo CSV do sistema em
`data/private/clientes-lepommier.csv` (a pasta `data/` não vai para o Git). Foram 71 clientes
válidos; as correções aplicadas estão em `data/private/clientes-correcoes.json` (e-mails com
domínio digitado errado e anos de nascimento com 2 dígitos). Confira essas correções antes.

No seu computador, copie a URL **direta** (`DATABASE_URL_UNPOOLED`) do painel do Neon/Vercel para
um arquivo privado fora do repositório, por exemplo `C:\LePommier-private\vercel.env`:

```text
DATABASE_URL=postgresql://...
```

Primeiro simule (nada é gravado):

```powershell
node --env-file=C:\LePommier-private\vercel.env --import tsx scripts/import-customers.ts data/private/clientes-lepommier.csv --owner USUARIO_DA_PROPRIETARIA
```

Se o resumo estiver certo, grave:

```powershell
node --env-file=C:\LePommier-private\vercel.env --import tsx scripts/import-customers.ts data/private/clientes-lepommier.csv --owner USUARIO_DA_PROPRIETARIA --apply
```

- Usa as mesmas validações da importação pela tela (telefone com DDD, e-mail, CPF com dígitos
  verificadores, nascimento completo).
- Tudo em uma única transação: ou entram todos os válidos, ou nenhum.
- Cada cliente criado gera evento de auditoria em nome da proprietária.
- Rodar de novo não duplica: quem já existe (mesmo CPF, telefone, e-mail ou nome) é mantido sem
  alteração e aparece no relatório.
- A saída mostra só números de linha e contagens, nunca nomes, telefones ou documentos.

## 4b. Cadastrar o catálogo de produtos

O catálogo dos cardápios (Geral, Salgados e Congelados) fica em
`data/private/catalogo-le-pommier.csv`. O script cria uma categoria numerada para cada seção do
cardápio (`01 · Tortas de frutas` … `15 · Congelados`). Cada tamanho vira um produto próprio,
porque tem preço próprio. O código tem 4 dígitos: categoria + posição (`0105` = Torta de maçã
Média, `1531` = Vatapá congelado 1000 g). Assim, ordenar por código segue a ordem do cardápio.

```powershell
npm run catalog:import -- data/private/catalogo-le-pommier.csv --owner USUARIO_DA_PROPRIETARIA
npm run catalog:import -- data/private/catalogo-le-pommier.csv --owner USUARIO_DA_PROPRIETARIA --apply
```

(Com `DATABASE_URL` apontando para o banco certo, como na importação de clientes.)

- Valida tudo com as mesmas regras da tela **Produtos** antes de gravar. Tudo é gravado em uma
  única transação, com eventos de auditoria em nome da proprietária.
- Rodar de novo não duplica: categorias com o mesmo nome são reaproveitadas e códigos que já
  existem ficam sem alteração.
- Bebidas entram como "Comprado pronto"; o resto como "Produzido". Congelados recebem
  "Manter congelado." em conservação. Os sabores e o "por quilo" vão na descrição.
- O estoque não é criado pelo script: as quantidades iniciais entram pela tela **Estoque**.

## 5. No celular da sua avó

1. Abra o endereço no Chrome (Android) ou Safari (iPhone) e entre com o usuário dela.
2. Android: menu **⋮ → Adicionar à tela inicial**. iPhone: **Compartilhar → Adicionar à Tela de
   Início**. Aparece o ícone da maçã “Le Pommier”, abrindo em tela cheia.
3. No celular, a barra inferior tem **Início, Vendas, Pedidos, Clientes e Mais** (menu completo).

## Cuidados e limites

- **Backup:** o Neon guarda histórico para restauração a um ponto no tempo (o período depende do
  plano). Os scripts de backup locais (`npm run backup`) continuam valendo apontando para a URL
  direta, se quiser cópias próprias.
- **Importação CSV pela tela:** a prévia fica na memória da função por 15 minutos. Em hospedagem
  serverless, a confirmação pode cair em outra instância; se aparecer “revisão não encontrada”,
  gere a prévia de novo, ou use o script acima para cargas grandes.
- **Sessão:** uma sessão ativa por conta, válida por até 12 horas; entrar no celular encerra a
  sessão do computador da mesma conta. Para usar os dois ao mesmo tempo, crie contas separadas.
- O sistema continua funcionando localmente (`npm run dev` / `npm start`) exatamente como antes.
