pragma solidity ^0.8.17;

import "@openzeppelin/contracts/proxy/utils/Initializable.sol";

contract Noticia is Initializable{
    enum Categoria {
        Geral,
        Politica,
        Tecnologia,
        Ciencia,
        Esportes,
        Cultura
    }

    struct Avaliacao{
        address avaliador;
        uint8 notaEmDecimos;
    }

    string public titulo;
    string public conteudo;
    address public autor;
    Categoria public categoria;
    uint256 public prazoVotacao;
    uint256 public somaNotasEmDecimos;

    mapping(address => bool) public jaAvaliou;
    Avaliacao[] public avaliacoes;
    // O QUE SERIA ESSE ENVENT? COMO EXPLICAR?
    event NoticiaAvaliada(
        address indexed noticia,
        address indexed avaliador,
        uint8 notaEmDecimos
    );

    // Por que iremos ter esse disableInitializers?
    // Será que é por conta dela ser criada pelo portal?
    constructor(){
        _disableInitializers();
    }

    // O que seria o calldata? Quer dizer que vem externo?
    function initialize(
        string calldata titulo_,
        string calldata conteudo_,
        address autor_,
        Categoria categoria_,
        uint256 prazoVotacao_
    ) external initializer{
        require(bytes(titulo_).length > 0, "Titulo obrigatorio");
        require(autor_ != address(0), "Autor invalido");
        require(prazoVotacao_ > block.timestamp, "Prazo invalido");

        titulo = titulo_;

        conteudo = conteudo_;

        autor = autor_;

        categoria = categoria_;

        prazoVotacao = prazoVotacao_;
    }

    function avaliar(uint8 notaEmDecimos) external{
        require(block.timestamp < prazoVotacao, "Votacao encerrada");
        require(msg.sender != autor, "Autor nao pode avaliar a propia noticia");
        require(!jaAvaliou[msg.sender], "Carteira ja avaliou");
        require(notaEmDecimos >= 1 && notaEmDecimos <= 50, "Nota ivalida");

        jaAvaliou[msg.sender] = true;
        somaNotasEmDecimos += notaEmDecimos;
        avaliacoes.push(Avaliacao(msg.sender, notaEmDecimos));

        emit NoticiaAvaliada(address(this), msg.sender, notaEmDecimos);

    }

    function totalAvaliacoes() external view returns (uint256){
        return avaliacoes.length;
    }
}