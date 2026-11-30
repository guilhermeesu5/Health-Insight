// Utilidades compartilhadas: busca, formatação, SVG e animação de números.

const SVG_NS = "http://www.w3.org/2000/svg";
const reduzirMovimento = matchMedia("(prefers-reduced-motion: reduce)").matches;

async function buscarJson(url) {
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(`${resposta.status} em ${url}`);
  return resposta.json();
}

const numero = new Intl.NumberFormat("pt-BR");
const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const moedaCompacta = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });

const formatarNumero = (valor) => numero.format(Math.round(valor));
const formatarCompacto = (valor) => compacto.format(valor);
const formatarMoeda = (valor) => moedaCompacta.format(valor);
const formatarDecimal = (valor, casas = 2) => valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

function criarSvg(tag, atributos = {}) {
  const elemento = document.createElementNS(SVG_NS, tag);
  for (const [nome, valor] of Object.entries(atributos)) elemento.setAttribute(nome, valor);
  return elemento;
}

function animarNumero(elemento, valorFinal, formatar = formatarNumero) {
  if (reduzirMovimento) return (elemento.textContent = formatar(valorFinal));
  const duracao = 900;
  const inicio = performance.now();
  const passo = (agora) => {
    const progresso = Math.min((agora - inicio) / duracao, 1);
    const suavizado = 1 - Math.pow(1 - progresso, 3);
    elemento.textContent = formatar(valorFinal * suavizado);
    if (progresso < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

// Dispara a transição de elementos SVG/HTML no quadro seguinte ao da inserção.
const aoProximoQuadro = (acao) => requestAnimationFrame(() => requestAnimationFrame(acao));
