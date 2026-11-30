const { expect } = require("chai");

describe("Portal news ratings", function () {
  async function deployPortalWithNews() {
    const [owner, author, reader] = await ethers.getSigners();
    const Portal = await ethers.getContractFactory("Portal");
    const portal = await Portal.deploy();
    await portal.deployed();

    await portal.connect(author).criarNoticia("Título", "Conteúdo", 2);
    const newsAddress = await portal.noticiaPorIndice(0);
    const news = await ethers.getContractAt("Noticia", newsAddress);

    return { portal, news, newsAddress, owner, author, reader };
  }

  it("uses Pulitzer as both the token name and symbol", async function () {
    const Portal = await ethers.getContractFactory("Portal");
    const portal = await Portal.deploy();
    await portal.deployed();

    expect(await portal.name()).to.equal("Pulitzer");
    expect(await portal.symbol()).to.equal("Pulitzer");
  });

  it("stores the selected category on the cloned news", async function () {
    const { news } = await deployPortalWithNews();

    expect(await news.categoria()).to.equal(2);
  });

  it("emits the selected category when creating news", async function () {
    const [author] = await ethers.getSigners();
    const Portal = await ethers.getContractFactory("Portal");
    const portal = await Portal.deploy();
    await portal.deployed();
    const tx = await portal.connect(author).criarNoticia("Tecnologia", "Conteúdo", 2);
    const newsAddress = await portal.noticiaPorIndice(0);

    await expect(tx)
      .to.emit(portal, "NoticiaCriada")
      .withArgs(newsAddress, author.address, 2, "Tecnologia");
  });

  it("rejects category values outside the predefined list", async function () {
    const Portal = await ethers.getContractFactory("Portal");
    const portal = await Portal.deploy();
    await portal.deployed();
    const [, author] = await ethers.getSigners();

    await expect(portal.connect(author).criarNoticia("Inválida", "Conteúdo", 6)).to.be.reverted;
  });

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

  it("accepts negative ratings and calculates a negative average", async function () {
    const { news, reader } = await deployPortalWithNews();

    await expect(news.connect(reader).avaliar(-4))
      .to.emit(news, "NoticiaAvaliada")
      .withArgs(news.address, reader.address, -4);
    expect(await news.somaAvaliacoes()).to.equal(ethers.BigNumber.from(-4));
    expect(await news.mediaAvaliacoes()).to.equal(ethers.BigNumber.from(-4));
  });

  it("accepts a neutral rating of zero", async function () {
    const { news, reader } = await deployPortalWithNews();

    await expect(news.connect(reader).avaliar(0))
      .to.emit(news, "NoticiaAvaliada")
      .withArgs(news.address, reader.address, 0);
    expect(await news.totalVotos()).to.equal(ethers.BigNumber.from(1));
    expect(await news.mediaAvaliacoes()).to.equal(ethers.BigNumber.from(0));
  });

  it("rejects ratings outside the -5 to 5 range", async function () {
    const { news, reader } = await deployPortalWithNews();

    await expect(news.connect(reader).avaliar(-6))
      .to.be.revertedWith("Nota deve ser de -5 a 5");
    await expect(news.connect(reader).avaliar(6))
      .to.be.revertedWith("Nota deve ser de -5 a 5");
  });

  it("transfers a tip to the news author and emits an event", async function () {
    const { portal, newsAddress, owner, author } = await deployPortalWithNews();
    const amount = ethers.utils.parseEther("1.5");

    await expect(portal.darGorjeta(newsAddress, amount))
      .to.emit(portal, "GorjetaEnviada")
      .withArgs(newsAddress, owner.address, author.address, amount);
    expect(await portal.balanceOf(owner.address)).to.equal(ethers.utils.parseEther("999998.5"));
    expect(await portal.balanceOf(author.address)).to.equal(amount);
  });

  it("rejects tips to addresses that are not Portal news", async function () {
    const { portal } = await deployPortalWithNews();

    await expect(portal.darGorjeta(ethers.constants.AddressZero, 1))
      .to.be.revertedWith("Noticia invalida");
  });

  it("rejects tips from the article author", async function () {
    const { portal, newsAddress, author } = await deployPortalWithNews();

    await expect(portal.connect(author).darGorjeta(newsAddress, 1))
      .to.be.revertedWith("Autor nao pode dar gorjeta a si mesmo");
  });
});
