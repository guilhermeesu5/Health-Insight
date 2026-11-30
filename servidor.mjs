// Servidor de desenvolvimento: entrega os arquivos estáticos e repassa as
// chamadas às APIs do InfoDengue e do CNES, que não liberam CORS no navegador.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const PORTA = 4317;
const RAIZ = process.cwd();
const PROXIES = {
  "/proxy/infodengue/": "https://info.dengue.mat.br/api/",
  "/proxy/cnes/": "https://apidadosabertos.saude.gov.br/cnes/",
};
const TIPOS = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" };
const cache = new Map();

async function repassar(destino, resposta) {
  if (!cache.has(destino)) {
    const origem = await fetch(destino);
    cache.set(destino, { status: origem.status, corpo: await origem.text() });
  }
  const { status, corpo } = cache.get(destino);
  resposta.writeHead(status, { "Content-Type": "application/json" }).end(corpo);
}

async function servirArquivo(caminho, resposta) {
  const arquivo = join(RAIZ, normalize(caminho === "/" ? "/dashboard.html" : caminho));
  if (!arquivo.startsWith(RAIZ)) return resposta.writeHead(403).end();
  const conteudo = await readFile(arquivo);
  resposta.writeHead(200, { "Content-Type": TIPOS[extname(arquivo)] ?? "application/octet-stream" }).end(conteudo);
}

createServer(async (requisicao, resposta) => {
  const url = new URL(requisicao.url, `http://localhost:${PORTA}`);
  const prefixo = Object.keys(PROXIES).find((p) => url.pathname.startsWith(p));
  try {
    if (prefixo) await repassar(PROXIES[prefixo] + url.pathname.slice(prefixo.length) + url.search, resposta);
    else await servirArquivo(decodeURIComponent(url.pathname), resposta);
  } catch {
    resposta.writeHead(prefixo ? 502 : 404).end();
  }
}).listen(PORTA, () => console.log(`Health Insight em http://localhost:${PORTA}`));
