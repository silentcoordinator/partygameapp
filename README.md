# Party game

A web party game for 4 to 8 people on their own phones. Working title: **Forged** (change it in `src/config.ts`).

## Run it

Needs Node 22.22.2 or newer.

```sh
npm install
npm run db:start  # a private copy of Supabase on this computer; needs Docker
npm run dev
```

`npm run dev` reads `.env`. Copy `.env.example` to `.env` and fill it in with the address and publishable key that `npx supabase status` prints.

| Command                      | What it does                                              |
| ---------------------------- | --------------------------------------------------------- |
| `npm run lint`               | ESLint and a formatting check (`npm run format` fixes it) |
| `npm run typecheck`          | TypeScript                                                |
| `npm test`                   | Unit tests                                                |
| `npm run test:e2e`           | Browser tests with several phones (needs `db:start`)      |
| `npm run preview:cloudflare` | Serve the build locally the way Cloudflare does           |

## Game rules and database

The rules live in `supabase/migrations`, as database functions. Phones only call them. To test them you need Docker running:

```sh
npm run db:start     # a private copy of Supabase on this computer
npm run test:engine  # plays whole games against it
npm run db:stop
```

After changing a migration, run `npm run db:reset` to rebuild the local copy. The tests only ever use the local copy, never the real project.

## Put it on Cloudflare (free plan)

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), open **Workers & Pages**, then **Create application**.
2. Choose **GitHub**, sign in, and pick this repository.
3. Name it `partygameapp`. It must match `name` in `wrangler.jsonc`, or the build fails.
4. Set the build command to `npm run build`. Leave the deploy command as `npx wrangler deploy`.
5. Choose **Save and Deploy**. The site gets a `workers.dev` address.

After that, every push to `main` updates the site, and other branches get their own preview address.

## Secrets

Never commit `.env`. Anything starting with `VITE_` is visible to every player.

`.env.production` holds the live site's Supabase address and publishable key. Both are meant to be public, so they are committed and Cloudflare needs no extra settings. The secret key must never go in it.
