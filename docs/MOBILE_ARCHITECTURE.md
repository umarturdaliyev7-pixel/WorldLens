# Mobil ilova

Expo SDK 58, React Native, TypeScript: `apps/mobile`. Sayt WebView ichiga joylanmagan. Ishga tushirish: [apps/mobile/README.md](../apps/mobile/README.md).

| Qism | Yechim |
|---|---|
| Navigatsiya | Expo Router: 5 ta bo'lim va ular ustida ochiladigan ekranlar |
| Umumiy kod | `packages/shared` va saytning `messages` fayllari |
| Autentifikatsiya | Supabase Auth, sessiya SecureStore'da, bo'laklab saqlanadi |
| Globus | o'z WebGL dvigatelimiz (`src/gl`, expo-gl). CesiumJS brauzer uchun yozilgan, telefonda ishlamaydi |
| Panorama | o'sha dvigatel, telefonni burib qarash bilan |
| AI, yo'llar, PRO qatlamlari | sayt orqali (`/api/*`), sessiya `Authorization` sarlavhasida |
| Bildirishnoma | Expo push xizmati. Expo Go ichida ishlamaydi |
| Obuna | PRO saytda sotib olinadi va ilovada ishlaydi. Do'kon yig'masida sotib olish yashirilgan |

## Globus

Yer 2-darajadagi 16 ta bo'lakdan boshlanadi, ko'rinayotgan joyga aniqroq bo'laklar yuklanadi (14-darajagacha). NASA rasmi 4500 kilometrdan pastda asta-sekin Sentinel-2 ga o'tadi, butun globusda bir vaqtda: bo'lak-bo'lak o'tsa, ranglar to'rtburchak bo'lib ko'rinadi. Shahar chiroqlari rasmi dag'al, shuning uchun 760 kilometrdan pastda uning o'rniga xiralashtirilgan sun'iy yo'ldosh rasmi chiqadi.

Bir vaqtda ko'pi bilan 190 ta rasm saqlanadi. Ekran faqat biror narsa o'zgarganda qayta chiziladi.

## Do'konlar

Google Play va App Store ilova ichida raqamli obunani faqat o'z to'lov tizimi orqali sotishga ruxsat beradi. `EXPO_PUBLIC_STORE=1` bilan yig'ilgan ilova PRO'ni sotmaydi va sotib olish joyini aytmaydi, lekin PRO a'zolarga hammasi ishlaydi. Ilova ichida sotish kerak bo'lsa, do'kon to'lovi alohida qo'shiladi.
