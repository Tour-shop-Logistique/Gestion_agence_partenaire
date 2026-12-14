/**
 * Réduit une photo (appareil photo du téléphone : souvent 4-8 Mo) avant envoi.
 * Redimensionne à maxSize px sur le plus grand côté et ré-encode en JPEG.
 * Renvoie le fichier d'origine si la compression échoue ou n'apporte rien.
 */
export async function compressImage(file, { maxSize = 1600, quality = 0.8 } = {}) {
    if (!(file instanceof File) || !file.type.startsWith('image/')) return file;
    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close?.();
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (!blob || blob.size >= file.size) return file;
        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
    } catch {
        return file;
    }
}
