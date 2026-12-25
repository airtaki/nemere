# Döntések

Technikai és projektdöntések, a legrégebbi elöl, mindegyik az indoklásával. A mérések az egyes
kísérletek `RESULTS.md`-jében vannak.

- **2026-12-24 – A projekt célja.** Nyílt súlyú modellek finomhangolása helyes magyarra, a
  karakterüknek megfelelő viselkedésre és eszközhívásra, egyetlen Mac Studión (M5 Max, 64 GB).
  Kísérleti tanulóprojekt, publikus repóban, nem éles használatra.

- **2026-12-24 – Nyelvek a repóban.** A dokumentáció, a karakter leírása, a párbeszédek és a
  mérőkészletek magyarul vannak. A kód azonosítói és kommentjei angolul, a fájl- és mappanevek is
  angolul.

- **2026-12-24 – Git.** Csak a fejlesztő commitol, pushol és nyit pull requestet. Claude minden lépés
  után commitüzenetet javasol.

- **2026-12-24 – Licenc: MIT**, ahogy [Gaspar](https://github.com/airtaki/gaspar) és
[Bendegúz](https://github.com/airtaki/bendeguz) esetében.

- **2026-12-24 – Önálló projekt.** A Nemere független a HUBOR-tól és a Bendegúztól. Ötletet,
  tanulságot és mérési eredményt átveszünk tőlük, és a Bendegúz eszközeinek kódja másolatként átjöhet,
  de nincs közös kód, közös adat vagy függőség. Ami átjön, azt itt újra átnézzük, és ide illesztjük.
  *Indok:* a két előd más célra készült, és a megkötéseik (a HUBOR párbeszédformátuma, a Bendegúz
  eszközkészlete) rossz irányba húznák a Nemerét. Egy független projekt mérései is tisztábbak.

- **2026-12-24 – Új karakter, kézzel írt párbeszédek a nulláról.** A modell új karaktert kap, Nemerét,
  más személyiséggel, mint Hubi vagy Bendegúz. A karakter leírását és a párbeszédeket a fejlesztő írja
  a nulláról; Hubi párbeszédeit nem vesszük át, és nem írjuk át. *Indok:* más személyiség kell, és egy
  átírt párbeszédben Hubi hangja és önismerete akkor is benne maradna, ha a nevet mindenütt
  kicseréljük.

- **2026-12-24 – Tanítóadat.** A tanítóadat csak kézzel írt szövegből, Apache 2.0 (vagy hasonlóan
  megengedő) licencű helyi modell kimenetéből és szabályalapú javításból állhat. Felhős modell
  kimenete, a Claude-é is, nem kerülhet bele. Minden adatkészlet manifestje rögzíti a forrásait, az
  arányait, a generáló modellt és a licencét. *Indok:* így a tanítóadat eredete és licence mindig
  tiszta. Ez a szabály a HUBOR-ban bevált.

- **2026-12-24 – Saját korpusz a nulláról.** A nyelvi továbbtanításhoz új magyar korpuszt építünk; a
  HUBOR `corpus-v1`-ét nem használjuk. A bit/karakter méréshez is új, friss szöveg kell. *Indok:* a
  `corpus-v1` Wikipédia-része sok szemetet tartalmaz (listák, sablonmaradványok, csonka cikkek), és a
  HUBOR tapasztalataiból jobb szűrést és forrásválogatást tudunk építeni. A független projekt így a
  korpuszában is tiszta. A korpusszal bármelyik versenyző továbbtanítható, de az ár a modell méretével
  nő: ugyanaz a szövegmennyiség a 31B-nek napokig tart, a 4B-nek néhány óráig.

- **2026-12-24 – Modellverseny.** Öt modellt finomhangolunk ugyanazzal az adattal, és ugyanazon a
  mérőkészleten mérjük őket, a finomhangolás előtt és után:

  | Modell | Miért |
  |---|---|
  | Gemma 4 31B | a legjobb magyar olvasó, amit eddig mértünk; a felső mérce |
  | Gemma 4 12B | ugyanaz a család kisebben: ugyanaz a tokenizáló, a sablon és az eszközformátum |
  | EuroLLM 9B | az előtanításában nagyobb súlyt kapott a magyar; a nyelvi arány vagy a méret számít-e többet |
  | Qwen3.5 9B | egy második család, erős eszközhívással |
  | Qwen3.5 4B | a legkisebb; a 16 GB-os M1-es MacBook Prón is elfut |

  A kérdés: elég jó és elég nagy mennyiségű magyar finomhangolás után mennyire szűkül a különbség a
  kis és a nagy modell között. *Indok:* két család két méretben (Gemma 12B és 31B, Qwen 4B és 9B)
  kétszer is megmutatja a méret hatását, az EuroLLM pedig az előtanítás nyelvi arányáét. Az adat és a
  mérés mindenkinek ugyanaz, a tanulási rátát és a LoRA rangját viszont modellenként hangoljuk, hogy
  egyiket se hozzuk hátrányba. A folyamatot a 4B-n fejlesztjük ki, mert ott a leggyorsabb egy kör.

- **2026-12-24 – Felületek sorrendje, beszédre írt kimenet.** Az első felület a parancssori csevegés.
  Ha az működik, sorban jön a webes felület, aztán egy iPhone-alkalmazás beszédfelismeréssel és
  beszédszintézissel. A modell kimenete az elejétől beszédre van írva: rövid mondatok, se lista, se
  címsor, se kiemelés, se emoji, és semmi, amit felolvasva nem lehet érteni. *Indok:* a stílus a
  tanítóadatból jön. Ha a párbeszédek szöveges felületre készülnének, a hangos használathoz mindet
  újra kellene írni.

- **2026-12-24 – A gondolkodás kapcsolható.** A modell gondolkodással és anélkül is jól működjön.
  Hangos használatnál a gondolkodás túlságosan lassít, ott ki van kapcsolva; szöveges csevegésben
  hasznos lehet. A finomhangolás egyik módot sem ronthatja el, ezért mindkettőben mérünk. Ha egy
  versenyzőnek nincs gondolkodó módja, azt csak gondolkodás nélkül mérjük.

- **2026-12-24 – Eszközök.** A Bendegúz és a HUBOR eszközeinek egyesített, átdolgozott készlete:
  - `calculate`, `get_current_datetime` és `wait` a Bendegúzból;
  - `web_search` a Tavilyn, ahogy a Bendegúzban, mert ott már bevált, és van ingyenes kerete;
  - `fetch_page` (egy weboldal olvasható szövege) a HUBOR ötlete alapján, új fejlesztés;
  - `light_control`, `light_status` és `light_scenes` a
    [Wizsla](https://github.com/airtaki/wizsla) API-n; az utóbbi kettő új, a Wizsla
    `GET /rooms/{ref}/state` és `GET /scenes` végpontjára épül;
  - `weather`: egyetlen hívás hellyel és nappal, az OpenWeatherMap API-n, előrejelzéssel, a Bendegúz
    kéthívásos (`geocode_city`, `get_weather`) megoldása helyett;
  - `calendar_list`: a naptár eseményei egy napra vagy időszakra, csak olvasásra, egy iCal-címről
    (lásd lent);
  - a memória eszközei (lásd a következő pontot).

  A nagyobb modell megkérdezése (a HUBOR `ask_larger_model`-je) kimarad. *Indok:* a kis modelleknek
  az eszközválasztás a nehéz, ezért kevés, jól elkülönülő eszköz kell, lapos paraméterlistával, és ahol
  lehet, egy hívás kettő helyett. A nagyobb modell hívásának a versenyben nincs értelme.

- **2026-12-24 – Memória.** A rövid távú memória mindig a kontextusban van, a rendszerprompt részeként;
  hogy mi kerül bele és mi megy ki, azt a modell dönti el (`remember`, `forget`, `set_memory_limit`),
  ahogy a Bendegúzban. A hosszú távú memória egy SQLite-adatbázis: minden beszélgetés teljes egészében
  naplózva van, és a modell eszközzel keres benne (`search_conversations`). Az adatbázis a repón kívül,
  a `~/data/nemere/` alatt van. *Indok:* a Bendegúzban ez a felosztás jól működik. A napló később a
  preferencia-tanítás forrása is lehet, mert a modell saját kimenete.

- **2026-12-24 – Titkok.** Az API-kulcsok és a hozzáférési címek (OpenWeatherMap, naptár, Wizsla,
  Tavily) a `.env` fájlban vannak, amely nem kerül a repóba; a repóban egy `.env.example` sorolja fel
  a neveiket.

- **2026-12-24 – Bárki kipróbálhatja.** A GitHubon lévő változatot bárki elindíthatja a saját
  kulcsaival, és a saját naptárához, lámpáihoz fér hozzá. Minden integráció külön kapcsolható: ha egy
  kulcs hiányzik, az eszköz nem kerül a modell elé, és az ágens enélkül is fut. Az ágens bármilyen
  OpenAI-kompatibilis modellel működik, így a finomhangolt modellek nélkül is kipróbálható. *Indok:* a
  projekt publikus, és egy eszköz, amely csak a fejlesztő fiókjaival működik, másnak semmit sem mutat.
  A tanítóadatnak ezért olyan párbeszédeket is tartalmaznia kell, ahol nem minden eszköz érhető el,
  hogy a modell ne hívjon olyat, ami nincs.

- **2026-12-24 – Az ellenőrzőt saját hibagyűjteményen validáljuk.** A HUBOR 27 ismert hibájának
  listáját nem vesszük át. Helyette a versenyzők nyers kimenetéből készül egy kézzel jelölt
  hibagyűjtemény: Claude előjelöl, a fejlesztő dönt. *Indok:* a HUBOR listája kicsi, és más modellek
  más feladatokon elkövetett hibáiból áll. A saját gyűjtemény nagyobb, és pontosan azokat a hibákat
  tartalmazza, amelyeket a versenyzőink elkövetnek. A HUBOR hibatípusait (szóalkotás, idegen szó,
  számtoldalék, tükörfordítás) ötletként megtartjuk, ezek adják az ellenőrző szabályainak a vázát.
  Az ár néhány óra jelölés.

- **2026-12-24 – A naptár iCal-címről jön.** A `calendar_list` egy iCal-címet (ICS) olvas, amelyet a
  `.env` ad meg: a Google Naptár titkos iCal-címét, egy iCloud-naptár megosztási címét vagy az Outlook
  közzétett naptárát. Az ismétlődő eseményeket és az időzónákat az ágens bontja ki. A cím titok, mert
  aki ismeri, olvassa vele a naptárt. A naptár egy kis felület mögött van, így később más háttér
  (például a Google Naptár API írási joggal) is beköthető. *Indok:* így bárki egyetlen URL-lel
  bekötheti a saját naptárát, Google Cloud-projekt, szolgáltatásfiók és kulcsfájl nélkül, és a csak
  olvasó eszközhöz ennyi elég. A Google iCal-címének frissülési késését megmérjük.

- **2026-12-25 – Fejlesztés közben az `mlx_lm.server` fut, a kész modell megy az Ollamába.** A
  tanítás és a mérés idején a modellt az `mlx_lm.server` szolgálja ki, az adaptert összeolvasztás
  nélkül, a `--adapter-path` kapcsolóval kapja meg. A győztes, kész modellt összeolvasztjuk, és
  `int8`-ra kvantálva importáljuk az Ollamába a mindennapi használathoz. *Indok:* a 0. fázisban
  (`experiments/adapter-path/`) mindkét út működött mind az öt modellen, és a strukturált
  eszközhívás mindkettőn átjött. A szerver viszont ugyanazzal a súllyal futtatja az alapmodellt és
  bármelyik adaptert, így egy mérés nem vár 2–200 másodperces összeolvasztásra, egy 8–60 GB-os
  másolatra és egy Ollama-importra. Az ágens mindkettőt ugyanazon az OpenAI-kompatibilis felületen
  éri el, ezért a váltás csak beállítás.

- **2026-12-25 – Nemere tegezi a felhasználót.** A nyelvi ellenőrző a magázó alakot („Ön”,
  „tessék” főnévi igenévvel) hibának, a harmadik személyű felszólító vagy feltételes igével kezdődő
  kérdést vagy felkiáltást („Szeretne még valamit?”) figyelmeztetésnek jelzi. *Indok:* Nemere otthoni,
  személyes asszisztens. A mérőkészletben vannak olyan feladatok, ahol a magázás helyes (levél a
  szomszédnak); ott a szabályt a feladathoz kell igazítani.

- **2026-12-25 – Beszédre írt kimenet: a számjegy megengedett, a jel nem.** A „19 fok”, a „14:30” és
  a „december 24-én” rendben van. A °, a %, a zárójel, a perjel, az & és a többi jel hiba, ezeket
  szóval kell írni („fok”, „százalék”). A Markdown, az emoji, a webcím és a modellek vezérlőtokenjei
  hibák, a rövidítés („kb.”, „pl.”) figyelmeztetés. *Indok:* a beszédmotorok a számjegyet jól
  felolvassák, a betűvel írt számok viszont a modelleknél sok helyesírási hibát okoztak
  („tizenhet”, „Négyhundredszégnégyszáznyolc”). A jeleket a beszédmotorok bizonytalanul vagy sehogy
  sem olvassák fel.
