// Run with the privileged account, after every migration:
//   node scripts/grant-app-user.cjs
require("dotenv").config();
const knex = require("knex");

const INSERT_ONLY = [
  "products",
  "batches",
  "batch_stage_logs",
  "batch_inputs",
  "batch_completions",
  "batch_recalls",
  "qc_checks",
  "material_lots",
  "material_lot_checks",
  "dispatches",
  "dispatch_lines",
  "stock_movements",
  "edit_log",
  "audit_log",
  "workflow_metadata",
  "merkle_anchors",
  "merkle_leaves",
  "anchor_events",
];
const READ_ONLY = [
  "permissions",
  "units",
  "domain_templates",
  "v_products",
  "v_batches",
];

async function main() {
  const {
    DB_HOST,
    DB_PORT,
    DB_NAME,
    DB_MIGRATOR_USER,
    DB_MIGRATOR_PASSWORD,
    DB_USER,
  } = process.env;
  const db = knex({
    client: "mysql2",
    connection: {
      host: DB_HOST,
      port: Number(DB_PORT ?? 3306),
      database: DB_NAME,
      user: DB_MIGRATOR_USER,
      password: DB_MIGRATOR_PASSWORD,
    },
  });
  const appHost = process.env.DB_APP_HOST ?? "localhost";
  try {
    const [rows] = await db.raw(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? AND table_name NOT LIKE 'knex%'",
      [DB_NAME],
    );
    for (const { name } of rows) {
      // anything not listed as restricted can also be updated
      const rights = READ_ONLY.includes(name)
        ? "SELECT"
        : INSERT_ONLY.includes(name)
        ? "SELECT, INSERT"
        : "SELECT, INSERT, UPDATE";
      await db.raw(`GRANT ${rights} ON ??.?? TO ?@?`, [
        DB_NAME,
        name,
        DB_USER,
        appHost,
      ]);
    }
    console.log(
      `Granted rights on ${rows.length} tables and views to ${DB_USER}`,
    );
  } finally {
    await db.destroy();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
