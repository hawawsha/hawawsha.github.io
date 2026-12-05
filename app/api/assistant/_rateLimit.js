const buckets = new Map();

export function rateLimit(request, { limit = 20, windowMs = 60_000, message = 'يرجى الانتظار قليلاً قبل إرسال رسالة أخرى' } = {}) {
  const forwardedFor = request.headers.get('x-forwarded-for') || '';
  const ip = forwardedFor.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  const now = Date.now();

  // تنظيف الإدخالات المنتهية لتفادي تراكم الذاكرة
  if (buckets.size > 5000) {
    for (const [key, entry] of buckets.entries()) {
      if (now > entry.resetAt) buckets.delete(key);
    }
  }

  const current = buckets.get(ip);
  if (!current || now > current.resetAt) {
    buckets.set(ip, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  if (current.count >= limit) {
    const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    return { allowed: false, message, retryAfterSec };
  }

  current.count += 1;
  return { allowed: true };
}
