# على بابك — Ala Babak

**نواة تشغيل لطلبات الدفع عند الاستلام لتجار فلسطين والمنطقة.**

![لوحة العرض](docs/demo.svg)

معظم التجارة في فلسطين وجزء كبير من المنطقة ما زال يعتمد على الدفع عند
الاستلام، والتأكيد عبر واتساب، وسائق يحمل دفتراً. «على بابك» مكتبة
JavaScript صغيرة بلا أي تبعيات تنمذج هذا الأسلوب كما يجب: آلة حالات
محروسة للطلبات، مناطق توصيل قابلة للضبط، كشوف جولات للسائقين، دفتر
تسوية نقد، وقوالب رسائل واتساب بالعربية والإنجليزية.

> English: [README.md](README.md) · العرض التجريبي: [العرض الحي](https://qaisamro.github.io/ala-babak/demo/)

## المميزات

- **آلة حالات للطلب** — `جديد ← مؤكد ← مغلف ← خرج للتوصيل ← تم التسليم /
  فشل / مرتجع / ملغي`، مع رفض الانتقالات غير القانونية، وعدّ محاولات
  التوصيل، وسجل تدقيق كامل لكل طلب. الانتقالات لا تعدّل الطلب الأصلي.
- **مناطق توصيل** — الضفة الغربية والقدس والداخل ٤٨ جاهزة، وغزة مكان
  محجوز معطّل تفعّله وتسعّره فقط عندما يتوفر خط توصيل فعلي. الرسوم
  والمدد والمناطق الإضافية قابلة للضبط بالكامل.
- **مجاميع الدفع عند الاستلام** — أعداد صحيحة بأصغر وحدة نقدية دائماً
  (لا انحراف كسور)، مع خصومات وحدّ شحن مجاني.
- **كشوف جولات السائق** — عدد الطلبات حسب الحالة والمنطقة، والنقد
  المتبقي للتحصيل والمحصّل فعلاً.
- **تسوية النقد** — المتوقع مقابل المحصّل للطلبات المسلّمة، رسوم المنصة
  (نسبة + مبلغ ثابت)، مستحق التاجر، وتقرير فرق `متوازنة / ناقصة / زائدة`.
- **أكواد أسباب فشل التوصيل** — تعذّر الوصول، رفض الزبون، عنوان خاطئ،
  تأخير حاجز… لكل سبب تسمية عربية وإنجليزية وعلم «قابل لإعادة المحاولة».
- **قوالب واتساب** — تأكيد، خروج للتوصيل، تم التسليم، وفشل التوصيل،
  بالعربية والإنجليزية مع روابط `wa.me` جاهزة وتطبيع أرقام الهواتف
  الفلسطينية.
- **أنواع TypeScript** مرفقة، صفر تبعيات، Node ‏≥ 20.

## البدء السريع

```bash
npm test          # مجموعة الاختبارات
npm run example   # مثال كامل من البداية للنهاية
```

```js
import {
  createOrder, transitionOrder, assignCourier,
  reconcileCash, whatsappMessageFor, formatMoney,
} from "ala-babak";

let order = createOrder({
  id: "AB-1001",
  customer: { name: "ليلى حداد", phone: "0599 123 456", address: "الخليل" },
  items: [{ sku: "VAC-01", name: "مكنسة لاسلكية", qty: 1, unitPrice: 34900 }],
  zoneId: "west_bank",           // رسوم ₪20، ومجاني فوق ₪200
});

console.log(formatMoney(order.total));            // ₪349.00 (شحن مجاني)
console.log(whatsappMessageFor(order, "confirmation", "ar").link);

order = transitionOrder(order, "confirmed", { actor: "merchant" });
order = transitionOrder(order, "packed");
order = assignCourier(order, { id: "courier-7", name: "عمر" });
order = transitionOrder(order, "out_for_delivery");
order = transitionOrder(order, "delivered", { note: "تم تحصيل النقد" });

const result = reconcileCash({
  orders: [order],
  collectedCash: order.total,
  merchantFeeRate: 0.03,
});
console.log(result.status, formatMoney(result.merchantPayout));
```

كل القيم النقدية **أعداد صحيحة بأصغر وحدة** (أغورات/سنتات):
`2000` تعني ₪20.00.

## ضبط المناطق

```js
import { createZoneRegistry, quoteDelivery } from "ala-babak";

const zones = createZoneRegistry({
  west_bank: { fee: 2500 },                               // تعديل رسوم
  gaza: { enabled: true, fee: 8000, etaDays: [5, 10] },   // تفعيل غزة
  ramallah_express: { en: "Ramallah Express", ar: "رام الله سريع",
                      fee: 1000, etaDays: [0, 1] },       // منطقة جديدة
});
```

## النطاق والحدود

«على بابك» نواة تشغيل، وليست متجراً: لا توجد قاعدة بيانات ولا تسجيل دخول
ولا بوابة دفع ولا تكامل WhatsApp Business API — روابط `wa.me` تفتح
المحادثة، والإنسان (أو نظام الإرسال عندك) يضغط إرسال. رسوم المناطق
الافتراضية أمثلة توضيحية؛ اضبط رسومك بنفسك. الطلبات كائنات JSON بسيطة
تخزّنها كما تشاء.

## الترخيص

MIT © 2026 Qais Ahmad Amro
