const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Portal de notícias", function () {
  let portal, noticia, autor, primeiro, segundo;

  beforeEach(async function () {
    [autor, primeiro, segundo] = await ethers.getSigners();
    portal = await (await ethers.getContractFactory("Portal")).deploy();
    await expect(portal.criarNoticia("Titulo", "Conteudo", 2))
      .to.emit(portal, "NoticiaCriada");
    noticia = await ethers.getContractAt("Noticia", await portal.noticiaPorIndice(0));
  });

  async function encerrarPrazo() {
    await time.increaseTo(await noticia.prazoVotacao());
  }

  it("registra clones independentes e bloqueia a reinicialização", async function () {
    await portal.connect(segundo).criarNoticia("Outra", "Conteudo", 1);
    const outra = await ethers.getContractAt("Noticia", await portal.noticiaPorIndice(1));
    expect(await portal.totalNoticias()).to.equal(2);
    expect(outra.address).not.to.equal(noticia.address);
    expect(await noticia.autor()).to.equal(autor.address);
    expect(await outra.autor()).to.equal(segundo.address);
    expect(await noticia.categoria()).to.equal(2);
    const template = await ethers.getContractAt("Noticia", await portal.noticiaTemplate());
    for (const contrato of [template, noticia]) {
      await expect(contrato.initialize("Novo", "Texto", autor.address, 0, await noticia.prazoVotacao()))
        .to.be.revertedWith("Initializable: contract is already initialized");
    }
  });

  it("restringe notas, voto repetido, voto do autor e votos fora do prazo", async function () {
    await expect(noticia.avaliar(25)).to.be.reverted;
    await expect(noticia.connect(primeiro).avaliar(0)).to.be.reverted;
    await expect(noticia.connect(primeiro).avaliar(51)).to.be.reverted;
    await expect(noticia.connect(primeiro).avaliar(25))
      .to.emit(noticia, "NoticiaAvaliada").withArgs(noticia.address, primeiro.address, 25);
    await expect(noticia.connect(primeiro).avaliar(26)).to.be.revertedWith("Carteira ja avaliou");
    await expect(portal.finalizarNoticia(noticia.address)).to.be.revertedWith("Votacao aberta");
    await expect(portal.emitirProximoLote(noticia.address)).to.be.revertedWith("Noticia nao finalizada");
    await encerrarPrazo();
    await expect(noticia.connect(segundo).avaliar(25)).to.be.revertedWith("Votacao encerrada");
  });

  it("emite a média ao autor e recompensa os avaliadores pela distância", async function () {
    await noticia.connect(primeiro).avaliar(1);
    await noticia.connect(segundo).avaliar(50);
    expect(await portal.totalSupply()).to.equal(0);
    await encerrarPrazo();
    await expect(portal.connect(primeiro).finalizarNoticia(noticia.address))
      .to.emit(portal, "NoticiaFinalizada").withArgs(noticia.address, 255, 2);
    expect(await portal.balanceOf(autor.address)).to.equal(255);
    expect(await portal.balanceOf(primeiro.address)).to.equal(55);
    expect(await portal.balanceOf(segundo.address)).to.equal(55);
    await expect(portal.finalizarNoticia(noticia.address)).to.be.revertedWith("Noticia ja finalizada");
    await expect(portal.emitirProximoLote(noticia.address)).to.be.revertedWith("Todos os avaliadores ja foram pagos");
  });

  it("encerra a votação exatamente cinco minutos após a publicação", async function () {
    const transacao = await portal.criarNoticia("Com prazo", "Conteudo", 0);
    const recibo = await transacao.wait();
    const bloco = await ethers.provider.getBlock(recibo.blockNumber);
    const endereco = await portal.noticiaPorIndice(1);
    const artigo = await ethers.getContractAt("Noticia", endereco);
    const prazo = bloco.timestamp + 300;

    expect(await artigo.prazoVotacao()).to.equal(prazo);
    await time.setNextBlockTimestamp(prazo - 1);
    await expect(artigo.connect(primeiro).avaliar(42)).to.emit(artigo, "NoticiaAvaliada");
    await time.setNextBlockTimestamp(prazo);
    await expect(artigo.connect(segundo).avaliar(42)).to.be.revertedWith("Votacao encerrada");
    await expect(portal.finalizarNoticia(endereco)).to.emit(portal, "NoticiaFinalizada");
  });

  it("paga mais ao avaliador cuja nota está mais próxima da média", async function () {
    const quarto = (await ethers.getSigners())[3];
    await noticia.connect(primeiro).avaliar(10);
    await noticia.connect(segundo).avaliar(30);
    await noticia.connect(quarto).avaliar(50);

    await encerrarPrazo();
    await portal.finalizarNoticia(noticia.address);

    expect(await portal.balanceOf(autor.address)).to.equal(300);
    expect(await portal.balanceOf(primeiro.address)).to.equal(63);
    expect(await portal.balanceOf(segundo.address)).to.equal(100);
    expect(await portal.balanceOf(quarto.address)).to.equal(63);
  });

  it("paga a recompensa máxima quando há um único voto", async function () {
    await noticia.connect(primeiro).avaliar(25);
    await encerrarPrazo();
    await portal.finalizarNoticia(noticia.address);
    expect(await portal.balanceOf(autor.address)).to.equal(250);
    expect(await portal.balanceOf(primeiro.address)).to.equal(100);
  });

  it("finaliza sem emitir quando não há votos", async function () {
    await encerrarPrazo();
    await expect(portal.finalizarNoticia(noticia.address))
      .to.emit(portal, "NoticiaFinalizada").withArgs(noticia.address, 0, 0);
    expect(await portal.totalSupply()).to.equal(0);
  });

  it("retoma o pagamento no índice seguinte quando há mais de 50 votos", async function () {
    const avaliadores = await Promise.all(
      Array.from({ length: 51 }, () => ethers.getImpersonatedSigner(ethers.Wallet.createRandom().address))
    );
    for (const avaliador of avaliadores) {
      await ethers.provider.send("hardhat_setBalance", [avaliador.address, ethers.utils.hexValue(ethers.utils.parseEther("1"))]);
      await noticia.connect(avaliador).avaliar(25);
    }
    await encerrarPrazo();
    await portal.finalizarNoticia(noticia.address);
    expect((await portal.resultados(noticia.address)).proximaAvaliacao).to.equal(50);
    expect(await portal.balanceOf(avaliadores[50].address)).to.equal(0);
    await portal.emitirProximoLote(noticia.address);
    expect((await portal.resultados(noticia.address)).proximaAvaliacao).to.equal(51);
    expect(await portal.balanceOf(avaliadores[50].address)).to.equal(100);
    expect(await portal.totalSupply()).to.equal(250 + 51 * 100);
  });
});
