# Kamba Konecta — API

> Conectar pessoas, transformar comunidades.

API REST da plataforma de voluntariado **Kamba Konecta**. Gere as contas de voluntários e de organizações, as oportunidades de voluntariado e as candidaturas, e fornece os números da página inicial e do painel. É o backend do frontend Nuxt (`kamba-connect-app`).

| | |
| --- | --- |
| Framework | [NestJS 12](https://docs.nestjs.com) (TypeScript) |
| Base de dados | PostgreSQL 13 ou mais recente, via [TypeORM 1.1](https://typeorm.io) com migrações |
| Autenticação | `@nestjs/authentication`: access token JWT (15 min) + refresh token (30 dias) |
| Permissões | `@nestjs/authorization`: políticas por papel, e cada conta só vê o que é seu |
| Validação | [Zod](https://zod.dev), com mensagens em português |
| Documentação | OpenAPI (Swagger) em `/api/docs` |

## Índice

- [Requisitos](#requisitos)
- [Começar](#começar)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Scripts](#scripts)
- [Endpoints](#endpoints)
- [Exemplos de pedidos](#exemplos-de-pedidos)
- [Regras de negócio](#regras-de-negócio)
- [Decisões](#decisões)
- [Modelo de dados](#modelo-de-dados)
- [Ligar o frontend](#ligar-o-frontend)
- [Testes](#testes)
- [Estrutura](#estrutura)
- [Produção](#produção)
- [Próximos passos](#próximos-passos)

## Requisitos

- **Node.js** 20.19+ ou 22.12+ (testado com o 24). Os pacotes do Nest são só ESM, e este projecto CommonJS carrega-os com `require(esm)`.
- **PostgreSQL** 13 ou mais recente, com a extensão `unaccent`, que vem nos instaladores habituais (a migração inicial activa-a).

## Começar

No PowerShell, dentro de `kamba-connect-api`:

```powershell
npm install
Copy-Item .env.example .env                              # depois preencher DB_* e JWT_SECRET
psql -U postgres -c "CREATE DATABASE kamba_connect"      # ou criar a base no pgAdmin
npm run seed                                             # aplica as migrações e insere os dados de demonstração
npm run start:dev                                        # http://localhost:3001/api
```

Sem PostgreSQL instalado, um contentor Docker serve (e no `.env`: `DB_PORT=55432`, `DB_PASSWORD=kamba`):

```powershell
docker run -d --name kamba-connect-pg -e POSTGRES_PASSWORD=kamba -e POSTGRES_DB=kamba_connect -p 55432:5432 postgres:17-alpine
```

O `JWT_SECRET` precisa de pelo menos 32 bytes. Para gerar um:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

A API arranca na porta **3001** (o Nuxt usa a 3000) e aplica sozinha as migrações que faltarem. A documentação interactiva fica em <http://localhost:3001/api/docs>, onde se podem experimentar os pedidos com o botão **Authorize** e um access token.

### Contas de demonstração

O `npm run seed` cria duas contas com a palavra-passe `kamba2026`:

| Conta | Email | O que tem |
| --- | --- | --- |
| Voluntária (Ana Domingos) | `voluntario@example.com` | 1 participação concluída (6 h), 1 confirmada, 1 pendente |
| Organização (Mar Limpo Angola) | `organizacao@example.com` | 2 oportunidades (uma já decorreu), 50 candidaturas de 46 voluntários, 45 horas registadas |

Cria também as 8 organizações e 9 oportunidades que o frontend usava como mock, com datas a contar de hoje. Uma já decorreu, há 4 dias, para haver histórico e horas. As vagas ocupadas são as do mock (`spotsTaken`), preenchidas por candidaturas reais de 45 voluntários e da conta de demonstração. A *Campanha de rastreio de saúde em Viana* fica cheia, para se ver o caso "Vagas esgotadas". `GET /api/stats` dá então 46 voluntários, 8 organizações, 45 horas e 9 comunidades.

Correr a seed outra vez não faz nada se os dados já existirem. `npm run seed -- --reset` apaga contas, organizações, oportunidades e candidaturas (as causas ficam) e volta a inserir tudo.

## Variáveis de ambiente

Lidas do `.env` (ver [`.env.example`](.env.example)) e validadas no arranque: um valor em falta ou inválido impede a API de arrancar e diz qual é.

| Variável | Por omissão | Descrição |
| --- | --- | --- |
| `PORT` | `3001` | Porta HTTP |
| `DATABASE_URL` | — | `postgres://utilizador:senha@servidor:5432/base`. Se existir, substitui as `DB_*` |
| `DB_HOST` · `DB_PORT` | `localhost` · `5432` | Servidor PostgreSQL |
| `DB_USER` · `DB_PASSWORD` | `postgres` · vazio | Credenciais |
| `DB_NAME` | `kamba_connect` | Base de dados |
| `DB_SSL` | `false` | `true` para ligar com TLS (bases de dados na nuvem) |
| `DB_LOGGING` | `false` | `true` mostra cada query no terminal |
| `JWT_SECRET` | **obrigatório** | Segredo dos access tokens, com pelo menos 32 bytes |
| `JWT_ACCESS_TTL` · `JWT_REFRESH_TTL` | `15m` · `30d` | Validade dos tokens (`ms`, `s`, `m`, `h`, `d`, `w`) |
| `CORS_ORIGINS` | `http://localhost:3000` | Origens que podem chamar a API a partir do navegador, separadas por vírgulas |
| `THROTTLE_LIMIT` | `100` | Pedidos por minuto e por conta (ou por IP, sem sessão) |
| `TRUST_PROXY` | `0` | Número de proxies à frente da API (nginx, balanceador). **1 atrás do frontend Nuxt**, que encaminha os pedidos |

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run start:dev` | Arranca em desenvolvimento, a recompilar a cada alteração |
| `npm run build` · `npm run start:prod` | Compila para `dist/` · arranca a versão compilada |
| `npm run seed` | Migrações + dados de demonstração (`npm run seed -- --reset` para recomeçar) |
| `npm run migration:run` · `npm run migration:revert` | Aplica · desfaz a última migração |
| `npm run migration:generate -- src/database/migrations/Nome` | Gera uma migração com as diferenças entre as entidades e a base de dados |
| `npm test` | Testes unitários |
| `npm run test:e2e` | Testes e2e contra PostgreSQL (ver [Testes](#testes)) |
| `npm run lint` · `npm run format` | oxlint · Prettier |

## Endpoints

Todas as rotas têm o prefixo `/api`, menos `/health` e `/ready`. As rotas autenticadas pedem o cabeçalho `Authorization: Bearer <accessToken>`.

### Públicas

| Método e caminho | Descrição |
| --- | --- |
| `POST /api/auth/register` | Cria a conta: `{ name, email, password, role, acceptTerms: true }` → 201 com a sessão. Numa conta `organizacao`, `name` é o nome da organização, criada na mesma transacção, com as iniciais tiradas dele. 409 se o email já existir. |
| `POST /api/auth/login` | `{ email, password }` → 200 com a sessão. A mesma resposta 401 para email desconhecido e palavra-passe errada. |
| `POST /api/auth/refresh` | `{ refreshToken }` → 200 com `{ accessToken, expiresIn, refreshToken }`. Cada refresh token serve uma vez: reutilizá-lo termina a sessão inteira. |
| `POST /api/auth/logout` | `{ refreshToken }` → 204. Termina a sessão desse dispositivo: o refresh token e o access token dela deixam de valer logo. |
| `GET /api/opportunities` | Lista, por data. Filtros: `q`, `category`, `province`, `month`, `commitment`, `organization`, `available`, `upcoming`, `limit`, `offset` (ver abaixo). |
| `GET /api/opportunities/:id` | Detalhe. O id é o slug que aparece no URL do site. |
| `GET /api/facets` | Quantas oportunidades futuras há por província, causa e mês (barra de pesquisa "Onde · Quando · O quê" e mosaico da página inicial). |
| `GET /api/stats` | Números da plataforma: voluntários, organizações, horas e comunidades. |
| `GET /api/categories` · `GET /api/provinces` | As 6 causas e as 21 províncias de Angola. |
| `GET /health` · `GET /ready` | O processo responde · a base de dados responde (503 quando não). |

Filtros de `GET /api/opportunities`:

| Parâmetro | Exemplo | Efeito |
| --- | --- | --- |
| `q` | `rastreio saude` | Procura no título, resumo, organização, município e província, sem ligar a acentos nem a maiúsculas. Com várias palavras, cada uma tem de aparecer num desses campos (até 10 palavras) |
| `category` | `ambiente` | `educacao`, `saude`, `ambiente`, `inclusao`, `cultura` ou `comunidade` |
| `province` | `Huíla` | Uma das 21 províncias |
| `month` | `2026-12` | Oportunidades cuja data (de início, nas recorrentes) cai nesse mês (`AAAA-MM`) |
| `commitment` | `recorrente` | `pontual` ou `recorrente` |
| `organization` | `uuid` | Só as de uma organização |
| `available` | `true` | Só as que ainda têm vagas |
| `upcoming` | `false` | Por omissão só aparecem as futuras; `false` inclui as passadas |
| `limit` · `offset` | `6` · `0` | Paginação (até 100; 50 por omissão) |

Um parâmetro vazio (`?category=`) conta como ausente, como o frontend os envia.

### Qualquer conta

| Método e caminho | Descrição |
| --- | --- |
| `GET /api/auth/me` | A conta, com a organização que gere (contas `organizacao`). |
| `GET /api/me/stats` | Números do painel. Voluntário: `{ role: "voluntario", hours, hoursThisMonth, completed, active }`. Organização: `{ role: "organizacao", opportunities, volunteers, hours }`. |
| `GET /api/me/recommendations?limit=3` | Oportunidades futuras com vagas e sem candidatura da conta. Primeiro as das causas em que a conta já se candidatou (pendentes, confirmadas e concluídas). |

### Voluntário

| Método e caminho | Descrição |
| --- | --- |
| `POST /api/applications` | "Quero participar": `{ opportunityId, message? }` → 201. 409 com `Vagas esgotadas`, `Esta oportunidade já decorreu` ou `Já te candidataste a esta oportunidade`. |
| `GET /api/me/applications` | As candidaturas, cada uma com a oportunidade. Filtros: `status=pendente,confirmada` e `upcoming=true` (as "Próximas actividades" do painel). |
| `POST /api/applications/:id/cancel` | Cancela e liberta a vaga. Depois pode voltar a candidatar-se. |

### Organização

| Método e caminho | Descrição |
| --- | --- |
| `GET /api/me/opportunities` | As oportunidades da organização (passadas incluídas), cada uma com o número de candidaturas por estado. |
| `POST /api/opportunities` | Publica uma oportunidade. O id é gerado a partir do título; a data não pode ser anterior a hoje. |
| `PATCH /api/opportunities/:id` | Altera qualquer conjunto de campos. 409 ao reduzir as vagas abaixo das já ocupadas. |
| `DELETE /api/opportunities/:id` | 204. 409 enquanto houver voluntários inscritos. |
| `GET /api/opportunities/:id/applications` | As candidaturas recebidas, cada uma com o voluntário (nome e email). |
| `POST /api/applications/:id/confirm` | Confirma uma candidatura pendente. |
| `POST /api/applications/:id/reject` | Recusa uma candidatura pendente ou confirmada e liberta a vaga. |
| `POST /api/applications/:id/complete` | `{ hours }`: conclui uma participação confirmada e regista as horas. Numa acção pontual, só a partir do dia dela. |

### Permissões e erros

Todos os erros têm a mesma forma, `{ statusCode, message, error }`, com `message` em português:

| Código | Quando | `message` |
| --- | --- | --- |
| 400 | Corpo ou parâmetros inválidos | Uma lista, com o campo à frente de cada problema (exemplo abaixo) |
| 400 | Corpo que não é JSON | `O corpo do pedido não é JSON válido` |
| 401 | Sem token | `Precisas de iniciar sessão para fazer isto` |
| 401 | Token inválido, expirado ou de uma sessão terminada | `Sessão inválida ou expirada: inicia sessão outra vez`. O cliente usa então o refresh token. |
| 401 | Login falhado | `Email ou palavra-passe incorrectos` |
| 403 | O papel da conta não pode fazer a acção (um voluntário a publicar, uma organização a candidatar-se) | `A tua conta não tem permissão para fazer isto` |
| 404 | Oportunidade ou candidatura que não existe, que é de outra conta, ou com um id mal formado | `Oportunidade não encontrada` · `Candidatura não encontrada` |
| 404 | Rota que não existe | `Rota não encontrada` |
| 409 | Um estado que não o permite | O motivo: `Vagas esgotadas`, `Já te candidataste a esta oportunidade`, `Não é possível cancelar: a candidatura está cancelada`… |
| 413 | Corpo com mais de 100 KB | `O corpo do pedido é demasiado grande` |
| 429 | Demasiados pedidos, com o cabeçalho `Retry-After` | `Demasiados pedidos: tenta outra vez daqui a pouco` |
| 500 | Erro inesperado (fica no log; a resposta não tem detalhes) | `Erro interno do servidor` |

Nos erros de validação, `message` lista todos os problemas de uma vez:

```json
{
  "statusCode": 400,
  "message": [
    "title: Campo obrigatório",
    "date: A data não pode ser anterior a hoje",
    "spots: Demasiado pequeno: esperava que o número fosse >= 1"
  ],
  "error": "Bad Request"
}
```

O limite de pedidos: o login, o registo e o refresh partilham 10 pedidos por minuto e por IP. O resto da API aceita `THROTTLE_LIMIT` (100) por minuto: por conta nas rotas autenticadas, por IP nas públicas. `/health` e `/ready` não têm limite.

## Exemplos de pedidos

**Entrar** — `POST /api/auth/login`

```json
{ "email": "voluntario@example.com", "password": "kamba2026" }
```

```json
{
  "user": {
    "id": "3f6c1c1e-…",
    "name": "Ana Domingos",
    "email": "voluntario@example.com",
    "role": "voluntario",
    "organization": null,
    "createdAt": "2026-12-06T16:00:12.000Z"
  },
  "accessToken": "eyJhbGciOiJIUzI1NiIs…",
  "expiresIn": 900,
  "refreshToken": "q_QBSjsz8BCvcm8htkYP5Q…"
}
```

O `accessToken` vai no cabeçalho `Authorization: Bearer …` e dura 15 minutos (`expiresIn`, em segundos). Antes de expirar, ou depois de um 401, o cliente troca o `refreshToken` por um par novo em `POST /api/auth/refresh`.

**Uma oportunidade** — `GET /api/opportunities/limpeza-ilha-de-luanda`

```json
{
  "id": "limpeza-ilha-de-luanda",
  "title": "Limpeza da praia da Ilha de Luanda",
  "summary": "Junta-te a nós para recolher resíduos e sensibilizar os banhistas sobre a protecção do litoral.",
  "description": "Uma manhã de acção ambiental na Ilha de Luanda. …",
  "category": "ambiente",
  "organization": { "id": "e75c006a-…", "name": "Mar Limpo Angola", "initials": "ML" },
  "province": "Luanda",
  "municipality": "Ilha de Luanda",
  "date": "2026-12-12",
  "schedule": "07:30 – 11:30",
  "commitment": "pontual",
  "spots": 60,
  "spotsTaken": 41,
  "requirements": ["Maior de 14 anos (menores acompanhados)", "Roupa confortável e protector solar", "Disponibilidade para toda a manhã"]
}
```

É a forma `Opportunity` de `shared/types` do frontend, com o `id` da organização a mais.

**Candidatar-se** — `POST /api/applications` (com o token de um voluntário)

```json
{ "opportunityId": "torneio-futebol-huambo", "message": "Já fui árbitro em torneios da escola." }
```

```json
{
  "id": "9c45687a-…",
  "status": "pendente",
  "message": "Já fui árbitro em torneios da escola.",
  "hours": null,
  "createdAt": "2026-12-06T16:20:41.000Z",
  "updatedAt": "2026-12-06T16:20:41.000Z",
  "opportunity": { "id": "torneio-futebol-huambo", "spots": 20, "spotsTaken": 10, "…": "…" }
}
```

**Publicar** — `POST /api/opportunities` (com o token de uma organização)

```json
{
  "title": "Limpeza do mangal do Mussulo",
  "summary": "Recolha de plástico no mangal e registo das espécies encontradas.",
  "description": "Uma manhã de limpeza no mangal do Mussulo, com técnicos ambientais a explicar o ecossistema.",
  "category": "ambiente",
  "province": "Luanda",
  "municipality": "Belas",
  "date": "2027-01-10",
  "schedule": "08:00 – 12:00",
  "commitment": "pontual",
  "spots": 25,
  "requirements": ["Calçado fechado"]
}
```

A resposta é a oportunidade criada, com o id `limpeza-do-mangal-do-mussulo`. Se esse id já existir, recebe um sufixo (`limpeza-do-mangal-do-mussulo-3062dd`).

## Regras de negócio

- **Vagas.** `spotsTaken` conta as candidaturas pendentes, confirmadas e concluídas. Candidatar-se ocupa uma vaga com um `UPDATE … WHERE spots_taken < spots`, na mesma transacção que cria a candidatura. Com vários pedidos em simultâneo pela última vaga, só um a consegue; há um teste para isso.
- **Estados de uma candidatura.**

  ```
  pendente ──confirmar──> confirmada ──concluir (horas)──> concluida
     │                       │
     ├──cancelar (voluntário)┤──> cancelada   (liberta a vaga)
     └──recusar (organização)┴──> recusada    (liberta a vaga)
  ```

  Cada mudança só acontece a partir dos estados permitidos; de outro estado, a resposta é 409.
- **Uma candidatura activa por pessoa e oportunidade.** Depois de cancelar, a pessoa pode voltar a candidatar-se; depois de recusada, não.
- **Oportunidades futuras.** Uma acção pontual conta até ao próprio dia; uma recorrente conta sempre (a data é a do início). Só se candidata quem chega a tempo.
- **"Hoje" é o dia em Angola** (`Africa/Luanda`), tanto no código como nas queries.
- **Apagar uma oportunidade** só é possível sem voluntários inscritos. As candidaturas canceladas ou recusadas vão com ela.

## Decisões

Onde a especificação não dizia o que fazer, ficou a opção mais segura. Estas são as escolhas, para rever com o frontend:

| Tema | Decisão | Porquê |
| --- | --- | --- |
| Pesquisa com várias palavras | Cada palavra de `q` tem de aparecer num dos campos, não a frase inteira. `rastreio saude` encontra a *Campanha de rastreio de saúde em Viana*. | É o que se espera de uma caixa de pesquisa; a frase exacta raramente aparece tal e qual. |
| Ids mal formados no caminho | Um id de oportunidade que não pode ser um slug, ou de candidatura que não é UUID, dá 404, não 400. | Para quem chama, é um recurso que não existe; e não chega à base de dados. |
| Nome da organização | Tem de ter pelo menos uma letra (400 no registo). | As iniciais (1 a 3 letras, guardadas na base de dados) saem do nome. |
| Logout e reutilização de refresh token | Terminam também os access tokens dessa sessão, logo, e não só quando expiram (15 min). Cada access token leva o id da sessão (`sid`). | Uma sessão terminada não deve continuar a funcionar durante 15 minutos. |
| Limite das rotas de credenciais | Login, registo e refresh partilham um só contador de 10 por minuto e por IP. | Impede contornar o limite do login alternando entre as três rotas. |
| Limite das rotas públicas | Contam por IP, mesmo com sessão, porque não lêem o token. As autenticadas contam por conta. | Uma conta não esgota o limite de outra no mesmo IP (uma escola, um escritório). |
| Editar a data | Uma data nova não pode ser anterior a hoje; reenviar a data que já está guardada é aceite, mesmo que já tenha passado. | O formulário de edição envia todos os campos; uma acção que já decorreu deve poder corrigir a descrição. |
| Vagas e apagar | Reduzir as vagas abaixo das ocupadas e apagar com voluntários inscritos dão 409. As duas condições são verificadas no próprio `UPDATE`/`DELETE`. | Um pedido em simultâneo não consegue passar entre a verificação e a escrita. |
| Recomendações | A afinidade com uma causa conta as candidaturas pendentes, confirmadas e concluídas (não as canceladas nem as recusadas). | Uma candidatura activa já mostra interesse; uma cancelada não. |
| Mês (filtro e facetas) | Conta a data da oportunidade, que nas recorrentes é a de início. | É a única data que existe; o mosaico de meses e o filtro dão sempre os mesmos números. |
| Horas deste mês | `hoursThisMonth` soma as participações concluídas este mês (em Angola), pela data em que foram concluídas (`completed_at`). | As horas são registadas quando a organização conclui a participação. |
| Comunidades (`/api/stats`) | Pares distintos de província e município, sem ligar a maiúsculas nem a espaços. | "Viana" e "viana " são a mesma comunidade. |
| Email | Guardado sem espaços e em minúsculas; a base de dados recusa um email com maiúsculas. | Dois registos com o mesmo email em maiúsculas diferentes não criam duas contas, mesmo em simultâneo. |
| Campo em falta | `"campo: Campo obrigatório"`, em vez da mensagem genérica do Zod. | Mais claro para mostrar no formulário. |
| Migração inicial | O esquema inteiro está numa só migração, `InitialSchema1796572196007`, editada durante o desenvolvimento. | Ainda não havia bases de dados em produção. Uma base criada com uma versão anterior desta migração tem de ser recriada (`npm run migration:revert` e `npm run migration:run`, ou apagar a base). A partir de agora, cada mudança é uma migração nova. |
| Atrás de um proxy | `TRUST_PROXY` com o número de proxies que acrescentam `X-Forwarded-For` (1 para um nginx ou balanceador). | Sem isso, todos os clientes têm o IP do proxy e partilham o limite das rotas públicas e de credenciais. Se o Nuxt encaminhar `/api` sem enviar `X-Forwarded-For`, a API vê o IP do servidor Nuxt: configurar o proxy do Nuxt para o enviar. |

## Modelo de dados

```
+-----------+ 1     0..1 +---------------+ 1        * +---------------+ *        1 +------------+
|   users   |------------| organizations |------------| opportunities |------------| categories |
+-----------+  owner_id  +---------------+            +---------------+            +------------+
      | 1                                                     | 1
      |                                                       |
      | *                                                     | *
      +-------------------------- applications ---------------+
```

| Tabela | Colunas principais | Notas |
| --- | --- | --- |
| `users` | `id`, `name`, `email`, `password_hash`, `role`, `terms_accepted_at`, `created_at` | Email único e em minúsculas (a base de dados recusa maiúsculas). Palavra-passe com scrypt. `role`: `voluntario` ou `organizacao`. |
| `organizations` | `id`, `name`, `initials`, `owner_id`, `created_at` | `initials`: 1 a 3 letras maiúsculas. `owner_id` é a conta que a gere (no máximo uma organização por conta); nulo nas organizações sem conta. |
| `categories` | `slug`, `label`, `description`, `icon`, `position` | As 6 causas, criadas pela migração inicial. |
| `opportunities` | `id` (slug), `title`, `summary`, `description`, `category_slug`, `organization_id`, `province`, `municipality`, `date`, `schedule`, `commitment`, `spots`, `spots_taken`, `requirements` (`text[]`) | Restrição `0 ≤ spots_taken ≤ spots`. Apagar a organização apaga as oportunidades. |
| `applications` | `id`, `opportunity_id`, `user_id`, `status`, `message`, `hours`, `completed_at`, `created_at`, `updated_at` | Índice único em (`opportunity_id`, `user_id`) para as que não estão canceladas. Uma concluída tem `hours` (1 a 1000) e `completed_at`; as outras não têm nenhum dos dois. |
| `refresh_tokens` · `refresh_token_revoked_families` | | Sessões: o SHA-256 de cada refresh token (nunca o token) e as sessões terminadas, com o `sid` que invalida os access tokens delas. |

As regras que não podem falhar com pedidos em simultâneo estão na base de dados: a restrição das vagas, o índice único das candidaturas activas, o email único e as restrições `CHECK` das horas, das iniciais e do email.

Os identificadores são UUID, menos o das oportunidades (o slug dos URLs) e o das causas. As datas e horas são `timestamptz`; a data de uma oportunidade é `date`.

## Ligar o frontend

O frontend (`kamba-connect-app`) já usa esta API: os mocks foram apagados e o servidor do Nuxt encaminha `/api/**` para aqui, com os mesmos caminhos e as mesmas respostas. Os detalhes estão no README do frontend, em "Ligação à API". Em resumo:

- O navegador fala só com o Nuxt. Os tokens desta API ficam em cookies `httpOnly` geridos pelo servidor do Nuxt, que junta o `Authorization: Bearer …` a cada pedido e renova o access token com o refresh token. As renovações em simultâneo partilham um só pedido a `POST /api/auth/refresh`, para não activarem a RN-07.
- Como os pedidos chegam todos do servidor do Nuxt, ele envia o IP do visitante em `X-Forwarded-For`: **arrancar esta API com `TRUST_PROXY=1`**, ou todos os visitantes partilham o limite de 10 logins por minuto.
- `CORS_ORIGINS` só conta para chamadas directas do navegador; com o proxy do Nuxt, não há pedidos de outra origem.

Para correr os dois em desenvolvimento: esta API em `http://localhost:3001` (`npm run start:dev`), depois `npm run dev` no frontend (`http://localhost:3000`). O Nuxt lê o endereço da API de `NUXT_API_BASE`.

## Testes

```powershell
npm test                                                                    # unitários
$env:TEST_DATABASE_URL = "postgres://postgres:senha@localhost:5432/postgres"
npm run test:e2e                                                            # e2e
npm run test:e2e -- test/applications.e2e-spec.ts                           # um ficheiro
```

Os testes e2e correm contra um PostgreSQL real, sem mocks da base de dados. `TEST_DATABASE_URL` é obrigatório e aponta para uma base onde a conta possa criar outras (`CREATEDB`). Cada ficheiro cria uma base nova (`kamba_test_…`), aplica as migrações e apaga-a no fim: nenhum dado existente é tocado. Os ficheiros correm em paralelo.

| Ficheiro | O que verifica |
| --- | --- |
| `src/common/*.spec.ts` | Slugs, iniciais, escape de `LIKE`, o dia de hoje em Angola, os esquemas de validação, a tradução dos erros |
| `src/applications/policies.spec.ts` | Que papel pode fazer cada acção |
| `test/auth.e2e-spec.ts` | Registo, termos, login, refresh, logout, sessões terminadas, o formato dos erros, as sondas |
| `test/opportunities.e2e-spec.ts` | Publicar, editar, apagar, pesquisa e filtros, facetas, estatísticas da plataforma, recomendações |
| `test/applications.e2e-spec.ts` | Candidaturas, os pedidos em simultâneo pelas vagas, o ciclo de estados, o painel do voluntário e da organização |
| `test/rate-limit.e2e-spec.ts` | Os dois limites de pedidos e o `Retry-After` |
| `test/seed.e2e-spec.ts` | A seed: números do mock, contas de demonstração, repetir e `--reset` |
| `test/migrations.e2e-spec.ts` | As migrações numa base vazia, sem diferenças para as entidades, as restrições da base de dados, desfazer e voltar a correr |
| `test/refresh-token-store.e2e-spec.ts` | O contrato oficial do `@nestjs/authentication` para guardar refresh tokens, com pedidos concorrentes |

Cada critério de aceitação tem um teste com o código no nome (procurar `CA-05`, por exemplo):

| Critérios | Ficheiro |
| --- | --- |
| CA-01 a CA-04, CA-20 | `test/auth.e2e-spec.ts` |
| CA-05 a CA-10, CA-12, CA-15 | `test/applications.e2e-spec.ts` |
| CA-11 a CA-14, CA-16 a CA-19 | `test/opportunities.e2e-spec.ts` |

## Estrutura

```
src/
  main.ts                  arranque: porta e documentação Swagger
  app.module.ts            módulos, base de dados, autenticação e autorização
  app.setup.ts             prefixo /api, validação, erros, CORS (partilhado com os testes)
  rate-limit.module.ts     limite de pedidos
  config/env.ts            variáveis de ambiente, validadas com Zod
  database/
    database.options.ts    opções do TypeORM (app, CLI e seed)
    data-source.ts         DataSource da CLI de migrações
    migrations/            migrações, por ordem em index.ts
    seed.ts                dados de demonstração (npm run seed)
  auth/                    registo, login, JWT, refresh tokens no PostgreSQL
  users/  organizations/   contas e organizações
  catalog/                 causas, províncias e outros valores fixos do domínio
  opportunities/           listagem, facetas, publicação e gestão
  applications/            candidaturas e o ciclo de estados
  stats/                   números da plataforma e do painel
  health/                  /health e /ready
  common/                  datas, texto, esquemas, ids dos caminhos e o filtro de erros
test/                      testes e2e (support/: a app de teste e a base de dados de cada ficheiro)
```

Cada módulo junta o que é seu:

- a entidade (`*.entity.ts`);
- os esquemas de validação (`*.schemas.ts`);
- o serviço, com as regras e as queries;
- o controller, só com HTTP;
- a política de permissões (`*.policy.ts`), quando há permissões;
- os tipos de resposta (`*.response.ts`). A API nunca devolve entidades, por isso o hash da palavra-passe não sai da base de dados.

### Mudar o esquema da base de dados

1. Alterar a entidade.
2. `npm run migration:generate -- src/database/migrations/DescricaoDaMudanca` e rever o SQL gerado.
3. Acrescentar a classe gerada à lista em `src/database/migrations/index.ts`.
4. `npm run migration:run`, ou arrancar a API, que aplica as pendentes.

## Produção

- `NODE_ENV=production`, um `JWT_SECRET` próprio, guardado num gestor de segredos e não no repositório, e `DB_SSL=true` se a base de dados o exigir.
- Com várias instâncias, correr `npm run migration:run` como passo do deploy, antes de as arrancar.
- Atrás de um proxy ou balanceador, `TRUST_PROXY=1`. Sem isso, todos os clientes parecem vir do mesmo IP e partilham o limite de pedidos.
- `CORS_ORIGINS` com o domínio do frontend.
- `/health` para a sonda de vida e `/ready` para a de prontidão (falha quando a base de dados não responde).

## Próximos passos

- Recuperação de palavra-passe e confirmação de email (o `@nestjs/authentication` já os suporta; falta o envio de emails).
- Página pública de cada organização, com descrição, contactos e logótipo.
- Imagens das oportunidades.
- Notificar o voluntário quando a candidatura é confirmada ou recusada.
- Subir o mínimo da palavra-passe para 8 caracteres, aqui e no formulário do frontend.
