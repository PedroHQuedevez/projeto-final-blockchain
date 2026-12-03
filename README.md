# Hardhat Boilerplate

This repository contains a sample project that you can use as the starting point
for your Ethereum project. It's also a great fit for learning the basics of
smart contract development.

This project is intended to be used with the
[Hardhat Beginners Tutorial](https://hardhat.org/tutorial), but you should be
able to follow it by yourself by reading the README and exploring its
`contracts`, `tests`, `scripts` and `frontend` directories.

## Quick start

The first things you need to do are cloning this repository and installing its
dependencies:

```sh
git clone https://github.com/NomicFoundation/hardhat-boilerplate.git
cd hardhat-boilerplate
npm install
```

Once installed, let's run Hardhat's testing network:

```sh
npx hardhat node
```

Then, on a new terminal, go to the repository's root folder and deploy the
Portal contract:

```sh
npx hardhat run scripts/deploy-portal.js --network localhost
```

The deploy script writes the official Portal address, chain ID and deployment block to
`frontend/public/portal-deployment.json`. In MetaMask, select the local Hardhat network (`http://127.0.0.1:8545`, chain ID `31337`) and import an account from
the Hardhat node. Then run the frontend:

```sh
cd frontend
npm install
npm start
```

Open [http://localhost:3000/](http://localhost:3000/) to read the news. Choose
**Conectar MetaMask** to publish, vote or finalize a poll. The frontend loads
the deployed Portal from the generated file. To
publish the frontend, run its build after generating that file for the target
network. Publish with one wallet and switch accounts in MetaMask to rate
the article with a different wallet. Once voting closes, use **Finalizar
votação** to issue the rewards. The activity section shows Portal events
and each article displays the votes from its own event logs.

## Deploy to Sepolia

In Bash, set the Sepolia RPC URL and a deployer key for a test wallet
funded with Sepolia ETH. Keep the private key out of source files.

```bash
read -r -s -p 'Sepolia RPC URL: ' SEPOLIA_RPC_URL; echo
read -r -s -p 'Sepolia deployer private key (0x...): ' SEPOLIA_DEPLOYER_KEY; echo
export SEPOLIA_RPC_URL SEPOLIA_DEPLOYER_KEY
npx hardhat run scripts/deploy-portal.js --network sepolia
unset SEPOLIA_RPC_URL SEPOLIA_DEPLOYER_KEY
```

Select Sepolia (chain ID 11155111) in MetaMask. The deploy updates the
frontend configuration. Rebuild the frontend if serving a production build.
Transaction fees use Sepolia ETH and Portal rewards use PUL.

## Publish the Sepolia frontend on Vercel

After deploying the Portal to Sepolia, use the public `address` and
`blockNumber` from `frontend/public/portal-deployment.json`. Import this
repository into Vercel, set **Root Directory** to `frontend`, and add these
build environment variables:

| Variable | Value |
| --- | --- |
| `REACT_APP_PORTAL_ADDRESS` | Portal address on Sepolia |
| `REACT_APP_PORTAL_DEPLOYMENT_BLOCK` | Deployment block number in decimal |

These values are public. Keep `SEPOLIA_RPC_URL` and
`SEPOLIA_DEPLOYER_KEY` in the deployer's local shell. The browser uses a public Sepolia RPC to read
news and the wallet's RPC to send transactions. To override the read endpoint,
set `REACT_APP_SEPOLIA_READ_RPC_URL` to a public browser-accessible URL.

You can also publish the current working copy from the repository root
using the Vercel CLI. This command reads the two public values from the
generated file and aborts if it describes a local deployment:

```bash
(
  set -e
  portal_address=$(node -e '
    const config = require("./frontend/public/portal-deployment.json");
    if (config.chainId !== 11155111) throw Error("Deploy the Portal to Sepolia first.");
    console.log(config.address);
  ')
  portal_block=$(node -p 'require("./frontend/public/portal-deployment.json").blockNumber')
  npx vercel --cwd frontend --prod \
    -b REACT_APP_PORTAL_ADDRESS="$portal_address" \
    -b REACT_APP_PORTAL_DEPLOYMENT_BLOCK="$portal_block"
)
```

Sign in to Vercel when prompted. The CLI prints the public deployment URL.
If you change the Portal address or deployment block in the Vercel dashboard,
redeploy the frontend to apply the new values.

## User Guide

You can find detailed instructions on using this repository and many tips in [its documentation](https://hardhat.org/tutorial).

- [Writing and compiling contracts](https://hardhat.org/tutorial/writing-and-compiling-contracts/)
- [Setting up the environment](https://hardhat.org/tutorial/setting-up-the-environment/)
- [Testing Contracts](https://hardhat.org/tutorial/testing-contracts/)
- [Setting up your wallet](https://hardhat.org/tutorial/boilerplate-project#how-to-use-it)
- [Hardhat's full documentation](https://hardhat.org/docs/)

For a complete introduction to Hardhat, refer to [this guide](https://hardhat.org/getting-started/#overview).

## What's Included?

This repository uses our recommended hardhat setup, by using our [`@nomicfoundation/hardhat-toolbox`](https://hardhat.org/hardhat-runner/plugins/nomicfoundation-hardhat-toolbox). When you use this plugin, you'll be able to:

- Deploy and interact with your contracts using [ethers.js](https://docs.ethers.io/v5/) and the [`hardhat-ethers`](https://hardhat.org/hardhat-runner/plugins/nomiclabs-hardhat-ethers) plugin.
- Test your contracts with [Mocha](https://mochajs.org/), [Chai](https://chaijs.com/) and our own [Hardhat Chai Matchers](https://hardhat.org/hardhat-chai-matchers) plugin.
- Interact with Hardhat Network with our [Hardhat Network Helpers](https://hardhat.org/hardhat-network-helpers).
- Verify the source code of your contracts with the [hardhat-etherscan](https://hardhat.org/hardhat-runner/plugins/nomiclabs-hardhat-etherscan) plugin.
- Get metrics on the gas used by your contracts with the [hardhat-gas-reporter](https://github.com/cgewecke/hardhat-gas-reporter) plugin.
- Measure your tests coverage with [solidity-coverage](https://github.com/sc-forks/solidity-coverage).

This project also includes [a sample frontend/Dapp](./frontend), which uses [Create React App](https://github.com/facebook/create-react-app).

## Troubleshooting

- `Invalid nonce` errors: if you are seeing this error on the `npx hardhat node`
  console, try resetting your Metamask account. This will reset the account's
  transaction history and also the nonce. Open Metamask, click on your account
  followed by `Settings > Advanced > Clear activity tab data`.

## Setting up your editor

[Hardhat for Visual Studio Code](https://hardhat.org/hardhat-vscode) is the official Hardhat extension that adds advanced support for Solidity to VSCode. If you use Visual Studio Code, give it a try!

## Getting help and updates

If you need help with this project, or with Hardhat in general, please read [this guide](https://hardhat.org/hardhat-runner/docs/guides/getting-help) to learn where and how to get it.

For the latest news about Hardhat, [follow us on Twitter](https://twitter.com/HardhatHQ), and don't forget to star [our GitHub repository](https://github.com/NomicFoundation/hardhat)!

**Happy _building_!**
