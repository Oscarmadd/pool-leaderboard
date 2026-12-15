# Pool leaderboard

A one-page leaderboard for our 1v1 pool games: win %, Elo ratings, head to head, how games end and games per day.

## Adding games

The easiest way: open the **Matches** tab on the site and use **Log a game** (needs the entry password, see below). Games logged there are saved in Supabase and numbered after the last game in `games.csv`.

You can still add rows to `games.csv` by hand:

Add a row to `games.csv` (you can edit it right on github.com, from your phone too: open the file, tap the pencil, add a line at the bottom, Commit changes). Columns:

```
GameIndex,Date,Player 1,Player 2,Winning Player,Reason for Game End
27,2026-12-15,Oscar Madden,Stef Iskos,Oscar Madden,Natural Win
```

Dates can be `2026-12-15` or `15/12/2026`. The winner must be spelled exactly like one of the two players. The page updates a minute or so after the commit.

## Accounts and comments

Players can log in with their name and a password, see their own stats under **My account**, and comment on any game. This uses a free Supabase project:

1. In Supabase, open **SQL Editor**, paste all of `supabase/setup.sql` and click **Run**.
2. **Authentication > Sign In / Providers > Email**: turn **Confirm email** off and save (logins use made-up addresses, so no email can be confirmed).
3. Put the **Project URL** and the **anon / publishable key** (Project Settings > API) into `supabase-config.js`.

A name can only be claimed once. If someone grabs the wrong name, delete their row in **Table Editor > profiles** and their user in **Authentication > Users**. There's no "forgot password" because there are no real emails: delete the user the same way and they can sign up again.

### Logging games on the site

Run `supabase/games.sql` once in the Supabase SQL Editor, after changing `CHANGE-ME` on its last line to the entry password your group will share. To change the password later, run just that last statement again with the new one. Anyone with the password can log or remove a site-logged game; games in `games.csv` can only be changed on GitHub.
