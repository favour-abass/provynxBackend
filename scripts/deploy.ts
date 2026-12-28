import { mkdir, writeFile } from "node:fs/promises";
import hre, { network } from "hardhat";

const { ethers, networkName } = await network.create();

const [deployer] = await ethers.getSigners();
// Public address of the backend wallet. Falls back to the deployer.
const signerAddress = process.env.SIGNER_ADDRESS ?? deployer.address;

console.log(`Deploying to ${networkName} from ${deployer.address}`);
const registry = await ethers.deployContract("AnchorRegistry", [signerAddress]);
await registry.waitForDeployment();

const { abi } = await hre.artifacts.readArtifact("AnchorRegistry");
const { chainId } = await ethers.provider.getNetwork();

const deployment = {
  contract: "AnchorRegistry",
  network: networkName,
  chainId: Number(chainId),
  address: await registry.getAddress(),
  deploymentTx: registry.deploymentTransaction()?.hash,
  owner: deployer.address,
  signer: signerAddress,
  deployedAt: new Date().toISOString(),
  abi,
};

const dir = "contracts/deployments";
await mkdir(dir, { recursive: true });
await writeFile(
  `${dir}/${networkName}.json`,
  JSON.stringify(deployment, null, 2),
);

console.log(`Deployed at ${deployment.address}`);
console.log(`Saved ${dir}/${networkName}.json`);
