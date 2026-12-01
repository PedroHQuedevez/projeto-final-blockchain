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
- Votação commit–reveal de −5 a +5: a nota é comprometida durante a primeira fase e revelada depois. Cada carteira vota uma vez; o autor não pode votar.
- Mediana final após pelo menos 3 votos revelados e recompensas Pulitzer proporcionais à proximidade da nota com essa mediana, limitadas ao orçamento reservado para a notícia.
- Histórico indexado dos eventos `NoticiaCriada`, `VotoComprometido`, `NotaRevelada`, `VotacaoFinalizada`, `RecompensaPaga`, `GorjetaEnviada` e de emissão de tokens.

O Portal inicia com 10.000 Pulitzer na tesouraria de recompensas; cada nova notícia reserva 100 Pulitzer. O dono pode fazer novos aportes e configurar os períodos de compromisso e revelação (5 minutos cada por padrão; configuração aplicável somente a notícias futuras). Para receber recompensas, a notícia precisa de pelo menos 3 votos revelados. Cada recompensa deve ser reivindicada em até 7 dias após a finalização; depois, o saldo restante volta a ficar disponível na tesouraria.

O segredo do voto é guardado no armazenamento local do navegador. Não limpe os dados do site nem troque de navegador/dispositivo antes de revelar; sem o segredo, o voto não pode ser revelado nem receber recompensa. O commit esconde a nota até a fase de revelação. Quando alguém revela, sua nota individual fica pública na blockchain, mesmo que a interface oculte a mediana até a finalização. O consenso não comprova que uma notícia é verdadeira ou falsa.

As categorias on-chain são, nesta ordem: Geral, Política, Tecnologia, Ciência, Esportes e Cultura. Para incluir categorias novas, preserve os valores existentes do enum. Categorias, votações e recompensas são definidas no contrato; alterações exigem implantar uma nova versão do Portal e conectar o frontend ao novo endereço.

O endereço do Portal fica salvo no armazenamento local do navegador. A aplicação usa a rede selecionada na carteira e lê os eventos desde o início do histórico disponível no RPC.
