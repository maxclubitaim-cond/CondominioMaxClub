/**
 * Unidades do condomínio: 011 a 016 e, do 1º ao 9º andar, 01 a 11 (101 a 911).
 */
const UNIDADES = new Set([
    ...Array.from({ length: 6 }, (_, i) => `0${11 + i}`),
    ...Array.from({ length: 99 }, (_, i) => String((Math.floor(i / 11) + 1) * 100 + (i % 11) + 1))
]);

/**
 * Converte o que foi digitado para o número usado no cadastro.
 * Ex.: "11" vira "011" e "Apto 101" vira "101".
 * @param {string} texto
 * @returns {string|null} null quando a unidade não existe
 */
export function normalizarUnidade(texto) {
    const partes = texto.trim().match(/^(?:(?:apartamento|apto|apt|ap|unidade|un)\b\.?\s*|(?:apto|ap)(?=\d))?0*(\d{1,3})$/i);
    if (!partes) return null;
    const unidade = partes[1].padStart(3, '0');
    return UNIDADES.has(unidade) ? unidade : null;
}
