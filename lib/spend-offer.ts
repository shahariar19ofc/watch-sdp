import { z } from "zod";
import type { Tx } from "./database.ts";
import { requireThat } from "./security.ts";

export type SpendTier = { minimum: number; percent: number };

export async function readSpendOffer(t: Tx) {
  const row = await t.one("SELECT tiers,revision FROM spend_offer WHERE singleton");
  return { tiers: row!.tiers as SpendTier[], revision: Number(row!.revision) };
}

export function spendOffer(subtotal: number, tiers: SpendTier[]) {
  const tier = tiers.findLast(candidate => subtotal >= candidate.minimum);
  const next = tiers.find(candidate => subtotal < candidate.minimum) ?? null;
  return { tier: tier ?? null, next, amount: tier ? Math.floor(subtotal * tier.percent / 100) : 0 };
}

export async function saveSpendOffer(t: Tx, tiersInput: unknown, revisionInput: unknown) {
  const tiers = z.array(z.object({
    minimum: z.number().int().min(1).max(99999999),
    percent: z.number().int().min(1).max(100),
  })).max(20).parse(tiersInput).sort((a,b) => a.minimum - b.minimum);
  for (let i=1; i<tiers.length; i++) {
    requireThat(tiers[i].minimum > tiers[i-1].minimum && tiers[i].percent > tiers[i-1].percent,
      "Each higher spending limit must have a higher percentage. Use each limit once.");
  }
  const revision = z.number().int().positive().parse(revisionInput);
  const saved = await t.one("UPDATE spend_offer SET tiers=$1::jsonb,revision=revision+1 WHERE singleton AND revision=$2 RETURNING revision",
    [JSON.stringify(tiers), revision]);
  requireThat(saved, "Another staff member changed these tiers. Reload the page before editing.", 409);
}
