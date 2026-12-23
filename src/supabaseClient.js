import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://vlvuwsjvzgzdfhnqbsoy.supabase.co/rest/v1/'
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_KTJh4-Vs6NpOkWwyP8Y8eg_LaC8LiOJ'

export const supabase = createClient(supabaseUrl, supabaseKey)
