# Nemere

Kísérleti projekt: nyílt súlyú nyelvi modellekből olyan modellt csiszolni, amely helyesen beszél
magyarul, nem gyárt nem létező szavakat, a karakterének megfelelően viselkedik, és eszközöket hív.
Közben öt különböző méretű modellt versenyeztetünk: kiderül, mennyire közelít egy kis modell a
naghoz, ha elég jó magyar finomhangolást kap. Mindez egyetlen Mac Studión (M5 Max, 64 GB), helyben.

Tanulóprojekt, nem termék: a cél a kísérletezés, és az, hogy minden lépésnél mérjük, mi mennyit ér.

## Honnan indul

A Nemere önálló projekt, de három korábbi projekt tapasztalataira épít:

- **[Gaspar](https://github.com/airtaki/gaspar)**: karakterszintű GPT a nulláról, az 1908-as
  Károli-Biblián. Megtanította, hogyan kell tisztességesen mérni (bit/karakter, zajszint, előre leírt
  várakozások).
- **[HUBOR](https://github.com/airtaki/hubor)**: 336 millió paraméteres magyar modell a nulláról,
  saját korpusszal és tokenizálóval. Jól beszél magyarul, de nem gondolkodik és nem hív eszközt. Itt
  mértük azt is, hogy a Gemma 4 31B olvas a legjobban magyarul, de íráskor nem létező szavakat gyárt.
- **[Bendegúz](https://github.com/airtaki/bendeguz)**: helyi, magyarul beszélő TypeScript-ágens
  eszközökkel, memóriával és hanggal. Az ötletei és az eszközei közül több ide is átkerül.

A HUBOR azt mutatta meg, hogy a nyelvtan olcsó, az értelem drága. A Nemere fordítva közelít: olyan
modellekből indul, amelyek már gondolkodnak és eszközt hívnak, és a magyarságukat csiszolja.

## A versenyzők

| Modell | Miért van itt |
|---|---|
| Gemma 4 31B | a legjobb magyar olvasó, amit eddig mértünk; a felső mérce |
| Gemma 4 12B | ugyanaz a család kisebben |
| EuroLLM 9B | az előtanításában nagyobb súlyt kapott a magyar |
| Qwen3.5 9B | egy második család, erős eszközhívással |
| Qwen3.5 4B | a legkisebb; egy 16 GB-os M1-es MacBook Prón is fut |

Mindegyik ugyanazt az adatot kapja, és ugyanazon a mérőkészleten mérjük őket, a finomhangolás előtt és
után.

## Hogyan

1. **Mérés előbb.** Szabályalapú magyar ellenőrző (Hunspell, számtoldalékok, ismert rossz alakok,
   tükörfordítások, idegen szavak, tegezés és magázás keveredése, beszédre alkalmatlan formázás),
   mérőkérdések, karakterteszt, eszközteszt és vak olvasás.
2. **Saját ágens.** Parancssori csevegés eszközökkel: időjárás, lámpák, naptár, webes keresés,
   weboldal olvasása, számolás, memória.
3. **Kiindulópont.** Mennyi hiba tűnik el tanítás nélkül, csak dekódolási beállításokkal és jó
   rendszerprompttal.
4. **Adatok.** Nemere karaktere és kézzel írt párbeszédek a nulláról, bővítve Apache 2.0 licencű
   helyi modellekkel, szűrve. Mellette egy saját, tiszta magyar korpusz.
5. **SFT LoRA-val.** A karakter, a beszédre írt stílus és az eszközhasználat a súlyokba kerül.
6. **Preferencia-tanítás (DPO).** A modell saját mintáiból: a hibátlan válasz a jó, a hibás a rossz,
   az ellenőrző címkéi szerint.
7. **Nyelvi továbbtanítás** a saját korpuszon, főleg a kis modelleknek.
8. **A verseny eredménye.** Vak olvasás és gépi mérőszámok minden lépésről, modellenként.

A részletes terv, a módszerek összevetése és a nyitott kérdések: [PLAN.md](PLAN.md). A döntések,
indoklással: [DECISIONS.md](DECISIONS.md).

## Állapot

A terv kész, és a 0. fázis nagy része is: mind az öt versenyző letöltve, betöltve és megmérve, a
LoRA-tanítás mindegyiken elfér, és egy tanított adapter két úton is eljut egy OpenAI-kompatibilis
végpontig (`mlx_lm.server`, illetve összeolvasztás után az Ollama). Az eredmények az
`experiments/` alatt vannak. Fejlesztés közben az `mlx_lm.server` fut, a kész modell az
Ollamába kerül. A Qwen3.5 4B kipróbálása a 16 GB-os MacBook Prón későbbre maradt.

Az 1. fázis, a mérőeszközök, elindult: a nyelvi ellenőrző kész (`src/checker/`). Jelzi a nem
létező és az idegen szavakat, a számtoldalékok és a vesszők hibáit, az ismert rossz alakokat, a
tükörfordításokat és a chatbotsablonokat, a magázást, és mindent, ami felolvasva nem működik. A
telepítése (a szótárak a `~/data/nemere/tools/hunspell/` alá kerülnek):

```bash
brew install hunspell
npm install
npm run dictionaries
npm test
```

Egy szöveg ellenőrzése fájlból vagy a szabványos bemenetről:

```bash
npm run check -- valasz.txt
```

A modellek letöltése (kb. 133 GB a `~/data/nemere/models/` alá; az EuroLLM-hez Hugging Face-fiók és
a feltételeinek elfogadása kell):

```bash
cd train
uv sync
uv run python -I -m nemere_train.download
```

Az első felület a parancssori csevegés; utána jön a webes felület, végül egy iPhone-alkalmazás
beszéddel. Nemere ezért az elejétől beszédre írt mondatokban válaszol. A gondolkodás kapcsolható:
hangos használatnál kikapcsolva, szöveges csevegésben bekapcsolható.

## Felépítés (tervezett)

| Mappa | Tartalom | Nyelv |
|---|---|---|
| `character/` | Nemere karakterleírása és rendszerpromptja | magyar szöveg |
| `dialogues/` | a kézzel írt párbeszédek | magyar szöveg |
| `src/agent/` | az ágens: csevegés, eszközök, memória, parancssor | TypeScript |
| `src/checker/` | a magyar nyelvi ellenőrző | TypeScript |
| `src/data/` | átalakítás tanítóadattá, bővítés, szűrés, korpuszépítés, manifestek | TypeScript |
| `train/` | LoRA-tanítás, preferencia-tanítás, továbbtanítás, összeolvasztás, mérés logitokkal | Python (MLX) |
| `src/bench/` | a mérőkészletek futtatói az OpenAI-kompatibilis végpont ellen | TypeScript |
| `experiments/` | kísérletenként egy `RESULTS.md` és a futások eredményei | magyar szöveg |

A TypeScript-kód egyetlen csomag a repó gyökerében (`package.json`, `src/`).

A nagy és a személyes fájlok (modellsúlyok, adapterek, generált adatok, korpusz, beszélgetésnapló) a
repón kívül, a `~/data/nemere/` alatt vannak; a repó a manifestjüket tartalmazza. Az API-kulcsok a
`.env` fájlban vannak, amely nem kerül a repóba.

## Amire szükség van

- Apple Silicon Mac, legalább 64 GB memóriával a 31B tanításához; a kis modell futtatásához 16 GB is
  elég
- [uv](https://docs.astral.sh/uv/) és Python 3.14 vagy újabb, az MLX-hez
- [Node.js](https://nodejs.org) 24 vagy újabb, fordítás nélkül futtatott TypeScripthez
- [Ollama](https://ollama.com)
- [Hunspell](https://hunspell.github.io/) magyar szótárral
- az eszközökhöz, mind opcionálisan: OpenWeatherMap API-kulcs, a saját naptár hozzáférése, egy
  [Wizsla](https://github.com/airtaki/wizsla)-szerver a lámpákhoz és egy [Tavily](https://tavily.com)
  API-kulcs a webes kereséshez. Amelyik hiányzik, az az eszköz nem érhető el, a többi működik.
- kb. 300 GB szabad hely

## Licencek

- **Versenyzők:** a Gemma 4 Apache 2.0 licencű; a többiét a letöltéskor ellenőrizzük és rögzítjük.
- **Generátor:** Qwen3.8 27B és Gemma 4 31B, Apache 2.0, a kimenetük szabadon felhasználható.
- **Szótárak:** a Magyar Ispell 1.9 (MPL 2.0 vagy LGPL 3+) és az angol SCOWL-szótár a LibreOffice
  szótártárából; a repóba nem kerülnek, a `npm run dictionaries` tölti le őket.
- **Tanítóadat:** kézzel írt párbeszédek, helyi Apache 2.0 licencű modellek szűrt kimenete és
  szabályalapú javítások. Felhős modell kimenete nem kerül bele.
- **A repó licence:** [MIT](LICENSE).
