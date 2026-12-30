import imageCompression from 'browser-image-compression';

/** Reduz a foto e devolve no formato gravado no banco, que aceita até 700 mil caracteres. */
export async function fotoParaBanco(arquivo) {
    const menor = await imageCompression(arquivo, {
        maxSizeMB: 0.15,
        maxWidthOrHeight: 1200,
        useWebWorker: true,
        fileType: 'image/jpeg',
    });
    const url = await imageCompression.getDataUrlFromFile(menor);
    if (!url.startsWith('data:image/jpeg;base64,') || url.length > 700000) {
        throw new Error('Foto não reduzida');
    }
    return url;
}
