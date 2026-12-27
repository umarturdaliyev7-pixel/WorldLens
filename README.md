# WorldLens

Explore the World. Experience Every Place.

```bash
npm install
npm run dev        # sayt: http://localhost:3100
npm run mobile     # telefon ilovasi, Expo Go bilan ochiladi
npm test           # sayt, ilova va baza testlari
npm run typecheck && npm run lint
npm run build && npm start
npm run data:build # geoma'lumotni ochiq manbalardan yangilash
```

Node 22+ kerak. Akkaunt va rejalar uchun `apps/web/.env.local` ga Supabase manzili va ochiq kaliti yoziladi ([namuna](.env.example)). Qolgan kalitlar ixtiyoriy: kaliti yo'q xizmat o'chiq turadi.

| Papka | Nima |
|---|---|
| `apps/web` | sayt va server qismi |
| `apps/mobile` | Android va iPhone ilovasi ([yo'riqnoma](apps/mobile/README.md)) |
| `packages/shared` | sayt va ilova birga ishlatadigan kod |
| `packages/database` | jadvallar, huquqlar va ularning testlari |
| `supabase` | SQL Editor'da ishga tushiriladigan fayllar |

Hujjatlar: [loyiha](docs/PROJECT_OVERVIEW.md), [arxitektura](docs/ARCHITECTURE.md), [yo'l xaritasi](docs/DEVELOPMENT_ROADMAP.md), [database](docs/DATABASE_SCHEMA.md), [xavfsizlik](docs/SECURITY.md), [API'lar](docs/API_INTEGRATIONS.md), [mobil](docs/MOBILE_ARCHITECTURE.md), [to'lov](docs/PAYMENTS.md), [nashr qilish](docs/DEPLOYMENT.md).
