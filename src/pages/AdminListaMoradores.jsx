import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Loader2, Trash2, ShieldCheck, FileSpreadsheet, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { lerPlanilha, detectarColunas, montarLista } from '../utils/planilhaMoradores';

const PREVIA = 8;

const inputCls =
    'w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-800 font-medium outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10';
const labelCls = 'block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2';
const cartaoCls = 'bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-5';

const letra = (i) => (i >= 26 ? letra(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

async function chamar(funcao, parametros) {
    const { data, error } = await supabase.rpc(funcao, parametros);
    if (error) {
        throw new Error(error.code === 'PGRST202'
            ? 'falta rodar no Supabase o arquivo supabase/fase18_conferencia_moradores.sql'
            : error.message);
    }
    return data;
}

function AdminListaMoradores() {
    const arquivoRef = useRef(null);
    const [situacao, setSituacao] = useState(null);
    const [erro, setErro] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const [confirmarExclusao, setConfirmarExclusao] = useState(false);
    const [abas, setAbas] = useState(null);
    const [aba, setAba] = useState(0);
    const [colunas, setColunas] = useState(null);

    const carregar = useCallback(async () => {
        try {
            setSituacao(await chamar('conferencia_acesso_situacao'));
            setErro('');
        } catch (err) {
            setErro(err.message);
        }
    }, []);

    useEffect(() => {
        carregar();
    }, [carregar]);

    const executar = async (acao, sucesso) => {
        setOcupado(true);
        try {
            await acao();
            toast.success(sucesso);
            return true;
        } catch (err) {
            toast.error(`Não foi possível concluir: ${err.message}`);
            return false;
        } finally {
            await carregar();
            setOcupado(false);
        }
    };

    const escolherAba = (lista, indice) => {
        setAba(indice);
        setColunas(detectarColunas(lista[indice].linhas));
    };

    const abrirArquivo = async (e) => {
        const arquivo = e.target.files?.[0];
        e.target.value = ''; // permite escolher o mesmo arquivo de novo
        if (!arquivo) return;
        setOcupado(true);
        try {
            const lidas = await lerPlanilha(arquivo);
            setAbas(lidas);
            escolherAba(lidas, 0);
        } catch (err) {
            setAbas(null);
            toast.error(err.message || 'Não foi possível ler o arquivo.');
        } finally {
            setOcupado(false);
        }
    };

    const linhas = abas?.[aba]?.linhas;
    const totalColunas = useMemo(() => (linhas ?? []).reduce((m, l) => Math.max(m, l.length), 0), [linhas]);
    const pronto = linhas && colunas && colunas.unidade >= 0 && colunas.nome >= 0 && colunas.unidade !== colunas.nome;
    const resultado = useMemo(() => (pronto ? montarLista(linhas, colunas) : null), [pronto, linhas, colunas]);

    const rotuloColuna = (i) => {
        const titulo = String(linhas[Math.max(colunas.cabecalho, 0)]?.[i] ?? '').trim().slice(0, 40);
        return titulo ? `${letra(i)}: ${titulo}` : `Coluna ${letra(i)}`;
    };

    const importar = async () => {
        const total = plural(resultado.lista.length, 'morador importado', 'moradores importados');
        if (await executar(() => chamar('conferencia_acesso_importar', { p_lista: resultado.lista }), `${total}!`)) {
            setAbas(null);
        }
    };

    const configurar = (mudanca, sucesso) => {
        const { ativa, exige_nome } = { ...situacao, ...mudanca };
        return executar(
            () => chamar('conferencia_acesso_configurar', { p_ativa: ativa, p_exige_nome: exige_nome }), sucesso);
    };

    const alternar = () => configurar(
        { ativa: !situacao.ativa }, situacao.ativa ? 'Conferência desligada.' : 'Conferência ligada!');

    const apagar = async () => {
        await executar(() => chamar('conferencia_acesso_apagar'), 'Lista apagada.');
        setConfirmarExclusao(false);
    };

    return (
        <div className="max-w-3xl mx-auto space-y-6 pb-20">
            <header>
                <h1 className="text-xl md:text-2xl font-bold text-slate-900">Lista de Moradores</h1>
                <p className="text-slate-500 text-sm font-medium">
                    Usada só para conferir unidade e nome em Senhas Portas, antes de mostrar a senha.
                </p>
            </header>

            {erro && (
                <p role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-100 text-red-600 font-medium">
                    Não foi possível carregar: {erro}
                </p>
            )}
            {!situacao && !erro && <p className="p-20 text-center text-slate-400">Carregando...</p>}

            {situacao && (
                <>
                    <section className={cartaoCls}>
                        <div className="flex items-center justify-between gap-4">
                            <div className="flex items-center gap-4">
                                <ShieldCheck className={`shrink-0 ${situacao.ativa ? 'text-emerald-500' : 'text-slate-300'}`} size={32} />
                                <div>
                                    <h2 className="text-lg font-bold text-slate-800">
                                        Conferência {situacao.ativa ? 'ligada' : 'desligada'}
                                    </h2>
                                    <p className="text-sm text-slate-500">
                                        {situacao.ativa
                                            ? 'Só vê a senha quem informar uma unidade da lista, conforme a regra abaixo.'
                                            : 'A senha aparece após o registro, sem conferir a lista.'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button" role="switch" aria-checked={situacao.ativa} aria-label="Conferir moradores"
                                onClick={alternar} disabled={ocupado || (!situacao.ativa && !situacao.total)}
                                className={`relative w-14 h-8 rounded-full transition-colors shrink-0 disabled:opacity-50 ${situacao.ativa ? 'bg-emerald-500' : 'bg-slate-200'}`}
                            >
                                <span className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow transition-transform ${situacao.ativa ? 'translate-x-6' : ''}`} />
                            </button>
                        </div>
                        <fieldset disabled={ocupado} className="space-y-2">
                            <legend className={labelCls}>Quando o nome não estiver na lista</legend>
                            {[
                                [false, 'Mostrar a senha e marcar no histórico', 'Atende familiares e inquilinos que não estão na lista.'],
                                [true, 'Não mostrar a senha', 'Só passa quem informar nome e sobrenome da lista.']
                            ].map(([valor, titulo, texto]) => (
                                <label key={titulo} className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 cursor-pointer">
                                    <input type="radio" name="exige-nome" className="mt-1" checked={situacao.exige_nome === valor}
                                        onChange={() => configurar({ exige_nome: valor }, 'Regra salva!')} />
                                    <span>
                                        <span className="block text-sm font-bold text-slate-700">{titulo}</span>
                                        <span className="block text-sm text-slate-500">{texto}</span>
                                    </span>
                                </label>
                            ))}
                        </fieldset>
                        <p className="text-sm text-slate-600 font-medium">
                            {situacao.total
                                ? `${plural(situacao.total, 'morador', 'moradores')} em ${plural(situacao.unidades, 'unidade', 'unidades')}. Importada em ${new Date(situacao.importado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.`
                                : 'Nenhuma lista importada. Importe a planilha para poder ligar a conferência.'}
                        </p>
                        {situacao.total > 0 && (confirmarExclusao ? (
                            <div className="flex flex-wrap items-center gap-3 p-4 rounded-2xl bg-red-50 border border-red-100">
                                <p className="text-sm text-red-700 font-medium flex-1 min-w-[12rem]">
                                    Apagar todos os nomes? A conferência será desligada.
                                </p>
                                <button type="button" onClick={apagar} disabled={ocupado}
                                    className="px-4 py-2 rounded-xl bg-red-500 text-white text-sm font-bold disabled:opacity-60">Apagar</button>
                                <button type="button" onClick={() => setConfirmarExclusao(false)}
                                    className="px-4 py-2 rounded-xl bg-white text-slate-600 text-sm font-bold">Cancelar</button>
                            </div>
                        ) : (
                            <button type="button" onClick={() => setConfirmarExclusao(true)}
                                className="flex items-center gap-2 text-sm font-bold text-slate-400 hover:text-red-500">
                                <Trash2 size={16} /> Apagar lista
                            </button>
                        ))}
                    </section>

                    <section className={cartaoCls}>
                        <div>
                            <h2 className="text-lg font-bold text-slate-800">Importar planilha</h2>
                            <p className="text-sm text-slate-500">
                                Excel (.xlsx) ou CSV, com uma pessoa por linha. Só a unidade e o nome são gravados;
                                as outras colunas são ignoradas.
                            </p>
                        </div>
                        <input ref={arquivoRef} type="file" accept=".xlsx,.csv,.txt,.tsv" onChange={abrirArquivo}
                            className="hidden" aria-label="Planilha de moradores" />

                        {!abas ? (
                            <button type="button" onClick={() => arquivoRef.current.click()} disabled={ocupado}
                                className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl bg-primary text-white font-bold disabled:opacity-60">
                                {ocupado ? <Loader2 size={20} className="animate-spin" /> : <FileSpreadsheet size={20} />}
                                Escolher arquivo
                            </button>
                        ) : (
                            <>
                                {abas.length > 1 && (
                                    <div>
                                        <label className={labelCls} htmlFor="aba">Aba da planilha</label>
                                        <select id="aba" className={inputCls} value={aba}
                                            onChange={(e) => escolherAba(abas, Number(e.target.value))}>
                                            {abas.map((a, i) => <option key={i} value={i}>{a.nome}</option>)}
                                        </select>
                                    </div>
                                )}
                                <div className="grid sm:grid-cols-2 gap-4">
                                    {[['unidade', 'Coluna da unidade'], ['nome', 'Coluna do nome']].map(([campo, rotulo]) => (
                                        <div key={campo}>
                                            <label className={labelCls} htmlFor={`col-${campo}`}>{rotulo}</label>
                                            <select id={`col-${campo}`} className={inputCls} value={colunas[campo]}
                                                onChange={(e) => setColunas((c) => ({ ...c, [campo]: Number(e.target.value) }))}>
                                                <option value={-1}>Escolha a coluna</option>
                                                {Array.from({ length: totalColunas }, (_, i) => (
                                                    <option key={i} value={i}>{rotuloColuna(i)}</option>
                                                ))}
                                            </select>
                                        </div>
                                    ))}
                                </div>
                                <label className="flex items-center gap-3 text-sm font-medium text-slate-600">
                                    <input type="checkbox" checked={colunas.cabecalho >= 0}
                                        onChange={(e) => setColunas((c) => ({
                                            ...c,
                                            cabecalho: e.target.checked ? Math.max(detectarColunas(linhas).cabecalho, 0) : -1
                                        }))} />
                                    A planilha tem uma linha de títulos
                                </label>

                                {resultado && (
                                    <>
                                        <table className="w-full text-left text-sm">
                                            <thead>
                                                <tr className="text-xs font-bold uppercase text-slate-400 border-b border-slate-100">
                                                    <th className="py-2 pr-4 w-1/3">Unidade</th>
                                                    <th className="py-2">Nome</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-50 text-slate-700 font-medium">
                                                {resultado.lista.slice(0, PREVIA).map((m, i) => (
                                                    <tr key={i}>
                                                        <td className="py-2 pr-4">{m.unidade}</td>
                                                        <td className="py-2 break-words">{m.nome}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                        <p className="text-sm text-slate-600 font-medium">
                                            {plural(resultado.lista.length, 'morador', 'moradores')} para importar
                                            {resultado.lista.length > PREVIA && ` (acima, os ${PREVIA} primeiros)`}.
                                            {resultado.repetidas > 0 && ` ${plural(resultado.repetidas, 'linha repetida ignorada', 'linhas repetidas ignoradas')}.`}
                                        </p>
                                        {resultado.incompletas > 0 && (
                                            <p className="p-4 rounded-2xl bg-amber-50 border border-amber-100 text-sm text-amber-800 font-medium">
                                                {plural(resultado.incompletas, 'linha sem unidade ou sem nome ficará', 'linhas sem unidade ou sem nome ficarão')} de fora.
                                                Preencha a unidade em todas as linhas, mesmo quando for a mesma da linha de cima.
                                            </p>
                                        )}
                                    </>
                                )}

                                <div className="flex gap-3">
                                    <button type="button" onClick={importar} disabled={ocupado || !resultado?.lista.length}
                                        className="flex-1 flex items-center justify-center gap-2 py-4 rounded-2xl bg-primary text-white font-bold disabled:opacity-60">
                                        {ocupado ? <Loader2 size={20} className="animate-spin" /> : <Upload size={20} />}
                                        {situacao.total ? 'Substituir a lista atual' : 'Importar'}
                                    </button>
                                    <button type="button" onClick={() => setAbas(null)} disabled={ocupado} aria-label="Cancelar importação"
                                        className="px-5 rounded-2xl bg-slate-100 text-slate-500 disabled:opacity-60">
                                        <X size={20} />
                                    </button>
                                </div>
                            </>
                        )}
                    </section>
                </>
            )}
        </div>
    );
}

export default AdminListaMoradores;
