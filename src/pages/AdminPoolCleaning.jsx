import React, { useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Droplet, FlaskConical, History } from 'lucide-react';
import { toast } from 'react-hot-toast';

import { useAuth } from '../context/AuthContext';
import { usePoolCleaning } from '../hooks/usePoolCleaning';
import PoolCleaningForm from '../components/pool/PoolCleaningForm';
import PoolTreatmentForm from '../components/pool/PoolTreatmentForm';
import PoolCleaningHistory from '../components/pool/PoolCleaningHistory';
import ImagePreviewModal from '../components/common/ImagePreviewModal';

const TABS = [
    { id: 'medicao', label: 'Registro de Medição', icon: Droplet },
    { id: 'tratamento', label: 'Registro de Tratamento', icon: FlaskConical },
    { id: 'historico', label: 'Histórico', icon: History },
];

export default function AdminPoolCleaning() {
    const { profile } = useAuth();
    const topRef = useRef(null);
    const [activeTab, setActiveTab] = useState('medicao');
    const [selectedImageUrl, setSelectedImageUrl] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [saving, setSaving] = useState(false);
    
    const ITEMS_PER_PAGE = 10;
    const { registros, loading, registerMeasurement, registerTreatment } = usePoolCleaning();

    const salvar = async (registrar, sucesso) => {
        setSaving(true);
        try {
            await registrar();
            toast.success(sucesso);
            setCurrentPage(1);
            setActiveTab('historico');
            topRef.current?.scrollIntoView(); // o formulário é longo; o histórico abre do começo
        } catch (err) {
            console.error('Erro ao salvar registro da piscina:', err);
            toast.error('Erro ao salvar. Confira a internet e tente de novo.');
            throw err; // o formulário mantém o que foi preenchido
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="p-20 text-center text-slate-400">Carregando dados da piscina...</div>;

    return (
        <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500">
            <header ref={topRef} className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
                <div>
                    <h1 className="text-3xl font-bold text-slate-800">Tratamento de Piscina</h1>
                    <p className="text-slate-500 font-medium">Medições, produtos utilizados e histórico da água.</p>
                </div>

                <div className="grid grid-cols-3 md:flex bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm md:w-fit">
                    {TABS.map(({ id, label, icon: Icon }) => (
                        <button
                            key={id}
                            type="button"
                            disabled={saving}
                            onClick={() => setActiveTab(id)}
                            className={`flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 px-2 md:px-5 py-2.5 rounded-xl font-bold text-xs md:text-sm md:whitespace-nowrap transition-all ${activeTab === id ? 'bg-amber-500 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'}`}
                        >
                            <Icon size={18} className="shrink-0" />
                            {label}
                        </button>
                    ))}
                </div>
            </header>

            <AnimatePresence mode="wait">
                {activeTab === 'medicao' && (
                    <PoolCleaningForm
                        key="medicao"
                        onSubmit={(payload) => salvar(() => registerMeasurement(payload, profile?.id), 'Medição registrada com sucesso!')}
                        saving={saving}
                    />
                )}
                {activeTab === 'tratamento' && (
                    <PoolTreatmentForm
                        key="tratamento"
                        onSubmit={(produtos) => salvar(() => registerTreatment(produtos), 'Tratamento registrado com sucesso!')}
                        saving={saving}
                    />
                )}
                {activeTab === 'historico' && (
                    <PoolCleaningHistory
                        key="historico"
                        registros={registros} 
                        currentPage={currentPage}
                        setCurrentPage={setCurrentPage}
                        ITEMS_PER_PAGE={ITEMS_PER_PAGE}
                        onImageClick={(url) => setSelectedImageUrl(url)}
                    />
                )}
            </AnimatePresence>
            
            <AnimatePresence>
                {selectedImageUrl && (
                    <ImagePreviewModal url={selectedImageUrl} onClose={() => setSelectedImageUrl(null)} />
                )}
            </AnimatePresence>
        </div>
    );
}
