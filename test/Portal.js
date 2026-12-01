const { expect } = require("chai");

describe("Portal news ratings", function () {
  async function deployPortalWithNews() {
    const [owner, author, reader, secondReader, thirdReader] = await ethers.getSigners();
    const Portal = await ethers.getContractFactory("Portal");
    const portal = await Portal.deploy();
    await portal.deployed();

    await portal.configurarPeriodosVotacao(20, 20);
    await portal.connect(author).criarNoticia("Título", "Conteúdo", 2);
    const newsAddress = await portal.noticiaPorIndice(0);
    const news = await ethers.getContractAt("Noticia", newsAddress);

    return { portal, news, newsAddress, owner, author, reader, secondReader, thirdReader };
  }

  async function commitmentFor(news, voter, rating, salt) {
    const { chainId } = await ethers.provider.getNetwork();
    return ethers.utils.keccak256(ethers.utils.defaultAbiCoder.encode(
      ["address", "uint256", "address", "int8", "bytes32"],
      [news.address, chainId, voter.address, rating, salt]
    ));
  }

  async function commitVote(news, voter, rating, salt) {
    const commitment = await commitmentFor(news, voter, rating, salt);
    await news.connect(voter).comprometerVoto(commitment);
    return salt;
  }

  async function advanceTo(timestamp) {
    const latest = await ethers.provider.getBlock("latest");
    const target = timestamp.toNumber ? timestamp.toNumber() : timestamp;
    const seconds = target - latest.timestamp;
    if (seconds > 0) await ethers.provider.send("evm_increaseTime", [seconds]);
    await ethers.provider.send("evm_mine", []);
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

  it("funds an initial reward treasury and reserves a fixed budget per news", async function () {
    const { portal, news } = await deployPortalWithNews();

    expect(await portal.balanceOf(portal.address)).to.equal(ethers.utils.parseEther("10000"));
    expect(await portal.recompensasReservadas()).to.equal(ethers.utils.parseEther("100"));
    expect(await portal.saldoDisponivelRecompensas()).to.equal(ethers.utils.parseEther("9900"));
    expect(await news.rewardPoolRemaining()).to.equal(ethers.utils.parseEther("100"));
  });

  it("lets only the owner fund rewards and change periods for future news", async function () {
    const { portal, news, reader, author } = await deployPortalWithNews();
    const firstCommitDeadline = await news.commitDeadline();

    await expect(portal.connect(reader).fundarRecompensas(1)).to.be.revertedWith("Ownable: caller is not the owner");
    await expect(portal.connect(reader).configurarPeriodosVotacao(30, 30)).to.be.revertedWith("Ownable: caller is not the owner");
    const ownerBalanceBefore = await portal.balanceOf((await ethers.getSigners())[0].address);
    await portal.fundarRecompensas(ethers.utils.parseEther("25"));
    expect(await portal.balanceOf(portal.address)).to.equal(ethers.utils.parseEther("10025"));
    expect(await portal.saldoDisponivelRecompensas()).to.equal(ethers.utils.parseEther("9925"));
    expect(await portal.balanceOf((await ethers.getSigners())[0].address)).to.equal(ownerBalanceBefore.sub(ethers.utils.parseEther("25")));

    await portal.configurarPeriodosVotacao(60, 90);
    expect(await portal.commitPeriod()).to.equal(60);
    expect(await portal.revealPeriod()).to.equal(90);
    expect(await news.commitDeadline()).to.equal(firstCommitDeadline);
    const tx = await portal.connect(author).criarNoticia("Nova notícia", "Conteúdo", 0);
    const receipt = await tx.wait();
    const createdBlock = await ethers.provider.getBlock(receipt.blockNumber);
    const secondNews = await ethers.getContractAt("Noticia", await portal.noticiaPorIndice(1));
    expect(await secondNews.commitDeadline()).to.equal(createdBlock.timestamp + 60);
    expect(await secondNews.revealDeadline()).to.equal(createdBlock.timestamp + 150);
  });

  it("blocks the author from committing a vote", async function () {
    const { news, author } = await deployPortalWithNews();

    await expect(news.connect(author).comprometerVoto(ethers.utils.hexZeroPad("0x01", 32)))
      .to.be.revertedWith("Autor nao pode avaliar a propria noticia");
  });

  it("accepts one hidden commitment per voter during the commitment phase", async function () {
    const { news, reader } = await deployPortalWithNews();
    const salt = ethers.utils.hexZeroPad("0x01", 32);
    const commitment = await commitmentFor(news, reader, 4, salt);

    await expect(news.connect(reader).comprometerVoto(commitment))
      .to.emit(news, "VotoComprometido")
      .withArgs(news.address, reader.address, commitment);
    expect(await news.jaComprometeu(reader.address)).to.equal(true);
    await expect(news.connect(reader).comprometerVoto(commitment))
      .to.be.revertedWith("Ja comprometeu um voto");
    await expect(news.mediana()).to.be.revertedWith("Votacao ainda nao finalizada");
  });

  it("rejects a reveal before the reveal phase and rejects an incorrect secret", async function () {
    const { news, reader } = await deployPortalWithNews();
    const salt = ethers.utils.hexZeroPad("0x02", 32);
    await commitVote(news, reader, -4, salt);

    await expect(news.connect(reader).revelarVoto(-4, salt))
      .to.be.revertedWith("Periodo de revelacao ainda nao comecou");
    await advanceTo(await news.commitDeadline());
    await expect(news.connect(reader).revelarVoto(-4, ethers.utils.hexZeroPad("0x03", 32)))
      .to.be.revertedWith("Nota ou segredo incorreto");
  });

  it("rejects uncommitted voters and out-of-range ratings during reveal", async function () {
    const { news, reader, secondReader } = await deployPortalWithNews();
    const salt = ethers.utils.hexZeroPad("0x04", 32);
    await commitVote(news, reader, 0, salt);
    await advanceTo(await news.commitDeadline());

    await expect(news.connect(secondReader).revelarVoto(0, salt))
      .to.be.revertedWith("Voto nao comprometido");
    await expect(news.connect(reader).revelarVoto(6, salt))
      .to.be.revertedWith("Nota deve ser de -5 a 5");
  });

  it("reveals valid ratings, finalizes with the lower median, and pays by consensus proximity", async function () {
    const { portal, news, reader, secondReader, thirdReader } = await deployPortalWithNews();
    const votes = [
      { voter: reader, rating: -5, salt: ethers.utils.hexZeroPad("0x11", 32), weight: 7 },
      { voter: secondReader, rating: -1, salt: ethers.utils.hexZeroPad("0x12", 32), weight: 11 },
      { voter: thirdReader, rating: 4, salt: ethers.utils.hexZeroPad("0x13", 32), weight: 6 }
    ];
    for (const vote of votes) await commitVote(news, vote.voter, vote.rating, vote.salt);
    await advanceTo(await news.commitDeadline());
    for (const vote of votes) {
      await expect(news.connect(vote.voter).revelarVoto(vote.rating, vote.salt))
        .to.emit(news, "NotaRevelada")
        .withArgs(news.address, vote.voter.address, vote.rating);
    }
    await expect(news.connect(reader).revelarVoto(-5, votes[0].salt))
      .to.be.revertedWith("Voto ja revelado");

    expect(await news.totalVotos()).to.equal(3);
    await expect(news.finalizarVotacao()).to.be.revertedWith("Periodo de revelacao ainda ativo");
    await advanceTo(await news.revealDeadline());
    await news.finalizarVotacao();

    expect(await news.votacaoFinalizada()).to.equal(true);
    expect(await news.mediana()).to.equal(-1);
    expect(await news.totalPesoRecompensas()).to.equal(24);
    const expectedReward = ethers.utils.parseEther("100").mul(7).div(24);
    const [, , , , , uncommitted] = await ethers.getSigners();
    await expect(news.connect(uncommitted).reivindicarRecompensa())
      .to.be.revertedWith("Voto nao revelado");
    await news.connect(reader).reivindicarRecompensa();
    expect(await portal.balanceOf(reader.address)).to.equal(expectedReward);
    await expect(news.connect(reader).reivindicarRecompensa())
      .to.be.revertedWith("Recompensa ja reivindicada");
    expect(await news.rewardPoolRemaining()).to.equal(ethers.utils.parseEther("100").sub(expectedReward));
  });

  it("does not award rewards when fewer than three voters reveal", async function () {
    const { portal, news, reader } = await deployPortalWithNews();
    const salt = ethers.utils.hexZeroPad("0x21", 32);
    await commitVote(news, reader, 0, salt);
    await advanceTo(await news.commitDeadline());
    await news.connect(reader).revelarVoto(0, salt);
    await advanceTo(await news.revealDeadline());
    await news.finalizarVotacao();

    expect(await news.totalPesoRecompensas()).to.equal(0);
    expect(await news.rewardPoolRemaining()).to.equal(0);
    expect(await portal.recompensasReservadas()).to.equal(0);
    expect(await portal.saldoDisponivelRecompensas()).to.equal(ethers.utils.parseEther("10000"));
  });

  it("returns unclaimed reward dust to the treasury after the claim deadline", async function () {
    const { portal, news, reader, secondReader, thirdReader } = await deployPortalWithNews();
    const voters = [reader, secondReader, thirdReader];
    const salts = [];
    for (let i = 0; i < voters.length; i++) {
      const salt = ethers.utils.hexZeroPad(ethers.utils.hexlify(i + 31), 32);
      salts.push(salt);
      await commitVote(news, voters[i], 1, salt);
    }
    await advanceTo(await news.commitDeadline());
    for (let i = 0; i < voters.length; i++) await news.connect(voters[i]).revelarVoto(1, salts[i]);
    await advanceTo(await news.revealDeadline());
    await news.finalizarVotacao();
    await news.connect(reader).reivindicarRecompensa();
    await ethers.provider.send("evm_increaseTime", [7 * 24 * 60 * 60 + 1]);
    await ethers.provider.send("evm_mine", []);
    await expect(news.connect(secondReader).reivindicarRecompensa())
      .to.be.revertedWith("Prazo de recompensa encerrado");
    await news.liberarRecompensasExpiradas();

    expect(await news.rewardPoolRemaining()).to.equal(0);
    expect(await portal.recompensasReservadas()).to.equal(0);
    expect(await portal.saldoDisponivelRecompensas()).to.equal(await portal.balanceOf(portal.address));
  });

  it("transfers a tip to the news author and emits an event", async function () {
    const { portal, newsAddress, owner, author } = await deployPortalWithNews();
    const amount = ethers.utils.parseEther("1.5");

    await expect(portal.darGorjeta(newsAddress, amount))
      .to.emit(portal, "GorjetaEnviada")
      .withArgs(newsAddress, owner.address, author.address, amount);
    expect(await portal.balanceOf(owner.address)).to.equal(ethers.utils.parseEther("989998.5"));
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
