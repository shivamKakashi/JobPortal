export type FilePurpose = 'RESUME' | 'PROFILE_PHOTO' | 'COMPANY_LOGO' | 'ALLOWLIST_CSV';

export interface FileInfo {
  fileId: string;
  purpose: FilePurpose;
  filename: string;
  contentType: string;
  sizeBytes: number;
  status: 'AWAITING_UPLOAD' | 'PENDING' | 'READY' | 'REJECTED';
  virusScanStatus: 'PENDING' | 'CLEAN' | 'INFECTED' | 'ERROR';
  rejectedReason: string | null;
  createdAt: string;
}

export interface UploadTicket {
  fileId: string;
  uploadUrl: string;
  method: string;
  headers: Record<string, string>;
}

/** A signed download URL. It expires after a few minutes, so it is fetched on demand. */
export interface SignedLink {
  url: string;
  inline: boolean;
}
