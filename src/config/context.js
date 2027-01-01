// The app's database and blockchain connections, shared by the server and scripts.
import "dotenv/config";
import { readFileSync } from "node:fs";
import knex from "knex";
import { createAnchorService } from "../../blockchain/anchorService.js";

export function createContext({ local = false } = {}) {
  const env = process.env;
  // a local run has its own database, so test anchors never mix with real ones
  const database = local ? env.TEST_DB_NAME ?? "provynx_test" : env.DB_NAME;
  const network = local ? "localhost" : env.CHAIN_NETWORK || "sepolia";
  const rpcUrl = local ? "http://127.0.0.1:8545" : env.ALCHEMY_SEPOLIA_ENDPOINT;
  const privateKey = local
    ? env.LOCAL_ANCHOR_PRIVATE_KEY
    : env.SEPOLIA_PRIVATE_KEY;
  if (!database || !network || !rpcUrl || !privateKey) {
    throw new Error("Database or chain settings are missing from .env");
  }

  const db = knex({
    client: "mysql2",
    connection: {
      host: env.DB_HOST,
      port: Number(env.DB_PORT || 3306),
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database,
      timezone: "Z",
      dateStrings: ["DATE"],
    },
  });
  const { address, abi } = JSON.parse(
    readFileSync(`contracts/deployments/${network}.json`, "utf8"),
  );
  const chain = createAnchorService({ rpcUrl, privateKey, address, abi });
  return { db, chain, database, network };
}
