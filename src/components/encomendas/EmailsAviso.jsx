import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Mail, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import Janela from '../moradores/Janela';
import { inputCls, labelCls } from '../moradores/cadastro';

/** O morador cadastra os e-mails que recebem aviso de encomenda. */
export default function EmailsAviso({ morador, onFechar }) {
    const [emails, setEmails] = useState(null); // null = carregando
    const [erro, setErro] = useState('');
    const [novo, setNovo] = useState('');
    const [salvando, setSalvando] = useState(false);

    // P0001: recusa do próprio banco, já com o motivo em português
    const chamar = useCallback(async (funcao, parametros) => {
        const { data, error } = await supabase.rpc(funcao, { p_token: morador.token ?? null, ...parametros });
        if (error) {
            console.error(`Erro em ${funcao}:`, error);
            throw new Error(error.code === 'P0001' ? error.message : 'Não foi possível concluir. Tente de novo.');
        }
        return data;
    }, [morador.token]);

    const carregar = useCallback(async () => {
        try {
            setEmails(await chamar('morador_emails_listar'));
            setErro('');
        } catch (e) {
            setErro(e.message);
        }
    }, [chamar]);

    useEffect(() => { carregar(); }, [carregar]);

    const executar = async (acao, aviso) => {
        setSalvando(true);
        try {
            await acao();
            toast.success(aviso);
            await carregar();
        } catch (e) {
            toast.error(e.message);
        } finally {
            setSalvando(false);
        }
    };

    const incluir = (e) => {
        e.preventDefault();
        const email = novo.trim();
        if (!email) return;
        executar(async () => {
            await chamar('morador_email_incluir', { p_email: email });
            setNovo('');
        }, 'E-mail incluído.');
    };

    return (
        <Janela titulo="E-mails para aviso" onFechar={onFechar}>
            <p className="text-sm text-slate-500">
                Quando chegar uma encomenda para a unidade {morador.unidade}, o aviso vai para todos os e-mails desta lista.
            </p>

            {erro ? (
                <div className="bg-rose-50 border border-rose-100 rounded-xl p-4 text-sm font-medium text-rose-600">
                    {erro}
                    <button type="button" onClick={carregar} className="block mt-2 font-bold underline">Tentar de novo</button>
                </div>
            ) : emails === null ? (
                <p className="text-sm text-slate-400 flex items-center gap-2"><Loader2 className="animate-spin" size={16} /> Carregando...</p>
            ) : (
                <>
                    {emails.length ? (
                        <ul className="space-y-2">
                            {emails.map((m) => (
                                <li key={m.id} className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl pl-4 pr-2 py-2">
                                    <Mail size={16} className="text-primary shrink-0" />
                                    <span className="flex-1 min-w-0 break-all text-sm font-medium text-slate-700">{m.email}</span>
                                    <button
                                        type="button"
                                        disabled={salvando}
                                        onClick={() => executar(() => chamar('morador_email_excluir', { p_id: m.id }), 'E-mail excluído.')}
                                        aria-label={`Excluir ${m.email}`}
                                        className="p-2 text-slate-400 hover:text-red-500 rounded-lg disabled:opacity-50"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-sm font-medium text-slate-500 bg-slate-50 rounded-xl p-4">Nenhum e-mail cadastrado ainda.</p>
                    )}

                    <form onSubmit={incluir}>
                        <label htmlFor="novo-email" className={labelCls}>{emails.length ? 'Incluir outro e-mail' : 'Incluir e-mail'}</label>
                        <div className="flex gap-2">
                            <input
                                id="novo-email"
                                type="email"
                                value={novo}
                                onChange={(e) => setNovo(e.target.value)}
                                className={`${inputCls} min-w-0`}
                                placeholder="nome@exemplo.com"
                                autoComplete="email"
                                maxLength={254}
                                required
                            />
                            <button
                                type="submit"
                                disabled={salvando}
                                className="shrink-0 bg-primary text-white font-bold px-5 rounded-xl hover:bg-blue-600 disabled:opacity-50 transition-colors flex items-center gap-2 text-sm"
                            >
                                <Plus size={16} /> Incluir
                            </button>
                        </div>
                    </form>
                </>
            )}
        </Janela>
    );
}
