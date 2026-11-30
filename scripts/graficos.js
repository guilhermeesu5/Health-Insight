// Gráficos em SVG puro, sem bibliotecas: curva epidêmica, medidor de Rt e anel.

const MARGEM = { topo: 12, direita: 8, base: 26, esquerda: 40 };

function escalaLinear([dominioMin, dominioMax], [faixaMin, faixaMax]) {
  const proporcao = (faixaMax - faixaMin) / (dominioMax - dominioMin || 1);
  return (valor) => faixaMin + (valor - dominioMin) * proporcao;
}

function caminhoSuave(pontos) {
  return pontos.reduce((caminho, [x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const [xAnterior, yAnterior] = pontos[i - 1];
    const meio = (xAnterior + x) / 2;
    return `${caminho} C${meio},${yAnterior} ${meio},${y} ${x},${y}`;
  }, "");
}

function desenharCurvaEpidemia(container, serie, rotulos = { linha: "estimados", barra: "notificados" }) {
  container.replaceChildren();
  const largura = container.clientWidth;
  const altura = container.clientHeight;
  const maximo = Math.max(...serie.map((s) => s.maximo), 1) * 1.1;
  // Cada ponto ocupa uma faixa; recuar meia faixa nas pontas mantém as barras dentro do gráfico.
  const faixa = (largura - MARGEM.esquerda - MARGEM.direita) / serie.length;
  const x = escalaLinear([0, serie.length - 1], [MARGEM.esquerda + faixa / 2, largura - MARGEM.direita - faixa / 2]);
  const y = escalaLinear([0, maximo], [altura - MARGEM.base, MARGEM.topo]);
  const larguraBarra = Math.min(Math.max(faixa * 0.3, 2), 14);

  const svg = criarSvg("svg", { viewBox: `0 0 ${largura} ${altura}` });
  svg.innerHTML = `<defs><linearGradient id="gradiente-area" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#009994" stop-opacity="0.28"/><stop offset="1" stop-color="#009994" stop-opacity="0"/>
  </linearGradient></defs>`;

  for (const fracao of [0, 0.25, 0.5, 0.75, 1]) {
    const valor = maximo * fracao;
    svg.append(criarSvg("line", { class: "grafico__grade", x1: MARGEM.esquerda, x2: largura - MARGEM.direita, y1: y(valor), y2: y(valor) }));
    const rotulo = criarSvg("text", { class: "grafico__eixo", x: MARGEM.esquerda - 8, y: y(valor) + 3, "text-anchor": "end" });
    rotulo.textContent = formatarCompacto(valor);
    svg.append(rotulo);
  }

  const intervalo = Math.ceil(serie.length / 7);
  serie.forEach((semana, i) => {
    if ((serie.length - 1 - i) % intervalo !== 0) return;
    const rotulo = criarSvg("text", { class: "grafico__eixo", x: x(i), y: altura - 6, "text-anchor": "middle" });
    rotulo.textContent = semana.rotulo;
    svg.append(rotulo);
  });

  const superior = serie.map((s, i) => [x(i), y(s.maximo)]);
  const inferior = serie.map((s, i) => [x(i), y(s.minimo)]).reverse();
  svg.append(criarSvg("path", { class: "grafico__faixa", d: `${caminhoSuave(superior)} L${inferior.map((p) => p.join(",")).join(" L")} Z` }));

  serie.forEach((s, i) => {
    const altBarra = y(0) - y(s.notificado);
    svg.append(criarSvg("rect", { class: "grafico__barra", x: x(i) - larguraBarra / 2, y: y(s.notificado), width: larguraBarra, height: Math.max(altBarra, 0), rx: 1 }));
  });

  const estimados = serie.map((s, i) => [x(i), y(s.estimado)]);
  const linha = caminhoSuave(estimados);
  svg.append(criarSvg("path", { class: "grafico__area", d: `${linha} L${x(serie.length - 1)},${y(0)} L${x(0)},${y(0)} Z` }));
  svg.append(criarSvg("path", { class: "grafico__linha", d: linha, pathLength: 1 }));

  const mira = criarSvg("line", { class: "grafico__mira", y1: MARGEM.topo, y2: y(0) });
  const ponto = criarSvg("circle", { class: "grafico__ponto", r: 4.5 });
  svg.append(mira, ponto);

  const dica = document.createElement("div");
  dica.className = "dica";
  container.append(svg, dica);
  ativarDica(container, serie, rotulos, { x, y, mira, ponto, dica });
}

function ativarDica(container, serie, rotulos, { x, y, mira, ponto, dica }) {
  container.addEventListener("pointermove", (evento) => {
    const limites = container.getBoundingClientRect();
    const posicao = evento.clientX - limites.left;
    const passo = (x(1) - x(0)) || 1;
    const i = Math.min(Math.max(Math.round((posicao - x(0)) / passo), 0), serie.length - 1);
    const semana = serie[i];
    mira.setAttribute("x1", x(i));
    mira.setAttribute("x2", x(i));
    ponto.setAttribute("cx", x(i));
    ponto.setAttribute("cy", y(semana.estimado));
    const rt = Number.isFinite(semana.rt) ? ` · Rt ${formatarDecimal(semana.rt)}` : "";
    const barra = rotulos.barra ? `${formatarNumero(semana.notificado)} ${rotulos.barra}<br>` : "";
    dica.innerHTML = `<strong>${formatarNumero(semana.estimado)} ${rotulos.linha}</strong>${barra}${semana.rotulo}${rt}`;
    const deslocamento = x(i) > limites.width * 0.65 ? -dica.offsetWidth - 14 : 14;
    dica.style.transform = `translate(${x(i) + deslocamento}px, ${MARGEM.topo}px)`;
    container.classList.add("grafico--ativo");
  });
  container.addEventListener("pointerleave", () => container.classList.remove("grafico--ativo"));
}

function criarMedidorRt(rt) {
  const svg = criarSvg("svg", { class: "alerta__medidor", viewBox: "0 0 64 38" });
  const arco = "M6,34 A26,26 0 0 1 58,34";
  const preenchimento = criarSvg("path", { class: "alerta__arco", d: arco, pathLength: 1 });
  const texto = criarSvg("text", { class: "alerta__agulha", x: 32, y: 33 });
  texto.textContent = Number.isFinite(rt) ? formatarDecimal(rt) : "—";
  if (rt > 1) preenchimento.style.stroke = "var(--alerta-3)";
  svg.append(criarSvg("path", { class: "alerta__trilho", d: arco }), preenchimento, texto);
  aoProximoQuadro(() => (preenchimento.style.strokeDashoffset = 1 - Math.min(rt / 2, 1)));
  return svg;
}

function criarAnel(fracao) {
  const svg = criarSvg("svg", { class: "uti__anel", viewBox: "0 0 96 96" });
  const progresso = criarSvg("circle", { class: "uti__progresso", cx: 48, cy: 48, r: 40, pathLength: 1 });
  svg.append(criarSvg("circle", { class: "uti__trilho", cx: 48, cy: 48, r: 40 }), progresso);
  aoProximoQuadro(() => (progresso.style.strokeDashoffset = 1 - fracao));
  return svg;
}
