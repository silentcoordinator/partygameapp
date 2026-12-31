# Decisions

Small choices made while building. All are easy to change.

## Milestone 1

- **Name:** the placeholder "Forged" stays in `src/config.ts` until a name is picked. The Cloudflare project is called `partygameapp`, so a rename won't change it.
- **Hosting:** Cloudflare Workers serving static files, with no server code. All game rules will live in the database.
- **TypeScript 6, not 7:** `typescript-eslint` doesn't support TypeScript 7 yet.
- **Playwright 1.63:** pinned to match the browser in the environment where the game is built.
- **Automated checks:** GitHub Actions runs linting, types, unit tests and browser tests on every push.

## Milestone 2

- **Rules and questions:** both are database migrations, so the real project gets the same rules and starter deck as the tests. The first migration is the spec's, unchanged.
- **Test database:** tests run against Supabase's own local stack (sign-in, API, live channels), not stand-ins. It needs Docker.
- **Tables stay closed:** the local stack uses `auto_expose_new_tables: false`, which is how new Supabase projects behave since May 2026. `npm run stats` (milestone 7) will need its own grant for the secret key.
- **Realtime setting:** Supabase's docs say to turn off "Allow public access" in Realtime Settings on the real project, so only private channels work.
- **For milestone 3:** an empty or too-long name or answer is refused with a raw database error, not one of our codes. The screens should check length first.
- **For milestone 7:** if the host hides the forged answer, the reveal still shows the real one, and reporting an unused forgery isn't possible yet.
- **Real project:** the rules and starter deck were loaded into the hosted Supabase project on December 30, 2026, and match the tested copy. Migration file names use the version numbers Supabase recorded, so `supabase db push` won't try to load them twice.
- **Security warnings:** Supabase's checker flags the 11 functions that signed-in players can call. That is intended: they are the only way in, and a test fails if any other function is opened.

## Milestone 3

- **Supabase address and publishable key:** committed in `.env.production`, so the live site and previews work without Cloudflare settings. Supabase designs this key to be public. Previews use the same real project as the live site.
- **Seats:** a phone remembers its last room, and its saved anonymous sign-in proves who it is. Opening the same link again returns it to the same seat. Clearing browser data loses the seat.
- **No "Leave" button:** the rules treat leaving like being removed, so a player who tapped it by mistake couldn't come back.
- **Removing a player** asks for confirmation, because it can't be undone.
- **Browser tests** run against the local Supabase, never the real project. One reads the QR code from a screenshot and follows it.
- **Starting a game** works, but shows a placeholder until milestone 4 builds the rounds.
- **For milestone 5:** without a live connection, phones fetch every 4 seconds. That is tested for the lobby only.
