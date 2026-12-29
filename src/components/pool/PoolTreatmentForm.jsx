import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, FlaskConical, Loader2, Plus, Save, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { PRODUTOS_PISCINA, UNIDADES } from '../../data/produtosPiscina';

function QuantityFields({ nome, item, onChange }) {
    return (
        <div className="flex gap-2">
            <input
                type="number" step="any" min="0" inputMode="decimal"
                aria-label={`Quantidade de ${nome}`}
                value={item.quantidade}
                onChange={(e) => onChange({ quantidade: e.target.value })}
                placeholder="Quantidade"
                className="flex-1 min-w-0 px-4 py-3 bg-white border border-amber-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/20 font-bold text-slate-700"
            />
            <select
                aria-label={`Unidade de ${nome}`}
                value={item.unidade}
                onChange={(e) => onChange({ unidade: e.target.value })}
                className="px-3 py-3 bg-white border border-amber-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/20 font-bold text-slate-700"
            >
                {UNIDADES.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
        </div>
    );
}

export default function PoolTreatmentForm({ onSubmit, saving }) {
    const [selecionados, setSelecionados] = useState({}); // { [nome]: { quantidade, unidade } }
    const [outros, setOutros] = useState([]); // [{ nome, quantidade, unidade }]

    const toggle = (produto) => setSelecionados(prev => {
        const { [produto.nome]: atual, ...resto } = prev;
        return atual ? resto : { ...prev, [produto.nome]: { quantidade: '', unidade: produto.unidade } };
    });

    const updateSelecionado = (nome, changes) =>
        setSelecionados(prev => ({ ...prev, [nome]: { ...prev[nome], ...changes } }));

    const updateOutro = (index, changes) =>
        setOutros(prev => prev.map((item, i) => (i === index ? { ...item, ...changes } : item)));

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (outros.some(o => !o.nome.trim() && o.quantidade !== '')) {
            return toast.error('Escreva o nome do outro produto.');
        }

        const daLista = PRODUTOS_PISCINA.flatMap(g => g.produtos)
            .filter(p => selecionados[p.nome])
            .map(p => ({ nome: p.nome, ...selecionados[p.nome] }));

        const produtos = [...daLista, ...outros.filter(o => o.nome.trim())].map(p => {
            const quantidade = Number(p.quantidade);
            // Sem quantidade informada, a unidade não diz nada: fica só o produto
            return quantidade > 0
                ? { nome: p.nome.trim(), quantidade, unidade: p.unidade }
                : { nome: p.nome.trim() };
        });

        if (produtos.length === 0) return toast.error('Marque pelo menos um produto para registrar.');

        try {
            await onSubmit(produtos);
        } catch (error) {
            // O erro é avisado pela página; o preenchimento continua na tela
        }
    };

    return (
        <motion.div
            key="tratamento-form"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm overflow-hidden"
        >
            <form onSubmit={handleSubmit} className="p-5 md:p-10 space-y-8">
                <div>
                    <h3 className="text-amber-900 font-bold flex items-center gap-2">
                        <FlaskConical className="text-amber-500" size={20} />
                        Produtos Utilizados
                    </h3>
                    <p className="text-slate-500 text-sm mt-1">Marque só o que você usou. A quantidade é opcional, e a data e a hora entram sozinhas.</p>
                </div>

                {PRODUTOS_PISCINA.map(({ grupo, produtos }) => (
                    <fieldset key={grupo}>
                        <legend className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-1 mb-3">{grupo}</legend>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                            {produtos.map(produto => {
                                const item = selecionados[produto.nome];
                                return (
                                    <div key={produto.nome} className={`rounded-2xl border transition-colors ${item ? 'bg-amber-50/50 border-amber-300' : 'bg-white border-slate-200 hover:border-amber-300'}`}>
                                        <label className="flex items-center gap-3 p-4 cursor-pointer rounded-2xl focus-within:ring-2 focus-within:ring-amber-500/40">
                                            <input type="checkbox" className="sr-only" checked={!!item} onChange={() => toggle(produto)} />
                                            <span className={`w-6 h-6 shrink-0 rounded-lg border-2 flex items-center justify-center ${item ? 'bg-amber-500 border-amber-500 text-white' : 'border-slate-300'}`}>
                                                {item && <Check size={16} strokeWidth={3} />}
                                            </span>
                                            <span className="font-bold text-sm text-slate-700">{produto.nome}</span>
                                        </label>
                                        {item && (
                                            <div className="px-4 pb-4">
                                                <QuantityFields nome={produto.nome} item={item} onChange={(c) => updateSelecionado(produto.nome, c)} />
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </fieldset>
                ))}

                <fieldset>
                    <legend className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-1 mb-3">Outro produto</legend>
                    <div className="space-y-3">
                        {outros.map((item, index) => (
                            <div key={index} className="rounded-2xl border border-amber-300 bg-amber-50/50 p-4 space-y-2">
                                <div className="flex gap-2">
                                    <input
                                        type="text" maxLength={120} value={item.nome}
                                        aria-label="Nome do outro produto"
                                        onChange={(e) => updateOutro(index, { nome: e.target.value })}
                                        placeholder="Nome do produto"
                                        className="flex-1 min-w-0 px-4 py-3 bg-white border border-amber-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/20 font-bold text-slate-700"
                                    />
                                    <button type="button" aria-label="Remover produto" onClick={() => setOutros(prev => prev.filter((_, i) => i !== index))} className="px-3 text-slate-400 hover:text-rose-500">
                                        <X size={20} />
                                    </button>
                                </div>
                                <QuantityFields nome={item.nome || 'outro produto'} item={item} onChange={(c) => updateOutro(index, c)} />
                            </div>
                        ))}
                        <button
                            type="button"
                            onClick={() => setOutros(prev => [...prev, { nome: '', quantidade: '', unidade: 'ml' }])}
                            className="w-full p-4 rounded-2xl border-2 border-dashed border-slate-200 text-slate-500 hover:border-amber-500 hover:text-amber-600 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                        >
                            <Plus size={18} /> Adicionar produto que não está na lista
                        </button>
                    </div>
                </fieldset>

                <div className="pt-6 border-t border-slate-50 flex justify-end">
                    <button type="submit" disabled={saving} className="w-full md:w-auto justify-center bg-amber-600 text-white font-bold px-12 py-5 rounded-3xl shadow-xl hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center gap-3 disabled:opacity-50">
                        {saving ? <Loader2 className="animate-spin" /> : <Save size={20} />}
                        Registrar Tratamento
                    </button>
                </div>
            </form>
        </motion.div>
    );
}
