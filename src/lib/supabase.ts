import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  "";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

let client: SupabaseClient | undefined;

function getClient(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error("Supabase 환경 변수가 설정되지 않았습니다.");
  }

  client ??= createClient(supabaseUrl, supabaseKey);
  return client;
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, property) {
    const currentClient = getClient();
    const value = Reflect.get(currentClient, property, currentClient);
    return typeof value === "function" ? value.bind(currentClient) : value;
  },
});

export async function ensureSupabaseUser() {
  const current = await supabase.auth.getSession();
  if (current.error) throw current.error;
  if (current.data.session?.user) return current.data.session.user;

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  if (!data.user) throw new Error("Supabase 익명 사용자 인증에 실패했습니다.");
  return data.user;
}

