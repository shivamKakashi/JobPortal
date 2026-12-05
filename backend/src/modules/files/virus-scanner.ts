import { Socket } from 'node:net';
import { env } from '../../config/env';

export const VIRUS_SCANNER = Symbol('VIRUS_SCANNER');

export type ScanResult = { status: 'CLEAN' } | { status: 'INFECTED'; signature: string };

export interface VirusScanner {
  readonly name: string;
  /** Throws when the scanner is unreachable; the caller retries later. */
  scan(bytes: Buffer): Promise<ScanResult>;
}

/** clamd INSTREAM over TCP (PRD §8.7: "queues the ClamAV scan"). */
export class ClamAvScanner implements VirusScanner {
  readonly name = 'clamav';

  scan(bytes: Buffer): Promise<ScanResult> {
    const { CLAMAV_HOST, CLAMAV_PORT } = env();
    return new Promise((resolve, reject) => {
      const socket = new Socket();
      const chunks: Buffer[] = [];
      socket.setTimeout(30_000, () => socket.destroy(new Error('clamd timed out')));
      socket.once('error', reject);
      socket.on('data', (c: Buffer) => chunks.push(c));
      socket.once('close', () => {
        const reply = Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim();
        if (/:\s*OK$/.test(reply)) return resolve({ status: 'CLEAN' });
        const found = /:\s*(.+)\s+FOUND$/.exec(reply);
        if (found) return resolve({ status: 'INFECTED', signature: found[1] });
        reject(new Error(`Unexpected clamd reply: ${reply || '(empty)'}`));
      });
      socket.connect(CLAMAV_PORT, CLAMAV_HOST, () => {
        socket.write('zINSTREAM\0');
        const CHUNK = 64 * 1024;
        for (let i = 0; i < bytes.length; i += CHUNK) {
          const part = bytes.subarray(i, i + CHUNK);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(part.length);
          socket.write(len);
          socket.write(part);
        }
        socket.end(Buffer.alloc(4));
      });
    });
  }
}

/** Development only: no malware check; files still go through the size and type checks. */
export class NoopScanner implements VirusScanner {
  readonly name = 'none';

  async scan(): Promise<ScanResult> {
    return { status: 'CLEAN' };
  }
}

export function createScanner(): VirusScanner {
  return env().VIRUS_SCANNER === 'clamav' ? new ClamAvScanner() : new NoopScanner();
}
