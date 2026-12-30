import React, { useState } from 'react';
import { CheckCircle2, Loader2, PackageCheck } from 'lucide-react';
import { toast } from 'react-hot-toast';

/** Marca a advertência como entregue. Só então os Gestores veem a unidade e as fotos. */
export default function BotaoEntregue({ entregueEm, onMarcar }) {
    const [salvando, setSalvando] = useState(false);

    const marcar = async (entregue) => {
        setSalvando(true);
        try {
            await onMarcar(entregue);
            toast.success(entregue ? 'Marcada como entregue.' : 'Entrega desfeita.');
        } catch (err) {
            console.error('Erro ao marcar entrega:', err);
            toast.error(`Erro ao salvar: ${err?.message || 'tente de novo'}`);
        } finally {
            setSalvando(false);
        }
    };

    if (entregueEm) {
        return (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-100">
                <span className="flex items-center gap-2 text-sm font-bold text-emerald-700">
                    <CheckCircle2 size={18} className="shrink-0" />
                    Entregue em {new Date(entregueEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                </span>
                <button
                    type="button" onClick={() => marcar(false)} disabled={salvando}
                    className="text-sm font-bold text-slate-500 hover:underline disabled:opacity-60"
                >
                    Desfazer
                </button>
            </div>
        );
    }

    return (
        <button
            type="button" onClick={() => marcar(true)} disabled={salvando}
            className="w-full flex items-center justify-center gap-2 py-3 px-6 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition disabled:opacity-60 disabled:pointer-events-none"
        >
            {salvando ? <Loader2 size={18} className="animate-spin" /> : <PackageCheck size={18} />}
            Marcar como entregue
        </button>
    );
}
