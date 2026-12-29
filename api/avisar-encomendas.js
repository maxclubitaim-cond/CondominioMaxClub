// Envia por e-mail os avisos de encomenda que estão na fila do banco.
// A tela chama ao registrar uma encomenda, e a Vercel chama uma vez por dia para o que
// tiver ficado para trás. Não recebe nem devolve dados: só esvazia a fila.
//
// Variáveis na Vercel: AVISOS_EMAIL_USUARIO, AVISOS_EMAIL_SENHA (no Gmail, a senha de
// app) e AVISOS_EMAIL_SEGREDO. Para outro provedor, também AVISOS_EMAIL_SERVIDOR.
import nodemailer from 'nodemailer';

export const config = { maxDuration: 60 };

const {
    AVISOS_EMAIL_USUARIO: USUARIO,
    AVISOS_EMAIL_SENHA: SENHA,
    AVISOS_EMAIL_SEGREDO: SEGREDO,
    AVISOS_EMAIL_SERVIDOR: SERVIDOR = 'smtp.gmail.com',
    VITE_SUPABASE_URL: SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: SUPABASE_KEY,
    VERCEL_PROJECT_PRODUCTION_URL: SITE,
} = process.env;

async function banco(funcao, parametros) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${funcao}`, {
        method: 'POST',
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_segredo: SEGREDO, ...parametros }),
    });
    if (!r.ok) throw new Error(`${funcao}: ${r.status} ${await r.text()}`);
    const texto = await r.text();
    return texto ? JSON.parse(texto) : null;
}

export function montarEmail(a) {
    const linhas = ['Olá!', '', `Chegou uma encomenda para a unidade ${a.unidade}.`, ''];
    if (a.recebida_por_unidade) {
        linhas.push(
            `Recebido por: unidade ${a.recebida_por_unidade}`,
            a.observacao ? `Observação: ${a.observacao}` : 'Está no guarda-volume',
        );
    } else {
        linhas.push('Recebido por: portaria', `Descrição: ${a.descricao}`);
    }
    linhas.push(`Registrada em: ${a.data} às ${a.hora}`, '');
    if (a.tem_foto) linhas.push('A foto está no Portal do Morador.');
    linhas.push('Depois de retirar, confirme no Portal do Morador, em Encomendas.');
    if (SITE) linhas.push(`https://${SITE}/morador/login`);
    linhas.push('', 'MaxClub Itaim', 'Este é um aviso automático.');
    return { subject: `Chegou uma encomenda para a unidade ${a.unidade}`, text: linhas.join('\n') };
}

export default async function handler(req, res) {
    if (!['GET', 'POST'].includes(req.method)) return res.status(405).end();
    if (!USUARIO || !SENHA || !SEGREDO || !SUPABASE_URL || !SUPABASE_KEY) {
        console.error('Avisos por e-mail: faltam variáveis na Vercel.');
        return res.status(503).end();
    }

    let correio;
    try {
        const avisos = await banco('avisos_email_pegar');
        if (avisos.length) {
            correio = nodemailer.createTransport({
                host: SERVIDOR,
                port: 465,
                secure: true,
                auth: { user: USUARIO, pass: SENHA },
                pool: true,
                maxConnections: 3,
                connectionTimeout: 10000,
                greetingTimeout: 10000,
                socketTimeout: 15000,
            });
            await Promise.all(avisos.map(async (a) => {
                let erro = null;
                try {
                    await correio.sendMail({ from: { name: 'MaxClub Itaim', address: USUARIO }, to: a.email, ...montarEmail(a) });
                } catch (e) {
                    erro = e.message || 'falha no envio';
                    console.error('Aviso não enviado:', a.id, e.code, e.responseCode);
                }
                await banco('avisos_email_concluir', { p_id: a.id, p_erro: erro });
            }));
        }
        return res.status(204).end();
    } catch (e) {
        console.error('Avisos por e-mail:', e.message);
        return res.status(500).end();
    } finally {
        correio?.close();
    }
}
