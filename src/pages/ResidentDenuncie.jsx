import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronDown, Inbox, List, Loader2, Megaphone, Plus, ShieldCheck } from 'lucide-react';
import { toast } from 'react-hot-toast';

import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { formatarData } from '../hooks/useAdvertencias';
import { fotoParaBanco } from '../utils/fotoParaBanco';
import AdvertenciaForm from '../components/advertencias/AdvertenciaForm';
import ImagePreviewModal from '../components/common/ImagePreviewModal';

// P0001: recusa do próprio banco, já com o motivo em português
const motivo = (erro, padrao) => (erro?.code === 'P0001' ? erro.message : padrao);

/** O morador registra uma denúncia e acompanha só as que a unidade dele registrou. */
export default function ResidentDenuncie() {
    const { morador } = useAuth();
    const navigate = useNavigate();
    const [aba, setAba] = useState('registrar'); // 'registrar' | 'minhas'
    const [salvando, setSalvando] = useState(false);
    const [denuncias, setDenuncias] = useState(null); // null = carregando
    const [erroLista, setErroLista] = useState('');
    const [abertaId, setAbertaId] = useState(null);
    const [fotosPorId, setFotosPorId] = useState({}); // id -> lista de fotos ou 'erro'
    const [fotoAberta, setFotoAberta] = useState(null);

    const token = morador?.token ?? null;

    const carregar = useCallback(async () => {
        setDenuncias(null);
        setErroLista('');
        const { data, error } = await supabase.rpc('morador_minhas_denuncias', { p_token: token });
        if (error) {
            console.error('Erro ao buscar denúncias:', error);
            setErroLista(motivo(error, 'Não foi possível carregar suas denúncias.'));
        }
        setDenuncias(data || []);
    }, [token]);

    useEffect(() => {
        if (aba === 'minhas') carregar();
    }, [aba, carregar]);

    const registrar = async (dados, arquivos) => {
        setSalvando(true);
        try {
            let fotos;
            try {
                fotos = await Promise.all(arquivos.map(fotoParaBanco));
            } catch (erro) {
                console.error('Erro ao preparar as fotos:', erro);
                toast.error('Não foi possível usar uma das fotos. Troque ou envie sem ela.');
                return false;
            }
            const { error } = await supabase.rpc('morador_registrar_denuncia', {
                p_token: token,
                p_id: dados.id,
                p_unidade: dados.unidade,
                p_data: dados.data,
                p_hora: dados.hora,
                p_infracao: dados.infracao,
                p_regimento: dados.regimento,
                p_fotos: fotos,
            });
            if (error) throw error;
            toast.success('Denúncia registrada com sucesso!');
            setAba('minhas');
            return true;
        } catch (erro) {
            console.error('Erro ao registrar denúncia:', erro);
            toast.error(motivo(erro, 'Não foi possível registrar. Tente de novo.'));
            return false;
        } finally {
            setSalvando(false);
        }
    };

    const alternar = async (d) => {
        if (abertaId === d.id) return setAbertaId(null);
        setAbertaId(d.id);
        if (!d.qtd_fotos || Array.isArray(fotosPorId[d.id])) return;
        const { data, error } = await supabase.rpc('morador_fotos_denuncia', { p_token: token, p_id: d.id });
        if (error) console.error('Erro ao carregar fotos:', error);
        setFotosPorId((atual) => ({ ...atual, [d.id]: error ? 'erro' : data }));
    };

    const abaCls = (valor) =>
        `flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 rounded-xl font-bold text-sm transition-all ${
            aba === valor ? 'bg-amber-500 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'
        }`;

    return (
        <div className="min-h-screen bg-slate-50 flex flex-col">
            <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
                <div className="max-w-4xl mx-auto px-4 md:px-6 h-20 flex items-center gap-4">
                    <button
                        onClick={() => navigate('/condomino')} aria-label="Voltar"
                        className="p-2 text-slate-400 hover:text-primary hover:bg-primary/5 rounded-xl transition-all"
                    >
                        <ArrowLeft size={24} />
                    </button>
                    <div className="w-10 h-10 bg-rose-50 rounded-xl flex items-center justify-center">
                        <Megaphone className="text-rose-500 w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="font-bold text-slate-900 text-lg md:text-xl tracking-tight leading-none mb-1">Denuncie</h1>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Unidade {morador?.unidade}</p>
                    </div>
                </div>
            </header>

            <main className="flex-1 w-full max-w-4xl mx-auto px-4 md:px-6 py-8 space-y-6">
                <div className="flex bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm w-full sm:w-fit">
                    <button onClick={() => setAba('registrar')} className={abaCls('registrar')}>
                        <Plus size={18} /> Registrar
                    </button>
                    <button onClick={() => setAba('minhas')} className={abaCls('minhas')}>
                        <List size={18} /> Minhas denúncias
                    </button>
                </div>

                {aba === 'registrar' ? (
                    <>
                        <p className="flex items-start gap-2 text-sm font-medium text-slate-500">
                            <ShieldCheck size={18} className="shrink-0 text-emerald-500 mt-px" />
                            A gestão vê qual unidade registrou. Os outros moradores não veem a sua denúncia no portal.
                        </p>
                        <AdvertenciaForm morador onSubmit={registrar} saving={salvando} />
                    </>
                ) : denuncias === null ? (
                    <div className="p-16 text-center text-slate-400">
                        <Loader2 className="w-8 h-8 mx-auto mb-3 animate-spin" /> Carregando…
                    </div>
                ) : denuncias.length === 0 ? (
                    <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
                        <Inbox size={40} className="mx-auto mb-3 opacity-60" />
                        <p className="font-bold text-slate-600">{erroLista || 'Sua unidade ainda não registrou denúncias'}</p>
                        {erroLista && (
                            <button onClick={carregar} className="mt-4 px-6 py-3 rounded-xl bg-amber-500 text-white font-bold hover:bg-amber-600 transition">
                                Tentar de novo
                            </button>
                        )}
                    </div>
                ) : (
                    <section className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden divide-y divide-slate-100">
                        {denuncias.map((d) => {
                            const aberta = abertaId === d.id;
                            const fotos = fotosPorId[d.id];
                            return (
                                <div key={d.id}>
                                    <button
                                        type="button" onClick={() => alternar(d)} aria-expanded={aberta}
                                        className="w-full flex items-center gap-4 p-4 md:p-5 text-left hover:bg-slate-50 transition"
                                    >
                                        <div className="flex-1 min-w-0">
                                            <p className="font-bold text-slate-800">{d.unidade}</p>
                                            <p className="text-xs font-bold text-slate-400 my-0.5">
                                                {formatarData(d.data_infracao)} às {d.hora_infracao.slice(0, 5)}
                                            </p>
                                            {!aberta && <p className="text-sm text-slate-500 truncate">{d.infracao}</p>}
                                        </div>
                                        <ChevronDown size={20} className={`shrink-0 text-slate-400 transition-transform ${aberta ? 'rotate-180' : ''}`} />
                                    </button>
                                    {aberta && (
                                        <div className="px-4 md:px-5 pb-5 space-y-4">
                                            <p className="whitespace-pre-wrap break-words text-slate-700">{d.infracao}</p>
                                            {d.regimento_interno && (
                                                <p className="text-sm text-slate-500"><b>Regimento Interno:</b> {d.regimento_interno}</p>
                                            )}
                                            {d.qtd_fotos > 0 && (fotos === 'erro' ? (
                                                <p className="text-sm text-slate-400">Não foi possível carregar as fotos.</p>
                                            ) : !fotos ? (
                                                <p className="flex items-center gap-2 text-sm text-slate-400">
                                                    <Loader2 size={16} className="animate-spin" /> Carregando fotos…
                                                </p>
                                            ) : (
                                                <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                                                    {fotos.map((foto, i) => (
                                                        <button
                                                            key={i} type="button" onClick={() => setFotoAberta(foto)}
                                                            className="aspect-square rounded-2xl overflow-hidden border border-slate-200"
                                                        >
                                                            <img src={foto} alt={`Foto ${i + 1}`} className="w-full h-full object-cover" />
                                                        </button>
                                                    ))}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </section>
                )}
            </main>

            <ImagePreviewModal url={fotoAberta} onClose={() => setFotoAberta(null)} />
        </div>
    );
}
