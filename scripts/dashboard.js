// Painel de saúde pública: junta IBGE, InfoDengue e CNES para o estado escolhido.

const API = {
  estados: "https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome",
  populacao: "https://servicodados.ibge.gov.br/api/v3/agregados/6579/periodos/-1/variaveis/9324?localidades=N3[all]",
  infodengue: "/proxy/infodengue/alertcity",
  srag: "dados/srag.json",
  sih: "dados/sih.json",
  cnes: "/proxy/cnes/estabelecimentos",
};

const CAPITAIS = {
  AC: [1200401, "Rio Branco"], AL: [2704302, "Maceió"], AP: [1600303, "Macapá"], AM: [1302603, "Manaus"],
  BA: [2927408, "Salvador"], CE: [2304400, "Fortaleza"], DF: [5300108, "Brasília"], ES: [3205309, "Vitória"],
  GO: [5208707, "Goiânia"], MA: [2111300, "São Luís"], MT: [5103403, "Cuiabá"], MS: [5002704, "Campo Grande"],
  MG: [3106200, "Belo Horizonte"], PA: [1501402, "Belém"], PB: [2507507, "João Pessoa"], PR: [4106902, "Curitiba"],
  PE: [2611606, "Recife"], PI: [2211001, "Teresina"], RJ: [3304557, "Rio de Janeiro"], RN: [2408102, "Natal"],
  RS: [4314902, "Porto Alegre"], RO: [1100205, "Porto Velho"], RR: [1400100, "Boa Vista"], SC: [4205407, "Florianópolis"],
  SP: [3550308, "São Paulo"], SE: [2800308, "Aracaju"], TO: [1721000, "Palmas"],
};

const TIPOS_DE_UNIDADE = [
  { nome: "Centros de saúde e UBS", codigos: [2], grupo: "atencaoBasica" },
  { nome: "Postos de saúde", codigos: [1], grupo: "atencaoBasica" },
  { nome: "Hospitais gerais", codigos: [5], grupo: "hospitais" },
  { nome: "Hospitais especializados", codigos: [7], grupo: "hospitais" },
  { nome: "Pronto atendimento (UPA)", codigos: [73] },
  { nome: "Policlínicas", codigos: [4] },
];

const ROTULOS_ARBOVIROSE = { linha: "casos estimados", barra: "notificados", periodo: "semana" };
const ROTULOS_RESPIRATORIA = { linha: "casos de SRAG", barra: "internados em UTI", periodo: "semana" };

const DOENCAS = [
  { chave: "dengue", nome: "Dengue", rotulos: ROTULOS_ARBOVIROSE },
  { chave: "chikungunya", nome: "Chikungunya", rotulos: ROTULOS_ARBOVIROSE },
  { chave: "zika", nome: "Zika", rotulos: ROTULOS_ARBOVIROSE },
];

// Séries geradas pelo ETL em etl/srag.py a partir do SIVEP-Gripe.
const DOENCAS_RESPIRATORIAS = [
  { chave: "srag", nome: "SRAG", rotulos: ROTULOS_RESPIRATORIA },
  { chave: "influenza", nome: "Influenza", rotulos: ROTULOS_RESPIRATORIA },
  { chave: "covid", nome: "Covid-19", rotulos: ROTULOS_RESPIRATORIA },
  { chave: "vsr", nome: "VSR", rotulos: ROTULOS_RESPIRATORIA },
];

// Série mensal gerada pelo ETL em etl/sih.py a partir do SIH-SUS.
const CANCER = { chave: "cancer", nome: "Câncer", rotulos: { linha: "internações oncológicas", barra: "cirurgias oncológicas", periodo: "mês" } };

const ROTULOS_HOSPITALAR = { linha: "internações", barra: "em hospitais públicos", periodo: "mês" };

const NIVEIS = { 1: "Baixo", 2: "Atenção", 3: "Transmissão", 4: "Epidemia" };


const PAGINA_CNES = 20;
const elementos = {
  seletor: document.getElementById("seletor-estado"),
  nome: document.getElementById("estado-nome"),
  descricao: document.getElementById("estado-descricao"),
  status: document.getElementById("status"),
  insight: document.getElementById("insight"),
  grafico: document.getElementById("grafico-epidemia"),
  epidemiaTitulo: document.getElementById("epidemia-titulo"),
  epidemiaSubtitulo: document.getElementById("epidemia-subtitulo"),
  seletorDoenca: document.getElementById("seletor-doenca"),
  legendaLinha: document.getElementById("legenda-linha"),
  legendaBarra: document.getElementById("legenda-barra"),
  panorama: document.getElementById("panorama"),
  panoramaTitulo: document.getElementById("panorama-titulo"),
  panoramaSubtitulo: document.getElementById("panorama-subtitulo"),
  mapa: document.getElementById("mapa"),
  rede: document.getElementById("rede-lista"),
  uti: document.getElementById("uti"),
  causas: document.getElementById("causas"),
};

const estado = { lista: [], atual: null, requisicao: 0, contagens: [], srag: null, sih: null, doencas: [], serieGrafico: [] };

const indicador = (chave) => document.querySelector(`[data-indicador="${chave}"]`);

function definirStatus(texto, tipo) {
  elementos.status.className = `status status--${tipo}`;
  elementos.status.lastChild.textContent = texto;
}

async function carregarEstados() {
  const [estados, populacao] = await Promise.all([buscarJson(API.estados), buscarJson(API.populacao)]);
  const series = populacao[0].resultados[0].series;
  const porId = Object.fromEntries(series.map((s) => [s.localidade.id, Number(Object.values(s.serie)[0])]));
  return estados.map((uf) => ({ id: uf.id, sigla: uf.sigla, nome: uf.nome, regiao: uf.regiao.nome, populacao: porId[uf.id] }));
}

// O CNES não informa o total: busca a última página cheia por busca binária.
async function contarEstabelecimentos(idUf, codigoTipo) {
  const tamanhoDaPagina = async (offset) => {
    const dados = await buscarJson(`${API.cnes}?codigo_uf=${idUf}&codigo_tipo_unidade=${codigoTipo}&status=1&limit=${PAGINA_CNES}&offset=${offset}`);
    return dados.estabelecimentos.length;
  };
  let cheia = 0;
  let parcial = PAGINA_CNES;
  let tamanhoParcial = await tamanhoDaPagina(0);
  if (tamanhoParcial < PAGINA_CNES) return tamanhoParcial;
  while ((tamanhoParcial = await tamanhoDaPagina(parcial)) === PAGINA_CNES) [cheia, parcial] = [parcial, parcial * 2];
  while (parcial - cheia > PAGINA_CNES) {
    const meio = cheia + Math.floor((parcial - cheia) / PAGINA_CNES / 2) * PAGINA_CNES;
    const tamanho = await tamanhoDaPagina(meio);
    if (tamanho === PAGINA_CNES) cheia = meio;
    else [parcial, tamanhoParcial] = [meio, tamanho];
  }
  return parcial + tamanhoParcial;
}

async function buscarArbovirose(geocodigo, doenca) {
  const ano = new Date().getFullYear();
  const parametros = new URLSearchParams({ geocode: geocodigo, disease: doenca, format: "json", ew_start: 1, ew_end: 53, ey_start: ano - 1, ey_end: ano });
  const semanas = await buscarJson(`${API.infodengue}?${parametros}`);
  return semanas
    .sort((a, b) => a.SE - b.SE)
    .slice(-26)
    .map((s) => ({
      rotulo: `${String(s.SE).slice(4)}/${String(s.SE).slice(2, 4)}`,
      estimado: s.casos_est,
      minimo: s.casos_est_min,
      maximo: s.casos_est_max,
      notificado: s.casos,
      rt: s.Rt,
      nivel: s.nivel,
      incidencia: s.p_inc100k,
    }));
}

function renderizarSeletor() {
  elementos.seletor.innerHTML = estado.lista.map((uf) => `<option value="${uf.sigla}">${uf.nome}</option>`).join("");
  elementos.seletor.addEventListener("change", () => selecionarEstado(elementos.seletor.value));
}

function marcarEstadoNoMapa(sigla) {
  document.querySelectorAll(".mapa__estado").forEach((caminho) => caminho.classList.toggle("mapa__estado--ativo", caminho.dataset.sigla === sigla));
}

function renderizarMapa() {
  desenharMapa(elementos.mapa, estado.lista, selecionarEstado)
    .then(() => marcarEstadoNoMapa(estado.atual?.sigla))
    .catch(() => (elementos.mapa.innerHTML = `<p class="vazio">Não foi possível carregar o mapa.</p>`));
}

function renderizarCabecalho(uf) {
  const [, capital] = CAPITAIS[uf.sigla];
  elementos.nome.textContent = uf.nome;
  elementos.descricao.textContent = `Região ${uf.regiao} · capital ${capital}`;
  elementos.seletor.value = uf.sigla;
  elementos.epidemiaSubtitulo.textContent = `${capital} · últimas 26 semanas epidemiológicas`;
  marcarEstadoNoMapa(uf.sigla);
  animarNumero(indicador("populacao"), uf.populacao, formatarCompacto);
}

function renderizarCurva() {
  const escolhida = estado.doencas.find(({ doenca }) => doenca.chave === elementos.seletorDoenca.value);
  if (!escolhida) return;
  const { doenca, serie, origem } = escolhida;
  elementos.epidemiaTitulo.textContent = `Curva · ${doenca.nome}`;
  elementos.epidemiaSubtitulo.textContent = origem;
  elementos.legendaLinha.textContent = doenca.rotulos.linha;
  elementos.legendaBarra.textContent = doenca.rotulos.barra ?? "";
  elementos.legendaBarra.hidden = !doenca.rotulos.barra;
  estado.serieGrafico = serie ?? [];
  if (estado.serieGrafico.length) desenharCurvaEpidemia(elementos.grafico, estado.serieGrafico, doenca.rotulos);
  else elementos.grafico.innerHTML = `<p class="vazio">Sem dados de ${escolhida.doenca.nome.toLowerCase()} para esta capital.</p>`;
  renderizarDestaque(escolhida);
  renderizarPanorama(escolhida);
  escreverInsight();
}

function seriesRespiratorias(uf) {
  const doEstado = estado.srag?.estados[uf.sigla];
  const origem = `${uf.nome} · SIVEP-Gripe · até a semana ${estado.srag?.ultimaSemana}/${estado.srag?.ano}`;
  return DOENCAS_RESPIRATORIAS.map((doenca) => ({
    doenca,
    origem,
    serie: doEstado?.[doenca.chave].map((s) => ({
      rotulo: `${s.semana}/${String(estado.srag.ano).slice(2)}`,
      estimado: s.casos,
      minimo: s.casos,
      maximo: s.casos,
      notificado: s.uti,
      rt: NaN,
    })),
  }));
}

const somar = (serie, campo) => serie.reduce((total, ponto) => total + ponto[campo], 0);
const maiusculo = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);
const seta = (variacao) => `${variacao >= 0 ? "▲" : "▼"} ${formatarDecimal(Math.abs(variacao), 1)}%`;
const variacaoPercentual = (atual, anterior) => ((atual - anterior) / (anterior || 1)) * 100;

function definirMetrica(posicao, rotulo, valor, fonte) {
  document.getElementById(`destaque-rotulo-${posicao}`).textContent = rotulo;
  document.getElementById(`destaque-fonte-${posicao}`).textContent = fonte;
  const campo = document.getElementById(`destaque-valor-${posicao}`);
  if (valor === null) campo.textContent = "—";
  else animarNumero(campo, valor);
}

function renderizarDestaque({ doenca, serie }) {
  const { linha, barra, periodo } = doenca.rotulos;
  if (!serie?.length) {
    definirMetrica(1, maiusculo(linha), null, `Sem dados de ${doenca.nome}`);
    return definirMetrica(2, "Total no período", null, "");
  }
  const [anterior, atual] = serie.slice(-2);
  definirMetrica(1, `${maiusculo(linha)} · ${atual.rotulo}`, atual.estimado, `${seta(variacaoPercentual(atual.estimado, anterior.estimado))} vs. ${periodo} anterior`);
  if (barra) definirMetrica(2, `${maiusculo(barra)} · ${atual.rotulo}`, atual.notificado, `${formatarDecimal((atual.notificado / (atual.estimado || 1)) * 100, 1)}% do total`);
  else definirMetrica(2, "Total no período", somar(serie, "estimado"), `${serie.length} ${periodo === "mês" ? "meses" : "semanas"} · ${doenca.nome}`);
}

function blocoPanorama(rotulo, valor, detalhe) {
  return `<div class="panorama__item"><p class="panorama__rotulo">${rotulo}</p><p class="panorama__valor">${valor}</p><p class="panorama__detalhe">${detalhe}</p></div>`;
}

// Sem Rt na fonte, o ritmo compara os últimos períodos com os anteriores (acima de 1 = crescimento).
function nivelDoRitmo(ritmo) {
  if (ritmo < 0.95) return { nivel: 1, nome: "Em queda" };
  if (ritmo <= 1.1) return { nivel: 2, nome: "Estável" };
  if (ritmo <= 1.3) return { nivel: 3, nome: "Em alta" };
  return { nivel: 4, nome: "Alta forte" };
}

function criarAlerta({ indice, nomeIndice, detalhe, nivel, nomeNivel }) {
  const alerta = document.createElement("div");
  alerta.className = "alerta";
  alerta.innerHTML = `<div><p class="alerta__nome">${nomeIndice} ${formatarDecimal(indice)}</p><p class="alerta__detalhe">${detalhe}</p></div>
    <span class="alerta__nivel alerta__nivel--${nivel}">${nomeNivel}</span>`;
  alerta.prepend(criarMedidorRt(indice));
  return alerta;
}

function renderizarPanorama({ doenca, serie, origem }) {
  elementos.panoramaTitulo.textContent = `Panorama · ${doenca.nome}`;
  elementos.panoramaSubtitulo.textContent = origem;
  if (!serie?.length) return (elementos.panorama.innerHTML = `<p class="vazio">Sem dados disponíveis para esta doença.</p>`);

  const { linha, barra, periodo } = doenca.rotulos;
  const plural = periodo === "mês" ? "meses" : "semanas";
  const total = somar(serie, "estimado");
  const media = total / serie.length;
  const ultima = serie.at(-1);
  const pico = serie.reduce((maior, ponto) => (ponto.estimado > maior.estimado ? ponto : maior));
  const janela = Math.min(4, Math.floor(serie.length / 2));
  const recente = somar(serie.slice(-janela), "estimado");
  const anterior = somar(serie.slice(-janela * 2, -janela), "estimado");
  const incidencia = (total / estado.atual.populacao) * 100000;
  const totalBarra = somar(serie, "notificado");

  const blocos = [
    blocoPanorama("Total no período", formatarNumero(total), `${linha} · ${serie.length} ${plural}`),
    blocoPanorama(`Média por ${periodo}`, formatarNumero(media), linha),
    blocoPanorama("Pico", formatarNumero(pico.estimado), pico.rotulo),
    blocoPanorama("Tendência", seta(variacaoPercentual(recente, anterior)), `últimos ${janela} vs. ${janela} anteriores`),
    barra
      ? blocoPanorama(maiusculo(barra), formatarNumero(totalBarra), `${formatarDecimal((totalBarra / (total || 1)) * 100, 1)}% do total`)
      : blocoPanorama("Incidência", formatarDecimal(incidencia, 1), `por 100 mil hab. no período`),
    blocoPanorama(`Último ${periodo} vs. média`, seta(variacaoPercentual(ultima.estimado, media)), `${formatarNumero(ultima.estimado)} em ${ultima.rotulo}`),
  ];
  elementos.panorama.innerHTML = `<div class="panorama__grade">${blocos.join("")}</div>`;

  const temRt = Number.isFinite(ultima.rt);
  const ritmo = recente / (anterior || 1);
  const nivelRitmo = nivelDoRitmo(ritmo);
  elementos.panorama.prepend(criarAlerta(temRt
    ? { indice: ultima.rt, nomeIndice: "Rt", detalhe: `${formatarDecimal(ultima.incidencia, 1)} casos /100 mil hab.`, nivel: ultima.nivel, nomeNivel: NIVEIS[ultima.nivel] }
    : { indice: ritmo, nomeIndice: "Ritmo", detalhe: `${formatarDecimal(incidencia, 1)} /100 mil hab. no período`, nivel: nivelRitmo.nivel, nomeNivel: nivelRitmo.nome }));
}


function renderizarBarras(lista, itens) {
  const maior = Math.max(...itens.map((item) => item.total), 1);
  lista.innerHTML = [...itens]
    .sort((a, b) => b.total - a.total)
    .map((item) => `<li class="rede__item"><span class="rede__nome">${item.nome}</span><span class="rede__total">${formatarNumero(item.total)}</span>
      <div class="rede__trilho"><div class="rede__barra" data-fracao="${item.total / maior}"></div></div></li>`)
    .join("");
  aoProximoQuadro(() => lista.querySelectorAll(".rede__barra").forEach((barra) => (barra.style.transform = `scaleX(${barra.dataset.fracao})`)));
}

function renderizarRedeCarregando() {
  elementos.rede.innerHTML = TIPOS_DE_UNIDADE.map((t) => `<li class="rede__item rede__item--carregando"><span class="rede__nome">${t.nome}</span><span class="rede__total">…</span><div class="rede__trilho"></div></li>`).join("");
}

function renderizarIndicadoresDaRede(uf, contagens) {
  const somar = (grupo) => contagens.filter((c) => c.grupo === grupo).reduce((total, c) => total + c.total, 0);
  estado.contagens = contagens;
  const atencaoBasica = somar("atencaoBasica");
  animarNumero(indicador("atencaoBasica"), atencaoBasica);
  animarNumero(indicador("hospitais"), somar("hospitais"));
  indicador("habitantesPorUbs").textContent = `1 unidade para cada ${formatarNumero(uf.populacao / (atencaoBasica || 1))} hab.`;
  return atencaoBasica;
}

const rotuloDoMes = (anoMes) => {
  const data = new Date(Number(anoMes.slice(0, 4)), Number(anoMes.slice(4)) - 1);
  return `${data.toLocaleString("pt-BR", { month: "short" }).replace(".", "")}/${anoMes.slice(2, 4)}`;
};

function renderizarUti(uf) {
  const srag = estado.srag?.estados[uf.sigla]?.srag ?? [];
  const meses = estado.sih?.estados[uf.sigla]?.meses ?? [];
  const casos = srag.reduce((total, s) => total + s.casos, 0);
  const uti = srag.reduce((total, s) => total + s.uti, 0);
  const investimento = meses.reduce((total, m) => total + m.valor, 0);
  const maiorMes = Math.max(...meses.map((m) => m.valor), 1);
  const colunas = meses.map((m, i) => `<button class="uti__coluna" type="button" data-indice="${i}" style="--altura:${(m.valor / maiorMes) * 100}%" aria-label="${rotuloDoMes(m.mes)}: ${formatarMoeda(m.valor)}"></button>`).join("");
  const totalDoPeriodo = `pagos pelo SUS em internações · ${meses.length} meses`;
  elementos.uti.innerHTML = `
    <div class="uti__ocupacao"><div><p class="uti__numero">${formatarNumero(uti)}</p>
    <p class="uti__rotulo">internados em UTI por SRAG em 26 semanas · ${formatarDecimal((uti / (casos || 1)) * 100, 1)}% dos casos</p></div></div>
    <div><p class="uti__numero" data-investimento="valor">${formatarMoeda(investimento)}</p><p class="uti__rotulo" data-investimento="rotulo">${totalDoPeriodo}</p></div>
    <div class="uti__colunas">${colunas}</div>
    <div class="uti__legenda"><span>${meses.length ? rotuloDoMes(meses[0].mes) : ""}</span><span>${meses.length ? rotuloDoMes(meses.at(-1).mes) : ""}</span></div>`;
  elementos.uti.querySelector(".uti__ocupacao").prepend(criarAnel(uti / (casos || 1)));
  aoProximoQuadro(() => elementos.uti.querySelectorAll(".uti__coluna").forEach((coluna) => (coluna.style.transform = "scaleY(1)")));

  // Clicar numa barra mostra o valor daquele mês; clicar de novo volta ao total do período.
  elementos.uti.querySelector(".uti__colunas").addEventListener("click", (evento) => {
    const coluna = evento.target.closest(".uti__coluna");
    if (!coluna) return;
    const desmarcar = coluna.classList.contains("uti__coluna--ativa");
    elementos.uti.querySelectorAll(".uti__coluna").forEach((c) => c.classList.toggle("uti__coluna--ativa", c === coluna && !desmarcar));
    const mes = meses[coluna.dataset.indice];
    elementos.uti.querySelector('[data-investimento="valor"]').textContent = formatarMoeda(desmarcar ? investimento : mes.valor);
    elementos.uti.querySelector('[data-investimento="rotulo"]').textContent = desmarcar ? totalDoPeriodo : `pagos pelo SUS em internações em ${rotuloDoMes(mes.mes)}`;
  });
}

function renderizarCausas(uf) {
  const causas = estado.sih?.estados[uf.sigla]?.principaisCausas ?? [];
  if (!causas.length) return (elementos.causas.innerHTML = `<li class="vazio">SIH-SUS indisponível.</li>`);
  renderizarBarras(elementos.causas, causas.map((c) => ({ nome: c.nome, total: c.internacoes })));
}

function seriesHospitalares(uf) {
  const doEstado = estado.sih?.estados[uf.sigla]?.doencas ?? {};
  return (estado.sih?.doencas ?? []).map(({ chave, nome }) => ({
    doenca: { chave, nome, rotulos: ROTULOS_HOSPITALAR },
    origem: `${uf.nome} · SIH-SUS · internações por mês`,
    serie: doEstado[chave]?.map((m) => ({ rotulo: rotuloDoMes(m.mes), estimado: m.internacoes, minimo: m.internacoes, maximo: m.internacoes, notificado: m.publico, rt: NaN })),
  }));
}

function adicionarDoencasHospitalares() {
  const grupo = elementos.seletorDoenca.querySelector('optgroup[label^="Hospitalar"]');
  for (const { chave, nome } of estado.sih?.doencas ?? []) grupo.append(new Option(nome, chave));
}

function serieDeCancer(uf) {
  const meses = estado.sih?.estados[uf.sigla]?.meses;
  return {
    doenca: CANCER,
    origem: `${uf.nome} · SIH-SUS · internações por mês`,
    serie: meses?.map((m) => ({ rotulo: rotuloDoMes(m.mes), estimado: m.oncologia, minimo: m.oncologia, maximo: m.oncologia, notificado: m.cirurgiaOncologica, rt: NaN })),
  };
}

const NOMES_DO_RITMO = { 1: "em <strong>queda</strong>", 2: "<strong>estável</strong>", 3: "em <strong>alta</strong>", 4: "em <strong>alta forte</strong>" };

function frasesDaDoenca(uf, { doenca, serie }) {
  if (!serie?.length) return `Não há dados de <strong>${doenca.nome}</strong> para ${uf.nome} nesta fonte.`;
  const { linha, periodo } = doenca.rotulos;
  const ultima = serie.at(-1);
  const anterior = serie.at(-2) ?? ultima;
  let local = uf.nome;
  let situacao;
  if (Number.isFinite(ultima.rt)) {
    // Arboviroses: o InfoDengue informa Rt e nível de alerta, e os dados são da capital.
    local = CAPITAIS[uf.sigla][1];
    situacao = `${ultima.rt > 1 ? "em <strong>alta</strong>" : "em <strong>queda</strong>"} (Rt ${formatarDecimal(ultima.rt)}, alerta <strong>${NIVEIS[ultima.nivel].toLowerCase()}</strong>)`;
  } else {
    const janela = Math.min(4, Math.floor(serie.length / 2));
    const ritmo = somar(serie.slice(-janela), "estimado") / (somar(serie.slice(-janela * 2, -janela), "estimado") || 1);
    situacao = `${NOMES_DO_RITMO[nivelDoRitmo(ritmo).nivel]} (ritmo ${formatarDecimal(ritmo)})`;
  }
  return `${doenca.nome} em ${local}: ${situacao}, com <strong>${formatarNumero(ultima.estimado)}</strong> ${linha} em ${ultima.rotulo}, ${seta(variacaoPercentual(ultima.estimado, anterior.estimado))} vs. ${periodo} anterior.`;
}

function escreverInsight() {
  const uf = estado.atual;
  const escolhida = estado.doencas.find(({ doenca }) => doenca.chave === elementos.seletorDoenca.value);
  const partes = escolhida ? [frasesDaDoenca(uf, escolhida)] : [];
  if (estado.atencaoBasica) partes.push(`${uf.nome} tem <strong>${formatarNumero(estado.atencaoBasica)}</strong> unidades de atenção básica, uma para cada <strong>${formatarNumero(uf.populacao / estado.atencaoBasica)}</strong> habitantes.`);
  elementos.insight.innerHTML = partes.join(" ");
}

async function selecionarEstado(sigla) {
  const uf = estado.lista.find((item) => item.sigla === sigla);
  const requisicao = ++estado.requisicao;
  const aindaAtual = () => requisicao === estado.requisicao;
  estado.atual = uf;
  renderizarCabecalho(uf);
  renderizarUti(uf);
  renderizarCausas(uf);
  renderizarRedeCarregando();
  estado.contagens = [];
  estado.atencaoBasica = 0;
  definirStatus("Atualizando dados", "carregando");

  const [geocodigo] = CAPITAIS[uf.sigla];
  const arboviroses = Promise.all(DOENCAS.map((doenca) => buscarArbovirose(geocodigo, doenca.chave).then((serie) => ({ doenca, serie }), () => ({ doenca, serie: null }))));
  const rede = Promise.all(TIPOS_DE_UNIDADE.map(async (tipo) => ({ ...tipo, total: (await Promise.all(tipo.codigos.map((c) => contarEstabelecimentos(uf.id, c)))).reduce((a, b) => a + b, 0) })));

  const resultadosArbo = await arboviroses;
  if (!aindaAtual()) return;
  const capital = `${CAPITAIS[uf.sigla][1]} · InfoDengue · últimas 26 semanas`;
  estado.doencas = [...resultadosArbo.map((r) => ({ ...r, origem: capital })), ...seriesRespiratorias(uf), serieDeCancer(uf), ...seriesHospitalares(uf)];
  renderizarCurva();

  try {
    const contagens = await rede;
    if (!aindaAtual()) return;
    renderizarBarras(elementos.rede, contagens);
    estado.atencaoBasica = renderizarIndicadoresDaRede(uf, contagens);
    escreverInsight();
    definirStatus("Dados ao vivo · IBGE, CNES e InfoDengue", "ao-vivo");
  } catch {
    if (!aindaAtual()) return;
    elementos.rede.innerHTML = `<li class="vazio">CNES indisponível no momento.</li>`;
    definirStatus("Algumas fontes não responderam", "erro");
  }
}

function ordenarRevelacao() {
  document.querySelectorAll(".indicador, .cartao").forEach((bloco, i) => bloco.style.setProperty("--ordem", i));
}

function redesenharAoRedimensionar() {
  let agendado;
  new ResizeObserver(() => {
    cancelAnimationFrame(agendado);
    agendado = requestAnimationFrame(() => estado.serieGrafico.length && desenharCurvaEpidemia(elementos.grafico, estado.serieGrafico));
  }).observe(elementos.grafico);
}

async function iniciar() {
  ordenarRevelacao();
  try {
    [estado.lista, estado.srag, estado.sih] = await Promise.all([carregarEstados(), buscarJson(API.srag).catch(() => null), buscarJson(API.sih).catch(() => null)]);
  } catch {
    definirStatus("IBGE indisponível", "erro");
    return;
  }
  renderizarSeletor();
  adicionarDoencasHospitalares();
  elementos.seletorDoenca.addEventListener("change", renderizarCurva);
  renderizarMapa();
  redesenharAoRedimensionar();
  selecionarEstado("SP");
}

iniciar();
