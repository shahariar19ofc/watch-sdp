import { transaction } from "../lib/database.ts";
import { email, hashPassword, token, requireThat } from "../lib/security.ts";
import { createClient } from "@supabase/supabase-js";
const address = email.parse(process.argv[2]);
const name = process.argv.slice(3).join(" ") || "Store owner";
const password = token();
await transaction(async (t) => {
  await t.q("SELECT pg_advisory_xact_lock(9246817)");
  requireThat(
    !(await t.one("SELECT 1 FROM profiles WHERE role='super-admin'")),
    "An owner account already exists.",
  );
  if (process.env.SUPABASE_URL) {
    requireThat(
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      "Supply a server-only service role key for this bootstrap command.",
    );
    const client = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } },
    );
    const result = await client.auth.admin.createUser({
      email: address,
      password,
      email_confirm: true,
    });
    requireThat(
      result.data.user,
      "Unable to create the owner in Supabase Auth.",
    );
    await t.q(
      "INSERT INTO profiles(id,email,name,role) VALUES($1,$2,$3,'super-admin')",
      [result.data.user.id, address, name],
    );
  } else
    await t.q(
      "INSERT INTO profiles(email,name,password_hash,role) VALUES($1,$2,$3,'super-admin')",
      [address, name, await hashPassword(password)],
    );
});
console.log(
  "Owner created. Store the generated password privately.\n" +
    address +
    "\n" +
    password,
);
process.exit(0);
