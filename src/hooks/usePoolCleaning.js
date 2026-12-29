import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { compressImage } from '../utils/imageCompression';
import { toast } from 'react-hot-toast';

const SELECT = '*, perfis(nome)';
const porData = (a, b) => new Date(b.data_registro) - new Date(a.data_registro);

export function usePoolCleaning() {
    const [registros, setRegistros] = useState([]); // medições e tratamentos, com `tipo`
    const [loading, setLoading] = useState(true);

    const fetchData = useCallback(async () => {
        setLoading(true);
        const buscar = async (tabela, tipo, nome) => {
            const { data, error } = await supabase
                .from(tabela)
                .select(SELECT)
                .order('data_registro', { ascending: false });
            if (error) {
                console.error(`Erro ao buscar ${nome} da piscina:`, error);
                toast.error(`Erro ao carregar ${nome} da piscina.`);
                return [];
            }
            return data.map(r => ({ ...r, tipo }));
        };

        // Uma falha em uma das listas não esconde a outra
        const [medicoes, tratamentos] = await Promise.all([
            buscar('limpeza_piscina', 'medicao', 'as medições'),
            buscar('tratamentos_piscina', 'tratamento', 'os tratamentos'),
        ]);
        setRegistros([...medicoes, ...tratamentos].sort(porData));
        setLoading(false);
    }, []);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const uploadImages = async (files) => {
        const urls = [];
        for (const file of files) {
            const compressedFile = await compressImage(file);
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}_${compressedFile.name}`;
            const { data, error } = await supabase.storage
                .from('piscina')
                .upload(fileName, compressedFile);

            if (error) throw error;

            if (data) {
                const { data: { publicUrl } } = supabase.storage
                    .from('piscina')
                    .getPublicUrl(fileName);
                urls.push(publicUrl);
            }
        }
        return urls;
    };

    const adicionar = (registro, tipo) =>
        setRegistros(prev => [{ ...registro, tipo }, ...prev].sort(porData));

    const registerMeasurement = async ({ ph, cloro, alcalinidade, files }, profileId) => {
        const fotos = await uploadImages(files);

        const { data, error } = await supabase
            .from('limpeza_piscina')
            .insert([{
                ph: parseFloat(ph.replace(',', '.')),
                cloro: parseFloat(cloro.replace(',', '.')),
                alcalinidade: parseFloat(alcalinidade.replace(',', '.')),
                fotos_antes: fotos, // fotos da medição; fotos_depois só existe nos registros antigos
                fotos_depois: [],
                operador_id: profileId,
                data_registro: new Date().toISOString()
            }])
            .select(SELECT)
            .single();

        if (error) throw error;
        adicionar(data, 'medicao');
    };

    // Data, hora e responsável são preenchidos pelo banco
    const registerTreatment = async (produtos) => {
        const { data, error } = await supabase
            .from('tratamentos_piscina')
            .insert({ produtos })
            .select(SELECT)
            .single();

        if (error) throw error;
        adicionar(data, 'tratamento');
    };

    return {
        registros,
        loading,
        registerMeasurement,
        registerTreatment,
        reload: fetchData
    };
}
