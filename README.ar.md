<div dir="rtl">

# next-fetch-inspector: الـ Network tab بتاع السيرفر في Next.js

**next-fetch-inspector باكدج للـ development بس، بتوريك كل `fetch()` بيعملها السيرفر في مشروع Next.js، بالطلب والرد وأمر cURL جاهز.** ده بيشمل الـ Server Components والـ Route Handlers والـ Server Actions، ودول كلهم مبيظهروش في الـ Network tab بتاع المتصفح.

بتلاقي كل ده في الترمينال وفي dashboard على جهازك. انسخ الـ request كـ cURL وابعته للـ backend dev، وهو يعيد المشكلة عنده في ثانية.

> [!IMPORTANT]
> **بتشتغل مع `fetch()` بس.** بتسجل الطلبات اللي بتتعمل بـ `fetch` (والمكتبات المبنية عليها زي `ky` و`ofetch`). الطلبات اللي بتتعمل بـ **axios** أو `got` أو `node-fetch` أو `http`/`https` بتاعة Node مش هتظهر.

![Dashboard](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-warning.png)

**جربها في دقيقة:** [الـ Playground](https://github.com/AhmedNnasser11/next-fetch-inspector-playground). مشروع Next.js 16 جاهز، فيه API وهمي و21 زرار GET / POST / PUT / PATCH / DELETE، منهم حالات نجاح وحالات خطأ.

## المشكلة

الـ `fetch()` اللي في الـ Server Component بيتنفذ في Node.js مش في المتصفح، فالـ DevTools مبيشوفوش. والـ `logging.fetches` اللي جاية مع Next.js بتطبع الـ URL بس.

## المميزات

- كل request على السيرفر بالـ headers والـ body، للطلب والرد.
- **الملف والسطر** اللي عمل الـ request، زي `app/page.tsx:9:23`.
- **Copy cURL** بالـ tokens الحقيقية، عشان الـ request يتعاد زي ما هو بالظبط.
- **Copy redacted** نسخة متخبية تحطها في أي مكان عام.
- بتقولك لو الرد جه من **كاش Next.js**.
- تنبيهات للأخطاء المشهورة: نسيان الـ Content-Type، والـ URL النسبي، والـ HTML بدل JSON، و`patch` الـ lowercase، والـ ECONNREFUSED، والـ timeout.
- Dashboard فيه فلترة وPause/Resume وHide secrets وdark mode، وتصدير HAR بطريقتين: متخبي أو بالقيم الحقيقية.
- شغالة في الـ dev بس، والـ dashboard بيرجع 404 في الـ production دايماً.
- من غير أي dependencies.

## التشغيل السريع

هتتعامل مع **3 ملفات بس**:

![مكان كل ملف في المشروع](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/setup.png)

</div>

```text
your-next-app/
├── app/
│   └── fetch-inspector/
│       └── route.ts          ← ② جديد: الـ dashboard
├── instrumentation.ts        ← ① جديد: بيشغّل الأداة
└── next.config.ts            ← ③ تعديل: يخفي requests الـ dashboard من الترمينال
```

<div dir="rtl">

> **لو مشروعك فيه فولدر `src/`:** الملفات هتبقى `src/instrumentation.ts` و`src/app/fetch-inspector/route.ts`. أما `next.config.ts` فبيفضل في روت المشروع دايماً.

**0. التركيب**

</div>

```bash
npm i -D next-fetch-inspector
```

<div dir="rtl">

**① شغّل الأداة:** اعمل ملف `instrumentation.ts` **في روت المشروع**، جنب `package.json`، مش جوه `app/`:

</div>

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    await import('next-fetch-inspector/register')
  }
}
```

<div dir="rtl">

**② ضيف الـ dashboard:** جوه `app/` اعمل فولدر اسمه `fetch-inspector`، وجواه ملف `route.ts` فيه السطر ده بس:

</div>

```ts
// app/fetch-inspector/route.ts
export { GET, POST } from 'next-fetch-inspector/route'
```

<div dir="rtl">

**③ خلّي الترمينال هادي:** الـ dashboard بيسأل السيرفر عن الجديد طول ما هو مفتوح، وNext.js بيطبع سطر لكل request. ضيف الإعداد ده في `next.config.ts` عشان السطور دي متظهرش. لو عندك config أصلاً، ضيف `logging` جنب الإعدادات اللي عندك:

</div>

```ts
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  logging: {
    incomingRequests: { ignore: [/\/fetch-inspector/] },
  },
}

export default nextConfig
```

> [!NOTE]
> **لو على Next.js 14:** استخدم `next.config.mjs` (Next 14 مش بيقرا `next.config.ts`)، وشغّل الـ instrumentation hook، لأنه مش متفعّل افتراضيًا غير من Next 15:
>
> ```js
> // next.config.mjs
> const nextConfig = {
>   experimental: { instrumentationHook: true },
>   logging: { incomingRequests: { ignore: [/\/fetch-inspector/] } },
> }
> export default nextConfig
> ```

<div dir="rtl">

**④ شغّل المشروع:** اعمل `npm run dev`، وهيطبعلك لينك خاص زي ده:


![الترمينال وفيه لينك الـ dashboard](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/terminal-link.png)


افتح اللينك، وبعدين افتح أي صفحة في مشروعك بتعمل `fetch()` على السيرفر، وهتلاقي الـ request ظهر. الـ token بيفضل في التاب دي بس، فلو فتحت تاب جديدة افتح اللينك تاني.

**مش ظاهر حاجة؟** اتأكد إن `instrumentation.ts` في روت المشروع، أو جوه `src/`، ومش جوه `app/`. وبعدين اعمل restart لـ `npm run dev`.

## الترمينال

![Terminal](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/terminal.png)

افتراضيًا الترمينال بيطبع ملخص قصير لكل request، والتفاصيل كلها في الـ dashboard. تقدر تغيّر ده بـ `log`:

</div>

| `log` | الترمينال بيعرض إيه |
|---|---|
| `'summary'` (الافتراضي) | ملخص قصير: الـ method والـ URL والـ status والوقت والملف |
| `'curl'` | الملخص + أمر الـ cURL |
| `'full'` | كل حاجة: الـ headers والـ body والـ cURL |
| `false` | ولا حاجة، غير لينك الـ dashboard أول ما السيرفر يشتغل |

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    const { install } = await import('next-fetch-inspector')
    install({ log: 'summary' })
  }
}
```

<div dir="rtl">

## Copy cURL

![cURL](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-curl.png)

## الأمان

- الـ dashboard بيعرض القيم الحقيقية زي الـ Network tab، وبيفتح باللينك الخاص بس. مفيش cookies، فمحدش غيرك يقدر يقرا الداتا: لا scripts تانية على `localhost`، ولا مواقع تانية، ولا أجهزة على نفس الشبكة.
- الترمينال وتصدير الـ HAR العادي و"Copy redacted" بيخبوا الأسرار.
- الـ cURL آمن تلصقه في الترمينال، وبيعيد الـ request بس.
- كل حماية ليها تست: [docs/security.md](./docs/security.md).

## Pause / Resume

بيوقفوا التسجيل ويرجعوه. الـ requests نفسها بتفضل شغالة عادي، بس مبتتسجلش. ولما يكون واقف، هتلاقي شريط أصفر في الـ dashboard وسطر في الترمينال.

## الذاكرة

الأداة بتحتفظ بآخر **50 request** في الذاكرة بس، ومبيتكتبش حاجة على الـ disk. تقدر تغير العدد بـ `install({ maxEntries: 100 })`.

## الشرح الكامل

[البداية](./docs/getting-started.md) · [الإعدادات](./docs/configuration.md) · [الـ Dashboard](./docs/dashboard.md) · [إزاي بتشتغل](./docs/how-it-works.md) · [التستات](./docs/testing.md) · [الأمان](./docs/security.md) · [أسئلة شائعة](./docs/faq.md)

## Credits

عملها [Ahmed Nasser](https://github.com/AhmedNnasser11) باستخدام **Claude Opus 5.5** من Anthropic: التصميم والكود ومراجعة الأمان والتستات.

</div>
