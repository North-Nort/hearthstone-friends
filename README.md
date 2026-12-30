# Картотека — библиотека карт

Стартовое приложение на React + TypeScript + Vite + Supabase. Интерфейс на русском языке.

## Уже подготовлено
- Каталог карт с поиском и фильтрами.
- Создание, редактирование и удаление собственных карт.
- Загрузка иллюстраций в Supabase Storage (`card-art`).
- Вход по email через Supabase Auth (magic link).
- Адаптивный интерфейс.
- Netlify build config.

## Важно: текущая схема БД
Приложение использует существующую таблицу `public.cards` с полями:
`id, name, image_path, mana, attack, health, card_type, tribe_school, card_class, rarity, card_text, created_by, created_at, updated_at`.

Bucket: `card-art`. Файл изображения хранится в `image_path` как путь вида `<user_id>/<uuid>.<ext>`.

## Запуск локально
1. Установить Node.js 20 или новее.
2. `npm install`
3. Скопировать `.env.example` в `.env`.
4. Заполнить `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY` (publishable/anon key; НЕ service_role).
5. `npm run dev`

## Сборка
`npm run build` — результат в `dist`.

## GitHub и Netlify
Загрузить содержимое архива в корень пустого GitHub-репозитория. В Netlify импортировать этот репозиторий.
- Build command: `npm run build`
- Publish directory: `dist`
- Environment variables:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`

`netlify.toml` уже содержит build command, publish directory и SPA redirect.

## Supabase Auth
В Supabase Authentication → URL Configuration добавьте адрес опубликованного сайта Netlify в Site URL / Redirect URLs, чтобы magic link возвращал пользователя в приложение.

## Примечание
Приложение не использует `owner_id`: для владельца карты используется существующее поле `created_by`.


## Режим без аккаунтов
Эта версия не показывает экран входа и позволяет посетителям создавать, редактировать и удалять карты без регистрации.
После загрузки новой версии выполните `supabase/migrations/002_public_no_auth.sql` в Supabase SQL Editor.
ВАЖНО: это открывает публичное изменение и удаление всех карт и файлов в bucket `card-art`. Любой посетитель может испортить или удалить данные. Используйте только для тестирования/прототипа.
