# Tashqi xizmatlar

## Ishlatilmoqda (kalitsiz)

| Xizmat | Nima uchun | Litsenziya / shart |
|---|---|---|
| NASA GIBS | Blue Marble, Earth at Night 2012 | Ochiq, manba ko'rsatiladi |
| EOX Sentinel-2 cloudless 2016 | Yaqin ko'rinish | CC BY 4.0. Yangi yillar tijorat uchun pullik |
| Wikidata, Wikimedia Commons | Joylar, suratlar | CC0; har suratning o'z litsenziyasi |
| Wikipedia REST | Tavsiflar | CC BY-SA 4.0 |
| Solar System Scope | Bosh sahifadagi bulut va relyef | CC BY 4.0 |
| “Winter”, Moyan Brenn | Bosh sahifa foni | CC BY 2.0, footerda ko'rsatilgan |
| Natural Earth | Chegaralar, shaharlar | Public domain |
| mledoze/countries | Davlat faktlari | ODbL |
| Panoramax | 360° ko'cha suratlari (jonli so'rov) | Har suratning o'z litsenziyasi (CC BY-SA 4.0 yoki LO 2.0), muallif ko'rsatiladi. Ommaviy skanerlash taqiqlangan |
| Commons 360° | 360° suratlar | Har suratning o'z litsenziyasi |
| open.er-api.com | Valyuta kurslari | Bepul, havola shart |

**Ishga tushirishdan oldin:** EOX va GIBS bepul ochiq serverlari kafolatli SLA bermaydi. Katta trafikda plitkalarni o'z CDN'imizda saqlash yoki pullik provayderga o'tish kerak.

## Kalit kerak

| Bosqich | Xizmat | O'zgaruvchi |
|---|---|---|
| 2 | Google Maps (Street View) | `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`, referrer bilan cheklang |
| 2 | Mapillary | `NEXT_PUBLIC_MAPILLARY_TOKEN` |
| 3 | Supabase | `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `DIRECT_URL` |
| 4 | Polar (to'lov) | `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, sinov uchun `POLAR_API_URL`; yana `SUPABASE_SECRET_KEY`. [Yo'riqnoma](PAYMENTS.md) |
| 4 | Geoapify (yo'llar) | `GEOAPIFY_API_KEY`, <https://myprojects.geoapify.com> da bepul olinadi |
| 6 | Anthropic (AI yordamchi) | `ANTHROPIC_API_KEY`, <https://platform.claude.com> |
| 7 | Expo (telefon bildirishnomalari) | kalit kerak emas, ilovani yig'ish uchun expo.dev hisobi kerak |

## AI yordamchi

Model: `claude-opus-5-6` (`apps/web/src/lib/assistant`). Bitta savol taxminan 0,02–0,03 dollar turadi. Bepul foydalanuvchiga kuniga 5 ta, PRO a'zoga 50 ta savol beriladi, sonlar admin panelida o'zgaradi. Yordamchi joylarni faqat o'z katalogimizdan oladi: javobdagi katalogda yo'q joy va tashqi havolalar oddiy matnga aylanadi. Suhbat serverda saqlanmaydi. Bu model uchun Anthropic so'rovlarni 30 kun saqlaydi.

Anthropic javob berishni rad etsa, so'rov uning zaxira modeliga o'tadi. Hisob sarfi chegarasini Anthropic Console'da qo'ying: saytdagi chegaralar foydalanuvchi boshiga, umumiy summaga emas.

## Yo'llar

Geoapify bepul tarifi kuniga 3000 kredit beradi va tijorat saytlariga ruxsat beradi, sharti: "Powered by Geoapify" va OpenStreetMap ko'rsatiladi (xaritada bor). Ikki joy orasidagi yo'l 1 kredit, har 500 km uchun yana 1. Topilgan yo'l 30 kun saqlanadi. OpenRouteService'ning bepul tarifi tijoratga ruxsat bermaydi, shuning uchun tanlanmadi.

## Panorama

Interfeys: `apps/web/src/lib/panorama/types.ts`. Yangi provayder qo'shish: bitta adapter fayl yozing va `index.ts` dagi `PROVIDERS` ro'yxatiga kiriting.

| Provayder | Holati | Ko'rsatish usuli |
|---|---|---|
| Panoramax | ishlaydi, kalitsiz | o'z WebGL ko'ruvchimiz |
| Wikimedia Commons | ishlaydi, kalitsiz | o'z WebGL ko'ruvchimiz |
| Mapillary | kalit kutmoqda, haqiqiy kalit bilan hali sinalmagan | o'z WebGL ko'ruvchimiz |
| Google Street View | kalit kutmoqda, haqiqiy kalit bilan hali sinalmagan | faqat Google'ning o'z ko'ruvchisi |

- Tasvirlar saqlanmaydi, manzilda faqat provayder identifikatori turadi.
- Google shartlari (3.2.3-band) Street View'ni Google bo'lmagan xarita bilan bir ekranda ko'rsatishni taqiqlaydi. Shuning uchun panorama alohida `/panorama` sahifasida va u yerda xarita yo'q. Bu qoidani buzadigan "mini-xarita" qo'shmang.
- 1 km dan uzoqdagi panorama joyning o'zi deb ko'rsatilmaydi: sahifa "yo'q" deydi va eng yaqinlarini masofasi bilan taklif qiladi.
- `npm run panoramas:build` panoramasi aniq joylarni belgilaydi (`src/data/panoramas.json`). Belgisi yo'q joyda ham panorama bo'lishi mumkin.
