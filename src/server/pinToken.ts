import crypto from 'node:crypto';

const PIN_SIGNING_SECRET = process.env.PIN_TOKEN_SECRET || crypto.randomBytes(32).toString('hex');

export function hmacPinSign(payload: string): string {
  return crypto.createHmac('sha256', PIN_SIGNING_SECRET).update(payload).digest('hex');
}

export function createPinAssertion(uid: string): string {
  const exp = Date.now() + 5 * 60 * 1000;
  const nonce = crypto.randomBytes(8).toString('hex');
  const data = `${uid}.${exp}.${nonce}`;
  return `${data}.${hmacPinSign(data)}`;
}

export function verifyPinAssertion(token: string, uid: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [tokenUid, expStr, nonce, sig] = parts;
  if (tokenUid !== uid) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = hmacPinSign(`${tokenUid}.${expStr}.${nonce}`);
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
