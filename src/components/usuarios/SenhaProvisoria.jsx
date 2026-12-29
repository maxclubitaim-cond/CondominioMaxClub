import React from 'react';
import { Copy } from 'lucide-react';
import toast from 'react-hot-toast';

/** Mostra a senha provisória, que só existe nesta tela. */
export default function SenhaProvisoria({ senha }) {
    const copiar = async () => {
        try {
            await navigator.clipboard.writeText(senha);
            toast.success('Senha copiada.');
        } catch {
            toast.error('Não foi possível copiar. Anote a senha.');
        }
    };

    return (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
                <code className="text-lg font-bold text-slate-900 break-all">{senha}</code>
                <button type="button" onClick={copiar}
                    className="shrink-0 flex items-center gap-2 bg-white border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold text-slate-600">
                    <Copy size={14} /> Copiar
                </button>
            </div>
            <p className="text-xs text-slate-600">
                Passe esta senha para a pessoa. Ela não aparece de novo depois que você fechar. Ao entrar, a pessoa cria a própria senha.
            </p>
        </div>
    );
}
