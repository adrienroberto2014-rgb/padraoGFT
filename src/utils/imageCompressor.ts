/**
 * Compresses an image file before upload using HTML5 Canvas.
 * Keeps aspect ratio, scales to max dimension (default 1600px), and encodes as JPEG with quality 0.82.
 */
export const compressImage = (file: File, maxDim: number = 1600, quality: number = 0.82): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error("Arquivo selecionado não é uma imagem válida."));
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };
      img.onerror = () => reject(new Error("Erro ao carregar imagem para compressão."));
      img.src = result;
    };
    reader.onerror = () => reject(new Error("Erro ao ler arquivo da imagem."));
    reader.readAsDataURL(file);
  });
};
