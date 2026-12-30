import { useCallback } from 'react';
import imageCompression from 'browser-image-compression';
import JSZip from 'jszip';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase'; // ⚠️ confirme este caminho olhando o topo do usePoolCleaning.js

const BUCKET = 'advertencias-evidencias';
const pad2 = (n) => String(n).padStart(2, '0');

export const formatarData = (iso) => {
    const [a, m, d] = String(iso).split('-');
    return `${d}/${m}/${a}`;
};

export const formatarMulta = (v) =>
    Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Texto de "levou multa". Linhas antigas (só com valor) continuam aparecendo. */
export const textoMulta = (a) => {
    if (!a.reincidente) return 'Não se aplica';
    if (a.levou_multa === true) return 'Sim';
    if (a.levou_multa === false) return 'Não';
    return a.multa ? formatarMulta(a.multa) : '—';
};

// Fotos enviadas por moradores ficam no banco, com caminhos "morador/<id>/<ordem>"
const ehDeMorador = (path) => String(path).startsWith('morador/');

/** Endereços para exibir as fotos, na mesma ordem dos caminhos. */
async function carregarFotos(paths) {
    if (!paths?.length) return [];
    if (paths.every(ehDeMorador)) {
        const { data, error } = await supabase
            .from('advertencias_fotos_moradores')
            .select('foto')
            .eq('advertencia_id', paths[0].split('/')[1])
            .order('ordem');
        if (error) throw error;
        return data.map((f) => f.foto);
    }
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (error) throw error;
    return (data ?? []).map((u) => u.signedUrl).filter(Boolean);
}

export function useAdvertencias() {
    const { profile } = useAuth();
    const ehAdm = profile?.perfil === 'ADM';

    // O Gestor lê pela função do banco, que esvazia a unidade e as fotos das advertências
    // de outras pessoas ainda não entregues (completa = false).
    const ler = useCallback(
        (colunas = '*') =>
            ehAdm
                ? supabase.from('advertencias').select(colunas)
                : supabase.rpc('advertencias_gestor').select(colunas),
        [ehAdm]
    );

    /** Unidades já cadastradas (autocompletar). */
    const listarUnidades = useCallback(async () => {
        const { data, error } = await ler('unidade').not('unidade', 'is', null).limit(2000);
        if (error) throw error;
        return [...new Set(data.map((r) => r.unidade))].sort((a, b) =>
            a.localeCompare(b, 'pt-BR', { numeric: true })
        );
    }, [ler]);

    /** Tela 1 — envia as fotos ao Storage e grava a advertência. */
    const registrarAdvertencia = useCallback(async (dados, arquivos) => {
        const pasta = crypto.randomUUID();
        const paths = [];

        for (let i = 0; i < arquivos.length; i++) {
            const img = await imageCompression(arquivos[i], {
                maxSizeMB: 0.6,
                maxWidthOrHeight: 1600,
                useWebWorker: true,
                fileType: 'image/jpeg',
            });
            const path = `${pasta}/evidencia-${pad2(i + 1)}.jpg`;
            const { error } = await supabase.storage
                .from(BUCKET)
                .upload(path, img, { contentType: 'image/jpeg' });
            if (error) throw error;
            paths.push(path);
        }

        const { error } = await supabase.from('advertencias').insert({
            id: dados.id,
            unidade: dados.unidade.trim(),
            data_infracao: dados.data,
            hora_infracao: dados.hora,
            infracao: dados.infracao.trim(),
            regimento_interno: dados.regimento.trim(),
            reincidente: dados.reincidente,
            levou_multa: dados.reincidente ? dados.levouMulta : null,
            obs: dados.reincidente && dados.obs ? dados.obs.trim() : null,
            evidencias: paths,
        });
        // 23505 = este id já foi gravado: a tentativa anterior deu certo, só a resposta se perdeu
        if (error && error.code !== '23505') throw error;
    }, []);

    /** Tela 2 — busca por unidade e já devolve URLs assinadas das fotos. */
    const buscarAdvertencias = useCallback(async (unidade) => {
        const termo = unidade.trim().replace(/[%_\\]/g, '\\$&');
        const { data, error } = await ler()
            .ilike('unidade', `%${termo}%`)
            .order('data_infracao', { ascending: false })
            .order('hora_infracao', { ascending: false })
            .limit(50);
        if (error) throw error;

        return Promise.all(
            data.map(async (a) => {
                const urls = await carregarFotos(a.evidencias).catch((err) => {
                    console.error('Erro ao carregar evidências:', err);
                    return [];
                });
                return { ...a, urls };
            })
        );
    }, [ler]);

    /** Edição (só ADM, conferido no banco). Devolve os campos como ficaram. */
    const editarAdvertencia = useCallback(async (id, dados) => {
        const novo = {
            unidade: dados.unidade.trim(),
            data_infracao: dados.data,
            hora_infracao: dados.hora,
            infracao: dados.infracao.trim(),
            regimento_interno: dados.regimento.trim() || null,
            reincidente: dados.reincidente,
            levou_multa: dados.levouMulta,
            obs: dados.obs || null,
        };
        const { error } = await supabase.rpc('editar_advertencia', {
            p_id: id,
            p_unidade: novo.unidade,
            p_data: novo.data_infracao,
            p_hora: novo.hora_infracao,
            p_infracao: novo.infracao,
            p_regimento: novo.regimento_interno,
            p_reincidente: novo.reincidente,
            p_levou_multa: novo.levou_multa,
            p_obs: novo.obs,
        });
        if (error) throw error;
        return novo;
    }, []);

    /** Marca ou desmarca como entregue (só ADM, conferido no banco). Devolve o que mudou. */
    const marcarEntregue = useCallback(async (id, entregue) => {
        const { data, error } = await supabase.rpc('marcar_advertencia_entregue', {
            p_id: id,
            p_entregue: entregue,
        });
        if (error) throw error;
        return { entregue_em: data };
    }, []);

    /** Exclusão com justificativa (função atômica no banco). */
    const excluirAdvertencia = useCallback(async (id, justificativa) => {
        const { error } = await supabase.rpc('excluir_advertencia', {
            p_id: String(id),
            p_justificativa: justificativa,
        });
        if (error) throw error;
    }, []);

    /** Exporta ZIP: advertencia.txt + evidências. Nome: UNIDADE-DD-MM-AAAA-HH-MM.zip */
    const exportarZip = useCallback(async (a) => {
        const evidencias = a.evidencias || [];
        const nomeDaFoto = (p) =>
            ehDeMorador(p) ? `evidencia-${pad2(p.split('/').pop())}.jpg` : p.split('/').pop();
        const [ano, mes, dia] = a.data_infracao.split('-');
        const hora = a.hora_infracao.slice(0, 5);
        const nome = [
            a.unidade.trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_'),
            `${dia}-${mes}-${ano}`,
            hora.replace(':', '-'),
        ].join('-');

        const txt = [
            `ADVERTÊNCIA — ${a.id}`,
            '='.repeat(50),
            `Unidade:            ${a.unidade}`,
            `Data da infração:   ${dia}/${mes}/${ano}`,
            `Hora da infração:   ${hora}`,
            `Regimento Interno:  ${a.regimento_interno || '—'}`,
            `Reincidente:        ${a.reincidente ? 'Sim' : 'Não'}`,
            `Levou multa:        ${textoMulta(a)}`,
            '',
            'INFRAÇÃO',
            '-'.repeat(50),
            a.infracao,
            ...(a.obs ? ['', 'OBSERVAÇÃO', '-'.repeat(50), a.obs] : []),
            '',
            `EVIDÊNCIAS (${evidencias.length})`,
            '-'.repeat(50),
            ...evidencias.map((p) => `- ${nomeDaFoto(p)}`),
        ].join('\r\n');

        const zip = new JSZip();
        zip.file('advertencia.txt', '\uFEFF' + txt); // BOM: acentos corretos no Bloco de Notas
        // A unidade que denunciou não entra no arquivo, que pode ser entregue a terceiros
        const doMorador = evidencias.length > 0 && evidencias.every(ehDeMorador);
        if (doMorador) {
            const fotos = await carregarFotos(evidencias);
            fotos.forEach((f, i) => zip.file(nomeDaFoto(evidencias[i]), f.split(',')[1], { base64: true }));
        }
        for (const p of doMorador ? [] : evidencias) {
            const { data, error } = await supabase.storage.from(BUCKET).download(p);
            if (error) throw error;
            zip.file(nomeDaFoto(p), data);
        }

        const blob = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(blob);
        const link = Object.assign(document.createElement('a'), { href: url, download: `${nome}.zip` });
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }, []);

    /** Página de Histórico — todas as advertências (mais recentes primeiro), sem fotos. */
    const listarHistorico = useCallback(async () => {
        const { data, error } = await ler()
            .order('data_infracao', { ascending: false })
            .order('hora_infracao', { ascending: false })
            .limit(1000);
        if (error) throw error;
        return data;
    }, [ler]);

    /** Endereços das fotos de uma advertência (os do bucket valem 1 h). */
    const assinarEvidencias = useCallback((paths) => carregarFotos(paths), []);

    return {
        listarUnidades,
        registrarAdvertencia,
        buscarAdvertencias,
        editarAdvertencia,
        marcarEntregue,
        excluirAdvertencia,
        exportarZip,
        listarHistorico,
        assinarEvidencias,
    };
}
