const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { ethers, network } = require("hardhat");

async function main() {
  const Portal = await ethers.getContractFactory("Portal");
  const portal = await Portal.deploy();
  const receipt = await portal.deployTransaction.wait();
  console.log(`Portal deployed at: ${portal.address}`);
  console.log(`News template: ${await portal.noticiaTemplate()}`);
  console.log(`Owner: ${await portal.owner()}`);

  if (network.name !== "hardhat") {
    const { chainId } = await ethers.provider.getNetwork();
    const configPath = path.join(__dirname, "../frontend/public/portal-deployment.json");
    const deployment = { chainId, address: portal.address, blockNumber: receipt.blockNumber };
    await writeFile(configPath, JSON.stringify(deployment, null, 2) + "\n");
    console.log(`Frontend configuration written to: ${configPath}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
