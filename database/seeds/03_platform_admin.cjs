const bcrypt = require("bcryptjs");

exports.seed = async function (knex) {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
    throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in .env");
  }

  await knex("users")
    .insert({
      tenantId: null,
      fullName: "Platform Admin",
      email: ADMIN_EMAIL.toLowerCase(),
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
      isPlatformAdmin: true,
    })
    .onConflict("email").ignore();
};
