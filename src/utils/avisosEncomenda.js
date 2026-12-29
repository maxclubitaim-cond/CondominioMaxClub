/**
 * Pede o envio dos avisos que estão na fila. Não espera nem mostra erro: a encomenda já
 * está registrada, e o que falhar é tentado de novo depois.
 */
export function enviarAvisosDeEncomenda() {
    fetch('/api/avisar-encomendas', { method: 'POST', keepalive: true })
        .catch((erro) => console.error('Erro ao pedir o envio dos avisos:', erro));
}
