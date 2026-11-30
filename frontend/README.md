# Portal de Notícias — frontend

Aplicação React para conectar uma carteira Ethereum e usar o contrato `Portal`.

## Iniciar

1. Na raiz do projeto, compile e implante `Portal` na rede escolhida. Em desenvolvimento local, execute `npx hardhat node` e, em outro terminal, implante com `npx hardhat run scripts/deploy-portal.js --network localhost`.
2. Na pasta `frontend`, execute `npm install` e `npm start`.
3. Abra `http://localhost:3000`, conecte a MetaMask à mesma rede e cole o endereço de `Portal` mostrado pelo deploy.

No Hardhat local, importe uma das contas exibidas pelo comando `npx hardhat node` na MetaMask para ter ETH de teste e receber a oferta inicial de tokens. Não use as chaves dessas contas em redes públicas.

## Funcionalidades

- Saldo e oferta total do token Pulitzer (`PORTAL`) e gorjetas para autores de notícias.
- Publicação de notícias e listagem com autor e endereço do contrato clonado.
- Avaliações de 1 a 5 estrelas, uma por carteira em cada notícia, com média e histórico dos votos.
- Histórico indexado dos eventos `NoticiaCriada`, `NoticiaAvaliada`, `GorjetaEnviada` e de emissão de tokens consultando os logs da rede.

O endereço do Portal fica salvo no armazenamento local do navegador. A aplicação usa a rede selecionada na carteira e lê os eventos desde o início do histórico disponível no RPC.
