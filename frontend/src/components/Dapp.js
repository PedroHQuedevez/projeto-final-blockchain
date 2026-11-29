import React, { useCallback, useEffect, useState } from "react";
import { ethers } from "ethers";
import "./Dapp.css";

const portalAbi = [
  "function name() view returns (string)", "function symbol() view returns (string)",
  "function decimals() view returns (uint8)", "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)",
  "function criarNoticia(string,string) returns (address)", "function totalNoticias() view returns (uint256)",
  "function noticiaPorIndice(uint256) view returns (address)", "function noticiaTemplate() view returns (address)",
  "function owner() view returns (address)", "function mint(address,uint256)",
  "event NoticiaCriada(address indexed noticia,address indexed autor,string titulo)",
  "event Transfer(address indexed from,address indexed to,uint256 value)"
];
const noticiaAbi = [
  "function titulo() view returns (string)", "function conteudo() view returns (string)",
  "function autor() view returns (address)", "function totalVotos() view returns (uint256)",
  "function somaAvaliacoes() view returns (uint256)", "function jaAvaliou(address) view returns (bool)",
  "function avaliar(uint8)", "function mediaAvaliacoes() view returns (uint256)",
  "event NoticiaAvaliada(address indexed noticia,address indexed avaliador,uint8 nota)"
];

export function Dapp() {
  const [provider, setProvider] = useState();
  const [signer, setSigner] = useState();
  const [account, setAccount] = useState("");
  const [portalAddress, setPortalAddress] = useState(localStorage.getItem("portalAddress") || "");
  const [addressInput, setAddressInput] = useState(portalAddress);
  const [portal, setPortal] = useState();
  const [token, setToken] = useState({ name: "Portal", symbol: "PORTAL", decimals: 18 });
  const [balance, setBalance] = useState("0");
  const [supply, setSupply] = useState("0");
  const [owner, setOwner] = useState("");
  const [news, setNews] = useState([]);
  const [activities, setActivities] = useState([]);
  const [txHash, setTxHash] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (p, user, address) => {
    if (!ethers.utils.isAddress(address)) throw new Error("Informe o endereço válido do contrato Portal.");
    const c = new ethers.Contract(address, portalAbi, user);
    const [name, symbol, decimals, bal, total, contractOwner, count, created, transfers] = await Promise.all([
      c.name(), c.symbol(), c.decimals(), c.balanceOf(await user.getAddress()), c.totalSupply(), c.owner(),
      c.totalNoticias(), c.queryFilter(c.filters.NoticiaCriada()), c.queryFilter(c.filters.Transfer())
    ]);
    const items = await Promise.all(Array.from({ length: count.toNumber() }, async (_, i) => {
      const newsAddress = await c.noticiaPorIndice(i);
      const n = new ethers.Contract(newsAddress, noticiaAbi, user);
      const [title, content, author, votes, sum, rated] = await Promise.all([
        n.titulo(), n.conteudo(), n.autor(), n.totalVotos(), n.somaAvaliacoes(), n.jaAvaliou(await user.getAddress())
      ]);
      const ratings = await n.queryFilter(n.filters.NoticiaAvaliada());
      return { address: newsAddress, title, content, author, votes: votes.toNumber(), sum: sum.toNumber(), rated,
        ratings: ratings.map(e => ({ voter: e.args.avaliador, grade: e.args.nota.toNumber(), block: e.blockNumber })) };
    }));
    setProvider(p); setSigner(user); setPortal(c); setAccount(await user.getAddress());
    setPortalAddress(address); setAddressInput(address); localStorage.setItem("portalAddress", address);
    setToken({ name, symbol, decimals }); setBalance(ethers.utils.formatUnits(bal, decimals));
    setSupply(ethers.utils.formatUnits(total, decimals)); setOwner(contractOwner);
    setNews(items.reverse());
    setActivities([
      ...created.map(e => ({ type: "Notícia criada", detail: e.args.titulo, address: e.args.noticia, block: e.blockNumber })),
      ...transfers.filter(e => e.args.from === ethers.constants.AddressZero).map(e => ({ type: "Tokens emitidos", detail: `${ethers.utils.formatUnits(e.args.value, decimals)} ${symbol}`, address: e.args.to, block: e.blockNumber })),
      ...items.flatMap(item => item.ratings.map(r => ({ type: "Notícia avaliada", detail: `${r.grade} de 5 estrelas`, address: item.address, block: r.block })))
    ].sort((a,b) => b.block-a.block).slice(0, 20));
  }, []);

  useEffect(() => {
    if (!window.ethereum) return;
    const onAccounts = async accounts => {
      if (!accounts.length) { setAccount(""); setPortal(undefined); return; }
      try { const p = new ethers.providers.Web3Provider(window.ethereum); await load(p, p.getSigner(), portalAddress); } catch (e) { setError(e.message); }
    };
    const onChain = () => window.location.reload();
    window.ethereum.on("accountsChanged", onAccounts); window.ethereum.on("chainChanged", onChain);
    return () => { window.ethereum.removeListener("accountsChanged", onAccounts); window.ethereum.removeListener("chainChanged", onChain); };
  }, [load, portalAddress]);

  async function connect() {
    try {
      const p = new ethers.providers.Web3Provider(window.ethereum); await p.send("eth_requestAccounts", []);
      const s = p.getSigner();
      if (!ethers.utils.isAddress(addressInput)) throw new Error("Cole o endereço do Portal implantado.");
      await load(p, s, addressInput);
    } catch (e) { setError(readError(e)); }
  }
  async function transact(action) {
    setError(""); setNotice(""); setTxHash("");
    try { const tx = await action(); setTxHash(tx.hash); await tx.wait(); setNotice("Transação confirmada."); await load(provider, signer, portalAddress); }
    catch (e) { setError(readError(e)); }
    finally { setTxHash(""); }
  }
  function readError(e) { return e?.error?.message || e?.data?.message || e?.reason || e?.message || "Falha na transação"; }
  const isOwner = account && owner && account.toLowerCase() === owner.toLowerCase();

  if (!window.ethereum) return <main className="portal-app"><section className="wallet-card"><h1>Portal de Notícias</h1><p>Instale ou habilite uma carteira Ethereum, como MetaMask, para continuar.</p></section></main>;
  return <main className="portal-app">
    <header className="topbar"><div><span className="eyebrow">WEB3 • PUBLICAÇÃO E AVALIAÇÃO</span><h1>Portal de Notícias</h1></div>
      {account && <div className="wallet-pill"><span className="live-dot" />{account.slice(0,6)}…{account.slice(-4)}</div>}
    </header>
    {!account ? <section className="wallet-card"><h2>Conecte sua carteira</h2><p>Informe o endereço do contrato Portal nesta rede.</p>
      <div className="inline-form"><input value={addressInput} onChange={e=>setAddressInput(e.target.value)} placeholder="0x… endereço do contrato" /><button onClick={connect}>Conectar carteira</button></div>
    </section> : <>
      <section className="stats-grid">
        <article className="stat-card"><span>Saldo</span><strong>{Number(balance).toLocaleString("pt-BR", {maximumFractionDigits: 4})} <small>{token.symbol}</small></strong></article>
        <article className="stat-card"><span>Oferta total</span><strong>{Number(supply).toLocaleString("pt-BR", {maximumFractionDigits: 2})} <small>{token.symbol}</small></strong></article>
        <article className="stat-card"><span>Notícias publicadas</span><strong>{news.length.toString().padStart(2,"0")}</strong></article>
      </section>
      <div className="content-grid"><section className="panel"><div className="section-heading"><div><span className="eyebrow">NOVA PUBLICAÇÃO</span><h2>Compartilhe uma notícia</h2></div></div>
        <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);transact(()=>portal.criarNoticia(f.get("title"),f.get("content")));e.currentTarget.reset();}}>
          <label>Título<input name="title" maxLength="160" placeholder="Um título claro e direto" required /></label>
          <label>Conteúdo<textarea name="content" rows="5" placeholder="Escreva o conteúdo da notícia…" required /></label>
          <button className="primary-button" type="submit">Publicar notícia <span>↗</span></button>
        </form>
      </section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">TOKEN DO PORTAL</span><h2>Transferir {token.symbol}</h2></div></div>
        <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);try { const amount=ethers.utils.parseUnits(f.get("amount"),token.decimals); transact(()=>portal.transfer(f.get("to"),amount));e.currentTarget.reset(); } catch(err) {setError(readError(err));}}}>
          <label>Carteira de destino<input name="to" placeholder="0x…" required /></label><label>Quantidade<input name="amount" type="number" min="0" step="any" placeholder="0.00" required /></label>
          <button className="secondary-button" type="submit">Enviar tokens</button>
        </form>
        {isOwner && <form className="mint-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{transact(()=>portal.mint(f.get("to"),ethers.utils.parseUnits(f.get("amount"),token.decimals)));e.currentTarget.reset();}catch(err){setError(readError(err));}}}>
          <h3>Emitir tokens <span>OWNER</span></h3><label>Carteira<input name="to" placeholder="0x…" required /></label><label>Quantidade<input name="amount" type="number" min="0" step="any" required /></label><button className="secondary-button" type="submit">Emitir</button>
        </form>}
      </section></div>
      {txHash && <div className="notice pending">Transação enviada: <a href={`https://etherscan.io/tx/${txHash}`} target="_blank" rel="noreferrer">{txHash.slice(0,18)}…</a></div>}
      {notice && <div className="notice success">{notice}</div>}{error && <div className="notice error">{error}<button onClick={()=>setError("")}>×</button></div>}
      <section className="news-section"><div className="section-heading"><div><span className="eyebrow">DA COMUNIDADE</span><h2>Últimas notícias</h2></div><button className="refresh-button" onClick={()=>load(provider,signer,portalAddress)}>↻ Atualizar</button></div>
        {!news.length ? <div className="empty-state"><span>✳</span><h3>A primeira notícia começa aqui</h3><p>Publique uma notícia para iniciar a conversa.</p></div> : <div className="news-grid">{news.map(item=><article className="news-card" key={item.address}>
          <div className="news-meta"><span className="tag">NOTÍCIA</span><span>{item.votes} {item.votes===1?"avaliação":"avaliações"}</span></div><h3>{item.title}</h3><p className="news-content">{item.content}</p>
          <div className="author-line">por <span>{item.author.slice(0,6)}…{item.author.slice(-4)}</span></div>
          <div className="rating-line"><span>Nota média</span><strong>{item.votes ? (item.sum/item.votes).toFixed(1) : "—"}<small> / 5</small></strong></div>
          <div className="rate-actions">{[1,2,3,4,5].map(n=><button disabled={item.rated} title={`${n} de 5`} key={n} onClick={()=>transact(()=>new ethers.Contract(item.address,noticiaAbi,signer).avaliar(n))}>{n}★</button>)}</div>
          {item.rated && <small className="voted-label">Você já avaliou esta notícia</small>}
          {!!item.ratings.length && <details><summary>Ver avaliações registradas ({item.ratings.length})</summary>{item.ratings.map((r,i)=><p className="rating-record" key={`${r.voter}-${i}`}>{r.voter.slice(0,6)}…{r.voter.slice(-4)} — {r.grade}★ <small>bloco {r.block}</small></p>)}</details>}
          <details className="contract-details"><summary>Dados on-chain</summary><code>{item.address}</code></details>
        </article>)}</div>}
      </section>
      <section className="activity-section"><div className="section-heading"><div><span className="eyebrow">REGISTRO PÚBLICO</span><h2>Atividade on-chain</h2></div></div>
        {!activities.length ? <p className="muted">Os eventos de criação e emissão aparecerão aqui.</p> : <div className="activity-list">{activities.map((a,i)=><div className="activity-row" key={`${a.block}-${i}`}><span className="activity-icon">{a.type === "Notícia criada" ? "✎" : "↗"}</span><div><strong>{a.type}</strong><p>{a.detail}</p></div><a href={`https://etherscan.io/address/${a.address}`} target="_blank" rel="noreferrer">{a.address.slice(0,6)}…{a.address.slice(-4)}</a><small>bloco {a.block}</small></div>)}</div>}
      </section>
      <footer className="footer">{token.name} · Contrato <code>{portalAddress}</code>{isOwner && <span> · Template de notícias: <code>consultável no contrato</code></span>}</footer>
    </>}
  </main>;
}
