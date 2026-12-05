import { ApiError } from '@/lib/api/errors';
import { filesApi } from '../api';
import type { FileInfo, FilePurpose } from '../types';
import { FILE_RULES, contentTypeOf } from './rules';

/* Upload, download and view: the files feature's public helpers for other features. */

/**
 * Two-phase upload: ask for a signed URL, PUT the bytes, mark complete, then poll every 2 s
 * (up to 30 s) until the type check and virus scan finish.
 */
export async function uploadFile(file: File, purpose: FilePurpose, onStatus?: (s: string) => void): Promise<FileInfo> {
  const rule = FILE_RULES[purpose];
  if (file.size > rule.maxBytes) throw new Error(`File is too large. ${rule.label}.`);

  onStatus?.('Uploading…');
  const { data: ticket } = await filesApi.startUpload({ purpose, filename: file.name, contentType: contentTypeOf(file), sizeBytes: file.size });

  const put = await fetch(ticket.uploadUrl, { method: ticket.method || 'PUT', headers: ticket.headers, body: file });
  if (!put.ok) throw new Error('Upload failed. Please try again.');

  await filesApi.complete(ticket.fileId);
  onStatus?.('Checking file…');

  for (let i = 0; i < 15; i++) {
    const { data } = await filesApi.get(ticket.fileId);
    if (data.status === 'READY') return data;
    if (data.status === 'REJECTED') {
      throw new ApiError(422, 'FILE_REJECTED', data.rejectedReason ?? 'The file was rejected.');
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new ApiError(409, 'FILE_SCAN_PENDING', 'The file is still being checked.');
}

/** The link is served as an attachment, so following it saves the file and leaves the page as it is. */
function saveFrom(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Saves the file without opening a tab. */
export async function downloadFile(fileId: string) {
  const { data } = await filesApi.downloadLink(fileId);
  saveFrom(data.url);
}

/**
 * Shows the original file in a new tab (the browser's PDF or image viewer). The tab is opened
 * before the request so popup blockers allow it. Types a browser cannot display, such as DOCX,
 * are saved instead and the empty tab is closed.
 */
export async function viewFile(fileId: string) {
  const win = window.open('', '_blank');
  try {
    const { data } = await filesApi.downloadLink(fileId, true);
    if (data.inline && win) {
      win.location.href = data.url;
      return;
    }
    win?.close();
    saveFrom(data.url);
  } catch (err) {
    win?.close();
    throw err;
  }
}
