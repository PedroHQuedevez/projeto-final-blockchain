# Portal Pulitzer

DApp desenvolvida para a disciplina INF17402 — Blockchains e Smart Contracts. O Portal permite ler, publicar e avaliar notícias. A leitura é pública. Para publicar, avaliar ou finalizar uma votação, é preciso conectar a MetaMask.

- [Aplicação publicada na Vercel](https://portal-pulitzer.vercel.app)
- [Contrato Portal na Sepolia](https://sepolia.etherscan.io/address/0x64f4F6Ce863F47735D6dc48759Ab215aA5969C97)

## Funcionamento

Cada publicação abre uma votação de cinco minutos. Cada carteira pode dar uma nota de 0,1 a 5,0, em passos de 0,1. A carteira do autor fica impedida de avaliar a própria notícia. A avaliação não debita Pulitzer.

Depois do prazo, qualquer carteira pode chamar a finalização. O Portal emite para o autor a média das notas em PUL e recompensa cada avaliador conforme a distância entre sua nota e a média. A recompensa do avaliador é calculada numa escala de 0,10 a 1,00 PUL. Sem votos, o Portal finaliza a notícia sem emitir tokens. Cada transação de pagamento processa até 50 avaliadores. Se restarem pagamentos, outra transação continua do último índice processado.

O Pulitzer (PUL) é um ERC-20 com duas casas decimais. As transações na Sepolia usam ETH de teste para pagar o gás.

## Estrutura do código

| Caminho | Responsabilidade |
| --- | --- |
| [`contracts/Portal.sol`](contracts/Portal.sol) | Implementa o ERC-20, cria um clone de `Noticia` por publicação, registra seu endereço e consulta o clone para calcular e emitir as recompensas. O modifier `somenteNoticiaRegistrada` valida a notícia nas operações de finalização e pagamento. |
| [`contracts/Noticia.sol`](contracts/Noticia.sol) | Guarda o conteúdo, o autor, o prazo e os votos. O modifier `initializer` permite configurar cada clone uma única vez. |
| [`frontend/src/components/Dapp.js`](frontend/src/components/Dapp.js) | Interface React para ler notícias, conectar a MetaMask, publicar, avaliar e finalizar votações. |
| [`frontend/src/components/portal.js`](frontend/src/components/portal.js) | Integração com os contratos via ethers.js. Consulta os eventos `NoticiaCriada`, `NoticiaAvaliada`, `NoticiaFinalizada` e `RecompensaEmitida` para montar a lista de notícias, as avaliações e o histórico da interface. |
| [`scripts/deploy-portal.js`](scripts/deploy-portal.js) | Implanta o Portal e grava o endereço, o ID da rede e o bloco de implantação em `frontend/public/portal-deployment.json`. |
| [`test/`](test/) | Testes Hardhat, Mocha e Chai para clones, regras de votação, recompensas, pagamento em lotes e transferências ERC-20. |

## Execução local

Na raiz do repositório:

```bash
npm ci
npm ci --prefix frontend
npm test
```

Em um terminal, inicie a rede local:

```bash
npx hardhat node
```

Em outro terminal, implante o Portal e inicie o frontend:

```bash
npx hardhat run scripts/deploy-portal.js --network localhost
npm --prefix frontend start
```

Abra [localhost:3000](http://localhost:3000). Para enviar transações, use a rede Hardhat Local na MetaMask, com RPC `http://127.0.0.1:8545`, ID `31337` e símbolo `ETH`. Importe duas contas de teste do nó para publicar com uma e avaliar com a outra.

## Deploy na Sepolia e publicação na Vercel

Exporte `SEPOLIA_RPC_URL` e `SEPOLIA_DEPLOYER_KEY` no terminal. Use uma carteira de teste abastecida com ETH da Sepolia e mantenha a chave privada fora do repositório.

```bash
npx hardhat run scripts/deploy-portal.js --network sepolia
```

Na Vercel, use `frontend` como **Root Directory** e configure as variáveis de build abaixo com os dados gerados pelo deploy:

| Variável | Valor |
| --- | --- |
| `REACT_APP_PORTAL_ADDRESS` | Endereço do Portal na Sepolia |
| `REACT_APP_PORTAL_DEPLOYMENT_BLOCK` | Número do bloco de implantação |

O frontend usa um RPC público para leitura e a carteira para enviar transações. Na MetaMask, selecione **Sepolia**, ID `11155111`.
