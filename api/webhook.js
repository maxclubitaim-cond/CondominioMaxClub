const TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_ID = process.env.PHONE_NUMBER_ID;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;

const MENU =
  "Olá! 👋 Escolha uma opção:\n\n" +
  "1 - Saber preço\n" +
  "2 - Saber tamanho\n" +
  "3 - Falar com atendente";

const RESPOSTAS = {
  "1": "💰 Nosso produto custa R$ 99,90.\n\nDigite *0* para voltar ao menu.",
  "2": "📏 Temos os tamanhos P, M e G.\n\nDigite *0* para voltar ao menu.",
  "3": "👩‍💼 Certo! Um atendente vai falar com você em breve.",
};

async function enviar(para, texto) {
  await fetch(`https://graph.facebook.com/v21.0/${PHONE_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: para,
      type: "text",
      text: { body: texto },
    }),
  });
}

export default async function handler(req, res) {
  // Verificação do webhook (a Meta chama uma vez)
  if (req.method === "GET") {
    if (
      req.query["hub.mode"] === "subscribe" &&
      req.query["hub.verify_token"] === VERIFY_TOKEN
    ) {
      return res.status(200).send(req.query["hub.challenge"]);
    }
    return res.status(403).end();
  }

  // Mensagens recebidas
  if (req.method === "POST") {
    const msg = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];

    if (msg && msg.type === "text") {
      const texto = msg.text.body.trim();
      await enviar(msg.from, RESPOSTAS[texto] || MENU);
    }
    return res.status(200).end();
  }

  res.status(405).end();
}
