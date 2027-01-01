// Adds one test company with a released batch to the TEST database.
import { randomUUID } from "node:crypto";
import { createContext } from "../src/config/context.js";
import { forTenant } from "../src/repositories/tenantRepository.js";

const { db, database } = createContext({ local: true });
try {
  const unit = await db("units").first();
  if (!unit) throw new Error(`Run the seeds on ${database} first`);
  const tag = Date.now().toString();
  const [tenantId] = await db("tenants").insert({
    tenantName: `Test ${tag}`,
    tenantSlug: `test-${tag}`,
    uuid: randomUUID(),
  });
  const [userId] = await db("users").insert({
    tenantId,
    fullName: "Test User",
    email: `${tag}@test.local`,
    passwordHash: "not-a-login",
  });
  const repo = forTenant(db, tenantId);
  const now = () => ({ clientUuid: randomUUID(), occurredAt: new Date() });

  const [categoryId] = await repo
    .table("categories")
    .create({ categoryName: "Test category" });
  const [productId] = await repo
    .table("products")
    .create({
      categoryId,
      baseUnitId: unit.unitId,
      productName: "Test water",
      size: "50cl",
    });
  const [batchId] = await repo.table("batches").create({
    ...now(),
    productId,
    createdById: userId,
    batchNumber: "TEST-1",
    qrCodeHash: randomUUID(),
    manufactureDate: "2026-12-31",
    expiryDate: "2027-12-31",
    expectedYield: 100,
  });
  await repo.completeBatch({
    ...now(),
    batchId,
    completedById: userId,
    actualYield: 100,
  });
  await repo.recordQcDecision({
    ...now(),
    batchId,
    decidedById: userId,
    results: { pH: 7.1 },
    decision: "released",
  });
  console.log({ tenantId, productId, batchId });
} finally {
  await db.destroy();
}
