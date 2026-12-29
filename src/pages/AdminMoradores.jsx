import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Home, ClipboardCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AdminResidents from './AdminResidents';
import ListaMoradores from '../components/moradores/ListaMoradores';

// GESTOR vê só os acessos das unidades; a lista de conferência é do ADM.
function AdminMoradores() {
    const { profile } = useAuth();
    const [params, setParams] = useSearchParams();

    if (profile?.perfil !== 'ADM') return <AdminResidents />;

    const aba = params.get('aba') === 'lista' ? 'lista' : 'acessos';
    const abas = [
        ['acessos', 'Acessos ao portal', Home],
        ['lista', 'Lista de Moradores', ClipboardCheck]
    ];

    return (
        <div className="max-w-6xl mx-auto space-y-8">
            <div className="flex flex-wrap bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm w-fit">
                {abas.map(([valor, rotulo, Icone]) => (
                    <button
                        key={valor} type="button" aria-pressed={aba === valor}
                        onClick={() => setParams(valor === 'lista' ? { aba: 'lista' } : {}, { replace: true })}
                        className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-xl font-bold text-sm transition-all ${
                            aba === valor ? 'bg-primary text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'
                        }`}
                    >
                        <Icone size={18} />
                        {rotulo}
                    </button>
                ))}
            </div>
            {aba === 'lista' ? <ListaMoradores /> : <AdminResidents />}
        </div>
    );
}

export default AdminMoradores;
