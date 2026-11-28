<div dir="rtl">

# next-fetch-inspector: الـ Network tab بتاع السيرفر في Next.js

**next-fetch-inspector باكدج للـ development بس، بتوريك كل `fetch()` بيعملها السيرفر في مشروع Next.js، بالطلب والرد وأمر cURL جاهز.** ده بيشمل الـ Server Components والـ Route Handlers والـ Server Actions، ودول كلهم مبيظهروش في الـ Network tab بتاع المتصفح.

بتلاقي كل ده في الترمينال وفي dashboard على جهازك. انسخ الـ request كـ cURL وابعته للـ backend dev، وهو يعيد المشكلة عنده في ثانية.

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

## التركيب

```bash
npm i -D next-fetch-inspector
```

**1. في `instrumentation.ts`:**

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
```

أول ما `next dev` يشتغل، هيطبعلك لينك فيه token. افتحه مرة واحدة، وبعد كده `/fetch-inspector` هيفتح عادي. الـ token ده عشان `next dev` بيبقى مفتوح لكل الشبكة، فمن غيره أي حد معاك على نفس الـ Wi‑Fi يقدر يشوف الـ requests بتاعتك.

> متسميش الفولدر بحاجة بتبدأ بـ `_`، ومتضيفش `export const dynamic`.

## الترمينال

![Terminal](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/terminal.png)

## Copy cURL

![cURL](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-curl.png)

## الأمان

- الـ dashboard بيعرض القيم الحقيقية زي الـ Network tab، بس لصاحب الـ token لوحده.
- الترمينال وتصدير الـ HAR العادي و"Copy redacted" بيخبوا الأسرار.
- مراجعة الأمان كاملة، بكل مشكلة لقيناها وإزاي اتصلحت واتعملها تست: [docs/security-review.md](./docs/security-review.md).

## Pause / Resume

بيوقفوا التسجيل ويرجعوه. الـ requests نفسها بتفضل شغالة عادي، بس مبتتسجلش. ولما يكون واقف، هتلاقي شريط أصفر في الـ dashboard وسطر في الترمينال.

## الذاكرة

الأداة بتحتفظ بآخر **50 request** في الذاكرة بس، ومبيتكتبش حاجة على الـ disk. تقدر تغير العدد بـ `install({ maxEntries: 100 })`.

## الشرح الكامل

[البداية](./docs/getting-started.md) · [الإعدادات](./docs/configuration.md) · [الـ Dashboard](./docs/dashboard.md) · [إزاي بتشتغل](./docs/how-it-works.md) · [التستات](./docs/testing.md) · [الأمان](./docs/security-review.md) · [أسئلة شائعة](./docs/faq.md)

## Credits

عملها [Ahmed Nasser](https://github.com/AhmedNnasser11) باستخدام **Claude Opus 5.5** من Anthropic: التصميم والكود ومراجعة الأمان والتستات.

</div>
