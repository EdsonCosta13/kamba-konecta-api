# Kamba Konecta — API

> Conectar pessoas, transformar comunidades.

API REST da plataforma de voluntariado **Kamba Konecta**, para Angola. Liga **voluntários** a **organizações** que precisam de ajuda em acções concretas: limpezas de praias, explicações escolares, campanhas de saúde, apoio a idosos. Gere as contas, as oportunidades de voluntariado e as candidaturas, e fornece os números da página inicial e do painel.

É o backend do frontend Nuxt [`kamba-connect-app`](../kamba-connect-app). As regras de negócio que implementa (`RN-xx`) e os critérios de aceitação (`CA-xx`) estão em [`kamba-connect-app/docs/REGRAS-DE-NEGOCIO.md`](../kamba-connect-app/docs/REGRAS-DE-NEGOCIO.md).

| | |
| --- | --- |
| Framework | [NestJS 12](https://docs.nestjs.com) (TypeScript `strict`) |
| Base de dados | PostgreSQL 13 ou mais recente, via [TypeORM 1.1](https://typeorm.io), só com migrações |
| Autenticação | `@nestjs/authentication`: access token JWT (15 min) e refresh token opaco de uso único (30 dias) |
| Permissões | `@nestjs/authorization`: políticas por papel; cada conta só vê o que é seu |
| Validação | [Zod](https://zod.dev), com mensagens em português |
| Documentação interactiva | OpenAPI (Swagger) em `/api/docs` |

## Índice

- [Requisitos](#requisitos)
- [Começar](#começar)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Scripts](#scripts)
- [Convenções da API](#convenções-da-api)
- [Documentação OpenAPI (Swagger)](#documentação-openapi-swagger)
- [Autenticação e sessão](#autenticação-e-sessão)
- [Rotas](#rotas)
- [Tipos das respostas](#tipos-das-respostas)
- [Erros](#erros)
- [Exemplos de pedidos](#exemplos-de-pedidos)
- [Regras de negócio](#regras-de-negócio)
- [Decisões](#decisões)
- [Modelo de dados](#modelo-de-dados)
- [Ligar um frontend](#ligar-um-frontend)
- [Prompt para integrar o frontend](#prompt-para-integrar-o-frontend)
- [Testes](#testes)
- [Estrutura do código](#estrutura-do-código)
- [Produção](#produção)
- [Resolução de problemas](#resolução-de-problemas)
- [Próximos passos](#próximos-passos)

## Requisitos

- **Node.js** 20.19+ ou 22.12+ (testado com o 24). Os pacotes do Nest são só ESM, e este projecto CommonJS carrega-os com `require(esm)`.
- **PostgreSQL** 13 ou mais recente, com a extensão `unaccent` (vem nos instaladores habituais e na imagem Docker oficial; a migração inicial activa-a). Em alternativa, Docker.

## Começar

No PowerShell, dentro de `kamba-connect-api`:

```powershell
npm install
Copy-Item .env.example .env                              # depois preencher DB_* e JWT_SECRET
psql -U postgres -c "CREATE DATABASE kamba_connect"      # ou criar a base no pgAdmin
npm run seed                                             # aplica as migrações e insere os dados de demonstração
npm run start:dev                                        # http://localhost:3001/api
```

Sem PostgreSQL instalado, um contentor Docker serve. No `.env`, `DB_PORT=55432` e `DB_PASSWORD=kamba`:

```powershell
docker run -d --name kamba-connect-pg -e POSTGRES_PASSWORD=kamba -e POSTGRES_DB=kamba_connect -p 55432:5432 postgres:17-alpine
docker start kamba-connect-pg                            # nas vezes seguintes
```

O `JWT_SECRET` precisa de pelo menos 32 bytes. Para gerar um:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

A API arranca na porta **3001** (o Nuxt usa a 3000) e aplica sozinha as migrações que faltarem. A documentação interactiva fica em <http://localhost:3001/api/docs> (ver [Documentação OpenAPI](#documentação-openapi-swagger)).

### Contas de demonstração

O `npm run seed` cria duas contas com a palavra-passe `kamba2026`:

| Conta | Email | O que tem |
| --- | --- | --- |
| Voluntária (Ana Domingos) | `voluntario@example.com` | 1 participação concluída (6 h), 1 candidatura confirmada, 1 pendente |
| Organização (Mar Limpo Angola) | `organizacao@example.com` | 2 oportunidades (uma já decorreu), 50 candidaturas de 46 voluntários, 45 horas registadas |

Cria também as 8 organizações e as 9 oportunidades que o frontend usava como mock, com datas a contar do dia em que corre. Uma já decorreu, há 4 dias, para haver histórico e horas. As vagas ocupadas são as do mock, preenchidas por candidaturas reais de 45 voluntários e da conta de demonstração. A *Campanha de rastreio de saúde em Viana* fica cheia (25 de 25), para se ver o caso "Vagas esgotadas". `GET /api/stats` dá então 46 voluntários, 8 organizações, 45 horas e 9 comunidades.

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
| `DB_LOGGING` | `false` | `true` mostra cada query no terminal (sem os parâmetros) |
| `JWT_SECRET` | **obrigatório** | Segredo dos access tokens (HS256), com pelo menos 32 bytes |
| `JWT_ACCESS_TTL` · `JWT_REFRESH_TTL` | `15m` · `30d` | Validade dos tokens (`ms`, `s`, `m`, `h`, `d`, `w`) |
| `CORS_ORIGINS` | `http://localhost:3000` | Origens que podem chamar a API a partir do navegador, separadas por vírgulas |
| `THROTTLE_LIMIT` | `100` | Pedidos por minuto e por conta (ou por IP, nas rotas públicas) |
| `TRUST_PROXY` | `0` | Número de proxies à frente da API que acrescentam `X-Forwarded-For`. **`1` atrás do frontend Nuxt**, que encaminha os pedidos |

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run start:dev` | Arranca em desenvolvimento, a recompilar a cada alteração |
| `npm run build` · `npm run start:prod` | Compila para `dist/` · arranca a versão compilada |
| `npm run seed` | Migrações e dados de demonstração (`npm run seed -- --reset` para recomeçar) |
| `npm run migration:run` · `npm run migration:revert` | Aplica · desfaz a última migração |
| `npm run migration:generate -- src/database/migrations/Nome` | Gera uma migração com as diferenças entre as entidades e a base de dados |
| `npm test` | Testes unitários |
| `npm run test:e2e` | Testes e2e contra PostgreSQL (ver [Testes](#testes)) |
| `npm run lint` · `npm run format` | oxlint · Prettier |

## Convenções da API

- **Prefixo `/api`** em todas as rotas, menos as sondas `GET /health` (o processo responde: `{ "status": "ok" }`) e `GET /ready` (a base de dados responde; 503 quando não).
- **JSON em `camelCase`**, em UTF-8. Os textos para o utilizador vêm em português de Angola.
- **Sessão:** as rotas autenticadas pedem o cabeçalho `Authorization: Bearer <accessToken>`.
- **Datas:** as datas das oportunidades viajam como `AAAA-MM-DD`, sem hora nem fuso. Os instantes (`createdAt`, `updatedAt`) viajam em ISO 8601 UTC (`2026-12-07T20:21:14.344Z`). "Hoje" é sempre o dia em Angola (`Africa/Luanda`, UTC+1).
- **Identificadores:** UUID, gerados pela base de dados, para contas, organizações, oportunidades e candidaturas. O `id` de uma oportunidade é também o dos URLs do site (`/oportunidades/3f6c1b2e-8d4a-4c7e-9b1f-2a5d6e7f8a90`). As causas identificam-se pelo `slug`.
- **Query vazia = ausente:** `?category=&province=` é igual a não enviar nada, porque os formulários enviam os campos vazios.
- **Paginação** (só em `GET /api/opportunities`): `limit` (1 a 100, 50 por omissão) e `offset`.
- **Corpo:** até 100 KB. Acima disso, 413.
- **Limite de pedidos:** cada resposta traz `X-RateLimit-Limit`, `X-RateLimit-Remaining` e `X-RateLimit-Reset`. Acima do limite, 429 com `Retry-After` (segundos).

| Rotas | Limite |
| --- | --- |
| `POST /api/auth/login`, `/register` e `/refresh` | 10 por minuto e por IP, **somados** (um contador para as três) |
| Rotas com sessão | `THROTTLE_LIMIT` (100) por minuto e por conta |
| Rotas públicas | `THROTTLE_LIMIT` (100) por minuto e por IP |
| `/health`, `/ready` | Sem limite |

## Documentação OpenAPI (Swagger)

| Endereço | O que é |
| --- | --- |
| <http://localhost:3001/api/docs> | Swagger UI: cada rota, com os parâmetros, o corpo, as respostas e os erros possíveis, e um botão **Try it out** para a chamar |
| <http://localhost:3001/api/docs-json> | O mesmo documento em JSON (OpenAPI 3.0), para gerar clientes ou importar no Postman e no Insomnia |

O documento descreve, para cada rota:

- um resumo e o que a rota faz, com as regras de negócio (`RN-xx`) que aplica;
- os parâmetros de query e de caminho, com descrição e exemplo;
- o esquema do corpo, com os limites de cada campo e um exemplo pronto a enviar;
- o esquema da resposta de sucesso, com nome (`Opportunity`, `Session`, `MyApplication`…), descrição e exemplo de cada campo;
- cada erro que a rota pode dar (400, 401, 403, 404, 409, 429), com as mensagens reais como exemplos e os cabeçalhos `WWW-Authenticate` e `Retry-After`;
- um cadeado nas rotas que precisam de sessão.

**Experimentar com sessão:**

1. Em `POST /api/auth/login`, carregar em **Try it out** e **Execute**. O exemplo já traz a conta de demonstração `voluntario@example.com` com a palavra-passe `kamba2026`. Para a organização, trocar o email por `organizacao@example.com`.
2. Copiar o `accessToken` da resposta.
3. Carregar em **Authorize** (em cima, à direita), colar o token e confirmar. O token fica guardado no navegador mesmo que a página seja recarregada, e dura 15 minutos.

**Gerar os tipos de um cliente** a partir do documento, por exemplo com [openapi-typescript](https://openapi-ts.dev):

```powershell
npx openapi-typescript http://localhost:3001/api/docs-json -o kamba-api.d.ts
```

A documentação sai do código: os corpos e as queries dos esquemas Zod de validação, as respostas dos esquemas Zod em `*.response.ts`. Um teste e2e (`test/openapi.e2e-spec.ts`) chama cada rota e confirma que cada resposta real segue o esquema documentado para esse código, e que cada erro é igual a um dos exemplos. Ver [Documentar uma rota nova](#documentar-uma-rota-nova).

## Autenticação e sessão

O registo e o login devolvem uma **sessão**: a conta e dois tokens.

```json
{
  "user": { "id": "…", "name": "Ana Domingos", "email": "voluntario@example.com", "role": "voluntario", "organization": null, "createdAt": "…" },
  "accessToken": "eyJhbGciOiJIUzI1NiIs…",
  "expiresIn": 900,
  "refreshToken": "q_QBSjsz8BCvcm8htkYP5Q…"
}
```

| Token | Formato | Validade | Uso |
| --- | --- | --- | --- |
| `accessToken` | JWT HS256 (`iss: kamba-connect-api`, `aud: kamba-connect`, `sub`: id da conta, `sid`: id da sessão) | 15 min (`expiresIn`, em segundos) | Cabeçalho `Authorization: Bearer …` em cada pedido |
| `refreshToken` | Texto opaco | 30 dias | Só em `POST /api/auth/refresh` e `POST /api/auth/logout` |

O ciclo de vida:

1. **Renovar.** Antes de o access token expirar, ou depois de um 401, o cliente troca o refresh token em `POST /api/auth/refresh` e recebe um par **novo**: `{ accessToken, expiresIn, refreshToken }`. O refresh token antigo deixa de servir.
2. **Uso único (RN-06, RN-07).** Se um refresh token já trocado voltar a aparecer, a API conclui que foi copiado: termina a **sessão inteira**. O refresh token mais recente dessa sessão e todos os access tokens dela (pelo `sid`) deixam de valer logo, e a pessoa tem de entrar outra vez. **Um cliente nunca pode enviar o mesmo refresh token duas vezes**, nem em dois pedidos simultâneos: as renovações têm de ser serializadas ou partilhadas.
3. **Terminar sessão (RN-08).** `POST /api/auth/logout` com o refresh token termina a sessão desse dispositivo, incluindo os access tokens dela. Responde sempre 204, mesmo com um token desconhecido.
4. **A conta lê-se da base de dados em cada pedido (RN-09).** O papel e a organização não vêm do token: o cliente deve usar `GET /api/auth/me`, e não decifrar o JWT.

Os 401 trazem o cabeçalho `WWW-Authenticate`:

| Caso | `WWW-Authenticate` | `message` |
| --- | --- | --- |
| Sem token | `Bearer realm="api"` | `Precisas de iniciar sessão para fazer isto` |
| Token inválido, expirado ou de uma sessão terminada | `Bearer realm="api", error="invalid_token", …` | `Sessão inválida ou expirada: inicia sessão outra vez` |
| Email ou palavra-passe errados (login) | — | `Email ou palavra-passe incorrectos` |

Num navegador, os tokens não devem ficar acessíveis ao JavaScript (`localStorage`, cookies sem `httpOnly`). O frontend Nuxt guarda-os em cookies `httpOnly` no servidor dele (ver [Ligar um frontend](#ligar-um-frontend)).

## Rotas

**Quem:** *público* não precisa de sessão; *sessão* é qualquer conta; *voluntário* e *organização* exigem esse papel (o outro recebe 403). Um recurso de outra conta responde **404**, como se não existisse (RN-26).

### Contas e sessão

| Método e caminho | Quem | Pedido | Resposta | Erros |
| --- | --- | --- | --- | --- |
| `POST /api/auth/register` | público | `{ name, email, password, role, acceptTerms: true }` | 201 `Session` | 400 dados inválidos · 409 `Já existe uma conta com este email` · 429 |
| `POST /api/auth/login` | público | `{ email, password }` | 200 `Session` | 400 · 401 `Email ou palavra-passe incorrectos` · 429 |
| `POST /api/auth/refresh` | público | `{ refreshToken }` | 200 `{ accessToken, expiresIn, refreshToken }` | 400 · 401 token expirado, desconhecido ou reutilizado · 429 |
| `POST /api/auth/logout` | público | `{ refreshToken }` | 204 | 400 |
| `GET /api/auth/me` | sessão | — | 200 `User` | 401 |

No registo, `name` tem 2 a 120 caracteres; numa conta `organizacao`, é o nome da organização, criada na mesma transacção, com as iniciais tiradas dele (tem de ter pelo menos uma letra). `email` é guardado em minúsculas. `password` tem 6 a 200 caracteres no registo; no login não há mínimo (RN-10). `role` é `voluntario` ou `organizacao` e não muda.

### Catálogo e números públicos

| Método e caminho | Quem | Pedido | Resposta |
| --- | --- | --- | --- |
| `GET /api/categories` | público | — | 200 `Category[]`: as 6 causas, pela ordem de apresentação |
| `GET /api/provinces` | público | — | 200 `string[]`: as 21 províncias |
| `GET /api/stats` | público | — | 200 `PlatformStats` |
| `GET /api/facets` | público | — | 200 `OpportunityFacets`: oportunidades futuras por província (as 21), causa (as 6) e mês |

### Oportunidades

| Método e caminho | Quem | Pedido | Resposta | Erros |
| --- | --- | --- | --- | --- |
| `GET /api/opportunities` | público | query (abaixo) | 200 `Opportunity[]`, por data | 400 com o parâmetro na mensagem |
| `GET /api/opportunities/:id` | público | — | 200 `Opportunity` (também as passadas) | 404 |
| `GET /api/me/recommendations` | sessão | `?limit=` (1 a 20; 3 por omissão) | 200 `Opportunity[]` | 400 · 401 |
| `GET /api/me/opportunities` | organização | — | 200 `ManagedOpportunity[]`, todas (passadas incluídas), da data mais distante para a mais próxima | 401 · 403 |
| `POST /api/opportunities` | organização | `OpportunityInput` | 201 `Opportunity` | 400 · 401 · 403 |
| `PATCH /api/opportunities/:id` | organização dona | qualquer subconjunto de `OpportunityInput` (pelo menos um campo) | 200 `Opportunity` | 400 · 401 · 403 · 404 · 409 vagas abaixo das ocupadas |
| `DELETE /api/opportunities/:id` | organização dona | — | 204 | 401 · 403 · 404 · 409 com voluntários inscritos |

Filtros de `GET /api/opportunities` (combinam-se com E lógico):

| Parâmetro | Exemplo | Efeito |
| --- | --- | --- |
| `q` | `rastreio saude` | Procura no título, resumo, organização, município e província, sem ligar a acentos nem a maiúsculas. Cada palavra (até 10) tem de aparecer num desses campos. `%` e `_` contam como texto |
| `category` | `ambiente` | `educacao`, `saude`, `ambiente`, `inclusao`, `cultura` ou `comunidade` |
| `province` | `Huíla` | Uma das 21 províncias, escrita exactamente como em `/api/provinces` |
| `month` | `2026-12` | Data (de início, nas recorrentes) nesse mês, `AAAA-MM` |
| `commitment` | `recorrente` | `pontual` ou `recorrente` |
| `organization` | `uuid` | Só as de uma organização |
| `available` | `true` | Só as que ainda têm vagas |
| `upcoming` | `false` | Por omissão (`true`) só as futuras: recorrentes, ou pontuais de hoje em diante. `false` inclui as passadas |
| `limit` · `offset` | `6` · `0` | Paginação (até 100; 50 por omissão) |

Ao publicar, o `id` é um UUID gerado pela base de dados. O `id` nunca muda, nem quando o título muda. A data não pode ser anterior a hoje; ao editar, a data que já estava guardada pode ser reenviada mesmo que tenha passado. `id`, `organization` e `spotsTaken` nunca vêm do cliente.

### Candidaturas

| Método e caminho | Quem | Pedido | Resposta | Erros |
| --- | --- | --- | --- | --- |
| `POST /api/applications` | voluntário | `{ opportunityId, message? }` (`opportunityId` é um UUID; mensagem até 500 caracteres) | 201 `MyApplication`, `pendente` | 400 (também um `opportunityId` que não é UUID) · 401 · 403 · 404 oportunidade · 409 `Vagas esgotadas` · `Esta oportunidade já decorreu` · `Já te candidataste a esta oportunidade` |
| `GET /api/me/applications` | voluntário | `?status=pendente,confirmada` (um ou mais, por vírgulas) `&upcoming=true` | 200 `MyApplication[]`, pela data da oportunidade | 400 · 401 · 403 |
| `POST /api/applications/:id/cancel` | o voluntário dela | — | 200 `MyApplication` | 401 · 403 · 404 · 409 `Não é possível cancelar: a candidatura está …` |
| `GET /api/opportunities/:id/applications` | organização dona | — | 200 `ReceivedApplication[]`, por ordem de chegada | 401 · 403 · 404 |
| `POST /api/applications/:id/confirm` | organização dona | — | 200 `ReceivedApplication` | 401 · 403 · 404 · 409 |
| `POST /api/applications/:id/reject` | organização dona | — | 200 `ReceivedApplication` | 401 · 403 · 404 · 409 |
| `POST /api/applications/:id/complete` | organização dona | `{ hours }` (inteiro de 1 a 1000) | 200 `ReceivedApplication` | 400 · 401 · 403 · 404 · 409 estado, ou `Só podes concluir a participação a partir do dia da actividade` |

As "Próximas actividades" do painel do voluntário são `GET /api/me/applications?status=pendente,confirmada&upcoming=true`.

### Painel

| Método e caminho | Quem | Resposta |
| --- | --- | --- |
| `GET /api/me/stats` | sessão | 200 `VolunteerStats` ou `OrganizationStats`, conforme o papel (o campo `role` distingue-os) |

## Tipos das respostas

Prontos a copiar para o cliente (são os de `kamba-connect-app/shared/types/index.ts`). Os mesmos tipos estão em `/api/docs`, na secção **Schemas**, e podem ser gerados a partir de `/api/docs-json` (ver [Documentação OpenAPI](#documentação-openapi-swagger)).

```ts
export type CategorySlug = 'educacao' | 'saude' | 'ambiente' | 'inclusao' | 'cultura' | 'comunidade'
export type Commitment = 'pontual' | 'recorrente'
export type UserRole = 'voluntario' | 'organizacao'
export type ApplicationStatus = 'pendente' | 'confirmada' | 'recusada' | 'cancelada' | 'concluida'

export interface Category { slug: CategorySlug; label: string; description: string; icon: string }
export interface Organization { id: string; name: string; initials: string }

export interface Opportunity {
  id: string                 // UUID: "3f6c1b2e-8d4a-4c7e-9b1f-2a5d6e7f8a90"
  title: string              // 5 a 140
  summary: string            // 10 a 280, aparece nos cartões
  description: string        // 20 a 5000
  category: CategorySlug
  organization: Organization
  province: string           // uma das 21
  municipality: string       // 2 a 80
  date: string               // AAAA-MM-DD; nas recorrentes, o primeiro dia
  schedule: string           // 3 a 120: "07:30 – 11:30", "09:00 – 12:00 · aos sábados"
  commitment: Commitment
  spots: number              // 1 a 10 000
  spotsTaken: number         // calculado pela API: pendentes + confirmadas + concluídas
  requirements: string[]     // 0 a 10, cada um com 2 a 160
}

/** O corpo de POST /api/opportunities; no PATCH, qualquer subconjunto. */
export type OpportunityInput = Omit<Opportunity, 'id' | 'organization' | 'spotsTaken'>

/** Uma oportunidade em GET /api/me/opportunities. */
export interface ManagedOpportunity extends Opportunity {
  applications: Record<ApplicationStatus, number>
}

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
  organization: Organization | null  // a que a conta gere (contas organizacao)
  createdAt: string                  // ISO 8601 UTC
}

export interface Session {
  user: User
  accessToken: string
  expiresIn: number   // segundos
  refreshToken: string
}

interface ApplicationBase {
  id: string
  status: ApplicationStatus
  message: string | null
  hours: number | null   // só nas concluídas
  createdAt: string
  updatedAt: string
}
/** Nas rotas do voluntário. */
export interface MyApplication extends ApplicationBase { opportunity: Opportunity }
/** Nas rotas da organização (RN-43: nome, email e mensagem do voluntário). */
export interface ReceivedApplication extends ApplicationBase {
  volunteer: { id: string; name: string; email: string }
}

export interface OpportunityFacets {
  total: number
  provinces: Record<string, number>            // as 21, com zero onde não há
  categories: Record<CategorySlug, number>     // as 6
  months: { value: string; count: number }[]   // só os meses com oportunidades, por ordem; value: AAAA-MM
}

export interface PlatformStats { volunteers: number; organizations: number; hours: number; communities: number }

export interface VolunteerStats {
  role: 'voluntario'
  hours: number           // horas de voluntariado, no total
  hoursThisMonth: number  // as do mês corrente em Angola: o "+6 este mês"
  completed: number       // participações concluídas
  active: number          // candidaturas pendentes e confirmadas
}
export interface OrganizationStats {
  role: 'organizacao'
  opportunities: number   // publicadas, passadas incluídas
  volunteers: number      // pessoas distintas com candidatura pendente, confirmada ou concluída
  hours: number           // horas doadas nas suas oportunidades
}

export interface ApiError {
  statusCode: number
  message: string | string[]   // lista "campo: problema" nos erros de validação
  error: string                // "Bad Request", "Conflict"…
}
```

## Erros

Todos os erros têm a mesma forma, `{ statusCode, message, error }`, com `message` em português. Os cabeçalhos `WWW-Authenticate` (401) e `Retry-After` (429) mantêm-se.

| Código | Quando | `message` |
| --- | --- | --- |
| 400 | Corpo ou parâmetros inválidos | Uma **lista**, com o campo à frente de cada problema (exemplo abaixo) |
| 400 | Corpo que não é JSON | `O corpo do pedido não é JSON válido` |
| 401 | Sem token · token inválido ou de uma sessão terminada · login falhado | Ver [Autenticação e sessão](#autenticação-e-sessão) |
| 403 | O papel da conta não pode fazer a acção (um voluntário a publicar, uma organização a candidatar-se) | `A tua conta não tem permissão para fazer isto` |
| 404 | Oportunidade ou candidatura que não existe, que é de outra conta, ou com um id mal formado | `Oportunidade não encontrada` · `Candidatura não encontrada` |
| 404 | Rota que não existe | `Rota não encontrada` |
| 409 | O estado não o permite | O motivo: `Vagas esgotadas`, `Já te candidataste a esta oportunidade`, `Não é possível cancelar: a candidatura está cancelada`… |
| 413 | Corpo com mais de 100 KB | `O corpo do pedido é demasiado grande` |
| 429 | Demasiados pedidos (com `Retry-After`) | `Demasiados pedidos: tenta outra vez daqui a pouco` |
| 500 | Erro inesperado (fica no log; a resposta não tem detalhes) | `Erro interno do servidor` |

Nos erros de validação, `message` lista todos os problemas de uma vez. O nome do campo vem à frente, para o cliente mostrar cada erro junto do campo certo (num campo de uma lista, `requirements.0: …`):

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

## Exemplos de pedidos

**Entrar** — `POST /api/auth/login`

```json
{ "email": "voluntario@example.com", "password": "kamba2026" }
```

A resposta é a `Session` de [Autenticação e sessão](#autenticação-e-sessão).

**Uma oportunidade** — `GET /api/opportunities/3f6c1b2e-8d4a-4c7e-9b1f-2a5d6e7f8a90`

```json
{
  "id": "3f6c1b2e-8d4a-4c7e-9b1f-2a5d6e7f8a90",
  "title": "Limpeza da praia da Ilha de Luanda",
  "summary": "Junta-te a nós para recolher resíduos e sensibilizar os banhistas sobre a protecção do litoral.",
  "description": "Uma manhã de acção ambiental na Ilha de Luanda. …",
  "category": "ambiente",
  "organization": { "id": "e75c006a-…", "name": "Mar Limpo Angola", "initials": "ML" },
  "province": "Luanda",
  "municipality": "Ilha de Luanda",
  "date": "2026-12-13",
  "schedule": "07:30 – 11:30",
  "commitment": "pontual",
  "spots": 60,
  "spotsTaken": 41,
  "requirements": ["Maior de 14 anos (menores acompanhados)", "Roupa confortável e protector solar", "Disponibilidade para toda a manhã"]
}
```

**Candidatar-se** — `POST /api/applications` (com o token de um voluntário)

```json
{ "opportunityId": "7b1e4d2a-5c3f-4a9e-8d6b-1f2a3c4d5e6f", "message": "Já fui árbitro em torneios da escola." }
```

```json
{
  "id": "9c45687a-…",
  "status": "pendente",
  "message": "Já fui árbitro em torneios da escola.",
  "hours": null,
  "createdAt": "2026-12-06T16:20:41.000Z",
  "updatedAt": "2026-12-06T16:20:41.000Z",
  "opportunity": { "id": "7b1e4d2a-5c3f-4a9e-8d6b-1f2a3c4d5e6f", "spots": 20, "spotsTaken": 10, "…": "…" }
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

A resposta (201) é a oportunidade criada, com o id `limpeza-do-mangal-do-mussulo`.

**Concluir uma participação** — `POST /api/applications/9c45687a-…/complete` (com o token da organização dona)

```json
{ "hours": 4 }
```

**Com curl** (Git Bash):

```bash
TOKEN=$(curl -s -X POST http://localhost:3001/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"voluntario@example.com","password":"kamba2026"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')
curl -s http://localhost:3001/api/me/stats -H "authorization: Bearer $TOKEN"
```

## Regras de negócio

Um resumo; o texto completo, com os identificadores `RN-xx`, está nas [regras de negócio](../kamba-connect-app/docs/REGRAS-DE-NEGOCIO.md).

| Acção | Visitante | Voluntário | Organização |
| --- | :---: | :---: | :---: |
| Ver e pesquisar oportunidades, números, causas e províncias | sim | sim | sim |
| Criar conta, entrar | sim | — | — |
| Ver a própria conta, os números do painel e as recomendações | — | sim | sim |
| Candidatar-se, ver e cancelar as próprias candidaturas | — | sim | não (403) |
| Publicar, editar e apagar oportunidades | — | não (403) | só as suas |
| Ver as candidaturas recebidas; confirmar, recusar, concluir | — | não (403) | só nas suas oportunidades |

- **Vagas.** `spotsTaken` conta as candidaturas pendentes, confirmadas e concluídas, e fica sempre entre 0 e `spots` (restrição na base de dados). Candidatar-se ocupa uma vaga com um `UPDATE … WHERE spots_taken < spots`, na mesma transacção que cria a candidatura. Com vários pedidos em simultâneo pela última vaga, só um a consegue; os outros recebem 409 `Vagas esgotadas`.
- **Ciclo de uma candidatura.**

  ```
  pendente ──confirmar (org.)──> confirmada ──concluir + horas (org.)──> concluida
     │                              │
     ├──cancelar (voluntário)───────┤──> cancelada   (liberta a vaga; pode candidatar-se de novo)
     └──recusar (organização)───────┴──> recusada    (liberta a vaga; não pode candidatar-se de novo)
  ```

  Cada mudança é um `UPDATE` condicional (`WHERE status IN (…)`): de outro estado, a resposta é 409 com o motivo. `recusada`, `cancelada` e `concluida` são finais.
- **Uma candidatura activa por pessoa e oportunidade** (índice único parcial, sem as canceladas).
- **Oportunidades futuras.** Uma acção pontual conta até ao próprio dia; uma recorrente conta sempre (a data é a do início). Só se candidata quem chega a tempo. Numa pontual, a participação só se conclui a partir do dia da acção.
- **"Hoje" é o dia em Angola** (`Africa/Luanda`), tanto no código como nas queries.
- **Editar e apagar.** Não se reduzem as vagas abaixo das ocupadas (409). Só se apaga uma oportunidade sem voluntários inscritos (`spotsTaken = 0`); as candidaturas canceladas ou recusadas vão com ela.
- **Recomendações.** Futuras, com vagas e sem candidatura activa da conta; primeiro as das causas em que já participou, depois as mais próximas.
- **Privacidade.** A palavra-passe guarda-se com scrypt e nunca aparece em respostas nem em registos. Os refresh tokens guardam-se só como hash (SHA-256). O email de um voluntário só é visível para ele e para as organizações a que se candidatou.

## Decisões

Onde a especificação não dizia o que fazer, ficou a opção mais segura:

| Tema | Decisão | Porquê |
| --- | --- | --- |
| Pesquisa com várias palavras | Cada palavra de `q` tem de aparecer num dos campos, não a frase inteira. `rastreio saude` encontra a *Campanha de rastreio de saúde em Viana*. | É o que se espera de uma caixa de pesquisa; a frase exacta raramente aparece tal e qual. |
| Ids mal formados no caminho | Um id de oportunidade ou de candidatura que não é UUID dá 404, não 400. (No corpo, um `opportunityId` que não é UUID dá 400.) | Para quem chama, é um recurso que não existe; e não chega à base de dados. |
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
| Migrações | `InitialSchema1796572196007` tem o esquema inicial, editado durante o desenvolvimento. Cada mudança a seguir é uma migração nova: `OpportunityUuid1796720380914` passou o id das oportunidades de slug a UUID. As oportunidades que já existiam receberam um UUID novo, e as candidaturas passaram a apontar para ele. | Uma base criada com uma versão anterior da migração inicial tem de ser recriada (`npm run migration:revert` e `npm run migration:run`, ou apagar a base). As migrações seguintes correm nas bases que já existem sem perder dados. Desfazer a do UUID não recupera os slugs: os ids ficam como texto. |
| Id das oportunidades | UUID gerado pela base de dados, como os outros ids. Já não vem do título (o slug da RN-21). | O mesmo tipo de id em todas as tabelas, sem colisões entre títulos iguais. Os links que usavam o slug antigo dão 404. |
| Atrás de um proxy | `TRUST_PROXY` com o número de proxies que acrescentam `X-Forwarded-For` (1 atrás do Nuxt, de um nginx ou de um balanceador). | Sem isso, todos os clientes têm o IP do proxy e partilham o limite das rotas públicas e de credenciais. |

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
| `opportunities` | `id` (UUID), `title`, `summary`, `description`, `category_slug`, `organization_id`, `province`, `municipality`, `date`, `schedule`, `commitment`, `spots`, `spots_taken`, `requirements` (`text[]`) | Restrição `0 ≤ spots_taken ≤ spots`. Apagar a organização apaga as oportunidades. |
| `applications` | `id`, `opportunity_id`, `user_id`, `status`, `message`, `hours`, `completed_at`, `created_at`, `updated_at` | Índice único em (`opportunity_id`, `user_id`) para as que não estão canceladas. Uma concluída tem `hours` (1 a 1000) e `completed_at`; as outras não têm nenhum dos dois. |
| `refresh_tokens` · `refresh_token_revoked_families` | | Sessões: o SHA-256 de cada refresh token (nunca o token) e as sessões terminadas, com o `sid` que invalida os access tokens delas. |

As regras que não podem falhar com pedidos em simultâneo estão na base de dados: a restrição das vagas, o índice único das candidaturas activas, o email único e as restrições `CHECK` das horas, das iniciais e do email. Os identificadores são UUID, menos o das causas (o `slug`). As datas e horas são `timestamptz`; a data de uma oportunidade é `date`.

## Ligar um frontend

O frontend [`kamba-connect-app`](../kamba-connect-app) (Nuxt 4) já usa esta API; os detalhes estão no README dele, em "Ligação à API". A arquitectura, que serve para qualquer frontend web:

```
Navegador ──/api/**──> servidor do Nuxt (BFF) ──/api/** + Authorization: Bearer──> esta API
            cookies httpOnly            renova os tokens, envia X-Forwarded-For
```

- **O navegador fala só com o servidor do frontend.** Os caminhos e as respostas são os desta API: o servidor encaminha `/api/**` tal como chega e devolve a resposta tal como vem.
- **Os tokens ficam em cookies `httpOnly`** (`SameSite=Lax`, `Secure` em produção). O JavaScript da página recebe só `{ user }` do login e do registo.
- **O servidor do frontend renova os tokens.** As renovações em simultâneo com o mesmo refresh token partilham um só pedido a `POST /api/auth/refresh`, ou a API termina a sessão (RN-07).
- **O IP do visitante segue em `X-Forwarded-For`.** Esta API tem de arrancar com **`TRUST_PROXY=1`**, ou todos os visitantes partilham o limite de 10 logins por minuto.
- **`CORS_ORIGINS`** só conta para chamadas directas do navegador. Com o servidor do frontend no meio, não há pedidos de outra origem.

Para correr os dois em desenvolvimento: esta API em `http://localhost:3001` (`npm run start:dev`), depois `npm run dev` no frontend (`http://localhost:3000`). O Nuxt lê o endereço da API de `NUXT_API_BASE`.

## Prompt para integrar o frontend

Para ligar (ou rever a ligação de) o frontend a esta API com um assistente de IA (Claude, por exemplo): abrir o assistente **no repositório `kamba-connect-app`** e colar o bloco seguinte, inteiro. O prompt não depende do resto deste README: traz o contrato, a arquitectura, os ecrãs e os critérios de aceitação. Para outro frontend, mudar as secções 2 e 7.

````markdown
# Pedido: ligar o frontend Kamba Konecta à API

## 1. Papel e tarefa

**Papel:** és um engenheiro de frontend sénior, com experiência em Nuxt 4 (Vue 3, TypeScript, Nitro/h3) e em segurança de sessões web.

**Tarefa:** liga o frontend `kamba-connect-app` à API REST `kamba-connect-api` (NestJS), descrita abaixo. Substitui os dados fictícios e a autenticação de demonstração pela API real, e constrói os ecrãs que faltam ao voluntário e à organização. Se o frontend já tiver parte desta ligação (por exemplo `server/utils/kamba-api.ts`), revê-a contra este pedido e completa o que faltar, em vez de a reescrever.

**Como trabalhar:**

1. Lê este pedido inteiro e o código actual antes de mudar alguma coisa: `nuxt.config.ts`, `shared/types`, `shared/utils/catalog.ts`, `server/`, `app/composables/useAuth.ts`, `app/middleware`, `app/layouts`, `app/pages`, `app/components/base` e `docs/REGRAS-DE-NEGOCIO.md`.
2. As regras de negócio (`RN-xx`) e este contrato são a fonte de verdade. Se o código do frontend os contradisser, segue-os e assinala a diferença.
3. Não acrescentes dependências: usa o que o Nuxt já traz (`$fetch`/ofetch, `useFetch`, h3, `useState`, `useCookie`, runtime config).
4. Mantém o design: os tokens CSS de `main.css`, os componentes `Base*` (cria os que faltarem com o mesmo estilo, por exemplo um `BaseTextarea`), as animações existentes e os textos em português de Angola ("actividade", "acção", "candidatura").
5. TypeScript `strict`: `npx nuxt typecheck` sem erros. O projecto não tem `@types/node`: no código do servidor, usa APIs web (`fetch`, `Headers`, `AbortSignal.timeout`), não `node:crypto` nem `process`.
6. Não alteres a API. Se faltar alguma coisa nela, regista-o.

## 2. Contexto

- **Produto:** plataforma de voluntariado em Angola. O **voluntário** procura oportunidades por causa, província ou mês e candidata-se ("Quero participar"); acompanha no painel as próximas actividades, as candidaturas e as horas. A **organização** publica oportunidades, confirma ou recusa voluntários e, depois da acção, regista as horas de cada um. O **visitante** vê e pesquisa tudo, e só precisa de conta para se candidatar.
- **API:** `http://localhost:3001` em desenvolvimento, prefixo `/api`, documentação OpenAPI em `/api/docs` (o JSON em `/api/docs-json`). Contas de demonstração (`npm run seed` na API), palavra-passe `kamba2026`: `voluntario@example.com` (Ana Domingos) e `organizacao@example.com` (Mar Limpo Angola).
- **Frontend:** Nuxt 4 com SSR, sem bibliotecas de UI. Antes da ligação, usava mocks em `server/api/` (`/api/opportunities`, `/api/opportunities/:id`, `/api/facets`, `/api/stats`) e um `useAuth` fictício que guardava o utilizador num cookie sem palavra-passe. As páginas já chamam `/api/...` com os caminhos e as formas da API.

## 3. Arquitectura obrigatória: o servidor do Nuxt como intermediário (BFF)

```
Navegador ──/api/**──> servidor do Nuxt ──/api/** + Authorization: Bearer──> API
           cookies httpOnly
```

1. **Configuração** (`runtimeConfig`, sobreponível por variáveis de ambiente): `apiBase` (`NUXT_API_BASE`, `http://localhost:3001` por omissão); `sessionCookieSecure` (`NUXT_SESSION_COOKIE_SECURE`, `true`, com `false` em `$development`); `public.showDemoAccounts` (`NUXT_PUBLIC_SHOW_DEMO_ACCOUNTS`, `true`). Cria um `.env.example`.
2. **Os tokens nunca chegam ao JavaScript.** Ficam em dois cookies `httpOnly`, `SameSite=Lax`, `Path=/`, `Secure` conforme a configuração: `kc_access` (`Max-Age` = `expiresIn` − 30 s) e `kc_refresh` (30 dias).
   - `server/api/auth/login.post.ts` e `register.post.ts` encaminham o corpo para a API. Num 2xx, guardam os tokens nos cookies e devolvem ao navegador **só `{ user }`**, com o mesmo código (200 ou 201). Num erro, devolvem a resposta da API tal como vem. Um login com uma sessão anterior no navegador termina essa sessão na API.
   - `server/api/auth/logout.post.ts` apaga os cookies, chama `POST /api/auth/logout` com o refresh token (ignora falhas) e responde 204.
3. **Proxy** `server/api/[...path].ts` para o resto de `/api/**`: mesmo método, caminho, query e corpo. Junta `Authorization: Bearer <kc_access>`. Devolve o código, o corpo e os cabeçalhos `content-type`, `retry-after`, `www-authenticate` e `cache-control` da API. Se a API responder 401 a um pedido com token, renova uma vez e repete. Bloqueia `/api/auth/refresh` (404): o navegador não tem refresh tokens. Se a API não responder, devolve 502 com uma mensagem em português.
4. **Renovação, com o cuidado da RN-07.** Sem `kc_access` (expirou) e com `kc_refresh`, troca-o em `POST /api/auth/refresh` e guarda o par novo. **Um refresh token só pode ser enviado à API uma vez**: se for reutilizado, a API termina a sessão inteira. Os pedidos simultâneos com o mesmo refresh token (os vários `useFetch` de uma página, o SSR e o navegador) têm de partilhar a mesma renovação: um `Map` em memória, `refreshToken → Promise<tokens | null>`, mantido 60 s, que apaga a entrada se a promessa falhar. Um 400/401 na renovação significa que a sessão terminou: apaga os cookies. Um 429 ou 5xx é passageiro: não apagues os cookies; responde com o erro da API. Com várias instâncias do Nuxt, o balanceador tem de usar sessões "sticky" (regista-o no README).
5. **SSR.** Uma middleware de servidor (`server/middleware/session.ts`) renova a sessão antes de renderizar uma página (GET com `Accept: text/html`, fora de `/api`, `/_nuxt`, `/__nuxt`), para os cookies novos seguirem com a página. Atenção a três comportamentos do Nitro:
   - os pedidos internos do SSR (`useFetch` no servidor) herdam os **cabeçalhos** do pedido da página, mas não o `event.context`;
   - o `Set-Cookie` das respostas internas não chega ao navegador;
   - depois de renovar, reescreve `event.node.req.headers.cookie` com os tokens novos, para os pedidos internos os usarem logo.
6. **IP do visitante.** A mesma middleware acrescenta o endereço da ligação (`event.node.req.socket.remoteAddress`) ao fim de `X-Forwarded-For`, e o proxy envia esse cabeçalho à API, que arranca com `TRUST_PROXY=1`. Assim os limites (10 logins por minuto) contam por pessoa. Os pedidos internos do SSR têm o endereço vazio: não acrescentes nada.
7. **Na app.** `useAuth()` guarda só a conta (`useState<User | null>('kc-user')`), com `isLoggedIn`, `isVolunteer`, `isOrganization`, `login`, `register` (envia `acceptTerms: true`), `logout`, `fetchUser` (`GET /api/auth/me` com `useRequestFetch`) e `sessionExpired()`. `sessionExpired()` esquece a conta, faz `clearNuxtData()` e leva a `/entrar?redirect=<rota actual>`. Um plugin carrega a conta no SSR quando o pedido traz `kc_access` ou `kc_refresh`. Qualquer 401 de uma rota com sessão chama `sessionExpired()`.
8. **Nomes:** o h3 já exporta `clearSession`, `getSession` e `useSession`. Usa outros nomes nas funções de `server/utils` (por exemplo `saveSessionCookies`, `clearSessionCookies`), que o Nitro importa automaticamente.

## 4. Contrato da API

**Convenções:** JSON em `camelCase`. Datas de oportunidades em `AAAA-MM-DD`; instantes em ISO 8601 UTC. "Hoje" é o dia em `Africa/Luanda`. Os ids são UUID, também o de uma oportunidade (o dos URLs `/oportunidades/:id`); as causas usam o `slug`. Os parâmetros de query vazios (`?category=`) contam como ausentes. Erros: `{ statusCode, message, error }`, com `message` em português; nos 400 de validação, `message` é uma lista `"campo: problema"`. Um recurso de outra conta responde 404. Um papel errado responde 403. Limites: 10 pedidos por minuto e por IP no login, registo e refresh, somados; 100 por minuto no resto. Acima disso, 429 com `Retry-After`.

| Método e caminho | Quem | Pedido | Resposta |
| --- | --- | --- | --- |
| `POST /api/auth/register` | público | `{ name, email, password, role, acceptTerms: true }` | 201 `Session` · 409 email repetido |
| `POST /api/auth/login` | público | `{ email, password }` | 200 `Session` · 401 `Email ou palavra-passe incorrectos` |
| `POST /api/auth/refresh` | público | `{ refreshToken }` | 200 `{ accessToken, expiresIn, refreshToken }` · 401 |
| `POST /api/auth/logout` | público | `{ refreshToken }` | 204 |
| `GET /api/auth/me` | sessão | — | 200 `User` |
| `GET /api/categories` · `GET /api/provinces` | público | — | 200 `Category[]` · `string[]` (21) |
| `GET /api/opportunities` | público | `?q&category&province&month&commitment&organization&available&upcoming&limit&offset` | 200 `Opportunity[]` · 400 parâmetro inválido |
| `GET /api/opportunities/:id` | público | — | 200 `Opportunity` · 404 |
| `GET /api/facets` | público | — | 200 `OpportunityFacets` |
| `GET /api/stats` | público | — | 200 `PlatformStats` |
| `GET /api/me/stats` | sessão | — | 200 `VolunteerStats \| OrganizationStats` |
| `GET /api/me/recommendations` | sessão | `?limit` (1 a 20) | 200 `Opportunity[]` |
| `POST /api/applications` | voluntário | `{ opportunityId, message? }` | 201 `MyApplication` · 409 `Vagas esgotadas` · `Esta oportunidade já decorreu` · `Já te candidataste a esta oportunidade` |
| `GET /api/me/applications` | voluntário | `?status=pendente,confirmada&upcoming=true` | 200 `MyApplication[]` |
| `POST /api/applications/:id/cancel` | voluntário | — | 200 `MyApplication` · 409 |
| `GET /api/me/opportunities` | organização | — | 200 `ManagedOpportunity[]` |
| `POST /api/opportunities` | organização | `OpportunityInput` | 201 `Opportunity` |
| `PATCH /api/opportunities/:id` | organização dona | subconjunto de `OpportunityInput` | 200 `Opportunity` · 409 vagas abaixo das ocupadas |
| `DELETE /api/opportunities/:id` | organização dona | — | 204 · 409 com voluntários inscritos |
| `GET /api/opportunities/:id/applications` | organização dona | — | 200 `ReceivedApplication[]` · 404 se não for dela |
| `POST /api/applications/:id/confirm` · `/reject` | organização dona | — | 200 `ReceivedApplication` · 409 |
| `POST /api/applications/:id/complete` | organização dona | `{ hours }` (1 a 1000) | 200 `ReceivedApplication` · 409 antes do dia de uma acção pontual |

Tipos, para `shared/types/index.ts` (substituem os actuais; `Organization` passa a ter `id`, `User` passa a ter `organization` e `createdAt`):

```ts
export type CategorySlug = 'educacao' | 'saude' | 'ambiente' | 'inclusao' | 'cultura' | 'comunidade'
export type Commitment = 'pontual' | 'recorrente'
export type UserRole = 'voluntario' | 'organizacao'
export type ApplicationStatus = 'pendente' | 'confirmada' | 'recusada' | 'cancelada' | 'concluida'
export interface Category { slug: CategorySlug; label: string; description: string; icon: string }
export interface Organization { id: string; name: string; initials: string }
export interface Opportunity {
  id: string; title: string; summary: string; description: string; category: CategorySlug
  organization: Organization; province: string; municipality: string
  date: string /* AAAA-MM-DD */; schedule: string; commitment: Commitment
  spots: number; spotsTaken: number; requirements: string[]
}
export type OpportunityInput = Omit<Opportunity, 'id' | 'organization' | 'spotsTaken'>
export interface ManagedOpportunity extends Opportunity { applications: Record<ApplicationStatus, number> }
export interface User { id: string; name: string; email: string; role: UserRole; organization: Organization | null; createdAt: string }
interface ApplicationBase { id: string; status: ApplicationStatus; message: string | null; hours: number | null; createdAt: string; updatedAt: string }
export interface MyApplication extends ApplicationBase { opportunity: Opportunity }
export interface ReceivedApplication extends ApplicationBase { volunteer: { id: string; name: string; email: string } }
export interface OpportunityFacets { total: number; provinces: Record<string, number>; categories: Record<CategorySlug, number>; months: { value: string; count: number }[] }
export interface PlatformStats { volunteers: number; organizations: number; hours: number; communities: number }
export interface VolunteerStats { role: 'voluntario'; hours: number; hoursThisMonth: number; completed: number; active: number }
export interface OrganizationStats { role: 'organizacao'; opportunities: number; volunteers: number; hours: number }
export type DashboardStats = VolunteerStats | OrganizationStats
export interface ApiErrorBody { statusCode: number; message: string | string[]; error?: string }
```

Sem os mocks, o Nuxt deixa de inferir os tipos das respostas: passa o tipo em cada chamada (`useFetch<Opportunity[]>('/api/opportunities')`, `$fetch<MyApplication>(…)`).

## 5. Regras que o frontend tem de reflectir

- **Catálogo:** as 21 províncias de Angola (Bengo, Benguela, Bié, Cabinda, Cuando, Cuanza Norte, Cuanza Sul, Cubango, Cunene, Huambo, Huíla, Icolo e Bengo, Luanda, Lunda Norte, Lunda Sul, Malanje, Moxico, Moxico Leste, Namibe, Uíge, Zaire), escritas exactamente assim, e as 6 causas.
- **Registo:** nome 2 a 120, email válido, palavra-passe 6 a 200, termos aceites. **Login: sem mínimo de caracteres** na palavra-passe (RN-10): só "não vazia".
- **Hoje** é o dia em `Africa/Luanda` (`new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Luanda' }).format(new Date())`). Uma oportunidade **já decorreu** se for pontual e a data for anterior a hoje; as recorrentes nunca decorrem.
- **Candidatura:** só voluntários; uma activa (não cancelada) por oportunidade. Depois de cancelar, pode candidatar-se outra vez; depois de recusada, não. Cancela-se uma pendente ou confirmada.
- **Organização:** confirma pendentes, recusa pendentes ou confirmadas, conclui confirmadas com as horas (1 a 1000). Numa acção pontual, só a partir do dia da acção.
- **Oportunidades:** campos e limites — título 5 a 140, resumo 10 a 280, descrição 20 a 5000, município 2 a 80, horário 3 a 120, vagas 1 a 10 000, até 10 requisitos de 2 a 160. A data nova não pode ser anterior a hoje; ao editar, a data guardada pode ficar. Não se reduzem as vagas abaixo de `spotsTaken`. Só se apaga com `spotsTaken = 0`. O `id` não muda com o título.
- **Mostrar sempre a mensagem da API** nos erros (409, 429…). Nos 400, mostrar cada problema junto do campo (o nome antes de `:`; em `requirements.0`, o campo é `requirements`).

## 6. Ecrãs e comportamento

| Rota | Quem | O que faz |
| --- | --- | --- |
| `/entrar` | sem sessão | Login real. Erro da API no formulário. Caixa com as contas de demonstração (se `showDemoAccounts`), que preenche o formulário com um clique. Depois de entrar, `redirect` (só caminhos internos) ou `/painel`. |
| `/registar` | sem sessão | Registo real, voluntário ou organização (`?tipo=organizacao`). 409 no campo email; 400 em cada campo. |
| `/oportunidades` | todos | Lista e filtros (já existentes) com a API; estado de erro se a API falhar. |
| `/oportunidades/:id` | todos | Cartão lateral conforme o caso: **visitante** — "Quero participar" leva a `/entrar?redirect=…`; **voluntário sem candidatura** — mensagem opcional (até 500) e "Quero participar", que cria a candidatura e actualiza as vagas; **pendente** — "Candidatura enviada! A organização vai contactar-te em breve." e "Cancelar candidatura"; **confirmada** — "Candidatura confirmada" e cancelar; **concluída** — as horas; **recusada** — aviso neutro; **organização dona** — "Gerir candidaturas"; **outra organização** — botão desactivado e "Só as contas de voluntário se podem candidatar"; **já decorreu** e **sem vagas** — botão desactivado com "Esta oportunidade já decorreu" / "Vagas esgotadas". Num 409, mostra a mensagem e recarrega a oportunidade. |
| `/painel` | sessão | **Voluntário:** cartões com horas (e "+N este mês" se `hoursThisMonth > 0`), acções concluídas e candidaturas activas; "Próximas actividades" com o estado de cada uma; "Recomendadas para ti" (3). **Organização:** oportunidades publicadas, voluntários inscritos e horas doadas; "As tuas oportunidades" (futuras primeiro, depois as passadas), com vagas ocupadas, "N por rever" (pendentes) e "Decorreu". Estados vazios com uma acção. |
| `/painel/candidaturas` | voluntário | Todas as candidaturas, com filtro Activas · Concluídas · Todas, estado, horas e "Cancelar". |
| `/painel/oportunidades/nova` | organização | Formulário (`OpportunityForm`, partilhado com a edição) com as validações da secção 5. Depois de publicar, vai para a gestão. |
| `/painel/oportunidades/:id` | organização dona | Resumo, "Ver página pública", "Editar", "Apagar" (desactivado com voluntários inscritos). Candidaturas: as pendentes primeiro; nome, email (`mailto:`), mensagem, data; "Confirmar", "Recusar", e "Concluir" com as horas, desactivado antes do dia de uma acção pontual. 404 se não for da organização. |
| `/painel/oportunidades/:id/editar` | organização dona | O mesmo formulário, preenchido. Envia só os campos alterados (`PATCH`). 409 das vagas no campo vagas. |

- O layout do painel mostra um menu por papel: "As minhas candidaturas" para o voluntário, "Publicar oportunidade" para a organização. O avatar mostra as iniciais da organização.
- Middleware `organizacao` e `voluntario`, usadas depois de `auth`: um papel errado é redireccionado para `/painel`.
- Acções destrutivas (cancelar, recusar, apagar) pedem confirmação.

## 7. Critérios de aceitação

| # | Dado | Quando | Então |
| --- | --- | --- | --- |
| FE-01 | as contas de demonstração | a voluntária entra | chega ao painel com os seus números; a resposta do login só tem `{ user }` e `document.cookie` não mostra tokens |
| FE-02 | uma palavra-passe errada | alguém tenta entrar | o formulário mostra "Email ou palavra-passe incorrectos" |
| FE-03 | um email já registado | alguém se regista com ele | o erro aparece no campo email |
| FE-04 | um registo de organização | é aceite | o painel é o da organização, com o nome dela |
| FE-05 | uma sessão com o access token expirado (apagar `kc_access`) | se navega ou recarrega `/painel` | a página aparece sem pedir login e os cookies são renovados |
| FE-06 | só o cookie `kc_refresh` | chegam 6 pedidos ao mesmo tempo | todos respondem 200 com o mesmo refresh token novo, e a sessão continua válida |
| FE-07 | uma sessão | se recarrega `/painel` | o HTML do SSR já traz os dados da conta, e não contém tokens nem hashes |
| FE-08 | sem sessão | se abre `/painel` | vai para `/entrar?redirect=/painel` e, depois de entrar, volta |
| FE-09 | uma oportunidade com vagas | a voluntária carrega em "Quero participar" | vê "Candidatura enviada!" e as vagas ocupadas sobem 1 |
| FE-10 | uma oportunidade cheia, ou pontual já passada | é aberta | o botão está desactivado com "Vagas esgotadas" ou "Esta oportunidade já decorreu" |
| FE-11 | uma candidatura pendente | a voluntária cancela | a vaga é libertada e pode candidatar-se de novo |
| FE-12 | uma conta de organização | abre a oportunidade de outra | não pode candidatar-se; na sua, vê "Gerir candidaturas" |
| FE-13 | o formulário de publicar | se envia uma data passada | o erro aparece no campo data |
| FE-14 | uma oportunidade com 41 vagas ocupadas | a organização muda as vagas para 10 | o erro da API aparece no campo vagas e nada muda |
| FE-15 | uma candidatura confirmada a uma acção pontual futura | a organização tenta concluir | o botão "Concluir" está desactivado |
| FE-16 | duas organizações | B abre `/painel/oportunidades/<id de A>` | 404 |
| FE-17 | uma conta de voluntário | abre `/painel/oportunidades/nova` | é redireccionada para `/painel` |
| FE-18 | uma sessão | termina sessão | os cookies são apagados, o refresh token é revogado na API e `/painel` pede login |
| FE-19 | a API parada | se abre `/oportunidades` | aparece uma mensagem de erro, não uma página em branco |

## 8. Entregáveis e verificação

- O código, com `npx nuxt typecheck` e `npx nuxt build` sem erros. Não corras o `build` enquanto o `nuxt dev` estiver a correr na mesma pasta: o build reescreve `.nuxt` e derruba o servidor de desenvolvimento.
- Os mocks apagados (`server/api/*.get.ts`, `server/utils/mock-data.ts`).
- `.env.example` e o README actualizado: como arrancar com a API, as variáveis, a ligação à API (sessão, renovação, `TRUST_PROXY=1` na API, sessões "sticky") e as páginas novas.
- Verifica cada critério da secção 7 contra a API real (`npm run seed` na API), com pedidos HTTP (um cookie jar em `curl`, ou um script `node` com `fetch`) e no navegador. No fim, `npm run seed -- --reset` na API repõe os dados de demonstração.
- Antes de entregar: um pedido válido, um corpo inválido (400 no formulário), um recurso inexistente (404), sem sessão (redireccionamento) e um papel errado (redireccionamento ou 403), tudo à mão.
````

## Testes

```powershell
npm test                                                                    # unitários
$env:TEST_DATABASE_URL = "postgres://postgres:senha@localhost:5432/postgres"
npm run test:e2e                                                            # e2e
npm run test:e2e -- test/applications.e2e-spec.ts                           # um ficheiro
```

Com o contentor Docker de [Começar](#começar): `$env:TEST_DATABASE_URL = "postgres://postgres:kamba@localhost:55432/postgres"`.

Os testes e2e correm contra um PostgreSQL real, sem mocks da base de dados. `TEST_DATABASE_URL` é obrigatório e aponta para uma base onde a conta possa criar outras (`CREATEDB`). Cada ficheiro cria uma base nova (`kamba_test_…`), aplica as migrações e apaga-a no fim: nenhum dado existente é tocado. Os ficheiros correm em paralelo.

| Ficheiro | O que verifica |
| --- | --- |
| `src/common/*.spec.ts` | Iniciais, escape de `LIKE`, o dia de hoje em Angola, os esquemas de validação, a tradução dos erros, o conversor dos esquemas Zod para OpenAPI |
| `src/applications/policies.spec.ts` | Que papel pode fazer cada acção |
| `test/auth.e2e-spec.ts` | Registo, termos, login, refresh, logout, sessões terminadas, o formato dos erros, as sondas |
| `test/opportunities.e2e-spec.ts` | Publicar, editar, apagar, pesquisa e filtros, facetas, estatísticas da plataforma, recomendações |
| `test/applications.e2e-spec.ts` | Candidaturas, os pedidos em simultâneo pelas vagas, o ciclo de estados, o painel do voluntário e da organização |
| `test/rate-limit.e2e-spec.ts` | Os dois limites de pedidos e o `Retry-After` |
| `test/seed.e2e-spec.ts` | A seed: números do mock, contas de demonstração, repetir e `--reset` |
| `test/migrations.e2e-spec.ts` | As migrações numa base vazia, sem diferenças para as entidades, as restrições da base de dados, a passagem dos ids das oportunidades de slug a UUID (com as candidaturas), desfazer e voltar a correr |
| `test/refresh-token-store.e2e-spec.ts` | O contrato oficial do `@nestjs/authentication` para guardar refresh tokens, com pedidos concorrentes |
| `test/openapi.e2e-spec.ts` | A documentação em `/api/docs`: cada rota com resumo, esquemas e erros; cada resposta real igual à documentada |

Cada critério de aceitação tem um teste com o código no nome (procurar `CA-05`, por exemplo):

| Critérios | Ficheiro |
| --- | --- |
| CA-01 a CA-04, CA-20 | `test/auth.e2e-spec.ts` |
| CA-05 a CA-10, CA-12, CA-15 | `test/applications.e2e-spec.ts` |
| CA-11 a CA-14, CA-16 a CA-19 | `test/opportunities.e2e-spec.ts` |

## Estrutura do código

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
  common/                  datas, texto, esquemas, ids dos caminhos, o filtro de erros e as peças da documentação OpenAPI (openapi.ts)
test/                      testes e2e (support/: a app de teste e a base de dados de cada ficheiro)
```

Cada módulo junta o que é seu:

- a entidade (`*.entity.ts`);
- os esquemas de validação (`*.schemas.ts`);
- o serviço, com as regras e as queries;
- o controller, só com HTTP;
- a política de permissões (`*.policy.ts`), quando há permissões;
- as respostas (`*.response.ts`): esquemas Zod (`z.strictObject`) que dão o tipo TypeScript, a documentação OpenAPI e a verificação nos testes. A API nunca devolve entidades, por isso o hash da palavra-passe não sai da base de dados.

### Mudar o esquema da base de dados

1. Alterar a entidade.
2. `npm run migration:generate -- src/database/migrations/DescricaoDaMudanca` e rever o SQL gerado.
3. Acrescentar a classe gerada à lista em `src/database/migrations/index.ts`.
4. `npm run migration:run`, ou arrancar a API, que aplica as pendentes.

### Documentar uma rota nova

1. **Corpo e query:** o esquema Zod de validação (`@Body({ schema })`, `@Query({ schema })`) já aparece na documentação. Dar-lhe um nome com `.meta({ id: 'NomeRequest' })`, e a cada campo uma descrição e um exemplo com `.meta({ description, example })`. A `meta` só documenta: não muda a validação.
2. **Resposta:** um esquema Zod em `*.response.ts`, com `z.strictObject(...)` e `.meta({ id: 'Nome' })`, e o tipo tirado dele (`z.infer`). Na rota, `@ApiOkResponse({ standardSchema: esquema })` (ou `@ApiCreatedResponse`, ou `@ApiNoContentResponse` sem esquema).
3. **Erros e sessão**, com os decoradores de `src/common/openapi.ts`:

   | Decorador | Documenta |
   | --- | --- |
   | `@ApiOperation({ summary, description })` | O resumo (do `@nestjs/swagger`) |
   | `@ApiSession()` | O cadeado e o 401 |
   | `@ApiRole('voluntário' \| 'organização')` | O 403 para o outro papel |
   | `@ApiInvalidBody(...mensagens)` · `@ApiInvalidQuery(...mensagens)` | O 400, com a lista de problemas como exemplo |
   | `@ApiErrorResponse(código, descrição, ...mensagens)` | Outro erro (404, 409…), com um exemplo por mensagem |
   | `@ApiOpportunityId()` · `@ApiApplicationId()` | O `:id` no caminho |
   | `@ApiRateLimited()` | O 429, no controller |

4. Acrescentar a rota a `test/openapi.e2e-spec.ts`, para confirmar que a resposta real é a documentada.

Os esquemas Zod passam a OpenAPI 3.0 pelo `zodOpenApiConverter` (`src/common/openapi.ts`). É o conversor do `@nestjs/swagger`, mas sem os limites de ±(2^53 − 1) que o Zod põe em todos os inteiros e sem as expressões regulares dos formatos `date`, `date-time`, `uuid` e `email`.

## Produção

- `NODE_ENV=production`, um `JWT_SECRET` próprio, guardado num gestor de segredos e não no repositório, e `DB_SSL=true` se a base de dados o exigir.
- Com várias instâncias, correr `npm run migration:run` como passo do deploy, antes de as arrancar.
- `TRUST_PROXY` com o número de proxies à frente (1 atrás do Nuxt ou de um balanceador). Sem isso, todos os clientes parecem vir do mesmo IP e partilham o limite de pedidos. Com `TRUST_PROXY=1`, a API não deve ficar exposta directamente à Internet: um cliente poderia escolher o próprio IP em `X-Forwarded-For`.
- `CORS_ORIGINS` com o domínio do frontend.
- `/health` para a sonda de vida e `/ready` para a de prontidão (falha quando a base de dados não responde).
- `/api/docs` e `/api/docs-json` são públicos, como as rotas que descrevem. Não mostram segredos, mas os exemplos trazem as contas de demonstração, que só existem onde se correu a seed.

## Resolução de problemas

| Sintoma | Causa provável e solução |
| --- | --- |
| A API não arranca: `JWT_SECRET é obrigatório` ou `precisa de pelo menos 32 bytes` | Falta o segredo no `.env`. Gerar um com o comando de [Começar](#começar). |
| `password authentication failed` ou `ECONNREFUSED` ao arrancar ou na seed | `DB_*` erradas, ou o PostgreSQL parado. Com Docker: `docker start kamba-connect-pg`. |
| `extension "unaccent" is not available` | O PostgreSQL não tem as extensões `contrib`. Instalar o pacote delas, ou usar a imagem Docker oficial. |
| `EADDRINUSE: address already in use :::3001` | Outra API já está a correr. Pará-la, ou mudar `PORT`. |
| Todos os logins dão 429 ao mesmo tempo | A API está atrás do Nuxt ou de um proxy sem `TRUST_PROXY=1`: todos os visitantes partilham o mesmo IP. |
| A sessão termina sozinha pouco depois de entrar | O cliente reutilizou um refresh token (pedidos de renovação em simultâneo). As renovações têm de ser partilhadas: ver [Autenticação e sessão](#autenticação-e-sessão). |
| `npm run test:e2e` falha com `Define TEST_DATABASE_URL` | Definir `TEST_DATABASE_URL` com uma conta que possa criar bases de dados. |

## Próximos passos

- Recuperação de palavra-passe e confirmação de email (o `@nestjs/authentication` já os suporta; falta o envio de emails).
- Página pública de cada organização, com descrição, contactos e logótipo.
- Imagens das oportunidades.
- Notificar o voluntário quando a candidatura é confirmada ou recusada.
- Subir o mínimo da palavra-passe para 8 caracteres, aqui e no formulário do frontend.
