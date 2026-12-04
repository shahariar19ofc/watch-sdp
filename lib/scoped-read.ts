import type { Tx } from "./database.ts";
import type { Actor } from "./identity.ts";
// This NOLOGIN role gets read-only grants and RLS evaluates the verified identity.
export async function scopedRead<T>(t: Tx, a: Actor, fn: () => Promise<T>) {
  await t.q(
    "SELECT set_config('wz.user_id',$1,true),set_config('wz.owner',$2,true)",
    [a.user?.id || "", a.owner],
  );
  await t.q("SET LOCAL ROLE wz_reader");
  const result = await fn();
  await t.q("RESET ROLE");
  return result;
}
