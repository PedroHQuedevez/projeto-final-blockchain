// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

/** Minimal initializer guard for contracts deployed behind a proxy/clone. */
abstract contract Initializable {
    bool internal _initialized;

    modifier initializer() {
        require(!_initialized, "Already initialized");
        _initialized = true;
        _;
    }
}

/** Minimal Ownable implementation; ownership is assigned during initialize. */
abstract contract OwnableInitializable is Initializable {
    address private _owner;

    modifier onlyOwner() {
        require(msg.sender == _owner, "Ownable: caller is not the owner");
        _;
    }

    function _initializeOwner(address initialOwner) internal {
        require(initialOwner != address(0), "Owner cannot be zero");
        _owner = initialOwner;
    }

    function owner() public view returns (address) {
        return _owner;
    }
}

/** A single article instance. Its implementation constructor is disabled. */
contract Noticia is Initializable {
    enum Categoria { Geral, Politica, Tecnologia, Ciencia, Esportes, Cultura }

    uint256 public constant MIN_AVALIACOES_REVELADAS = 3;
    uint256 public constant PRAZO_REIVINDICACAO = 7 days;

    string public titulo;
    string public conteudo;
    address public portal;
    address public autor;
    uint256 public totalVotos;
    Categoria public categoria;
    uint256 public commitDeadline;
    uint256 public revealDeadline;
    uint256 public rewardClaimDeadline;
    uint256 public rewardPoolTotal;
    uint256 public rewardPoolRemaining;
    uint256 public totalPesoRecompensas;
    bool public votacaoFinalizada;
    int8 private _mediana;
    mapping(address => bytes32) private _compromissos;
    mapping(address => bool) public jaComprometeu;
    mapping(address => bool) public jaRevelou;
    mapping(address => bool) public recompensaReivindicada;
    mapping(address => int8) private _notasReveladas;
    mapping(int8 => uint256) private _contagemNotas;

    event VotoComprometido(address indexed noticia, address indexed avaliador, bytes32 compromisso);
    event NotaRevelada(address indexed noticia, address indexed avaliador, int8 nota);
    event VotacaoFinalizada(address indexed noticia, int8 mediana, uint256 totalVotos, uint256 orcamentoRecompensas);
    event RecompensaReivindicada(address indexed noticia, address indexed avaliador, uint256 quantidade);

    constructor() {
        _initialized = true;
    }

    function initialize(
        string calldata titulo_,
        string calldata conteudo_,
        address autor_,
        Categoria categoria_,
        uint256 commitPeriod_,
        uint256 revealPeriod_,
        uint256 rewardBudget_
    ) external initializer {
        require(bytes(titulo_).length > 0, "Titulo obrigatorio");
        require(autor_ != address(0), "Autor invalido");
        require(commitPeriod_ > 0 && revealPeriod_ > 0, "Periodos invalidos");
        titulo = titulo_;
        conteudo = conteudo_;
        autor = autor_;
        portal = msg.sender;
        categoria = categoria_;
        commitDeadline = block.timestamp + commitPeriod_;
        revealDeadline = commitDeadline + revealPeriod_;
        rewardPoolTotal = rewardBudget_;
        rewardPoolRemaining = rewardBudget_;
    }

    function comprometerVoto(bytes32 compromisso) external {
        require(block.timestamp < commitDeadline, "Periodo de compromisso encerrado");
        require(msg.sender != autor, "Autor nao pode avaliar a propria noticia");
        require(compromisso != bytes32(0), "Compromisso invalido");
        require(!jaComprometeu[msg.sender], "Ja comprometeu um voto");
        jaComprometeu[msg.sender] = true;
        _compromissos[msg.sender] = compromisso;
        emit VotoComprometido(address(this), msg.sender, compromisso);
    }

    function revelarVoto(int8 nota, bytes32 segredo) external {
        require(block.timestamp >= commitDeadline, "Periodo de revelacao ainda nao comecou");
        require(block.timestamp < revealDeadline, "Periodo de revelacao encerrado");
        require(nota >= -5 && nota <= 5, "Nota deve ser de -5 a 5");
        require(jaComprometeu[msg.sender], "Voto nao comprometido");
        require(!jaRevelou[msg.sender], "Voto ja revelado");
        bytes32 compromisso = keccak256(abi.encode(address(this), block.chainid, msg.sender, nota, segredo));
        require(compromisso == _compromissos[msg.sender], "Nota ou segredo incorreto");

        jaRevelou[msg.sender] = true;
        _notasReveladas[msg.sender] = nota;
        _contagemNotas[nota] += 1;
        totalVotos += 1;
        emit NotaRevelada(address(this), msg.sender, nota);
    }

    function finalizarVotacao() external {
        require(block.timestamp >= revealDeadline, "Periodo de revelacao ainda ativo");
        require(!votacaoFinalizada, "Votacao ja finalizada");

        if (totalVotos >= MIN_AVALIACOES_REVELADAS) {
            uint256 medianaAlvo = (totalVotos - 1) / 2;
            uint256 acumulado;
            for (int8 nota = -5; nota <= 5; nota++) {
                acumulado += _contagemNotas[nota];
                if (acumulado > medianaAlvo) {
                    _mediana = nota;
                    break;
                }
            }
            for (int8 nota = -5; nota <= 5; nota++) {
                totalPesoRecompensas += _contagemNotas[nota] * _pesoDaNota(nota);
            }
        } else {
            uint256 valorNaoUtilizado = rewardPoolRemaining;
            rewardPoolTotal = 0;
            rewardPoolRemaining = 0;
            IPortalRecompensas(portal).liberarRecompensas(address(this), valorNaoUtilizado);
        }

        votacaoFinalizada = true;
        rewardClaimDeadline = block.timestamp + PRAZO_REIVINDICACAO;
        emit VotacaoFinalizada(address(this), _mediana, totalVotos, rewardPoolRemaining);
    }

    function mediana() external view returns (int8) {
        require(votacaoFinalizada, "Votacao ainda nao finalizada");
        return _mediana;
    }

    function reivindicarRecompensa() external {
        require(votacaoFinalizada, "Votacao ainda nao finalizada");
        require(block.timestamp <= rewardClaimDeadline, "Prazo de recompensa encerrado");
        require(totalPesoRecompensas > 0, "Nao ha recompensas nesta votacao");
        require(jaRevelou[msg.sender], "Voto nao revelado");
        require(!recompensaReivindicada[msg.sender], "Recompensa ja reivindicada");

        recompensaReivindicada[msg.sender] = true;
        uint256 quantidade = rewardPoolTotal * _pesoDaNota(_notasReveladas[msg.sender]) / totalPesoRecompensas;
        rewardPoolRemaining -= quantidade;
        if (quantidade > 0) {
            IPortalRecompensas(portal).pagarRecompensa(address(this), msg.sender, quantidade);
        }
        emit RecompensaReivindicada(address(this), msg.sender, quantidade);
    }

    function liberarRecompensasExpiradas() external {
        require(votacaoFinalizada, "Votacao ainda nao finalizada");
        require(block.timestamp > rewardClaimDeadline, "Prazo de recompensa ainda ativo");
        uint256 valorNaoUtilizado = rewardPoolRemaining;
        rewardPoolRemaining = 0;
        if (valorNaoUtilizado > 0) {
            IPortalRecompensas(portal).liberarRecompensas(address(this), valorNaoUtilizado);
        }
    }

    function _pesoDaNota(int8 nota) private view returns (uint256) {
        int256 diferenca = int256(nota) - int256(_mediana);
        if (diferenca < 0) diferenca = -diferenca;
        return 1 + uint256(10 - diferenca);
    }
}

interface IPortalRecompensas {
    function pagarRecompensa(address noticia, address avaliador, uint256 quantidade) external;
    function liberarRecompensas(address noticia, uint256 quantidade) external;
}

/** EIP-1167 minimal proxy deployment. */
library Clones {
    function clone(address implementation) internal returns (address instance) {
        assembly {
            let ptr := mload(0x40)
            mstore(ptr, 0x3d602d80600a3d3981f3363d3d373d3d3d363d73000000000000000000000000)
            mstore(add(ptr, 0x14), shl(0x60, implementation))
            mstore(add(ptr, 0x28), 0x5af43d82803e903d91602b57fd5bf30000000000000000000000000000000000)
            instance := create(0, ptr, 0x37)
        }
        require(instance != address(0), "Clone failed");
    }
}

/** Portal news factory and Pulitzer token. */
contract Portal is OwnableInitializable {
    string public constant name = "Pulitzer";
    string public constant symbol = "Pulitzer";
    uint8 public constant votingVersion = 1;
    uint8 public constant decimals = 18;
    uint256 public constant ORCAMENTO_RECOMPENSA_POR_NOTICIA = 100 ether;
    uint256 public constant TESOURARIA_INICIAL_RECOMPENSAS = 10_000 ether;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    address public noticiaTemplate;
    address[] private _noticias;
    mapping(address => bool) private _noticiaDoPortal;
    uint256 public commitPeriod = 5 minutes;
    uint256 public revealPeriod = 5 minutes;
    uint256 public recompensasReservadas;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event NoticiaCriada(address indexed noticia, address indexed autor, uint8 indexed categoria, string titulo);
    event GorjetaEnviada(address indexed noticia, address indexed remetente, address indexed autor, uint256 quantidade);
    event RecompensasFinanciadas(address indexed financiador, uint256 quantidade);
    event RecompensaReservada(address indexed noticia, uint256 quantidade);
    event RecompensaPaga(address indexed noticia, address indexed avaliador, uint256 quantidade);
    event PeriodosVotacaoAtualizados(uint256 periodoCompromisso, uint256 periodoRevelacao);

    constructor() {
        _initializeOwner(msg.sender);
        noticiaTemplate = address(new Noticia());
        _mint(msg.sender, 1_000_000 * 10 ** decimals);
        _transfer(msg.sender, address(this), TESOURARIA_INICIAL_RECOMPENSAS);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 permitted = allowance[from][msg.sender];
        require(permitted >= amount, "ERC20: insufficient allowance");
        allowance[from][msg.sender] = permitted - amount;
        _transfer(from, to, amount);
        return true;
    }

    function configurarPeriodosVotacao(uint256 periodoCompromisso, uint256 periodoRevelacao) external onlyOwner {
        require(periodoCompromisso > 0 && periodoRevelacao > 0, "Periodos invalidos");
        require(periodoCompromisso <= 30 days && periodoRevelacao <= 30 days, "Periodo excede 30 dias");
        commitPeriod = periodoCompromisso;
        revealPeriod = periodoRevelacao;
        emit PeriodosVotacaoAtualizados(periodoCompromisso, periodoRevelacao);
    }

    function fundarRecompensas(uint256 quantidade) external onlyOwner {
        require(quantidade > 0, "Valor deve ser maior que zero");
        _transfer(msg.sender, address(this), quantidade);
        emit RecompensasFinanciadas(msg.sender, quantidade);
    }

    function saldoDisponivelRecompensas() external view returns (uint256) {
        return balanceOf[address(this)] - recompensasReservadas;
    }

    function criarNoticia(string calldata titulo, string calldata conteudo, Noticia.Categoria categoria) external returns (address noticia) {
        require(balanceOf[address(this)] - recompensasReservadas >= ORCAMENTO_RECOMPENSA_POR_NOTICIA, "Tesouraria de recompensas insuficiente");
        recompensasReservadas += ORCAMENTO_RECOMPENSA_POR_NOTICIA;
        noticia = Clones.clone(noticiaTemplate);
        Noticia(noticia).initialize(titulo, conteudo, msg.sender, categoria, commitPeriod, revealPeriod, ORCAMENTO_RECOMPENSA_POR_NOTICIA);
        _noticias.push(noticia);
        _noticiaDoPortal[noticia] = true;
        emit NoticiaCriada(noticia, msg.sender, uint8(categoria), titulo);
        emit RecompensaReservada(noticia, ORCAMENTO_RECOMPENSA_POR_NOTICIA);
    }

    function darGorjeta(address noticia, uint256 quantidade) external {
        require(_noticiaDoPortal[noticia], "Noticia invalida");
        require(quantidade > 0, "Gorjeta deve ser maior que zero");
        address autor = Noticia(noticia).autor();
        require(msg.sender != autor, "Autor nao pode dar gorjeta a si mesmo");
        _transfer(msg.sender, autor, quantidade);
        emit GorjetaEnviada(noticia, msg.sender, autor, quantidade);
    }

    function totalNoticias() external view returns (uint256) { return _noticias.length; }
    function noticiaPorIndice(uint256 indice) external view returns (address) { return _noticias[indice]; }

    function pagarRecompensa(address noticia, address avaliador, uint256 quantidade) external {
        require(_noticiaDoPortal[msg.sender] && msg.sender == noticia, "Noticia invalida");
        require(quantidade <= recompensasReservadas, "Recompensa nao reservada");
        recompensasReservadas -= quantidade;
        _transfer(address(this), avaliador, quantidade);
        emit RecompensaPaga(noticia, avaliador, quantidade);
    }

    function liberarRecompensas(address noticia, uint256 quantidade) external {
        require(_noticiaDoPortal[msg.sender] && msg.sender == noticia, "Noticia invalida");
        require(quantidade <= recompensasReservadas, "Recompensa nao reservada");
        recompensasReservadas -= quantidade;
    }

    function mint(address to, uint256 amount) external onlyOwner { _mint(to, amount); }

    function _mint(address to, uint256 amount) internal {
        require(to != address(0), "ERC20: mint to zero address");
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function _transfer(address from, address to, uint256 amount) internal {
        require(to != address(0), "ERC20: transfer to zero address");
        require(balanceOf[from] >= amount, "ERC20: transfer amount exceeds balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}
