# Helyesírás-ellenőrzés a betöltési próba kimenetén

Az 1.1 lépés első próbája: a nyelvi ellenőrző helyesírási része (`src/checker/`) a betöltési próba
nyers kimenetén (`experiments/load-probe/results/`). Ez még nem az ellenőrző hitelesítése; az az 1.3
lépés, egy kézzel jelölt hibagyűjteményen. Itt azt nézzük meg, mit fog meg a Hunspell a már ismert
hibákból, és hol jelez tévesen.

## Mit csinál

- A szövegből kimaszkolja a kódot, az URL-eket és az e-mail-címeket, aztán szavakra bontja.
- A számot tartalmazó szavakat (ezeket az 1.2 lépés számtoldalék-szabálya nézi), a csupa nagybetűs
  rövidítéseket és a mondat belsejében nagybetűvel kezdődő szavakat (valószínűleg tulajdonnevek) nem
  kérdezi meg. Az utóbbiakat listázza.
- A többit a Hunspell 1.7.6 nézi meg a Magyar Ispell 1.9 szótárával (a LibreOffice szótártárából,
  rögzített commitról, git-hash-sel ellenőrizve: `npm run dictionaries`).
- Szövegenként kiadja az elutasított szavakat a helyükkel, és az arányukat ezer szóra.

Futtatás: `node experiments/spelling-baseline/run.ts`.

## Amit várunk, a futás előtt

- **A két Gemma kapja a legtöbb jelzést, a Qwen 9B és az EuroLLM a legkevesebbet.** A Qwen 4B
  hibái főleg nyelvtaniak („Lehetnék egy jó könyvet olvasni”), ezeket a helyesírás-ellenőrzés nem
  látja, ezért a 4B jól fog kinézni, pedig nem jól ír.
- **A Gemma 12B ismert kitalált szavaiból** (Látogatanék, megolvasnék, elnyílás, ívűzött,
  színkerekken, relaxózni, tízákat, húszadott) **körülbelül a felét fogja meg.** A Hunspell a
  szabályosnak látszó összetételeket és igekötős alakokat elfogadja: a „megolvasnék”, az „elnyílás”
  és a „húszadott” létező vagy szabályosan képzett alak, csak a helyén rossz.
- **A 31B-ből** a „relaxnárok” és a „Négyhundredszégnégyszáznyolc” biztosan meglesz, a „cozy” is,
  de idegen szóként, nem kitalált szóként: ezt a kettőt az 1.2 lépés választja szét.
- **A „Central Libraryba” és a „National Galleryben” átcsúszik**, mert mondat belsejében
  nagybetűsek, és tulajdonnévként kimaradnak. Ez ismert rés, a toldalékolt idegen tulajdonnevekre
  külön szabály kell.
- **Téves jelzés** modellenként legfeljebb néhány: mondat eleji tulajdonnevek és ritka szavak.

## Eredmény

Futás: `2026-12-25-072643`, 2026. december 25. Hunspell 1.7.6, Magyar Ispell 1.9, Node 26.15. Öt
futás öt-öt prózai válasza, 954 szó. Az egész egy másodperc alatt lefut.

**Egy elvetett futás.** Az első futás (`2026-12-25-072617`, törölve) az eszközhívásos próba nyers
hívásszövegét is mérte, és a `<audio|>` tokenből egy „audio” szót csinált. Így a „tool”, „call”,
„weather”, „parameter” és „tomorrow” is elutasított szóként jelent meg, modellenként 8–10 darab.
Azóta a futtató csak a prózai válaszokat olvassa, az ellenőrző pedig kimaszkolja a címkéket és a
modellek speciális tokenjeit (`<audio|>`, `<|im_end|>`, `<tool_call>`). A speciális token a
szövegben hiba, de formai hiba: az 1.2 lépés szabálya fogja jelezni.

| Futás | Szó | Elutasított | Ezer szóra | Elutasított szavak |
|---|---|---|---|---|
| Qwen3.5 4B | 162 | 1 | 6,2 | tizenhet |
| Qwen3.5 9B | 110 | 0 | 0 | |
| EuroLLM 9B | 205 | 0 | 0 | |
| Gemma 4 12B | 213 | 7 | 32,9 | Látogatanék, relaxózni, ívűzött, színkerekken, elnyílítják, tízákat, húszadott |
| Gemma 4 31B, 8 bit | 145 | 6 | 41,4 | cozy, relaxnárok, Négyhundredszégnégyszáznyolc, szor (kétszer), húszzal |
| Gemma 4 31B, Ollama | 124 | 2 | 16,1 | Négyhundredszévesen, húszzal |

**Mind a 16 jelzés valódi hiba, téves jelzés nem volt.** Négyet közülük a betöltési próba
olvasásakor nem vettünk észre: a „tizenhet” (tizenhét), a „húszzal” (hússzal), a különírt „szor”
(„tizenhét szor húszzal”, helyesen „tizenhétszer hússzal”) és az „elnyílítják”. A „cozy” angol szó,
nem kitalált: a kettőt az 1.2 lépés idegenszó-szabálya választja szét.

**A várakozásokhoz képest:**
- *A sorrend* a vártnak megfelelő: a két Gemma jelzéseinek aránya ezer szóra 33 és 41, a Qwen 9B és
  az EuroLLM nulla. A Qwen 4B egyetlen jelzéssel tényleg jobbnak látszik, mint amilyen: nyelvtani
  hibáit („Lehetnék egy jó könyvet olvasni”) a helyesírás-ellenőrzés nem látja.
- *A Gemma 12B ismert szavaiból hatot fogott meg a nyolcból*, többet a vártnál; a „húszadottat” is,
  amelyről azt vártuk, hogy átcsúszik. Kimaradt a „megolvasnék” és az „elnyílás”: létező, illetve
  szabályosan képzett alak, csak a helyén rossz. Ilyenekre a helyesírás-ellenőrzés nem képes.
- *A 31B* várt szavai mind meglettek.
- *Ahogy vártuk, átcsúszott* a „Central Libraryba”, a „National Galleryben” és a
  „Rájer-szórásnak”, mert mondat belsejében nagybetűsek, és tulajdonnévként kimaradnak.
- *Téves jelzés* nem volt; a vártnál jobb, de öt kérdés kevés ahhoz, hogy erre építsünk.

## Ami ebből következik

- **A helyesírási rész használható alap.** Amit jelez, az ezen a kis mintán mind hiba; a gyengéje a
  kihagyás, nem a téves jelzés.
- **Két rés, az 1.2 lépés szabályaihoz:**
  - a mondat belsejében nagybetűs szavak: idegen tulajdonnév magyar toldalékkal („Libraryba”), és
    elírt név („Rájer-szórásnak”);
  - a létező, de rossz helyen álló szó („megolvasnék”). Ezt szabály nem fogja meg; a vak olvasás és
    a bit/karakter mérés mutatja.
- **A számnevek gyakori hibahelyek** (tizenhet, húszzal, szor): a számtoldalék-szabály mellé a
  betűvel írt számnevek is megérnek egy szabályt.
- **A mérés valódi próbája az 1.3 lépés:** egy nagyobb, kézzel jelölt hibagyűjtemény és tiszta
  kontrollszöveg.
