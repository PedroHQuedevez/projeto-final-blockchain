const { expect } = require("chai");

describe("Portal news ratings", function () {
  async function deployPortalWithNews() {
    const [, author, reader] = await ethers.getSigners();
    const Portal = await ethers.getContractFactory("Portal");
    const portal = await Portal.deploy();
    await portal.deployed();

    await portal.connect(author).criarNoticia("Título", "Conteúdo");
    const newsAddress = await portal.noticiaPorIndice(0);
    const news = await ethers.getContractAt("Noticia", newsAddress);

    return { news, author, reader };
  }

  it("blocks the author from rating their own news", async function () {
    const { news, author } = await deployPortalWithNews();

    await expect(news.connect(author).avaliar(5))
      .to.be.revertedWith("Autor nao pode avaliar a propria noticia");
  });

  it("allows another account to rate the news", async function () {
    const { news, reader } = await deployPortalWithNews();

    await expect(news.connect(reader).avaliar(4))
      .to.emit(news, "NoticiaAvaliada")
      .withArgs(news.address, reader.address, 4);
    expect(await news.totalVotos()).to.equal(ethers.BigNumber.from(1));
  });
});
