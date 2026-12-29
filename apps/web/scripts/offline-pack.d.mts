export function packOffline(out: string, headers?: Record<string, string>): Buffer;
export function openPack(pack: Buffer): { headers: Record<string, string>; code: Map<string, Buffer>; pages: Map<string, Buffer> };
