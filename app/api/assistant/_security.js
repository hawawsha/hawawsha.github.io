import { NextResponse } from 'next/server';

export function sanitize(input, maxLen = 500) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sizeGuard(request, maxBytes = 8_000) {
  const contentLength = request.headers.get('content-length');
  if (contentLength) {
    const bytes = Number(contentLength);
    if (!Number.isNaN(bytes) && bytes > maxBytes) {
      return false;
    }
  }
  return true;
}

export function secHeaders(response) {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export function jsonWithSec(data, status = 200, extraHeaders = {}) {
  const res = NextResponse.json(data, { status });
  secHeaders(res);
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.headers.set(k, v);
  }
  return res;
}
