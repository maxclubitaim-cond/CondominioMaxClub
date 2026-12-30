import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Save, Loader2, RefreshCw, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAvisosWhatsApp, normalizarNumero, formatarNumero } from '../../hooks/useAvisosWhatsApp';

const BOT_ATIVO_MS = 3 * 60 * 1000; // o bot consulta a fila a cada 30 s

const inputCls =
    'w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-800 font-medium outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10';
const labelCls = 'block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2';

const dataHora = (iso) =>
    new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const situacao = (a) => {
    if (a.enviado_em) return { Icone: CheckCircle2, cor: 'text-emerald-600', texto: `Enviado em ${dataHora(a.enviado_em)}` };
    if (a.ultimo_erro) return { Icone: AlertTriangle, cor: 'text-red-500', texto: `Vai tentar de novo: ${a.ultimo_erro}` };
    return { Icone: Clock, cor: 'text-amber-600', texto: 'Na fila' };
};

export default function AdvertenciaWhatsApp() {
    const { carregar, salvar } = useAvisosWhatsApp();
    const [dados, setDados] = useState(null);
    const [erro, setErro] = useState('');
    const [carregando, setCarregando] = useState(true);
    const [salvando, setSalvando] = useState(false);
    const [tipo, setTipo] = useState('numero'); // 'numero' | 'grupo'
    const [numero, setNumero] = useState('');
    const [grupoId, setGrupoId] = useState('');
    const [ativo, setAtivo] = useState(false);

    // Atualizar a lista não apaga o que está sendo digitado no formulário
    const atualizar = useCallback(async (preencherFormulario) => {
        setCarregando(true);
        try {
            const d = await carregar();
            setDados(d);
            setErro('');
            if (preencherFormulario) {
                setTipo(d.tipo);
                setNumero(formatarNumero(d.numero));
                setGrupoId(d.grupo_id ?? '');
                setAtivo(d.ativo);
            }
        } catch (err) {
            console.error('Erro ao carregar avisos de WhatsApp:', err);
            setErro(err?.message || 'verifique suas permissões');
        } finally {
            setCarregando(false);
        }
    }, [carregar]);

    useEffect(() => {
        atualizar(true);
    }, [atualizar]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        const limpo = normalizarNumero(numero);
        if (numero.trim() && !limpo) return toast.error('Número inválido. Use DDD + telefone.');
        if (ativo && tipo === 'numero' && !limpo) return toast.error('Informe o número para ligar os avisos.');
        if (ativo && tipo === 'grupo' && !grupoId) return toast.error('Escolha o grupo para ligar os avisos.');

        setSalvando(true);
        try {
            await salvar({ tipo, numero: limpo, grupoId: grupoId || null, ativo });
            toast.success('Configuração salva!');
            await atualizar(true);
        } catch (err) {
            console.error('Erro ao salvar número de WhatsApp:', err);
            toast.error(`Erro ao salvar: ${err?.message || 'verifique suas permissões'}`);
        } finally {
            setSalvando(false);
        }
    };

    // Grupos de que o bot participa, mais o escolhido, mesmo que o bot já tenha saído dele
    const grupos = (dados?.grupos ?? []).filter((g) => g.presente || g.id === grupoId);
    const grupo = grupos.find((g) => g.id === grupoId);

    const contato = dados?.ultimoContato;
    const botAtivo = contato && Date.now() - new Date(contato).getTime() < BOT_ATIVO_MS;

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-6"
        >
            {erro && (
                <p role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-100 text-red-600 font-medium">
                    Não foi possível carregar os avisos: {erro}
                </p>
            )}

            {!dados && carregando && <p className="p-20 text-center text-slate-400">Carregando...</p>}

            {dados && (
                <>
                    <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-5">
                        <div className="flex items-center justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-bold text-slate-800">Aviso por WhatsApp</h2>
                                <p className="text-sm text-slate-500">
                                    Cada advertência nova envia data, hora, descrição, regimento interno, evidência (sim ou não) e reincidente (sim ou não) ao destino escolhido.
                                </p>
                            </div>
                            <button
                                type="button" role="switch" aria-checked={ativo} aria-label="Avisos por WhatsApp"
                                onClick={() => setAtivo((v) => !v)}
                                className={`relative w-14 h-8 rounded-full transition-colors shrink-0 ${ativo ? 'bg-emerald-500' : 'bg-slate-200'}`}
                            >
                                <span className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow transition-transform ${ativo ? 'translate-x-6' : ''}`} />
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Enviar para">
                            {[['numero', 'Um número'], ['grupo', 'Um grupo']].map(([valor, rotulo]) => (
                                <button
                                    key={valor} type="button" role="radio" aria-checked={tipo === valor}
                                    onClick={() => setTipo(valor)}
                                    className={`py-3 rounded-xl font-bold border transition ${
                                        tipo === valor
                                            ? 'bg-slate-800 border-slate-800 text-white'
                                            : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                                    }`}
                                >
                                    {rotulo}
                                </button>
                            ))}
                        </div>

                        {tipo === 'numero' ? (
                            <div>
                                <label className={labelCls} htmlFor="zap-numero">Número que recebe os avisos</label>
                                <input
                                    id="zap-numero" type="tel" inputMode="tel" autoComplete="off" placeholder="(11) 90000-0000"
                                    className={inputCls}
                                    value={numero} onChange={(e) => setNumero(e.target.value)}
                                />
                                <p className="mt-2 text-sm text-slate-500">Deve ser diferente do número usado pelo bot.</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <div>
                                    <label className={labelCls} htmlFor="zap-grupo">Grupo que recebe os avisos</label>
                                    <select
                                        id="zap-grupo" className={inputCls}
                                        value={grupoId} onChange={(e) => setGrupoId(e.target.value)}
                                    >
                                        <option value="">Escolha o grupo</option>
                                        {grupos.map((g) => (
                                            <option key={g.id} value={g.id}>
                                                {g.nome}{g.participantes ? ` (${g.participantes} participantes)` : ''}
                                            </option>
                                        ))}
                                    </select>
                                    <p className="mt-2 text-sm text-slate-500">
                                        Só aparecem os grupos de que o bot participa. Adicione o número do bot ao grupo,
                                        espere até 5 minutos e atualize a lista.
                                    </p>
                                    <button
                                        type="button" onClick={() => atualizar(false)} disabled={carregando}
                                        className="mt-1 text-sm font-bold text-amber-600 hover:underline disabled:opacity-60"
                                    >
                                        Atualizar lista
                                    </button>
                                </div>
                                {grupo && !grupo.presente && (
                                    <p role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-100 text-sm text-red-600 font-medium">
                                        O bot não participa mais deste grupo. Os avisos não vão chegar.
                                    </p>
                                )}
                                <p className="flex gap-2 p-4 rounded-2xl bg-amber-50 border border-amber-100 text-sm text-amber-800 font-medium">
                                    <AlertTriangle size={18} className="shrink-0" />
                                    Todos os participantes serão notificados e vão ler a descrição da infração. Prefira um grupo só da
                                    administração e não escreva nomes na descrição.
                                </p>
                            </div>
                        )}

                        <button
                            type="submit" disabled={salvando}
                            className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl bg-amber-500 text-white font-bold shadow-lg shadow-amber-500/30 hover:bg-amber-600 transition disabled:opacity-60 disabled:pointer-events-none"
                        >
                            {salvando ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
                            {salvando ? 'Salvando…' : 'Salvar'}
                        </button>
                    </form>

                    <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-4">
                        <div className="flex items-center justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-bold text-slate-800">Últimos avisos</h2>
                                <p className={`text-sm font-medium ${botAtivo ? 'text-emerald-600' : 'text-slate-500'}`}>
                                    {botAtivo
                                        ? 'Bot conectado'
                                        : contato
                                            ? `Bot sem contato desde ${dataHora(contato)}`
                                            : 'O bot ainda não se conectou'}
                                </p>
                            </div>
                            <button
                                type="button" onClick={() => atualizar(false)} disabled={carregando} aria-label="Atualizar"
                                className="p-3 rounded-xl text-slate-500 hover:bg-slate-50 disabled:opacity-60"
                            >
                                <RefreshCw size={18} className={carregando ? 'animate-spin' : ''} />
                            </button>
                        </div>

                        {dados.avisos.length === 0 ? (
                            <p className="text-slate-400">Nenhum aviso até agora.</p>
                        ) : (
                            <ul className="divide-y divide-slate-100">
                                {dados.avisos.map((a) => {
                                    const { Icone, cor, texto } = situacao(a);
                                    return (
                                        <li key={a.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                            <span className="font-bold text-slate-700">
                                                {a.advertencias?.unidade ?? 'Advertência'}
                                                <span className="ml-2 text-sm font-medium text-slate-400">{dataHora(a.criado_em)}</span>
                                            </span>
                                            <span className={`flex items-center gap-2 text-sm font-medium ${cor}`}>
                                                <Icone size={16} className="shrink-0" /> {texto}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                </>
            )}
        </motion.div>
    );
}
