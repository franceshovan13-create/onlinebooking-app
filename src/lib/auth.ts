import { supabase } from './supabase';

export const logout = () => supabase.auth.signOut();
