# Pool leaderboard

A one-page leaderboard for our 1v1 pool games: win %, Elo ratings, head to head, how games end and games per day.

## Adding games

Add a row to `games.csv` (you can edit it right on github.com, from your phone too: open the file, tap the pencil, add a line at the bottom, Commit changes). Columns:

```
GameIndex,Date,Player 1,Player 2,Winning Player,Reason for Game End
27,2026-12-15,Oscar Madden,Stef Iskos,Oscar Madden,Natural Win
```

Dates can be `2026-12-15` or `15/12/2026`. The winner must be spelled exactly like one of the two players. The page updates a minute or so after the commit.
