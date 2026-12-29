# Interaktiv kontent kengaytmasi: amalga oshirish rejasi

Manba: TECHNICAL-SPEC.md (B yo'nalishi). Bu reja repozitoriyadagi haqiqiy holatga qarab tuzilgan. Reja o'zgarsa, shu fayl yangilanadi. Bajarilmagan qism "bajarildi" deb yozilmaydi.

## 1. Repo auditi: hozirgi holat (2026-12-08, develop)

- `activity` qadamlari bazada saqlanadi (`topic_versions.steps`, zod: `documents.ts`), lekin o'quvchi ekranida hech qaysi aktivlik renderi yo'q: hammasi "tez orada" deb chiqadi (`apps/web/app/learn/[topicId]/page.tsx`). Demak 19 komponentning 19 tasi ham renderer, tekshiruvchi (grader) va Studio muharriri bilan noldan yoziladi. `drag_drop` ham, `number_line` ham hozir ishlamaydi.
- Savol generatori (`packages/questions`) ratsional evaluator bilan ishlaydi, javob kaliti serverda, `attempt_items.answer_key` ichida. Bu v2 server baholash uchun tayyor poydevor.
- Importer: `apps/api/src/content/importer.ts` va `src/cli/import-content.ts`. Qat'iy zod, `--check` bazasiz, idempotent, qoralama. v1 shaklini o'zgartirmaymiz.
- Studio: topic muharriri `step-editor.tsx`, savol muharriri bor. Grafik konfiguratsiya muharriri yo'q.
- Media: HLS video, SeaweedFS/R2, rasm uchun xavfsiz yuklash yo'q (SVG tozalash, MIME tekshiruvi yo'q).
- `videoScript` bazaga saqlanmaydi (hujjatlashtirilgan xatti-harakat).
- Kutubxonalar: JSXGraph va Three.js loyihada yo'q.

## 2. Asosiy qarorlar (har biri muqobili bilan)

| Qaror      | Tanlov                                                                                                                | Muqobil                                | Sabab                                                                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2D grafik  | O'z SVG komponentlarimiz + pointer/keyboard hodisalar                                                                 | JSXGraph                               | Hajmi katta (~300 KB), litsenziya (LGPL/MIT ikkilik) va mobil tezlik; bizga kerak shakllar oddiy. Murakkab geometriya yasash uchun keyinroq qayta ko'ramiz. |
| 3D         | Izometrik SVG (kublar, proyeksiyalar)                                                                                 | Three.js                               | Kublar va ko'rinishlar uchun yetarli, bundle ga +600 KB qo'shmaydi, har qurilmada ishlaydi va baholanadi. Spec ham izometrik fallbackni ruxsat etadi.       |
| Baholash   | Serverdagi grader registri, tayyor (compiled) kod, JSONda ijro etiladigan narsa yo'q                                  | Klientda tekshirish                    | Javob kaliti brauzerga chiqmasligi shart (T08).                                                                                                             |
| Handoff v1 | Aynan berilgan schema bo'yicha qabul, ichki canonical modelga adapter                                                 | v1 ni v2 ga ko'chirish                 | Eski fayllar o'zgarishsiz ishlashi shart.                                                                                                                   |
| Handoff v2 | Alohida `handoffVersion: 2` strict schema, `bindings` ni mavjud ratsional evaluator hisoblaydi                        | `sqrt`/`sin` ni kontentda ruxsat etish | Spec ham taqiqlaydi: trigonometriya faqat ishonchli komponent kodida.                                                                                       |
| Saqlash    | Yangi jadvallar (`visual_assets`, `activity_attempts`, ...), eski jadvallarga tegmaymiz, migratsiyalar qaytariladigan | `topic_versions.steps` ichiga yozish   | Steps limit 9, versiya muzlashi va progress buzilishi xavfi; sidecar mustaqil bo'lishi kerak.                                                               |
| Nashr      | Hech narsa avtomatik nashr qilinmaydi; funksiya flag orqasida, default o'chiq                                         | Darhol yoqish                          | Spec va sizning talabingiz.                                                                                                                                 |

## 3. Bosqichlar (har biri alohida PR, ketma-ket, stacked emas)

| #   | Bosqich                                                                                                                                                                                                   | Natija                                                          | Spec testlari                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------- |
| P1  | Poydevor: DB migratsiya, handoff v1 strict schema (+JSON Schema, parity testi), canonical model, `--visual` bilan `--check`/`--dry-run`/import, machine-readable report                                   | v1 sidecar import qilinadi (renderersiz)                        | T01, T02 (schema qismi), T07 |
| P2  | Renderer registry va server baholash: `activity_attempts`, issued instance, o'quvchi payloadida javob kaliti yo'q, o'quvchi ekranida topic_activity. Pilot: triangle_area, number_line, fraction_model    | Sidecar mashq o'quvchi ekranida ishlaydi va serverda baholanadi | T02, T03 (pilot), T04, T08   |
| P3a | Sonlar bilan ishlaydigan komponentlar: place_value, decimal_grid, step_solver, fraction_operation, percentage_grid, ratio_bar, average_balance                                                            | 7 tur                                                           | T03, T04, T05                |
| P3b | 2D geometriya: composite_area, angle_explorer, protractor, geometry_constructor, quadrilateral_explorer                                                                                                   | 5 tur                                                           | T03, T04                     |
| P3c | Kublar va sudrash: cube_volume, geometry_3d (izometrik), drag_drop, matching_pairs (klaviatura muqobili bilan)                                                                                            | 4 tur                                                           | T03, T04                     |
| P4  | Handoff v2: `bindings`, parametrik topic_activity va question_visual, `responseSpec` graderlari (selection, matching, ordering, number_line_point, angle_measure, geometry_construction, cube_projection) | Dinamik savol bilan grafik bir instance'dan                     | T05, T06, T08                |
| P5  | v2 qo'shimcha ko'rinishlar: data_chart, coordinate_plot, angle_relationships, polygon_angles, unit_conversion, rate_table, liquid_volume                                                                  | 7 tur                                                           | T03, T04, T11                |
| P6  | Studio: import yuklash, preview (uz/ru), 20 variant, config muharriri, order/placement, revision diff, validatsiya bilan nashrni bloklash                                                                 | Muallif Studio'dan ishlaydi                                     | T09                          |
| P7  | Xavfsiz media: SVG/PNG/WebP yuklash, `assets-index.json`, sanitizatsiya, hash/MIME, videoScript storyboard saqlash                                                                                        | Media integratsiyasi                                            | T08, T10                     |
| P8  | Yakun: 65 mavzu coverage matrix, capabilities.json, schema fayllari, namunalar, `content-generation-prompt-v3.md`, implementation-report, ZIP paket                                                       | Kontent AIlari uchun manba                                      | T11, T12                     |

Har bosqichda: eski v1 import va mavjud testlar regressiyasiz o'tadi, yangi testlar real natija bilan hisobotga yoziladi, bajarilmagani `not_run`/`partial` deb belgilanadi.

## P2 holati (2026-12-08)

Ishlaydi va testdan o'tgan (API, 8 test): `GET /topics/{id}/activities` (javob kaliti yo'q), `POST /activities/{revisionId}/attempts` (serverda aniq arifmetika bilan baholash, kuniga urinish limiti, format xatosi urinishga sanalmaydi), studio'da `POST /studio/visual-revisions/{id}/publish` (oldingi nashr arxivlanadi, audit yoziladi). Funksiya `config/content.yaml` dagi `interactive.enabled` bilan boshqariladi, standart `false`.

Chizish (19/19): `triangle_area`, `number_line`, `fraction_model`, va P3a dan: `place_value`, `fraction_operation`, `decimal_grid`, `percentage_grid`, `step_solver`, `average_balance`; P3b dan: `composite_area`, `quadrilateral_explorer`, `ratio_bar`, `angle_explorer`, `protractor`, `cube_volume`, `geometry_3d`. Javob rejimida burchak o'lchovi hech qachon yozilmaydi (`showMeasure` e'tiborga olinmaydi). P3c dan: `drag_drop`, `matching_pairs`, `geometry_constructor` (kalit config ichida bo'lgani uchun o'quvchiga yuborilmaydi, server config'dan baholaydi; moslashtirish tartibi har o'quvchi uchun serverda aralashtiriladi; yasash invariantlar va yuza bo'yicha tekshiriladi, nuqtalar qaysi tartibda bosilishi va figura qayerda turishi muhim emas). Mashqni tugatish mavzuni `learning` holatiga o'tkazadi (mastery'ga tegmaydi). `place_value` javob rejimida endi qayta hisoblanadi (javob = `number`), o'quvchiga faqat yoyilgan shakl ko'rsatiladi. Boshqa komponentlar ro'yxatda `supported: false` bilan keladi va o'quvchiga "keyingi yangilanishda" deb ko'rsatiladi. Birlik testlari faqat yordamchi funksiyalarni qamraydi (`lib/activities.ts`); brauzerda to'liq ko'rib chiqish va E2E hali qilinmagan.

Hali yo'q (keyingi bosqichlar): "issued instance" (P4, parametrli mashqlar bilan birga kerak), qolgan 16 komponent (P3), Studio'da ko'rib chiqish va preview (P6). Nashr hozir `content:publish` huquqi bilan bitta bosqichda; to'rt ko'z qoidasi P6 da qo'shiladi.

## P4a holati (2026-12-08)

Handoff 2, birinchi qism: `question_visual` ga `bindings` (rasm savol sonlariga bog'lanadi). Ishlaydi va test qilingan: yo'l allowlist'i har komponent uchun, aniq evaluator (eval yo'q), importda 20 ta generator sinovi (`v2-0`..`v2-19`), ish vaqtida rasm o'quvchining o'sha savolining saqlangan sonlaridan qayta quriladi va bir xil qoidalar bilan tekshiriladi, buzilsa rasm ko'rsatilmaydi. v1 hash'lari o'zgarmagan.

Hali yo'q (P4b): mustaqil parametrik `topic_activity` (`variables`/`constraints`/`bindings`), server tomonidagi "issued instance", `responseSpec` baholash turlari. Tekshirilmaydigan narsa: rasm savol so'ragan miqdorni ko'rsatishi (faqat rasm har bir namunada to'g'ri chizilishi isbotlanadi).

## P4b holati (2026-12-08)

Ishlaydi va test qilingan: parametrik `topic_activity` (`variables`/`constraints`/`bindings`), `responseSpec` (numeric, fraction), server tomonidagi `activity_instances` (seed saqlanadi, javob o'quvchiga yuborilmaydi, baholash seed'dan qayta hisoblab), "Boshqa masala" (`POST /activities/{id}/instances`), importda 20 namunada rasm bilan javob kesishmasi (`BINDING_ANSWER_MISMATCH`, `UNIT_MISMATCH`). Namuna: `docs/guides/examples/generated-triangle.visual.json`.

Hali yo'q: boshqa `responseSpec` turlari (selection, matching, ordering, number_line_point, angle_measure, geometry_construction, cube_projection), parametrik explore rejimi (jonli o'zgartirish), mastery'ga hissa (Samandar javobini kutyapman). Brauzerda qo'lda ochib ko'rilmagan.

## 4. Hajm haqida ochiq gap

Bu o'nlab komponent, baholash, Studio va media ishidan iborat; spec o'zi ham "demo bilan cheklanma" deydi. Men uni bosqichma-bosqich PR qilaman, har birini siz merge qilasiz. Hammasi bir sessiyada tugamaydi: har bosqich oxirida ZIP'ga qo'shiladigan hujjatlar (capabilities.json va boshqalar) faqat o'sha paytgacha haqiqatan ishlagan narsani "implemented" deb ko'rsatadi.

## 5. Spec bilan ziddiyat va tushunmovchiliklar

- Spec "9 step", mavjud kod 10 gacha ruxsat beradi, importer esa matn qadami bilan birga 10 ga yetkazadi. v1 talabini saqlaymiz (kontent AIga 9 deymiz).
- Spec v1 handoff schema'da `externalRef` faqat `^[a-z0-9]+(-[a-z0-9]+)*$`; asosiy savollar uchun 3 dan 64 belgi. Ikkalasi adapterda alohida tekshiriladi.
- v1 handoff faqat `school-maths`/`grade-5` uchun (schema `const`); ichki validator kursni DB'dan tekshiradi, hardcode qilmaydi.

## P6 holati: Studio (2026-12-08)

Ishlaydi va haqiqiy brauzerda sinalgan (`tests/e2e/specs/studio.visuals.spec.ts`, API: `test/studio-visuals.e2e.test.ts`): mavzu sahifasidan "Interaktiv mashqlar" ro'yxati va muharrir; 26 komponentning har biri uchun tayyor namuna (`apps/studio/lib/starters.json`, hujjatdagi namunalar bilan testda solishtiriladi); sozlamalar formasi (son, belgi, ikki tilli matn, ichki JSON), savol matni uz/ru, format 2 maydonlari (`variables`, `constraints`, `bindings`, `responseSpec`, `explore`) JSON sifatida; yozish paytida API tekshiruvi (importdagi kod bilan bir xil) va muammolar kodi bilan; jonli ko'rinish o'quvchi ilovasining o'zining komponentlari bilan (har tilda); parametrik mashqning 20 varianti (uz/ru, parametrlar, to'g'ri javob faqat muallifga); qoralama saqlash, tekshiruvga yuborish, tasdiqlash (to'rt ko'z: muallif o'zini tasdiqlay olmaydi, `adminSelfReview` yoqiq bo'lsa admin mumkin), nashr (`interactive.requireReview: true` bo'lsa faqat tasdiqlangan). Nashr qilingan mashqni o'zgartirish yangi nashr (revision) yaratadi.

Cheklov: slayderli (`explore`) mashqda ko'rinish boshlang'ich holatda, slayderlar jonli ishlamaydi (o'quvchi ilovasida ishlaydi). Importni Studio'dan yuklash (fayl tanlash) yo'q: import CLI orqali. `questionRef` bog'lanishi shu mavzuning savollari bilan tekshiriladi.

## O'quvchi ekrani: brauzer testlari (2026-12-08)

`tests/e2e/specs/web.activities.spec.ts`: 26 komponentning har biri (namunalar `docs/contracts/examples/components` dan) va yana 4 tur (parametrik masala + "Boshqa masala", bitta tanlov, tartiblash, slayderli explore) o'quvchi ekranida, desktop (1280), planshet (Galaxy Tab S4) va telefon (Pixel 7) o'lchamlarida, o'zbek va rus tillarida. Har biri uchun: rasm config'dagi sonlar bilan chizilgan (matn muqobili tekshiriladi), ekranga sig'adi (yonga aylantirish yo'q), noto'g'ri javob rad etiladi, to'g'risi serverda qabul qilinadi, brauzerga kalit (`expectedAnswer`, `responseSpec`, `itemIds`, `correctWhen`, `tolerance`, `variables`...) bormaydi, mavzu "learning" holatiga o'tadi. Telefonda va planshetda bosish (tap), desktopda klaviatura. Funksiya o'chiq bo'lsa nashr qilingan mashqlar ham ko'rinmaydi (`web.activities-off.spec.ts`). Natija mahalliy stendda: funksiya yoqiq holda 187 test o‘tdi (sozlash + 3 ekran × 2 til × (30 mashq + 1 accessibility)), o‘chiq holda `web.activities-off` va butun qolgan to‘plam o‘tdi.

Testlar topgan va tuzatilgan xatolar: (1) rasmlarda birliklar xalqaro kod bilan chiqardi ("cm"): endi o'zbekchada "sm", ruschada "см", "мл", "км" va h.k., o'nli kasr vergul bilan ("2,5"); (2) qurish (geometry_constructor) to'rida bosilgan nuqtaning y koordinatasi teskari olinardi (pastga bosilsa 12 chiqardi): tuzatildi va `gridPointAt` unit testi qo'shildi.
