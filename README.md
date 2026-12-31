# TextHearthstone

A warm, ember-lit community card library for Hearthstone.

## Run locally
`npm install` then `npm run dev`.

## Shared database
The interface runs in local browser-only mode until a Supabase project is connected. To enable one shared database for all visitors:

1. Create a free Supabase project.
2. Open SQL Editor and run all of `supabase/schema.sql`.
3. In Supabase Project Settings → API, copy the Project URL and the public anon/publishable key.
4. Open the app → **Настройки базы** and paste both values.

The SQL intentionally grants public read, insert, update and delete access. Anyone who can access the public site can edit or delete any card and add classes. Do not put a service-role key in the browser.

## Deploy
Netlify builds with `npm run build` and publishes `dist`.
