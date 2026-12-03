import { ethers } from "ethers";

export const portalAbi = [
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function criarNoticia(string,string,uint8) returns (address)",
  "function finalizarNoticia(address)",
  "function emitirProximoLote(address)",
  "function resultados(address) view returns (bool finalizada, uint256 mediaEmCentesimos, uint256 somaNotasEmDecimos, uint256 totalAvaliacoes, uint256 proximaAvaliacao)",
  "event NoticiaCriada(address indexed noticia,address indexed autor,uint8 indexed categoria,string titulo)",
  "event NoticiaFinalizada(address indexed noticia,uint256 mediaEmCentesimos,uint256 totalAvaliacoes)",
  "event RecompensaEmitida(address indexed noticia,address indexed beneficiario,uint256 quantidade,bool recompensaDoAutor)"
];

export const noticiaAbi = [
  "function conteudo() view returns (string)",
  "function prazoVotacao() view returns (uint256)",
  "function jaAvaliou(address) view returns (bool)",
  "function avaliar(uint8)",
  "event NoticiaAvaliada(address indexed noticia,address indexed avaliador,uint8 notaEmDecimos)"
];

export const categoryNames = ["Geral", "Política", "Tecnologia", "Ciência", "Esportes", "Cultura"];
export const PAGE_SIZE = 5;
export const shortAddress = address => `${address.slice(0, 6)}…${address.slice(-4)}`;
export const pul = value => `${ethers.utils.formatUnits(value, 2).replace(".", ",")} PUL`;
export const nota = value => (Number(value) / 10).toLocaleString("pt-BR", {
  minimumFractionDigits: 1
});

const eventOrder = (a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex;
const BLOCK_RANGE = 2000;

async function queryEvents(contract, filter, from, to, limit = Infinity) {
  const events = [];
  for (let end = to; end >= from && events.length < limit; end -= BLOCK_RANGE) {
    const start = Math.max(from, end - BLOCK_RANGE + 1);
    const logs = await contract.queryFilter(filter, start, end);
    events.push(...logs.sort(eventOrder));
  }
  return events.slice(0, limit);
}

export async function loadPortal(session, category, requestedPage) {
  const { provider, portal, account, deploymentBlock } = session;
  const block = await provider.getBlock("latest");
  const { number, timestamp } = block;
  const atBlock = { blockTag: number };
  const [created, finalized, rewards, balance, supply] = await Promise.all([
    queryEvents(portal, portal.filters.NoticiaCriada(), deploymentBlock, number),
    queryEvents(portal, portal.filters.NoticiaFinalizada(), deploymentBlock, number, 20),
    queryEvents(portal, portal.filters.RecompensaEmitida(), deploymentBlock, number, 20),
    account ? portal.balanceOf(account, atBlock) : null,
    portal.totalSupply(atBlock)
  ]);

  const matching = created.filter(event => category === "all" || String(event.args.categoria) === category);
  const pageCount = Math.ceil(matching.length / PAGE_SIZE);
  const page = Math.min(requestedPage, Math.max(0, pageCount - 1));
  const news = await Promise.all(matching.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(async event => {
    const { noticia: address, autor, categoria, titulo } = event.args;
    const article = new ethers.Contract(address, noticiaAbi, provider);
    const [content, deadline, voted, result, ratings] = await Promise.all([
      article.conteudo(atBlock),
      article.prazoVotacao(atBlock),
      account ? article.jaAvaliou(account, atBlock) : false,
      portal.resultados(address, atBlock),
      queryEvents(article, article.filters.NoticiaAvaliada(), event.blockNumber, number)
    ]);
    return {
      address, author: autor, category: categoria, title: titulo, content, deadline: deadline.toNumber(),
      voted, result, ratings
    };
  }));

  const activities = [...created.slice(0, 20), ...finalized, ...rewards].sort(eventOrder).slice(0, 20);
  return { account, balance, supply, news, activities, timestamp, page, pageCount,
    ownCount: account ? created.filter(event => event.args.autor.toLowerCase() === account.toLowerCase()).length : 0 };
}
