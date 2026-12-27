# Arxitektura

```
apps/web            Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, daisyUI 5; server yo'llari `app/api` da
apps/mobile         Expo SDK 58, React Native, o'z WebGL globusi
packages/database   Prisma sxemasi, migratsiyalar, RLS testlari
packages/shared     sayt va ilova uchun umumiy kod (React'siz)
scripts             geoma'lumot yig'uvchi skript
```

npm workspaces ishlatiladi. Alohida backend (NestJS) yaratilmadi: qoidalar bazaning o'zida (RLS va funksiyalar), maxfiy kalit talab qiladigan ishlar esa Next.js server yo'llarida.

## 3D dvigatel: CesiumJS tanlandi

| Mezon | CesiumJS | Mapbox GL JS |
|---|---|---|
| Litsenziya | Apache-2.0 | Yopiq, akkaunt va token shart |
| Narx | Dvigatel bepul | Xarita yuklanishi bo'yicha to'lov |
| Haqiqiy globus, atmosfera, quyosh holati | Ichida bor | Globus proyeksiyasi, soddaroq |
| Har tomonga alohida tun/kun qatlami | Bor (`dayAlpha`/`nightAlpha`) | Yo'q |
| Hajmi | ~5 MB JS | Yengilroq |

Hajm muammosi shunday yechilgan: Cesium ilova paketiga kirmaydi, `public/cesium` dan alohida skript bo'lib yuklanadi.

## Ikki xil Yer shari

| Joy | Dvigatel | Sabab |
|---|---|---|
| Bosh sahifa | `components/globe/earth.ts`: o'zimizning WebGL2 shader | Tashqi ko'rinish muhim, xarita kerak emas. Bir necha KB kod va ~1 MB tasvir |
| Explore | CesiumJS | Haqiqiy xarita: yaqinlashtirish, plitkalar, 2D/3D |

Kuchsiz noutbukda (Celeron N4020, 4 GB RAM) o'lchanganda Cesium skriptining o'zi bosh sahifada 44 soniya yuklangan, shuning uchun u bosh sahifadan olib tashlangan.

Bosh sahifa Yeri: NASA Blue Marble (dekabr) + relyef, suv va bulut kanallari. Shader relyef soyasi, bulut soyasi, suvdagi quyosh aksi va atmosferani hisoblaydi. Tanlangan davlat alohida teksturaga chiziladi. Rasmlar `npm run hero:build` bilan qayta yaratiladi.

## Explore qatlamlari

`Globe.tsx` (React) → `engine.ts` (React'siz sinf) → Cesium. Tasvirlar pastdan yuqoriga:

1. Natural Earth II: Cesium bilan birga keladi, qutblarni yopadi va tarmoq bo'lmaganda ishlaydi.
2. NASA Blue Marble.
3. Sentinel-2 cloudless (10 m), faqat yaqinlashganda.
4. NASA Earth at Night 2012: faqat Yerning tungi tomonida.

Unumdorlik: kadr faqat o'zgarish bo'lganda chiziladi, ekrandan chiqqan globus to'xtaydi, plitkalar va shahar nomlari faqat ko'rinayotgan hududga yuklanadi. Kuchsiz qurilmada (`lib/device.ts`) sifat avtomatik pasayadi.

## Ma'lumot oqimi

`npm run data:build` ochiq manbalardan surat (snapshot) yig'adi. Server uni tilga moslab `/data/geo/[locale]` orqali statik beradi, CDN keshlaydi. Database ulangach (3-bosqich) shu yo'l ortidagi manba o'zgaradi, interfeys o'zgarmaydi.

Explore sahifasida tanlov URL'da turadi (`?country=UZ`, `?place=Q243`, `?at=39.65,66.97`), shuning uchun har ko'rinishni havola qilib ulashsa bo'ladi.

## Miqyos

Sahifalar statik, shuning uchun o'qish yuklamasi CDN'ga tushadi. API holatsiz (stateless) bo'ladi va gorizontal ko'payadi. Database pooler orqali ulanadi. Redis faqat rate limit va issiq kesh kerak bo'lganda qo'shiladi.

## Panorama

`/panorama` sahifasi → `lib/panorama/index.ts` (barcha provayderlardan bir vaqtda so'raydi) → adapterlar (`google`, `mapillary`, `panoramax`, `commons`).

- Bitta provayder javob bermasa, qolganlari ishlayveradi; hech biri javob bermasa, sahifa qaysilari ekanini aytadi va qayta urinish tugmasini beradi.
- Suratni o'zimiz chizadigan provayderlar bitta ko'ruvchidan foydalanadi: `components/panorama/sphere.ts` (WebGL2, kutubxonasiz). Avval kichik surat, keyin to'liq o'lcham yuklanadi. Kamera qiyshayishi (`pitch`, `roll`) tuzatiladi.
- Ochilganda ko'rinish joyga qaratiladi (surat yo'nalishi ma'lum bo'lsa).
- Qoidalar va shartlar: [API_INTEGRATIONS.md](API_INTEGRATIONS.md).
