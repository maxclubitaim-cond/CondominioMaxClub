// Lê a planilha de moradores (CSV ou XLSX) no próprio navegador.
// O arquivo não é enviado a lugar nenhum: só unidade e nome vão para o banco.

const MAX_BYTES = 10 * 1024 * 1024;

const semAcento = (t) =>
    String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const limpar = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

export function decodificarTexto(buffer) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
        // O Excel em português costuma salvar CSV neste formato
        return new TextDecoder('windows-1252').decode(buffer);
    }
}

export function lerCsv(texto) {
    const t = texto.replace(/^\uFEFF/, '');
    const primeira = t.split(/\r?\n/).find((l) => l.trim()) ?? '';
    const sep = [';', '\t', ','].reduce((a, b) =>
        primeira.split(b).length > primeira.split(a).length ? b : a);

    const linhas = [];
    let linha = [];
    let campo = '';
    let aspas = false;
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (aspas) {
            if (c !== '"') campo += c;
            else if (t[i + 1] === '"') { campo += '"'; i++; }
            else aspas = false;
        } else if (c === '"' && campo === '') aspas = true;
        else if (c === sep) { linha.push(campo); campo = ''; }
        else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
        else if (c !== '\r') campo += c;
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
    return linhas;
}

const tags = (no, nome) => Array.from(no.getElementsByTagNameNS('*', nome));

// Junta os trechos de texto, sem a pronúncia (rPh) que o Excel pode guardar
const textoDe = (no) =>
    tags(no, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');

const indiceDaColuna = (ref) =>
    [...ref.replace(/[^A-Z]/g, '')].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;

async function lerXlsx(buffer) {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(buffer);
    const xml = async (caminho) => {
        const arquivo = zip.file(caminho);
        return arquivo && new DOMParser().parseFromString(await arquivo.async('string'), 'application/xml');
    };

    const livro = await xml('xl/workbook.xml');
    const relacoes = await xml('xl/_rels/workbook.xml.rels');
    if (!livro || !relacoes) throw new Error('Este arquivo não parece ser uma planilha do Excel (.xlsx).');

    const destinos = Object.fromEntries(
        tags(relacoes, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const compartilhados = await xml('xl/sharedStrings.xml');
    const textos = compartilhados ? tags(compartilhados, 'si').map(textoDe) : [];

    const abas = [];
    for (const aba of tags(livro, 'sheet')) {
        const id = Array.from(aba.attributes).find((a) => a.localName === 'id' && a.name !== 'id')?.value;
        const destino = destinos[id];
        const folha = destino && await xml(destino.startsWith('/') ? destino.slice(1) : `xl/${destino}`);
        if (!folha) continue;

        const linhas = tags(folha, 'row').map((row) => {
            const linha = [];
            for (const c of tags(row, 'c')) {
                const ref = c.getAttribute('r');
                const tipo = c.getAttribute('t');
                const v = tags(c, 'v')[0]?.textContent ?? '';
                linha[ref ? indiceDaColuna(ref) : linha.length] =
                    tipo === 's' ? textos[Number(v)] ?? '' : tipo === 'inlineStr' ? textoDe(c) : tipo === 'e' ? '' : v;
            }
            return Array.from(linha, (x) => x ?? '');
        });
        abas.push({ nome: aba.getAttribute('name'), linhas });
    }
    return abas;
}

// Devolve [{ nome, linhas }], só com as abas que têm conteúdo
export async function lerPlanilha(arquivo) {
    if (arquivo.size > MAX_BYTES) throw new Error('O arquivo é grande demais (máximo de 10 MB).');
    const buffer = await arquivo.arrayBuffer();
    const inicio = new Uint8Array(buffer.slice(0, 4));

    let abas;
    if (inicio[0] === 0x50 && inicio[1] === 0x4b) abas = await lerXlsx(buffer);
    else if (inicio[0] === 0xd0 && inicio[1] === 0xcf) {
        throw new Error('Este é o formato antigo do Excel (.xls) ou tem senha. Abra e salve como .xlsx, sem senha.');
    } else if (/\.(csv|txt|tsv)$/i.test(arquivo.name)) {
        abas = [{ nome: arquivo.name, linhas: lerCsv(decodificarTexto(buffer)) }];
    } else throw new Error('Use um arquivo do Excel (.xlsx) ou CSV.');

    abas = abas
        .map((a) => ({ ...a, linhas: a.linhas.filter((l) => l.some((c) => limpar(c))) }))
        .filter((a) => a.linhas.length);
    if (!abas.length) throw new Error('A planilha está vazia.');
    return abas;
}

const TITULO_UNIDADE = /^(unidades?|unid\.?|aptos?\.?|apartamentos?|ap\.?)\b/;
const TITULO_NOME = /^(nomes?|moradora?(es)?|condominos?|proprietari[oa]s?|responsave(l|is))\b/;

// Procura os títulos nas primeiras linhas. Sem títulos, quem importa escolhe as colunas.
export function detectarColunas(linhas) {
    for (let i = 0; i < Math.min(linhas.length, 15); i++) {
        const titulos = linhas[i].map(semAcento);
        const unidade = titulos.findIndex((t) => TITULO_UNIDADE.test(t));
        const nome = titulos.findIndex((t, j) => j !== unidade && TITULO_NOME.test(t));
        if (unidade >= 0 && nome >= 0) return { cabecalho: i, unidade, nome };
    }
    return { cabecalho: -1, unidade: -1, nome: -1 };
}

export function montarLista(linhas, { cabecalho, unidade, nome }) {
    const vistos = new Set();
    const lista = [];
    let incompletas = 0;
    let repetidas = 0;
    for (const linha of linhas.slice(cabecalho + 1)) {
        const item = { unidade: limpar(linha[unidade]), nome: limpar(linha[nome]) };
        const nomeValido = /\p{L}{2}/u.test(item.nome);
        if (!/[\p{L}\d]/u.test(item.unidade) || !nomeValido) { incompletas++; continue; }
        const chave = `${semAcento(item.unidade)}|${semAcento(item.nome)}`;
        if (vistos.has(chave)) { repetidas++; continue; }
        vistos.add(chave);
        lista.push(item);
    }
    return { lista, incompletas, repetidas };
}
