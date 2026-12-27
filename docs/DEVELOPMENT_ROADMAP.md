# Yo'l xaritasi

- [x] **1. Foundation**: monorepo, hujjatlar, bosh sahifa, 3D globus, davlat tanlash, qidiruv, 9 til, database sxemasi va RLS.
- [x] **2. Map**: `PanoramaProvider` interfeysi, Panoramax va Wikimedia Commons (kalitsiz), Google va Mapillary adapterlari, yaqin nuqtalar, kompas, zaxira ko'rinish. *Google va Mapillary uchun kalit kerak.*
- [x] **3. User system**: ro'yxatdan o'tish, kirish, parolni tiklash, profil va rasm, saqlangan joylar, to'plamlar, havola orqali ulashish.
- [x] **4. PRO**: narxlar databaseda, obuna (oylik, yillik, almashtirish, bekor qilish, to'lovlar tarixi, hisob-faktura), webhook, qo'lda PRO berish, xarita qatlamlari, reklamasiz, sayohat rejasi, eng qisqa tartib, taqvim, haqiqiy yo'llar. *To'lov uchun Polar hisobi ([yo'riqnoma](PAYMENTS.md)), yo'llar uchun Geoapify kaliti kerak: haqiqiy kalit bilan hali sinalmagan.*
- [x] **5. Admin**: `/super-admin`, rollar, foydalanuvchilar, joylar, PRO, reklama, sharh va shikoyatlar moderatsiyasi, xizmatlar holati va xatolar, amallar jurnali.
- [x] **6. Advanced**: AI yordamchi, sharh va baholar, shikoyat, bildirishnomalar, yorug' mavzu, ulashiladigan to'plamlar. *AI uchun Anthropic kaliti kerak: haqiqiy kalit bilan hali sinalmagan.*
- [x] **7. Mobile**: Expo ilovasi: o'z 3D globusi, panorama, akkaunt, rejalar, sharhlar, yordamchi, PRO qatlamlari, 9 til. *Brauzer yig'masida sinalgan. Haqiqiy telefonda va APK holida hali sinalmagan; do'kon ichidagi to'lov yo'q.*
- [ ] **8. Production**: tayyor: xavfsizlik sinovi, monitoring, kunlik ish, huquqiy sahifalar, sitemap, [nashr yo'riqnomasi](DEPLOYMENT.md). Qolgan: hisoblar, kalitlar, domen va nashrning o'zi.

Har bosqich oxirida: testlar, typecheck, lint va build o'tishi shart.

## Hal qilinishi kerak bo'lgan savollar

- To'lov: Polar tanlandi. Haqiqiy hisobdan oldin Polar'dan yozma tasdiq olish kerak ("Travel Services" bandi, [batafsil](PAYMENTS.md)).
- iOS va Android'da raqamli obuna odatda do'kon to'lov tizimi orqali sotiladi, bu narx va komissiyaga ta'sir qiladi.
