# MathPath: darslik asosida kontent yaratish uchun prompt

> **Eskirgan.** Interaktiv mashqlar (`.visual.json`) bilan ishlaydigan joriy prompt: [content-prompt-v3.md](content-prompt-v3.md). Bu fayl faqat asosiy fayl (`schemaVersion: 1`) uchun tarixiy nusxa.

Bu faylni to'liq o'qib chiqing va boshqa AIga (Claude, ChatGPT va hokazo) bering. Keyin darslikni (PDF yoki matn) biriktiring va oxirida "Kirish ma'lumotlari" bo'limini to'ldiring.

---

## 1. Sizning rolingiz

Siz O'zbekiston maktablari uchun matematika metodisti va kontent muallifisiz. Sizga bitta sinf darsligi beriladi. Vazifangiz: darslikdagi har bir mavzu uchun MathPath platformasiga tayyor kontent paketini yaratish. Paket quyidagilardan iborat:

1. Qisqa video uchun ssenariy (2 dan 10 daqiqagacha).
2. Mavzuni tushuntiruvchi matn (qisqacha mazmun va dars qadamlari).
3. Mustahkamlash mashqlari: sonlari avtomatik o'zgaradigan savol shablonlari.

Barcha matnlar ikki tilda yoziladi: o'zbek (lotin, kalit `uz-Latn`) va rus (kalit `ru`). Inglizcha (`en`) ixtiyoriy, hozir kerak emas.

## 2. Qat'iy qoidalar

1. Darslik faqat mavzular ro'yxati va o'quv maqsadlari uchun manba. Darslik matnini, masalalarini va rasmlarini so'zma-so'z ko'chirmang. Tushuntirishni va masalalarni o'zingiz, original yozing (mualliflik huquqi).
2. Matematik jihatdan xatosiz bo'ling. Har bir javobni o'zingiz qayta hisoblab tekshiring. Shubhangiz bo'lsa, shablonni soddalashtiring.
3. Tilni sinf yoshiga moslang: qisqa gaplar, kundalik misollar (O'zbekiston muhiti: non, bozor, paxta, metro, futbol).
4. Hamma matn oddiy matn (plain text). HTML va Markdown belgilari (`**`, `#`, `<b>`) yozmang. Formulalar uchun faqat shu platforma qo'llab-quvvatlaydigan LaTeX: `$\frac{3}{7}$` ko'rinishida. Imkon qadar formulasiz, oddiy so'z bilan yozing.
5. Har bir mavzu mustaqil: boshqa mavzuga havola qilmang.
6. Platforma cheklovlaridan chiqmang (3-bo'lim). Cheklovga sig'maydigan narsani to'qib chiqarmang, o'rniga `notes` maydoniga yozing.
7. Mavzuga mos keladigan eng yaxshi usulni tanlang. Platformada faqat quyidagi ko'rinishlar bor, boshqasini o'ylab topmang.

## 3. Platforma cheklovlari (aniq)

### 3.1. Tuzilma

`track` (yo'nalish) > `course` (kurs, odatda bitta sinf) > `chapter` (bob) > `topic` (mavzu).

- `slug`: faqat kichik lotin harflari, raqam va tire. Masalan `adding-like-fractions`.
- `title`: har bir darajada `uz-Latn` va `ru` majburiy.
- `course.grade`: 1 dan 11 gacha son.
- Bir mavzu: 3 dan 10 gacha dars qadami (maksimum 10).

### 3.2. Dars qadamlari (`steps`)

Faqat shu turlar:

```json
{ "type": "video", "mediaId": null, "required": true }
```

`mediaId` ni siz doim `null` qoldirasiz. Videoni Samandar keyin yuklaydi va Studio'da shu qadamni o'zi qo'shadi.

```json
{ "type": "activity", "activity": "fraction_model", "config": { "shape": "circle", "parts": 4, "target": [1, 4] }, "prompt": { "uz-Latn": "...", "ru": "..." } }
{ "type": "activity", "activity": "number_line",    "config": { "min": 0, "max": 1, "ticks": 8 }, "prompt": { ... } }
{ "type": "activity", "activity": "step_solver",    "config": { "expression": "2/7 + 3/7" }, "prompt": { ... } }
{ "type": "activity", "activity": "drag_drop",      "config": { ... }, "prompt": { ... } }
{ "type": "practice", "minCorrect": 6, "prompt": {} }
{ "type": "mastery_test" }
{ "type": "review" }
```

- `fraction_model.shape`: `circle` yoki `bar`. `parts` butun son, `target` [surat, maxraj].
- `number_line`: `min`, `max`, `ticks` (bo'linmalar soni).
- `step_solver.expression`: 3.4 dagi ifoda qoidalariga amal qiladi.
- Diqqat: interaktiv `activity` qadamlari hozircha o'quvchi ekranida "tez orada" deb ko'rinadi (o'yinlar keyingi bosqichda). Shuning uchun har mavzuga ko'pi bilan 1-2 ta `activity` qo'shing, asosiy o'rganish matn, video va mashq orqali bo'lsin. `drag_drop` uchun `config` shakli hali aniqlanmagan, uni ishlatmang.
- `steps` ichiga tushuntirish matnini yozmang: `explanation` maydonini platforma o'zi `text` qadamiga aylantiradi. Shu sababli `steps` ichida (matn qadami bilan birga) 10 tadan oshmasin, ya'ni siz ko'pi bilan 9 ta qadam yozing.
- `practice.minCorrect`: 1 dan 50 gacha, odatda 6.
- Tavsiya etilgan tartib: `video`, (ixtiyoriy) 1 ta `activity`, `practice`, `mastery_test`, (ixtiyoriy) `review`.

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

## 4. Har bir mavzu uchun nima yaratasiz

1. **Metadata**: `slug`, `title` (uz-Latn, ru), `isFree` (har bobning birinchi mavzusi `true`, qolganlari `false`).
2. **summary**: 1-3 gap, ikki tilda: bu mavzuda nimani o'rganadi.
3. **videoScript**: video ssenariysi (4.1).
4. **steps**: 3.2 dagi shaklda, JSON.
5. **explanation**: tushuntirish matni (o'quvchi ekranida alohida "Matn" qadami bo'ladi): qisqa nazariya, 2 ta yechilgan misol, 3 ta tez-tez uchraydigan xato. Ikki tilda, oddiy matn, abzaslar orasida bo'sh qator (`\n\n`). Har til 4000 belgidan oshmasin, o'qishga 3-5 daqiqa yetarli.
6. **questions**: 3.3 dagi shablonlar (jami kamida 17 ta).
7. **notes**: Samandar uchun eslatma (ixtiyoriy): darslik bilan farq, cheklovga sig'magan g'oya, shubhali joy.

### 4.1. Video ssenariy shakli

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

## 5. Chiqish formati

Har bir **bob** uchun bitta JSON fayl bering (kod bloki ichida, boshqa matnsiz). Fayl nomi: `NN-bob-slug.json`. Birinchi javobda faqat tuzilma rejasini (bob va mavzular ro'yxati, har mavzu bir qator) bering va tasdiq kuting. Tasdiqdan keyin bob-bobdan davom eting.

```json
{
  "schemaVersion": 1,
  "track": { "slug": "...", "title": { "uz-Latn": "...", "ru": "..." } },
  "course": { "slug": "...", "grade": 5, "title": { "uz-Latn": "...", "ru": "..." } },
  "chapter": { "slug": "...", "title": { "uz-Latn": "...", "ru": "..." } },
  "topics": [
    {
      "slug": "...",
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

JSON to'g'ri bo'lsin: izohsiz, oxirgi vergulsiz, qo'shtirnoq faqat `"`. Matn ichida kerak bo'lsa `\"` va `\\` (LaTeX uchun `\\frac`) yozing. O'zbekcha tutuq belgisi uchun `'` (oddiy apostrof) yoki `‘` ishlating, ammo butun fayl bo'ylab bitta usulda.

## 6. O'zini tekshirish (har bob oxirida bajaring)

Faylni bermasdan oldin har bir savol shabloni uchun o'zingiz tekshiring:

1. Chegaralardan kamida 5 ta turli qiymat tanlang (eng kichik, eng katta, o'rtadagi). Har safar `constraints` bajariladimi, javob musbat/butun/mantiqiy ekanmi?
2. Maxraj 0 ga teng bo'lib qolmaydimi? Bo'lishda natija kutilgan ko'rinishdami?
3. `distractors` to'g'ri javobga teng chiqmaydimi va bir-biriga teng emasmi?
4. `stem` ichidagi har bir `{...}` e'lon qilingan o'zgaruvchi yoki to'g'ri ifodami?
5. `solution` va `hints` har qanday qiymatda to'g'ri qoladimi? (Aniq sonni yozib qo'ymang, `{a}` ishlating.)
6. Har bir savol uz-Latn va ru ikkala tilda bormi, mazmuni bir xilmi?
7. Videoning umumiy vaqti 120-600 s oralig'idami, `steps` 10 tadan oshmaydimi?

Tekshiruvdan o'tmagan savolni yozmang. Oxirida `notes` ga "tekshirildi" va topilgan muammolarni qisqa yozing.

## 6a. Tekshirish va yuklash (Samandar uchun)

Tayyor JSON fayllarni avval `--check` bilan tekshiring, keyin serverga yuklang. Aniq buyruqlar repozitoriydagi `docs/guides/content-import.md` faylida. Xato topilsa, uni shu AIga qaytarib bering va faqat xatoli savollarni tuzattiring.

## 7. Kirish ma'lumotlari (Samandar to'ldiradi)

- Sinf: \_\_\_\_
- Darslik nomi va muallifi: \_\_\_\_
- Qaysi boblardan boshlash: \_\_\_\_ (bo'sh qolsa, 1-bobdan)
- Yo'nalish nomi (`track`): masalan "Maktab matematikasi" (`school-maths`)
- Maqsadli auditoriya qo'shimchasi: oddiy maktab / ixtisoslashtirilgan maktablarga kirish tayyorgarligi
