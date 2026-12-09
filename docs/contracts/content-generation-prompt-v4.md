# MathPath: 5-sinf kontent yaratish uchun prompt (v4.1)

Versiya: 4.1 (2026-12-08, v4 bilan orqaga mos; o'zgarishlar 4.9-bo'limda). Bu fayl platformaning amaldagi kodidan keyin yozilgan: bu yerda faqat haqiqatan ishlaydigan formatlar bor. Shakl uchun aniq qoida JSON Schema fayllarida (`chapter-v1.schema.json`, `visual-sidecar-v1.schema.json`, `visual-sidecar-v2.schema.json`, `assets-index.schema.json`), komponentlar ro'yxati va cheklovlari `mathpath-capabilities.json` da. Yakuniy hakam: `import-content --check` (7-bo'lim). Bu faylni to'liq o'qing, keyin darslik bo'limini va `grade-5-manifest.json` ni biriktiring.

v3 dan farqi: sidecar endi `handoffVersion: 2` ni ham qabul qiladi (o'zgaruvchan sonlar, savolga bog'langan rasm, yangi javob turlari, slayderli mashqlar), 7 ta yangi komponent, rasm va video uchun `assets-index.json`. v3 bo'yicha yozilgan fayllar o'zgarishsiz qabul qilinadi.

---

## 0. Qisqa mazmun

Har bir **bob** uchun:

1. `NN-bob-slug.json`: asosiy kontent (`schemaVersion: 1`). O'zgarmagan.
2. `NN-bob-slug.visual.json`: interaktiv mashqlar. `handoffVersion: 1` (19 komponent, o'zgarmas sonlar) yoki `handoffVersion: 2` (26 komponent va dinamik imkoniyatlar). **Bitta faylda bitta versiya.** Yangi fayllar uchun 2 ni tavsiya qilamiz.
3. (ixtiyoriy) `assets/assets-index.json` va rasm fayllari (SVG, PNG, JPEG, WebP), 6-bo'lim.

Fayl nomlari va slug'lar `grade-5-manifest.json` dan olinadi va o'zgartirilmaydi (`fileName`, `chapters[].slug`, `topics[].slug`, `isFree`).

Bob tayyor hisoblanadi, agar: `import-content --check NN.json --visual NN.visual.json` xatosiz (exit 0), mavzular soni va slug'lari manifestga teng, har mavzuda 17 va undan ko'p savol shabloni bor.

## 1. Platformaning holati (halol)

| Imkoniyat                                                             | Holat                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Asosiy kontent, savollar, matn qadami                                 | Ishlaydi, o'quvchi ekranida ko'rinadi                                                                                                                                                                                                                          |
| Sidecar tekshiruvi va qoralama sifatida import (format 1 va 2)        | Ishlaydi; qayta import xavfsiz (bir xil fayl hech narsani o'zgartirmaydi)                                                                                                                                                                                      |
| 26 komponentni chizish va serverda baholash                           | Ishlaydi. O'quvchilarga ko'rsatish Samandar `interactive.enabled` ni yoqqanda boshlanadi (hozir o'chiq)                                                                                                                                                        |
| O'zgaruvchan sonli mashqlar (`variables`, `bindings`, `responseSpec`) | Ishlaydi, har o'quvchiga server sonlarni tanlaydi                                                                                                                                                                                                              |
| Slayderli mashq (`explore`)                                           | Ishlaydi                                                                                                                                                                                                                                                       |
| Mashqlar mastery'ga ta'siri                                           | Yo'q: mashq mavzuni "o'rganilmoqda" holatiga o'tkazadi, mastery faqat testdan                                                                                                                                                                                  |
| Studio: ko'rib chiqish, 20 variant, nashr                             | Ishlaydi; nashrni Samandar qiladi                                                                                                                                                                                                                              |
| Rasm fayllari (`assets-index.json`)                                   | Ishlaydi: tekshiruv, SVG tozalash, mavzu/savol/video sahnasiga bog'lash                                                                                                                                                                                        |
| Video fayllar                                                         | Siz yaratmaysiz, faqat ssenariy yozasiz                                                                                                                                                                                                                        |
| Cheklovlar                                                            | `mathpath-capabilities.json` > `components[].notImplemented`: masalan 100% dan katta foiz, bir nechta butunli kasr modeli, o'quvchi kub qo'shishi yoki proyeksiya chizishi, yuza birliklari (sm², m²) konversiyasi yo'q. Bularni talab qiladigan mashq yozmang |

## 2. Umumiy qoidalar

1. Darslik faqat mavzular, o'quv maqsadlari va tushunchalar manbasi. Matn, masala va rasmlarni ko'chirmang. Hammasi original bo'lsin.
2. Matematik jihatdan xatosiz bo'ling. Har bir javobni mustaqil qayta hisoblang. Tekshiruv dasturi ham `expectedAnswer` ni qayta hisoblaydi va mos kelmasa rad etadi.
3. Til: har bir matn `uz-Latn` va `ru` da, mazmuni bir xil. Yoshga mos, qisqa gaplar, O'zbekiston muhiti.
4. Hamma matn oddiy matn: HTML va Markdown yo'q. Formula faqat `$...$` ichidagi LaTeX.
5. Faylda noma'lum maydon bo'lmasin: ortiqcha maydon xato hisoblanadi.
6. Hech narsani to'qib chiqarmang: noma'lum `questionRef`, mavjud bo'lmagan video sahnasi, o'zingiz o'ylagan komponent nomi yoki maydon yozmang.
7. Kod, skript, HTML, SVG ichidagi `<script>`, tashqi havola yozmang: platforma hech qanday kodni ishga tushirmaydi va bunday fayllarni rad etadi.

## 3. Asosiy fayl (`schemaVersion: 1`)

### 3.1. Tuzilma va qadamlar

`track` > `course` > `chapter` > `topic`. `course.grade` = 5. Slug: kichik lotin harflari, raqam va tire, 2 dan 60 belgigacha.

Mavzu qadamlari (`steps`) faqat quyidagilardan:

```json
{ "type": "video", "mediaId": null, "required": true }
{ "type": "practice", "minCorrect": 6, "prompt": {} }
{ "type": "mastery_test" }
{ "type": "review" }
```

- Ko'pi bilan 9 qadam. Tartib: `video`, `practice`, `mastery_test`, (ixtiyoriy) `review`.
- **`activity` qadamini asosiy faylga yozmang.** Interaktiv mashqlar faqat sidecar'da bo'ladi.
- `mediaId` doim `null`: videoni Samandar yuklaydi.
- `explanation` maydoni platformada alohida "Matn" qadamiga aylanadi.

### 3.2. Fayl shakli

```json
{
  "schemaVersion": 1,
  "track": {
    "slug": "school-maths",
    "title": { "uz-Latn": "Maktab matematikasi", "ru": "Школьная математика" }
  },
  "course": {
    "slug": "grade-5",
    "grade": 5,
    "title": { "uz-Latn": "5-sinf matematika", "ru": "Математика, 5 класс" }
  },
  "chapter": { "slug": "triangle-area", "title": { "uz-Latn": "...", "ru": "..." } },
  "topics": [
    {
      "slug": "find-triangle-area",
      "title": { "uz-Latn": "...", "ru": "..." },
      "isFree": true,
      "summary": { "uz-Latn": "...", "ru": "..." },
      "explanation": { "uz-Latn": "...", "ru": "..." },
      "videoScript": {},
      "steps": [],
      "questions": [],
      "notes": ""
    }
  ]
}
```

`isFree`: manifestdagi qiymat. `track.slug` = `school-maths`, `course.slug` = `grade-5`, `grade` = 5.

### 3.3. Savol shablonlari: turlar

Faqat uchta tur: `numeric` (yozma javob), `single_choice` (bitta to'g'ri), `multiple_choice` (bir nechta to'g'ri). Asosiy faylda moslashtirish va tartiblash savollari yo'q: ular sidecar'dagi mashqlar orqali beriladi (4.6-bo'lim).

Har bir shablon:

```json
{
  "topicSlug": "adding-like-fractions",
  "role": "practice",
  "type": "numeric",
  "difficulty": 2,
  "skills": ["add_like_fractions"],
  "externalRef": "g5-fractions-add-like-001",
  "body": {
    "variables": { "a": { "int": [1, 5] }, "b": { "int": [1, 5] }, "d": { "int": [7, 12] } },
    "constraints": ["a + b < d"],
    "stem": { "uz-Latn": "...", "ru": "..." },
    "answer": { "kind": "fraction", "expr": "(a+b)/d", "accept": ["equivalent"] },
    "distractors": [],
    "hints": [{ "uz-Latn": "...", "ru": "..." }],
    "solution": { "uz-Latn": "...", "ru": "..." }
  }
}
```

- `role`: `practice` (mustahkamlash), `mastery` (yakuniy test), `review` (takrorlash). Bu maydon faqat sizning rejangiz uchun; platforma savolni qiyinlik darajasi bo'yicha tanlaydi, shuning uchun qiyinlikni rostdan aralash qiling. Har mavzu uchun kamida: 8 ta `practice`, 6 ta `mastery`, 3 ta `review`. Qiyinlik aralash bo'lsin.
- `difficulty`: 1 (juda oson) dan 5 (qiyin) gacha.
- `skills`: mavzudagi ko'nikma nomlari, `snake_case`, 1-3 ta. Bir xil ko'nikma har doim bir xil nom bilan yozilsin.
- `externalRef`: noyob kod (3 dan 64 belgigacha), o'zingiz berasiz. Takror import qilganda shu kod bo'yicha dublikat yaratilmaydi. Butun fayl bo'ylab takrorlanmasin.
- `variables` uch xil: `{"int": [min, max]}`, `{"choice": [1, 2, 4]}`, `{"expr": "a*b"}`. Chegaralar son yoki oldingi o'zgaruvchilarga bog'liq ifoda (`"n-1"`) bo'lishi mumkin. O'zgaruvchi nomi: kichik harf bilan boshlanadi, 16 belgigacha.
- `constraints`: har biri `true/false` beradigan ifoda. Masalan `"2*k != n"`. Maksimum 20 ta.
- `stem`: savol matni. O'zgaruvchilar `{n}` ko'rinishida o'rnatiladi. Kasrni ko'rsatish uchun `\frac{{a}}{{d}}` yozing. Maksimum 2000 belgi.
- `answer` to'rt xil:
  - `{"kind":"number","expr":"...","decimals":2}` (`numeric`, son javob)
  - `{"kind":"fraction","expr":"...","accept":["equivalent","mixed_number","decimal"],"requireSimplified":false}` (`numeric`, kasr javob)
  - `{"kind":"choice","expr":"...","display":"fraction"}` yoki `"number"` (`single_choice`; noto'g'ri variantlar `distractors` ichida, 7 tagacha ifoda)
  - `{"kind":"choices","options":[{"text":{...},"correct":true}, ...]}` (`multiple_choice` yoki qo'lda yozilgan variantli `single_choice`; 2 dan 8 gacha variant)
- `distractors`: faqat `kind: "choice"` uchun. Ular o'quvchilar odatda qiladigan xatolardan kelib chiqsin (masalan, maxrajlarni ham qo'shib yuborish) va to'g'ri javobga teng bo'lmasin.
- `hints`: 0 dan 5 gacha ko'rsatma, birinchisi yengil, keyingisi aniqroq.
- `solution`: yechimning qisqa izohi (bosqichma-bosqich). Har bir savolga yozing.

### 3.4. Ifodalar (`expr`, `constraints`, `step_solver.expression`)

- Operatorlar: `+ - * / ^`, qavslar, taqqoslash `< <= > >= == !=`, mantiq `&&` va `||` (so‘z bilan `and`/`or` yozmang).
- Funksiyalar (faqat shular): `abs, floor, ceil, round, min, max, gcd, lcm, mod, numerator, denominator`.
- Hisob aniq ratsional sonlarda bajariladi: `1/3` aniq `1/3`, o'nli taxminiy emas.
- Ifoda 300 belgidan uzun bo'lmasin.
- O'zgaruvchi o'zini yoki keyin e'lon qilinganini ishlatmasin.
- Boshqa funksiya (`sqrt`, `sin`, `log`) va o'zgaruvchisiz noma'lum nomlar xatoga olib keladi.

### 3.5. Uzunlik chegaralari

- Har bir matn maydoni (stem, hint, solution, option) 2000 belgigacha. `summary` 4000 belgigacha.
- Video: 120 dan 600 soniyagacha. Ssenariy shu vaqtga sig'sin (taxminan 130 so'z/daqiqa o'qish tezligi).

### 3.6. Har bir mavzu uchun nima yaratasiz

1. **Metadata**: `slug`, `title` (uz-Latn, ru), `isFree` (har bobning birinchi mavzusi `true`, qolganlari `false`).
2. **summary**: 1-3 gap, ikki tilda: bu mavzuda nimani o'rganadi.
3. **videoScript**: video ssenariysi (3.7).
4. **steps**: 3.1 dagi shaklda, JSON.
5. **explanation**: tushuntirish matni (o'quvchi ekranida alohida "Matn" qadami bo'ladi): qisqa nazariya, 2 ta yechilgan misol, 3 ta tez-tez uchraydigan xato. Ikki tilda, oddiy matn, abzaslar orasida bo'sh qator (`\n\n`). Har til 4000 belgidan oshmasin, o'qishga 3-5 daqiqa yetarli.
6. **questions**: 3.3 dagi shablonlar (jami kamida 17 ta).
7. **notes**: Samandar uchun eslatma (ixtiyoriy): darslik bilan farq, cheklovga sig'magan g'oya, shubhali joy.

### 3.7. Video ssenariy shakli

```json
"videoScript": {
  "durationSeconds": 240,
  "scenes": [
    {
      "startSecond": 0,
      "endSecond": 25,
      "visual": { "uz-Latn": "Ekranda: bo'linmagan pitsa.", "ru": "На экране: целая пицца." },
      "narration": { "uz-Latn": "...", "ru": "..." }
    }
  ]
}
```

Tuzilma: (1) qiziqtiruvchi savol yoki holat (15-30 s), (2) asosiy g'oya rasm bilan (60-90 s), (3) bir yoki ikki yechilgan misol (60-90 s), (4) xulosa va keyingi qadam (15-30 s). `narration` aynan diktor o'qiydigan matn bo'lsin. Sahnalar vaqt bo'yicha uzluksiz bo'lsin, oxirgi `endSecond` = `durationSeconds`, 120-600 oralig'ida.

### 3.8. O'zini tekshirish

Faylni bermasdan oldin har bir savol shabloni uchun o'zingiz tekshiring:

1. Chegaralardan kamida 5 ta turli qiymat tanlang (eng kichik, eng katta, o'rtadagi). Har safar `constraints` bajariladimi, javob musbat/butun/mantiqiy ekanmi?
2. Maxraj 0 ga teng bo'lib qolmaydimi? Bo'lishda natija kutilgan ko'rinishdami?
3. `distractors` to'g'ri javobga teng chiqmaydimi va bir-biriga teng emasmi?
4. `stem` ichidagi har bir `{...}` e'lon qilingan o'zgaruvchi yoki to'g'ri ifodami?
5. `solution` va `hints` har qanday qiymatda to'g'ri qoladimi? (Aniq sonni yozib qo'ymang, `{a}` ishlating.)
6. Har bir savol uz-Latn va ru ikkala tilda bormi, mazmuni bir xilmi?
7. Videoning umumiy vaqti 120-600 s oralig'idami, `steps` 9 tadan oshmaydimi, ichida `activity` yo'qmi?

Tekshiruvdan o'tmagan savolni yozmang. Oxirida `notes` ga "tekshirildi" va topilgan muammolarni qisqa yozing.

## 4. Sidecar: interaktiv mashqlar

```json
{
  "handoffVersion": 2,
  "trackSlug": "school-maths",
  "courseSlug": "grade-5",
  "chapterSlug": "triangle-area",
  "assets": [ { ... } ]
}
```

`trackSlug`, `courseSlug`, `chapterSlug` asosiy fayldagi bilan **aynan bir xil**. `assets`: 1 dan 500 gacha. `handoffVersion: 1` faylda 4.4 dagi 7 komponent va 4.5–4.7 dagi maydonlar **taqiqlangan** (`COMPONENT_NEEDS_V2`, `UNKNOWN_FIELD`).

### 4.1. Har bir asset

```json
{
  "externalRef": "g5-find-triangle-area-visual-001",
  "topicSlug": "find-triangle-area",
  "component": "triangle_area",
  "placement": "topic_activity",
  "mode": "answer",
  "prompt": { "uz-Latn": "Uchburchakning yuzini toping.", "ru": "Найдите площадь треугольника." },
  "config": {
    "base": 8,
    "height": 6,
    "apexOffset": 3,
    "showGrid": true,
    "showAltitude": true,
    "unit": "cm"
  },
  "expectedAnswer": { "value": 24, "unit": "cm2" },
  "notes": "ixtiyoriy, 2000 belgigacha"
}
```

- `externalRef`: kichik lotin harflari, raqam va tire, 3 dan 80 belgigacha, kurs bo'yicha noyob, asosiy fayldagi savol `externalRef` bilan bir xil emas. Qayta yaratganda **o'zgarmaydi** (shu kod bo'yicha qayta import yangilaydi).
- `topicSlug`: shu bobdagi mavzu slug'i. `prompt`: ikki til majburiy, javobni oshkor qilmasin.
- Har mavzuga odatda 1 dan 3 tagacha asset, faqat pedagogik foyda bo'lsa.

`placement`:

| Qiymat            | Qachon                                        | Qo'shimcha maydon                                                                  | `mode`                         |
| ----------------- | --------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------ |
| `topic_activity`  | Mavzuning mustaqil mashqi. **Asosiy tanlov.** | yo'q                                                                               | `explore`, `answer`, `display` |
| `video_visual`    | Video ssenariyning sahnasiga rasm             | `sceneStartSecond`: asosiy fayldagi `videoScript.scenes[].startSecond` lardan biri | faqat `display`                |
| `question_visual` | Savolga rasm                                  | `questionRef`: shu mavzudagi savolning `externalRef`                               | faqat `display`                |

Format 1 da `question_visual` faqat o'zgarmas (`variables` bo'sh) savolga. Format 2 da o'zgaruvchan savolga ham bo'ladi, lekin **`bindings` majburiy** (4.5): rasm har o'quvchining sonlari bilan chiziladi.

`mode`:

- `explore`: o'quvchi sinab ko'radi. `drag_drop`, `matching_pairs`, `geometry_constructor` explore rejimida ham **baholanadi** (kalit `config` da, o'quvchiga yuborilmaydi).
- `display`: faqat ko'rsatish.
- `answer`: javob beriladi. Javob manbai **bittasi**: `expectedAnswer` (o'zgarmas son) yoki `responseSpec` (format 2). Ikkalasi birga xato (`ANSWER_SOURCE`).

`expectedAnswer` (`{ "value": son, "unit": "..." }`) tekshiruvda qayta hisoblanadi:

| --- | --- | --- |
| `triangle_area` | `{ "base": 8, "height": 6, "apexOffset": 3, "showGrid": true, "showAltitude": true, "unit": "cm" }` | musbat `base`, `height`; `apexOffset`: asosning chap uchi A dan balandlik oyog'igacha asos chizig'i bo'ylab ishorali masofa (0 = A ostida, `base` = B ostida, manfiy yoki `base` dan katta = tashqarida, o'tmas burchakli); `unit`: `cm`/`m`. `showAltitude`: faqat uzuq balandlik chizig'i (oyog'i tashqarida bo'lsa asosning uzuq davomi ham). Ixtiyoriy (v4.1): `showBaseLabel` (standart `true`), `showHeightLabel` (standart = `showAltitude`). Ekran o'quvchi matni faqat chizilgan sonlarni aytadi. Balandlik qayerdan o'tishi so'ralsa `showAltitude: false` qo'ying: endi uning soni ham chizilmaydi |
| `composite_area` | attached: w×h + w×t/2; cutout: w×h − w×t/2 | `cm2` / `m2` |
| `cube_volume` | length × width × height | `cm3` / `m3` |
| `fraction_operation` | a/b (amal) c/d, o'nli kasr ko'rinishida | yozilmaydi |
| `decimal_grid` | filled / parts | yozilmaydi |
| `percentage_grid` | percent | yozilmaydi |
| `average_balance` | qiymatlarning o'rtachasi | yozilmaydi |
| `angle_explorer`, `protractor` | angle | `degree` |
| `step_solver` | ifodaning qiymati | yozilmaydi |
| `number_line` | `target` (u config'da bo'lishi shart) | yozilmaydi |
| `place_value` | `{ "number": 7004035, "showExpanded": true, "view": "table", "showClasses": true }` | `number` butun, 1 dan 10 000 000 gacha. Ixtiyoriy (v4.1): `view`: `table` (xona jadvali) yoki `expanded` (yoyilgan yozuv); berilmasa answer rejimida `expanded`, boshqalarida `table`. `showClasses: true` jadval ustida birlar/minglar/millionlar sinfini ko'rsatadi. Answer rejimida o'quvchiga son emas, faqat xonalardagi raqamlar boradi; o'rtadagi nollar saqlanadi |

Davriy kasr (masalan 1/3) bilan javob yozmang: javob chekli o'nli kasr bo'ladigan sonlarni tanlang.

7 yangi komponent (format 2) uchun ham shu tartib:

| Komponent             | Javob                                                                                                             | `unit`                                                                                                                                                                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data_chart`          | `{ "chart": "bar", "categories": [{ "label": {uz,ru}, "value": 12 }], "iconValue": 5, "ask": { "type": "max" } }` | `chart`: `bar`/`line`/`pictogram`; 2–12 kategoriya, qiymat ≥ 0; `iconValue` faqat pictogram uchun; `ask` faqat `answer` rejimida va majburiy. Ixtiyoriy (v4.1): `showValueLabels: true` — har ustun/nuqta ustida qiymati (faqat bar va line; `ask.type` `value`/`max`/`min` bo'lsa ruxsat yo'q, chunki javobni yozib qo'yadi) |
| `coordinate_plot`     | `ask`: `x`, `y` (point), `distance_x`, `distance_y` (point va other orasidagi masofa)                             | yozilmaydi                                                                                                                                                                                                                                                                                                                    |
| `angle_relationships` | complementary: 90 − angle; supplementary va vertical_adjacent: 180 − angle; vertical_opposite: angle              | `degree`                                                                                                                                                                                                                                                                                                                      |
| `polygon_angles`      | sum: (n−2)·180; regular: (n−2)·180/n; missing: yig'indi − ma'lum burchaklar                                       | `degree`                                                                                                                                                                                                                                                                                                                      |
| `unit_conversion`     | `{ "quantity": "length", "from": "km", "to": "m", "value": 2.5 }`                                                 | length: mm, cm, dm, m, km; mass: g, kg, t; volume: ml, cm3, l, dm3, m3 (v4.1: cm3, dm3, m3 qo'shildi); time: s, min, h. Natija chekli o'nli kasr                                                                                                                                                                              |
| `rate_table`          | bo'sh (`total: null`) qatorning jami = miqdor × ma'lum jami / ma'lum miqdor; aynan bitta bo'sh qator              | yozilmaydi                                                                                                                                                                                                                                                                                                                    |
| `liquid_volume`       | `filled`                                                                                                          | `unit`                                                                                                                                                                                                                                                                                                                        |

Davriy kasr (1/3 kabi) bilan javob yozmang.

### 4.3. Komponentlarning `config` shakli: 19 ta asosiy (format 1 va 2)

Hamma `config` qat'iy: faqat quyidagi maydonlar, hammasi majburiy (aniq "ixtiyoriy" deyilganlardan tashqari).

| Komponent                | `config`                                                                                                         | Qoidalar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `place_value`            | `{ "number": 7004035, "showExpanded": true }`                                                                    | `number` butun, 1 dan 10 000 000 gacha                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `number_line`            | `{ "min": 0, "max": 10, "ticks": 10, "target": 7 }`                                                              | `min < max`; `ticks` 1–100 (teng oraliqlar soni); `target` ixtiyoriy, chegarada va belgi (tick) ustida                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `fraction_model`         | `{ "shape": "circle", "parts": 8, "target": [3, 8] }`                                                            | `shape`: `circle`/`bar`; `target[1]` = `parts`; 0 ≤ `target[0]` ≤ `parts`; `parts` 2–100                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `fraction_operation`     | `{ "a": 1, "b": 4, "c": 1, "d": 2, "operation": "add" }`                                                         | `operation`: `add`/`subtract`/`multiply`/`divide`; hammasi musbat butun; ayirishda natija manfiy bo'lmasin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `decimal_grid`           | `{ "filled": 35, "parts": 100 }`                                                                                 | `parts`: 10, 100 yoki 1000; `filled` ≤ `parts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `step_solver`            | `{ "expression": "2 + 3 * (4 - 1)" }`                                                                            | 3.4-bo'limdagi ifoda qoidalari; natija son bo'lsin, 0 ga bo'lish yo'q                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `drag_drop`              | `{ "items": [{ "id": "a", "text": {uz,ru} }], "targets": [{ "id": "odd", "text": {uz,ru}, "itemIds": ["a"] }] }` | `id`: kichik harf, raqam, tire; har bir item **aynan bitta** targetda; noma'lum item yo'q; 1–20 ta                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `matching_pairs`         | `{ "pairs": [{ "left": {uz,ru}, "right": {uz,ru} }] }`                                                           | 2–10 juft; chap matnlar o'zaro, o'ng matnlar o'zaro takrorlanmasin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `triangle_area`          | `{ "base": 8, "height": 6, "apexOffset": 3, "showGrid": true, "showAltitude": true, "unit": "cm" }`              | musbat `base`, `height`; `apexOffset`: chap asos uchidan balandlik oyog'igacha ishorali masofa (manfiy yoki `base` dan katta bo'lishi mumkin); `unit`: `cm`/`m`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `composite_area`         | `{ "rectangleWidth": 6, "rectangleHeight": 4, "triangleHeight": 3, "layout": "attached", "unit": "cm" }`         | `layout`: `attached`/`cutout`; cutout da `triangleHeight` ≤ `rectangleHeight`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `cube_volume`            | `{ "length": 4, "width": 3, "height": 2, "unit": "cm" }`                                                         | har biri 1–10 butun                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `geometry_3d`            | `{ "cubes": [[0,0,0],[1,0,0]], "view": "isometric" }`                                                            | `[x,y,z]`, har biri 0–9; takrorlanmasin; `view`: `isometric`/`front`/`top`/`side`; 1–100 kub. v4.1: `answer` rejimi bor: javob = kubchalar soni, faqat `isometric` ko'rinishda (old/ust/yon ko'rinish kublarni yashiradi)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ratio_bar`              | `{ "parts": [2, 3], "unitValue": 4 }`                                                                            | 2 yoki 3 ta musbat butun had; `unitValue` > 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `percentage_grid`        | `{ "percent": 35 }`                                                                                              | 0–100 butun                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `average_balance`        | `{ "values": [4, 8, 6] }`                                                                                        | 2–12 ta manfiy bo'lmagan son                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `angle_explorer`         | `{ "angle": 60, "showMeasure": true }`                                                                           | 0–180                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `protractor`             | `{ "angle": 75, "showMeasure": false }`                                                                          | 1–179                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `geometry_constructor`   | `{ "shape": "parallelogram", "points": [[0,0],[4,0],[5,3],[1,3]], "tolerance": 0.1 }`                            | `shape`: `triangle`(3 nuqta)/`parallelogram`/`rhombus`/`trapezoid`(4 nuqta); nuqtalar chegara bo'ylab ketma-ket; shakl aslida shu shakl bo'lishi shart, o'z-o'zini kesmasin, bir to'g'ri chiziqda bo'lmasin. Baholash (v4.1): standart `match: "congruent"` — o'quvchi aynan shu shaklni (istalgan joyda, burilgan, ko'zgu aksi) chizishi kerak; yuzasi teng boshqa shakl qabul qilinmaydi. `allowRotation: false` asosni gorizontal talab qiladi, `allowReflection: false` ko'zgu aksini rad etadi. `match: "conditions"` + `conditions` (`base`, `height`, `apexOffset`, `footPosition`: `inside`/`outside`/`vertex` — uchburchak; `side` — parallelogramm; `topBase` — trapetsiya): shu shartlarga mos har qanday shakl. Asos = 0- va 1-nuqtalar orasidagi tomon. `tolerance` barcha uzunliklar uchun katak birligida. Ikkala rejimda ham buzilgan, takroriy nuqtali va o'z-o'zini kesuvchi shakl rad etiladi |
| `quadrilateral_explorer` | `{ "shape": "rhombus", "base": 5, "height": 4, "offset": 3 }`                                                    | `shape`: `parallelogram`/`rhombus`/`trapezoid`; rombda `offset² + height² = base²`; trapetsiyada `topBase` majburiy va `base` dan farqli; boshqalarda `topBase` yozilmaydi                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

`{uz,ru}` = `{ "uz-Latn": "...", "ru": "..." }`, har biri 1–2000 belgi. Sonlar -1 000 000 dan 1 000 000 gacha.

### 4.4. 7 yangi komponent (faqat format 2)

| Komponent             | `config`                                                                                                                                                                 | Qoidalar                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `data_chart`          | `{ "chart": "bar", "categories": [{ "label": {uz,ru}, "value": 12 }], "iconValue": 5, "ask": { "type": "max" } }`                                                        | `chart`: `bar`/`line`/`pictogram`; 2–12 kategoriya, qiymat ≥ 0; `iconValue` faqat pictogram uchun; `ask` faqat `answer` rejimida va majburiy |
| `coordinate_plot`     | `{ "xMin": 0, "xMax": 10, "yMin": 0, "yMax": 10, "showGrid": true, "connect": false, "points": [{ "label": "A", "x": 2, "y": 3 }], "ask": { "type": "y", "point": 0 } }` | `xMin`/`yMin` −20..0, `xMax`/`yMax` 1..20 butun; 1–10 nuqta, chegarada; yorliq 1–4 belgi, takrorlanmasin; funksiya grafigi yo'q              |
| `angle_relationships` | `{ "relation": "supplementary", "angle": 65, "showMeasure": true }`                                                                                                      | `relation`: `complementary` (angle < 90), `supplementary`, `vertical_opposite`, `vertical_adjacent`; 0 < angle < 180                         |
| `polygon_angles`      | `{ "kind": "missing", "sides": 4, "knownAngles": [90, 85, 100] }`                                                                                                        | `kind`: `missing`/`regular`/`sum`; `sides` 3–8; `missing` da aynan sides−1 ta burchak, natija 0 dan katta va 180 dan kichik                  |
| `unit_conversion`     | `{ "quantity": "length", "from": "km", "to": "m", "value": 2.5 }`                                                                                                        | length: mm, cm, dm, m, km; mass: g, kg, t; volume: ml, l; time: s, min, h. Natija chekli o'nli kasr                                          |
| `rate_table`          | `{ "quantityLabel": {uz,ru}, "totalLabel": {uz,ru}, "rows": [{ "quantity": 2, "total": 30 }, { "quantity": 5, "total": null }] }`                                        | 2–6 qator; qatorlar proporsional (jami/miqdor bir xil); answer rejimida aynan bitta `total: null`, boshqa rejimda bo'sh qator yo'q           |
| `liquid_volume`       | `{ "shape": "beaker", "capacity": 500, "filled": 350, "unit": "ml", "ticks": 10 }`                                                                                       | `shape`: `cylinder`/`beaker`; `filled` ≤ `capacity`; `filled` shkala bo'linmasiga tushsin (capacity/ticks ga karrali); `ticks` 2–20          |

Eslatma: `liquid_volume` da suv sathi shkaladan o'qiladi. v4.1: answer rejimida `filled` o'quvchiga yuborilmaydi, faqat sath ulushi (masalan 0,7) boradi; o'quvchi shkaladan o'qiydi.

### 4.5. Format 2: `variables`, `constraints`, `bindings`

Bitta mashq uchun sonlar **bir manbadan** olinadi: server har o'quvchiga `variables` dan sonlarni tanlaydi (`constraints` bajarilguncha), rasm `bindings` orqali shu sonlar bilan chiziladi, javob `responseSpec` orqali shu sonlardan hisoblanadi.

```json
{
  "externalRef": "g5-find-triangle-area-visual-001",
  "topicSlug": "find-triangle-area",
  "component": "triangle_area",
  "placement": "topic_activity",
  "mode": "answer",
  "prompt": {
    "uz-Latn": "Asosi {b} sm, balandligi {h} sm. Yuzini toping.",
    "ru": "Основание {b} см, высота {h} см. Найдите площадь."
  },
  "config": {
    "base": 8,
    "height": 6,
    "apexOffset": 3,
    "showGrid": false,
    "showAltitude": true,
    "unit": "cm"
  },
  "variables": { "b": { "int": [4, 12] }, "h": { "int": [3, 10] } },
  "constraints": ["mod(b * h, 2) == 0"],
  "bindings": [
    { "path": "/base", "expr": "b" },
    { "path": "/height", "expr": "h" }
  ],
  "responseSpec": { "type": "numeric", "expr": "b * h / 2", "unit": "cm2" }
}
```

- `variables` va `constraints`: asosiy fayldagi savol bilan bir xil sintaksis (3.3, 3.4). Faqat `topic_activity` da. `question_visual` da o'zgaruvchilar savolning o'zidan olinadi, `variables` yozilmaydi.
- `config` dagi sonlar "namuna" qiymat: tekshiruv va Studio ko'rinishi uchun; o'quvchi bog'langan qiymatlarni ko'radi.
- `bindings`: `path` faqat quyidagi ro'yxatdan (`BINDING_PATH`), `expr` 3.4 dagi ifoda; 1–12 ta.
- Matnlarda `{ifoda}`: `prompt`, `drag_drop`/`matching_pairs` matnlari va `responseSpec` variantlari ichida (`{b}`, `{b * h / 2}`).
- Tekshiruv 20 ta namuna (`v2-0`..`v2-19`) chiqaradi: har birida rasm qoidalarga mos chizilishi va rasmdagi javob `responseSpec` javobiga teng bo'lishi shart (`BINDING_INSTANCE_INVALID`, `BINDING_ANSWER_MISMATCH`, `UNIT_MISMATCH`).

| Komponent                                                   | Bog'lanadigan `path`                                     |
| ----------------------------------------------------------- | -------------------------------------------------------- |
| `place_value`                                               | `/number`                                                |
| `number_line`                                               | `/min`, `/max`, `/ticks`, `/target`                      |
| `fraction_model`                                            | `/parts`, `/target/0`, `/target/1`                       |
| `fraction_operation`                                        | `/a`, `/b`, `/c`, `/d`                                   |
| `decimal_grid`                                              | `/filled`, `/parts`                                      |
| `triangle_area`                                             | `/base`, `/height`, `/apexOffset`                        |
| `composite_area`                                            | `/rectangleWidth`, `/rectangleHeight`, `/triangleHeight` |
| `cube_volume`                                               | `/length`, `/width`, `/height`                           |
| `ratio_bar`                                                 | `/unitValue`, `/parts/0`, `/parts/1`, `/parts/2`         |
| `percentage_grid`                                           | `/percent`                                               |
| `average_balance`                                           | `/values/0` … `/values/11`                               |
| `angle_explorer`, `protractor`, `angle_relationships`       | `/angle`                                                 |
| `geometry_constructor`                                      | `/tolerance`, `/points/0/0` … `/points/3/1`              |
| `quadrilateral_explorer`                                    | `/base`, `/height`, `/offset`, `/topBase`                |
| `data_chart`                                                | `/categories/0/value` … `/categories/11/value`           |
| `coordinate_plot`                                           | `/points/0/x` … `/points/9/y`                            |
| `polygon_angles`                                            | `/sides`, `/knownAngles/0` … `/knownAngles/6`            |
| `unit_conversion`                                           | `/value`                                                 |
| `rate_table`                                                | `/rows/0/quantity`, `/rows/0/total` … `/rows/5/total`    |
| `liquid_volume`                                             | `/capacity`, `/filled`, `/ticks`                         |
| `step_solver`, `drag_drop`, `matching_pairs`, `geometry_3d` | bog'lanmaydi                                             |

### 4.6. Format 2: `responseSpec`

| `type`                  | Shakl                                                                                                                                                          | Qayerda                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `numeric`               | `{ "type": "numeric", "expr": "b * h / 2", "unit": "cm2", "decimals": 1 }`                                                                                     | `variables` bilan `answer` rejimi                                            |
| `fraction`              | `{ "type": "fraction", "expr": "(a+b)/d", "accept": ["equivalent"], "requireSimplified": false }`                                                              | `variables` bilan `answer` rejimi                                            |
| `single_choice`         | `{ "type": "single_choice", "options": [{ "id": "acute", "text": {uz,ru}, "correctWhen": "a < 90" }, { "id": "obtuse", "text": {uz,ru}, "correct": false }] }` | `answer`; 2–6 variant; aynan bittasi to'g'ri (har namunada)                  |
| `multiple_choice`       | xuddi shunday, 2–8 variant                                                                                                                                     | `answer`; kamida bittasi to'g'ri                                             |
| `ordering`              | `{ "type": "ordering", "items": [{ "id": "a", "text": {uz,ru} }] }`                                                                                            | `answer`; to'g'ri tartibda yozing, o'quvchiga aralashtirib ko'rsatiladi; 2–8 |
| `matching`              | `{ "type": "matching" }`                                                                                                                                       | faqat `matching_pairs`, `explore`                                            |
| `drag_drop`             | `{ "type": "drag_drop" }`                                                                                                                                      | faqat `drag_drop`, `explore`                                                 |
| `geometry_construction` | `{ "type": "geometry_construction" }`                                                                                                                          | faqat `geometry_constructor`, `explore`                                      |

- Variant: `correct` (true/false) yoki `correctWhen` (sonlardan ifoda), ikkalasidan bittasi. `id`: kichik harf, raqam, tire. Variant matnlari namunalarda o'zaro takrorlanmasin (`CHOICE_INVALID`).
- `numeric`/`fraction` faqat `variables` bilan. O'zgarmas sonli `answer` mashqiga `expectedAnswer` yozing.
- `geometry_construction`: o'quvchi `config.points` dagi shaklni panjarada yasaydi; joylashuvi va nuqtalar tartibi muhim emas, shakl turi, tomonlar va yuza mos bo'lishi kerak. Berilgan shartlardan (masalan, uch tomoni bo'yicha) ixtiyoriy uchburchak yasash **yo'q**.

### 4.7. Format 2: slayderli mashq (`explore`)

```json
"mode": "explore",
"bindings": [ { "path": "/base", "expr": "b" }, { "path": "/height", "expr": "h" } ],
"explore": {
  "parameters": [
    { "name": "b", "label": { "uz-Latn": "Asos", "ru": "Основание" }, "min": 2, "max": 12, "step": 1, "initial": 8, "unit": "cm" }
  ],
  "readouts": [ { "label": { "uz-Latn": "Yuza", "ru": "Площадь" }, "expr": "b * h / 2", "unit": "cm2", "decimals": 1 } ]
}
```

1–4 slayder, 0–4 ko'rsatkich (`readouts`). `step` `max − min` ni aniq bo'lsin, slayderda 200 tadan ko'p holat bo'lmasin, `initial` slayder holatlaridan biri. `explore` bilan `variables`/`responseSpec` birga yozilmaydi, faqat `topic_activity` va `mode: "explore"`. Tekshiruv chetki, o'rta va boshlang'ich holatlarda rasm chizilishini tekshiradi (`EXPLORE_POSITION_INVALID`).

### 4.8. Bob bo'yicha komponentlar (5-sinf)

| Bob                    | Komponentlar                                                                      |
| ---------------------- | --------------------------------------------------------------------------------- |
| 1 natural-numbers      | `place_value`, `number_line`, `data_chart`                                        |
| 2 four-operations      | `step_solver`, `place_value`, `rate_table`                                        |
| 3 fractions            | `fraction_model`, `fraction_operation`, `number_line`, `step_solver`, `ratio_bar` |
| 4 triangle-area        | `triangle_area`, `composite_area`, `geometry_constructor`                         |
| 5 volume               | `cube_volume`, `geometry_3d`, `liquid_volume`, `unit_conversion`                  |
| 6 ratios               | `ratio_bar`, `rate_table`, `matching_pairs`                                       |
| 7 decimal-fractions    | `decimal_grid`, `place_value`, `number_line`, `step_solver`, `unit_conversion`    |
| 8 rates                | `rate_table`, `ratio_bar`, `step_solver`                                          |
| 9 percentages          | `percentage_grid`, `fraction_model`, `decimal_grid`, `ratio_bar`, `rate_table`    |
| 10 average-value       | `average_balance`, `data_chart`                                                   |
| 11 angles              | `angle_explorer`, `protractor`, `angle_relationships`                             |
| 12 triangle-properties | `geometry_constructor`, `polygon_angles`, `protractor`                            |
| 13 quadrilaterals      | `quadrilateral_explorer`, `geometry_constructor`, `polygon_angles`                |

Mavzu bo'yicha ro'yxat va bo'shliqlar: `coverage-matrix.json`. Grafik foyda bermaydigan joyga komponent qo'ymang.

### 4.9. v4.1 qo'shimchalari (orqaga mos)

Barcha v4 fayllar o'zgarishsiz qabul qilinadi. Yangi maydonlar ixtiyoriy:

- `place_value.view`, `place_value.showClasses`; `data_chart.showValueLabels`; `triangle_area.showBaseLabel`, `triangle_area.showHeightLabel`; `geometry_constructor.match`, `allowRotation`, `allowReflection`, `conditions`.
- `geometry_3d` answer rejimi (kubchalar soni), `unit_conversion` hajm birliklari `cm3`, `dm3`, `m3`.
- Yagona xulq o'zgarishi: `triangle_area` da `showAltitude: false` bo'lsa balandlik soni ham chizilmaydi (ilgari asos ostida chizilib, balandlik qayerdan o'tishini ochib qo'yardi). Sonni ko'rsatish kerak bo'lsa `showHeightLabel: true` yozing. `geometry_constructor` endi faqat yuza bo'yicha emas, shakl bo'yicha baholaydi.
- `angle_explorer` explore rejimida ham `showMeasure: false` hurmat qilinadi (o'lchov yozilmaydi).
- Sonlar o'quvchiga guruhlab ko'rsatiladi: `5 938 263` (5 xonadan boshlab). Matnda sonni `5938263` ko'rinishida yozing, platformaning o'zi guruhlaydi; javob `500 000` ko'rinishida yozilsa ham qabul qilinadi.
- Qayta import: o'zgarmagan fayl hech narsani o'zgartirmaydi. Savol `externalRef` larini o'zgartirmang: bazada eski ref bo'lib, faylda yangisi bo'lsa import to'xtaydi (migratsiya: `docs/guides/content-ref-migration.md`).

## 5. Namunalar

`examples/components/<komponent>.visual.json` (26 ta, `_components-demo.json` bilan tekshiriladi) va `examples/chapters/` dagi 1, 4, 5, 11-boblar juftliklari importer tekshiruvidan o'tgan. Ular sintaksis namunasi: mavzu va savollar soni to'liq emas.

## 6. Rasm va video fayllar (`assets-index.json`)

Rasm faqat haqiqatan kerak bo'lsa (chizma komponent bilan chiqmasa). Fayllar indeks bilan bir papkada:

```json
{
  "assetsIndexVersion": 1,
  "trackSlug": "school-maths",
  "courseSlug": "grade-5",
  "chapterSlug": "triangle-area",
  "assets": [
    {
      "assetRef": "triangle-height-figure",
      "fileName": "triangle-height-figure.svg",
      "contentType": "image/svg+xml",
      "sizeBytes": 812,
      "sha256": "<64 ta hex>",
      "alt": { "uz-Latn": "...", "ru": "..." },
      "links": [{ "type": "topic", "topicSlug": "find-triangle-area" }]
    }
  ]
}
```

- Turlar: `image/svg+xml`, `image/png`, `image/jpeg`, `image/webp`, `video/mp4`; kengaytma turga mos. Rasm tomoni 4096 px gacha.
- `sizeBytes` va `sha256` faylning o'zidan hisoblanadi (qo'lda to'qimang).
- `alt` ikki tilda majburiy (ko'rmaydigan o'quvchi uchun tavsif). `caption` ixtiyoriy.
- `links`: `topic` (`topicSlug`), `question` (`questionRef` = savol `externalRef`), `video_scene` (`videoAssetRef` = shu indeksdagi video, `sceneStartSecond`). Video faqat mavzuga bog'lanadi.
- SVG: faqat shakllar, matn, gradientlar. `<script>`, `on...` atributlari, `foreignObject`, tashqi havola, `style`, DOCTYPE yozmang. Tozalanadigani ogohlantirish (`SVG_CLEANED`), tozalab bo'lmaydigani xato (`SVG_REJECTED`).
- Bir `assetRef` bilan boshqa fayl yuborilsa: `MEDIA_CONFLICT`. O'zgargan rasmga yangi `assetRef` bering.

## 7. Chiqish va tekshirish tartibi

1. Avval bob **rejasi**: mavzular (manifest slug'lari), har mavzuga komponent(lar) va sababi. Tasdiq kuting.
2. Keyin fayllar: `NN-bob.json`, `NN-bob.visual.json` (va kerak bo'lsa `assets-index.json`). Har biri alohida kod blokida, izohsiz.
3. Tekshiruv (Samandar bajaradi; kod ishlatadigan muhitda o'zingiz ham):

```bash
node apps/api/dist/cli/import-content.js --check 04-triangle-area.json --visual 04-triangle-area.visual.json
node apps/api/dist/cli/import-content.js --check 04-triangle-area.json --media assets/assets-index.json
```

Shakl uchun JSON Schema (Draft 2020-12) bilan oldindan tekshirsa ham bo'ladi, lekin schema ma'noni (javobni qayta hisoblash, 20 namuna, havolalar) tekshirmaydi: yakuniy javob CLI'niki.

4. `ERROR` qatorlari bo'lmasligi shart. `WARNING` larni o'qing, sababini `notes` ga yozing.
5. Xatolar ro'yxati qaytsa, **faqat shu xatolarni** tuzating.

Asosiy xato kodlari: `SCHEMA`, `UNKNOWN_FIELD`, `COMPONENT_NEEDS_V2`, `ANSWER_SOURCE`, `ANSWER_MISMATCH`, `UNIT_MISMATCH`, `TARGET_OUT_OF_RANGE`, `TARGET_OFF_TICK`, `SHAPE_INVALID`, `DUPLICATE_EXTERNAL_REF`, `REF_NAMESPACE_COLLISION`, `TOPIC_NOT_FOUND`, `QUESTION_NOT_FOUND`, `SCENE_NOT_FOUND`, `FIXED_VISUAL_ON_DYNAMIC_QUESTION`, `BINDING_PATH`, `BINDING_UNKNOWN_VARIABLE`, `BINDING_INSTANCE_INVALID`, `BINDING_ANSWER_MISMATCH`, `CHOICE_INVALID`, `RESPONSE_SPEC_COMPONENT`, `RESPONSE_SPEC_HOST`, `EXPLORE_POSITION_INVALID`, `GENERATOR`; media: `HASH_MISMATCH`, `SIZE_MISMATCH`, `TYPE_MISMATCH`, `FILE_MISSING`, `IMAGE_TOO_LARGE`, `SVG_REJECTED`, `LINK_TOPIC_UNKNOWN`, `LINK_QUESTION_UNKNOWN`, `MEDIA_CONFLICT`.

## 8. Kirish ma'lumotlari (Samandar to'ldiradi)

- Bob raqami va slug'i (manifestdan): \_\_\_\_
- Darslikning shu bobga tegishli qismi: \_\_\_\_
- Sidecar formati (1 yoki 2): \_\_\_\_
- Qo'shimcha talab: \_\_\_\_
