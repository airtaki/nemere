# Az adapter útja a végpontig

A 0. fázis 5. lépése. Kérdés: egy LoRA-adapterrel tanított modell eljut-e egy OpenAI-kompatibilis
végpontig úgy, hogy az adapter hat, és az eszközhívás strukturált hívásként jön vissza. Két utat
próbálunk:

1. **`mlx_lm.server --adapter-path`:** az alapmodell és az adapter külön, az mlx-lm szervere futtatja.
2. **Összeolvasztás és Ollama:** `mlx_lm.fuse`, aztán `ollama create` a safetensors-mappából, 8 bites
   kvantálással (eredetileg `q8_0`-t terveztünk; lásd lent).

## Hogyan

**A próba-adapter.** A tanítás az mlx-lm-lora SFT-tanítójával fut, azzal, amelyet a versenyben is
használni akarunk, gradiens-ellenőrzőponttal. Az adat a Qwen3.5 4B feltétel nélküli mintái: a modell
prompt nélkül, a szöveg elejéről ír, így a próbaadatban semmi nincs, amit nem helyi, Apache 2.0
licencű modell írt. A minták a `~/data/nemere/work/adapter-path/` alá kerülnek, manifesttel. Ez
próbaadat; a tanítóadatba nem kerül.

A próba-adapter szándékosan **bemagolja** a mintákat: kevés minta, sok lépés, nagy tanulási ráta. Így
a hatása bármelyik futtatón könnyen kimutatható: egy tanított minta elejét megkapva az adapteres
modell a betanult folytatást írja, az alapmodell nem. Azt is mérjük, mennyire tér el a betanult
folytatás valószínűsége az alapmodellétől.

**Az ellenőrzések modellenként:**

- *Az adapter hat:* a betanult folytatás mohó dekódolással, az alapmodellel és az adapterrel, mindkét
  úton.
- *Az összeolvasztás pontos:* az összeolvasztott modell logitjai az mlx-ben megegyeznek az
  alapmodell + adapter logitjaival.
- *Eszközhívás a végponton:* az időjárás-kérdés a `weather` eszközzel, az OpenAI-kompatibilis
  `/v1/chat/completions` végponton; a válasz `tool_calls` mezőjének kell tartalmaznia a hívást,
  nem a szövegnek.

## Amit várunk, a futás előtt

- **Az `mlx_lm.server` út** mind az öt modellen működik, az adapter hat. Az eszközhívást a két Gemma
  és a Qwen3.5 4B strukturáltan adja vissza (az mlx-lm-ben van `gemma4` és `qwen3_coder`
  feldolgozó). A Qwen3.5 9B a betöltési próbán nem hívott eszközt, itt sem fog. Az EuroLLM-nek nincs
  formátuma, ezért nála eszközhívás nem lesz.
- **Az összeolvasztás** pontos: a logitok eltérése a bf16 kerekítésén belül van. A 31B-t a 8 bites
  alapon tanítjuk; az Ollamához bf16-ra kell visszaalakítani (`--dequantize`), ez kb. 62 GB lemez.
- **Az Ollama-import** a legbizonytalanabb: az EuroLLM (`llama`) biztosan megy, a Gemma 4 és a
  Qwen3.5 safetensors-importja nem biztos. Ha nem megy, a GGUF-út marad, ezt itt nem próbáljuk.
- **Az Ollama eszközhívása** ott működik, ahol az import sikerül, és az Ollama felismeri a sablont.

## Eredmény

Futások, 2026. december 25. éjjel, mlx 0.33.0, mlx-lm 0.32.2, mlx-lm-lora 5.10.2, Ollama 0.40.21.
Mind az öt modell végigment mindkét úton.

### Ami futás közben változott

- **A tanulási ráta.** Az első futás a 4B-n 1e-4-gyel, 96 lépéssel ment, és elszállt: a veszteség
  1,4-ről 13,6-ra ugrott, az adapteres modell csak annyit írt, hogy „the the the”
  (`qwen3.5-4b-lr1e-4-diverged`). A végleges beállítás 2e-5, 192 lépés (12 menet a 16 mintán), 16-os
  rang, 20-as skála. Ez mind az öt modellen stabil volt, és mindegyik bemagolta a mintákat.
- **Az Ollama kvantálása.** Az Ollama 0.40 már nem ismeri a `q8_0`-t; a választék `int4`, `int8`,
  `nvfp4`, `mxfp4`, `mxfp8`. Az `int8`-at választottuk, ez áll legközelebb az mlx 8 bites affin
  formájához.
- **Alapmodell a szerveren.** Az első végponti futás (`qwen3.5-4b/first-endpoint-run`) csak az
  adapteres modellt kérdezte, és csak gondolkodás nélkül. Mivel ott elmaradt az eszközhívás, a
  szerver azóta az alapmodellel is lefut, és mindkét végpont gondolkodással és anélkül is.
- **A Gemma 4 12B az Ollamában.** Az import sikerült, de a futtatás elhasalt: „config declares a
  gemma4_unified_audio embedder but embed_audio weights are missing”
  (`gemma-4-12b/ollama.failed-audio-config.json`). Az mlx-lm csak a nyelvi modellt tartja meg, de az
  összeolvasztott `config.json`-ban bent marad az `audio_config`. A futtató azóta az Ollamának egy
  másolatot ad, amelyben a súly nélküli hang- és képkonfiguráció üres; a súlyfájlok változatlanok.
  A 31B-nél ez nem kellett, ott a mező eleve üres.

### Az adapter útja

| Modell | Tanítás | Mlx: alap → adapter | Összeolvasztás | Szerver | Ollama-import | Ollama |
|---|---|---|---|---|---|---|
| Qwen3.5 4B | 45 s, 9,6 GB | 0–4 → 24/24 | 0,31 / 35, 100% | 2/4 | 6 s | 4/4 |
| Qwen3.5 9B | 66 s, 19,2 GB | 0–4 → 24/24 | 0,28 / 37, 100% | 2/4 | 13 s | 4/4 |
| EuroLLM 9B | 74 s, 19,7 GB | 0–4 → 24/24 | 0,59 / 53, 100% | 4/4 | 24 s | 1/4 |
| Gemma 4 12B | 104 s, 25,8 GB | 0 → 24/24 | 0,81 / 30, 100% | 4/4 | 38 s | 4/4 |
| Gemma 4 31B, 8 bit | 233 s, 35,3 GB | 0 → 24, 12, 24, 24 | 1,10 / 29, 100% | 3,5/4 | 129 s | 3,5/4 |

- *Mlx: alap → adapter:* a négy tanított minta 24 tokenes folytatásából hányat ad vissza
  pontosan, mohó dekódolással.
- *Összeolvasztás:* a legnagyobb logiteltérés az összeolvasztott és az adapteres modell között, a
  logitok legnagyobb abszolút értéke, és hány pozíción egyezik a legvalószínűbb token. Az eltérés
  a bf16 kerekítéséből jön, a 31B-nél a 8 bites újrakvantálásból is; a döntés mindenhol ugyanaz.
- *Szerver, Ollama:* a négy mintából hánynak a betanult folytatását adja vissza a végpont
  (`/v1/completions`, illetve `/api/generate` nyers módban), karakterre. Az alapmodell
  ugyanezen 0–0,18 között van.

**Mindkét út működik mind az öt modellen, és az adapter mindkettőn hat.** Az eltérések apróságok.
A Qwen két mintája a szerveren nem jött vissza, az Ollamában igen: valószínűleg a szövegként
átadott prompt máshogy tokenizálódik a határon. Az EuroLLM az Ollamában egy mintát adott vissza a
négyből: az Ollama nyers módban valószínűleg nem tesz `<s>`-t a szöveg elé, az adapter pedig vele
tanult. Ezek csak a nyers szöveges kiegészítést érintik, a csevegést nem.

A 31B-nél a szerver a 8 bites alapot és az adaptert futtatja. Az Ollamához az adaptert a bf16-ra
visszaalakított alapba olvasztottuk (`--dequantize`, 61 GB, 196 s), az Ollama ezt kvantálta `int8`-ra.

### Eszközhívás a végponton

Az időjárás-kérdés a `weather` eszközzel, temperature 0. ✓ = strukturált hívás a `tool_calls`
mezőben, ✗ = nincs hívás.

| Modell | Szerver, alap: ki / be | Szerver, adapter: ki / be | Ollama natív: ki / be | Ollama OpenAI |
|---|---|---|---|---|
| Qwen3.5 4B | ✓ / ✓ | ✗ / ✓ | ✗ / ✓ | ✓ |
| Qwen3.5 9B | ✗ / ✓ | ✗ / ✓ | ✗ / ✓ | ✓ |
| EuroLLM 9B | ✗ / ✗ | ✗ / ✗ | nem támogatja | nem támogatja |
| Gemma 4 12B | ✓ / ✓ | ✗ / ✗ | ✗ / ✗ | ✗ |
| Gemma 4 31B, 8 bit | ✓ / ✓ | ✓ / ✓ | ✓ / ✓ | ✓ |

Ki / be = gondolkodás nélkül, illetve gondolkodással. Az Ollama OpenAI-végpontján nem adtunk meg
gondolkodást; a Qwenek ott alapból gondolkodnak.

- **A strukturált hívás mindkét végponton átjön**, ahol a modell hív: az mlx-lm szervere a Gemma és a
  Qwen formátumát is felismeri (`gemma4`, `qwen3_coder`), az Ollama a natív és az OpenAI-végponton is.
- **Az EuroLLM-nél** az Ollama elutasítja a kérést („does not support tools”, „does not support
  thinking”), mert a sablonjában nincs eszköz. Az mlx szerver elfogadja, de a modell kitalált
  időjárással felel. Ehhez a 4. fázisban saját sablon kell, az Ollamában `TEMPLATE`-tel.
- **A bemagoló adapter rontotta az eszközhívást**, kivéve a 31B-n. A 4B gondolkodás nélkül már nem
  hív, a 12B semmilyen módban (kitalált időjárást vagy a bemagolt szöveget írja). A 9B alapmodell
  gondolkodás nélkül eleve nem hív, ahogy a betöltési próbán sem.

### Ami ebből következik

- **Futtatási út.** Javaslat, a döntés a fejlesztőé: fejlesztés és mérés közben az
  `mlx_lm.server --adapter-path`, mert nem kell összeolvasztani, és ugyanaz a szerver az alapmodellt
  és az adaptert is futtatja. A kész modell mindennapi használatra mehet az Ollamába, `int8`-ban.
- **Minden tanítókeverékben kellenek eszközös párbeszédek**, és minden tanítás után fusson
  eszközteszt, gondolkodással és anélkül. Egy eszköz nélküli szövegen tanított adapter a kis
  modelleken pár perc alatt elrontja az eszközhívást.
- **Hangos módban nincs gondolkodás**, a Qwen 9B viszont gondolkodás nélkül nem hív eszközt. Ezt a
  tanításnak kell megtanítania; a karakter- és eszköztesztet mindkét módban mérjük.
- **A Gemma tokenizálója nem tesz `<bos>`-t a nyers szöveg elé.** Nélküle a 12B log-valószínűsége
  egy tanított mintán −9,0, vele −3,1. A csevegési sablon maga írja be, így a párbeszédes tanítást ez
  nem érinti. A bit/karakter mérésnél és a nyelvi továbbtanításnál viszont kézzel kell elé tenni.
  (Az EuroLLM tokenizálója magától odateszi az `<s>`-t.)
- **A tanulási rátát óvatosan kell kezdeni:** 20-as skálával az 1e-4 elszállt, a 2e-5 stabil volt.

### Ami a gépen maradt

Semmi. A próba-adaptereket (2,5 GB), az összeolvasztott modelleket (152 GB) és a próbaadatot a
`~/data/nemere/work/adapter-path/` alól 2026. december 25-én a Kukába tettük, az öt
`nemere-pathtest-*` modellt (kb. 69 GB) pedig töröltük az Ollamából. Csak a próbához kellettek;
a `make_data.py` és a `run_model.py` újra előállítja őket.
