# MathPath: 5-sinf kontent yaratish uchun prompt (v3)

Versiya: 3. Holat: faqat shu faylda "ishlaydi" deb yozilgan formatlar platformada qabul qilinadi. Tekshiruv dasturi (importer) yuqoridagi buyruqlar bilan ishlaydi. Bu faylni to'liq o'qing, keyin darslikni (PDF yoki matn) va `grade-5-manifest.json` ni biriktiring.

---

## 0. Qisqa mazmun

Siz har bir **bob** uchun ikkita fayl tayyorlaysiz:

1. `NN-bob-slug.json`: asosiy kontent (mavzu matni, video ssenariy, savol shablonlari). Format: `schemaVersion: 1`.
2. `NN-bob-slug.visual.json`: interaktiv va grafik mashqlar. Format: `handoffVersion: 1`.

Fayl nomi `grade-5-manifest.json` dagi `fileName` bilan bir xil; sidecar nomi shu nomning `.json` o'rniga `.visual.json` bilan tugagani. Slug'lar manifestdan olinadi va o'zgartirilmaydi.

Tayyorlik mezoni (bob tayyor hisoblanadi, agar):

- `import-content --check NN-bob.json --visual NN-bob.visual.json` xatosiz (exit 0) tugasa;
- bobdagi mavzular soni va slug'lari manifestga aynan teng bo'lsa;
- har mavzuda 17 va undan ko'p savol shabloni bo'lsa.

## 1. Platformaning hozirgi holati (halol)

| Imkoniyat                                                               | Holat                                                                                                      |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Asosiy kontent (`schemaVersion: 1`), savollar, matn qadami              | Ishlaydi, o'quvchi ekranida ko'rinadi                                                                      |
| `.visual.json` fayllarini tekshirish va qoralama sifatida import qilish | Ishlaydi                                                                                                   |
| Interaktiv mashqlarni o'quvchi ekranida ko'rsatish va serverda baholash | Ishlab chiqilmoqda, hozircha ko'rinmaydi. Siz yaratgan sidecar saqlanadi va tayyor bo'lganda ishga tushadi |
| `handoffVersion: 2` (savol bilan bog'lanadigan dinamik grafiklar)       | Hali yo'q. **Yozmang.**                                                                                    |
| Video fayllar                                                           | Videoni siz yaratmaysiz, faqat ssenariy yozasiz                                                            |

Shuning uchun: sidecar'da faqat quyidagi 19 komponent va 4-bo'limdagi qoidalar bo'yicha yozing. Yangi komponent nomi, yangi maydon yoki `question_visual` bilan dinamik savol bog'lash o'ylab topmang: tekshiruv ularni rad etadi.

## 2. Umumiy qoidalar

1. Darslik faqat mavzular, o'quv maqsadlari va tushunchalar manbasi. Matn, masala va rasmlarni ko'chirmang. Hammasi original bo'lsin.
2. Matematik jihatdan xatosiz bo'ling. Har bir javobni mustaqil qayta hisoblang. Tekshiruv dasturi ham `expectedAnswer` ni qayta hisoblaydi va mos kelmasa rad etadi.
3. Til: har bir matn `uz-Latn` va `ru` da, mazmuni bir xil. Yoshga mos, qisqa gaplar, O'zbekiston muhiti.
4. Hamma matn oddiy matn: HTML va Markdown yo'q. Formula faqat `$...$` ichidagi LaTeX.
5. Faylda noma'lum maydon bo'lmasin: ortiqcha maydon xato hisoblanadi.
6. Hech narsani to'qib chiqarmang: noma'lum `questionRef`, mavjud bo'lmagan video sahnasi yoki o'zingiz o'ylagan komponent nomi yozmang.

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

Faqat uchta tur: `numeric` (yozma javob), `single_choice` (bitta to'g'ri), `multiple_choice` (bir nechta to'g'ri). Moslashtirish va tartiblash savollari hozircha yo'q.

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

## 4. Sidecar: interaktiv mashqlar (`handoffVersion: 1`)

```json
{
  "handoffVersion": 1,
  "trackSlug": "school-maths",
  "courseSlug": "grade-5",
  "chapterSlug": "triangle-area",
  "assets": [ { ... }, { ... } ]
}
```

`trackSlug`, `courseSlug`, `chapterSlug` asosiy fayldagi bilan **aynan bir xil**. `assets`: 1 dan 500 gacha.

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

- `externalRef`: kichik lotin harflari, raqam va tire, **3 dan 80 belgigacha**, butun bob bo'yicha noyob, hech qachon asosiy fayldagi savol `externalRef` bilan bir xil emas. Qayta yaratganda o'zgarmaydi.
- `topicSlug`: shu bobdagi mavzu slug'i.
- `prompt`: ikkala til majburiy, har biri 1 dan 2000 belgigacha. Javobni oshkor qilmasin.
- Har mavzuga odatda 1 dan 3 tagacha asset; faqat pedagogik foyda bo'lsa.

`placement`:

| Qiymat            | Qachon                                                | Qo'shimcha maydon                                                                         | `mode`                             |
| ----------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------- |
| `topic_activity`  | Mavzuga bog'langan mustaqil mashq. **Asosiy tanlov.** | yo'q                                                                                      | `explore`, `answer` yoki `display` |
| `video_visual`    | Video ssenariyning aniq sahnasiga rasm                | `sceneStartSecond`: asosiy fayldagi `videoScript.scenes[].startSecond` qiymatlaridan biri | faqat `display`                    |
| `question_visual` | Faqat **o'zgarmas** (`variables` bo'sh) savolga rasm  | `questionRef`: shu mavzudagi savolning `externalRef`                                      | faqat `display`                    |

O'zgaruvchan sonli savolga `question_visual` yozmang: rad etiladi.

`mode`:

- `explore`: o'quvchi sinab ko'radi, baholanmaydi. `expectedAnswer` **yozmang**.
- `display`: faqat ko'rsatish. `expectedAnswer` **yozmang**.
- `answer`: sonli javob. `expectedAnswer` **majburiy**. Faqat quyidagi 12 komponentda: `place_value`, `number_line`, `fraction_operation`, `decimal_grid`, `step_solver`, `triangle_area`, `composite_area`, `cube_volume`, `percentage_grid`, `average_balance`, `angle_explorer`, `protractor`.

`expectedAnswer`: `{ "value": son, "unit": "..." }`. Tekshiruv uni qayta hisoblaydi:

| Komponent                      | `expectedAnswer.value`                     | `unit`                                 |
| ------------------------------ | ------------------------------------------ | -------------------------------------- |
| `triangle_area`                | base × height / 2                          | `cm2` yoki `m2` (config `unit` ga mos) |
| `composite_area`               | attached: w×h + w×t/2; cutout: w×h − w×t/2 | `cm2` / `m2`                           |
| `cube_volume`                  | length × width × height                    | `cm3` / `m3`                           |
| `fraction_operation`           | a/b (amal) c/d, o'nli kasr ko'rinishida    | yozilmaydi                             |
| `decimal_grid`                 | filled / parts                             | yozilmaydi                             |
| `percentage_grid`              | percent                                    | yozilmaydi                             |
| `average_balance`              | qiymatlarning o'rtachasi                   | yozilmaydi                             |
| `angle_explorer`, `protractor` | angle                                      | `degree`                               |
| `step_solver`                  | ifodaning qiymati                          | yozilmaydi                             |
| `number_line`                  | `target` (u config'da bo'lishi shart)      | yozilmaydi                             |
| `place_value`                  | `number`                                   | yozilmaydi                             |

Davriy kasr (masalan 1/3) bilan javob yozmang: javob chekli o'nli kasr bo'ladigan sonlarni tanlang.

### 4.2. 19 komponentning `config` shakli

Hamma `config` qat'iy: faqat quyidagi maydonlar, hammasi majburiy (aniq "ixtiyoriy" deyilganlardan tashqari).

| Komponent                | `config`                                                                                                         | Qoidalar                                                                                                                                                                                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `place_value`            | `{ "number": 7004035, "showExpanded": true }`                                                                    | `number` butun, 1 dan 10 000 000 gacha                                                                                                                                                                                                                                                     |
| `number_line`            | `{ "min": 0, "max": 10, "ticks": 10, "target": 7 }`                                                              | `min < max`; `ticks` 1–100 (teng oraliqlar soni); `target` ixtiyoriy, chegarada va belgi (tick) ustida                                                                                                                                                                                     |
| `fraction_model`         | `{ "shape": "circle", "parts": 8, "target": [3, 8] }`                                                            | `shape`: `circle`/`bar`; `target[1]` = `parts`; 0 ≤ `target[0]` ≤ `parts`; `parts` 2–100                                                                                                                                                                                                   |
| `fraction_operation`     | `{ "a": 1, "b": 4, "c": 1, "d": 2, "operation": "add" }`                                                         | `operation`: `add`/`subtract`/`multiply`/`divide`; hammasi musbat butun; ayirishda natija manfiy bo'lmasin                                                                                                                                                                                 |
| `decimal_grid`           | `{ "filled": 35, "parts": 100 }`                                                                                 | `parts`: 10, 100 yoki 1000; `filled` ≤ `parts`                                                                                                                                                                                                                                             |
| `step_solver`            | `{ "expression": "2 + 3 * (4 - 1)" }`                                                                            | 3.4-bo'limdagi ifoda qoidalari; natija son bo'lsin, 0 ga bo'lish yo'q                                                                                                                                                                                                                      |
| `drag_drop`              | `{ "items": [{ "id": "a", "text": {uz,ru} }], "targets": [{ "id": "odd", "text": {uz,ru}, "itemIds": ["a"] }] }` | `id`: kichik harf, raqam, tire; har bir item **aynan bitta** targetda; noma'lum item yo'q; 1–20 ta                                                                                                                                                                                         |
| `matching_pairs`         | `{ "pairs": [{ "left": {uz,ru}, "right": {uz,ru} }] }`                                                           | 2–10 juft; chap matnlar o'zaro, o'ng matnlar o'zaro takrorlanmasin                                                                                                                                                                                                                         |
| `triangle_area`          | `{ "base": 8, "height": 6, "apexOffset": 3, "showGrid": true, "showAltitude": true, "unit": "cm" }`              | musbat `base`, `height`; `apexOffset`: chap asos uchidan balandlik oyog'igacha ishorali masofa (manfiy yoki `base` dan katta bo'lishi mumkin); `unit`: `cm`/`m`                                                                                                                            |
| `composite_area`         | `{ "rectangleWidth": 6, "rectangleHeight": 4, "triangleHeight": 3, "layout": "attached", "unit": "cm" }`         | `layout`: `attached`/`cutout`; cutout da `triangleHeight` ≤ `rectangleHeight`                                                                                                                                                                                                              |
| `cube_volume`            | `{ "length": 4, "width": 3, "height": 2, "unit": "cm" }`                                                         | har biri 1–10 butun                                                                                                                                                                                                                                                                        |
| `geometry_3d`            | `{ "cubes": [[0,0,0],[1,0,0]], "view": "isometric" }`                                                            | `[x,y,z]`, har biri 0–9; takrorlanmasin; `view`: `isometric`/`front`/`top`/`side`; 1–100 kub                                                                                                                                                                                               |
| `ratio_bar`              | `{ "parts": [2, 3], "unitValue": 4 }`                                                                            | 2 yoki 3 ta musbat butun had; `unitValue` > 0                                                                                                                                                                                                                                              |
| `percentage_grid`        | `{ "percent": 35 }`                                                                                              | 0–100 butun                                                                                                                                                                                                                                                                                |
| `average_balance`        | `{ "values": [4, 8, 6] }`                                                                                        | 2–12 ta manfiy bo'lmagan son                                                                                                                                                                                                                                                               |
| `angle_explorer`         | `{ "angle": 60, "showMeasure": true }`                                                                           | 0–180                                                                                                                                                                                                                                                                                      |
| `protractor`             | `{ "angle": 75, "showMeasure": false }`                                                                          | 1–179                                                                                                                                                                                                                                                                                      |
| `geometry_constructor`   | `{ "shape": "parallelogram", "points": [[0,0],[4,0],[5,3],[1,3]], "tolerance": 0.1 }`                            | `shape`: `triangle`(3 nuqta)/`parallelogram`/`rhombus`/`trapezoid`(4 nuqta); nuqtalar chegara bo'ylab ketma-ket; shakl aslida shu shakl bo'lishi shart (parallel tomonlar, romb tomonlari teng, trapetsiyada aynan bir juft parallel), o'z-o'zini kesmasin, bir to'g'ri chiziqda bo'lmasin |
| `quadrilateral_explorer` | `{ "shape": "rhombus", "base": 5, "height": 4, "offset": 3 }`                                                    | `shape`: `parallelogram`/`rhombus`/`trapezoid`; rombda `offset² + height² = base²`; trapetsiyada `topBase` majburiy va `base` dan farqli; boshqalarda `topBase` yozilmaydi                                                                                                                 |

`{uz,ru}` = `{ "uz-Latn": "...", "ru": "..." }`, har biri 1–2000 belgi. Sonlar -1 000 000 dan 1 000 000 gacha.

### 4.3. Bob bo'yicha tavsiya etilgan komponentlar (5-sinf)

| Bob                    | Komponentlar                                                                      |
| ---------------------- | --------------------------------------------------------------------------------- |
| 1 natural-numbers      | `place_value`, `number_line`                                                      |
| 2 four-operations      | `step_solver`, `place_value`                                                      |
| 3 fractions            | `fraction_model`, `fraction_operation`, `number_line`, `step_solver`, `ratio_bar` |
| 4 triangle-area        | `triangle_area`, `composite_area`, `geometry_constructor`                         |
| 5 volume               | `cube_volume`, `geometry_3d`                                                      |
| 6 ratios               | `ratio_bar`, `matching_pairs`                                                     |
| 7 decimal-fractions    | `decimal_grid`, `place_value`, `number_line`, `step_solver`                       |
| 8 rates                | `ratio_bar`, `step_solver`                                                        |
| 9 percentages          | `percentage_grid`, `fraction_model`, `decimal_grid`, `ratio_bar`                  |
| 10 average-value       | `average_balance`                                                                 |
| 11 angles              | `angle_explorer`, `protractor`                                                    |
| 12 triangle-properties | `geometry_constructor`, `protractor`                                              |
| 13 quadrilaterals      | `quadrilateral_explorer`, `geometry_constructor`                                  |

Grafik kerak bo'lmagan mavzuga (masalan, ba'zi so'zli masalalar) mashq qo'shmang. Grafik xizmat qilmaydigan joyga majburan komponent qo'ymang.

## 5. Chiqish va tekshirish tartibi

1. Avval bobning **rejasini** bering: mavzular ro'yxati (manifestdagi slug'lar bilan), har mavzu uchun tanlangan komponent(lar) va nima uchun. Tasdiq kuting.
2. Tasdiqdan keyin ikkita faylni bering: `NN-bob.json` va `NN-bob.visual.json`. Har biri alohida kod blokida, ichida izoh yo'q, oxirgi vergul yo'q.
3. Fayllarni Samandar quyidagi buyruq bilan tekshiradi (sizdan buyruq ishlatish talab qilinmaydi, lekin kod ishlatadigan muhitda ishlasangiz, o'zingiz ham bajaring):

```bash
node apps/api/dist/cli/import-content.js --check 04-triangle-area.json --visual 04-triangle-area.visual.json
```

Natijada `ERROR` qatorlari bo'lmasligi shart. `WARNING` qatorlari bo'lishi mumkin: ularni o'qing va sababini `notes` ga qisqa yozing (masalan `ANSWER_NOT_VERIFIED`).

4. Samandar xatolar ro'yxatini qaytarsa, **faqat shu xatolarni** tuzating, qolganini o'zgartirmang. Xato qatorida fayl, JSON yo'li (`/assets/3/config/base`), `externalRef` va sabab bor.

Xato kodlari qisqacha: `SCHEMA` (shakl noto'g'ri), `UNKNOWN_FIELD` (ortiqcha maydon), `ANSWER_MISMATCH` (javob konfigga mos emas), `UNIT_MISMATCH`, `TARGET_OUT_OF_RANGE`, `TARGET_OFF_TICK`, `SHAPE_INVALID`, `DUPLICATE_EXTERNAL_REF`, `TOPIC_NOT_FOUND`, `QUESTION_NOT_FOUND`, `SCENE_NOT_FOUND`, `FIXED_VISUAL_ON_DYNAMIC_QUESTION`, `REF_NAMESPACE_COLLISION`.

## 6. Kirish ma'lumotlari (Samandar to'ldiradi)

- Bob raqami va slug'i (manifestdan): \_\_\_\_
- Darslikning shu bobga tegishli qismi: \_\_\_\_
- Qo'shimcha talab: \_\_\_\_
