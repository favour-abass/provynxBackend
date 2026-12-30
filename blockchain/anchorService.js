// The only code that talks to the AnchorRegistry contract.
import { Contract, JsonRpcProvider, Wallet, id } from "ethers";

const TRANSIENT = ["NETWORK_ERROR", "TIMEOUT", "SERVER_ERROR"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// for reads only: sending is never retried blindly
export async function withRetry(
  task,
  { attempts = 4, baseDelayMs = 2000 } = {},
) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (!TRANSIENT.includes(error.code) || attempt === attempts) throw error;
      await sleep(baseDelayMs * 2 ** (attempt - 1));
    }
  }
}

export function createAnchorService({
  rpcUrl,
  privateKey,
  address,
  abi,
  confirmations = 1,
  timeoutMs = 180000,
}) {
  const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
  const registry = new Contract(address, abi, new Wallet(privateKey, provider));
  const ids = (tenantUuid, periodLabel) => [id(tenantUuid), id(periodLabel)];

  // null means nothing is anchored under this label
  const getRoot = (tenantUuid, periodLabel) =>
    withRetry(async () => {
      const [tenant, period] = ids(tenantUuid, periodLabel);
      if (!(await registry.isAnchored(tenant, period))) return null;
      const { root, recordCount } = await registry.getRoot(tenant, period);
      return { root, recordCount: Number(recordCount) };
    });

  async function send(tenantUuid, periodLabel, root, recordCount) {
    const tx = await registry.anchorRoot(
      ...ids(tenantUuid, periodLabel),
      root,
      recordCount,
    );
    return tx.hash;
  }

  // "confirmed", "failed", "waiting" (not mined yet) or "unknown" (never arrived)
  async function check(txHash) {
    try {
      const receipt = await provider.waitForTransaction(
        txHash,
        confirmations,
        timeoutMs,
      );
      if (receipt)
        return {
          state: receipt.status === 1 ? "confirmed" : "failed",
          blockNumber: receipt.blockNumber,
        };
    } catch (error) {
      if (error.code !== "TIMEOUT") throw error;
    }
    const known = await withRetry(() => provider.getTransaction(txHash));
    return { state: known ? "waiting" : "unknown" };
  }

  return { getRoot, send, check };
}
