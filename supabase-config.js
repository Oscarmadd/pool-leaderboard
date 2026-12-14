// From Supabase: Project Settings > API (or the Connect button) > Project URL and the anon / publishable key.
// Both are meant to be public: the row level security in supabase/setup.sql is what protects the data.
// Leave url empty to turn accounts and comments off.
export const supabaseUrl = "";
export const supabaseKey = "";
// Supabase logins need an email, so each player name becomes <name>@<this domain>. No email is ever sent.
export const loginDomain = "players.pool-leaderboard.app";
