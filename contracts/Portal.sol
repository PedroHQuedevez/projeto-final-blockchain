pragma solidity ^0.8.17;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/proxy/Clones.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "./Noticia.sol";


contract Portal is ERC20, Ownable {

    uint256 public constant RECOMPENSA_MINIMA = 10;
    uint256 public constant RECOMPENSA_MAXIMA = 100;
    uint256 public constant LIMITE_POR_LOTE = 50;

    uint256 private constant CENTESIMOS_POR_DECIMO = 10;
    uint256 private constant DISTANCIA_MAXIMA_EM_DECIMOS = 49;

    struct Resultado{
        bool finalizada;
        uint256 mediaEmCentesimos;
        uint256 somaNotasEmDecimos;
        uint256 totalAvaliacoes;
        uint256 proximaAvaliacao;
    }

    address public immutable noticiaTemplate;
    uint256 public constant duracaoVotacao = 5 minutes;

    mapping(address => bool) public noticiaDoPortal;
    mapping(address => Resultado) public resultados;
    address[] private _noticias;


    // Mesma coisa da dúvida, esses eventos teriam que comunicar no front
    event NoticiaCriada(
        address indexed noticia,
        address indexed autor,
        uint8 indexed categoria,
        string titulo
    );

    event NoticiaFinalizada(
        address indexed noticia,
        uint256 mediaEmCentesimos,
        uint256 totalAvaliacoes
    );

    event RecompensaEmitida(
        address indexed noticia,
        address indexed beneficiario,
        uint256 quantidade,
        bool recompensaDoAutor
    );


    //A parte de atualizar a duração da votação eu ia deixar sem,
    //Não acho necessária
    modifier somenteNoticiaRegistrada(address noticia){
        require(noticiaDoPortal[noticia], "Noticia invalida");
        _;
    }

    constructor () ERC20("Pulitzer", "PUL"){
        noticiaTemplate = address(new Noticia());
    }

    function decimals() public pure override returns (uint8){
        return 2;
    }

    // Quero deixar padrão como 5 minutos, igual estava antes

    function criarNoticia(
        string calldata titulo,
        string calldata conteudo,
        Noticia.Categoria categoria
    ) external returns (address noticia){
        noticia = Clones.clone(noticiaTemplate);
        Noticia(noticia).initialize(
            titulo,
            conteudo,
            msg.sender,
            categoria,
            block.timestamp + duracaoVotacao
        );

        noticiaDoPortal[noticia] = true;
        _noticias.push(noticia);

        emit NoticiaCriada(noticia, msg.sender, uint8(categoria), titulo);
    }

    function totalNoticias() external view returns (uint256){
        return _noticias.length;
    }

    function noticiaPorIndice(uint256 indice) external view returns (address) {
        return _noticias[indice];
    }

    function finalizarNoticia(address noticia) external somenteNoticiaRegistrada(noticia){
        Resultado storage resultado = resultados[noticia];
        require(!resultado.finalizada, "Noticia ja finalizada"); //Auto explicativo

        Noticia artigo = Noticia(noticia);

        require(block.timestamp >= artigo.prazoVotacao(), "Votacao aberta");

        uint256 total = artigo.totalAvaliacoes();
        resultado.finalizada = true;
        resultado.totalAvaliacoes = total;

        if (total > 0){
            uint256 soma = artigo.somaNotasEmDecimos();
            uint256 media = soma * CENTESIMOS_POR_DECIMO / total;

            resultado.somaNotasEmDecimos = soma;
            resultado.mediaEmCentesimos = media;

            address autor = artigo.autor();
            _mint(autor, media);
            emit RecompensaEmitida(noticia, autor, media, true);
        }

        emit NoticiaFinalizada(noticia, resultado.mediaEmCentesimos, total);
        _emitirLote(noticia);
    }
    //Fiquei um pouco perdido nesse trecho de lotes
    function emitirProximoLote(address noticia) external somenteNoticiaRegistrada(noticia){
        Resultado storage resultado = resultados[noticia];
        require(resultado.finalizada, "Noticia nao finalizada");
        require(resultado.proximaAvaliacao < resultado.totalAvaliacoes, "Todos os avaliadores ja foram pagos");
        _emitirLote(noticia);
    }

    function _emitirLote(address noticia) private {
        Resultado storage resultado = resultados[noticia];
        uint256 inicio = resultado.proximaAvaliacao;
        uint256 total = resultado.totalAvaliacoes;
        uint256 fim = inicio + LIMITE_POR_LOTE;

        if (fim > total){
            fim = total;
        }

        resultado.proximaAvaliacao = fim;
        Noticia artigo = Noticia(noticia);

        for (uint256 i = inicio; i < fim; ++i){
            (address avaliador, uint8 nota) = artigo.avaliacoes(i);
            uint256 recompensa = _calcularRecompensa(
                nota,
                resultado.somaNotasEmDecimos,
                total
            );
            _mint(avaliador, recompensa);
            emit RecompensaEmitida(noticia, avaliador, recompensa, false);
        }
    }

    function _calcularRecompensa(
        uint8 notaEmDecimos,
        uint256 somaNotas,
        uint256 total
    ) private pure returns (uint256){
        uint256 notaVezesTotal = uint256(notaEmDecimos) * total;
        uint256 distanciaVezesTotal = notaVezesTotal >= somaNotas
            ? notaVezesTotal - somaNotas
            : somaNotas - notaVezesTotal;

        uint256 distanciaMaximaVezesTotal = DISTANCIA_MAXIMA_EM_DECIMOS * total;
        uint256 proximidadeVezesTotal = distanciaMaximaVezesTotal - distanciaVezesTotal;

        return RECOMPENSA_MINIMA
            + (RECOMPENSA_MAXIMA - RECOMPENSA_MINIMA) * proximidadeVezesTotal
                / distanciaMaximaVezesTotal;
    }
}
