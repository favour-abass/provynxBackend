// Reads ORIGINAL rows (never the views) in the shape that leaf.js expects.
import { RECORD_TYPES, toLeaf } from "./leaf.js";

export async function loadRecord(db, tenantId, type, sourceId) {
  const { table, key } = RECORD_TYPES[type];
  const row = await db(table)
    .where({ tenantId, [key]: sourceId })
    .first();
  if (row && type === "dispatch") {
    row.lines = await db("dispatch_lines").where({
      tenantId,
      dispatchId: sourceId,
    });
  }
  return row;
}

export async function loadLeaf(db, tenantId, type, sourceId) {
  const row = await loadRecord(db, tenantId, type, sourceId);
  return row ? { ...toLeaf(type, row), sourceType: type, sourceId } : null;
}
