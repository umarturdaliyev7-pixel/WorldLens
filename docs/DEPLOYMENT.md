# Saytni internetga chiqarish

Tartib bilan boring: har qadam oldingisiga tayanadi. Kalitlarni hech kimga yubormang va chatga yozmang, faqat aytilgan joyga kiriting.

## 1. Bazani tayyorlash

1. `supabase/README.md` dagi oxirgi yangilanish fayli ishga tushirilganini tekshiring.
2. Super admin parolini almashtiring: saytda **Akkaunt** sahifasi → yangi parol. Qisqa yoki ismingizdan tuzilgan parol bilan nashr qilmang.
3. Sinov akkauntlarini admin panelidan bloklang yoki Supabase'da o'chiring.
4. O'z pochta xizmatingizni ulang (Authentication → Emails → SMTP) va **Confirm email** ni qayta yoqing. Supabase'ning bepul pochtasi faqat loyiha a'zolariga xat yuboradi.
5. Supabase'ning bepul loyihasi bir hafta ishlatilmasa to'xtaydi va zaxira nusxa olmaydi. Haqiqiy foydalanuvchilar uchun pullik tarif tavsiya qilinadi.

## 2. Saytni joylash (Vercel)

Loyiha Next.js'da yozilgan va Vercel'da qo'shimcha sozlashsiz ishlaydi. Vercel'ning bepul Hobby tarifi faqat notijorat saytlar uchun: PRO sotiladigan sayt uchun Pro tarifi kerak ([qoidalar](https://vercel.com/docs/limits/fair-use-guidelines)).

1. Loyihani **o'zining alohida** yopiq GitHub omboriga joylang. Hozir u uy papkangizdagi git ichida turibdi, uni shu holicha yuklamang: boshqa fayllaringiz ham ketib qoladi.
2. Vercel → Add New → Project → omborni tanlang.
3. **Root Directory**: `apps/web`. Qolgan sozlamalarga tegmang.
4. Quyidagi o'zgaruvchilarni kiriting va **Deploy** bosing.

| O'zgaruvchi | Qayerdan | Shartmi |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | saytingiz manzili, masalan `https://example.com` | ha |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Settings → API Keys | ha |
| `SUPABASE_SECRET_KEY` | o'sha sahifa, "Secret keys" | ha: to'lov, eslatma va monitoring uchun |
| `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_CONTACT_EMAIL` | sayt egasi va aloqa manzili | ha: maxfiylik sahifasida ko'rinadi |
| `CRON_SECRET` | o'zingiz yaratgan uzun tasodifiy matn | ha: kunlik ish uchun |
| `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET` | [PAYMENTS.md](PAYMENTS.md) | PRO sotish uchun |
| `ANTHROPIC_API_KEY` | <https://platform.claude.com> → API Keys | AI yordamchi uchun |
| `GEOAPIFY_API_KEY` | <https://myprojects.geoapify.com> | haqiqiy yo'llar uchun |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`, `NEXT_PUBLIC_MAPILLARY_TOKEN` | [API_INTEGRATIONS.md](API_INTEGRATIONS.md) | ko'proq panorama uchun |

Kaliti yo'q xizmat o'chiq turadi va sayt buni ochiq aytadi, buzilmaydi.

## 3. Domendan keyin

1. Supabase → Authentication → URL Configuration: Site URL ga domen, Redirect URLs ga `https://domen/**`.
2. Polar'dagi webhook manzili: `https://domen/api/billing/webhook`.
3. Google kaliti bo'lsa, uni shu domen bilan cheklang.
4. Google Search Console'ga `https://domen/sitemap.xml` ni qo'shing.

Kunlik ish (`apps/web/vercel.json`) har kuni 07:00 UTC da o'zi ishlaydi: PRO tugashi haqida eslatadi va eski yozuvlarni o'chiradi. Boshqa serverda shu manzilni kuniga bir marta chaqiring:

```
curl -H "Authorization: Bearer CRON_SECRET" https://domen/api/jobs/daily
```

## 4. Tekshirish

1. Ro'yxatdan o'ting, xatdagi havolani bosing, joy saqlang, reja tuzing.
2. Parolni tiklash xati kelishini tekshiring.
3. Polar'ning sinov rejimida PRO sotib oling va bekor qiling, keyin haqiqiysiga o'ting.
4. Admin panel → **Xizmatlar holati**: hammasi yashil bo'lsin. Xatolar ham shu yerda ko'rinadi.

## 5. Telefon ilovasi

[apps/mobile/README.md](../apps/mobile/README.md). Nashrdan oldin `apps/mobile/.env` ga saytning haqiqiy manzilini yozing. Google Play bir martalik 25 dollar, App Store yiliga 99 dollar oladi; iPhone ilovasi uchun Apple hisobi shart.

## Nashrdan oldin hal qilinadigan ishlar

- **Huquqiy matnlar.** Maxfiylik siyosati va foydalanish shartlari (`apps/web/src/content/legal`) sayt haqiqatda nima qilishini yozadi, lekin yurist ko'rmagan. Mamlakatingiz qonuniga moslab tekshirtiring.
- **Tarjimalar.** 9 tilni ona tili sohiblari hali o'qimagan.
- **Xarita serverlari.** NASA GIBS va EOX bepul, lekin ishlashini kafolatlamaydi. Kuniga minglab odam kirsa, pullik manba yoki o'z nusxangiz kerak bo'ladi.
