-- Pool leaderboard: log games from the website, protected by a shared entry password.
-- Run once in Supabase: SQL Editor > New query > paste all of this.
-- BEFORE YOU RUN IT: replace CHANGE-ME on the last line with the password your group will use.

create extension if not exists pgcrypto with schema extensions;

-- Games logged on the website. Older games stay in games.csv; game_index carries on from them.
create table if not exists public.games (
  id bigint generated always as identity primary key,
  game_index integer not null unique check (game_index > 0),
  played_on date not null,
  player1 text not null check (char_length(player1) between 1 and 80),
  player2 text not null check (char_length(player2) between 1 and 80),
  winner text not null,
  reason text not null default 'Natural Win' check (char_length(reason) between 1 and 40),
  entered_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (player1 <> player2),
  check (winner in (player1, player2))
);
alter table public.games enable row level security;
drop policy if exists "games are public" on public.games;
create policy "games are public" on public.games for select to anon, authenticated using (true);
grant select on public.games to anon, authenticated;
-- No insert/update/delete grants: games only change through the two functions below, which check the password.

-- The entry password, stored hashed in a schema the API can't see.
create schema if not exists private;
revoke all on schema private from anon, authenticated;
create table if not exists private.settings (
  id boolean primary key default true check (id),
  entry_password_hash text not null
);

create or replace function public.add_game(p_password text, p_played_on date, p_player1 text, p_player2 text,
                                           p_winner text, p_reason text, p_min_index integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_hash text; v_index integer;
begin
  select entry_password_hash into v_hash from private.settings where id;
  if v_hash is null or extensions.crypt(p_password, v_hash) <> v_hash then
    perform pg_sleep(1);
    raise exception 'wrong password' using errcode = '28P01';
  end if;
  perform pg_advisory_xact_lock(4242);
  select greatest(coalesce(max(game_index), 0) + 1, coalesce(p_min_index, 1)) into v_index from public.games;
  insert into public.games (game_index, played_on, player1, player2, winner, reason)
  values (v_index, p_played_on, trim(p_player1), trim(p_player2), trim(p_winner), coalesce(nullif(trim(p_reason), ''), 'Natural Win'));
  return v_index;
end $$;

create or replace function public.delete_game(p_password text, p_game_index integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_hash text;
begin
  select entry_password_hash into v_hash from private.settings where id;
  if v_hash is null or extensions.crypt(p_password, v_hash) <> v_hash then
    perform pg_sleep(1);
    raise exception 'wrong password' using errcode = '28P01';
  end if;
  delete from public.games where game_index = p_game_index;
end $$;

revoke all on function public.add_game(text, date, text, text, text, text, integer) from public;
revoke all on function public.delete_game(text, integer) from public;
grant execute on function public.add_game(text, date, text, text, text, text, integer) to anon, authenticated;
grant execute on function public.delete_game(text, integer) to anon, authenticated;

-- Set (or change) the entry password. Replace CHANGE-ME, then run. To change it later, run just this statement again.
insert into private.settings (id, entry_password_hash) values (true, extensions.crypt('CHANGE-ME', extensions.gen_salt('bf')))
on conflict (id) do update set entry_password_hash = excluded.entry_password_hash;
