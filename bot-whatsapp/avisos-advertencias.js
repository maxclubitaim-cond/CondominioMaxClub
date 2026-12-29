// Avisos de advertência: busca a fila no Supabase e envia pelo WhatsApp do bot.
// Instalação: ver LEIA-ME.md nesta pasta. Não precisa instalar nenhum pacote.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ARQUIVO_CONFIG = path.join(__dirname, "avisos.env");
const ARQUIVO_ENVIADOS = path.join(__dirname, "avisos-enviados.json");

const INTERVALO_MS = 30 * 1000;
const GRUPOS_MS = 5 * 60 * 1000;
const LIMITE_MS = 60 * 1000;
const LOTE_MS = 3 * 60 * 1000; // menor que os 5 minutos de reserva no banco

const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function lerConfig() {
  const cfg = {};

  try {
    for (const linha of fs.readFileSync(ARQUIVO_CONFIG, "utf8").split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (m) cfg[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  } catch {
    // sem o arquivo, os avisos ficam desligados
  }

  return cfg;
}

// Avisos já enviados cuja confirmação ainda não chegou ao banco.
// Fica em disco para não repetir a mensagem se a internet ou o bot cair nessa hora.
function lerEnviados() {
  try {
    return new Set(JSON.parse(fs.readFileSync(ARQUIVO_ENVIADOS, "utf8")));
  } catch {
    return new Set();
  }
}

function gravarEnviados(enviados) {
  fs.writeFileSync(ARQUIVO_ENVIADOS + ".tmp", JSON.stringify([...enviados]));
  fs.renameSync(ARQUIVO_ENVIADOS + ".tmp", ARQUIVO_ENVIADOS);
}

function comLimite(promessa) {
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error("O WhatsApp demorou para responder")), LIMITE_MS);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

const simOuNao = (valor) => (valor ? "Sim" : "Não");

const montarTexto = (a) =>
  [
    "🤖 _Mensagem automática_",
    "Conselho, temos uma advertência para deliberar.",
    "",
    "⚠️ *Nova advertência registrada*",
    "",
    `📅 *Data:* ${a.data}`,
    `🕒 *Hora:* ${a.hora}`,
    "",
    "📝 *Descrição da infração:*",
    a.infracao,
    "",
    `📷 *Evidência:* ${simOuNao(a.evidencia)}`,
    `🔁 *Reincidente:* ${simOuNao(a.reincidente)}`,
  ].join("\n");

const usuario = (jid) => (jid || "").split("@")[0].split(":")[0];

// Em grupos onde só administradores escrevem, o bot precisa ser um deles.
function semPermissao(grupo, eu) {
  if (!grupo.announce) return false;

  const meus = [eu?.id, eu?.lid].map(usuario).filter(Boolean);
  const participante = (grupo.participants || []).find((p) =>
    [p.id, p.lid, p.phoneNumber].some((x) => x && meus.includes(usuario(x)))
  );

  return Boolean(participante && !participante.admin);
}

// Devolve o endereço de envio e quem marcar, ou lança um erro que aparece no app.
// Em grupo, todos são marcados de forma oculta: recebem a notificação, sem nomes no texto.
async function resolverDestino(sock, aviso) {
  if (aviso.tipo === "grupo") {
    let grupo;

    try {
      grupo = await sock.groupMetadata(aviso.destino);
    } catch (err) {
      // Sem a lista de participantes, tenta enviar mesmo assim, sem marcar ninguém.
      console.warn("⚠️ Participantes do grupo não encontrados:", err.message);
      return { jid: aviso.destino, marcar: [] };
    }

    if (semPermissao(grupo, sock.user)) {
      throw new Error("Só administradores escrevem neste grupo, e o bot não é administrador");
    }

    return { jid: aviso.destino, marcar: (grupo.participants || []).map((p) => p.id) };
  }

  const info = (await sock.onWhatsApp(aviso.destino))?.[0];

  if (!info?.exists) throw new Error("Número não encontrado no WhatsApp");

  return { jid: info.jid, marcar: [] };
}

// estaPronto()           → true quando o WhatsApp está conectado
// obterSock()            → a conexão atual do Baileys (muda a cada reconexão)
// enviar(jid, conteudo)  → envia a mensagem (conteudo no formato do Baileys)
export function iniciarAvisosAdvertencia({ estaPronto, obterSock, enviar }) {
  const cfg = lerConfig();

  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY || !cfg.AVISOS_TOKEN) {
    console.warn("⚠️ Avisos de advertência desligados: preencha o arquivo avisos.env.");
    return;
  }

  const enviados = lerEnviados();
  const emEnvio = new Set(); // envios que ainda não terminaram, para não começar outro igual
  let erroAnterior = "";
  let ultimosGrupos = 0;

  async function chamar(funcao, corpo) {
    const url = `${cfg.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/${funcao}`;

    const resposta = await fetch(url, {
      method: "POST",
      headers: { apikey: cfg.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: cfg.AVISOS_TOKEN, ...corpo }),
      signal: AbortSignal.timeout(20 * 1000),
    });

    const texto = await resposta.text();

    if (!resposta.ok) throw new Error(`Supabase ${resposta.status}: ${texto.slice(0, 200)}`);

    return texto ? JSON.parse(texto) : null;
  }

  async function confirmar(id) {
    await chamar("whatsapp_concluir_aviso", { p_id: id });
    enviados.delete(id);
    gravarEnviados(enviados);
  }

  // Anota em disco assim que o envio termina, mesmo que ele passe do limite de tempo.
  // Enquanto não termina, o aviso não é enviado de novo.
  async function enviarUmaVez(id, jid, conteudo) {
    emEnvio.add(id);

    try {
      await enviar(jid, conteudo);
      enviados.add(id);
      gravarEnviados(enviados);
      console.log("✅ Aviso de advertência enviado");
    } finally {
      emEnvio.delete(id);
    }
  }

  async function tratar(aviso) {
    if (enviados.has(aviso.id)) return confirmar(aviso.id);
    if (emEnvio.has(aviso.id)) return;

    try {
      const { jid, marcar } = await comLimite(resolverDestino(obterSock(), aviso));

      try {
        await comLimite(enviarUmaVez(aviso.id, jid, { text: montarTexto(aviso), mentions: marcar }));
      } catch (err) {
        if (aviso.tipo !== "grupo") throw err;
        throw new Error(`Falha ao enviar ao grupo. Confira se o bot participa dele (${err.message})`);
      }
    } catch (err) {
      console.error("❌ Aviso de advertência não enviado:", err.message);
      await chamar("whatsapp_concluir_aviso", { p_id: aviso.id, p_erro: err.message || "Erro desconhecido" });
      return;
    }

    await confirmar(aviso.id);
  }

  // Informa ao app de quais grupos o bot participa, para o gestor escolher na tela.
  // Uma falha aqui não atrapalha o envio dos avisos.
  async function informarGrupos() {
    if (Date.now() - ultimosGrupos < GRUPOS_MS) return;
    ultimosGrupos = Date.now();

    try {
      const todos = Object.values(await comLimite(obterSock().groupFetchAllParticipating()));

      await chamar("whatsapp_informar_grupos", {
        p_grupos: todos
          .filter((g) => !g.isCommunity) // a comunidade em si não recebe mensagens
          .map((g) => ({
            id: g.id,
            nome: g.subject || "",
            participantes: g.participants?.length || g.size || null,
          })),
      });
    } catch (err) {
      console.error("❌ Lista de grupos não atualizada:", err.message);
    }
  }

  async function ciclo() {
    if (!estaPronto()) return;

    await informarGrupos();

    for (const id of [...enviados]) await confirmar(id);

    const inicio = Date.now();

    for (const aviso of await chamar("whatsapp_pegar_avisos", {})) {
      // Se o WhatsApp caiu ou o lote demorou, o resto volta à fila sozinho em 5 minutos.
      if (!estaPronto() || Date.now() - inicio > LOTE_MS) return;

      await tratar(aviso);
      await espera(2000);
    }
  }

  (async () => {
    for (;;) {
      try {
        await ciclo();
        erroAnterior = "";
      } catch (err) {
        // Sem internet, o mesmo erro se repete a cada 30 s: mostra só a primeira vez.
        if (err.message !== erroAnterior) console.error("❌ Avisos de advertência:", err.message);
        erroAnterior = err.message;
      }

      await espera(INTERVALO_MS);
    }
  })();

  console.log("📣 Avisos de advertência ligados.");
}
