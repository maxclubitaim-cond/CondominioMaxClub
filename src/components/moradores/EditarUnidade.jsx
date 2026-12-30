import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { chamar, inputCls, labelCls } from './cadastro';
import Janela from './Janela';
import ListaCampos, { novoItem } from './ListaCampos';

const comCampoVazio = (itens) => (itens.length ? itens : [novoItem()]);

// Cadastra uma unidade (sem "morador") ou edita os nomes e e-mails de uma que já existe.
// comNomes: falso para o GESTOR, que só cria o acesso ao portal.
// comEmails: falso enquanto a fase 25 não foi rodada no banco.
export default function EditarUnidade({ morador, comNomes, comEmails, onCriarAcesso, onFechar, onSalvo }) {
    const [unidade, setUnidade] = useState(morador?.unidade ?? '');
    const [nomes, setNomes] = useState(() => comCampoVazio((morador?.nomes ?? []).map((n) => novoItem(n))));
    const [emails, setEmails] = useState(() => comCampoVazio(
        (morador?.emails ?? []).map((m) => novoItem(m.email, { id: m.id, antes: m.email }))));
    const [comAcesso, setComAcesso] = useState(false);
    const [salvando, setSalvando] = useState(false);

    const salvar = async (e) => {
        e.preventDefault();
        const lista = nomes.map((n) => n.valor.trim()).filter(Boolean);
        // Só o que mudou nos e-mails; campo apagado conta como excluído
        const preenchidos = emails.map((m) => ({ ...m, valor: m.valor.trim().toLowerCase() })).filter((m) => m.valor);
        const mudados = preenchidos.filter((m) => m.valor !== m.antes).map((m) => ({ id: m.id, email: m.valor }));
        const excluidos = (morador?.emails ?? []).map((m) => m.id).filter((id) => !preenchidos.some((m) => m.id === id));
        const nova = unidade.trim();
        const criarAcesso = !morador && (!comNomes || comAcesso);
        if (!morador && !criarAcesso && !lista.length) {
            return toast.error('Informe pelo menos um nome, ou marque o acesso ao portal.');
        }
        setSalvando(true);
        try {
            // Em unidade nova só acrescenta: se ela já existir, os nomes dela continuam
            if (comEmails && (morador || lista.length || mudados.length)) {
                await chamar('cadastro_unidade_salvar', {
                    p_unidade: nova, p_nomes: lista, p_substituir: !!morador,
                    p_emails: mudados, p_emails_excluir: excluidos,
                });
            } else if (morador || lista.length) {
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
                    <ListaCampos titulo="Moradores" singular="morador" type="text" placeholder="Nome e sobrenome"
                        maxLength={200} itens={nomes} onMudar={setNomes} />
                )}
                {comNomes && comEmails && (
                    <div>
                        <ListaCampos titulo="E-mails" singular="e-mail" type="email" placeholder="nome@exemplo.com"
                            maxLength={254} autoComplete="off" itens={emails} onMudar={setEmails} />
                        <p className="mt-2 text-sm text-slate-500">
                            Recebem o aviso de encomenda da unidade. O morador vê esta mesma lista no portal.
                        </p>
                    </div>
                )}
                {comNomes && morador && !morador.tem_acesso && (
                    <p className="text-sm text-slate-500">
                        Sem nenhum nome{comEmails && ' e nenhum e-mail'}, a unidade sai do cadastro.
                    </p>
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
