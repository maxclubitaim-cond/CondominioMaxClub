import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import Janela from '../moradores/Janela';
import { chamar } from './chamar';

/** Confirma e exclui um usuário do painel. O histórico dele é mantido. */
export default function ExcluirUsuario({ usuario, onExcluido, onFechar }) {
    const [excluindo, setExcluindo] = useState(false);
    const [erro, setErro] = useState('');

    const excluir = async () => {
        setErro('');
        setExcluindo(true);
        try {
            await chamar('adm_excluir_usuario', { p_id: usuario.id });
            toast.success('Usuário excluído.');
            onExcluido();
        } catch (e) {
            setErro(e.message);
            setExcluindo(false);
        }
    };

    return (
        <Janela titulo="Excluir usuário" onFechar={onFechar}>
            <p className="text-sm text-slate-600">
                Excluir <strong>{usuario.nome}</strong>{usuario.email && ` (${usuario.email})`}? A pessoa perde o acesso na hora, e não dá para desfazer.
                O que ela já registrou continua no histórico.
            </p>
            {erro && <p role="alert" className="bg-rose-50 border border-rose-100 rounded-xl p-4 text-sm font-medium text-rose-600">{erro}</p>}
            <div className="flex gap-3">
                <button type="button" onClick={excluir} disabled={excluindo}
                    className="flex-1 bg-rose-600 text-white font-bold py-3 rounded-xl hover:bg-rose-700 disabled:opacity-50 transition flex items-center justify-center gap-2">
                    {excluindo && <Loader2 className="animate-spin" size={18} />} Excluir
                </button>
                <button type="button" onClick={onFechar} disabled={excluindo}
                    className="flex-1 bg-slate-100 text-slate-600 font-bold py-3 rounded-xl">Cancelar</button>
            </div>
        </Janela>
    );
}
