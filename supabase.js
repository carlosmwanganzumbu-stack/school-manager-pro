
import { createClient } from
    'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://pczkmvfltmaygbypqvwv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_-sQh5P3NzHkziefmlUQxGg_l8bZRzIH';

export const isSupabaseConfigured =
    SUPABASE_URL.startsWith('https://') &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_URL.includes('COLLE_ICI') &&
    !SUPABASE_ANON_KEY.includes('COLLE_ICI');

export const supabase = isSupabaseConfigured
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true,
            storage: window.localStorage
        }
    })
    : null;
