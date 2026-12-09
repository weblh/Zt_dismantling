/** 将本地选择的图片读成 data URL，便于存 localStorage（体积注意控制） */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

/**
 * 压缩后再转 data URL，避免手机原图撑爆 localStorage / biz_local 同步体。
 * 失败时回退原图 data URL。
 */
export function fileToCompressedDataUrl(
  file: File,
  maxEdge = 1280,
  quality = 0.72,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        let { width, height } = img;
        if (!width || !height) {
          void fileToDataUrl(file).then(resolve, reject);
          return;
        }
        const scale = Math.min(1, maxEdge / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          void fileToDataUrl(file).then(resolve, reject);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        void fileToDataUrl(file).then(resolve, reject);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      void fileToDataUrl(file).then(resolve, reject);
    };
    img.src = objectUrl;
  });
}

export async function filesToDataUrls(files: File[], max = 9): Promise<string[]> {
  const list = files.slice(0, max);
  const out: string[] = [];
  for (const f of list) {
    // eslint-disable-next-line no-await-in-loop
    out.push(await fileToCompressedDataUrl(f));
  }
  return out;
}
