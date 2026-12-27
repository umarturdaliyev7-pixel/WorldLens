# Database

Supabase PostgreSQL. Sxema: `packages/database/prisma/schema.prisma`.

| Guruh | Jadvallar |
|---|---|
| Foydalanuvchi | profiles, user_roles, notifications, push_tokens, ai_usage |
| Katalog | countries, cities, destinations, destination_categories, destination_images, panorama_locations |
| Shaxsiy | favorites, collections, collection_items, trips, trip_stops, travel_history, visits, reviews |
| Pul | subscriptions, payment_transactions |
| Boshqaruv | advertisements, reports, admin_audit_logs, platform_settings, api_usage, app_errors |

## Migratsiyalar

- `0001_init`: Prisma sxemasidan yaratilgan jadvallar.
- `0002_rls`: qo'lda yozilgan cheklovlar, triggerlar, GRANT va RLS. Prisma bularni ifodalay olmaydi.
- `0003_admin`: xodim huquqlari, admin panel funksiyalari, PRO tekshiruvi, saqlangan joylarni akkauntga ko'chirish, rasm ombori.
- `0004_reference`: turkumlar va davlatlar (skript yaratadi).
- `0005_trips`: sayohat rejalari, to'plamlarni havola orqali ulashish, bepul tarif chegaralari, profil rasmlari.
- `0006_billing`: onlayn to'lovni bazaga ko'chirish (`billing_sync`), to'lovlar ro'yxati.
- `0007_community`: sharhlar va baholar, shikoyatlar va moderatsiya, bildirishnomalar, telefon manzillari, AI savollar hisobi, xizmatlar va xatolar monitoringi, akkauntni o'chirish, kunlik ish (`daily_work`).
- `0008_journal`: sayohat kundaligi (`visits`), yopiq rasm ombori (`journal`) va rasm soni chegarasi (`free_photos`, `pro_photos`).

Hammasi `supabase/1-setup.sql` ga yig'iladi va SQL Editor'da bir marta ishga tushiriladi ([yo'riqnoma](../supabase/README.md)). Oldin sozlangan loyiha uchun yangi qismlar `supabase/3-yangilanish.sql`, `4-yangilanish.sql` va `5-yangilanish.sql` da. Shundan keyin Prisma migratsiyalarini ishlatish uchun ularni avval `prisma migrate resolve --applied` bilan belgilang.

```bash
# DIRECT_URL o'rnatilgan bo'lishi kerak
npm exec -w @worldlens/database -- prisma migrate deploy
```

Prisma **7** ishlatiladi: 8-versiyada `migrate` buyruqlari yo'q, u boshqa (contract) modelga o'tgan.

`0002_rls` `auth.users` jadvaliga tayanadi, shuning uchun oddiy Postgres'da emas, Supabase'da ishlaydi.

## Kirish qoidalari

| Jadval | Mehmon | Foydalanuvchi | Server |
|---|---|---|---|
| Katalog | e'lon qilinganini o'qiydi | xuddi shunday | to'liq |
| profiles | yo'q | o'zinikini; to'xtatish holatini o'zgartira olmaydi | to'liq |
| favorites, travel_history, visits | yo'q | faqat o'ziniki | to'liq |
| collections, trips | yo'q | faqat o'ziniki | to'liq |
| ulashilgan ro'yxat | `shared_list(havola)` orqali, faqat havolasi borlar | xuddi shunday | to'liq |
| reviews | ko'rinadiganlari, `place_reviews()` orqali | o'zinikini yozadi, moderatsiya holatini emas | to'liq |
| notifications | yo'q | o'zinikini o'qiydi va "o'qildi" deb belgilaydi | to'liq |
| reports | yo'q | faqat `report()` orqali yuboradi | to'liq |
| ai_usage, api_usage, app_errors, push_tokens | yo'q | faqat funksiyalar orqali | to'liq |
| subscriptions, payment_transactions, user_roles | yo'q | o'zinikini faqat o'qiydi | to'liq; to'lovlar faqat `billing_sync()` orqali |
| admin_audit_logs | yo'q | yo'q | faqat qo'shadi |

## Xodimlar

Xodimlarga jadvalga yozish huquqi berilmaydi. Har bir o'zgarish `admin_*` funksiyasidan o'tadi: u rolni tekshiradi, qiymatlarni tekshiradi va `admin_audit_logs` ga yozadi. Sayt tugmalarni yashirsa ham, yashirmasa ham natija bir xil.

| Rol | Huquqi |
|---|---|
| SUPPORT | foydalanuvchi va obunalarni ko'radi |
| MODERATOR | foydalanuvchilarni ko'radi, shikoyatlarni yopadi, sharhlarni yashiradi |
| CONTENT_MANAGER | joy qo'shadi, tahrirlaydi, o'chiradi |
| ADMIN | rollardan boshqa hammasi |
| SUPER_ADMIN | hammasi |

Testlar (`packages/database/test`) migratsiyalarni xotiradagi haqiqiy Postgres'da (PGlite) bajarib, shu qoidalarni tekshiradi.
