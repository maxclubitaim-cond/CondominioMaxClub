import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import Janela from '../moradores/Janela';
import { inputCls, labelCls } from '../moradores/cadastro';
import { chamar } from './chamar';
import SenhaProvisoria from './SenhaProvisoria';

/** O ADM corrige nome e e-mail e gera uma senha provisória. */
export default function EditarUsuario({ usuario, proprio, onSalvo, onFechar }) {
    const [nome, setNome] = useState(usuario.nome || '');
    const [email, setEmail] = useState(usuario.email || '');
    const [ocupado, setOcupado] = useState(false);
    const [erro, setErro] = useState('');
    const [confirmando, setConfirmando] = useState(false);
    const [senha, setSenha] = useState('');

    const executar = async (acao) => {
        setErro('');
        setOcupado(true);
        try {
            await acao();
        } catch (e) {
            setErro(e.message);
        } finally {
            setOcupado(false);
        }
    };

    const salvar = (e) => {
        e.preventDefault();
        executar(async () => {
            await chamar('adm_editar_usuario', { p_id: usuario.id, p_nome: nome, p_email: email });
            toast.success('Usuário atualizado.');
            onSalvo({ nome: nome.trim(), email: email.trim().toLowerCase() });
        });
    };

    const gerarSenha = () => executar(async () => {
        setSenha(await chamar('adm_gerar_senha_provisoria', { p_id: usuario.id }));
        setConfirmando(false);
        onSalvo({ trocar_senha: true });
    });

    return (
        <Janela titulo="Editar usuário" onFechar={onFechar}>
            <form onSubmit={salvar} className="space-y-4">
                <div>
                    <label htmlFor="usuario-nome" className={labelCls}>Nome</label>
                    <input id="usuario-nome" required maxLength={120} value={nome}
                        onChange={(e) => setNome(e.target.value)} className={inputCls} />
                </div>
                <div>
                    <label htmlFor="usuario-email" className={labelCls}>E-mail de login</label>
                    <input id="usuario-email" type="email" required value={email}
                        onChange={(e) => setEmail(e.target.value)} className={inputCls} />
                    <p className="text-xs text-slate-500 mt-2">Se mudar, a pessoa passa a entrar com o e-mail novo. A senha continua a mesma.</p>
                </div>
                <button type="submit" disabled={ocupado}
                    className="w-full bg-primary text-white font-bold py-3 rounded-xl hover:opacity-90 disabled:opacity-50 transition flex items-center justify-center gap-2">
                    {ocupado && <Loader2 className="animate-spin" size={18} />} Salvar nome e e-mail
                </button>
            </form>

            {erro && <p role="alert" className="bg-rose-50 border border-rose-100 rounded-xl p-4 text-sm font-medium text-rose-600">{erro}</p>}

            <div className="border-t border-slate-100 pt-5 space-y-3">
                <h4 className="font-bold text-slate-900 flex items-center gap-2"><KeyRound size={18} /> Senha</h4>
                {proprio ? (
                    <Link to="/trocar-senha" className="text-sm font-bold text-primary underline">Alterar minha senha</Link>
                ) : senha ? (
                    <SenhaProvisoria senha={senha} />
                ) : confirmando ? (
                    <div className="space-y-3">
                        <p className="text-sm text-slate-600">A senha atual deixa de funcionar e a pessoa sai de todos os aparelhos. Continuar?</p>
                        <div className="flex gap-2">
                            <button type="button" onClick={gerarSenha} disabled={ocupado}
                                className="bg-amber-500 text-white font-bold px-4 py-2.5 rounded-xl text-sm disabled:opacity-50">Redefinir senha</button>
                            <button type="button" onClick={() => setConfirmando(false)} disabled={ocupado}
                                className="bg-slate-100 text-slate-600 font-bold px-4 py-2.5 rounded-xl text-sm">Cancelar</button>
                        </div>
                    </div>
                ) : (
                    <>
                        {usuario.trocar_senha && <p className="text-xs font-bold text-amber-600">Senha provisória gerada; a pessoa ainda não criou a dela.</p>}
                        <button type="button" onClick={() => setConfirmando(true)} disabled={ocupado}
                            className="bg-slate-100 text-slate-700 font-bold px-4 py-2.5 rounded-xl text-sm hover:bg-slate-200">Redefinir para uma senha provisória</button>
                    </>
                )}
            </div>
        </Janela>
    );
}
