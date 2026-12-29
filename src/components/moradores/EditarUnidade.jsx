import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { chamar, inputCls, labelCls } from './cadastro';
import Janela from './Janela';

// Cadastra uma unidade (sem "morador") ou edita os nomes de uma que já existe.
// comNomes: falso para o GESTOR, que só cria o acesso ao portal.
export default function EditarUnidade({ morador, comNomes, onCriarAcesso, onFechar, onSalvo }) {
    const [unidade, setUnidade] = useState(morador?.unidade ?? '');
    const [nomes, setNomes] = useState((morador?.nomes ?? []).join('\n'));
    const [comAcesso, setComAcesso] = useState(false);
    const [salvando, setSalvando] = useState(false);

    const salvar = async (e) => {
        e.preventDefault();
        const lista = nomes.split('\n').map((n) => n.trim()).filter(Boolean);
        const nova = unidade.trim();
        const criarAcesso = !morador && (!comNomes || comAcesso);
        if (!morador && !criarAcesso && !lista.length) {
            return toast.error('Informe pelo menos um nome, ou marque o acesso ao portal.');
        }
        setSalvando(true);
        try {
            // Em unidade nova só acrescenta: se ela já existir, os nomes dela continuam
            if (morador || lista.length) {
                await chamar('cadastro_moradores_salvar', { p_unidade: nova, p_nomes: lista, p_substituir: !!morador });
            }
            if (criarAcesso) await onCriarAcesso(nova);
            toast.success(`Unidade ${nova} salva!`);
            onSalvo();
        } catch (err) {
            toast.error(`Não foi possível salvar: ${err.message}`);
            setSalvando(false);
        }
    };

    return (
        <Janela titulo={morador ? `Unidade ${morador.unidade}` : 'Nova unidade'} onFechar={onFechar}>
            <form onSubmit={salvar} className="space-y-5">
                {!morador && (
                    <div>
                        <label className={labelCls} htmlFor="unidade">Unidade</label>
                        <input id="unidade" type="text" required autoFocus placeholder="Ex: 101" className={inputCls}
                            value={unidade} onChange={(e) => setUnidade(e.target.value)} />
                    </div>
                )}
                {comNomes && (
                    <div>
                        <label className={labelCls} htmlFor="nomes">Moradores, um por linha</label>
                        <textarea id="nomes" rows={5} className={inputCls} placeholder="Nome e sobrenome"
                            value={nomes} onChange={(e) => setNomes(e.target.value)} />
                        {morador && !morador.tem_acesso && (
                            <p className="mt-2 text-sm text-slate-500">Sem nenhum nome, a unidade sai do cadastro.</p>
                        )}
                    </div>
                )}
                {!morador && (comNomes ? (
                    <label className="flex items-start gap-3 text-sm font-medium text-slate-600">
                        <input type="checkbox" className="mt-1" checked={comAcesso}
                            onChange={(e) => setComAcesso(e.target.checked)} />
                        <span>Criar também o acesso ao portal, com a senha padrão <strong>maxclub123</strong></span>
                    </label>
                ) : (
                    <p className="text-sm text-slate-500">
                        A unidade será criada com a senha padrão <strong>maxclub123</strong>, e o morador precisará trocá-la no primeiro acesso.
                    </p>
                ))}
                <button type="submit" disabled={salvando || !unidade.trim()}
                    className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl bg-primary text-white font-bold disabled:opacity-60">
                    {salvando && <Loader2 size={20} className="animate-spin" />}
                    Salvar
                </button>
            </form>
        </Janela>
    );
}
