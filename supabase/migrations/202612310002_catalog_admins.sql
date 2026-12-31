create table if not exists public.catalog_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.catalog_admins enable row level security;
revoke all on public.catalog_admins from anon, authenticated;

create or replace function public.is_catalog_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.catalog_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_catalog_admin() from public;
grant execute on function public.is_catalog_admin() to authenticated;

drop policy if exists "Authenticated users manage classes" on public.card_classes;
drop policy if exists "Authenticated users manage cards" on public.cards;

create policy "Catalog admins manage classes"
on public.card_classes for all to authenticated
using (public.is_catalog_admin())
with check (public.is_catalog_admin());

create policy "Catalog admins manage cards"
on public.cards for all to authenticated
using (public.is_catalog_admin())
with check (public.is_catalog_admin());