# WorldLens

**Explore the World. Experience Every Place.**

WorldLens is a virtual travel platform. Turn a 3D globe, fly down to a place, look around it in 360°, then plan a trip there or write down that you have been. It has a website and an app for Android and iPhone, and both use the same account.

**Open the website: <https://worldlens-mu.vercel.app>**

This is a test version. The app is checked with automated tests in a browser build and has also been used on a phone.

## What you can do

- **Explore the globe.** Satellite imagery in 2D and 3D, day and night, city lights, and search for countries, cities and sights.
- **Look around.** 360° panoramas from Panoramax and Wikimedia Commons, each with its author and licence.
- **Find places.** A catalogue of 540 places in 157 countries. "Popular" and "trending" come from real Wikipedia page views of the last 30 days.
- **Plan trips.** Spread places over days, see the route, and share the plan with a link.
- **Keep a travel journal.** Mark where you have been and add your own photos and notes. Only you can see them.
- **Take part.** Collections, reviews, reports and notifications.
- **Use it in your language.** English, Uzbek, Russian, Spanish, French, German, Arabic (right to left), Chinese and Japanese.

There is also a PRO membership (extra map layers, routes on real roads, no ads) and an admin panel for users, roles, places, reviews, PRO, ads and the audit log.

## Built with

| Part | Technology |
|---|---|
| Website | Next.js 16, React 19, TypeScript, Tailwind CSS 4, daisyUI 5, next-intl |
| Globe | CesiumJS |
| App | Expo SDK 58, React Native, its own globe drawn with `expo-gl` |
| Database and accounts | Supabase (PostgreSQL with row level security), Prisma |
| Tests | Vitest, Playwright |

## Run it on your computer

You need Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:3100>. The globe, search, places and panoramas work without any keys.

### Turn on accounts

Accounts, plans, reviews and the journal need a free [Supabase](https://supabase.com) project.

1. Paste the whole of [supabase/1-setup.sql](supabase/1-setup.sql) into the SQL Editor of a new project and run it once. It already contains every update, so skip the files that start with 3, 4 and 5.
2. Create the first administrator in the same editor, with your own name and a long password:

   ```sql
   SELECT private.create_admin('your-name', 'a-long-password');
   ```

3. Copy [.env.example](.env.example) to `apps/web/.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. In Supabase, open Authentication → URL Configuration. Set the Site URL to `http://localhost:3100` and add `http://localhost:3100/**` to the Redirect URLs. For local use, also turn off "Confirm email" under Sign In / Providers → Email: Supabase's built-in mail only reaches members of the Supabase project.
5. Restart the website, log in as the administrator and add the 540 places from the admin panel.

### Turn on more services

All of these are optional. A service without a key stays switched off, and the rest of the site keeps working. The names of the values are in [.env.example](.env.example).

| Service | What it adds |
|---|---|
| Polar | Online payment for PRO |
| Geoapify | Routes on real roads |
| Anthropic | AI travel assistant |
| Google Maps, Mapillary | More street panoramas |

Keep secret keys only in `apps/web/.env.local`. Git ignores that file.

### Start the app

`npm run mobile` starts the app for Expo Go. The steps are in [apps/mobile/README.md](apps/mobile/README.md).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the website for development |
| `npm run build`, then `npm start` | Builds the website and runs the finished version, which is much faster |
| `npm run mobile` | Starts the app |
| `npm test` | Runs the unit tests and the database tests |
| `npm run typecheck` | Checks the types of the website |
| `npm run lint` | Checks the code style of the website |
| `npm run data:build` | Refreshes the place data from its open sources |

## Project layout

| Folder | Content |
|---|---|
| `apps/web` | Website and server |
| `apps/mobile` | App for Android and iPhone |
| `packages/shared` | Code that the website and the app share |
| `packages/database` | Tables, access rules and their tests |
| `supabase` | SQL files for the Supabase SQL Editor |
| `docs` | Documentation |

## Documentation

These documents are in Uzbek:
[overview](docs/PROJECT_OVERVIEW.md),
[architecture](docs/ARCHITECTURE.md),
[roadmap](docs/DEVELOPMENT_ROADMAP.md),
[database](docs/DATABASE_SCHEMA.md),
[security](docs/SECURITY.md),
[external services](docs/API_INTEGRATIONS.md),
[mobile app](docs/MOBILE_ARCHITECTURE.md),
[payments](docs/PAYMENTS.md),
[deployment](docs/DEPLOYMENT.md).

## Data and image sources

- Satellite and night imagery: NASA GIBS, and Sentinel-2 cloudless 2016 by EOX (CC BY 4.0, contains modified Copernicus Sentinel data 2016 & 2017)
- Clouds and relief on the home page: Solar System Scope (CC BY 4.0)
- Home page photo: "Winter" by Moyan Brenn (CC BY 2.0), cropped and darkened
- Places, descriptions and photos: Wikidata (CC0), Wikipedia (CC BY-SA 4.0), Wikimedia Commons (each photo has its own licence)
- Street panoramas: Panoramax (each photo has its own licence)
- Borders and cities: Natural Earth. Borders show who controls an area in practice and do not express a position on any dispute.
- Country facts: mledoze/countries (ODbL)
- Exchange rates: [Exchange Rate API](https://www.exchangerate-api.com)
