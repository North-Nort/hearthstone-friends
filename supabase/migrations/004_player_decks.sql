-- Per-player deck lists for online matches.
alter table public.game_rooms
  add column if not exists player1_deck uuid[] not null default '{}',
  add column if not exists player2_deck uuid[] not null default '{}';
