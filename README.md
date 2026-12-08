# Situation

Every situation on one live map. Watch it unfold as it's reported.

Situation puts the X accounts, news feeds, live video and prices you follow for a situation (a war, a storm, a hack, a market) on one map that updates as posts come in. This is the code behind [situation.dividendsolo.com](https://situation.dividendsolo.com), for anyone who wants to run their own copy and track different things.

You bring the roster (what you track) and your own X API key. Everything else is optional.

## Change what is tracked

Everything Situation tracks lives in one file: `config/situations.yml`. The copy in this repo is an example with a few public X accounts and feeds. Edit it, then restart (`docker compose restart web worker`).

Add an X account to the global wire. Situation reads it for every situation and puts each post in the situation whose keywords it matches:

```yaml
x_global:
  - Faytuks
  - your_account_here
```

Add an X account to one situation, under its `x_accounts`. Its posts go to that situation first:

```yaml
situations:
  - key: ukraine
    x_accounts:
      - your_account_here
```

Add a news feed (any RSS or Atom URL):

```yaml
feeds:
  - name: BBC World
    url: https://feeds.bbci.co.uk/news/world/rss.xml
```

Add a situation. `key` is its id in URLs, `name` the title, `short` the tab label, and `keywords` pick the posts and feed lines that belong to it. Write keywords in lower case; `drone|missile` matches either word, and `strike + kyiv` needs both. The `map` block (the map's bounds, places, actors and zones) is optional; copy one from an existing situation in the example to start.

```yaml
situations:
  - key: my_situation
    name: "My situation"
    short: Mine
    keywords: [first keyword, second keyword]
    x_accounts:
      - your_account_here
```

Cap what X can cost you each month (Situation pauses the X wire when the month's reads reach it):

```yaml
x_wire:
  enabled: true
  monthly_budget_usd: 10
```

## Get an X API key

Situation reads X posts with an app-only Bearer Token.

1. Go to the [X Developer Console](https://console.x.com) and sign in with your X account.
2. Accept the Developer Agreement and Policy, and fill in the short profile about how you will use the API.
3. Click "New App", and enter a name, description and use case.
4. The console generates your keys. Copy the Bearer Token right away: X shows it only once.
5. Buy credits in the Developer Console. The X API is pay-per-use: a post read costs $0.005 (X's [pricing page](https://docs.x.com/x-api/getting-started/pricing)). The hosted Situation, with a much bigger roster, spends at least $50 a month on it; the example roster with `monthly_budget_usd: 10` stops at $10.

Posting from Situation (the daily post to an X account) is optional. It needs the API Key and Secret and the Access Token and Secret from the same app, with Read and write permission.

## Run it

You need Docker. On a clean machine:

```bash
git clone https://github.com/dividendsolo/situation-oss.git
cd situation-oss
cp .env.example .env
```

In `.env`, set two values:

```bash
BETTER_AUTH_SECRET=any-long-random-string
X_BEARER_TOKEN=the-bearer-token-from-x
```

Then:

```bash
docker compose up -d
```

This starts Postgres, the web app and the worker, and runs the database migrations. The first start builds the image, which takes a few minutes. Open http://localhost:8080. The worker reads the feeds every minute and X every minute, so the map and the wire fill within a few minutes.

To use another port, set `SITUATION_PORT=9000` in `.env`. On a server, set `BETTER_AUTH_URL` to the address people open (for example `https://situation.example.com`).

## Sign in and live access

Visitors see the map one hour behind. A signed-in person gets 7 days live.

With no mail key set, Situation does not send email: it writes each sign-in link to the web app's log. Read it with:

```bash
docker compose logs web | grep "mail is off"
```

To keep live access after the 7 days (for yourself, or anyone you add), give the account lifetime access:

```bash
docker compose exec db psql -U situation -c "update people set access = 'lifetime' where email = 'you@example.com'"
```

## Optional parts

Each part is off until its key is in `.env`. With a key missing, Situation skips that part and keeps running.

| Part | Keys |
|---|---|
| Email (sign-in links, the daily digest) | `RESEND_API_KEY`, or `SMTP_HOST` and `SMTP_PORT` for your own mail server |
| Posting to X | `X_CONSUMER_KEY`, `X_CONSUMER_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET` |
| Which YouTube channels are live | `YOUTUBE_API_KEY` |
| Oil prices from the EIA | `EIA_API_KEY` |
| AI reading of wire lines | `WIRE_LLM_ENABLED=true` and `OPENROUTER_API_KEY` (`WIRE_LLM_MODEL`, `WIRE_LLM_DAILY_BUDGET` to tune) |
| Same-story check in the digest | `AI_GATEWAY_API_KEY` |
| Payments through Polar | `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET` and the `POLAR_PRODUCT_ID*` values |
| The 3D map as the first view | `LAB_EMAILS` (comma-separated emails of the people who get it) |

## Develop

```bash
cd web
bun install
bun run check
```

`bun run dev` starts the dev server, with `DATABASE_URL` pointing at a Postgres 17 database. `bun run worker` starts the worker. `bun run check` runs Biome and the type check; the test suite follows the hosted roster, so some tests fail until you point it at yours.

## License

AGPL-3.0. See `LICENSE`.
