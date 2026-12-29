import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Janela from '../moradores/Janela';
import { inputCls, labelCls } from '../moradores/cadastro';
import { chamar } from './chamar';
import SenhaProvisoria from './SenhaProvisoria';

/** O ADM adiciona um usuário do painel, sem a pessoa precisar se cadastrar. */
export default function NovoUsuario({ onCriado, onFechar }) {
    const [nome, setNome] = useState('');
    const [email, setEmail] = useState('');
    const [perfil, setPerfil] = useState('OPERADOR');
    const [salvando, setSalvando] = useState(false);
    const [erro, setErro] = useState('');
    const [senha, setSenha] = useState('');

    const salvar = async (e) => {
        e.preventDefault();
        setErro('');
        setSalvando(true);
        try {
            setSenha(await chamar('adm_criar_usuario', { p_nome: nome, p_email: email, p_perfil: perfil }));
            onCriado();
        } catch (e) {
            setErro(e.message);
        } finally {
            setSalvando(false);
        }
    };

    return (
        <Janela titulo={senha ? 'Usuário adicionado' : 'Adicionar usuário'} onFechar={onFechar}>
            {senha ? (
                <>
                    <p className="text-sm text-slate-600"><strong>{nome.trim()}</strong> entra com o e-mail <strong>{email.trim().toLowerCase()}</strong> e esta senha provisória:</p>
                    <SenhaProvisoria senha={senha} />
                </>
            ) : (
                <form onSubmit={salvar} className="space-y-4">
                    <div>
                        <label htmlFor="novo-nome" className={labelCls}>Nome completo</label>
                        <input id="novo-nome" required maxLength={120} value={nome}
                            onChange={(e) => setNome(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                        <label htmlFor="novo-email" className={labelCls}>E-mail de login</label>
                        <input id="novo-email" type="email" required value={email}
                            onChange={(e) => setEmail(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                        <label htmlFor="novo-perfil" className={labelCls}>Função</label>
                        <select id="novo-perfil" value={perfil} onChange={(e) => setPerfil(e.target.value)} className={inputCls}>
                            <option value="OPERADOR">Operador</option>
                            <option value="GESTOR">Gestor</option>
                            <option value="ADM">ADM</option>
                        </select>
                    </div>
                    {erro && <p role="alert" className="bg-rose-50 border border-rose-100 rounded-xl p-4 text-sm font-medium text-rose-600">{erro}</p>}
                    <button type="submit" disabled={salvando}
                        className="w-full bg-primary text-white font-bold py-3 rounded-xl hover:opacity-90 disabled:opacity-50 transition flex items-center justify-center gap-2">
                        {salvando && <Loader2 className="animate-spin" size={18} />} Adicionar usuário
                    </button>
                </form>
            )}
        </Janela>
    );
}
