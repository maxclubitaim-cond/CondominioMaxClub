import { useCallback } from 'react';
import { supabase } from '../lib/supabase';

/** Só dígitos, com DDI. Sem DDI (10 ou 11 dígitos), assume Brasil. Devolve null se for inválido. */
export const normalizarNumero = (texto) => {
    const d = String(texto).replace(/\D/g, '').replace(/^0+/, '');
    if (d.length === 10 || d.length === 11) return `55${d}`;
    return d.length >= 12 && d.length <= 15 ? d : null;
};

export const formatarNumero = (numero) => {
    const m = String(numero ?? '').match(/^55(\d{2})(\d{4,5})(\d{4})$/);
    return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : numero ? `+${numero}` : '';
};

export function useAvisosWhatsApp() {
    const carregar = useCallback(async () => {
        const [config, bot, avisos] = await Promise.all([
            supabase.from('whatsapp_config').select('numero, ativo').single(),
            supabase.from('whatsapp_bot').select('ultimo_contato').single(),
            supabase
                .from('whatsapp_avisos')
                .select('id, criado_em, enviado_em, ultimo_erro, advertencias(unidade)')
                .order('criado_em', { ascending: false })
                .limit(10),
        ]);
        const error = config.error || bot.error || avisos.error;
        if (error) throw error;
        return { ...config.data, ultimoContato: bot.data.ultimo_contato, avisos: avisos.data };
    }, []);

    const salvar = useCallback(async ({ numero, ativo }) => {
        // .select().single() faz a falta de permissão virar erro, e não um "salvo" falso
        const { error } = await supabase
            .from('whatsapp_config')
            .update({ numero, ativo })
            .eq('id', true)
            .select('numero')
            .single();
        if (error) throw error;
    }, []);

    return { carregar, salvar };
}
