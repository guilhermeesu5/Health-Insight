"""ETL do SIVEP-Gripe (OpenDataSUS): resume os casos de SRAG por estado e semana.

Uso: python etl/srag.py
Baixa o arquivo do ano corrente e gera dados/srag.json, lido pelo dashboard.
"""
import json
import sys
import urllib.request
from datetime import date
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
BRUTOS = RAIZ / "etl" / "brutos"
SAIDA = RAIZ / "dados" / "srag.json"
PAGINA_DO_CONJUNTO = "https://dadosabertos.saude.gov.br/dataset/srag-2019-a-2026"
SEMANAS = 26
# As duas semanas mais recentes ainda recebem notificações atrasadas e ficam de fora.
SEMANAS_EM_ATRASO = 2

# CLASSI_FIN: 1 = influenza, 5 = covid-19. PCR_VSR = 1: vírus sincicial respiratório.
DOENCAS = {
    "srag": lambda d: pd.Series(True, index=d.index),
    "influenza": lambda d: d["CLASSI_FIN"] == "1",
    "covid": lambda d: d["CLASSI_FIN"] == "5",
    "vsr": lambda d: d["PCR_VSR"] == "1",
}
COLUNAS = ["SG_UF_NOT", "SEM_PRI", "DT_SIN_PRI", "CLASSI_FIN", "PCR_VSR", "UTI", "EVOLUCAO"]


def url_do_ano(ano: int) -> str:
    """Acha na página do conjunto o link do parquet mais recente do ano."""
    with urllib.request.urlopen(PAGINA_DO_CONJUNTO, timeout=60) as resposta:
        pagina = resposta.read().decode("utf-8")
    prefixo = f"https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/SRAG/{ano}/INFLUD{str(ano)[2:]}-"
    inicio = pagina.find(prefixo)
    if inicio < 0:
        sys.exit(f"Arquivo de {ano} não encontrado em {PAGINA_DO_CONJUNTO}")
    return pagina[inicio : pagina.find(".parquet", inicio) + len(".parquet")]


def baixar(ano: int) -> Path:
    destino = BRUTOS / f"INFLUD{str(ano)[2:]}.parquet"
    BRUTOS.mkdir(parents=True, exist_ok=True)
    url = url_do_ano(ano)
    print(f"Baixando {url}")
    urllib.request.urlretrieve(url, destino)
    return destino


def resumir(casos: pd.DataFrame, filtro, ultima: int) -> list[dict]:
    semanal = (
        casos[filtro(casos)]
        .groupby("semana")
        .agg(casos=("semana", "size"), uti=("uti", "sum"), obitos=("obito", "sum"))
        .reindex(range(ultima - SEMANAS + 1, ultima + 1), fill_value=0)
    )
    return [{"semana": int(s), **{k: int(v) for k, v in linha.items()}} for s, linha in semanal.iterrows()]


def transformar(arquivo: Path) -> dict:
    bruto = pd.read_parquet(arquivo, columns=COLUNAS)
    casos = bruto.assign(
        CLASSI_FIN=bruto["CLASSI_FIN"].astype(str).str.replace(".0", "", regex=False),
        uf=bruto["SG_UF_NOT"],
        semana=pd.to_numeric(bruto["SEM_PRI"], errors="coerce"),
        uti=bruto["UTI"] == "1",
        obito=bruto["EVOLUCAO"] == "2",
    ).dropna(subset=["uf", "semana"])
    casos["semana"] = casos["semana"].astype(int)

    ultima = int(casos["semana"].max()) - SEMANAS_EM_ATRASO
    estados = {}
    for uf, do_estado in casos.groupby("uf"):
        estados[uf] = {doenca: resumir(do_estado, filtro, ultima) for doenca, filtro in DOENCAS.items()}
    return {
        "fonte": "SIVEP-Gripe · OpenDataSUS",
        "arquivo": arquivo.name,
        "ano": int(bruto["DT_SIN_PRI"].max().year),
        "ultimaSemana": ultima,
        "estados": estados,
    }


def main() -> None:
    resumo = transformar(baixar(date.today().year))
    SAIDA.parent.mkdir(exist_ok=True)
    SAIDA.write_text(json.dumps(resumo, ensure_ascii=False), encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"Gerado {SAIDA} com {len(resumo['estados'])} estados até a semana {resumo['ultimaSemana']}")


if __name__ == "__main__":
    main()
