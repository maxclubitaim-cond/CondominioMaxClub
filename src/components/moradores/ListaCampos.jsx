import React from 'react';
import { Plus, X } from 'lucide-react';
import { inputCls, labelCls } from './cadastro';

// Um campo por item, com botões de tirar e acrescentar.
// itens: [{ chave, valor, ... }]; o que mais vier no item é mantido.
export default function ListaCampos({ titulo, singular, itens, onMudar, ...campo }) {
    const mudar = (chave, valor) => onMudar(itens.map((i) => (i.chave === chave ? { ...i, valor } : i)));

    return (
        <fieldset>
            <legend className={labelCls}>{titulo}</legend>
            <div className="space-y-2">
                {itens.map((item, n) => (
                    <div key={item.chave} className="flex items-center gap-2">
                        <input {...campo} aria-label={`${singular} ${n + 1}`} className={`${inputCls} min-w-0`}
                            value={item.valor} onChange={(e) => mudar(item.chave, e.target.value)} />
                        <button type="button" aria-label={`Tirar ${singular} ${n + 1}`} title="Tirar"
                            onClick={() => onMudar(itens.filter((i) => i.chave !== item.chave))}
                            className="shrink-0 p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl">
                            <X size={18} />
                        </button>
                    </div>
                ))}
            </div>
            <button type="button" onClick={() => onMudar([...itens, novoItem()])}
                className="mt-2 inline-flex items-center gap-1.5 py-1 text-sm font-bold text-primary hover:underline">
                <Plus size={16} /> Adicionar {singular}
            </button>
        </fieldset>
    );
}

let ultima = 0;
export const novoItem = (valor = '', resto = {}) => ({ ...resto, chave: ++ultima, valor });
