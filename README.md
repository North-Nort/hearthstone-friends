# Hearthstone Friends — card catalog

React + TypeScript + Vite frontend, Supabase database and authentication.

## Setup

1. Create a Supabase project.
2. Run `supabase/migrations/202612310001_catalog.sql` in the Supabase SQL Editor.
3. Create the administrator account in Supabase Authentication. Use its email as `VITE_ADMIN_EMAIL`.
4. Copy `.env.example` to `.env.local` and fill in the project URL and publishable/anon key.
5. Install dependencies and start the app:

   ```bash
   npm install
   npm run dev
   ```

6. Add the same environment variables in Netlify.

## Access model

Catalog reads are public. Mutations require a valid Supabase Auth session. The interface only offers sign-in for the configured administrator email; database write policies require authentication. Do not expose a Supabase service-role key in frontend variables.

For a single-admin project, create only the intended administrator account and do not enable public sign-up. If additional authenticated accounts are later introduced, replace the broad authenticated write policies with an explicit admin-role check.

## Current scope

- Card catalog with search and filters.
- Create, edit and delete cards.
- Create and delete classes.
- Initial classes: Нейтральный and Тестовый.
