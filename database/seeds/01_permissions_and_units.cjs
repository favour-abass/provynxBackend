const permissions = [
  ["users.manage", "Add users and assign roles"],
  ["roles.manage", "Create roles and set their permissions"],
  ["workflow.manage", "Configure stages, categories and attributes"],
  ["products.manage", "Create and edit products"],
  ["materials.receive", "Record suppliers and raw material lots"],
  ["batch.create", "Create production batches"],
  ["stage.log", "Record a production stage"],
  ["qc.decide", "Release or reject a batch"],
  ["dispatch.create", "Record goods leaving the business"],
  ["stock.adjust", "Record damage, samples and returns"],
  ["reports.handle", "Handle and escalate reports"],
  ["trace.view", "Trace batches and run recall reports"],
  ["audit.view", "View edit and audit logs"],
];
const units = ["g", "kg", "ml", "L", "piece", "sachet", "pouch", "bottle", "jar", "bag", "carton", "pack", "dozen"];

exports.seed = async function (knex) {
  // safe to run again: existing codes are left alone
  await knex("permissions")
    .insert(permissions.map(([code, description]) => ({ code, description })))
    .onConflict("code").ignore();
  await knex("units")
    .insert(units.map((code) => ({ code })))
    .onConflict("code").ignore();
};
