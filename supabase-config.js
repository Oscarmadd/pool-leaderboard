// From Supabase: Project Settings > API (or the Connect button) > Project URL and the anon / publishable key.
// Both are meant to be public: the row level security in supabase/setup.sql is what protects the data.
// Leave url empty to turn accounts and comments off.
export const supabaseUrl = "https://wbediixreghahncxapou.supabase.co";
export const supabaseKey = "sb_publishable_AdQfebm8ZEOUobGQag2cEw_FEpjNn2u";
// Supabase logins need an email, so each player name becomes <name>@<this domain>. No email is ever sent.
export const loginDomain = "players.pool-leaderboard.app";
