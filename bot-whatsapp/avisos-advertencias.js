// Avisos de advertência: busca a fila no Supabase e envia pelo WhatsApp do bot.
// Instalação: ver LEIA-ME.md nesta pasta. Não precisa instalar nenhum pacote.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ARQUIVO_CONFIG = path.join(__dirname, "avisos.env");
const ARQUIVO_ENVIADOS = path.join(__dirname, "avisos-enviados.json");

const INTERVALO_MS = 30 * 1000;
const LIMITE_MS = 60 * 1000;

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

const montarTexto = (a) =>
  [
    "⚠️ *Nova advertência registrada*",
    "",
    `📅 *Data:* ${a.data}`,
    `🕒 *Hora:* ${a.hora}`,
    "",
    "📝 *Descrição da infração:*",
    a.infracao,
  ].join("\n");

// estaPronto()            → true quando o WhatsApp está conectado
// resolverNumero(numero)  → resultado de sock.onWhatsApp para esse número
// enviar(jid, texto)      → envia a mensagem
export function iniciarAvisosAdvertencia({ estaPronto, resolverNumero, enviar }) {
  const cfg = lerConfig();

  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY || !cfg.AVISOS_TOKEN) {
    console.warn("⚠️ Avisos de advertência desligados: preencha o arquivo avisos.env.");
    return;
  }

  const enviados = lerEnviados();
  let erroAnterior = "";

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

  async function tratar(aviso) {
    if (enviados.has(aviso.id)) return confirmar(aviso.id);

    try {
      const info = await comLimite(resolverNumero(aviso.numero));
      if (!info?.exists) throw new Error("Número não encontrado no WhatsApp");

      await comLimite(enviar(info.jid, montarTexto(aviso)));
    } catch (err) {
      console.error("❌ Aviso de advertência não enviado:", err.message);
      await chamar("whatsapp_concluir_aviso", { p_id: aviso.id, p_erro: err.message || "Erro desconhecido" });
      return;
    }

    enviados.add(aviso.id);
    gravarEnviados(enviados);

    console.log("✅ Aviso de advertência enviado");

    await confirmar(aviso.id);
  }

  async function ciclo() {
    if (!estaPronto()) return;

    for (const id of [...enviados]) await confirmar(id);

    for (const aviso of await chamar("whatsapp_pegar_avisos", {})) {
      // Se o WhatsApp caiu no meio do lote, o resto volta à fila sozinho em 5 minutos.
      if (!estaPronto()) return;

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
