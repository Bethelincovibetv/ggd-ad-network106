import type { PostgrestError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

type RpcResponse<T> = {
  data: T | null;
  error: PostgrestError | null;
};

/**
 * Calls RPCs added after the checked-in generated schema types were created.
 * The database remains the source of truth for these function names and args.
 */
export const callRpc = async <T = unknown>(
  functionName: string,
  args: Record<string, unknown>,
): Promise<RpcResponse<T>> => {
  try {
    const res = await (supabase.rpc as any)(functionName, args);
    return res ?? { data: null, error: null };
  } catch (error) {
    return {
      data: null,
      error: (error as PostgrestError) || null,
    };
  }
};