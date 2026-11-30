"""ETL da produção hospitalar do SIH-SUS (OpenDataSUS).

Uso: python etl/sih.py
Gera dados/sih.json com, por estado e mês: internações, valor pago,
internações de oncologia e as causas clínicas mais frequentes.
"""
import json
import re
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
BRUTOS = RAIZ / "etl" / "brutos"
SAIDA = RAIZ / "dados" / "sih.json"
URL = "https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/saes/drac/SIH_Pprocedimento_Hosp/csv/sih_procedimentos_hospitalares_sus_{ano}_csv.zip"
COLUNAS = ["ANO_MES", "UF", "PROCEDIMENTO", "QUANTIDADE", "VALOR", "GRUPO_NAT_JUR"]
PRINCIPAIS = 8
# Causas clínicas mais frequentes no país que ganham série mensal no dashboard.
DOENCAS_COM_SERIE = 9

# Grupos da tabela SIGTAP: 0303 tratamentos clínicos, 0304 oncologia clínica, 0416 cirurgia oncológica.
TRATAMENTO_CLINICO = ("0303", "0304")
ONCOLOGIA = ("0304", "0416")
CIRURGIA_ONCOLOGICA = "0416"

# A tabela SIGTAP vem sem acentos; corrige as palavras que aparecem nas causas mais comuns.
ACENTOS = {
    "doencas": "doenças", "clinicas": "clínicas", "clinico": "clínico", "intercorrencias": "intercorrências",
    "insuficiencia": "insuficiência", "cardiaca": "cardíaca", "cronicas": "crônicas", "aereas": "aéreas",
    "urinario": "urinário", "pancreas": "pâncreas", "oncologico": "oncológico",
}


def baixar(ano: int) -> Path:
    destino = BRUTOS / f"sih{ano}.zip"
    BRUTOS.mkdir(parents=True, exist_ok=True)
    if not destino.exists():
        print(f"Baixando {URL.format(ano=ano)}")
        urllib.request.urlretrieve(URL.format(ano=ano), destino)
    return destino


def ler_mes(arquivo_zip: zipfile.ZipFile, nome: str) -> pd.DataFrame:
    with arquivo_zip.open(nome) as csv:
        mes = pd.read_csv(csv, sep=";", usecols=COLUNAS, dtype=str, encoding="utf-8", encoding_errors="replace")
    for coluna in ("QUANTIDADE", "VALOR"):
        mes[coluna] = pd.to_numeric(mes[coluna].str.replace(",", "."), errors="coerce").fillna(0)
    mes["codigo"] = mes["PROCEDIMENTO"].str[:10]
    return mes


def nome_da_causa(procedimento: str) -> str:
    """'0303140151 - TRATAMENTO DE PNEUMONIAS...' vira 'Pneumonias...'."""
    descricao = procedimento.split(" - ", 1)[-1]
    descricao = re.sub(r"^TRATAMENTO (CLINICO )?(D[AEO]S? |EM )?", "", descricao)
    descricao = re.split(r" \(| - ", descricao)[0].lower()
    descricao = " ".join(ACENTOS.get(palavra, palavra) for palavra in descricao.split())
    return descricao.capitalize()


def resumir_mes(mes: pd.DataFrame) -> pd.DataFrame:
    oncologia = mes["codigo"].str.startswith(ONCOLOGIA)
    cirurgia = mes["codigo"].str.startswith(CIRURGIA_ONCOLOGICA)
    return mes.assign(
        oncologia=mes["QUANTIDADE"].where(oncologia, 0),
        cirurgiaOncologica=mes["QUANTIDADE"].where(cirurgia, 0),
    ).groupby(["UF", "ANO_MES"]).agg(
        internacoes=("QUANTIDADE", "sum"),
        valor=("VALOR", "sum"),
        oncologia=("oncologia", "sum"),
        cirurgiaOncologica=("cirurgiaOncologica", "sum"),
    )


def causas_clinicas(mes: pd.DataFrame) -> pd.DataFrame:
    clinicas = mes[mes["codigo"].str.startswith(TRATAMENTO_CLINICO)]
    publico = clinicas["QUANTIDADE"].where(clinicas["GRUPO_NAT_JUR"] == "PUBLICO", 0)
    return clinicas.assign(publico=publico).groupby(["UF", "PROCEDIMENTO", "ANO_MES"])[["QUANTIDADE", "publico"]].sum()


def serie_mensal(por_causa_mes: pd.DataFrame, uf: str, procedimento: str) -> list[dict]:
    try:
        serie = por_causa_mes.loc[(uf, procedimento)].sort_index()
    except KeyError:
        return []
    return [{"mes": mes, "internacoes": int(linha["QUANTIDADE"]), "publico": int(linha["publico"])} for mes, linha in serie.iterrows()]


def transformar(arquivo: Path) -> dict:
    resumos, causas = [], []
    with zipfile.ZipFile(arquivo) as arquivo_zip:
        for nome in sorted(arquivo_zip.namelist()):
            print(f"Lendo {nome}")
            mes = ler_mes(arquivo_zip, nome)
            resumos.append(resumir_mes(mes))
            causas.append(causas_clinicas(mes))

    por_mes = pd.concat(resumos).sort_index()
    por_causa_mes = pd.concat(causas).groupby(level=[0, 1, 2]).sum()
    por_causa = por_causa_mes["QUANTIDADE"].groupby(level=[0, 1]).sum()
    # Oncologia (0304) já tem série própria no dashboard; aqui entram só os tratamentos clínicos (0303).
    nacional = por_causa.groupby(level=1).sum()
    com_serie = nacional[nacional.index.str.startswith("0303")].nlargest(DOENCAS_COM_SERIE).index
    doencas = [{"chave": p[:10], "nome": nome_da_causa(p)} for p in com_serie]
    estados = {}
    for uf, linhas in por_mes.groupby(level=0):
        meses = [{"mes": mes, **{k: round(float(v), 2) for k, v in linha.items()}} for (_, mes), linha in linhas.iterrows()]
        top = por_causa.loc[uf].nlargest(PRINCIPAIS)
        estados[uf] = {
            "meses": meses,
            "principaisCausas": [{"nome": nome_da_causa(p), "internacoes": int(q)} for p, q in top.items()],
            "doencas": {p[:10]: serie_mensal(por_causa_mes, uf, p) for p in com_serie},
        }
    return {"fonte": "SIH-SUS · OpenDataSUS", "arquivo": arquivo.name, "doencas": doencas, "estados": estados}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    resumo = transformar(baixar(date.today().year))
    SAIDA.parent.mkdir(exist_ok=True)
    SAIDA.write_text(json.dumps(resumo, ensure_ascii=False), encoding="utf-8")
    print(f"Gerado {SAIDA} com {len(resumo['estados'])} estados")


if __name__ == "__main__":
    main()
