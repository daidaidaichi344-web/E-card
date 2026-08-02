import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://mzgtldcdkvqlzfwmgfmf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_kbQLtcsM6QLZ_4ssvfQxuw_LsX3kdw_";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
