const tenantColumn = (table) =>
  table
    .integer("tenantId")
    .unsigned()
    .notNullable()
    .references("tenantId")
    .inTable("tenants");

const sameTenant = (table, column, parent, parentColumn = column) =>
  table
    .foreign(["tenantId", column])
    .references(["tenantId", parentColumn])
    .inTable(parent);

exports.up = async function (knex) {
  await knex.schema.createTable("merkle_anchors", (table) => {
    table.increments("anchorId");
    tenantColumn(table);
    table.string("periodLabel", 20).notNullable(); // e.g. "2026-12-28"
    table.string("merkleRoot", 66).notNullable();
    table.integer("recordCount").unsigned().notNullable();
    table.string("txHash", 66);
    table.integer("blockNumber").unsigned();
    table
      .enum("status", ["pending", "confirmed", "failed"])
      .notNullable()
      .defaultTo("pending");
    table.dateTime("anchoredAt");
    table.unique(["tenantId", "periodLabel"]); // the contract allows one anchor per period
    table.unique(["tenantId", "anchorId"]);
  });

  await knex.schema.createTable("merkle_leaves", (table) => {
    table.increments("leafId");
    tenantColumn(table);
    table.integer("anchorId").unsigned().notNullable();
    table
      .enum("sourceType", ["stage_log", "edit", "qc_check", "dispatch"])
      .notNullable();
    table.integer("sourceId").unsigned().notNullable();
    table.string("dataHash", 66).notNullable();
    table.string("leafHash", 66).notNullable();
    table.json("proof").notNullable();
    table.unique(["sourceType", "sourceId"]); // a record is anchored once
    sameTenant(table, "anchorId", "merkle_anchors");
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists("merkle_leaves");
  await knex.schema.dropTableIfExists("merkle_anchors");
};
