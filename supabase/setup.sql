-- Pool leaderboard: player accounts and comments on games.
-- Run once in Supabase: SQL Editor > New query > paste all of this > Run.

-- One profile per login, tied to a player name on the leaderboard. A name can only be claimed once.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  player text not null unique check (char_length(player) between 1 and 80),
  created_at timestamptz not null default now()
);

-- Comments on a game, by its GameIndex in games.csv.
create table if not exists public.comments (
  id bigint generated always as identity primary key,
  game integer not null check (game > 0),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  player text not null,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists comments_game_idx on public.comments (game);

alter table public.profiles enable row level security;
alter table public.comments enable row level security;

-- Anyone can see which names are taken and read comments.
drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select to anon, authenticated using (true);
drop policy if exists "claim your own profile" on public.profiles;
create policy "claim your own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));

drop policy if exists "comments are public" on public.comments;
create policy "comments are public" on public.comments for select to anon, authenticated using (true);
drop policy if exists "post as yourself" on public.comments;
create policy "post as yourself" on public.comments for insert to authenticated
  with check (user_id = (select auth.uid())
    and player = (select p.player from public.profiles p where p.id = (select auth.uid())));
drop policy if exists "delete your own comments" on public.comments;
create policy "delete your own comments" on public.comments for delete to authenticated using (user_id = (select auth.uid()));

-- API access (the project was created without automatic grants).
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.comments to anon, authenticated;
grant insert (id, player) on public.profiles to authenticated;
grant insert (game, player, body) on public.comments to authenticated;
grant delete on public.comments to authenticated;
