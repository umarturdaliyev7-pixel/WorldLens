# Supabase'ni sozlash

Bir marta bajariladi, taxminan 5 daqiqa.

**Baza oldin sozlangan bo'lsa** faqat hali ishga tushirilmagan yangilanishlarni tartib bilan ishga tushiring (nusxalash 1- va 2-qadamdagidek, har biri faqat bir marta):

| Fayl | Nima beradi | Natija |
|---|---|---|
| `3-yangilanish.sql` | rejalar, to'plamlarni ulashish, profil rasmi, onlayn to'lov | `tables 22, protected_tables 22, free_plans 3, free_days 7` |
| `4-yangilanish.sql` | sharhlar, shikoyatlar, bildirishnomalar, AI yordamchi hisobi, monitoring | `tables 26, protected_tables 26, free_questions 5, can_delete_accounts true` |
| `5-yangilanish.sql` | sayohat kundaligi: borgan joylar, o'z rasmlari va eslatmalari | `tables 27, protected_tables 27, free_photos 60, private_photos true` |

1. **Matnni nusxalash.** `hammasi.sql` faylini oching, matn ichiga bir marta bosing, keyin **Ctrl+A** va **Ctrl+C**. Sichqoncha bilan belgilamang: fayl uzun, oxiri tushib qoladi. Faylda jadvallar ham, admin hisobi ham bor.
2. **Ishga tushirish.** Supabase → SQL Editor → New query → **Ctrl+V**. Eng pastda `-- End of the file` qatori ko'rinsa, matn to'liq. **Run** bosing. Natija: `tables 27, protected_tables 27, categories 7, countries 249, can_manage_users true, admin Umar`.
3. **Email.** Authentication → Sign In / Providers → Email → **Confirm email** ni vaqtincha o'chiring. Supabase'ning bepul pochtasi faqat loyiha a'zolariga xat yuboradi, shuning uchun boshqalar ro'yxatdan o'ta olmay qoladi. Sayt ochilishidan oldin o'z SMTP xizmatingizni ulab, qayta yoqing.
4. **Manzillar.** Authentication → URL Configuration: Site URL `http://localhost:3100`, Redirect URLs ga `http://localhost:3100/**`. Domen olingach, uni ham qo'shing.
5. **Katalog.** Saytga admin bo'lib kiring va panelda "540 ta joyni qo'shish" tugmasini bosing.

**Google bilan kirish (ixtiyoriy, taxminan 10 daqiqa).** Yoqilmaguncha saytda tugma ko'rinmaydi.

1. Supabase → Authentication → Sign In / Providers → Google. U yerdagi **Callback URL** ni nusxalang.
2. [Google Cloud Console](https://console.cloud.google.com/) da loyiha oching, APIs & Services → OAuth consent screen ni to'ldiring (External).
3. Credentials → Create credentials → OAuth client ID → Web application. **Authorized redirect URIs** ga 1-qadamdagi manzilni qo'ying.
4. Chiqqan Client ID va Client secret ni Supabase'dagi Google bo'limiga yozing, yoqing va saqlang. Ularni boshqa hech qayerga, saytning fayllariga ham yozmang.

`syntax error at end of input` xatosi matn to'liq nusxalanmaganini bildiradi: 1-qadamni takrorlang.

`1-setup.sql` (jadvallar), `hammasi.sql` (jadvallar va admin) va yangilanish fayllari qo'lda o'zgartirilmaydi: ular `node packages/database/scripts/build-setup.mjs` bilan yig'iladi. Xato chiqsa, hech narsa o'zgarmaydi (hammasi bitta tranzaksiya).

`2-admin.sql` va `hammasi.sql` da parol bor, shuning uchun ular git'ga qo'shilmaydi. Parolni saytdagi Akkaunt sahifasida almashtirsa bo'ladi. Esdan chiqsa, `2-admin.sql` ga yangisini yozib, SQL Editor'da ishga tushiring.

Saytni kompyuterda ochish: loyiha papkasida `npm start`, keyin `http://localhost:3100`.
