/** Numbers with a check built in, so a wrong letter or digit shows without asking anyone. */
const B36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** GSTIN: state, PAN, a number, Z and a check letter. */
export function gstinOk(s: string): boolean {
  if (!/^(?:0[1-9]|[12]\d|3[0-8]|97|99)[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(s[i]!) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36] === s[14];
}
export const panOk = (s: string): boolean => /^[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]$/.test(s);
export const ifscOk = (s: string): boolean => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(s);

const D = ["0123456789", "1234067895", "2340178956", "3401289567", "4012395678", "5987604321", "6598710432", "7659821043", "8765932104", "9876543210"];
const P = ["0123456789", "1576283094", "5803796142", "8916043527", "9453126870", "4286573901", "2793806415", "7046913258"];
/** Aadhaar's last digit checks the other eleven (Verhoeff). */
export function aadhaarOk(s: string): boolean {
  const n = s.replace(/\s/g, "");
  if (!/^[2-9]\d{11}$/.test(n)) return false;
  let c = 0;
  [...n].reverse().forEach((d, i) => (c = Number(D[c]![Number(P[i % 8]![Number(d)])])));
  return c === 0;
}
