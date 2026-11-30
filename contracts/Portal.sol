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

    string public titulo;
    string public conteudo;
    address public portal;
    address public autor;
    uint256 public totalVotos;
    int256 public somaAvaliacoes;
    mapping(address => bool) public jaAvaliou;
    Categoria public categoria;

    event NoticiaAvaliada(address indexed noticia, address indexed avaliador, int8 nota);

    constructor() {
        _initialized = true;
    }

    function initialize(
        string calldata titulo_,
        string calldata conteudo_,
        address autor_,
        Categoria categoria_
    ) external initializer {
        require(bytes(titulo_).length > 0, "Titulo obrigatorio");
        require(autor_ != address(0), "Autor invalido");
        titulo = titulo_;
        conteudo = conteudo_;
        autor = autor_;
        portal = msg.sender;
        categoria = categoria_;
    }

    function avaliar(int8 nota) external {
        require(msg.sender != autor, "Autor nao pode avaliar a propria noticia");
        require(nota >= -5 && nota <= 5, "Nota deve ser de -5 a 5");
        require(!jaAvaliou[msg.sender], "Ja avaliou esta noticia");
        jaAvaliou[msg.sender] = true;
        totalVotos += 1;
        somaAvaliacoes += nota;
        emit NoticiaAvaliada(address(this), msg.sender, nota);
    }

    function mediaAvaliacoes() external view returns (int256) {
        if (totalVotos == 0) return 0;
        return somaAvaliacoes / int256(totalVotos);
    }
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
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    address public noticiaTemplate;
    address[] private _noticias;
    mapping(address => bool) private _noticiaDoPortal;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event NoticiaCriada(address indexed noticia, address indexed autor, uint8 indexed categoria, string titulo);
    event GorjetaEnviada(address indexed noticia, address indexed remetente, address indexed autor, uint256 quantidade);

    constructor() {
        _initializeOwner(msg.sender);
        noticiaTemplate = address(new Noticia());
        _mint(msg.sender, 1_000_000 * 10 ** decimals);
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

    function criarNoticia(string calldata titulo, string calldata conteudo, Noticia.Categoria categoria) external returns (address noticia) {
        noticia = Clones.clone(noticiaTemplate);
        Noticia(noticia).initialize(titulo, conteudo, msg.sender, categoria);
        _noticias.push(noticia);
        _noticiaDoPortal[noticia] = true;
        emit NoticiaCriada(noticia, msg.sender, uint8(categoria), titulo);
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
