import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Users, Shield, ShieldCheck, ShieldAlert, Loader2, Save, Search, UserCircle, Mail, Pencil, Trash2, UserPlus } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Pagination from '../components/common/Pagination';
import EditarUsuario from '../components/usuarios/EditarUsuario';
import ExcluirUsuario from '../components/usuarios/ExcluirUsuario';
import NovoUsuario from '../components/usuarios/NovoUsuario';

// No banco, conta sem função no painel fica como MORADOR
const nomePerfil = (perfil) => (perfil === 'MORADOR' ? 'Sem acesso' : perfil);

function AdminUsers() {
    const { profile, refreshProfile } = useAuth();
    const podeEditar = profile?.perfil === 'ADM'; // GESTOR só visualiza
    const [usuarios, setUsuarios] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(null); // ID do usuário sendo salvo
    const [searchTerm, setSearchTerm] = useState('');
    const [pendingChanges, setPendingChanges] = useState({}); // { userId: newProfile }
    const [editando, setEditando] = useState(null); // usuário aberto na janela de edição
    const [excluindo, setExcluindo] = useState(null); // usuário na confirmação de exclusão
    const [adicionando, setAdicionando] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 10;

    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm]);

    useEffect(() => {
        fetchUsuarios();
    }, []);

    // Bloqueia OPERADOR de acessar essa tela
    if (profile && profile.perfil === 'OPERADOR') {
        return <Navigate to="/dashboard" replace />;
    }

    async function fetchUsuarios() {
        const { data } = await supabase
            .from('perfis')
            .select('*')
            .order('nome');

        if (data) setUsuarios(data.filter(u => !u.excluido_em));
        setLoading(false);
    }

    async function handleSaveChange(userId) {
        const novoPerfil = pendingChanges[userId];
        if (!novoPerfil) return;

        setSaving(userId);
        const { error } = await supabase
            .from('perfis')
            .update({ perfil: novoPerfil })
            .eq('id', userId)
            .select('id')
            .single(); // sem permissão, o banco não altera nenhuma linha e isto vira erro

        if (!error) {
            toast.success('Perfil atualizado com sucesso!');
            setUsuarios(prev => prev.map(u => u.id === userId ? { ...u, perfil: novoPerfil } : u));
            setPendingChanges(prev => {
                const updated = { ...prev };
                delete updated[userId];
                return updated;
            });
        } else {
            toast.error('Erro ao atualizar perfil: ' + error.message);
        }
        setSaving(null);
    }

    async function toggleAtivo(userId, statusAtual) {
        const confirmacao = statusAtual
            ? 'Tem certeza que deseja INATIVAR este usuário? Ele não poderá mais logar.'
            : 'Deseja ATIVAR este usuário?';

        toast((t) => (
            <div className="flex flex-col gap-3">
                <p className="text-sm font-bold text-white">{confirmacao}</p>
                <div className="flex gap-2">
                    <button 
                        onClick={async () => {
                            toast.dismiss(t.id);
                            setSaving(userId);
                            const { error } = await supabase
                                .from('perfis')
                                .update({ ativo: !statusAtual })
                                .eq('id', userId)
                                .select('id')
                                .single();

                            if (!error) {
                                setUsuarios(prev => prev.map(u => u.id === userId ? { ...u, ativo: !statusAtual } : u));
                                toast.success(statusAtual ? 'Usuário inativado.' : 'Usuário ativado.');
                            } else {
                                toast.error('Erro ao alterar status: ' + error.message);
                            }
                            setSaving(null);
                        }}
                        className="bg-primary text-white px-3 py-1.5 rounded-lg text-xs font-bold"
                    >
                        Confirmar
                    </button>
                    <button onClick={() => toast.dismiss(t.id)} className="bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-bold">
                        Cancelar
                    </button>
                </div>
            </div>
        ), { duration: 6000 });
    }

    const aoSalvarUsuario = (mudancas) => {
        setUsuarios(prev => prev.map(u => u.id === editando.id ? { ...u, ...mudancas } : u));
        if (editando.id === profile?.id) refreshProfile();
    };

    const filteredUsers = usuarios.filter(u =>
        u.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (u.email && u.email.toLowerCase().includes(searchTerm.toLowerCase()))
    );

    const totalPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE);
    const paginatedUsers = filteredUsers.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

    const getIcon = (perfil) => {
        switch (perfil) {
            case 'ADM': return <ShieldAlert className="text-secondary" size={20} />;
            case 'GESTOR': return <ShieldCheck className="text-primary" size={20} />;
            default: return <Shield className="text-slate-400" size={20} />;
        }
    };

    if (loading) return <div className="p-8 text-center">Carregando usuários...</div>;

    return (
        <>
        <div className="max-w-6xl mx-auto space-y-10 pb-20">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="px-4 md:px-0">
                    <h1 className="text-xl md:text-2xl font-bold text-slate-900">Controle de Usuários</h1>
                    <p className="text-slate-500 text-xs md:sm font-medium">{podeEditar ? 'Edite nome, e-mail, senha e nível de acesso da equipe.' : 'Consulta dos níveis de acesso. Somente o ADM pode alterar.'}</p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                {podeEditar && (
                    <button type="button" onClick={() => setAdicionando(true)}
                        className="flex items-center justify-center gap-2 bg-primary text-white font-bold text-sm px-5 py-3 rounded-2xl hover:opacity-90 transition-all shrink-0">
                        <UserPlus size={18} /> Adicionar usuário
                    </button>
                )}
                <div className="relative w-full md:w-80">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <input
                        type="text"
                        placeholder="Buscar por nome ou e-mail..."
                        className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                </div>
            </header>

            <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="text-[10px] font-bold uppercase text-slate-400 border-b border-slate-50 bg-slate-50">
                                <th className="px-4 md:px-8 py-4 md:py-6">Usuário</th>
                                <th className="px-4 md:px-8 py-4 md:py-6 hidden sm:table-cell">E-mail</th>
                                <th className="px-4 md:px-8 py-4 md:py-6 hidden md:table-cell">Perfil Atual</th>
                                <th className="px-4 md:px-8 py-4 md:py-6 text-right">Nível / Ação</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {paginatedUsers.map(user => (
                                <tr key={user.id} className="text-sm hover:bg-slate-50/50 transition-colors group">
                                    <td className="px-4 md:px-8 py-4 md:py-5">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 md:w-10 md:h-10 bg-slate-100 rounded-full hidden sm:flex items-center justify-center text-slate-400 shrink-0">
                                                <UserCircle size={20} className="md:size-24" />
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="font-bold text-slate-700 text-xs md:text-sm">{user.nome}</span>
                                                <span className="text-[10px] text-slate-400 font-medium sm:hidden truncate max-w-[100px]">{user.email}</span>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-4 md:px-8 py-4 md:py-5 text-slate-500 font-medium hidden sm:table-cell">
                                        <div className="flex items-center gap-2 text-xs md:text-sm">
                                            <Mail size={14} className="text-slate-300" />
                                            {user.email || 'Não informado'}
                                        </div>
                                    </td>
                                    <td className="px-4 md:px-8 py-4 md:py-5 hidden md:table-cell">
                                        <div className="flex items-center gap-2">
                                            {getIcon(user.perfil)}
                                            <span className={`font-bold text-[10px] uppercase tracking-widest ${user.perfil === 'ADM' ? 'text-secondary' :
                                                user.perfil === 'GESTOR' ? 'text-primary' : 'text-slate-400'
                                                }`}>
                                                {nomePerfil(user.perfil)}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-4 md:px-8 py-4 md:py-5 text-right">
                                        <div className="flex items-center justify-end gap-2 md:gap-3">
                                            {podeEditar ? (
                                                <select
                                                    value={pendingChanges[user.id] || user.perfil}
                                                    onChange={(e) => setPendingChanges({ ...pendingChanges, [user.id]: e.target.value })}
                                                    className={`bg-slate-50 border border-slate-200 px-2 md:px-4 py-2 md:py-2.5 rounded-xl text-[10px] md:text-xs font-bold outline-none focus:ring-2 focus:ring-primary/10 transition-all cursor-pointer ${!user.ativo ? 'opacity-50 grayscale' : 'text-slate-600'}`}
                                                    disabled={saving === user.id || !user.ativo || profile?.id === user.id}
                                                >
                                                    {user.perfil === 'MORADOR' && <option value="MORADOR">SEM ACESSO</option>}
                                                    <option value="OPERADOR">OP</option>
                                                    <option value="GESTOR">GESTOR</option>
                                                    <option value="ADM">ADM</option>
                                                </select>
                                            ) : (
                                                <span className="text-[10px] md:text-xs font-bold text-slate-500">
                                                    <span className="md:hidden">{nomePerfil(user.perfil)} · </span>
                                                    {user.ativo ? 'Ativo' : 'Inativo'}
                                                </span>
                                            )}

                                            {!podeEditar && (
                                                <span className="md:hidden">
                                                    {getIcon(user.perfil)}
                                                </span>
                                            )}

                                            {pendingChanges[user.id] && pendingChanges[user.id] !== user.perfil && (
                                                <motion.button
                                                    initial={{ scale: 0.8, opacity: 0 }}
                                                    animate={{ scale: 1, opacity: 1 }}
                                                    onClick={() => handleSaveChange(user.id)}
                                                    disabled={saving === user.id}
                                                    className="bg-primary text-white font-bold px-3 py-2 rounded-xl shadow-lg shadow-primary/20 hover:opacity-90 transition-all flex items-center gap-2 text-[10px] md:text-xs"
                                                >
                                                    {saving === user.id ? <Loader2 className="animate-spin" size={14} /> : <Save size={14} />}
                                                    <span className="hidden md:inline">Salvar</span>
                                                </motion.button>
                                            )}

                                            {podeEditar && (
                                                <button
                                                    onClick={() => setEditando(user)}
                                                    disabled={saving === user.id}
                                                    className="p-2 md:p-2.5 rounded-xl text-slate-500 bg-slate-50 hover:bg-slate-100 transition-all"
                                                    title="Editar nome, e-mail e senha"
                                                    aria-label={`Editar ${user.nome}`}
                                                >
                                                    <Pencil size={18} />
                                                </button>
                                            )}

                                            {podeEditar && (
                                                <button
                                                    onClick={() => toggleAtivo(user.id, user.ativo)}
                                                    disabled={saving === user.id || (profile?.id === user.id)}
                                                    className={`p-2 md:p-2.5 rounded-xl transition-all ${user.ativo
                                                            ? 'text-highlight bg-highlight/5 hover:bg-highlight/10'
                                                            : 'text-slate-300 bg-slate-50 hover:bg-slate-100'
                                                        } ${profile?.id === user.id ? 'opacity-20 cursor-not-allowed' : ''}`}
                                                    title={user.ativo ? "Inativar Usuário" : "Ativar Usuário"}
                                                >
                                                    {user.ativo ? <ShieldCheck size={18} /> : <Shield size={18} />}
                                                </button>
                                            )}

                                            {podeEditar && (
                                                <button
                                                    onClick={() => setExcluindo(user)}
                                                    disabled={saving === user.id || profile?.id === user.id}
                                                    className="p-2 md:p-2.5 rounded-xl text-rose-500 bg-rose-50 hover:bg-rose-100 transition-all disabled:opacity-20 disabled:cursor-not-allowed"
                                                    title="Excluir usuário"
                                                    aria-label={`Excluir ${user.nome}`}
                                                >
                                                    <Trash2 size={18} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {filteredUsers.length === 0 && (
                    <div className="py-20 text-center">
                        <Users size={48} className="mx-auto text-slate-200 mb-4" />
                        <p className="text-slate-400 font-bold italic">Nenhum usuário encontrado.</p>
                    </div>
                )}
                {filteredUsers.length > 0 && (
                    <Pagination 
                        currentPage={currentPage}
                        totalPages={totalPages}
                        onPageChange={setCurrentPage}
                        totalItems={filteredUsers.length}
                    />
                )}
            </div>

            <div className="bg-blue-50 border border-blue-100 rounded-2xl p-6 flex gap-4">
                <Shield className="text-primary shrink-0" />
                <div className="space-y-1">
                    <h4 className="text-sm font-bold text-slate-900">Sobre as Permissões</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                        <strong>SEM ACESSO</strong>: Quem se cadastra sozinho entra assim, até o ADM escolher uma função.<br />
                        <strong>OPERADOR</strong>: Vizualização básica e registros operacionais.<br />
                        <strong>GESTOR</strong>: Gerenciamento de avisos, itens, vagas e acesso total às senhas. Nesta tela, só visualiza.<br />
                        <strong>ADM</strong>: Controle total do sistema. Único que adiciona, edita e exclui usuários, altera funções e ativa ou inativa.
                    </p>
                </div>
            </div>
        </div>

            {adicionando && <NovoUsuario onCriado={fetchUsuarios} onFechar={() => setAdicionando(false)} />}

            {excluindo && (
                <ExcluirUsuario
                    usuario={excluindo}
                    onExcluido={() => {
                        setUsuarios(prev => prev.filter(u => u.id !== excluindo.id));
                        setExcluindo(null);
                    }}
                    onFechar={() => setExcluindo(null)}
                />
            )}

            {editando && (
                <EditarUsuario
                    usuario={editando}
                    proprio={editando.id === profile?.id}
                    onSalvo={aoSalvarUsuario}
                    onFechar={() => setEditando(null)}
                />
            )}
        </>
    );
}

export default AdminUsers;
