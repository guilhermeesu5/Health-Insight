# Health Insight 2.0

Painel analítico da saúde pública brasileira. Junta dados abertos do SUS, do IBGE e da Fiocruz numa única tela: escolha um estado e veja a rede de atendimento, a curva de doenças, as internações em UTI, o investimento em internações e as principais causas de internação.

**Acesse:** https://health-insight-six.vercel.app

![Dashboard do Health Insight](docs/prints/dashboard.png)

### No celular

O layout se adapta a telas pequenas: os cartões ficam em uma coluna e a barra lateral vira uma barra no topo.

<img src="docs/prints/celular.png" alt="Health Insight na tela de um celular" width="320">

## O que o painel mostra

- **Indicadores do estado:** população estimada (IBGE), postos e UBS, hospitais e quantos habitantes há para cada unidade de atenção básica (CNES).
- **Curva por doença**, escolhida num menu com 17 opções:
  - **Arboviroses** (InfoDengue): dengue, chikungunya e zika, com casos estimados, notificados, Rt e nível de alerta da capital.
  - **Respiratórias** (SIVEP-Gripe): SRAG, influenza, covid-19 e VSR, com casos e internados em UTI por semana.
  - **Hospitalares** (SIH-SUS): câncer e as 9 causas clínicas de internação mais frequentes do país, por mês.
- **Cartão de destaque e Panorama**, que mudam com a doença escolhida: último período, variação, total, média, pico, tendência e o ritmo de crescimento.
- **Frase de insight** gerada a partir dos dados.
- **Mapa do Brasil** em SVG, colorido por população. Clique num estado para trocar o painel inteiro.
- **Rede de atendimento** por tipo de estabelecimento.
- **UTI e investimento:** internados em UTI por SRAG e valor pago pelo SUS em internações, mês a mês. Clique numa barra para ver o valor do mês.
- **Principais causas de internação** do estado.
- **Exportação** dos dados do estado em CSV ou Excel.

## Fontes de dados

| Fonte | O que traz | Como chega ao painel |
|---|---|---|
| [IBGE](https://servicodados.ibge.gov.br/api/docs) | Estados e população estimada | API, direto do navegador |
| [CNES](https://apidadosabertos.saude.gov.br/) | Estabelecimentos de saúde | API, via proxy (não libera CORS) |
| [InfoDengue](https://info.dengue.mat.br/services/api) | Dengue, chikungunya e zika por semana | API, via proxy |
| [SIVEP-Gripe](https://dadosabertos.saude.gov.br/dataset/srag-2019-a-2026) | Casos de SRAG, UTI e óbitos | ETL em Python gera `dados/srag.json` |
| [SIH-SUS](https://dadosabertos.saude.gov.br/dataset/sih_producao_hospitalar) | Internações, valor pago e procedimentos | ETL em Python gera `dados/sih.json` |
| [Highcharts Map Collection](https://code.highcharts.com/mapdata/) | Contorno dos estados | GeoJSON, direto do navegador |

Limites que vale saber:

- O SIH-SUS aberto não traz o CID; câncer e causas são identificados pelo código do procedimento (tabela SIGTAP).
- O SIVEP-Gripe exclui as duas semanas mais recentes, que ainda recebem notificações atrasadas.
- O InfoDengue traz os dados da capital de cada estado.

## Tecnologias

- **Front-end:** HTML, CSS e JavaScript puros, sem framework. Gráficos em SVG feitos à mão, sem biblioteca de gráficos.
- **Visual:** Poppins, verde-água `#009994`, glassmorphism claro e animações que respeitam `prefers-reduced-motion`.
- **Exportação para Excel:** [SheetJS](https://sheetjs.com/), carregado só no clique.
- **Servidor local:** Node.js (`servidor.mjs`), sem dependências.
- **ETL:** Python 3.12 com pandas e pyarrow.
- **Deploy:** Vercel, com rewrites fazendo o papel do proxy.

## Como rodar

Requisitos: Node.js 18 ou mais novo. Para atualizar os dados do ETL, Python 3.12 com `pandas` e `pyarrow`.

```bash
git clone https://github.com/guilhermeesu5/Health-Insight.git
cd Health-Insight
node servidor.mjs
```

Abra http://localhost:4317.

O servidor local entrega os arquivos e repassa as chamadas ao CNES e ao InfoDengue, que bloqueiam requisições diretas do navegador. Na Vercel, o `vercel.json` faz o mesmo com rewrites.

### Atualizar os dados do SIVEP-Gripe e do SIH-SUS

```bash
pip install pandas pyarrow
python etl/srag.py   # baixa ~20 MB e gera dados/srag.json
python etl/sih.py    # baixa ~140 MB e gera dados/sih.json
```

Os arquivos brutos ficam em `etl/brutos/`, fora do Git.

## Estrutura

```
├── dashboard.html        # a tela
├── reset.css
├── styles.css            # variáveis e imports
├── styles/               # um CSS por componente
├── scripts/
│   ├── comum.js          # busca, formatação e SVG
│   ├── graficos.js       # curva, medidor e anel
│   ├── mapa.js           # mapa do Brasil
│   ├── dashboard.js      # dados e renderização
│   └── exportacao.js     # CSV e Excel
├── dados/                # JSON gerados pelo ETL
├── etl/                  # srag.py e sih.py
├── assets/               # imagem de fundo
├── servidor.mjs          # servidor local com proxy
└── vercel.json           # rewrites do deploy
```

## Versão 1.0

A primeira versão foi feita no Challenge FIAP/Oracle, com Oracle Autonomous Database, Select AI e API em FastAPI. Ela continua no histórico deste repositório.
