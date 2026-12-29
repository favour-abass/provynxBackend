const PRODUCTION = ["materials.receive", "batch.create", "stage.log", "trace.view"];
const roles = [
  { name: "Admin", permissions: "all" },
  { name: "Production Operator", permissions: PRODUCTION },
  { name: "QC Officer", permissions: ["stage.log", "qc.decide", "trace.view", "reports.handle"] },
  { name: "Store and Dispatch", permissions: ["materials.receive", "dispatch.create", "stock.adjust", "trace.view"] },
];

const template = (templateName, categories, stageList) => ({
  templateName,
  definition: JSON.stringify({
    roles,
    categories,
    stages: stageList.map(([name, role], i) => ({ name, role, position: i + 1 })),
  }),
});
const make = "Production Operator", check = "QC Officer", store = "Store and Dispatch";

const templates = [
  template("Water", ["Sachet water", "Bottled water"], [
    ["Water sourcing", make], ["Treatment and filtration", make],
    ["Filling and sealing", make], ["Quality testing", check], ["Packing", store],
  ]),
  template("Packaged food", ["Snacks", "Flours and powders", "Cereals"], [
    ["Raw material preparation", make], ["Processing", make],
    ["Packaging and labelling", make], ["Quality inspection", check], ["Storage", store],
  ]),
  template("Cosmetics", ["Skin care", "Hair care", "Soaps"], [
    ["Weighing", make], ["Mixing", make],
    ["Filling and labelling", make], ["Quality testing", check], ["Storage", store],
  ]),
  template("Beverages", ["Juices", "Local drinks"], [
    ["Ingredient preparation", make], ["Blending", make], ["Pasteurisation", make],
    ["Bottling", make], ["Quality testing", check], ["Storage", store],
  ]),
];

exports.seed = async function (knex) {
  await knex("domain_templates").insert(templates)
    .onConflict("templateName").ignore();
};
