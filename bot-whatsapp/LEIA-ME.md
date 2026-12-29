# Avisos de advertência no bot do WhatsApp

O bot busca a fila de avisos no Supabase a cada 30 segundos e envia data, hora,
descrição, regimento interno, evidência e reincidência (só Sim ou Não) ao número ou grupo configurado. A conexão sai do Raspberry; nenhuma porta fica aberta.

Requisitos: Node 18 ou mais novo e, já rodados no banco nesta ordem,
`supabase/fase15_avisos_whatsapp.sql`, `supabase/fase16_avisos_whatsapp_grupo.sql` e
`supabase/fase24_avisos_whatsapp_regimento.sql`.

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
  obterSock: () => sock,
  enviar: async (jid, conteudo) => {
    await enviarPeloBot(jid, conteudo);
    envios.push(Date.now());
  },
});
```

## 4. Reiniciar o bot e conferir

O log deve mostrar `📣 Avisos de advertência ligados.` No app, a aba **WhatsApp** das
Advertências mostra o último contato do bot.

## Enviar para um grupo

Adicione o número do bot ao grupo no WhatsApp. Em até 5 minutos o grupo aparece na aba
**WhatsApp** do app. Se só administradores puderem escrever no grupo, o bot precisa ser um deles.

O aviso marca todos os participantes de forma oculta: cada um recebe a notificação, sem nomes no
texto. Se o bot não conseguir a lista de participantes, envia sem marcar.

O bot só envia avisos ao grupo escolhido. Ele continua ignorando as mensagens recebidas de grupos.

O módulo cria `avisos-enviados.json`, que evita repetir um aviso se a internet cair logo depois do envio.
