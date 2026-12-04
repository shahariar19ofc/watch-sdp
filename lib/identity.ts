import { createClient } from "@supabase/supabase-js";
import { transaction, type Tx } from "./database.ts";
import {
  digest,
  token,
  hashPassword,
  matches,
  email,
  password,
  str,
  requireThat,
  homeFor,
  type User,
  type Row,
  ShopError,
} from "./security.ts";
export type Identity = { session?: string; guest?: string };
export type Actor = { user: User | null; owner: string };
export async function actor(t: Tx, c: Identity): Promise<Actor> {
  const row = c.session
    ? await t.one(
        "SELECT p.id,p.name,p.email,p.role,p.permissions,p.phone FROM profiles p JOIN sessions s ON s.user_id=p.id WHERE s.hash=$1 AND s.expires>now() AND p.active",
        [digest(c.session)],
      )
    : null;
  return {
    user: (row || null) as User | null,
    owner: row ? "u:" + row.id : "g:" + (c.guest || "unassigned"),
  };
}
export async function throttle(key: string, max = 20) {
  const entry = await transaction((t) =>
    t.one(
      "INSERT INTO attempts VALUES($1,1,now()+interval '10 minutes') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN attempts.until_at<now() THEN 1 ELSE attempts.count+1 END,until_at=CASE WHEN attempts.until_at<now() THEN excluded.until_at ELSE attempts.until_at END RETURNING count",
      [digest(key)],
    ),
  );
  requireThat(
    entry!.count <= max,
    "Too many attempts. Try again in ten minutes.",
    429,
  );
}
function provider() {
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_PUBLISHABLE_KEY;
  requireThat(
    Boolean(url) === Boolean(key),
    "Configure both Supabase authentication settings.",
    503,
  );
  return url && key
    ? createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
}
export async function authAction(t: Tx, action: string, b: Row, c: Identity) {
  const a = await actor(t, c);
  if (action === "logout") {
    await t.q("DELETE FROM sessions WHERE hash=$1", [digest(c.session || "")]);
    return { clear: true, redirect: "/" };
  }
  if (action === "password") {
    requireThat(a.user, "Sign in to change your password.", 401);
    const p = await t.one("SELECT password_hash FROM profiles WHERE id=$1", [
      a.user.id,
    ]);
    requireThat(
      !provider(),
      "Use the recovery email to update your Supabase password.",
    );
    requireThat(
      await matches(str(200).parse(b.current), p!.password_hash),
      "Current password is incorrect.",
    );
    await t.q("UPDATE profiles SET password_hash=$1 WHERE id=$2", [
      await hashPassword(password.parse(b.password)),
      a.user.id,
    ]);
    await t.q("DELETE FROM sessions WHERE user_id=$1 AND hash<>$2", [
      a.user.id,
      digest(c.session || ""),
    ]);
    return { message: "Password updated." };
  }
  const emailValue = email.parse(b.email);
  const remote = provider();
  if (action === "recover") {
    if (remote) {
      const result = await remote.auth.resetPasswordForEmail(emailValue, {
        redirectTo:
          (process.env.WATCH_ZONE_PUBLIC_ORIGIN || "http://localhost:3000") +
          "/reset-password",
      });
      if (result.error)
        throw new ShopError("The recovery service is unavailable.", 503);
      return { message: "Check your email for a recovery link." };
    }
    const key = str(200).parse(b.recovery);
    const row = await t.one(
      "SELECT id FROM profiles WHERE email=$1 AND recovery_hash=$2 AND active",
      [emailValue, digest(key)],
    );
    requireThat(row, "Email or recovery key is incorrect.", 403);
    const next = token();
    await t.q(
      "UPDATE profiles SET password_hash=$1,recovery_hash=$2 WHERE id=$3",
      [await hashPassword(password.parse(b.password)), digest(next), row.id],
    );
    await t.q("DELETE FROM sessions WHERE user_id=$1", [row.id]);
    return {
      message: "Password reset. Save your new recovery key.",
      recovery: next,
    };
  }
  let p = await t.one("SELECT * FROM profiles WHERE email=$1", [emailValue]);
  let recovery: string | undefined;
  const pwd = password.parse(b.password);
  if (action === "register" || action === "invite.accept") {
    const name = str(100).parse(b.name);
    let role = "customer",
      permissions: string[] = [];
    if (action === "invite.accept") {
      const invite = await t.one(
        "SELECT * FROM invitations WHERE hash=$1 AND email=$2 AND NOT used AND expires>now() FOR UPDATE",
        [digest(str(180).parse(b.invite)), emailValue],
      );
      requireThat(invite, "Invitation is invalid or expired.");
      role = invite.role;
      permissions = invite.permissions;
      await t.q("UPDATE invitations SET used=true WHERE hash=$1", [
        invite.hash,
      ]);
    }
    requireThat(
      !p,
      "This email is already registered. Sign in or recover access.",
      409,
    );
    if (remote) {
      const result = await remote.auth.signUp({
        email: emailValue,
        password: pwd,
      });
      requireThat(
        !result.error && result.data.user,
        "Registration could not be completed.",
      );
      requireThat(
        result.data.user.identities?.length,
        "Sign in to your existing account.",
      );
      p = await t.one(
        "INSERT INTO profiles(id,name,email,role,permissions) VALUES($1,$2,$3,$4,$5) RETURNING *",
        [result.data.user.id, name, emailValue, role, permissions],
      );
      if (!result.data.session)
        return {
          message: "Check your email to verify your account before signing in.",
        };
    } else {
      recovery = token();
      p = await t.one(
        "INSERT INTO profiles(name,email,password_hash,recovery_hash,role,permissions) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
        [
          name,
          emailValue,
          await hashPassword(pwd),
          digest(recovery),
          role,
          permissions,
        ],
      );
    }
  } else {
    if (remote) {
      const v = await remote.auth.signInWithPassword({
        email: emailValue,
        password: pwd,
      });
      requireThat(
        v.data.user && p?.id === v.data.user.id,
        "Email or password is incorrect.",
        401,
      );
    } else
      requireThat(
        p && (await matches(pwd, p.password_hash)),
        "Email or password is incorrect.",
        401,
      );
  }
  requireThat(p?.active, "This account is unavailable.", 403);
  const session = token();
  await t.q("INSERT INTO sessions VALUES($1,$2,now()+interval '7 days')", [
    digest(session),
    p.id,
  ]);
  const old = "g:" + c.guest,
    newOwner = "u:" + p.id;
  if (c.guest) {
    await t.q(
      "INSERT INTO cart_items(owner,product_id,quantity) SELECT $2,product_id,quantity FROM cart_items WHERE owner=$1 ON CONFLICT(owner,product_id) DO UPDATE SET quantity=least(99,cart_items.quantity+excluded.quantity)",
      [old, newOwner],
    );
    await t.q("DELETE FROM cart_items WHERE owner=$1", [old]);
    await t.q(
      "INSERT INTO wishlist_items(owner,product_id,saved_price,saved_stock) SELECT $2,product_id,saved_price,saved_stock FROM wishlist_items WHERE owner=$1 ON CONFLICT DO NOTHING",
      [old, newOwner],
    );
    await t.q("DELETE FROM wishlist_items WHERE owner=$1", [old]);
    await t.q("INSERT INTO measurement_requests SELECT product_id,kind,$2 FROM measurement_requests WHERE owner=$1 ON CONFLICT DO NOTHING",[old,newOwner]);
    await t.q("DELETE FROM measurement_requests WHERE owner=$1",[old]);
    await t.q("UPDATE gift_polls SET owner=$2 WHERE owner=$1",[old,newOwner]);
    await t.q("INSERT INTO gift_votes SELECT poll_id,product_id,$2 FROM gift_votes WHERE voter=$1 ON CONFLICT DO NOTHING",[old,newOwner]);
    await t.q("DELETE FROM gift_votes WHERE voter=$1",[old]);
  }
  return { session, redirect: homeFor(p.role), recovery };
}
