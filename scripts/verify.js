// node scripts/verify.js <tenantId> <type> <id> [--local]
// type: product, batch, stage_log, qc_check, batch_input, batch_completion, dispatch ...
import { createContext } from "../src/config/context.js";
import { createVerificationService } from "../src/anchoring/verificationService.js";

const [tenantId, type, id] = process.argv.slice(2);
if (!tenantId || !type || !id) {
  console.error(
    "Usage: node scripts/verify.js <tenantId> <type> <id> [--local]",
  );
  process.exit(1);
}

const context = createContext({ local: process.argv.includes("--local") });
try {
  const tenant = await context
    .db("tenants")
    .where({ tenantId: Number(tenantId) })
    .first();
  if (!tenant) throw new Error("Tenant not found");
  const service = createVerificationService(context);
  console.log(
    `${type} ${id}: ${await service.verifyEntity(tenant, type, Number(id))}`,
  );
} finally {
  await context.db.destroy();
}
