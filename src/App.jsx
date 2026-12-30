import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';

// Pages
import Home from './pages/Home';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import DoorPasswords from './pages/DoorPasswords';
import AccessRegister from './pages/AccessRegister';
import Suggestions from './pages/Suggestions';
import VolleyballBooking from './pages/VolleyballBooking';
import CleaningHistory from './pages/CleaningHistory';
import AdminCleaning from './pages/AdminCleaning';
import AdminAvisos from './pages/AdminAvisos';
import AdminSuggestions from './pages/AdminSuggestions';
import AdminAgenda from './pages/AdminAgenda';
import AdminVolleyball from './pages/AdminVolleyball';
import ChangePassword from './pages/ChangePassword';
import AdminUsers from './pages/AdminUsers';
import PublicAgenda from './pages/PublicAgenda';
import LostFound from './pages/LostFound';
import ManualMaxClub from './pages/ManualMaxClub';
import AdminLostFound from './pages/AdminLostFound';
import AdminParking from './pages/AdminParking';
import AdminEstoque from './pages/AdminEstoque';
import PublicChecklist from './pages/PublicChecklist';
import AdminChecklistHistory from './pages/AdminChecklistHistory';
import AdminOverview from './pages/AdminOverview';
import AdminMaintenance from './pages/AdminMaintenance';
import AdminAccessHistory from './pages/AdminAccessHistory';
import PoolPasses from './pages/PoolPasses';
import AdminPoolPasses from './pages/AdminPoolPasses';
import AdminPoolCleaning from './pages/AdminPoolCleaning';
import Entrepreneurs from './pages/Entrepreneurs';
import AdminEntrepreneurs from './pages/AdminEntrepreneurs';
import AdminPackages from './pages/AdminPackages';
import ResidentDashboard from './pages/ResidentDashboard';
import ResidentLogin from './pages/ResidentLogin';
import FirstAccess from './pages/FirstAccess';
import AdminResidents from './pages/AdminResidents';
import ResidentClassificados from './pages/ResidentClassificados';
import PublicClassificados from './pages/PublicClassificados';
import ResidentEntrepreneurs from './pages/ResidentEntrepreneurs';
import ResidentParking from './pages/ResidentParking';
import ResidentDenuncie from './pages/ResidentDenuncie';
import AdminRonda from './pages/AdminRonda';
import AdminRondaQRCodes from './pages/AdminRondaQRCodes';
import AdminLocaisRonda from './pages/AdminLocaisRonda';
import AdminAdvertencias from './pages/AdminAdvertencias';

import ScrollToTop from './components/ScrollToTop';

// Mock/Lazy loading placeholders
const ProtectedRoute = ({ children, allowedProfiles = [] }) => {
    const { user, profile, morador, loading } = useAuth();

    if (loading) return <div className="min-h-screen flex items-center justify-center">Carregando...</div>;
    
    // Se a rota for exclusiva para MORADOR
    if (allowedProfiles.includes('MORADOR')) {
        if (!morador) return <Navigate to="/morador/login" replace />;
        return children;
    }

    // Se a rota for para gestores/operadores (Supabase Auth)
    if (!user) return <Navigate to="/login" replace />;
    if (profile?.trocar_senha) return <Navigate to="/trocar-senha" replace />;

    if (allowedProfiles.length > 0 && !allowedProfiles.includes(profile?.perfil)) {
        return <Navigate to="/" replace />;
    }

    return children;
};

const PageWrapper = ({ children }) => (
    <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
    >
        {children}
    </motion.div>
);

function AppContent() {
    const location = useLocation();

    return (
        <AnimatePresence mode="wait">
            <Routes location={location} key={location.pathname}>
                <Route path="/" element={<PageWrapper><Home /></PageWrapper>} />
                <Route path="/login" element={<PageWrapper><Login /></PageWrapper>} />
                <Route path="/trocar-senha" element={<PageWrapper><ChangePassword /></PageWrapper>} />
                <Route path="/morador/login" element={<PageWrapper><ResidentLogin /></PageWrapper>} />
                <Route path="/acesso" element={<PageWrapper><AccessRegister /></PageWrapper>} />
                <Route path="/sugestoes" element={<PageWrapper><Suggestions /></PageWrapper>} />
                <Route path="/volei" element={<PageWrapper><VolleyballBooking /></PageWrapper>} />
                <Route path="/limpeza" element={<PageWrapper><CleaningHistory /></PageWrapper>} />
                <Route path="/agenda" element={<PageWrapper><PublicAgenda /></PageWrapper>} />
                <Route path="/achados" element={<PageWrapper><LostFound /></PageWrapper>} />
                <Route path="/manual-maxclub" element={<PageWrapper><ManualMaxClub /></PageWrapper>} />
                <Route path="/checklist-salao" element={<PageWrapper><PublicChecklist /></PageWrapper>} />
                <Route path="/pulseiras" element={<PageWrapper><PoolPasses /></PageWrapper>} />
                <Route path="/empreendedores" element={<PageWrapper><Entrepreneurs /></PageWrapper>} />
                <Route path="/classificados" element={<PageWrapper><PublicClassificados /></PageWrapper>} />
                <Route path="advertencias" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminAdvertencias /></PageWrapper></ProtectedRoute>} />

                {/* Resident Routes */}
                <Route
                    path="/condomino"
                    element={
                        <ProtectedRoute allowedProfiles={['MORADOR']}>
                            <PageWrapper><ResidentDashboard /></PageWrapper>
                        </ProtectedRoute>
                    }
                />
                
                <Route
                    path="/condomino/classificados"
                    element={
                        <ProtectedRoute allowedProfiles={['MORADOR']}>
                            <PageWrapper><ResidentClassificados /></PageWrapper>
                        </ProtectedRoute>
                    }
                />
                
                <Route
                    path="/condomino/empreendedores"
                    element={
                        <ProtectedRoute allowedProfiles={['MORADOR']}>
                            <PageWrapper><ResidentEntrepreneurs /></PageWrapper>
                        </ProtectedRoute>
                    }
                />
                
                <Route
                    path="/condomino/denuncie"
                    element={
                        <ProtectedRoute allowedProfiles={['MORADOR']}>
                            <PageWrapper><ResidentDenuncie /></PageWrapper>
                        </ProtectedRoute>
                    }
                />
                
                <Route
                    path="/condomino/vagas"
                    element={
                        <ProtectedRoute allowedProfiles={['MORADOR']}>
                            <PageWrapper><ResidentParking /></PageWrapper>
                        </ProtectedRoute>
                    }
                />
                
                <Route
                    path="/primeiro-acesso"
                    element={
                        <ProtectedRoute allowedProfiles={['MORADOR']}>
                            <PageWrapper><FirstAccess /></PageWrapper>
                        </ProtectedRoute>
                    }
                />

                {/* Admin Routes */}
                <Route
                    path="/dashboard"
                    element={
                        <ProtectedRoute allowedProfiles={['OPERADOR', 'GESTOR', 'ADM']}>
                            <Dashboard />
                        </ProtectedRoute>
                    }
                >
                    <Route index element={<PageWrapper><AdminOverview /></PageWrapper>} />
                    <Route path="senhas" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><DoorPasswords /></PageWrapper></ProtectedRoute>} />
                    <Route path="limpeza" element={<PageWrapper><AdminCleaning /></PageWrapper>} />
                    <Route path="avisos" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminAvisos /></PageWrapper></ProtectedRoute>} />
                    <Route path="sugestoes" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminSuggestions /></PageWrapper></ProtectedRoute>} />
                    <Route path="agenda" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminAgenda /></PageWrapper></ProtectedRoute>} />
                    <Route path="volei" element={<PageWrapper><AdminVolleyball /></PageWrapper>} />
                    <Route path="achados" element={<PageWrapper><AdminLostFound /></PageWrapper>} />
                    <Route path="manutencao" element={<PageWrapper><AdminMaintenance /></PageWrapper>} />
                    <Route path="acessos" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminAccessHistory /></PageWrapper></ProtectedRoute>} />
                    <Route path="checklist-salao" element={<PageWrapper><AdminChecklistHistory /></PageWrapper>} />
                    <Route path="vagas" element={<ProtectedRoute allowedProfiles={['OPERADOR', 'GESTOR', 'ADM']}><PageWrapper><AdminParking /></PageWrapper></ProtectedRoute>} />
                    <Route path="pulseiras" element={<PageWrapper><AdminPoolPasses /></PageWrapper>} />
                    <Route path="piscina-tratamento" element={<PageWrapper><AdminPoolCleaning /></PageWrapper>} />
                    <Route path="empreendedores" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminEntrepreneurs /></PageWrapper></ProtectedRoute>} />
                    <Route path="encomendas" element={<PageWrapper><AdminPackages /></PageWrapper>} />
                    <Route path="estoque" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminEstoque /></PageWrapper></ProtectedRoute>} />
                    <Route path="advertencias" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminAdvertencias /></PageWrapper></ProtectedRoute>} />
                    <Route path="ronda" element={<PageWrapper><AdminRonda /></PageWrapper>} />
                    <Route path="ronda/locais" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminLocaisRonda /></PageWrapper></ProtectedRoute>} />
                    <Route path="ronda/qr-codes" element={<ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}><PageWrapper><AdminRondaQRCodes /></PageWrapper></ProtectedRoute>} />
                    <Route path="lista-moradores" element={<Navigate to="/dashboard/moradores" replace />} />
                    <Route
                        path="usuarios"
                        element={
                            <ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}>
                                <PageWrapper><AdminUsers /></PageWrapper>
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="moradores"
                        element={
                            <ProtectedRoute allowedProfiles={['GESTOR', 'ADM']}>
                                <PageWrapper><AdminResidents /></PageWrapper>
                            </ProtectedRoute>
                        }
                    />
                </Route>
                
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </AnimatePresence>
    );
}

function App() {
    return (
        <AuthProvider>
            <Router>
                <ScrollToTop />
                <Toaster position="top-right" toastOptions={{
                    duration: 4000,
                    style: {
                        background: '#0f172a',
                        color: '#fff',
                        borderRadius: '1rem',
                        fontSize: '14px',
                        fontWeight: 'bold',
                        padding: '16px',
                        boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
                    },
                }} />
                <AppContent />
            </Router>
        </AuthProvider>
    );
}

export default App;
