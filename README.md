# Hearthstone Friends — card catalog

React + TypeScript + Vite frontend, Supabase database and authentication.

## Setup

1. Create a Supabase project.
2. Run the migrations in `supabase/migrations/` in filename order using the Supabase SQL Editor.
3. In Supabase Authentication, create the administrator user with email/password. Disable public sign-ups.
4. Copy the administrator user's UUID from Authentication → Users, then add it to the database:

   ```sql
   insert into public.catalog_admins (user_id)
   values ('YOUR_AUTH_USER_UUID');
   ```

5. Copy `.env.example` to `.env.local` and fill in the project URL, publishable/anon key and the administrator email.
6. Install dependencies and start the app:

   ```bash
   npm install
   npm run dev
   ```

7. Add the same environment variables in Netlify.

## Access model

Catalog reads are public. The editor signs in through Supabase Auth using the administrator password. Database writes are protected by RLS and the `catalog_admins` allowlist; being authenticated alone is not sufficient. Never expose a Supabase service-role key in frontend variables.

## Current scope

- Card catalog with search and filters.
- Create, edit and delete cards.
- Create and delete classes.
- Initial classes: Нейтральный and Тестовый.
