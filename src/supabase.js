import { createClient } from "@supabase/supabase-js";

// ▼▼▼ ここをSupabaseの「Project URL」と「anon public」キーに書き換えてください ▼▼▼
const SUPABASE_URL = "https://your-project.supabase.co";
const SUPABASE_ANON_KEY = "your-anon-public-key";
// ▲▲▲ ここまで ▲▲▲

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
