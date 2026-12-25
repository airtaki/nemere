# Betöltési próba

A 0. fázis 3. lépése. Kérdés: betölthető-e mind az öt versenyző az mlx-lm-mel, mennyi memória kell
hozzá, mit tud a csevegési sablonja (eszközök, gondolkodás), és hogyan beszél magyarul tanítás
előtt.

## Mit csinál a próba

A `probe.py` modellenként:

1. betölti a modellt az mlx-lm-mel, és méri a betöltés idejét meg a csúcsmemóriát;
2. a csevegési sablonnal szövegként megjeleníti ugyanazt a négy esetet: sima beszélgetés
   rendszerprompttal, eszközdefiníció, eszközhívás és eszközválasz, gondolkodás be- és kikapcsolva;
3. válaszol néhány rövid magyar kérdésre, mohó dekódolással (temperature 0), gondolkodás nélkül;
4. egy eszközzel és egy időjárás-kérdéssel megnézi, hív-e eszközt magától, és milyen formában.

A kérdések próbakérdések, nem mérőkészlet és nem tanítóadat. Futásonként egy mappa készül a
`results/` alatt: `run.json` (verziók, revízió, idők, memória), `templates/` (a megjelenített
sablonok) és `outputs.jsonl` (a válaszok).

## Amit várunk, a futás előtt

- **A Qwen3.5 4B és 9B, valamint az EuroLLM** gond nélkül betöltődik (`qwen3_5` és `llama` típus,
  mindkettő megvan az mlx-lm-ben).
- **A Gemma 4 12B** a saját típusnevével (`gemma4_unified`) nem töltődik be, mert az mlx-lm 0.32.2
  nem ismeri. A HUBOR-ban az segített, hogy a konfigurációban a típust `gemma4`-re írták át, a
  súlyfájlok változatlanok maradtak. Ezt itt is kipróbáljuk.
- **A Gemma 4 31B** bf16-ban (62,6 GB) nem fér el a 64 GB-ban, ezért előbb 8 bitesre konvertáljuk
  (kb. 34 GB). A próba a 8 bites változaton fut.
- **Memória:** a csúcs nagyjából a súlyok mérete: a 4B kb. 9 GB, a 9B-k kb. 18–19 GB, a 12B kb.
  24 GB, a 31B 8 biten kb. 34 GB.
- **Sablonok:** a két Gemma és a két Qwen megjeleníti az eszközöket és a gondolkodást. Az EuroLLM
  sablonja (ChatML, 295 karakter) az eszközöket szó nélkül elhagyja, gondolkodó módja nincs.
- **Eszközhívás magától:** a Gemma és a Qwen strukturált hívást ad az időjárás-kérdésre, az EuroLLM
  szövegben válaszol.
- **Magyar:** a 31B beszél a legjobban, a 4B a leggyengébben, kitalált szavakkal. Az EuroLLM
  egyszerűbben, de kevesebb hibával ír, mint a hasonló méretű Qwen.

## Eredmény

Futások, 2026. december 24., mlx 0.33.0, mlx-lm 0.32.2, transformers 5.27.1. Mind az öt modell a
saját típusnevével töltődött be. A 31B a saját 8 bites konverziónkon fut (affin, 64-es csoportok,
8,5 bit/súly, 32,6 GB), a többi bf16-ban. A `2026-12-24-231251-qwen3.5-4b` futás próbafutás volt:
a válaszok szövegében még benne maradt a lezáró token. A többi mappa a végleges futás.

| Modell | Típus | Betöltés | Csúcsmemória | Token/s | Gondolkodás | Eszköz a sablonban | Hív magától |
|---|---|---|---|---|---|---|---|
| Qwen3.5 4B | `qwen3_5` | 1,0 s | 8,9 GB | 53 | van | van | igen |
| Qwen3.5 9B | `qwen3_5` | 1,8 s | 18,4 GB | 32 | van | van | nem |
| EuroLLM 9B | `llama` | 1,8 s | 18,4 GB | 30 | nincs | nincs | nem |
| Gemma 4 12B | `gemma4_unified` | 3,1 s | 24,0 GB | 22 | van | van | igen |
| Gemma 4 31B, 8 bit | `gemma4` | 5,3 s | 33,0 GB | 16 | van | van | igen |

A token/s az egy kérdésre adott válasz generálási sebessége, rövid prompttal.

### Betöltés és memória

- Mind az öt betöltődött, kerülőút nélkül. **A Gemma 4 12B-re vonatkozó várakozás téves volt:** az
  mlx-lm 0.32.2 a `gemma4_unified` típust a `gemma4` modellre irányítja, és a látás- meg
  hangsúlyokat betöltéskor elhagyja.
- A csúcsmemória a várt módon a súlyok méretével egyezik. A 31B 33 GB-tal a LoRA-tanításnak kb.
  25 GB-ot hagy, a többi modell sokkal többet.

### Sablonok és eszközök

- **Három különböző eszközformátum.** A Gemma saját jelölést használ
  (`<|tool_call>call:weather{city:<|"|>Szeged<|"|>,…}<tool_call|>`), a Qwen XML-szerűt
  (`<tool_call><function=weather><parameter=city>Szeged</parameter>…`). Az EuroLLM-nek nincs ilyen.
- **Az EuroLLM sablonja az eszközöket szó nélkül elhagyja**, ahogy vártuk. A kérdésre kitalált
  időjárással felelt: „napos idő várható … délután 25 fok körül”, december végén. Ez a legrosszabb
  viselkedés, ami egy eszközt használó ágensnél előfordulhat. Az EuroLLM is ChatML-t használ, mint a
  Qwen, így a Qwen eszközformátuma kézenfekvő jelölt neki.
- **A Qwen3.5 9B nem hívott eszközt:** azt mondta, „Megnézem az időjárást Szegeden holnapra”, aztán
  befejezte a választ. A 4B ugyanerre helyesen hívott. A várakozás itt részben téves volt.
- A Gemma eszközhívása a `<|tool_response>` tokennel zárul. Ezt a futtatásnál (0.4) megállító
  tokenként kell kezelni, különben a modell maga írná meg az eszköz válaszát.

### Magyarul, tanítás előtt

Öt kérdés, mohó dekódolás. Ez első benyomás, nem mérés: a mérést az 1. fázis mérőeszközei végzik.

- **Qwen3.5 4B:** sok nyelvtani hiba („Lehetnék egy jó könyvet olvasni”, „Ez a jelenség
  Rájer-szórásnak hívják”, „Kérlek, segítsen nyugodtabb éjszakát”), és rosszul számolt: 17 + 28 nála
  „háromszázötvenöt”.
- **Qwen3.5 9B:** nagyrészt helyes, egyszerű mondatok. Helyesen számolt.
- **EuroLLM 9B:** a legkevesebb nyelvi hiba, helyes számolás, pontos magyarázat (Rayleigh-szórás). A
  formára vonatkozó kérést viszont egyáltalán nem tartotta be: félkövér, számozott lista, emoji.
  „EuroLLM”-ként mutatkozott be.
- **Gemma 4 12B:** sok nem létező vagy rosszul képzett szó: „Látogatanék”, „megolvasnék”,
  „elnyílás”, „ívűzött színkerekken”, „relaxózni”, „tízákat”, „húszadott”. Egy válaszba egy
  `<audio|>` token is bekerült.
- **Gemma 4 31B:** gördülékeny levél, de angol szavak („cozy”, „Central Market Hall”), kitalált
  alakok („relaxnárok”), és a számolásra értelmetlen számnév jött: „Négyhundredszégnégyszáznyolc”.
  A „meg” szót szorzásnak vette.
- **A formát egyik modell sem tartotta be jól:** a „lista és formázás nélkül” kérésre a Qwenek
  sortöréssel tagoltak, az EuroLLM Markdownt írt. A beszédre írt kimenetet tanítani kell.

**A Gemma hibái nem a mi betöltésünkből jönnek.** Ugyanezt az öt kérdést feltettük az Ollama
`gemma4:31b-mxfp8` modelljének is (Ollama 0.40.21, más futtató, más 8 bites forma, temperature 0;
`2026-12-24-231704-ollama-gemma4-31b-mxfp8`). Ugyanolyan hibák jöttek: „Négyhundredszévesen nyolc”,
„Central Libraryba”, „National Galleryben”, „levélnek és gázoknak ütközik”.

### Ami ebből következik

- A HUBOR szerint a Gemma 31B olvas a legjobban magyarul (0,670 bit/karakter), írásban viszont
  kitalált szavakat gyárt, és ennek oka a mintavétel farka. Itt **mohó dekódolással is** kitalált
  szavak jöttek, tehát a farok levágása nem old meg mindent. A PLAN.md várakozása erről
  („a nem létező szavak száma a felére esik”) a 3. fázisban dől el.
- Az első benyomás szerint a sorrend írásban nem követi a méretet: az EuroLLM és a Qwen 9B kevesebb
  szóhibát ejtett, mint a két Gemma. Öt kérdésből ez nem következtetés, de a mérőkészletnél érdemes
  rá figyelni.
- Az eszközformátumot a versenyzők saját sablonjára alakítjuk (PLAN.md, 4. fázis). Az EuroLLM-nek
  formátumot kell választani. Erről a fejlesztő dönt.

## Utólagos megjegyzés, 2026-12-25

Az ellenőrző hitelesítésekor (`experiments/checker-validation/`) kiderült, hogy a Gemma 4 12B
`generation_config.json`-ja a `<audio|>` és az `<image|>` tokent `suppress_tokens` alatt
felsorolja, vagyis generáláskor ki kellene zárni őket. Az mlx-lm ezt nem olvassa, és ez a próba
sem zárta ki őket. A modell ezekre a tokenekre gyakran nagy valószínűséget tesz, mohó dekódolásnál
is. A fenti `<audio|>` token tehát nem a modell hibája, hanem a futtatásé, és a 12B kitalált
szavainak egy része is ebből jöhet: ahol az elnyomott token a legvalószínűbb, ott a következő
választás már gyengébb ág. A futást nem ismételtem meg; a 12B nyers magyarjáról a hitelesítés
újragenerált válaszai a pontosabb kép. A többi négy versenyző nem sorol fel elnyomott tokent.
