require("@nomicfoundation/hardhat-toolbox");

// The next line is part of the sample project, you don't need it in your
// project. It imports a Hardhat task definition, that can be used for
// testing the frontend.
require("./tasks/faucet");

const sepoliaUrl = process.env.SEPOLIA_RPC_URL;
const sepoliaKey = process.env.SEPOLIA_DEPLOYER_KEY;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: "0.8.17",
  networks: sepoliaUrl ? {
    sepolia: {
      url: sepoliaUrl,
      chainId: 11155111,
      accounts: sepoliaKey ? [sepoliaKey] : [],
    },
  } : {},
};
