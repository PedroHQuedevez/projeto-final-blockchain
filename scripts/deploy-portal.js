const { ethers } = require("hardhat");

async function main() {
  const Portal = await ethers.getContractFactory("Portal");
  const portal = await Portal.deploy();
  await portal.deployed();
  console.log(`Portal deployed at: ${portal.address}`);
  console.log(`News template: ${await portal.noticiaTemplate()}`);
  console.log(`Owner: ${await portal.owner()}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
