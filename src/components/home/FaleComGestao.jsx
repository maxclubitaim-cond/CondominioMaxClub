import React, { useState } from 'react';
import { CheckCircle, Loader2, MessageSquare, Send } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { normalizarUnidade } from '../../utils/unidades';

const TIPOS = [
    { valor: 'RECLAMACAO', rotulo: 'Reclamação' },
    { valor: 'SUGESTAO', rotulo: 'Sugestão' }
];
const MAX_TEXTO = 1000;
const CAMPO = 'w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-primary/20 outline-none font-medium text-base';
const ROTULO = 'block text-xs font-bold text-slate-700 mb-2 px-1';

export default function FaleComGestao() {
    const { morador } = useAuth();
    const [unidade, setUnidade] = useState(morador?.unidade || '');
    const [tipo, setTipo] = useState('');
    const [texto, setTexto] = useState('');
    const [erro, setErro] = useState('');
    const [enviando, setEnviando] = useState(false);
    const [enviado, setEnviado] = useState(false);

    async function enviar(e) {
        e.preventDefault();
        const unidadeCerta = normalizarUnidade(unidade);
        const mensagem = texto.trim();
        if (!unidadeCerta) return setErro('Unidade não encontrada. Digite só o número, por exemplo 101.');
        if (!tipo) return setErro('Escolha Reclamação ou Sugestão.');
        if (!mensagem) return setErro('Escreva a sua mensagem.');

        setErro('');
        setEnviando(true);
        const { error } = await supabase
            .from('sugestoes')
            .insert([{ unidade: unidadeCerta, tipo, texto: mensagem }]);
        setEnviando(false);

        if (error) {
            console.error('Erro ao enviar mensagem para a gestão:', error);
            return setErro('Não foi possível enviar. Tente de novo em instantes.');
        }
        setTipo('');
        setTexto('');
        setEnviado(true);
    }

    return (
        <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100 text-left">
            <h2 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-3">
                <MessageSquare size={20} className="text-primary" />
                Fale com a Gestão
            </h2>

            {enviado ? (
                <div className="text-center py-6" role="status">
                    <CheckCircle className="text-highlight w-12 h-12 mx-auto mb-4" />
                    <p className="font-bold text-slate-900 mb-2">Mensagem enviada!</p>
                    <p className="text-sm text-slate-500 mb-6">A gestão vai ler a sua mensagem.</p>
                    <button type="button" onClick={() => setEnviado(false)} className="text-primary text-sm font-bold hover:underline">
                        Enviar outra mensagem
                    </button>
                </div>
            ) : (
                <form onSubmit={enviar} noValidate className="space-y-5">
                    <div>
                        <label htmlFor="gestao-unidade" className={ROTULO}>Unidade</label>
                        <input
                            id="gestao-unidade" type="text" inputMode="numeric" maxLength={20}
                            value={unidade} onChange={(e) => setUnidade(e.target.value)}
                            placeholder="Ex: 101"
                            className={CAMPO}
                        />
                    </div>

                    <fieldset>
                        <legend className={ROTULO}>Reclamação ou Sugestão</legend>
                        <div className="grid grid-cols-2 gap-2">
                            {TIPOS.map(({ valor, rotulo }) => (
                                <label key={valor} className="cursor-pointer">
                                    <input
                                        type="radio" name="gestao-tipo" value={valor}
                                        checked={tipo === valor} onChange={() => setTipo(valor)}
                                        className="sr-only peer"
                                    />
                                    <span className="block text-center py-3 rounded-2xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-500 transition-colors peer-checked:bg-primary peer-checked:border-primary peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40">
                                        {rotulo}
                                    </span>
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    <div>
                        <label htmlFor="gestao-texto" className={ROTULO}>Texto</label>
                        <textarea
                            id="gestao-texto" rows={4} maxLength={MAX_TEXTO}
                            value={texto} onChange={(e) => setTexto(e.target.value)}
                            placeholder="Escreva a sua mensagem..."
                            className={`${CAMPO} resize-none`}
                        />
                        <p className="text-right text-[11px] text-slate-400 mt-1">{texto.length}/{MAX_TEXTO}</p>
                    </div>

                    {erro && <p role="alert" className="text-sm font-medium text-rose-600">{erro}</p>}

                    <button
                        type="submit" disabled={enviando}
                        className="w-full py-4 bg-primary text-white font-bold text-sm rounded-2xl hover:bg-blue-600 disabled:bg-slate-300 transition-all shadow-lg shadow-primary/10 flex justify-center items-center gap-2"
                    >
                        {enviando ? <Loader2 size={18} className="animate-spin" /> : <><Send size={16} /> Enviar</>}
                    </button>
                </form>
            )}
        </div>
    );
}
