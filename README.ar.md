<div dir="rtl">

# next-fetch-inspector

**Network tab لكل `fetch()` بيحصل على السيرفر في Next.js.**

الـ DevTools بتاعة المتصفح بتشوف بس الـ requests اللي المتصفح نفسه بيعملها. أي `fetch()` جوه Server Component أو Route Handler أو Server Action بيتنفذ في Node.js، فمش هتلاقيه هناك. والـ `logging.fetches` اللي جاية مع Next.js بتطبع الـ URL وحالة الكاش بس، من غير headers ولا body ولا response، ومن غير طريقة تعيد بيها الـ request.

الباكدج دي بتسجل كل request بيتعمل من السيرفر وبتديك:

- **Log في الترمينال**: الـ method والـ URL والـ status والوقت، والملف والسطر اللي عمل الـ request، والـ headers والـ body للطلب والرد، وأمر **cURL** جاهز تنسخه وتشغله.
- **Dashboard** على `/fetch-inspector`: شبه الـ Network tab، فيه فلترة وعرض للطلب والرد، ونسخ كـ cURL أو كـ `fetch()`، و**Export HAR** تقدر تسحبه جوه Chrome DevTools.
- **بتفهم كاش Next.js**: بتقولك لو الرد جه من الكاش و**مفيش request راح للشبكة أصلاً**.
- **تنبيهات للأخطاء المشهورة**:
  - بتبعت JSON من غير `Content-Type: application/json`، فالـ fetch بيبعته `text/plain`
  - `fetch('/api/users')` بـ URL نسبي على السيرفر
  - طلبت JSON ورجعلك HTML
  - مشاكل الاتصال والـ DNS والشهادات والـ timeout
- **آمنة**:
  - شغالة في الـ development بس، والـ dashboard بيرجع 404 في الـ production.
  - الـ dashboard مقفول بـ token بيظهر في الترمينال بس.
  - الأسرار بتتخبى في الـ headers والـ URLs والـ body، سواء في الطلب أو الرد، زي `password` و`access_token` و`client_secret`.
  - الترمينال محمي من escape sequences ممكن تيجي من API مش مضمون.

## التركيب

```bash
npm i -D next-fetch-inspector
```

**1. في `instrumentation.ts`** (في روت المشروع، أو جوه `src/`):

```ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    await import('next-fetch-inspector/register')
  }
}
```

**2. (اختياري) الـ Dashboard:**

```ts
// app/fetch-inspector/route.ts
export { GET, POST } from 'next-fetch-inspector/route'
export const dynamic = 'force-dynamic'
```

أول ما `next dev` يشتغل، هيطبعلك في الترمينال لينك فيه token، كده:

```
▸ next-fetch-inspector dashboard: http://localhost:3000/fetch-inspector?token=…
```

افتحه مرة واحدة، وبعد كده `/fetch-inspector` هيفتح عادي. الـ token ده موجود عشان `next dev` بيبقى مفتوح لكل الشبكة، فمن غيره أي حد معاك على نفس الـ Wi‑Fi يقدر يشوف الـ requests بتاعتك. التفاصيل في [SECURITY.md](./SECURITY.md).

> متسميش الفولدر بحاجة بتبدأ بـ `_`، لأن Next.js بيعتبره private ومش هيعمله route.

## الإعدادات

بدل الـ import العادي، استخدم `install()`:

```ts
const { install } = await import('next-fetch-inspector')
install({ log: 'summary', ignore: ['/health'], redactBodyKeys: ['iban'] })
```

أو من غير ما تلمس الكود: `NEXT_FETCH_INSPECTOR_LOG=summary` أو `NEXT_FETCH_INSPECTOR=off`.

باقي التفاصيل في [README.md](./README.md).

</div>
