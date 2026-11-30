// Mapa do Brasil em SVG, desenhado a partir do contorno dos estados (adaptado do Radar El Niño).

const URL_CONTORNOS = "https://cdn.jsdelivr.net/npm/@highcharts/map-collection@2.3.0/countries/br/br-all.geo.json";

// O GeoJSON da Highcharts tem o eixo Y para cima; o SVG, para baixo.
const anel = (pontos) => "M" + pontos.map(([x, y]) => `${x},${-y}`).join("L") + "Z";
const poligonosDe = (geometria) => (geometria.type === "Polygon" ? [geometria.coordinates] : geometria.coordinates);

function limites(pontos) {
  const xs = pontos.map(([x]) => x);
  const ys = pontos.map(([, y]) => -y);
  return { x: Math.min(...xs), y: Math.min(...ys), largura: Math.max(...xs) - Math.min(...xs), altura: Math.max(...ys) - Math.min(...ys) };
}

async function carregarContornos() {
  const geojson = await buscarJson(URL_CONTORNOS);
  const todosOsPontos = [];
  const contornos = geojson.features.map(({ properties, geometry }) => {
    const poligonos = poligonosDe(geometry);
    const pontos = poligonos.flat(2);
    const caixa = limites(pontos);
    todosOsPontos.push(...pontos);
    return {
      sigla: properties["hc-a2"],
      caminho: poligonos.flat(1).map(anel).join(""),
      rotuloX: caixa.x + caixa.largura * properties["hc-middle-x"],
      rotuloY: caixa.y + caixa.altura * properties["hc-middle-y"],
    };
  });
  const caixa = limites(todosOsPontos);
  return { viewBox: `${caixa.x} ${caixa.y} ${caixa.largura} ${caixa.altura}`, contornos };
}

function desenharMapa(container, estados, aoEscolher) {
  const porSigla = Object.fromEntries(estados.map((uf) => [uf.sigla, uf]));
  const maior = Math.max(...estados.map((uf) => uf.populacao));
  const intensidade = (uf) => Math.round(12 + Math.sqrt(uf.populacao / maior) * 88);

  return carregarContornos().then(({ viewBox, contornos }) => {
    const svg = criarSvg("svg", { class: "mapa__estados", viewBox, role: "img", "aria-label": "Mapa do Brasil por estado; a cor indica a população" });
    svg.innerHTML =
      contornos.map((c) => `<path d="${c.caminho}" class="mapa__estado" data-sigla="${c.sigla}" style="--intensidade:${intensidade(porSigla[c.sigla])}%"/>`).join("") +
      contornos.map((c) => `<text x="${c.rotuloX}" y="${c.rotuloY}" class="mapa__sigla${intensidade(porSigla[c.sigla]) > 55 ? " mapa__sigla--clara" : ""}">${c.sigla}</text>`).join("");

    const dica = document.createElement("p");
    dica.className = "mapa__dica";
    container.replaceChildren(svg, dica);

    svg.addEventListener("pointermove", (evento) => {
      const estado = evento.target.closest(".mapa__estado");
      dica.classList.toggle("mapa__dica--visivel", Boolean(estado));
      if (!estado) return;
      const uf = porSigla[estado.dataset.sigla];
      const area = container.getBoundingClientRect();
      dica.innerHTML = `<strong>${uf.nome}</strong>${formatarCompacto(uf.populacao)} habitantes<small>Clique para explorar</small>`;
      dica.style.transform = `translate(${evento.clientX - area.left}px, ${evento.clientY - area.top}px)`;
    });
    svg.addEventListener("pointerleave", () => dica.classList.remove("mapa__dica--visivel"));
    svg.addEventListener("click", (evento) => {
      const estado = evento.target.closest(".mapa__estado");
      if (estado) aoEscolher(estado.dataset.sigla);
    });
  });
}
