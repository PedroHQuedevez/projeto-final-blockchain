# Portal de Notícias — frontend

Aplicação React para conectar uma carteira Ethereum e usar o contrato `Portal`.

## Iniciar

1. Na raiz do projeto, compile e implante `Portal` na rede escolhida. Em desenvolvimento local, execute `npx hardhat node` e, em outro terminal, implante com `npx hardhat run scripts/deploy-portal.js --network localhost`.
2. Na pasta `frontend`, execute `npm install` e `npm start`.
3. Abra `http://localhost:3000`, conecte a MetaMask à mesma rede e cole o endereço de `Portal` mostrado pelo deploy.

No Hardhat local, importe uma das contas exibidas pelo comando `npx hardhat node` na MetaMask para ter ETH de teste e receber a oferta inicial de tokens. Não use as chaves dessas contas em redes públicas.

## Funcionalidades

- Saldo da carteira conectada, oferta total emitida do Pulitzer, quantidade de notícias publicadas por essa carteira e gorjetas para autores.
- Publicação categorizada de notícias, filtro por categoria e listagem paginada (5 notícias por página, das mais recentes para as mais antigas) com autor e endereço do contrato clonado.
- Avaliações de −5 a +5 (0 neutro), uma por carteira em cada notícia, com média e histórico dos votos. Notas negativas permitem sinalizar conteúdo falso ou problemático.
- Histórico indexado dos eventos `NoticiaCriada`, `NoticiaAvaliada`, `GorjetaEnviada` e de emissão de tokens consultando os logs da rede.

As categorias on-chain são, nesta ordem: Geral, Política, Tecnologia, Ciência, Esportes e Cultura. Para incluir categorias novas, preserve os valores existentes do enum. Categorias e escala de avaliação são definidas no contrato; alterações exigem implantar uma nova versão do Portal e conectar o frontend ao novo endereço.

O endereço do Portal fica salvo no armazenamento local do navegador. A aplicação usa a rede selecionada na carteira e lê os eventos desde o início do histórico disponível no RPC.
