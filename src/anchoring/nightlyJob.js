// One run a night, at 23:55 Lagos time. One Merkle root per company.
import cron from "node-cron";
import { RECORD_TYPES } from "./leaf.js";
import { buildTree } from "./merkle.js";
import { loadLeaf } from "./records.js";

export const lagosDate = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(now); // YYYY-MM-DD

const event = (db, anchor, name, extra = {}) =>
  db("anchor_events").insert({
    tenantId: anchor.tenantId,
    anchorId: anchor.anchorId,
    event: name,
    ...extra,
  });

// finish anchors left over from an earlier run, before sending anything new
async function reconcile(db, chain, tenant) {
  const open = await db("merkle_anchors as a")
    .where("a.tenantId", tenant.tenantId)
    .whereNotExists(
      db("anchor_events as e")
        .whereRaw("e.anchorId = a.anchorId")
        .whereIn("e.event", ["confirmed", "failed"]),
    )
    .select("a.*");
  for (const anchor of open) {
    const onChain = await chain.getRoot(tenant.uuid, anchor.periodLabel);
    const sent = await db("anchor_events")
      .where({ anchorId: anchor.anchorId, event: "sent" })
      .first();
    if (onChain?.root === anchor.merkleRoot) {
      await event(db, anchor, "confirmed", { txHash: sent?.txHash });
      continue;
    }
    const result = sent ? await chain.check(sent.txHash) : { state: "unknown" };
    if (result.state === "waiting") continue; // its records stay reserved
    await event(db, anchor, "failed", {
      txHash: sent?.txHash,
      message: `not on chain (${result.state})`,
    });
  }
}

// records with no leaf, or only leaves belonging to failed anchors
async function pendingLeaves(db, tenantId) {
  const leaves = [];
  for (const [type, { table, key }] of Object.entries(RECORD_TYPES)) {
    const rows = await db(`${table} as r`)
      .where("r.tenantId", tenantId)
      .whereNotExists(
        db("merkle_leaves as l")
          .whereRaw("l.sourceType = ? AND l.sourceId = r.??", [type, key])
          .whereNotExists(
            db("anchor_events as e")
              .whereRaw("e.anchorId = l.anchorId")
              .where("e.event", "failed"),
          ),
      )
      .select(`r.${key} as sourceId`);
    for (const { sourceId } of rows)
      leaves.push(await loadLeaf(db, tenantId, type, sourceId));
  }
  return leaves;
}

async function anchorTenant(db, chain, tenant, periodLabel) {
  await reconcile(db, chain, tenant);
  if (await chain.getRoot(tenant.uuid, periodLabel))
    return "label already used";
  const leaves = await pendingLeaves(db, tenant.tenantId);
  if (leaves.length === 0) return "nothing pending";

  const { root, proofs } = buildTree(leaves);
  // saved BEFORE sending, so a crash cannot lose what was sent
  const anchor = await db.transaction(async (trx) => {
    const tenantId = tenant.tenantId;
    const [anchorId] = await trx("merkle_anchors").insert({
      tenantId,
      periodLabel,
      merkleRoot: root,
      recordCount: leaves.length,
    });
    await trx.batchInsert(
      "merkle_leaves",
      proofs.map((p) => ({
        tenantId,
        anchorId,
        sourceType: p.sourceType,
        sourceId: p.sourceId,
        dataHash: p.dataHash,
        leafHash: p.leafHash,
        proof: JSON.stringify(p.proof),
      })),
      200,
    );
    return { tenantId, anchorId };
  });

  const txHash = await chain.send(
    tenant.uuid,
    periodLabel,
    root,
    leaves.length,
  );
  await event(db, anchor, "sent", { txHash });
  const { state, blockNumber } = await chain.check(txHash);
  if (state === "confirmed")
    await event(db, anchor, "confirmed", { txHash, blockNumber });
  if (state === "failed")
    await event(db, anchor, "failed", { txHash, blockNumber });
  return state;
}

export async function runNightlyAnchoring({ db, chain, now = new Date() }) {
  const periodLabel = lagosDate(now);
  const results = [];
  for (const tenant of await db("tenants").select("tenantId", "uuid")) {
    try {
      results.push({
        tenantId: tenant.tenantId,
        result: await anchorTenant(db, chain, tenant, periodLabel),
      });
    } catch (error) {
      // one company's failure does not stop the others; its records stay pending
      console.error(
        `Anchoring failed for tenant ${tenant.tenantId}: ${error.message}`,
      );
      results.push({ tenantId: tenant.tenantId, result: "error" });
    }
  }
  return results;
}

export const scheduleNightlyAnchoring = (deps) =>
  cron.schedule(
    "55 23 * * *",
    () => runNightlyAnchoring(deps).catch(console.error),
    {
      timezone: "Africa/Lagos",
    },
  );
