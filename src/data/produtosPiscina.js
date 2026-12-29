// Produtos usados no tratamento de piscina, por finalidade.
// `unidade` é só a sugestão inicial: quem registra pode trocar.
// O registro guarda o nome do produto, então mudar esta lista não altera o histórico.
export const UNIDADES = ['kg', 'g', 'L', 'ml', 'un'];

export const PRODUTOS_PISCINA = [
    {
        grupo: 'Cloro e desinfecção',
        produtos: [
            { nome: 'Cloro granulado (hipoclorito de cálcio)', unidade: 'g' },
            { nome: 'Cloro granulado estabilizado (dicloro)', unidade: 'g' },
            { nome: 'Cloro granulado múltipla ação', unidade: 'g' },
            { nome: 'Cloro líquido (hipoclorito de sódio)', unidade: 'L' },
            { nome: 'Cloro em pastilha (tricloro)', unidade: 'un' },
            { nome: 'Cloro em pastilha múltipla ação', unidade: 'un' },
            { nome: 'Cloro flutuador', unidade: 'un' },
            { nome: 'Cloro de choque (supercloração)', unidade: 'g' },
            { nome: 'Estabilizante de cloro (ácido cianúrico)', unidade: 'g' },
            { nome: 'Redutor de cloro (tiossulfato de sódio)', unidade: 'g' },
            { nome: 'Sal para gerador de cloro', unidade: 'kg' },
            { nome: 'Bromo em pastilha', unidade: 'un' },
            { nome: 'Peróxido de hidrogênio', unidade: 'L' },
            { nome: 'Oxigênio ativo', unidade: 'g' },
        ],
    },
    {
        grupo: 'pH, alcalinidade e dureza',
        produtos: [
            { nome: 'Elevador de pH em pó (barrilha)', unidade: 'g' },
            { nome: 'Elevador de pH líquido', unidade: 'ml' },
            { nome: 'Redutor de pH em pó (bissulfato de sódio)', unidade: 'g' },
            { nome: 'Redutor de pH líquido', unidade: 'ml' },
            { nome: 'Ácido muriático (ácido clorídrico)', unidade: 'ml' },
            { nome: 'Estabilizante de pH', unidade: 'g' },
            { nome: 'Elevador de alcalinidade (bicarbonato de sódio)', unidade: 'kg' },
            { nome: 'Redutor de alcalinidade', unidade: 'ml' },
            { nome: 'Elevador de dureza cálcica (cloreto de cálcio)', unidade: 'kg' },
            { nome: 'Redutor de dureza cálcica', unidade: 'ml' },
        ],
    },
    {
        grupo: 'Algas',
        produtos: [
            { nome: 'Algicida de manutenção', unidade: 'ml' },
            { nome: 'Algicida de choque', unidade: 'ml' },
            { nome: 'Algicida sem cobre', unidade: 'ml' },
            { nome: 'Sulfato de cobre', unidade: 'g' },
            { nome: 'Kit para recuperar água verde', unidade: 'un' },
        ],
    },
    {
        grupo: 'Água turva',
        produtos: [
            { nome: 'Clarificante', unidade: 'ml' },
            { nome: 'Floculante / decantador', unidade: 'ml' },
            { nome: 'Sulfato de alumínio', unidade: 'g' },
            { nome: 'Auxiliar de filtração', unidade: 'ml' },
        ],
    },
    {
        grupo: 'Oxidantes, oleosidade e fosfato',
        produtos: [
            { nome: 'Oxidante sem cloro (monopersulfato)', unidade: 'g' },
            { nome: 'Eliminador de oleosidade', unidade: 'ml' },
            { nome: 'Enzimas', unidade: 'ml' },
            { nome: 'Removedor de fosfato', unidade: 'ml' },
            { nome: 'Antiespumante', unidade: 'ml' },
        ],
    },
    {
        grupo: 'Metais e manchas',
        produtos: [
            { nome: 'Sequestrante / removedor de metais', unidade: 'ml' },
            { nome: 'Solução para água de poço', unidade: 'ml' },
            { nome: 'Removedor de manchas e incrustações', unidade: 'ml' },
        ],
    },
    {
        grupo: 'Limpeza',
        produtos: [
            { nome: 'Limpa-bordas', unidade: 'ml' },
            { nome: 'Limpa-filtro', unidade: 'ml' },
            { nome: 'Redutor de aspiração', unidade: 'ml' },
            { nome: 'Produto de inverno (piscina parada)', unidade: 'ml' },
            { nome: 'Limpador de célula do gerador de cloro', unidade: 'ml' },
            { nome: 'Removedor de biofilme', unidade: 'ml' },
        ],
    },
];
