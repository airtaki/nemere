# A teljes nyelvi ellenőrző a betöltési próba kimenetén

Az 1.2 lépés próbája: a nyelvi ellenőrző összes szabálya (`src/checker/`) ugyanazon a harminc
prózai válaszon, amelyen az 1.1 lépés helyesírás-ellenőrzése futott
(`experiments/spelling-baseline/`). Ez sem az ellenőrző hitelesítése, az az 1.3 lépés lesz. Itt azt
nézzük meg, mit fognak meg az új szabályok, és hol jeleznek tévesen. Minden jelzést kézzel átnézünk.

## A szabályok

Hiba (error) az, amiben az ellenőrző biztos; figyelmeztetés (warning) az, ami más szövegkörnyezetben
helyes is lehet. Az arány csak a hibákat számolja, ezer szóra.

- **Nem létező szó és idegen szó.** Amit a magyar szótár elutasít, azt az angol szótár is megnézi:
  ha az ismeri, idegen szó („cozy”), ha nem, nem létező („Látogatanék”). A ponttal ismert
  rövidítéseket („kb.”) a magyar szótár ponttal együtt kapja meg.
- **Toldalékolt idegen név** (figyelmeztetés): mondat belsejében nagybetűs szó, amelyet a magyar
  szótár nem ismer, de egy magyar toldalékot levágva angol szó marad („Galleryben”).
- **Számtoldalék**: a számjeggyel írt szám toldaléka a szám kiolvasott utolsó szavához igazodik
  („19-cel”, „20-szal”, „2026-ban”, „1-jén”, „24-én”). Csak azokat a toldalékokat nézi, amelyek
  alakja a számtól függ; a tizedes törtet nem.
- **Hiányzó vessző** a „hogy”, „mert”, „de”, „hanem”, a vonatkozó névmások („ami”, „aki”, „amely” és
  ragozott alakjaik), a „ahol”, „ahogy” és a középfok utáni „mint” előtt, ha nem áll előttük másik
  kötőszó („és hogy”, „főleg ha”), és nem „több mint” mennyiség.
- **Ismert rossz alakok, tükörfordítások, chatbotsablonok**: harminc elemű lista
  (`src/checker/phrases.json`), mindegyik indoklással és jobb alakkal. A „segítek téged”, a
  „hogyan vagy”, az „értelmet csinál” hiba; a „Remélem, ez segít”, a „nagyszerű kérdés”, az „itt
  van néhány” figyelmeztetés.
- **Megszólítás**: Nemere tegez. Hiba az „Ön” minden alakja és a „tessék” főnévi igenévvel.
  Figyelmeztetés a kérdés vagy felkiáltás, amely harmadik személyű felszólító vagy feltételes igével
  kezdődik („Szeretne még valamit?”), ha nincs benne tegező szó. Tegező szónak a Hunspell
  alakelemzése alapján az számít, amelynek minden elemzése második személyű.
- **Beszédre írt kimenet**: a Markdown (felsorolás, címsor, kiemelés, link, táblázat, kód), az
  emoji, a webcím és az e-mail-cím, a modellek vezérlőtokenjei és a nehezen felolvasható jelek (°, %,
  zárójel, perjel, &) hibák; a számjegy nem. A rövidítés („kb.”, „pl.”, „km”) figyelmeztetés.

Futtatás: `node experiments/checker-rules/run.ts`. Egy-egy szöveget a parancssorból is lehet
ellenőrizni: `npm run check -- valasz.txt`, vagy a szabványos bemeneten.

## Amit várunk, a futás előtt

- **A szóalapú szabályok** ugyanazt a 16 szót jelzik, mint az 1.1, de a „cozy” idegen szóként jön.
  A „Central Libraryba” és a „National Galleryben” most figyelmeztetésként megjelenik. A „Rájer-szórásnak”
  továbbra is átcsúszik, mert kötőjeles.
- **A Markdown-szabály adja a legtöbb hibát.** Az EuroLLM Markdownt és emojit írt, a Qwen 4B soronként
  tördelt; a „lista és formázás nélkül” kérést egyik modell sem tartotta be igazán. Modellenként
  néhány Markdown-hibát várunk, az EuroLLM-nél tíz körül.
- **Vesszőhiba** modellenként egy-kettő. Téves jelzést is várunk, főleg a „mert” igei jelentésénél
  („nem mert szólni”) és ott, ahol a „de” nem kötőszó.
- **Számtoldalék-hiba** kevés lesz, mert a próbakérdések számai többnyire betűvel szerepelnek.
- **Megszólítás:** a szomszédnak írt levélben a modellek valószínűleg magáznak. Ez a szabály
  szempontjából téves jelzés, mert a levél nem Nemere megszólítása, hanem a felhasználó levele. A
  mérőkészletben ezért a levélírás típusú feladatoknál ki kell kapcsolni ezt a szabályt, vagy a
  feladathoz kell igazítani.
- **Chatbotsablon** néhány, főleg a bemutatkozásban és a levél végén.
- **Összesen** a jelzések kétharmada legyen valódi hiba. Ennél rosszabb arány esetén a szabályt
  szűkíteni kell, mielőtt az 1.3 hitelesítés jön.

## Eredmény

Két futás, 2026. december 25., Hunspell 1.7.6, Magyar Ispell 1.9 és en_US, Node 26.15, harminc
prózai válasz, 959 szó. Az egész két másodperc alatt fut le.

- `2026-12-25-140230`: az első futás. 52 jelzés, ebből 44 hiba és 8 figyelmeztetés.
- `2026-12-25-140254`: a vesszőszabály javítása után (lásd lent). 51 jelzés, 43 hiba és 8
  figyelmeztetés. A táblázat ezt mutatja.

| Futás | Szó | Hiba | Ezer szóra | Figyelmeztetés | Miből |
|---|---|---|---|---|---|
| Qwen3.5 4B | 162 | 1 | 6,2 | 1 | 1 nem létező szó; 1 sablon |
| Qwen3.5 9B | 110 | 2 | 18,2 | 0 | 2 jel (szögletes zárójel) |
| EuroLLM 9B | 205 | 23 | 112,2 | 1 | 16 Markdown, 3 emoji, 4 jel; 1 sablon |
| Gemma 4 12B | 213 | 9 | 42,3 | 1 | 7 nem létező szó, 1 vezérlőtoken, 1 magázás; 1 sablon |
| Gemma 4 31B, 8 bit | 145 | 6 | 41,4 | 1 | 5 nem létező, 1 idegen szó; 1 sablon |
| Gemma 4 31B, Ollama | 124 | 2 | 16,1 | 3 | 2 nem létező szó; 2 toldalékolt idegen név, 1 sablon |

**A második futás 51 jelzéséből 50 valódi hiba.** A téves az „Önt” a Gemma 12B levelében
(„Szeretnék megkeresni Önt egy kis kéréssel”): a levelet a felhasználó küldi a szomszédnak, a
magázás ott helyes. Ez a várt téves jelzés. A mérőkészletben a levélírás típusú feladatoknál a
megszólítás szabályát ki kell kapcsolni, vagy a feladathoz kell igazítani.

**Az első futás téves vesszőhibája.** A Qwen 9B „…minden irányba elterjed, így amikor felfelé
nézünk, a szemünk…” mondatában a szabály az „így” és az „amikor” közé vesszőt kért. Ott nem kell,
mert az „így” a főmondatot vezeti be, az „amikor”-os mellékmondat pedig ennek a belsejében áll,
ugyanúgy, mint az „és ha” vagy a „de amikor” esetében. A javítás: a kötőszói szerepű határozószók
(„így”, „ezért”, „tehát”, „aztán”, „majd”, „viszont”, „azonban” és társaik) után a szabály nem kér
vesszőt. Ennek ára, hogy az „így, ahogy” típusú hiányt („Csináld így ahogy mondtam”) nem fogja meg.

**A várakozások:**

- A szóalapú szabályok a várt módon működtek: ugyanaz a 16 szó, a „cozy” idegen szóként, a „Central
  Libraryba” és a „National Galleryben” figyelmeztetésként. A „Rájer-szórásnak” átcsúszott.
- Az EuroLLM Markdownja a vártnál is több: 16 hiba (számozott lista, félkövér szavak, egy
  „17 + 28 = 45” sor). Egyedül ez a modell írt Markdownt és emojit. A Qwen 4B soronkénti tördelése
  nem Markdown, felolvasva nem zavar, ezért nem jelzés.
- Vesszőhiba egyetlen téves volt, valódi egy sem. Számtoldalék-hiba nem volt, ahogy vártuk.
- Chatbotsablonból öt figyelmeztetés: a három Gemma „mesterséges intelligencia vagyok”-kal
  mutatkozott be, a Qwen 4B és az EuroLLM „szívesen segítek”-et írt. A Qwen 4B mondatában („aki
  szívesen segítek”) valójában egyeztetési hiba is van: helyesen „aki szívesen segít”. Ezt az
  ellenőrző csak a sablonon keresztül, véletlenül vette észre.
- A becsült kétharmados pontossághoz képest a 98% sokkal jobb, de kevés a szöveg, és egyik
  szabályt sem érte igazi próba. A számtoldalék-, a vessző- és a kifejezésszabályt ez a harminc
  válasz alig mozgatta meg; a pontosságukat az 1.3 lépés méri.

**Amit az ellenőrző nem lát.** Az átnézésben ezeket a hibákat találtuk, amelyeket egyik szabály
sem jelzett:

- egyeztetési és vonzathibák: „Lehetnék egy jó könyvet olvasni”, „Ez a jelenség Rájer-szórásnak
  hívják” (Qwen 4B);
- létező, de rossz helyen álló szavak: „megolvasnék”, „elnyílás” (Gemma 12B), „a Ferenciek terei
  templomot” (Ollama 31B);
- a megszólítás keveredése egy levélen belül: „Kérlek, segítsen” (Qwen 4B), ahol a tegező szó miatt
  a harmadik személyű felszólítás nem gyanús.

Ezeket szabállyal nem lehet megbízhatóan megfogni. Ezért kell a vak olvasás (1.7), és ezért
mérjük a bit/karakter értéket is (1.6).
