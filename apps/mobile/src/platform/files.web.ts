/** Browser counterparts of files.ts. */
import * as DocumentPicker from 'expo-document-picker';
import type { PickedFile } from './files';

export async function pickFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', base64: false });
  const file = result.canceled ? null : result.assets[0]?.file;
  return file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null;
}

export async function shareFile(name: string, contents: string, mimeType: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([contents], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
