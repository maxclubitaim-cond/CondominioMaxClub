import React from 'react';
import { X } from 'lucide-react';

export default function Janela({ titulo, onFechar, children }) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-label={titulo}
                className="bg-white rounded-[2rem] w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 p-6 md:p-8 space-y-5">
                <div className="flex items-center justify-between gap-4">
                    <h3 className="text-xl font-bold text-slate-900">{titulo}</h3>
                    <button type="button" onClick={onFechar} aria-label="Fechar"
                        className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl">
                        <X size={20} />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}
