import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { KeyRound, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { inputCls, labelCls } from '../components/moradores/cadastro';

/** Troca da própria senha. Obrigatória para quem entrou com senha provisória. */
export default function ChangePassword() {
    const { user, profile, loading, signOut, refreshProfile } = useAuth();
    const navigate = useNavigate();
    const [atual, setAtual] = useState('');
    const [nova, setNova] = useState('');
    const [repetida, setRepetida] = useState('');
    const [erro, setErro] = useState('');
    const [salvando, setSalvando] = useState(false);

    if (loading) return <div className="min-h-screen flex items-center justify-center">Carregando...</div>;
    if (!user) return <Navigate to="/login" replace />;

    const obrigatoria = Boolean(profile?.trocar_senha);

    const salvar = async (e) => {
        e.preventDefault();
        setErro('');
        if (nova.length < 8) return setErro('A senha nova precisa ter pelo menos 8 caracteres.');
        if (nova !== repetida) return setErro('As duas senhas novas não são iguais.');

        setSalvando(true);
        const { error } = await supabase.rpc('trocar_minha_senha', { p_atual: atual, p_nova: nova });
        if (error) {
            console.error('Erro ao trocar a senha:', error);
            // P0001: recusa do próprio banco, já com o motivo em português
            setErro(error.code === 'P0001' ? error.message : 'Não foi possível trocar a senha. Tente de novo.');
            setSalvando(false);
            return;
        }
        await refreshProfile();
        toast.success('Senha alterada.');
        navigate('/dashboard', { replace: true });
    };

    const sair = async () => {
        await signOut();
        navigate('/login', { replace: true });
    };

    return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
            <form onSubmit={salvar} className="w-full max-w-md bg-white p-6 md:p-10 rounded-[2rem] shadow-xl border border-slate-100 space-y-5">
                <div className="space-y-2">
                    <KeyRound className="text-primary" size={32} />
                    <h1 className="text-2xl font-bold text-slate-900">{obrigatoria ? 'Crie a sua senha' : 'Alterar minha senha'}</h1>
                    <p className="text-sm text-slate-500">
                        {obrigatoria
                            ? 'Você entrou com uma senha provisória. Para continuar, crie uma senha só sua.'
                            : 'Depois da troca, você sai dos outros aparelhos em que estiver conectado.'}
                    </p>
                </div>

                <div>
                    <label htmlFor="senha-atual" className={labelCls}>{obrigatoria ? 'Senha provisória' : 'Senha atual'}</label>
                    <input id="senha-atual" type="password" autoComplete="current-password" required
                        value={atual} onChange={(e) => setAtual(e.target.value)} className={inputCls} />
                </div>
                <div>
                    <label htmlFor="senha-nova" className={labelCls}>Senha nova (mínimo de 8 caracteres)</label>
                    <input id="senha-nova" type="password" autoComplete="new-password" required
                        value={nova} onChange={(e) => setNova(e.target.value)} className={inputCls} />
                </div>
                <div>
                    <label htmlFor="senha-repetida" className={labelCls}>Repita a senha nova</label>
                    <input id="senha-repetida" type="password" autoComplete="new-password" required
                        value={repetida} onChange={(e) => setRepetida(e.target.value)} className={inputCls} />
                </div>

                {erro && <p role="alert" className="bg-rose-50 border border-rose-100 rounded-xl p-4 text-sm font-medium text-rose-600">{erro}</p>}

                <button type="submit" disabled={salvando}
                    className="w-full bg-primary text-white font-bold py-4 rounded-xl hover:opacity-90 disabled:opacity-50 transition flex items-center justify-center gap-2">
                    {salvando && <Loader2 className="animate-spin" size={18} />} Salvar senha nova
                </button>
                <button type="button" onClick={obrigatoria ? sair : () => navigate('/dashboard')}
                    className="w-full text-slate-500 font-bold text-sm py-2 hover:text-slate-700">
                    {obrigatoria ? 'Sair' : 'Voltar ao painel'}
                </button>
            </form>
        </div>
    );
}
