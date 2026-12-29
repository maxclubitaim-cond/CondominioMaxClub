# Avisos de advertência no bot do WhatsApp

O bot busca a fila de avisos no Supabase a cada 30 segundos e envia data, hora e
descrição ao número cadastrado no app. A conexão sai do Raspberry; nenhuma porta fica aberta.

Requisitos: Node 18 ou mais novo e `supabase/fase15_avisos_whatsapp.sql` já rodado no banco.

## 1. Copiar o módulo

Coloque `avisos-advertencias.js` na mesma pasta do arquivo principal do bot.

## 2. Criar o `avisos.env` nessa mesma pasta

```
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_ANON_KEY=a mesma chave "anon" usada pelo app
AVISOS_TOKEN=o token gerado no banco
```

O token vem desta consulta, rodada no SQL Editor do Supabase:

```sql
SELECT public.whatsapp_gerar_token();
```

Ele aparece uma única vez. Rodar de novo cria outro token e cancela o anterior.
Proteja o arquivo com `chmod 600 avisos.env` e nunca o coloque no GitHub.
Não use a chave `service_role`: o bot não precisa dela.

## 3. Ligar no arquivo principal do bot

Junto dos outros `import`, no topo:

```js
import { iniciarAvisosAdvertencia } from "./avisos-advertencias.js";
```

No fim do arquivo, logo **antes** de `iniciar().catch(...)`. Não coloque dentro da função
`iniciar()`, porque ela roda de novo a cada reconexão:

```js
iniciarAvisosAdvertencia({
  estaPronto: () => BOT_PRONTO,
  resolverNumero: async (numero) => (await sock.onWhatsApp(numero))?.[0],
  enviar: async (jid, texto) => {
    await enviarPeloBot(jid, { text: texto });
    envios.push(Date.now());
  },
});
```

## 4. Reiniciar o bot e conferir

O log deve mostrar `📣 Avisos de advertência ligados.` No app, a aba **WhatsApp** das
Advertências mostra o último contato do bot.

O módulo cria `avisos-enviados.json`, que evita repetir um aviso se a internet cair logo depois do envio.
