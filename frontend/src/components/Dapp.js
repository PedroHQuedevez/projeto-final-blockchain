import React, { useCallback, useEffect, useRef, useState } from "react";
import { ethers } from "ethers";
import "./Dapp.css";

const explorerBases = {
  1: "https://etherscan.io",
  10: "https://optimistic.etherscan.io",
  56: "https://bscscan.com",
  97: "https://testnet.bscscan.com",
  137: "https://polygonscan.com",
  8453: "https://basescan.org",
  42161: "https://arbiscan.io",
  11155111: "https://sepolia.etherscan.io"
};
const categoryNames = ["Geral", "Política", "Tecnologia", "Ciência", "Esportes", "Cultura"];
const NEWS_PAGE_SIZE = 5;
const formatRating = rating => rating > 0 ? `+${rating}` : `${rating}`;
const votingPhase = (item, timestamp) => item.finalized
  ? "finalized"
  : timestamp < item.commitDeadline ? "commit"
    : timestamp < item.revealDeadline ? "reveal" : "finalize";
const rewardBudget = ethers.utils.parseEther("100");
const voteStorageKey = (chain, portal, news, voter) =>
  `portal-vote:${chain}:${portal.toLowerCase()}:${news.toLowerCase()}:${voter.toLowerCase()}`;
const portalAbi = [
  "function name() view returns (string)", "function symbol() view returns (string)",
  "function votingVersion() view returns (uint8)",
  "function decimals() view returns (uint8)", "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function criarNoticia(string,string,uint8) returns (address)", "function totalNoticias() view returns (uint256)",
  "function noticiaPorIndice(uint256) view returns (address)", "function noticiaTemplate() view returns (address)",
  "function owner() view returns (address)", "function darGorjeta(address,uint256)",
  "function saldoDisponivelRecompensas() view returns (uint256)", "function fundarRecompensas(uint256)",
  "function commitPeriod() view returns (uint256)", "function revealPeriod() view returns (uint256)",
  "function configurarPeriodosVotacao(uint256,uint256)",
  "event NoticiaCriada(address indexed noticia,address indexed autor,uint8 indexed categoria,string titulo)",
  "event Transfer(address indexed from,address indexed to,uint256 value)",
  "event GorjetaEnviada(address indexed noticia,address indexed remetente,address indexed autor,uint256 quantidade)",
  "event RecompensaPaga(address indexed noticia,address indexed avaliador,uint256 quantidade)"
];
const noticiaAbi = [
  "function titulo() view returns (string)", "function conteudo() view returns (string)",
  "function categoria() view returns (uint8)",
  "function autor() view returns (address)", "function totalVotos() view returns (uint256)",
  "function jaComprometeu(address) view returns (bool)", "function jaRevelou(address) view returns (bool)",
  "function recompensaReivindicada(address) view returns (bool)", "function commitDeadline() view returns (uint256)",
  "function revealDeadline() view returns (uint256)", "function rewardClaimDeadline() view returns (uint256)",
  "function rewardPoolRemaining() view returns (uint256)", "function votacaoFinalizada() view returns (bool)",
  "function totalPesoRecompensas() view returns (uint256)", "function mediana() view returns (int8)", "function comprometerVoto(bytes32)",
  "function revelarVoto(int8,bytes32)", "function finalizarVotacao()", "function reivindicarRecompensa()",
  "function liberarRecompensasExpiradas()",
  "event NotaRevelada(address indexed noticia,address indexed avaliador,int8 nota)"
];

export function Dapp() {
  const [provider, setProvider] = useState();
  const [signer, setSigner] = useState();
  const [chainId, setChainId] = useState();
  const [account, setAccount] = useState("");
  const [walletAccounts, setWalletAccounts] = useState([]);
  const [portalAddress, setPortalAddress] = useState(localStorage.getItem("portalAddress") || "");
  const [addressInput, setAddressInput] = useState(portalAddress);
  const [selectedContractAddress, setSelectedContractAddress] = useState("");
  const [portal, setPortal] = useState();
  const [token, setToken] = useState({ name: "Pulitzer", symbol: "Pulitzer", decimals: 18 });
  const [balance, setBalance] = useState("0");
  const [supply, setSupply] = useState("0");
  const [rewardTreasury, setRewardTreasury] = useState("0");
  const [commitPeriod, setCommitPeriod] = useState(300);
  const [revealPeriod, setRevealPeriod] = useState(300);
  const [chainTimestamp, setChainTimestamp] = useState(0);
  const [displayChainTimestamp, setDisplayChainTimestamp] = useState(0);
  const [myNewsCount, setMyNewsCount] = useState(0);
  const [owner, setOwner] = useState("");
  const [news, setNews] = useState([]);
  const [totalNews, setTotalNews] = useState(0);
  const [matchingNewsCount, setMatchingNewsCount] = useState(0);
  const [newsPage, setNewsPage] = useState(0);
  const [loadingNews, setLoadingNews] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [activities, setActivities] = useState([]);
  const [txHash, setTxHash] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [validatingContract, setValidatingContract] = useState(false);
  const [switchingWallet, setSwitchingWallet] = useState(false);
  const [transactionPending, setTransactionPending] = useState(false);
  const transactionLock = useRef(false);

  useEffect(() => {
    if (!chainTimestamp) return undefined;
    const syncedAt = Date.now();
    const timer = window.setInterval(() => {
      setDisplayChainTimestamp(chainTimestamp + Math.floor((Date.now() - syncedAt) / 1000));
    }, 1000);
    setDisplayChainTimestamp(chainTimestamp);
    return () => window.clearInterval(timer);
  }, [chainTimestamp]);

  const load = useCallback(async (p, user, address, requestedPage = 0, requestedCategory = "all") => {
    setLoadingNews(true);
    try {
      if (!ethers.utils.isAddress(address)) throw new Error("Informe o endereço válido do contrato Portal.");
      if (await p.getCode(address) === "0x") {
        throw new Error("Não há contrato neste endereço na rede atual. Confira a rede da carteira e o endereço do Portal implantado.");
      }
      const c = new ethers.Contract(address, portalAbi, user);
      const activeAccount = await user.getAddress();
      const network = await p.getNetwork();
      const [name, symbol, version, decimals, bal, total, contractOwner, count, created, transfers, tips, availableRewards, commitSeconds, revealSeconds, latestBlock, rewardsPaid] = await Promise.all([
        c.name(), c.symbol(), c.votingVersion(), c.decimals(), c.balanceOf(activeAccount), c.totalSupply(), c.owner(),
        c.totalNoticias(), c.queryFilter(c.filters.NoticiaCriada()), c.queryFilter(c.filters.Transfer()),
        c.queryFilter(c.filters.GorjetaEnviada()), c.saldoDisponivelRecompensas(),
        c.commitPeriod(), c.revealPeriod(), p.getBlock("latest"), c.queryFilter(c.filters.RecompensaPaga())
      ]);
      if (name !== "Pulitzer" || symbol !== "Pulitzer" || Number(version) !== 1) {
        throw new Error("Este contrato não oferece suporte à votação commit–reveal. Implante a versão atualizada e conecte o novo endereço.");
      }
      const matchingEntries = requestedCategory === "all"
        ? null
        : created.filter(e => Number(e.args.categoria) === Number(requestedCategory));
      const newsCount = matchingEntries ? matchingEntries.length : count.toNumber();
      const lastPage = Math.max(0, Math.ceil(newsCount / NEWS_PAGE_SIZE) - 1);
      const page = Math.min(Math.max(0, Math.floor(requestedPage)), lastPage);
      const endIndex = newsCount - page * NEWS_PAGE_SIZE;
      const startIndex = Math.max(0, endIndex - NEWS_PAGE_SIZE);
      const indexes = Array.from({ length: endIndex - startIndex }, (_, i) => endIndex - i - 1);
      const addresses = matchingEntries
        ? matchingEntries.slice(startIndex, endIndex).reverse().map(e => e.args.noticia)
        : await Promise.all(indexes.map(i => c.noticiaPorIndice(i)));
      const items = await Promise.all(addresses.map(async newsAddress => {
        const n = new ethers.Contract(newsAddress, noticiaAbi, user);
        const [title, content, author, votes, committed, revealed, claimed, commitEnd, revealEnd, claimEnd, poolRemaining, totalWeight, finalized, category] = await Promise.all([
          n.titulo(), n.conteudo(), n.autor(), n.totalVotos(), n.jaComprometeu(activeAccount), n.jaRevelou(activeAccount),
          n.recompensaReivindicada(activeAccount), n.commitDeadline(), n.revealDeadline(), n.rewardClaimDeadline(),
          n.rewardPoolRemaining(), n.totalPesoRecompensas(), n.votacaoFinalizada(), n.categoria()
        ]);
        const [median, ratings] = await Promise.all([
          finalized ? n.mediana() : Promise.resolve(null),
          n.queryFilter(n.filters.NotaRevelada())
        ]);
        return {
          address: newsAddress, title, content, author, category, votes: votes.toNumber(),
          committed, revealed, claimed, commitDeadline: commitEnd.toNumber(), revealDeadline: revealEnd.toNumber(),
          claimDeadline: claimEnd.toNumber(), poolRemaining, totalWeight, finalized, median, ratings:
            ratings.map(e => ({ voter: e.args.avaliador, grade: e.args.nota, block: e.blockNumber }))
        };
      }));
      setProvider(p); setSigner(user); setPortal(c); setAccount(activeAccount);
      setChainId(network.chainId);
      setWalletAccounts(await p.listAccounts());
      setPortalAddress(address); setAddressInput(address); localStorage.setItem("portalAddress", address);
      setToken({ name, symbol, decimals }); setBalance(ethers.utils.formatUnits(bal, decimals));
      setSupply(ethers.utils.formatUnits(total, decimals)); setOwner(contractOwner);
      setRewardTreasury(ethers.utils.formatUnits(availableRewards, decimals));
      setCommitPeriod(commitSeconds.toNumber()); setRevealPeriod(revealSeconds.toNumber());
      setChainTimestamp(latestBlock.timestamp);
      setMyNewsCount(created.filter(e => e.args.autor.toLowerCase() === activeAccount.toLowerCase()).length);
      setTotalNews(count.toNumber()); setMatchingNewsCount(newsCount); setNewsPage(page); setNews(items);
      setActivities([
        ...created.map(e => ({ type: "Notícia criada", detail: `${e.args.titulo} · ${categoryNames[e.args.categoria]}`, address: e.args.noticia, block: e.blockNumber })),
        ...transfers.filter(e => e.args.from === ethers.constants.AddressZero).map(e => ({ type: "Tokens emitidos", detail: `${ethers.utils.formatUnits(e.args.value, decimals)} ${symbol}`, address: e.args.to, block: e.blockNumber })),
        ...tips.map(e => ({ type: "Gorjeta enviada", detail: `${ethers.utils.formatUnits(e.args.quantidade, decimals)} ${symbol}`, address: e.args.autor, block: e.blockNumber })),
        ...items.flatMap(item => item.ratings.map(r => ({
          type: "Voto revelado",
          detail: item.finalized ? `Nota ${formatRating(r.grade)} / 5` : "Nota revelada; resultado oculto até a finalização",
          address: item.address,
          block: r.block
        }))),
        ...rewardsPaid.map(e => ({ type: "Recompensa distribuída", detail: `${ethers.utils.formatUnits(e.args.quantidade, decimals)} ${symbol}`, address: e.args.avaliador, block: e.blockNumber }))
      ].sort((a,b) => b.block-a.block).slice(0, 20));
    } finally {
      setLoadingNews(false);
    }
  }, []);

  useEffect(() => {
    if (!window.ethereum) return;
    const onAccounts = async accounts => {
      setWalletAccounts(accounts);
      if (!accounts.length) { setAccount(""); setPortal(undefined); setSigner(undefined); return; }
      try { const p = new ethers.providers.Web3Provider(window.ethereum); await load(p, p.getSigner(accounts[0]), portalAddress, newsPage, categoryFilter); } catch (e) { setError(e.message); }
    };
    const onChain = () => window.location.reload();
    window.ethereum.on("accountsChanged", onAccounts); window.ethereum.on("chainChanged", onChain);
    return () => { window.ethereum.removeListener("accountsChanged", onAccounts); window.ethereum.removeListener("chainChanged", onChain); };
  }, [load, portalAddress, newsPage, categoryFilter]);

  async function connectContract() {
    const address = addressInput.trim();
    setError("");
    setNotice("");
    setSelectedContractAddress("");
    if (!ethers.utils.isAddress(address)) {
      setError("Informe um endereço válido para o contrato Portal.");
      return;
    }
    setValidatingContract(true);
    try {
      const p = new ethers.providers.Web3Provider(window.ethereum);
      if (await p.getCode(address) === "0x") {
        throw new Error("Não há contrato neste endereço na rede atual. Confira a rede da carteira e o endereço implantado.");
      }
      const contract = new ethers.Contract(address, portalAbi, p);
      const [name, symbol] = await Promise.all([contract.name(), contract.symbol()]);
      if (name !== "Pulitzer" || symbol !== "Pulitzer") {
        throw new Error("O endereço informado não corresponde ao contrato Pulitzer.");
      }
      let version;
      try {
        version = await contract.votingVersion();
      } catch {
        throw new Error("Este contrato antigo não oferece commit–reveal. Implante a versão atualizada e conecte o novo endereço.");
      }
      if (Number(version) !== 1) {
        throw new Error("O endereço informado não corresponde à versão do Portal com votação commit–reveal.");
      }
      setSelectedContractAddress(address);
      setNotice("Contrato Portal conectado. Agora conecte sua carteira.");
    } catch (e) { setError(readError(e)); }
    finally { setValidatingContract(false); }
  }
  async function connectWallet() {
    const address = addressInput.trim();
    setError("");
    setNotice("");
    if (!selectedContractAddress || address !== selectedContractAddress) {
      setSelectedContractAddress("");
      setError("Conecte primeiro o contrato Portal usando o botão acima.");
      return;
    }
    setConnecting(true);
    try {
      const p = new ethers.providers.Web3Provider(window.ethereum);
      const accounts = await p.send("eth_requestAccounts", []);
      if (!accounts.length) throw new Error("Nenhuma carteira foi autorizada.");
      await load(p, p.getSigner(accounts[0]), selectedContractAddress, newsPage, categoryFilter);
    } catch (e) { setError(readError(e)); }
    finally { setConnecting(false); }
  }
  async function selectWallet(address) {
    setError("");
    setNotice("");
    setSwitchingWallet(true);
    try {
      const p = new ethers.providers.Web3Provider(window.ethereum);
      const accounts = await p.listAccounts();
      if (!accounts.some(connected => connected.toLowerCase() === address.toLowerCase())) {
        throw new Error("Essa carteira não está autorizada para este aplicativo. Use “Trocar carteira” para autorizá-la.");
      }
      await load(p, p.getSigner(address), portalAddress, newsPage, categoryFilter);
    } catch (e) { setError(readError(e)); }
    finally { setSwitchingWallet(false); }
  }
  async function requestWalletAccess() {
    setError("");
    setNotice("");
    setSwitchingWallet(true);
    try {
      await window.ethereum.request({
        method: "wallet_requestPermissions",
        params: [{ eth_accounts: {} }]
      });
      const p = new ethers.providers.Web3Provider(window.ethereum);
      const accounts = await p.listAccounts();
      if (!accounts.length) throw new Error("Nenhuma carteira foi autorizada.");
      setWalletAccounts(accounts);
      const nextAccount = accounts.find(connected => connected.toLowerCase() === account.toLowerCase()) || accounts[0];
      await load(p, p.getSigner(nextAccount), portalAddress, newsPage, categoryFilter);
    } catch (e) { setError(readError(e)); }
    finally { setSwitchingWallet(false); }
  }
  async function transact(action, pageAfterTransaction = newsPage) {
    if (transactionLock.current) return false;
    transactionLock.current = true;
    setTransactionPending(true);
    setError(""); setNotice(""); setTxHash("");
    try {
      const tx = await action();
      setTxHash(tx.hash);
      await tx.wait();
      setNotice("Transação confirmada.");
      try {
        await load(provider, signer, portalAddress, pageAfterTransaction, categoryFilter);
      } catch (refreshError) {
        setError(`Transação confirmada, mas não foi possível atualizar os dados: ${readError(refreshError)}`);
      }
      return true;
    } catch (e) {
      setNotice("");
      setError(readError(e));
      return false;
    } finally {
      transactionLock.current = false;
      setTransactionPending(false);
    }
  }
  async function submitNews(e) {
    e.preventDefault();
    if (transactionLock.current) return;
    const form = e.currentTarget;
    const fields = new FormData(form);
    const category = Number(fields.get("category"));
    if (!Number.isInteger(category) || category < 0 || category >= categoryNames.length) {
      setError("Selecione uma categoria válida.");
      return;
    }
    if (ethers.utils.parseUnits(rewardTreasury, token.decimals).lt(rewardBudget)) {
      setError("A tesouraria não tem saldo para reservar as recompensas desta notícia. Peça ao dono do contrato que faça um aporte.");
      return;
    }
    if (await transact(() => portal.criarNoticia(fields.get("title"), fields.get("content"), category), 0)) form.reset();
  }
  async function submitTip(e, item) {
    e.preventDefault();
    if (transactionLock.current) return;
    setError(""); setNotice(""); setTxHash("");
    const form = e.currentTarget;
    const fields = new FormData(form);
    let amount;
    try {
      amount = ethers.utils.parseUnits(String(fields.get("amount")), token.decimals);
    } catch (e) {
      setError(readError(e));
      return;
    }
    if (amount.lte(0)) {
      setError("A gorjeta precisa ser maior que zero.");
      return;
    }
    if (amount.gt(ethers.utils.parseUnits(balance, token.decimals))) {
      setError(`Saldo insuficiente. Seu saldo é ${balance} ${token.symbol}.`);
      return;
    }
    if (await transact(() => portal.darGorjeta(item.address, amount))) form.reset();
  }
  async function submitCommit(e, item) {
    e.preventDefault();
    if (transactionLock.current) return;
    const rating = Number(new FormData(e.currentTarget).get("rating"));
    if (!Number.isInteger(rating) || rating < -5 || rating > 5) {
      setError("Escolha uma nota inteira entre -5 e +5.");
      return;
    }
    const secret = ethers.utils.hexlify(ethers.utils.randomBytes(32));
    const commitment = ethers.utils.keccak256(ethers.utils.defaultAbiCoder.encode(
      ["address", "uint256", "address", "int8", "bytes32"],
      [item.address, chainId, account, rating, secret]
    ));
    const key = voteStorageKey(chainId, portalAddress, item.address, account);
    try {
      localStorage.setItem(key, JSON.stringify({ rating, secret, commitment }));
    } catch (storageError) {
      setError(`Não foi possível guardar o segredo do voto neste navegador: ${readError(storageError)}`);
      return;
    }
    if (!await transact(() => new ethers.Contract(item.address, noticiaAbi, signer).comprometerVoto(commitment))) {
      localStorage.removeItem(key);
    }
  }
  async function revealVote(item) {
    if (transactionLock.current) return;
    const key = voteStorageKey(chainId, portalAddress, item.address, account);
    let savedVote;
    try {
      const saved = localStorage.getItem(key);
      if (!saved) throw new Error("Não encontrei o segredo deste voto neste navegador. Sem ele, não é possível revelar o compromisso.");
      savedVote = JSON.parse(saved);
    } catch (storageError) {
      setError(readError(storageError));
      return;
    }
    if (!savedVote || typeof savedVote !== "object") {
      setError("Os dados locais do voto estão inválidos. Sem o segredo correto, não é possível revelar o compromisso.");
      return;
    }
    const rating = Number(savedVote.rating);
    if (!Number.isInteger(rating) || rating < -5 || rating > 5 || !ethers.utils.isHexString(savedVote.secret, 32)) {
      setError("Os dados locais do voto estão inválidos. Não apague nem altere o segredo armazenado.");
      return;
    }
    const commitment = ethers.utils.keccak256(ethers.utils.defaultAbiCoder.encode(
      ["address", "uint256", "address", "int8", "bytes32"],
      [item.address, chainId, account, rating, savedVote.secret]
    ));
    if (commitment !== savedVote.commitment) {
      setError("O compromisso salvo não corresponde à nota e ao segredo locais.");
      return;
    }
    if (await transact(() => new ethers.Contract(item.address, noticiaAbi, signer).revelarVoto(rating, savedVote.secret))) {
      localStorage.removeItem(key);
    }
  }
  async function configureVotingPeriods(e) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const commitSeconds = Number(values.get("commitPeriod"));
    const revealSeconds = Number(values.get("revealPeriod"));
    if (![commitSeconds, revealSeconds].every(value => Number.isInteger(value) && value > 0 && value <= 30 * 24 * 60 * 60)) {
      setError("Os períodos devem ser números inteiros entre 1 segundo e 30 dias.");
      return;
    }
    await transact(() => portal.configurarPeriodosVotacao(commitSeconds, revealSeconds));
  }
  async function fundRewardTreasury(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const amountInput = new FormData(form).get("amount");
    let amount;
    try {
      amount = ethers.utils.parseUnits(String(amountInput), token.decimals);
    } catch (fundingError) {
      setError(readError(fundingError));
      return;
    }
    if (amount.lte(0)) {
      setError("O valor do aporte precisa ser maior que zero.");
      return;
    }
    if (amount.gt(ethers.utils.parseUnits(balance, token.decimals))) {
      setError(`Saldo insuficiente. Seu saldo é ${balance} ${token.symbol}.`);
      return;
    }
    if (await transact(() => portal.fundarRecompensas(amount))) form.reset();
  }
  function readError(e) { return e?.error?.message || e?.data?.message || e?.reason || e?.message || "Falha na transação"; }
  async function refreshNews(page = newsPage, category = categoryFilter) {
    setError("");
    try {
      await load(provider, signer, portalAddress, page, category);
    } catch (e) {
      setError(readError(e));
    }
  }
  const isOwner = account && owner && account.toLowerCase() === owner.toLowerCase();
  const explorerBase = explorerBases[chainId];
  const totalPages = Math.ceil(matchingNewsCount / NEWS_PAGE_SIZE);

  if (!window.ethereum) return <main className="portal-app"><section className="wallet-card"><h1>Portal de Notícias</h1><p>Instale ou habilite uma carteira Ethereum, como MetaMask, para continuar.</p></section></main>;
  return <main className="portal-app">
    <header className="topbar"><div><span className="eyebrow">WEB3 • PUBLICAÇÃO E AVALIAÇÃO</span><h1>Portal de Notícias</h1></div>
      {account && <div className="wallet-controls">
        {walletAccounts.length > 1 && <select aria-label="Selecionar carteira conectada" value={account} disabled={switchingWallet || transactionPending} onChange={e=>selectWallet(e.target.value)}>
          {walletAccounts.map(connected => <option value={connected} key={connected}>{connected.slice(0,6)}…{connected.slice(-4)}</option>)}
        </select>}
        {walletAccounts.length <= 1 && <div className="wallet-pill"><span className="live-dot" />{account.slice(0,6)}…{account.slice(-4)}</div>}
        <button className="wallet-switch-button" onClick={requestWalletAccess} disabled={switchingWallet || transactionPending}>{switchingWallet ? "Aguarde…" : "Trocar carteira"}</button>
      </div>}
    </header>
    {!account ? <section className="wallet-card"><h2>Conectar ao Portal</h2>
      <p>Implante a versão atual do Portal com votação commit–reveal, informe o endereço publicado e conecte sua carteira. Esta página não faz o deploy.</p>
      <details className="deploy-help"><summary>Ainda não implantou? Ver instruções para a rede local</summary>
        <ol>
          <li>Em um terminal, inicie a rede: <code>npx hardhat node</code></li>
          <li>Em outro terminal, implante o Portal: <code>npx hardhat run scripts/deploy-portal.js --network localhost</code></li>
          <li>Copie o endereço exibido como <code>Portal deployed at</code> e use a rede local Hardhat na carteira.</li>
        </ol>
      </details>
      <label className="contract-address-label" htmlFor="portal-address">1. Endereço do contrato Portal nesta rede</label>
      <div className="inline-form"><input id="portal-address" value={addressInput} onChange={e=>{setAddressInput(e.target.value);setSelectedContractAddress("");setError("");setNotice("");}} placeholder="0x… endereço do contrato" autoComplete="off" /><button className="contract-connect-button" onClick={connectContract} disabled={validatingContract}>{validatingContract ? "Verificando contrato…" : "Conectar contrato"}</button></div>
      <div className="wallet-connect-action"><p>2. Depois de conectar o contrato, conecte sua carteira para continuar.</p><button onClick={connectWallet} disabled={!selectedContractAddress || connecting}>{connecting ? "Conectando carteira…" : "Conectar carteira"}</button></div>
      {error && <div className="notice error" role="alert">{error}<button onClick={()=>setError("")}>×</button></div>}
      {notice && <div className="notice success" role="status">{notice}</div>}
    </section> : <>
      <section className="stats-grid">
        <article className="stat-card"><span title="Quantidade de Pulitzer na carteira conectada.">Saldo da carteira</span><strong>{Number(balance).toLocaleString("pt-BR", {maximumFractionDigits: 4})} <small>{token.symbol}</small></strong></article>
        <article className="stat-card"><span title="Total de tokens emitidos pelo contrato, somando todas as carteiras. Não é um limite máximo.">Oferta total emitida</span><strong>{Number(supply).toLocaleString("pt-BR", {maximumFractionDigits: 2})} <small>{token.symbol}</small></strong></article>
        <article className="stat-card"><span title="Notícias criadas pela carteira atualmente conectada.">Publicadas por você</span><strong>{myNewsCount.toString().padStart(2,"0")}</strong></article>
      </section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">NOVA PUBLICAÇÃO</span><h2>Compartilhe uma notícia</h2></div></div>
        <form onSubmit={submitNews}>
          <label>Título<input name="title" maxLength="160" placeholder="Um título claro e direto" required /></label>
          <label>Categoria<select className="category-select" name="category" defaultValue="0" required>
            {categoryNames.map((category, index) => <option value={index} key={category}>{category}</option>)}
          </select></label>
          <label>Conteúdo<textarea name="content" rows="5" placeholder="Escreva o conteúdo da notícia…" required /></label>
          <button className="primary-button" type="submit" disabled={transactionPending}>{transactionPending ? "Publicando…" : "Publicar notícia"} <span>↗</span></button>
        </form>
        <p className="muted reward-treasury-note">Cada notícia reserva {ethers.utils.formatUnits(rewardBudget, token.decimals)} {token.symbol} para recompensas. Tesouraria disponível: {Number(rewardTreasury).toLocaleString("pt-BR", {maximumFractionDigits: 2})} {token.symbol}.</p>
      </section>
      {isOwner && <section className="panel admin-panel">
        <div className="section-heading"><div><span className="eyebrow">ADMINISTRAÇÃO</span><h2>Votação e recompensas</h2></div></div>
        <div className="admin-forms">
          <form className="admin-form" onSubmit={configureVotingPeriods}>
            <label>Compromisso (segundos)<input name="commitPeriod" type="number" min="1" max="2592000" value={commitPeriod} onChange={e=>setCommitPeriod(Number(e.target.value))} required /></label>
            <label>Revelação (segundos)<input name="revealPeriod" type="number" min="1" max="2592000" value={revealPeriod} onChange={e=>setRevealPeriod(Number(e.target.value))} required /></label>
            <button className="secondary-button" type="submit" disabled={transactionPending}>Salvar períodos para novas notícias</button>
          </form>
          <form className="admin-form" onSubmit={fundRewardTreasury}>
            <label>Aporte na tesouraria ({token.symbol})<input name="amount" type="number" min="0" step="any" placeholder="0.00" required /></label>
            <button className="secondary-button" type="submit" disabled={transactionPending}>Adicionar fundos de recompensa</button>
          </form>
        </div>
      </section>}
      {transactionPending && !txHash && <div className="notice pending">Confirme a transação na carteira…</div>}
      {txHash && <div className={`notice ${notice === "Transação confirmada." ? "success" : transactionPending ? "pending" : "error"}`}>
        {notice === "Transação confirmada." ? "Transação confirmada: " : transactionPending ? "Transação enviada; aguardando confirmação: " : "Transação não confirmada: "}
        {explorerBase ? <a href={`${explorerBase}/tx/${txHash}`} target="_blank" rel="noreferrer">{txHash.slice(0,18)}…</a> : <code>{txHash.slice(0,18)}…</code>}
      </div>}
      {notice && !txHash && <div className="notice success">{notice}</div>}{error && <div className="notice error" role="alert">{error}<button onClick={()=>setError("")}>×</button></div>}
      <section className="news-section"><div className="section-heading"><div><span className="eyebrow">DA COMUNIDADE</span><h2>Últimas notícias</h2></div><div className="news-controls">
        <select className="category-filter" aria-label="Filtrar notícias por categoria" value={categoryFilter} disabled={loadingNews || transactionPending} onChange={e=>{setCategoryFilter(e.target.value);refreshNews(0,e.target.value);}}>
          <option value="all">Todas as categorias</option>
          {categoryNames.map((category, index) => <option value={index} key={category}>{category}</option>)}
        </select>
        <button className="refresh-button" disabled={transactionPending || loadingNews} onClick={()=>refreshNews()}>↻ Atualizar</button>
      </div></div>
        {!totalNews ? <div className="empty-state"><span>✳</span><h3>A primeira notícia começa aqui</h3><p>Publique uma notícia para iniciar a conversa.</p></div>
          : !news.length ? <div className="empty-state"><h3>Nenhuma notícia nesta categoria</h3></div>
          : <div className="news-grid">{news.map(item=>{
          const phase = votingPhase(item, displayChainTimestamp);
          const isAuthor = item.author.toLowerCase() === account.toLowerCase();
          return <article className="news-card" key={item.address}>
          <div className="news-meta"><span className="tag">{categoryNames[item.category]}</span><span>{item.finalized ? `${item.votes} avaliações` : "Avaliações ocultas"}</span></div><h3>{item.title}</h3><p className="news-content">{item.content}</p>
          <div className="author-line">por <span>{item.author.slice(0,6)}…{item.author.slice(-4)}</span></div>
          <div className="rating-line"><span>{item.finalized ? "Mediana final" : "Resultado"}</span><strong>{item.finalized ? item.totalWeight.gt(0) ? `${formatRating(item.median)} / 5` : "Insuficiente" : "Oculto"}</strong></div>
          <p className="rating-scale-hint">Avalie de −5 (muito negativa) a +5 (muito positiva); 0 é neutro. A nota não comprova, por si só, se a notícia é verdadeira.</p>
          {phase === "reveal" && <p className="rating-scale-hint">A partir da revelação, notas individuais ficam públicas na blockchain, mesmo que o resultado geral permaneça oculto.</p>}
          <div className="vote-phase">
            <strong>{phase === "commit" ? "Fase de compromisso" : phase === "reveal" ? "Fase de revelação" : phase === "finalize" ? "Aguardando finalização" : "Votação finalizada"}</strong>
            <small>Compromisso até {new Date(item.commitDeadline * 1000).toLocaleString("pt-BR")} · Revelação até {new Date(item.revealDeadline * 1000).toLocaleString("pt-BR")}</small>
          </div>
          {isAuthor
            ? <small className="voted-label">Você não pode avaliar sua própria notícia</small>
            : phase === "commit" && !item.committed
              ? <form className="vote-form" onSubmit={e=>submitCommit(e,item)}>
                  <label>Sua nota<select name="rating" defaultValue="0" disabled={transactionPending}>
                    {Array.from({ length: 11 }, (_, i) => i - 5).map(n=><option value={n} key={n}>{formatRating(n)}{n === 0 ? " (neutra)" : ""}</option>)}
                  </select></label>
                  <button className="primary-button" type="submit" disabled={transactionPending}>Registrar voto secreto</button>
                  <small>A nota fica escondida até você revelar o voto. Guarde os dados deste navegador.</small>
                </form>
              : item.committed && !item.revealed && phase === "commit"
                ? <small className="voted-label">Voto comprometido. Aguarde o início da revelação.</small>
                : item.committed && !item.revealed && phase === "reveal"
                  ? <div className="vote-form">
                      <p>Revele a mesma nota usando o segredo salvo neste navegador. Não limpe os dados do navegador antes de revelar.</p>
                      <button className="primary-button" type="button" disabled={transactionPending} onClick={()=>revealVote(item)}>Revelar meu voto</button>
                    </div>
                : phase === "reveal" && !item.committed
                  ? <small className="voted-label">O prazo para comprometer um voto já terminou.</small>
                  : item.revealed && !item.finalized
                    ? <small className="voted-label">Seu voto foi revelado. As notas individuais podem ser consultadas na blockchain durante esta fase.</small>
                    : null}
          {phase === "finalize" && !item.finalized && <button className="secondary-button voting-action" disabled={transactionPending} onClick={()=>transact(()=>new ethers.Contract(item.address,noticiaAbi,signer).finalizarVotacao())}>Finalizar votação</button>}
          {item.finalized && item.votes < 3 && <small className="voted-label">Menos de 3 votos revelados: não há recompensa nesta votação.</small>}
          {item.finalized && item.revealed && !item.claimed && item.totalWeight.gt(0) && displayChainTimestamp <= item.claimDeadline && <button className="secondary-button voting-action" disabled={transactionPending} onClick={()=>transact(()=>new ethers.Contract(item.address,noticiaAbi,signer).reivindicarRecompensa())}>Reivindicar recompensa Pulitzer</button>}
          {item.finalized && item.claimed && <small className="voted-label">Recompensa já reivindicada por esta carteira.</small>}
          {item.finalized && item.revealed && !item.claimed && item.totalWeight.gt(0) && displayChainTimestamp > item.claimDeadline && <small className="voted-label">O prazo para reivindicar esta recompensa terminou.</small>}
          {item.finalized && item.votes > 0 && <details><summary>Ver notas reveladas ({item.ratings.length})</summary>{item.ratings.map((r,i)=><p className="rating-record" key={`${r.voter}-${i}`}>{r.voter.slice(0,6)}…{r.voter.slice(-4)} — nota {formatRating(r.grade)} <small>bloco {r.block}</small></p>)}</details>}
          {item.finalized && displayChainTimestamp > item.claimDeadline && item.poolRemaining.gt(0) && <button className="secondary-button voting-action" disabled={transactionPending} onClick={()=>transact(()=>new ethers.Contract(item.address,noticiaAbi,signer).liberarRecompensasExpiradas())}>Liberar recompensas expiradas</button>}
          {item.author.toLowerCase() !== account.toLowerCase()
            ? <form className="tip-form" onSubmit={e=>submitTip(e,item)}>
                <label>Gorjeta para o autor ({token.symbol})<input name="amount" type="number" min="0" step="any" placeholder="0.00" required /></label>
                <small>Seu saldo: {Number(balance).toLocaleString("pt-BR", {maximumFractionDigits: 4})} {token.symbol}</small>
                <button className="secondary-button" type="submit" disabled={transactionPending}>{transactionPending ? "Enviando gorjeta…" : "Dar gorjeta"}</button>
              </form>
            : <small className="voted-label">Você não pode dar gorjeta para sua própria notícia</small>}
          <details className="contract-details"><summary>Dados on-chain</summary><code>{item.address}</code></details>
        </article>;})}</div>}
        {totalPages > 1 && <nav className="news-pagination" aria-label="Paginação das notícias">
          <button className="refresh-button" disabled={newsPage === 0 || loadingNews || transactionPending} onClick={() => refreshNews(newsPage - 1)}>← Mais recentes</button>
          <span aria-live="polite">{loadingNews ? "Carregando notícias…" : `Página ${newsPage + 1} de ${totalPages}`}</span>
          <button className="refresh-button" disabled={newsPage >= totalPages - 1 || loadingNews || transactionPending} onClick={() => refreshNews(newsPage + 1)}>Mais antigas →</button>
        </nav>}
      </section>
      <section className="activity-section"><div className="section-heading"><div><span className="eyebrow">REGISTRO PÚBLICO</span><h2>Atividade on-chain</h2></div></div>
        {!activities.length ? <p className="muted">Os eventos de criação e emissão aparecerão aqui.</p> : <div className="activity-list">{activities.map((a,i)=><div className="activity-row" key={`${a.block}-${i}`}><span className="activity-icon">{a.type === "Notícia criada" ? "✎" : "↗"}</span><div><strong>{a.type}</strong><p>{a.detail}</p></div>{explorerBase ? <a href={`${explorerBase}/address/${a.address}`} target="_blank" rel="noreferrer">{a.address.slice(0,6)}…{a.address.slice(-4)}</a> : <code>{a.address.slice(0,6)}…{a.address.slice(-4)}</code>}<small>bloco {a.block}</small></div>)}</div>}
      </section>
      <footer className="footer">{token.name} · Contrato <code>{portalAddress}</code>{isOwner && <span> · Template de notícias: <code>consultável no contrato</code></span>}</footer>
    </>}
  </main>;
}
