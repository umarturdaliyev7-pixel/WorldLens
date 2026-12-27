# Xavfsizlik

## Hozir ishlaydi

- CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy, iframe taqiqi (`apps/web/next.config.ts`).
- Brauzerga maxfiy kalit chiqmaydi: to'lov, yo'l va Supabase maxfiy kalitlari faqat serverda (`server-only`).
- Har jadvalda RLS; mijoz rollaridan barcha ruxsat olib tashlanib, keragi qaytarilgan.
- Ro'yxatdan o'tishda yuborilgan rol e'tiborga olinmaydi, har kim `USER` bo'ladi.
- Audit logni o'zgartirib yoki o'chirib bo'lmaydi (trigger).

- Rasmlar istalgan `https` manzildan yuklanishi mumkin (`img-src https:`): Panoramax suratlari ko'plab jamoa serverlarida turadi. Skript va so'rovlar esa aniq ro'yxat bilan cheklangan.

**Ma'lum cheklov:** CSP'da `unsafe-inline` va `unsafe-eval` bor. Birinchisi statik sahifalar, ikkinchisi Cesium uchun kerak: 2026-12-27 da olib tashlab sinalgan, globus ochilmaydi. Cesium yangilanganda qayta sinash mumkin.

## Akkaunt va admin panel

- Sayt Supabase'ga ochiq (publishable) kalit va foydalanuvchining o'z sessiyasi bilan murojaat qiladi. Maxfiy kalit faqat bitta joyda, to'lovlarni yozishda ishlatiladi (`lib/billing`, faqat serverda).
- Huquqlar bazada tekshiriladi: RLS va `admin_*` funksiyalari. `proxy.ts` va sahifalar faqat nima ko'rsatishni hal qiladi.
- `/super-admin` xodim bo'lmaganga 404 qaytaradi.
- PRO qatlam manzillarini `/api/pro/layers` faqat bazada PRO tasdiqlanganda beradi.
- Birinchi super admin faqat SQL Editor'dan yaratiladi (`private.create_admin`), parol bcrypt bilan saqlanadi.
- Bloklangan odamning sessiyalari o'chiriladi va u kira olmaydi.
- Rasmlar brauzerda qayta chiziladi (joylashuv kabi yashirin ma'lumot o'chadi). Bucket faqat 5 MB gacha rasm qabul qiladi, faqat muharrirlar yuklay oladi.
- To'lov webhook'i imzo va vaqt bilan tekshiriladi. U faqat xabar: faktlar provayderdan so'raladi, shuning uchun takroriy yoki kech kelgan xabar zarar qilmaydi.
- Ulashilgan reja faqat 32 belgili tasodifiy havola bilan ochiladi, qidiruv tizimlariga chiqmaydi va o'chirilganda darhol yopiladi.
- Profil rasmi 256 pikselga kichraytirib qayta chiziladi; har kim faqat o'z faylini yoza oladi.
- Sayohat kundaligini faqat egasi o'qiydi. Rasmlari yopiq omborda (`journal`) turadi va faqat egasi so'ragan, bir soat ishlaydigan havola bilan ochiladi. Saqlashdan oldin rasm qayta chiziladi, ichidagi joylashuv o'chadi. Bepul tarifda 60 ta, PRO'da 2000 ta rasm: chegara bazada tekshiriladi.
- Google bilan kirish Supabase orqali o'tadi, saytda Google kaliti yo'q. Tugma faqat Supabase'da yoqilgan bo'lsa ko'rinadi.
- Kirgandan keyingi `next` manzili faqat shu saytning ichida bo'lishi mumkin.
- Akkaunt formalari maydonlarida `name` yo'q va tugma skriptlar yuklangach ishlaydi: brauzer formani o'zi yuborib, parolni manzil satriga yozib qo'ya olmaydi.

**Ma'lum cheklov:** sessiya cookie'sini JavaScript o'qiy oladi, chunki brauzer Supabase bilan to'g'ridan-to'g'ri gaplashadi. Shu sababli CSP muhim.

## So'rovlarni cheklash

- Har bir server yo'li o'qiydigan so'rov hajmi cheklangan (`lib/body.ts`): uzun so'rov oxirigacha o'qilmaydi.
- AI, yo'llar va xato xabarlari bir manzildan daqiqasiga cheklangan (`lib/limit.ts`). AI savollari bundan tashqari bazada har akkauntga kunlik sanaladi, sayt bu sonni o'zgartira olmaydi.
- Kuniga 30 tadan ortiq sharh yozib bo'lmaydi, shikoyatlar ham bazada cheklangan.
- Boshqa saytlardan so'rovga ruxsat yo'q: CORS yoqilmagan, sessiya cookie'si `SameSite=Lax`, admin amallari esa Next.js'ning manba tekshiruvidan o'tadi.
- Akkauntni o'chirish parolni qayta so'raydi. Profil va kundalik rasmlari ham serverdan o'chadi. Google bilan kirgan odam avval "parolni unutdim" orqali parol o'rnatadi.
- Ilova sessiyani telefonning himoyalangan omborida (SecureStore) saqlaydi. Unda faqat ochiq kalitlar bor.

## Sinovlar

- `npm test -w @worldlens/database`: jadval huquqlari haqiqiy Postgres'da tekshiriladi.
- `node apps/web/e2e/security.mjs`: ishlab turgan saytga ruxsatsiz kirish, soxta sessiya, soxta to'lov xabari, katta so'rov, tashqariga yo'naltirish; brauzer fayllarida maxfiy kalit yo'qligi.

## Paketlardagi ma'lum zaifliklar

`npm audit --omit=dev` (2026-12-27): saytda yo'q, ilovada 7 ta (5 o'rta, 2 yuqori). Ular ilovaning ishiga ta'sir qilmaydi:

- `react-native-svg` → `css-select`, `css-what`, `domutils`: faqat SVG matnini o'qiydigan `SvgXml` va `SvgCss` uchun kerak. Ilova ularni ishlatmaydi.
- `expo` → `@expo/fingerprint` → `minimatch`: faqat ilovani yig'ish vositasi, telefonga tushmaydi.

`npm audit fix --force` ishlatmang: u Expo'ni mos kelmaydigan versiyaga almashtiradi. Expo yangilanganda qayta tekshiring.

## Hali yo'q

- Admin hisoblari uchun ikki bosqichli kirish.
- `lib/limit.ts` har server nusxasida alohida sanaydi. Kuchli hujumga qarshi hosting himoyasi (masalan, Vercel Firewall) kerak.
