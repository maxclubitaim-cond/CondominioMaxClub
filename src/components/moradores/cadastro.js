import { supabase } from '../../lib/supabase';

const ARQUIVO = {
    cadastro_moradores_com_emails: 'fase25_emails_gestao_moradores',
    cadastro_unidade_salvar: 'fase25_emails_gestao_moradores',
};

export async function chamar(funcao, parametros) {
    const { data, error } = await supabase.rpc(funcao, parametros);
    if (error) {
        const faltaSql = error.code === 'PGRST202'; // a função ainda não existe no banco
        throw Object.assign(new Error(faltaSql
            ? `falta rodar no Supabase o arquivo supabase/${ARQUIVO[funcao] ?? 'fase19_cadastro_unico_moradores'}.sql`
            : error.message), { faltaSql });
    }
    return data;
}

export const inputCls =
    'w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-800 font-medium outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10';
export const labelCls = 'block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2';
