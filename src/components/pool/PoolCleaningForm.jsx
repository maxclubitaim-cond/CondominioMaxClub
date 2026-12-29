import React, { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Droplet, Camera, Save, Loader2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';

const MAX_FOTOS = 4;

export default function PoolCleaningForm({ onSubmit, saving }) {
    const [ph, setPh] = useState('');
    const [cloro, setCloro] = useState('');
    const [alcalinidade, setAlcalinidade] = useState('');
    const [files, setFiles] = useState([]);
    const [previews, setPreviews] = useState([]);

    const fileInput = useRef();

    const handleFileChange = (e) => {
        const novas = Array.from(e.target.files);
        e.target.value = ''; // permite escolher de novo uma foto que foi removida
        if (novas.length === 0) return;

        if (files.length + novas.length > MAX_FOTOS) {
            toast.error(`Você pode enviar no máximo ${MAX_FOTOS} fotos.`);
            return;
        }

        setFiles(prev => [...prev, ...novas]);
        setPreviews(prev => [...prev, ...novas.map(file => URL.createObjectURL(file))]);
    };

    const removeFile = (index) => {
        setFiles(prev => prev.filter((_, i) => i !== index));
        setPreviews(prev => prev.filter((_, i) => i !== index));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!ph || !cloro || !alcalinidade) return toast.error('Por favor, informe todos os parâmetros químicos.');
        if (files.length === 0) return toast.error('É necessário enviar pelo menos uma foto da medição.');

        try {
            await onSubmit({ ph, cloro, alcalinidade, files });
        } catch (error) {
            // O erro é avisado pela página; o preenchimento continua na tela
        }
    };

    return (
        <motion.div
            key="medicao-form"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm overflow-hidden"
        >
            <form onSubmit={handleSubmit} className="p-5 md:p-10 space-y-10">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-6">
                        <div className="bg-amber-50/50 p-6 rounded-2xl border border-amber-100/50 space-y-6">
                            <h3 className="text-amber-900 font-bold flex items-center gap-2">
                                <Droplet className="text-amber-500" size={20} />
                                Parâmetros Químicos
                            </h3>
                            
                            <div className="space-y-2">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-1">Nível de pH (Ideal: 7.2 a 7.6)</label>
                                <input
                                    required type="number" step="0.1" value={ph} onChange={(e) => setPh(e.target.value)} placeholder="Ex: 7.4"
                                    className="w-full px-6 py-4 bg-white border border-amber-100 rounded-2xl outline-none focus:ring-2 focus:ring-amber-500/20 font-bold text-slate-700"
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-1">Cloro Livre (Ideal: 1 a 3 ppm)</label>
                                <input
                                    required type="number" step="0.1" value={cloro} onChange={(e) => setCloro(e.target.value)} placeholder="Ex: 2.0"
                                    className="w-full px-6 py-4 bg-white border border-amber-100 rounded-2xl outline-none focus:ring-2 focus:ring-amber-500/20 font-bold text-slate-700"
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-1">Alcalinidade (Ideal: 80 a 120 ppm)</label>
                                <input
                                    required type="number" step="1" value={alcalinidade} onChange={(e) => setAlcalinidade(e.target.value)} placeholder="Ex: 100"
                                    className="w-full px-6 py-4 bg-white border border-amber-100 rounded-2xl outline-none focus:ring-2 focus:ring-amber-500/20 font-bold text-slate-700"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="space-y-6">
                        {/* Fotos da medição */}
                        <div className="space-y-3">
                            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-1 flex justify-between">
                                <span>Fotos ou Evidência da Medição</span>
                                <span className="text-slate-300">{files.length}/{MAX_FOTOS}</span>
                            </label>
                            <div className="flex flex-wrap gap-3">
                                {previews.map((pre, idx) => (
                                    <div key={idx} className="w-24 h-24 rounded-2xl bg-slate-100 relative overflow-hidden border border-slate-200">
                                        <img src={pre} alt="Foto da medição" className="w-full h-full object-cover" />
                                        <button type="button" aria-label="Remover foto" onClick={() => removeFile(idx)} className="absolute top-1 right-1 p-1 bg-white/90 rounded-lg text-secondary "><X size={14} /></button>
                                    </div>
                                ))}
                                {files.length < MAX_FOTOS && (
                                    <button type="button" onClick={() => fileInput.current.click()} className="w-24 h-24 rounded-2xl border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400 hover:border-amber-500 hover:text-amber-500 transition-all bg-slate-50">
                                        <Camera size={24} />
                                        <span className="text-[9px] font-bold uppercase mt-1">Anexar</span>
                                    </button>
                                )}
                            </div>
                            <input type="file" hidden multiple accept="image/*" ref={fileInput} onChange={handleFileChange} />
                        </div>
                    </div>
                </div>

                <div className="pt-6 border-t border-slate-50 flex justify-end">
                    <button type="submit" disabled={saving} className="bg-amber-600 text-white font-bold px-12 py-5 rounded-3xl shadow-xl hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center gap-3 disabled:opacity-50">
                        {saving ? <Loader2 className="animate-spin" /> : <Save size={20} />}
                        Registrar Medição
                    </button>
                </div>
            </form>
        </motion.div>
    );
}
