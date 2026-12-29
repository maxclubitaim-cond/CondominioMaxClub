import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { chamar } from './cadastro';

const OPCOES = [
    [false, 'Mostrar a senha e marcar no histórico', 'Atende familiares e inquilinos que não estão no cadastro.'],
    [true, 'Não mostrar a senha', 'Só passa quem informar nome e sobrenome do cadastro da unidade.']
];

// Liga a conferência de Senhas Portas pelo cadastro. Só para ADM.
export default function ConferenciaAcesso() {
    const [situacao, setSituacao] = useState(null);
    const [ocupado, setOcupado] = useState(false);

    const carregar = () => chamar('conferencia_acesso_situacao').then(setSituacao);

    useEffect(() => {
        carregar().catch((err) => toast.error(`Não foi possível carregar a conferência: ${err.message}`));
    }, []);

    const configurar = async (mudanca, sucesso) => {
        const { ativa, exige_nome } = { ...situacao, ...mudanca };
        setOcupado(true);
        try {
            await chamar('conferencia_acesso_configurar', { p_ativa: ativa, p_exige_nome: exige_nome });
            await carregar();
            toast.success(sucesso);
        } catch (err) {
            toast.error(`Não foi possível salvar: ${err.message}`);
        } finally {
            setOcupado(false);
        }
    };

    if (!situacao) return null;
    const { ativa, exige_nome } = situacao;

    return (
        <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <ShieldCheck className={`shrink-0 ${ativa ? 'text-emerald-500' : 'text-slate-300'}`} size={32} />
                    <div>
                        <h2 className="font-bold text-slate-800">Conferência em Senhas Portas {ativa ? 'ligada' : 'desligada'}</h2>
                        <p className="text-sm text-slate-500">
                            {ativa
                                ? 'Só vê a senha quem informar uma unidade deste cadastro.'
                                : 'A senha aparece após o registro, sem conferir o cadastro.'}
                        </p>
                    </div>
                </div>
                <button
                    type="button" role="switch" aria-checked={ativa} aria-label="Conferir pelo cadastro" disabled={ocupado}
                    onClick={() => configurar({ ativa: !ativa }, ativa ? 'Conferência desligada.' : 'Conferência ligada!')}
                    className={`relative w-14 h-8 rounded-full transition-colors shrink-0 disabled:opacity-50 ${ativa ? 'bg-emerald-500' : 'bg-slate-200'}`}
                >
                    <span className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow transition-transform ${ativa ? 'translate-x-6' : ''}`} />
                </button>
            </div>
            {ativa && (
                <fieldset disabled={ocupado}>
                    <legend className="text-sm font-bold text-slate-700 mb-2">Se o nome não estiver no cadastro da unidade:</legend>
                    <div className="grid md:grid-cols-2 gap-3">
                        {OPCOES.map(([valor, titulo, texto]) => (
                            <label key={titulo} className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 cursor-pointer">
                                <input type="radio" name="exige-nome" className="mt-1" checked={exige_nome === valor}
                                    onChange={() => configurar({ exige_nome: valor }, 'Regra salva!')} />
                                <span>
                                    <span className="block text-sm font-bold text-slate-700">{titulo}</span>
                                    <span className="block text-sm text-slate-500">{texto}</span>
                                </span>
                            </label>
                        ))}
                    </div>
                </fieldset>
            )}
        </section>
    );
}
