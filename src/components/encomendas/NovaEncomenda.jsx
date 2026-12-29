import React, { useEffect, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import imageCompression from 'browser-image-compression';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { normalizarUnidade } from '../../utils/unidades';
import { enviarAvisosDeEncomenda } from '../../utils/avisosEncomenda';
import Janela from '../moradores/Janela';
import { inputCls, labelCls } from '../moradores/cadastro';

// O banco aceita até 700 mil caracteres; a foto reduzida fica bem abaixo disso
async function reduzirFoto(arquivo) {
    const menor = await imageCompression(arquivo, {
        maxSizeMB: 0.15,
        maxWidthOrHeight: 1200,
        useWebWorker: true,
        fileType: 'image/jpeg',
    });
    const url = await imageCompression.getDataUrlFromFile(menor);
    if (!url.startsWith('data:image/jpeg;base64,') || url.length > 700000) {
        throw new Error('Foto não reduzida');
    }
    return url;
}

/** O morador registra a encomenda que recebeu para outra unidade. */
export default function NovaEncomenda({ morador, onFechar }) {
    const [unidade, setUnidade] = useState('');
    const [noGuardaVolume, setNoGuardaVolume] = useState(true);
    const [observacao, setObservacao] = useState('');
    const [foto, setFoto] = useState(null);
    const [previa, setPrevia] = useState(null);
    const [salvando, setSalvando] = useState(false);

    const destino = normalizarUnidade(unidade);
    const propria = destino && destino === normalizarUnidade(morador.unidade);

    useEffect(() => {
        if (!foto) {
            setPrevia(null);
            return;
        }
        const url = URL.createObjectURL(foto);
        setPrevia(url);
        return () => URL.revokeObjectURL(url);
    }, [foto]);

    const registrar = async (e) => {
        e.preventDefault();
        if (!destino || propria) {
            toast.error(propria ? 'Informe o apartamento do vizinho, não o seu.' : 'Essa unidade não existe. Confira o número.');
            return;
        }
        if (!noGuardaVolume && !observacao.trim()) {
            toast.error('Escreva na observação onde está a encomenda.');
            return;
        }

        setSalvando(true);
        try {
            let imagem = null;
            if (foto) {
                try {
                    imagem = await reduzirFoto(foto);
                } catch (erro) {
                    console.error('Erro ao preparar a foto:', erro);
                    toast.error('Não foi possível usar essa foto. Escolha outra ou registre sem foto.');
                    return;
                }
            }

            const { error } = await supabase.rpc('morador_registrar_encomenda', {
                p_token: morador.token ?? null,
                p_unidade: destino,
                p_no_guarda_volume: noGuardaVolume,
                p_observacao: noGuardaVolume ? null : observacao,
                p_foto: imagem,
            });
            if (error) throw error;

            enviarAvisosDeEncomenda();
            toast.success(`Encomenda registrada para a unidade ${destino}.`);
            onFechar();
        } catch (error) {
            console.error('Erro ao registrar encomenda:', error);
            // P0001: recusa do próprio banco, já com o motivo em português
            toast.error(error.code === 'P0001' ? error.message : 'Não foi possível registrar. Tente de novo.');
        } finally {
            setSalvando(false);
        }
    };

    return (
        <Janela titulo="Nova encomenda" onFechar={onFechar}>
            <p className="text-sm text-slate-500">
                Recebeu um pacote de outro apartamento? Registre aqui para o vizinho saber que chegou.
            </p>
            <form onSubmit={registrar} className="space-y-5">
                <div>
                    <label htmlFor="encomenda-unidade" className={labelCls}>Apartamento do vizinho</label>
                    <input
                        id="encomenda-unidade"
                        type="text"
                        inputMode="numeric"
                        value={unidade}
                        onChange={(e) => setUnidade(e.target.value)}
                        className={inputCls}
                        placeholder="Ex: 101"
                        autoComplete="off"
                        required
                    />
                    {propria ? (
                        <p className="mt-2 text-xs font-medium text-red-500">Essa é a sua unidade. Informe o apartamento do vizinho.</p>
                    ) : unidade.trim().length >= 3 && !destino ? (
                        <p className="mt-2 text-xs font-medium text-red-500">Essa unidade não existe. Use 011 a 016 ou 101 a 911.</p>
                    ) : destino && destino !== unidade.trim() ? (
                        <p className="mt-2 text-xs font-medium text-slate-500">Será registrada na unidade {destino}.</p>
                    ) : null}
                </div>

                <label className="flex items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 cursor-pointer">
                    <span className="text-sm font-bold text-slate-700">Está no guarda-volume?</span>
                    <input
                        type="checkbox"
                        role="switch"
                        checked={noGuardaVolume}
                        onChange={(e) => setNoGuardaVolume(e.target.checked)}
                        className="peer sr-only"
                    />
                    <span
                        aria-hidden="true"
                        className="relative w-12 h-7 shrink-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-primary peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20 after:content-[''] after:absolute after:top-1 after:left-1 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5"
                    />
                </label>

                {!noGuardaVolume && (
                    <div>
                        <label htmlFor="encomenda-observacao" className={labelCls}>Observação</label>
                        <textarea
                            id="encomenda-observacao"
                            value={observacao}
                            onChange={(e) => setObservacao(e.target.value)}
                            className={inputCls}
                            rows={3}
                            maxLength={300}
                            placeholder="Onde está a encomenda? Ex: está comigo, retirar após as 18h"
                            required
                        />
                        <p className="mt-2 text-xs font-medium text-slate-500">O vizinho vai ver esta observação.</p>
                    </div>
                )}

                <div>
                    <span className={labelCls}>Foto (opcional)</span>
                    {previa ? (
                        <div className="relative">
                            <img src={previa} alt="Foto da encomenda" className="w-full max-h-56 object-contain bg-slate-50 rounded-xl border border-slate-200" />
                            <button
                                type="button"
                                onClick={() => setFoto(null)}
                                aria-label="Remover foto"
                                className="absolute top-2 right-2 p-2 bg-white text-slate-500 hover:text-red-500 rounded-xl shadow border border-slate-100"
                            >
                                <X size={16} />
                            </button>
                        </div>
                    ) : (
                        <label className="flex items-center justify-center gap-2 w-full py-6 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-sm font-bold text-slate-500 cursor-pointer hover:border-primary hover:text-primary focus-within:border-primary focus-within:text-primary transition-colors">
                            <Camera size={18} /> Tirar ou escolher foto
                            <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
                            />
                        </label>
                    )}
                </div>

                <button
                    type="submit"
                    disabled={salvando}
                    className="w-full bg-primary text-white font-bold py-4 rounded-2xl shadow-lg shadow-primary/20 hover:bg-blue-600 disabled:opacity-50 transition-all flex items-center justify-center gap-2 uppercase tracking-widest text-xs"
                >
                    {salvando ? <><Loader2 className="animate-spin" size={16} /> Registrando...</> : 'Registrar encomenda'}
                </button>
            </form>
        </Janela>
    );
}
