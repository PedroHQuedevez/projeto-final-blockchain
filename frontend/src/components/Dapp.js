import React, { useEffect, useRef, useState } from "react";
import { ethers } from "ethers";
import { categoryNames, loadPortal, nota, noticiaAbi, portalAbi, pul, shortAddress } from "./portal";
import "./Dapp.css";

class PortalConfigurationError extends Error {}

async function readDeployment() {
  const address = process.env.REACT_APP_PORTAL_ADDRESS;
  const block = process.env.REACT_APP_PORTAL_DEPLOYMENT_BLOCK;
  if (address || block) {
    const blockNumber = Number(block);
    if (!ethers.utils.isAddress(address) || !block ||
        !Number.isSafeInteger(blockNumber) || blockNumber < 1) {
      throw new PortalConfigurationError("Configuração do Portal na Sepolia incompleta. Confira o endereço e o bloco de deploy.");
    }
    return { address, blockNumber, chainId: 11155111 };
  }

  const response = await fetch(`${process.env.PUBLIC_URL}/portal-deployment.json`, { cache: "no-store" });
  const missing = "Execute o deploy do Portal para gerar a configuração desta página.";
  if (!response.ok) throw new PortalConfigurationError(missing);
  const deployment = await response.json().catch(() => { throw new PortalConfigurationError(missing); });
  if (!ethers.utils.isAddress(deployment?.address) || !Number.isSafeInteger(deployment.chainId)) {
    throw new PortalConfigurationError(missing);
  }
  return deployment;
}

const readUrls = {
  31337: "http://127.0.0.1:8545",
  11155111: process.env.REACT_APP_SEPOLIA_READ_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com"
};

const contractErrors = {
  "Titulo obrigatorio": "Preencha o título da notícia.",
  "Carteira ja avaliou": "Você já avaliou esta notícia.",
  "Votacao encerrada": "O prazo para avaliar esta notícia terminou.",
  "Votacao aberta": "Aguarde o fim do prazo para finalizar a votação.",
  "Noticia ja finalizada": "Esta notícia já foi finalizada.",
  "Autor nao pode avaliar": "Você é o autor desta notícia e não pode avaliá-la.",
  "Todos os avaliadores ja foram pagos": "Todas as recompensas desta notícia já foram pagas."
};

function readError(error, fallback) {
  if (error instanceof PortalConfigurationError) return error.message;

  const nested = error?.error ?? error?.data?.originalError;
  const code = error?.code;
  if (code === 4001 || code === "ACTION_REJECTED" || nested?.code === 4001 ||
      (code === "TRANSACTION_REPLACED" && error.cancelled)) {
    return "Operação cancelada na carteira.";
  }
  if (code === "INSUFFICIENT_FUNDS" || nested?.code === "INSUFFICIENT_FUNDS") {
    return "Saldo de ETH insuficiente para pagar o gás desta transação.";
  }

  const messages = [error?.reason, nested?.message, error?.message]
    .filter(message => typeof message === "string");
  if (messages.some(message => message.toLowerCase().includes("insufficient funds"))) {
    return "Saldo de ETH insuficiente para pagar o gás desta transação.";
  }
  const reason = Object.keys(contractErrors).find(key => messages.some(message => message.includes(key)));
  return reason ? contractErrors[reason] : fallback;
}

function activityText(event) {
  const args = event.args;
  switch (event.event) {
    case "NoticiaCriada":
      return ["Notícia criada", args.titulo];
    case "NoticiaFinalizada":
      return ["Notícia finalizada", args.totalAvaliacoes.isZero() ? "Sem avaliações" : `Média: ${pul(args.mediaEmCentesimos)}`];
    default:
      return [args.recompensaDoAutor ? "Recompensa do autor" : "Recompensa do avaliador",
        `${pul(args.quantidade)} para ${shortAddress(args.beneficiario)}`];
  }
}

function NewsContent({ content }) {
  const [expanded, setExpanded] = useState(false);
  const preview = Array.from(content.split("\n", 9).slice(0, 8).join("\n")).slice(0, 420).join("");
  const hasMore = preview.length < content.length;

  return <>
    <p className="news-content">{expanded || !hasMore ? content : `${preview.trimEnd()}…`}</p>
    {hasMore && <button
      type="button"
      className="news-read-more"
      aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}
    >
      {expanded ? "Mostrar menos" : "Ler notícia completa"}
    </button>}
  </>;
}

export function Dapp() {
  const injected = window.ethereum;
  const ethereum = injected?.providers?.find(provider => provider.isMetaMask) ?? injected;
  const [account, setAccount] = useState("");
  const [session, setSession] = useState(null);
  const [walletSession, setWalletSession] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [networkMismatch, setNetworkMismatch] = useState(null);
  const [connectionRevision, setConnectionRevision] = useState(0);
  const [switchingNetwork, setSwitchingNetwork] = useState(false);
  const transactionLock = useRef(false);

  useEffect(() => {
    if (!ethereum) return undefined;
    let active = true;
    const onAccounts = accounts => {
      if (active) setAccount(accounts[0] || "");
    };
    const onChain = () => setConnectionRevision(value => value + 1);
    ethereum.on("accountsChanged", onAccounts);
    ethereum.on("chainChanged", onChain);
    ethereum.request({ method: "eth_accounts" }).then(onAccounts).catch(() => {});
    return () => {
      active = false;
      ethereum.removeListener("accountsChanged", onAccounts);
      ethereum.removeListener("chainChanged", onChain);
    };
  }, [ethereum]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      const deployment = await readDeployment();
      const url = readUrls[deployment.chainId];
      if (!url) throw new PortalConfigurationError("A rede do Portal ainda não tem um RPC de leitura configurado.");
      const provider = new ethers.providers.JsonRpcProvider(url, deployment.chainId);
      if (await provider.getCode(deployment.address) === "0x") {
        throw new PortalConfigurationError("Portal indisponível nesta rede. Se você reiniciou a rede local, faça o deploy novamente.");
      }
      const portal = new ethers.Contract(deployment.address, portalAbi, provider);
      if (await portal.decimals() !== 2) throw new PortalConfigurationError("Implante a versão atual do Portal (PUL).");
      if (active) setSession({
        provider, portal, chainId: deployment.chainId,
        deploymentBlock: deployment.blockNumber ?? 0,
        isLocal: deployment.chainId === 31337
      });
    }
    initialize().catch(cause => { if (active) setLoadError(readError(cause, "Não foi possível carregar as notícias. Tente atualizar.")); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setWalletSession(null);
    setNetworkMismatch(null);
    if (!session || !account || !ethereum) return undefined;
    let active = true;
    async function initializeWallet() {
      const provider = new ethers.providers.Web3Provider(ethereum);
      const network = await provider.getNetwork();
      if (!active) return;
      if (network.chainId !== session.chainId) {
        setNetworkMismatch({ expected: session.chainId, detected: network.chainId });
        return;
      }
      setWalletSession({
        account, revision: connectionRevision,
        portal: session.portal.connect(provider.getSigner(account))
      });
    }
    initializeWallet().catch(cause => { if (active) setError(readError(cause, "Não foi possível verificar a rede da carteira.")); });
    return () => { active = false; };
  }, [account, connectionRevision, ethereum, session]);

  const ready = Boolean(walletSession && walletSession.account === account &&
    walletSession.revision === connectionRevision);
  const readerAccount = ready ? account : "";

  useEffect(() => {
    if (!session) return undefined;
    let active = true;
    let timer;
    async function update() {
      try {
        const data = await loadPortal({ ...session, account: readerAccount }, category, page);
        if (active) {
          setSnapshot(data);
          setLoadError("");
        }
      } catch {
        if (active) setLoadError("Não foi possível carregar as notícias. O Portal vai tentar novamente.");
      } finally {
        if (active) timer = window.setTimeout(update, 8000);
      }
    }
    update();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [session, category, page, refresh, readerAccount]);

  async function connectWallet() {
    setError("");
    if (!ethereum) {
      setError("Para publicar ou avaliar, abra o Portal em um navegador com a MetaMask instalada.");
      return;
    }
    setConnecting(true);
    try {
      const accounts = await ethereum.request({ method: "eth_requestAccounts" });
      setAccount(accounts[0] || "");
    } catch (cause) {
      setError(readError(cause, "Não foi possível conectar a carteira. Tente novamente."));
    } finally {
      setConnecting(false);
    }
  }

  async function switchNetwork() {
    setSwitchingNetwork(true);
    setError("");
    const { expected } = networkMismatch;
    try {
      await ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: ethers.utils.hexValue(expected) }]
      });
      setConnectionRevision(value => value + 1);
    } catch (cause) {
      setError(Number(cause?.code) === 4902 && expected === 31337
        ? "Adicione a rede Hardhat Local na carteira com RPC http://127.0.0.1:8545 e ID 31337."
        : readError(cause, "Não foi possível trocar a rede da carteira."));
    } finally {
      setSwitchingNetwork(false);
    }
  }

  async function transact(action, success) {
    if (transactionLock.current) return false;
    transactionLock.current = true;
    setPending(true);
    setError("");
    setFeedback("Confirme a transação na carteira.");
    let tx;
    try {
      tx = await action();
      setFeedback("Transação enviada. Aguardando confirmação…");
      await tx.wait();
      setFeedback(success);
      setRefresh(value => value + 1);
      return true;
    } catch (cause) {
      if (cause?.code === "TRANSACTION_REPLACED" && !cause.cancelled && cause.receipt?.status === 1) {
        setFeedback(success);
        setRefresh(value => value + 1);
        return true;
      }
      setFeedback("");
      const fallback = cause?.receipt?.status === 0
        ? "A transação falhou na rede. Confira os detalhes na carteira."
        : tx
          ? "A transação foi enviada. Confira a confirmação na carteira antes de tentar novamente."
          : "Confira a atividade da carteira antes de tentar novamente.";
      setError(readError(cause, fallback));
      setRefresh(value => value + 1);
      return false;
    } finally {
      transactionLock.current = false;
      setPending(false);
    }
  }

  async function publish(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const title = values.get("title").trim();
    const content = values.get("content").trim();
    if (!title || !content) {
      setError("Preencha o título e o conteúdo.");
      return;
    }
    if (await transact(() => walletSession.portal.criarNoticia(title, content, Number(values.get("category"))),
      "Notícia publicada.")) {
      form.reset();
      setCategory("all");
      setPage(0);
    }
  }

  function vote(event, address) {
    event.preventDefault();
    const rating = Number(new FormData(event.currentTarget).get("rating"));
    if (!Number.isInteger(rating) || rating < 1 || rating > 50) return;
    const article = new ethers.Contract(address, noticiaAbi, walletSession.portal.signer);
    transact(() => article.avaliar(rating), "Avaliação registrada.");
  }

  const hasAccountData = ready && snapshot?.account === account;
  const visibleError = error || (!snapshot && loadError);
  return <main className="portal-app">
    <header className="topbar">
      <h1>Portal Pulitzer</h1>
      {account
        ? <div className="wallet-pill" title={account}><span className="live-dot" />{shortAddress(account)}</div>
        : <button className="primary-button" onClick={connectWallet} disabled={connecting}>
          {connecting ? "Conectando…" : "Conectar MetaMask"}
        </button>}
    </header>
    {visibleError && <div className="notice error" role="alert">{visibleError}</div>}
    {networkMismatch && <section className="wallet-card">
      <h2>Trocar a rede deste site</h2>
      <p>A carteira informou a rede {networkMismatch.detected} para esta página.
        O Portal usa a rede {networkMismatch.expected === 31337 ? "Hardhat Local " : ""}(ID {networkMismatch.expected}).</p>
      <div className="wallet-connect-action">
        <button onClick={switchNetwork} disabled={switchingNetwork}>
          {switchingNetwork ? "Aguardando a carteira…" : "Trocar rede na carteira"}
        </button>
      </div>
    </section>}
    {account && !ready && !loadError && !networkMismatch && <p role="status">Conectando ao Portal…</p>}
    {hasAccountData && <section className="stats-grid">
        <article className="stat-card"><span>Saldo da carteira</span><strong>{pul(snapshot.balance)}</strong></article>
        <article className="stat-card"><span>Oferta total emitida</span><strong>{pul(snapshot.supply)}</strong></article>
        <article className="stat-card"><span>Publicadas por você</span><strong>{snapshot.ownCount}</strong></article>
      </section>}
      {ready && <section className="panel">
        <h2>Publicar notícia</h2>
        <form onSubmit={publish}>
          <label>Título<input name="title" maxLength="160" required /></label>
          <label>Categoria<select name="category" className="category-select">
            {categoryNames.map((label, index) => <option key={label} value={index}>{label}</option>)}
          </select></label>
          <label>Conteúdo<textarea name="content" rows="5" required /></label>
          <button className="primary-button" disabled={pending}>Publicar notícia</button>
        </form>
      </section>}
      {feedback && <div className={`notice ${pending ? "pending" : "success"}`} role="status">{feedback}</div>}
      <section className="news-section">
        <div className="section-heading">
          <h2>Últimas notícias</h2>
          <div className="news-controls">
            <select className="category-filter" aria-label="Filtrar notícias por categoria" value={category}
              onChange={event => { setCategory(event.target.value); setPage(0); }}>
              <option value="all">Todas as categorias</option>
              {categoryNames.map((label, index) => <option key={label} value={index}>{label}</option>)}
            </select>
            <button className="refresh-button" onClick={() => {
              if (session) setRefresh(value => value + 1);
              else window.location.reload();
            }}>Atualizar</button>
          </div>
        </div>
        {!snapshot && !loadError && <p role="status">Carregando notícias…</p>}
        {snapshot?.news.length === 0 && <div className="empty-state">Nenhuma notícia encontrada.</div>}
        <div className="news-grid">{snapshot?.news.map(item => {
          // The local node may mine no blocks between transactions.
          const timestamp = session.isLocal
            ? Math.max(snapshot.timestamp, Math.floor(Date.now() / 1000))
            : snapshot.timestamp;
          const open = timestamp < item.deadline;
          const own = ready && item.author.toLowerCase() === account.toLowerCase();
          const finalized = item.result.finalizada;
          return <article className="news-card" key={item.address}>
            <div className="news-meta"><span className="tag">{categoryNames[item.category]}</span>
              <span>{item.ratings.length} avaliações</span></div>
            <h3>{item.title}</h3>
            <NewsContent content={item.content} />
            <div className="author-line" title={item.author}>por <span>{shortAddress(item.author)}</span></div>
            <div className="vote-phase">
              <strong>{open ? "Votação aberta" : finalized ? "Votação finalizada" : "Aguardando finalização"}</strong>
              <small>Prazo: {new Date(item.deadline * 1000).toLocaleString("pt-BR")}</small>
            </div>
            {hasAccountData && open && !item.voted && !own && <form className="vote-form" onSubmit={event => vote(event, item.address)}>
              <label>Sua nota<select name="rating" defaultValue="25">
                {Array.from({ length: 50 }, (_, index) => index + 1).map(value =>
                  <option key={value} value={value}>{nota(value)}</option>)}
              </select></label>
              <button className="primary-button" disabled={pending}>Avaliar</button>
            </form>}
            {hasAccountData && item.voted && <p className="voted-label">Você já avaliou esta notícia.</p>}
            {open && own && <p className="voted-label">Você é o autor desta notícia.</p>}
            {ready && !open && !finalized && <button className="secondary-button voting-action" disabled={pending}
              onClick={() => transact(() => walletSession.portal.finalizarNoticia(item.address), "Notícia finalizada.")}>
              Finalizar votação
            </button>}
            {finalized && <div className="rating-line"><span>Média final</span>
              <strong>{item.result.totalAvaliacoes.isZero() ? "Sem avaliações" :
                `${ethers.utils.formatUnits(item.result.mediaEmCentesimos, 2).replace(".", ",")} / 5`}</strong>
            </div>}
            {ready && finalized && item.result.proximaAvaliacao.lt(item.result.totalAvaliacoes) &&
              <button className="secondary-button voting-action" disabled={pending}
                onClick={() => transact(() => walletSession.portal.emitirProximoLote(item.address), "Lote de recompensas emitido.")}>
                Emitir próximo lote
              </button>}
            {item.ratings.length > 0 && <details><summary>Ver avaliações</summary>{item.ratings.map(log =>
              <p className="rating-record" key={`${log.transactionHash}:${log.logIndex}`}>
                {shortAddress(log.args.avaliador)} · nota {nota(log.args.notaEmDecimos)} · bloco {log.blockNumber}
              </p>)}</details>}
          </article>;
        })}</div>
        {snapshot?.pageCount > 1 && <nav className="news-pagination" aria-label="Paginação das notícias">
          <button className="refresh-button" disabled={snapshot.page === 0} onClick={() => setPage(snapshot.page - 1)}>Mais recentes</button>
          <span>Página {snapshot.page + 1} de {snapshot.pageCount}</span>
          <button className="refresh-button" disabled={snapshot.page + 1 >= snapshot.pageCount}
            onClick={() => setPage(snapshot.page + 1)}>Mais antigas</button>
        </nav>}
      </section>
      <section className="activity-section">
        <h2>Atividade on-chain</h2>
        {snapshot?.activities.length === 0 && <p className="muted">Nenhum evento registrado.</p>}
        <div className="activity-list">{snapshot?.activities.map(log => {
          const [title, detail] = activityText(log);
          return <div className="activity-row" key={`${log.transactionHash}:${log.logIndex}`}>
            <span className="activity-icon" aria-hidden="true">{log.event === "NoticiaCriada" ? "✎" : "↗"}</span>
            <div><strong>{title}</strong><p>{detail}</p></div>
            <code title={log.args.noticia}>{shortAddress(log.args.noticia)}</code>
            <small>bloco {log.blockNumber}</small>
          </div>;
        })}</div>
      </section>
      {session && <footer className="footer">Contrato Pulitzer <code>{session.portal.address}</code></footer>}
  </main>;
}
