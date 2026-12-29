const types = (list) =>
  `ALTER TABLE merkle_leaves MODIFY sourceType ENUM(${list.map((t) => `'${t}'`).join(",")}) NOT NULL`;
const before = ["stage_log", "edit", "qc_check", "dispatch"];

exports.up = (knex) => knex.raw(types([...before, "batch_input"]));
exports.down = (knex) => knex.raw(types(before));