# Decisions

Small choices made while building. All are easy to change.

## Milestone 1

- **Name:** the placeholder "Forged" stays in `src/config.ts` until a name is picked. The Cloudflare project is called `partygameapp`, so a rename won't change it.
- **Hosting:** Cloudflare Workers serving static files, with no server code. All game rules will live in the database.
- **TypeScript 6, not 7:** `typescript-eslint` doesn't support TypeScript 7 yet.
- **Playwright 1.63:** pinned to match the browser in the environment where the game is built.
- **Automated checks:** GitHub Actions runs linting, types, unit tests and browser tests on every push.
