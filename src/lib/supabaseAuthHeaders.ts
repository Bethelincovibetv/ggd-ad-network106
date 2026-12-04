import { supabase } from '@/integrations/supabase/client';

/**
 * Returns Authorization headers with the current authenticated user's Supabase JWT.
 */
export async function getSupabaseAuthHeaders(
  extraHeaders: Record<string, string> = {}
): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) {
      return {
        ...extraHeaders,
        Authorization: `Bearer ${token}`,
      };
    }
  } catch {
    // Non-fatal fallback
  }
  return { ...extraHeaders };
}
