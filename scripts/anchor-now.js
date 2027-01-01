// Developer tool: runs the nightly job immediately. It is not available to users.
//   node scripts/anchor-now.js --local     local chain and test database
//   node scripts/anchor-now.js --testnet   your .env settings (uses today's one anchor)
import { createContext } from "../src/config/context.js";
import { lagosDate, runNightlyAnchoring } from "../src/anchoring/nightlyJob.js";

const local = process.argv.includes("--local");
if (!local && !process.argv.includes("--testnet")) {
  console.error("Choose --local or --testnet");
  process.exit(1);
}

const context = createContext({ local });
try {
  console.log(`Anchoring ${context.database} on ${context.network}, label ${lagosDate()}`);
  const results = await runNightlyAnchoring(context);
  console.table(results);
  if (results.some((r) => r.result === "error")) process.exitCode = 1;
} finally {
  await context.db.destroy();
}