/** 将本地选择的图片读成 data URL，便于存 localStorage（体积注意控制） */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

export async function filesToDataUrls(files: File[], max = 9): Promise<string[]> {
  const list = files.slice(0, max);
  const out: string[] = [];
  for (const f of list) {
    // eslint-disable-next-line no-await-in-loop
    out.push(await fileToDataUrl(f));
  }
  return out;
}
