require("dotenv").config();

module.exports = {
  development: {
    client: "mysql2",
    connection: {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT),
      user: process.env.DB_MIGRATOR_USER,
      password: process.env.DB_MIGRATOR_PASSWORD,
      database: process.env.DB_NAME,
      timezone: "Z",
      dateStrings: ["DATE"],
    },
    seeds: { directory: "./database/seeds" },
    migrations: {
      directory: "./database/migrations",
      tableName: "knexMigrations",
    },
  },
};
