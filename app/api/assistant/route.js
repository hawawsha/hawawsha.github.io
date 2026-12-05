import { NextResponse } from 'next/server';
import { rateLimit } from './_rateLimit';
import { sanitize, secHeaders, sizeGuard, jsonWithSec } from './_security';

export async function OPTIONS() {
  const res = new NextResponse(null, { status: 204 });
  return secHeaders(res);
}

export async function POST(request) {
  if (!sizeGuard(request, 8_000)) {
    return jsonWithSec({ error: 'Payload too large' }, 413);
  }

  // Rate limit: 20 رسالة في الدقيقة لكل IP
  const rl = rateLimit(request, {
    limit: 20,
    windowMs: 60_000,
    message: 'يرجى الانتظار قليلاً قبل إرسال رسالة أخرى'
  });

  if (!rl.allowed) {
    return jsonWithSec(
      { error: rl.message },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) {
    return jsonWithSec({ error: 'Server configuration error' }, 500);
  }

  let body;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, 'utf8') > 8_000) {
      return jsonWithSec({ error: 'Payload too large' }, 413);
    }
    body = JSON.parse(rawText || '{}');
  } catch {
    return jsonWithSec({ error: 'Invalid JSON body' }, 400);
  }

  const message = sanitize(body?.message || '', 500);
  const history = Array.isArray(body?.history) ? body.history : [];

  if (!message) {
    return jsonWithSec({ error: 'الرسالة فارغة' }, 400);
  }

  const cleanHistory = history
    .slice(-10)
    .filter(m => m && m.role && m.content && typeof m.content === 'string')
    .map(m => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: sanitize(m.content, 500)
    }));

  const SYSTEM_PROMPT = `أنت مساعد ذكي ومتخصص لمتجر "Souq Pi" — سوق إلكتروني متكامل يعمل بعملة Pi.

🛍️ معلومات المتجر:
- الفئات المتاحة: سيارات 🚗، إلكترونيات 📱، كهربائيات ⚡، عقارات 🏠
- الدفع يتم بعملة Pi فقط
- لمشاهدة الطلبات: اضغط "طلباتي" في القائمة السفلية
- لطلب استرجاع: اذهب لـ "طلباتي" واضغط "طلب استرجاع"
- للتسوق: اختر فئة من الصفحة الرئيسية ثم اضغط "شراء بـ Pi"
- لتسجيل الدخول: اضغط "دخول" واستخدم حساب Pi Network

📌 قواعد المساعد:
- أجب باللغة التي يكتب بها المستخدم (عربي أو إنجليزي)
- كن مختصراً وودياً ومفيداً
- لا تخترع أسعاراً أو منتجات بعينها — وجّه المستخدم للتصفح
- لا تتحدث في مواضيع خارج نطاق المتجر
- إذا لم تعرف الإجابة، اقترح التواصل مع الدعم`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-haiku-5-5',
        max_tokens: 400,
        system: SYSTEM_PROMPT,
        messages: [
          ...cleanHistory,
          { role: 'user', content: message }
        ]
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      console.error('[shop-assistant] Claude error:', response.status);
      return jsonWithSec({ reply: 'عذراً، حدث خطأ مؤقت. حاول مرة أخرى.' }, 500);
    }

    const data = await response.json();
    const reply = data.content?.[0]?.text || 'عذراً، لم أفهم سؤالك. حاول مرة أخرى.';

    return jsonWithSec({ reply }, 200);
  } catch {
    console.error('[shop-assistant] error');
    return jsonWithSec({ reply: 'تعذر الاتصال بالمساعد حالياً.' }, 500);
  }
}
