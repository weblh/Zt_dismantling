import { Upload } from 'antd';
import type { UploadFile } from 'antd';
import { uploadBizImages } from '@/api/files';
import { cosUrl } from '@/config/api';
import { fileToCompressedDataUrl } from '@/utils/fileDataUrl';

/** 可持久化的图片地址（云 URL / 本机 /images / 历史 dataURL） */
export function isPersistableImageUrl(url: string) {
  return /^(data:|https?:)/i.test(url) || url.startsWith('/images/');
}

/** 展示用：相对 /images 走站点根路径，COS 相对路径拼 COS 域名 */
export function resolvePersistableImageUrl(url: string): string {
  return cosUrl(url) || url;
}

/** UploadFile 列表按 uid 去重，避免移动端 onChange 重复追加 */
export function dedupeUploadFileList(list: UploadFile[]): UploadFile[] {
  const seen = new Set<string>();
  const out: UploadFile[] = [];
  for (const f of list) {
    const key =
      f.uid ||
      `${f.name || ''}-${(f.originFileObj as File | undefined)?.size ?? ''}-${(f.originFileObj as File | undefined)?.lastModified ?? ''}-${f.url || f.thumbUrl || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

/** 已存 URL → 受控 UploadFile（仅设 url，避免 url+thumbUrl 重复语义） */
export function urlsToUploadFileList(urls: string[], prefix: string): UploadFile[] {
  return (urls || [])
    .filter((u) => isPersistableImageUrl(u))
    .filter((u, i, arr) => arr.indexOf(u) === i)
    .map((url, i) => ({
      uid: `${prefix}-${i}`,
      name: `图片${i + 1}`,
      status: 'done' as const,
      url: resolvePersistableImageUrl(url),
    }));
}

/**
 * dataURL → File，便于压缩后上传云端。
 */
async function dataUrlToFile(dataUrl: string, filename: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const type = blob.type || 'image/jpeg';
  const name = filename.replace(/\.\w+$/, '') + (type.includes('png') ? '.png' : '.jpg');
  return new File([blob], name, { type });
}

/**
 * 从受控 fileList 收集可保存的图片 URL。
 * 有 originFileObj：先压缩再上传服务器 /images 目录，只存返回的 URL；已有持久 URL 的保留。
 */
export async function collectUploadImages(fileList: UploadFile[], max = 9): Promise<string[]> {
  const kept: string[] = [];
  const fresh: File[] = [];
  for (const f of fileList) {
    const file = f.originFileObj as File | undefined;
    if (file) {
      fresh.push(file);
      continue;
    }
    const url = String(f.url || '').trim();
    if (!url || /^blob:/i.test(url)) continue;
    // 历史 base64：转成文件再上传，避免继续写入 JSON
    if (/^data:/i.test(url)) {
      try {
        fresh.push(await dataUrlToFile(url, f.name || `legacy-${kept.length}.jpg`));
      } catch {
        // 无法解析则丢弃
      }
      continue;
    }
    if (isPersistableImageUrl(url)) {
      // 预览可能已被 resolve 成绝对地址，入库尽量保留相对 /images 或 https
      kept.push(url);
    }
  }
  const uniqueKept = [...new Set(kept)].slice(0, max);
  if (!fresh.length) return uniqueKept;
  const remain = Math.max(0, max - uniqueKept.length);
  if (!remain) return uniqueKept;

  const toUpload: File[] = [];
  for (let i = 0; i < Math.min(fresh.length, remain); i += 1) {
    const raw = fresh[i];
    try {
      const compressed = await fileToCompressedDataUrl(raw);
      toUpload.push(await dataUrlToFile(compressed, raw.name || `image-${i}.jpg`));
    } catch {
      toUpload.push(raw);
    }
  }
  const uploaded = await uploadBizImages(toUpload);
  return [...uniqueKept, ...uploaded].slice(0, max);
}

type FileListSetter = (updater: (prev: UploadFile[]) => UploadFile[]) => void;

/**
 * 手动接管选图：阻止 Upload 自动入列表，自行追加并去重。
 * 用法：beforeUpload={makeH5BeforeUpload(setFileList, 9)}
 * 注意：不要再用 onChange 整表覆盖，删除请用 onRemove / handleH5UploadRemove。
 */
export function makeH5BeforeUpload(setFileList: FileListSetter, max = 9) {
  return (file: File) => {
    const preview = URL.createObjectURL(file);
    const item: UploadFile = {
      uid: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      name: file.name || '图片',
      status: 'done',
      originFileObj: file as UploadFile['originFileObj'],
      // 仅作预览；保存时走 originFileObj 上传云端，忽略 blob
      thumbUrl: preview,
    };
    setFileList((prev) => dedupeUploadFileList([...prev, item]).slice(0, max));
    return Upload.LIST_IGNORE;
  };
}

/** 删除缩略图 */
export function handleH5UploadRemove(file: UploadFile, setFileList: FileListSetter) {
  const preview = file.thumbUrl || file.url;
  if (preview && preview.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(preview);
    } catch {
      //
    }
  }
  setFileList((prev) => prev.filter((f) => f.uid !== file.uid));
  return true;
}
