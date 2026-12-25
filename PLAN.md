# Nemere: terv

Írva 2026. december 24-én. A fázisok a kiindulóponttól a beszélgetni és eszközöket hívni tudó
modellekig: mi a céljuk, mit kapnak és mit adnak, és miből tudjuk, hogy készen vannak. A meghozott
döntések a `DECISIONS.md`-ben, a mérések az egyes kísérletek `RESULTS.md`-jében lesznek; ez a fájl
köti őket egy útba, és a fázisok végén frissül.

## A kérdés

Két kérdésre keresünk választ:

1. **Mennyit javít a finomhangolás egy modell magyarságán** egyetlen Mac Studión, és melyik módszer
   mit ad hozzá: a dekódolás, a rendszerprompt, az SFT, a preferencia-tanítás, a nyelvi továbbtanítás.
   A karakternek és az eszközhasználatnak közben meg kell maradnia, sőt javulnia.
2. **Szűkül-e a különbség a kis és a nagy modell között**, ha a magyar finomhangolás jó minőségű és
   elég nagy mennyiségű. A fejlesztő elmélete szerint egy 4–12B-s modell a végén majdnem olyan szépen
   beszél majd magyarul, mint a 31B.

A kiindulópont a HUBOR egyik mérése: a Gemma 4 31B jobban olvas magyarul, mint bármi, amit eddig
mértünk (0,670 bit/karakter a friss Wikipédián; a Gemma 4 12B 0,843-at, a Qwen3.8 27B 0,962-t ért
el). Íráskor viszont hibázik: nem létező szavakat gyárt („érvéle”, „ámallás”, „képestzűzítő”),
idegen szót kever a szövegbe, és kitalál neveket. A HUBOR szerint ez nem a hőmérséklet hibája: a modell
eloszlása nagyon csúcsos, és amikor letér az első választásáról, gyakran szótöredéket választ. A hiba
tehát a mintavétel farkában van, nem a tudásban.

## A két kérdés várható válaszáról

Az elmélet egy része valószínűleg beigazolódik, egy része nem.

**Ami mellette szól:**
- A szóhibák a kis valószínűségű tokenekből jönnek. A kisebb modellnél ezekre több valószínűség jut,
  és pont erre hat a preferencia-tanítás és a `min_p`. A kis modell várhatóan többet nyer a
  finomhangolással, mint a nagy.
- A párbeszédek témája szűk: otthoni asszisztens, hétköznapi beszélgetés. Ezen belül a kis modell
  nagyon közel kerülhet a naghoz.

**Ami ellene szól:**
- Néhány ezer párbeszéd elsősorban stílust, formát és karaktert tanít, nyelvtudást alig; ezt a
  LIMA-cikk „felszíni illesztés” hipotézisnek nevezi. A szókincs, a ritka szavak ragozása és a
  fordulatok az előtanításból jönnek. A 12B és a 31B bit/karakter-különbsége a nyelvtudásban van, és
  ezt az SFT nem tünteti el.
- Ezért a témán kívül, szabad beszélgetésben, ritka szavaknál és hosszabb kifejtésnél a különbség
  megmarad.
- A kis modell nyelvtudását nagy magyar korpuszon végzett továbbtanítás emelheti. Az ELTE
  Racka-modellje is így készült a Qwen3-4B-ből. Ezért a versenyben a továbbtanítás a kis modelleknél
  nem opcionális, hanem a kísérlet része.

**Hogyan mérjük:** mind az öt modellt a finomhangolás előtt és után is ugyanazon a mérőkészleten. Az
elmélet akkor igazolódik, ha a különbség a témán belül a zajszintnél jobban csökken. A témán kívüli
készlet mutatja meg, meddig érvényes.

## Amit az elődök tanítottak

A Nemere független projekt (`DECISIONS.md`), de ezek a tanulságok ide is érvényesek.

| Projekt | Tanulság | Mit jelent itt |
|---|---|---|
| Gaspar | A mérés módja annyit számít, mint a modell; a zajt mérni kell; a beállítások nem rakhatók össze egyenként optimalizálva. | Minden módszert ugyanazon a mérőkészleten, a zajszint ismeretében, a korábbi lépéshez képest mérünk. |
| HUBOR | A nyelvtan olcsó, az értelem drága: 336M paraméter és 241 párbeszéd nem elég a beszélgetéshez és az eszközökhöz. | Olyan alapmodellekből indulunk, amelyek már gondolkodnak és eszközt hívnak. |
| HUBOR | A nagy modellek nem javítanak megbízhatóan magyar szöveget; a fontos hibákat szabályok jobban kiszűrik (Hunspell, számtoldalékok, ismert rossz alakok, sablonok). | A hibák felismerése szabályalapú ellenőrzőre épül, nem egy bíráló modellre. Ez adja a preferencia-tanítás címkéit is. |
| HUBOR | A Qwen3.8 27B a jobb változatgenerátor (0,6-os hőmérsékleten, hat példával), de tükörfordít és rosszul toldalékolja a számokat; a Gemma szóalkotásai minden hőmérsékleten megjelennek. Szójátékot egyik modell sem ért. | A generált változatok mind átmennek az ellenőrzőn; szójátékos párbeszédet nem bővítünk; tényt a generátor nem ír, csak helyőrzőt. |
| HUBOR | 241 párbeszéden két-három menet után jön a túltanulás. | Kevés menet, félretett párbeszédek, és a legjobb menetet a félretett veszteség és a hibaarány választja. |
| HUBOR | A korpusz Wikipédia-részében sok a szemét. | A saját korpusz szűrése az első naptól része a munkának. |
| Bendegúz | A helyi modellek közül a Gemma 4 31B (sűrű) írja a legjobb magyart; a szakértőkeverékes (MoE) modellek nyelvtanilag hibáznak. `min_p 0.05` mellett ritkábbak a nem létező szavak. | A versenyzők mind sűrű modellek. A dekódolás hatását külön mérjük, mielőtt bármit tanítunk. |
| Bendegúz | A személyiség a rendszerpromptban él; a rövid távú memória a kontextusban, a modell maga kezeli; a beszédhez mondatonként kell darabolni, és a magyar sorszámok pontja nem mondatvég. | Ugyanezt a szerkezetet építjük újra, és a kimenet az elejétől beszédre van írva. |

## Alapelvek

- **Előbb mérünk, utána tanítunk.** Az ellenőrző és a mérőkészlet az adatok és a tanítás előtt
  elkészül. Minden kísérlet előtt leírjuk, mit várunk; minden futás a beállításaival, a pontos
  modellváltozatokkal, a kimenetekkel és a következtetéssel együtt rögzül. A vak összevetés vak marad:
  a kulcsot a pontozás után nyitjuk ki.
- **A cél a helyes magyar.** A siker fő mércéje a hibaarány ezer szóra vetítve (nem létező szó, idegen
  szó, rossz toldalék, tükörfordítás, regiszterváltás), a vak olvasás pontszáma és a karakter- és
  eszközteszt. Az általános tudás és az eszközhasználat nem romolhat.
- **Igazságos verseny.** Mindenki ugyanazt az adatot, rendszerpromptot, eszközkészletet és
  mérőkészletet kapja. A tanulási rátát, a LoRA rangját és a menetek számát modellenként hangoljuk.
- **Beszédre írt kimenet.** Rövid mondatok, se lista, se címsor, se kiemelés, se emoji. A szöveges
  felületen is így beszél, mert a stílus a tanítóadatból jön.
- **Helyben és privát.** Tanítás, generálás és futtatás a Mac Studión. A kis modell a 16 GB-os M1-es
  MacBook Prón is fut. A beszélgetésnapló és az API-kulcsok a repón kívül maradnak.
- **Tiszta tanítóadat.** Kézzel írt szöveg, Apache 2.0 licencű helyi modellek kimenete és szabályalapú
  javítás; felhős modell kimenete, a Claude-é is, nem kerül bele.
- **Python a modell oldalán, TypeScript a szöveg és a HTTP oldalán** (`CLAUDE.md`).

## A versenyzők

| Modell | Magyar olvasás (bit/kar.) | Tanítás pontossága | Súlyok | LoRA-tanítás, becsült memória | M1, 16 GB |
|---|---|---|---|---|---|
| Gemma 4 31B | 0,670 (HUBOR) | 8 bit | kb. 34 GB | 40–48 GB | nem fér el |
| Gemma 4 12B | 0,843 (HUBOR) | bf16 | kb. 24 GB | 30–36 GB | 4 biten talán |
| EuroLLM 9B | nem mértük | bf16 | kb. 18 GB | 24–30 GB | 4 biten |
| Qwen3.5 9B | nem mértük | bf16 | kb. 18 GB | 24–30 GB | 8 biten szűkös, 4 biten igen |
| Qwen3.5 4B | nem mértük | bf16 | kb. 8 GB | 12–16 GB | bf16-ban és 8 biten is |

A memóriaértékek becslések, a 0. fázis méri meg őket. A licenceket a letöltéskor ellenőrizzük és
rögzítjük; a Gemma 4 Apache 2.0 licencű, a többinél ugyanezt várjuk.

- **Pontosság.** A 31B bf16-ban 62,5 GB volna, ezért csak 8 biten tanítható. A kisebbek bf16-ban
  tanulnak. A tanított kis modelleket bf16-ban, 8 és 4 biten is megmérjük: így kiderül, mennyit ront a
  kvantálás a magyaron. Kutatások szerint a kisebb nyelveket jobban rontja, mint amit az angol
  benchmarkok mutatnak.
- **Az M1-es MacBook Pro.** 16 GB közös memóriából a macOS nagyjából 10–11 GB-ot enged a GPU-nak. A
  4B bf16-ban (kb. 8 GB) rövid kontextussal elfér, 8 biten kényelmesen. A 9B 8 biten (kb. 10 GB) a
  kontextussal együtt valószínűleg nem fér el, 4 biten igen.
- **Sebesség, mérve** (`experiments/lora-bench/`, gradiens-ellenőrzőponttal, 2048 tokenes sorokkal):
  a 31B 8 biten kb. 170 tanítótokent dolgoz fel másodpercenként, a 12B kb. 420-at, a két 9B kb.
  750–780-at, a 4B kb. 1180-at. Ötvenmillió token továbbtanítás így a 31B-n kb. 3,4 nap, a 4B-n kb.
  12 óra. A Qwen3.5 ehhez az mlx-lm-lora gyors útját kívánja a lineáris figyelmű rétegekhez; a sima
  mlx-lm-mel tizenháromszor lassabb.
- **Kockázatok.** A betöltési próba (`experiments/load-probe/`) szerint mind az öt modell betöltődik az
  mlx-lm 0.32.2-vel, a Gemma 4 12B is. Az EuroLLM-nek nincs eszközformátuma és gondolkodó módja: a
  formátumot a tanítóadat adja meg neki. A Qwen3.5 LoRA-tanítása működik, de csak az mlx-lm-lora
  gyors útjával elég gyors (lásd fent).
- **Generátor az adatbővítéshez:** a Qwen3.8 27B és a Gemma 4 31B (Apache 2.0), ahogy a HUBOR-ban.

## A módszerek

| Módszer | Mit javíthat | Várható hatás a szóhibákra | Ár | Fázis |
|---|---|---|---|---|
| Dekódolás (`temperature`, `min_p`, `top_k`) | a ritka, rossz tokenek választását | **nagy**, olcsón; ez a mérce, amihez minden mást mérünk | perc | 3. |
| Rendszerprompt-hangolás | karakter, hangnem, sablonok kerülése | kicsi | óra | 3. |
| SFT LoRA-val, kézzel írt és bővített párbeszédeken | karakter, beszédre írt stílus, eszközformátum, magyaros fordulatok | közepes | modellenként órák–éjszaka | 6. |
| Kontextus-desztilláció (a rendszerpromptos modell szűrt válaszai, prompt nélkül tanítva) | a karakter beégetése a súlyokba | kicsi, ha a szűrő jó | éjszaka | 4., 6. |
| Elutasító mintavétel (best-of-N): a saját mintákból csak a hibátlanok mennek vissza SFT-re | a hibás farok ritkítása | közepes | 1–2 nap | 7. |
| **Preferencia-tanítás (DPO, esetleg KTO)** a saját mintákon | pontosan a modell saját hibái | **a legnagyobb várható nyereség** a tanítással elérhetők közül | 1–2 nap | 7. |
| Nyelvi továbbtanítás LoRA-val a saját korpuszon | szókincs, ritka alakok, toldalékolás | a nagy modellen kicsi, a kicsiken várhatóan jelentős | órák–napok | 8. |
| Ellenőrzés futás közben (Hunspell-őr, újramintavétel) | minden maradék hibát | nagy, de nem a modellt javítja | óra | csak összevetésnek |

A preferencia-tanítás azért ígéretes, mert a hiba a mintavétel farkában van, és a szabályalapú
ellenőrző olcsón, emberi címkézés nélkül megmondja, melyik minta hibás. A DPO referenciamodellje az
adapter nélküli modell, így nem kell második példány a memóriában.

## Fázisok

A 4. (karakter és párbeszédek) és az 5. fázis (korpusz) a 0–3. mellett párhuzamosan halad: az elsőt a
fejlesztő írja, a második alig kér GPU-t.

### 0. Környezet és megvalósíthatóság

- **Cél:** tudni, hogy mind az öt modell LoRA-tanítása elfér és elég gyors, és hogy a tanított modell
  eljut egy OpenAI-kompatibilis végpontig, eszközhívással.
- **Hogyan:**
  1. `uv`-projekt `mlx`, `mlx-lm` (a preferencia-tanításhoz `mlx-lm-lora`) csomagokkal, rögzített
     verziókkal.
  2. Az öt modell eredeti, bf16-os **instruct** súlyainak letöltése a gyártótól, rögzített
     revízióval (`train/models.json`). A letöltő minden fájlt összevet a Hub hash-ével, és a
     modell mellé `source.json`-t ír a forrással, a revízióval és a licenccel. A 31B 8 bites
     változatát mi magunk konvertáljuk, ugyanazzal a recepttel, amelyet a többi modellen is
     használnánk.
  3. Modellenként: betölthető-e az mlx-lm-mel, és mi a csevegési sablonja meg az eszközformátuma.
  4. Próbatanítás néhány száz lépésen egy kis próbakészleten: csúcsmemória és token/s, 1024 és 2048
     tokenes sorokkal. Először a 4B-n, végül a 31B-n.
  5. Az adapter útja a futtatásig: `mlx_lm.server --adapter-path`, illetve összeolvasztás, kvantálás
     és `ollama create`. Mindkét úton ellenőrizzük, hogy egy eszközhívás strukturált hívásként jön-e
     vissza a végponton.
  6. A Qwen3.5 4B futtatása az M1-es MacBook Prón, bf16-ban és 8 biten.
- **Ki:** egy táblázat modellenként (memória, sebesség, betöltés, sablon) és a választott futtatási út.
- **Kész, ha:** a mérések rögzítve, a futtatási út eldöntve, és mind az öt modell egy próba-adapterrel
  eszközt hív a végponton át.
- **Állapot, 2026. december 25.:** az 1–5. lépés kész (`experiments/load-probe/`,
  `experiments/lora-bench/`, `experiments/adapter-path/`). Mindkét futtatási út működik mind az öt
  modellen, és az adapter mindkettőn hat. A strukturált eszközhívás mindkét végponton átjön, ahol a
  modell hív. A kész-feltétel utolsó része nem teljesült teljesen: az EuroLLM-nek nincs
  eszközformátuma (saját sablon kell, 4. fázis), a bemagoló próba-adapter pedig a Gemma 12B-n és
  gondolkodás nélkül a két Qwenen elrontotta vagy nem hozta az eszközhívást. Ez a próba-adapter
  hibája, nem az úté: a Gemma 31B-n és gondolkodással a Qweneken az adapteres modell is hív.
  A futtatási út eldőlt: fejlesztés közben az `mlx_lm.server`, a kész modell az Ollamában fut
  (DECISIONS.md). Hátravan a 6. lépés, a MacBook Pro.

### 1. Mérőeszközök

- **Cél:** a magyar nyelvhelyesség, a karakter és az eszközhasználat mérése, mielőtt bármit tanítunk.
- **A nyelvi ellenőrző** (TypeScript):
  - nem létező szavak: Hunspell a Magyarispell `hu_HU` szótárával, tulajdonnevek és szakszavak
    engedélylistájával;
  - idegen szavak a magyar mondatban;
  - számtoldalékok szabállyal, a szám kiolvasott alakjából („19-cel”, „15-tel”);
  - ismert rossz alakok és tükörfordítások listája;
  - chatbotsablonok;
  - regiszter: tegezés és magázás keveredése;
  - beszédre írt kimenet: lista, címsor, kiemelés, emoji, felolvashatatlan jelek;
  - a kimenet: hibák ezer szóra, típusonként, a hibák helyével.
- **Az ellenőrző ellenőrzése:** a versenyzők nyers kimenetéből egy kézzel jelölt hibagyűjtemény (Claude
  előjelöl, a fejlesztő dönt), és tiszta kontrollszövegek. Mérjük, hány hibát talál meg, és hányszor
  jelez ott, ahol nincs hiba.
- **Mérőkészletek** (egyik sem kerülhet tanítóadatba, ezt automatikus átfedésvizsgálat őrzi):
  - 100–150 hétköznapi és magyarázó kérdés, amelyet a fejlesztő ír;
  - feladatok számokkal, nevekkel, dátumokkal és magázással, ahol a hibák sűrűsödnek;
  - hosszabb kifejtés (történet, magyarázat), ahol a szóalkotás a leggyakoribb;
  - témán kívüli kérdések a verseny második feléhez;
  - karakterteszt: 50–100 helyzet, mindegyiknél leírva, mit kell tennie a modellnek;
  - eszközteszt: a jó eszköz, jó paraméterekkel, a jó helyen; hívás ott, ahol nem kell; utasítás az
    eszköz eredményében, amit a modell nem hajthat végre. Az eszközök itt rögzített, előre megírt
    válaszokat adnak, hogy a mérés megismételhető legyen;
  - általános képességek kis készlete (számolás, logika, tények eszközzel);
  - bit/karakter mérés friss magyar szövegen, amelyet a legfrissebb versenyző tudáshatára után
    írtak. A Gemmánál a szöveg elé kézzel kell tenni a `<bos>`-t, mert a tokenizálója nem teszi oda
    (`experiments/adapter-path/`).
- **Vak olvasás:** keverés, kulcs külön fájlban, pontozólap.
- **Lépések:** 1.1 TypeScript-környezet és helyesírás-ellenőrzés; 1.2 a többi szabály; 1.3 az
  ellenőrző hitelesítése; 1.4 a mérőfuttató az `mlx_lm.server` ellen, az átfedésvizsgálattal;
  1.5 a mérőkészletek (a karakter- és az eszköztesztnek most csak a formátuma, az elemei Nemere
  karakterleírása és a 2. fázis eszközsémái után); 1.6 bit/karakter; 1.7 vak olvasás.
- **Állapot, 2026. december 25.:** az 1.1 és az 1.2 kész (`src/checker/`,
  `experiments/spelling-baseline/`, `experiments/checker-rules/`). A betöltési próba harminc
  válaszán az ellenőrző 51 jelzéséből 50 valódi hiba volt; a téves egy magázás a szomszédnak írt
  levélben, ahol a magázás helyes. A gyengéje a kihagyás: az egyeztetési és vonzathibákat és a rossz
  helyen álló, létező szavakat nem látja.
- **Az 1.3 eredménye, első kör** (`experiments/checker-validation/`): öt modell 240 válaszán 1080
  előjelölt hiba, a fejlesztő döntése még hátravan. A formai hibák mind megvannak. A nyelvi hibák
  34%-a, ebből a kitalált szavak 76%-a, az idegen szavak 85%-a; a nyelvtani, vonzat-, egyeztetési és
  szóválasztási hibák 0–11%-a. A nyelvi hibajelzések kb. 82%-a valódi hiba; a téves jelzések
  főleg nevek és a szótárból hiányzó szavak. A 80%-os cél nyelvi hibákon nem teljesül, ezért az
  ellenőrző a szóhibák és a forma mércéje lesz; a nyelvhelyesség egészét a vak olvasás és a
  bit/karakter méri.
- **A Gemma 12B elnyomott tokenjei:** a 12B `generation_config.json`-ja szerint a `<audio|>` és az
  `<image|>` token nem generálható. Az mlx-lm és az `mlx_lm.server` ezt nem olvassa, ezért minden
  generálásnak és az 1.4-es mérőfuttatónak magának kell kizárnia a modell `suppress_tokens`
  listáját. A hitelesítés generálója már így tesz.
- **Kész, ha:** az ellenőrző a jelölt hibák legalább 80%-át megtalálja, a tiszta szövegen alig jelez,
  és a mérőkészletek egy modellen végigfutnak, eredménnyel.

### 2. Ágens, eszközök, parancssori csevegés

- **Cél:** egy saját TypeScript-ágens, amellyel beszélgetni lehet, és amely végrehajtja az
  eszközhívásokat. Az eszközök sémáinak itt kell véglegessé válniuk, mert az eszközös párbeszédek
  ezekre épülnek.
- **Hogyan:**
  1. Ágenshurok az OpenAI-kompatibilis végpont ellen: folyamatos kimenet, eszközhívások, kapcsolható
     gondolkodás.
  2. Az eszközök (`DECISIONS.md`): `calculate`, `get_current_datetime`, `wait`, `web_search`,
     `fetch_page`, `weather` (OpenWeatherMap), `light_control`, `light_status`, `light_scenes`
     (Wizsla), `calendar_list` (iCal-cím), `remember`, `forget`, `set_memory_limit`,
     `search_conversations`.
     Ahol a Bendegúzban kész van, onnan másoljuk át, és itt alakítjuk tovább. Minden integráció
     kapcsolható: amelyiknek hiányzik a kulcsa a `.env`-ből, az nem kerül a modell elé. A
     `.env.example` és egy beállítási leírás alapján bárki elindíthatja a saját fiókjaival.
  3. Memória: a rövid távú tények a rendszerpromptban, azonosítóval; minden beszélgetés SQLite-ba
     naplózva, szórészletekre is kereshető teljes szöveges indexszel.
  4. A rendszerprompt szerkezete: a persona, a rövid távú memória, az eszközök. A tanítás pontosan ezt
     a bemenetet látja, amit a modell futás közben kap.
  5. Parancssori csevegés.
- **Kész, ha:** a nyers Gemma 4 31B-vel lehet csevegni a parancssorban, minden eszköz működik, és a
  sémák rögzítve vannak.

### 3. Kiindulópont: dekódolás és rendszerprompt

- **Cél:** megtudni, mennyi hiba tűnik el tanítás nélkül, és rögzíteni a mércét mind az öt modellre.
- **Hogyan:**
  1. Minden modell a mérőkészleten, a gyártó ajánlott beállításaival: ez a nyers hibaarány.
  2. Dekódolási rács: `temperature` 0,5–1,0, `min_p` 0–0,1. Kérdésenként több mag, hogy a zaj is
     látsszon.
  3. Nemere rendszerpromptja (a karakterleírás rövid változata), hangolva.
  4. Bit/karakter minden modellen ugyanazon a friss szövegen.
- **Ki:** a mérce modellenként: a legjobb dekódolás és a rendszerprompt, minden mérőszámmal. Ebből
  látszik a verseny kiinduló különbsége.
- **Kész, ha:** a mércék rögzítve, és látszik, mennyit ad a dekódolás egyedül.

### 4. Karakter és párbeszédek

- **Cél:** a tanítóadat: a karakter, a beszédre írt hangnem, az eszközök és a jó magyar mintái.
- **Sorrend:**
  1. **Nemere karakterleírása** (a fejlesztő írja), mert minden párbeszéd ebből következik. Ebből
     készül a rendszerprompt rövid változata is.
  2. **Az eszközsémák** a 2. fázisból. Eszközös párbeszédet csak a végleges sémára érdemes írni.
  3. **A párbeszédek**, a fejlesztő kézzel írja őket a nulláról. Claude elkészíti a formátumot és az
     ellenőrző futtatását, hogy minden párbeszéd azonnal ellenőrizhető legyen: helyesírás, beszédre
     írt stílus, formátum, illeszkedés az eszközsémára.
- **Bővítés:**
  - a felhasználói sorok változatai helyi generátorral, az ellenőrzőn átszűrve;
  - kontextus-desztilláció: a rendszerpromptos Gemma 4 31B válaszai új helyzetekre, szűrve, és
    mintavétellel kézzel átnézve.
- **Gondolkodás:** a párbeszédek többsége gondolkodás nélküli. Egy részük gondolkodással is a
  tanítóadatba kerül; a gondolkodó részt a tanított modell maga írja, és veszteség csak a válaszon van.
- **Elérhető eszközök:** a párbeszédek egy részében nem minden eszköz érhető el, mert a kipróbáló
  felhasználónak nem biztos, hogy van lámpája vagy naptára. Ilyenkor a modell nem hívja a hiányzó
  eszközt, hanem megmondja, hogy ezt most nem tudja megtenni.
- **Csevegési sablonok:** a párbeszédek egy semleges formátumban készülnek, és a konverter alakítja
  őket minden versenyző saját sablonjára és eszközformátumára.
- **Ki:** JSONL tanító-, validációs és félretett készlet versenyzőnként, egy manifest a forrásokkal,
  arányokkal, generáló modellekkel és licencekkel.
- **Kész, ha:** minden párbeszéd és változat átment az ellenőrzőn, a kézzel átnézett minta rendben
  van, és a félretett készlet egyetlen párbeszéde sincs a tanítóban.

### 5. Korpusz

- **Cél:** tiszta magyar szöveg a nyelvi továbbtanításhoz, a HUBOR tapasztalataival, a nulláról.
- **Hogyan:** forrásválogatás, szűrés (nyelvazonosítás, sablon- és listamaradványok, ismétlések,
  csonka szöveg, minőségi pontszám), és a mérőkészletek kizárása az átfedésvizsgálattal. A források
  licencét rögzítjük.
- **Ki:** a korpusz a `~/data/nemere/` alatt, egy manifest a forrásokkal, a szűrés lépéseivel és a
  tokenszámmal versenyzőnként.
- **Kész, ha:** egy kézzel átnézett minta tiszta, és a mérőszövegek nincsenek benne.

### 6. SFT LoRA-val

- **Cél:** a karakter, a beszédre írt stílus és az eszközformátum a súlyokban; a magyar hibaarány
  legalább ne nőjön.
- **Hogyan:** először a 4B-n, amíg a recept be nem áll; utána a többi versenyzőn. Modellenként kis
  rács a tanulási rátára, a rangra és a menetek számára; veszteség csak a modell válaszain. A legjobb
  menetet a félretett veszteség és a hibaarány együtt választja. Minden keverékben vannak eszközös
  párbeszédek, és minden tanítás után fut az eszközteszt, gondolkodással és anélkül: a 0. fázisban
  egy eszköz nélküli szövegen tanított próba-adapter a 4B-n és a 12B-n elrontotta az eszközhívást.
- **Kész, ha:** minden versenyzőn a karakter- és az eszközteszt jobb a mércénél, a hibaarány nem
  rosszabb, és az általános képességek nem romlottak, gondolkodással és anélkül is.

### 7. Preferencia-tanítás

- **Cél:** a nyelvi hibák ritkítása a modell saját kimenetén.
- **Hogyan:**
  1. Az SFT-modell kérdésenként 8–16 mintát ír magas hőmérsékleten, a tanítási kérdéseken, nem a
     mérőkészleten.
  2. Az ellenőrző címkéz: egy hibátlan és egy hibás válasz ugyanarra a kérdésre, hasonló hosszal,
     hogy a modell ne a rövidséget tanulja meg.
  3. Kiegészítésként a fejlesztő által kézzel javított párok a ritka hibatípusokra.
  4. Először elutasító mintavétel, utána DPO; ha kevés a pár, KTO.
- **Kész, ha:** a hibaarány a mércéhez és az SFT-hez képest is a zajnál nagyobb mértékben csökkent,
  és a karakter meg az eszközök nem romlottak.

### 8. Nyelvi továbbtanítás

- **Cél:** megmérni, mennyit ad a tiszta magyar szöveg, főleg a kis modelleknek.
- **Hogyan:** egy második ág. A továbbtanítás az SFT elé kerül, mert utána elrontaná a tanított
  csevegést: korpusz-LoRA, összeolvasztás, aztán ugyanaz az SFT és preferencia-tanítás, mint az első
  ágban. A két ág különbsége a továbbtanítás hatása. A kis modellek teljes adagot kapnak, a 31B annyit,
  amennyi az időbe belefér. A Gemmánál a nyers szöveg elé kézzel kell tenni a `<bos>`-t.
- **Mérés:** bit/karakter a friss szövegen, a hibaarány a témán belül és kívül.

### 9. Futtatás

- **Cél:** a tanított modellekkel lehessen beszélgetni, és hívjanak eszközt.
- **Hogyan:** fejlesztés és mérés közben az `mlx_lm.server` adapterrel; a kész modell
  összeolvasztva, `int8`-ra kvantálva az Ollamába kerül. Mindkettő a mért dekódolási beállításokkal. A parancssori ágens egy beállítással vált modellt és kapcsolja a gondolkodást. A 4B
  az M1-es MacBook Prón is fut.
- **Kész, ha:** mind az öt modell fut, az eszközök működnek, és a karakterteszt ott is átmegy.

### 10. A verseny eredménye

- **Cél:** méréssel eldönteni, mennyit ért a finomhangolás, és mennyit szűkült a különbség.
- **Hogyan:** vak olvasás 40–50 új kérdésen, témán belül és kívül, minden versenyző legjobb
  változatával. Pontozás: nyelvtani hibák száma, természetesség 1–5, tartalom külön. Mellette a gépi
  mérőszámok minden lépésről egy táblázatban, modellenként: alap → dekódolás → prompt → SFT → DPO →
  továbbtanítás.
- **Kész, ha:** egy `SUMMARY.md` megmondja, melyik módszer mennyit adott, mennyit szűkült a különbség,
  és a várakozások közül mi jött be.

## Később

A parancssori változat után, ebben a sorrendben:

1. Webes felület.
2. iPhone-alkalmazás beszédfelismeréssel és beszédszintézissel. A beszédhez a kimenetet mondatonként
   kell darabolni (a magyar sorszámok és rövidítések pontja nem mondatvég), és a hangos módban a
   gondolkodás ki van kapcsolva.

## Várakozások, a mérések előtt

Claude várakozásai, hogy legyen mihez mérni őket:

- A szóhibák jórészt a mintavétel farkából jönnek: `min_p 0.05–0.1` és `temperature 0.7` mellett a nem
  létező szavak száma minden modellen a felére vagy kevesebbre esik.
- Kiinduláskor a sorrend magyarul: Gemma 31B, Gemma 12B, EuroLLM 9B, Qwen 9B, Qwen 4B. Eszközhívásban
  a Qwenek jobbak, mint a méretük alapján várnánk, az EuroLLM gyengébb.
- Az SFT főleg a karaktert, a stílust és a formátumot javítja; a szóhibákon kevésbé.
- A preferencia-tanítás hozza a legnagyobb nyereséget a szóhibákon, és a kis modelleken többet, mint a
  31B-n.
- A témán belül a különbség jelentősen szűkül; a témán kívül sokkal kevésbé. A továbbtanítás a kis
  modelleken mérhetően javít, a 31B-n alig.
- A 8 bites kvantálás a kis modellek magyarságán alig látszik, a 4 bites már igen.
- A számtoldalékok és a regiszter tartanak ki a legtovább; itt a kézzel javított párok számítanak a
  legtöbbet.

## Nyitott kérdések

- **A korpusz forrásai:** milyen szövegekből épüljön, és milyen licencfeltételekkel.
- **Nemere karaktere:** a fejlesztő írja meg; ettől függ a rendszerprompt és minden párbeszéd.
- Nyilvános lesz-e valamelyik adapter vagy modell.
