const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Pulitzer ERC-20 do Portal", function () {
  it("usa duas casas decimais e permite transferir tokens emitidos", async function () {
    const [autor, avaliador, destinatario] = await ethers.getSigners();
    const portal = await (await ethers.getContractFactory("Portal")).deploy();
    expect(await portal.name()).to.equal("Pulitzer");
    expect(await portal.symbol()).to.equal("PUL");
    expect(await portal.decimals()).to.equal(2);
    expect(await portal.owner()).to.equal(autor.address);
    expect(await portal.totalSupply()).to.equal(0);

    await portal.criarNoticia("Titulo", "Conteudo", 0);
    const noticia = await ethers.getContractAt("Noticia", await portal.noticiaPorIndice(0));
    await noticia.connect(avaliador).avaliar(25);
    await time.increaseTo(await noticia.prazoVotacao());
    await portal.finalizarNoticia(noticia.address);

    await expect(portal.connect(avaliador).transfer(destinatario.address, 40))
      .to.emit(portal, "Transfer").withArgs(avaliador.address, destinatario.address, 40);
    expect(await portal.balanceOf(avaliador.address)).to.equal(60);
    expect(await portal.balanceOf(destinatario.address)).to.equal(40);
  });
});
