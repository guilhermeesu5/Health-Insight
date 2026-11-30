// Exporta os dados do estado escolhido em CSV ou Excel (XLSX).

const SHEETJS = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";
const CABECALHO = ["Seção", "Indicador", "Valor", "Período", "Fonte"];

function montarLinhas() {
  const uf = estado.atual;
  const linhas = [
    ["Resumo", "População estimada", uf.populacao, "", "IBGE"],
    ...estado.contagens.map((c) => ["Rede de atendimento", c.nome, c.total, "atual", "CNES"]),
  ];

  const sih = estado.sih?.estados[uf.sigla];
  for (const causa of sih?.principaisCausas ?? []) linhas.push(["Principais causas de internação", causa.nome, causa.internacoes, "2026", "SIH-SUS"]);
  for (const mes of sih?.meses ?? []) linhas.push(["Investimento em internações", "Valor pago (R$)", mes.valor, rotuloDoMes(mes.mes), "SIH-SUS"]);

  const curva = estado.doencas.find(({ doenca }) => doenca.chave === elementos.seletorDoenca.value);
  for (const ponto of curva?.serie ?? []) {
    linhas.push([`Curva · ${curva.doenca.nome}`, curva.doenca.rotulos.linha, Math.round(ponto.estimado), ponto.rotulo, curva.origem]);
    if (curva.doenca.rotulos.barra) linhas.push([`Curva · ${curva.doenca.nome}`, curva.doenca.rotulos.barra, ponto.notificado, ponto.rotulo, curva.origem]);
  }
  return linhas;
}

function baixarArquivo(conteudo, nome, tipo) {
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([conteudo], { type: tipo })), download: nome });
  link.click();
  URL.revokeObjectURL(link.href);
}

function exportarCsv(linhas, nome) {
  const celula = (valor) => `"${String(valor).replaceAll('"', '""')}"`;
  const csv = [CABECALHO, ...linhas].map((linha) => linha.map(celula).join(";")).join("\r\n");
  baixarArquivo("﻿" + csv, `${nome}.csv`, "text/csv;charset=utf-8");
}

async function exportarXlsx(linhas, nome) {
  const XLSX = await import(SHEETJS);
  const planilha = XLSX.utils.aoa_to_sheet([CABECALHO, ...linhas]);
  planilha["!cols"] = [{ wch: 30 }, { wch: 40 }, { wch: 16 }, { wch: 12 }, { wch: 40 }];
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, planilha, estado.atual.sigla);
  XLSX.writeFile(pasta, `${nome}.xlsx`);
}

document.querySelector(".exportar__botoes").addEventListener("click", async (evento) => {
  const botao = evento.target.closest("[data-formato]");
  if (!botao || !estado.atual) return;
  const nome = `health-insight-${estado.atual.sigla.toLowerCase()}-${new Date().toISOString().slice(0, 10)}`;
  botao.disabled = true;
  try {
    if (botao.dataset.formato === "csv") exportarCsv(montarLinhas(), nome);
    else await exportarXlsx(montarLinhas(), nome);
  } catch {
    document.getElementById("exportar-descricao").textContent = "Não foi possível gerar o Excel. Tente o CSV.";
  } finally {
    botao.disabled = false;
  }
});
