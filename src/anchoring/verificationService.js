// Does the database still match what was anchored?
// Result: "verified", "tampered" or "pending" (not anchored yet).
import { ENTITIES, asText } from "../repositories/tenantRepository.js";
import { RECORD_TYPES } from "./leaf.js";
import { buildTree, verifyProof } from "./merkle.js";
import { loadLeaf } from "./records.js";

const asJson = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const combine = (results) =>
  results.includes("tampered")
    ? "tampered"
    : results.includes("pending")
    ? "pending"
    : "verified";

export function createVerificationService({ db, chain }) {
  const confirmed = (tenantId) =>
    db("merkle_anchors as a")
      .where("a.tenantId", tenantId)
      .whereExists(
        db("anchor_events as e")
          .whereRaw("e.anchorId = a.anchorId")
          .where("e.event", "confirmed"),
      );

  async function verifyRecord({ tenantId, uuid }, type, sourceId) {
    const stored = await confirmed(tenantId)
      .join("merkle_leaves as l", "l.anchorId", "a.anchorId")
      .where({ "l.sourceType": type, "l.sourceId": sourceId })
      .select("l.proof", "a.periodLabel")
      .first();
    if (!stored) return "pending";

    const leaf = await loadLeaf(db, tenantId, type, sourceId); // recomputed from the database
    if (!leaf) return "tampered";
    // a network error throws, so it is never reported as tampering
    const onChain = await chain.getRoot(uuid, stored.periodLabel);
    if (!onChain) return "tampered";
    return verifyProof(onChain.root, leaf, asJson(stored.proof))
      ? "verified"
      : "tampered";
  }

  // a record, every correction to it, and what each correction says the original was
  async function verifyEntity(tenant, entityType, entityId) {
    const entity = ENTITIES[entityType];
    const row = await db(entity.table)
      .where({ tenantId: tenant.tenantId, [entity.key]: entityId })
      .first();
    if (!row) return "tampered";
    const edits = await db("edit_log")
      .where({ tenantId: tenant.tenantId, entityType, entityId })
      .orderBy("editId");

    const results = [];
    if (RECORD_TYPES[entityType])
      results.push(await verifyRecord(tenant, entityType, entityId));
    if (entityType === "dispatch_line")
      results.push(await verifyRecord(tenant, "dispatch", row.dispatchId));
    for (const edit of edits) {
      if (edit.ogValue !== asText(entity.fields[edit.field], row[edit.field]))
        return "tampered";
      results.push(await verifyRecord(tenant, "edit", edit.editId));
    }
    return combine(results);
  }

  // rebuilds a whole night's root, which also exposes removed records or leaves
  async function verifyAnchor({ tenantId, uuid }, anchorId) {
    const anchor = await confirmed(tenantId)
      .where("a.anchorId", anchorId)
      .first();
    if (!anchor) return "pending";
    const stored = await db("merkle_leaves").where({ tenantId, anchorId });
    const leaves = [];
    for (const l of stored)
      leaves.push(await loadLeaf(db, tenantId, l.sourceType, l.sourceId));
    const onChain = await chain.getRoot(uuid, anchor.periodLabel);
    const matches =
      onChain &&
      leaves.length === onChain.recordCount &&
      leaves.every(Boolean) &&
      buildTree(leaves).root === onChain.root;
    return matches ? "verified" : "tampered";
  }

  return { verifyRecord, verifyEntity, verifyAnchor };
}
