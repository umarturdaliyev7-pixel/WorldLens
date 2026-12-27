# Onlayn to'lovni ulash

Kod tayyor. Kalitlar va narxlar kiritilsa, to'lov o'zi ochiladi. Nima yetishmayotganini admin paneldagi **PRO** sahifasi ko'rsatib turadi.

## Nega Polar

O'zbekistondagi sotuvchi Stripe'da hisob ocha olmaydi. [Polar](https://polar.sh) obunani o'z nomidan sotadi (merchant of record): kartani qabul qiladi, soliqni hisoblaydi, hisob-faktura beradi va pulni sizga o'tkazadi.

| | Holati (2026-yil 26-dekabrda rasmiy sahifalardan tekshirilgan) |
|---|---|
| Polar | O'zbekistonga pul chiqaradi ([ro'yxat](https://polar.sh/docs/merchant-of-record/supported-countries)). Sinov muhiti bor |
| Paddle | O'zbekiston taqiqlanganlar ro'yxatida yo'q ([ro'yxat](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle)). Zaxira variant |
| Lemon Squeezy | Yangi hisob ochmaydi, 2027-yil 31-martda yopiladi |
| Stripe | O'zbekistondagi biznesga hisob ochmaydi |
| Payme, Click | Faqat mahalliy to'lovlar uchun. Yuridik shaxs yoki YaTT va shartnoma kerak. Keyin ikkinchi provayder sifatida qo'shish mumkin |

**Polar'ning haqi:** har to'lovdan 5% + 0,50 $, AQShdan tashqarida chiqarilgan kartalarga yana 1,5%. 4,99 $ lik to'lovdan taxminan 4,17 $ qoladi, 39 $ likdan taxminan 35,97 $. Pul chiqarish: 0,25% + 0,25 $, chet elga 1,25% gacha qo'shimcha va pul chiqarilgan oyda 2 $. Eng kam miqdor 10 $.

**Avval so'rang:** Polar qoidalaridagi taqiqlangan sohalar ro'yxatida "Travel Services" bor. WorldLens sayohat sotmaydi, u xarita dasturiga obuna sotadi ("Software & SaaS" ruxsat etilgan). Baribir haqiqiy hisob ochishdan oldin Polar yordam xizmatidan yozma tasdiq oling.

## 1. Sinov (haqiqiy pulsiz)

1. <https://sandbox.polar.sh/start> da ro'yxatdan o'ting va tashkilot yarating.
2. **Settings → Access Tokens → Create token**. Ruxsatlar: `products:read`, `products:write`, `checkouts:write`, `subscriptions:read`, `subscriptions:write`, `orders:read`, `customer_sessions:write`.
3. Supabase → **Project Settings → API Keys** → maxfiy kalit (`sb_secret_…`).
4. `apps/web/.env.local` ga qo'shing:

   ```
   POLAR_API_URL=https://sandbox-api.polar.sh
   POLAR_ACCESS_TOKEN=polar_oat_…
   SUPABASE_SECRET_KEY=sb_secret_…
   ```

5. Admin panel → PRO → narxlarni kiriting. Valyuta Polar'dagi asosiy valyuta bilan bir xil bo'lsin (odatda USD).
6. Saytni qayta yig'ib ishga tushiring va PRO sotib oling. Sinov kartasi: `4242 4242 4242 4242`, istalgan kelajakdagi sana va istalgan CVC.

Kompyuterda webhook kerak emas: to'lovdan qaytganda sayt Polar'dan o'zi so'raydi.

## 2. Haqiqiy to'lov (sayt domenga chiqqanda)

1. <https://polar.sh> da hisob oching, shaxsingizni tasdiqlang, pul chiqarish hisobini ulang.
2. Yangi kalit oling (sinov kaliti bu yerda ishlamaydi) va `POLAR_API_URL` qatorini olib tashlang.
3. **Settings → Webhooks → Add Endpoint**: manzil `https://DOMENINGIZ/api/billing/webhook`, Format **Raw**, API Version **2027-01**, hodisalar: barcha `order.*` va `subscription.*`. **Copy Secret** ni bosib, qiymatni `POLAR_WEBHOOK_SECRET` ga yozing.
4. `NEXT_PUBLIC_SITE_URL` ga domeningizni yozing.

Kalitlarni hech kimga yubormang va `NEXT_PUBLIC_` bilan boshlanadigan nom bermang: bunday qiymatlar brauzerga chiqadi.

## Qanday ishlaydi

- **Narx bazada.** Admin narxni o'zgartirsa, keyingi xariddan oldin Polar'dagi mahsulot narxi ham o'zgaradi. Oldingi obunachilar eski narxida qoladi.
- **PRO faqat serverda yoqiladi.** Webhook faqat "falonchida o'zgarish bor" degan xabar. Sayt faktlarni Polar'dan so'raydi va `billing_sync()` orqali yozadi. Kech kelgan, takrorlangan yoki tartibi buzilgan xabar zarar qilmaydi. Imzosi noto'g'ri xabar rad etiladi.
- **`billing_sync()`** ni faqat maxfiy server kaliti chaqira oladi. Foydalanuvchi ham, admin ham o'ziga to'langan obuna yozib qo'ya olmaydi.
- **To'lov o'tmasa** PRO yana 7 kun ishlaydi, odam kartasini yangilashi mumkin. Polar o'zi qayta urinadi.
- **Yillikka o'tish** darhol bo'ladi, oyning qolgan puli hisobga olinadi. **Oylikka o'tish** to'langan yil tugagach bo'ladi.
- **Pul qaytarish** Polar kabinetida qilinadi, holati saytda ko'rinadi.

Kod: `apps/web/src/lib/billing`, `apps/web/src/lib/billing-actions.ts`, `apps/web/src/app/api/billing/webhook`. Boshqa provayder uchun `billing/polar.ts` va `billing/map.ts` almashtiriladi, qolgani o'zgarmaydi.
