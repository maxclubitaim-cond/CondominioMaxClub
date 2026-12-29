import { supabase } from '../../lib/supabase';

export async function chamar(funcao, parametros) {
    const { data, error } = await supabase.rpc(funcao, parametros);
    if (error) {
        console.error(`Erro em ${funcao}:`, error);
        if (error.code === 'PGRST202') throw new Error('Falta rodar no Supabase o arquivo supabase/fase22_gerenciar_usuarios.sql.');
        // P0001: recusa do próprio banco, já com o motivo em português
        throw new Error(error.code === 'P0001' ? error.message : 'Não foi possível concluir. Tente de novo.');
    }
    return data;
}
