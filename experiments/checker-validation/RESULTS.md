# Az ellenőrző hitelesítése

Az 1.3 lépés. A nyelvi ellenőrzőről (`src/checker/`) itt mérjük meg, hány valódi hibát talál meg,
és hányszor jelez ott, ahol nincs hiba. Ehhez két dolog kell:

- **Egy kézzel jelölt hibagyűjtemény** a versenyzők nyers kimenetéből. Claude előjelöl, a fejlesztő
  dönt. A jelölés nem az ellenőrző jelzéseiből indul, hanem a szövegek elolvasásából, különben csak
  azt látnánk, amit az ellenőrző már úgyis megtalál.
- **Tiszta kontrollszövegek**, amelyekben nincs hiba: ezeken mérjük a téves jelzéseket. A forrásuk
  még nyitott kérdés.

A kész feltétele a PLAN.md szerint: az ellenőrző a jelölt hibák legalább 80%-át megtalálja, és a
tiszta szövegen alig jelez.

## Az előcsalogató kérdések

A `prompts.jsonl` 48 kérdést tartalmaz. Claude írta őket, kifejezetten arra, hogy a hibák
sűrűsödjenek:

- számjeggyel írt számok, amelyekhez toldalék kell (8);
- idegen nevek, amelyek toldalékot kapnak (8);
- hosszabb magyarázat, ahol a szóalkotás a leggyakoribb (8);
- hétköznapi tanács (6);
- történet és leírás (5);
- megszólítás: a felhasználóhoz szóló válasz (3), illetve levél, ahol a magázás helyes (3);
- betűvel írt számok számolással (4);
- vélemény, beszélgetés (3).

Ezek se nem tanítóadat, se nem mérőelem. Mégis távol kell tartani őket a tanítóadattól, hogy a
hitelesítés ne a megtanult válaszokon fusson: az 1.4 lépés átfedésvizsgálata ezt a fájlt is nézi.
Minden kérdés címkét kap arról, hogy tegeznie kell-e a válasznak (`tegez`), vagy a megszólítás a
feladattól függ (`free`, a leveleknél).

## A generálás

Mind az öt versenyző mindegyik kérdésre egy választ ad, a betöltési próba rendszerpromptjával,
gondolkodás nélkül, legfeljebb 400 tokennel. A betöltési próbától eltérően ez nem mohó dekódolás,
hanem mintavétel: hőmérséklet 0,7, top-p 0,95, kérdésenként rögzített maggal. A cél a valódi
használathoz hasonló kimenet, a hibagyűjteményhez ez kell. A HUBOR szerint a kitalált szavak egy
része éppen a mintavételből jön; a betöltési próbán a két Gemma mohó dekódolással is írt ilyet.

Futtatás, modellenként külön folyamatban:

```bash
uv run --project train python -I experiments/checker-validation/generate.py \
  ~/data/nemere/models/qwen3.5-4b --out experiments/checker-validation/results/BATCH
```

## Amit várunk, a futás előtt

- **A hibák többsége a két Gemmánál lesz**, főleg kitalált szavak. Mintavétellel többet várunk,
  mint a betöltési próba mohó dekódolásánál: ott ezer szóra 33–41 jelzés jött.
- **A Qwen 4B** nyelvtani hibákat ejt (egyeztetés, vonzat), ezekből az ellenőrző keveset lát. Itt
  lesz a legnagyobb a különbség a jelölt és a megtalált hibák között.
- **Az EuroLLM** Markdownt és emojit ír; ezt az ellenőrző biztosan megfogja.
- **A számjeggyel írt számok** a kérdésekből átkerülnek a válaszokba, így a számtoldalék-szabály
  végre próbát kap. Hibát a Qwen 4B-nél és a Gemmáknál várunk.
- **A leveleknél** a magázás helyes. A megszólítás szabályát ezeken a feladat címkéje szerint kell
  kezelni; ha nem tesszük, téves jelzések jönnek.
- **A 80%-os cél** a mostani szabályokkal valószínűleg nem teljesül, ha a jelölés minden hibát
  számol. A szóalapú és a formai hibákon igen, a nyelvtaniakon nem. Ezért a megtalálási arányt
  hibatípusonként is közöljük.

## Eredmény

A mintavétel 2026-12-25-én futott, a mappája `results/2026-12-25-generation/`. A jelölés és a
pontozás ugyanott van: `marks.jsonl`, `checker.jsonl` és `score.md`. A pontozó parancsa:

```bash
node experiments/checker-validation/score.ts experiments/checker-validation/results/2026-12-25-generation --all
```

### Egy hiba a generálásban: a Gemma 12B elnyomott tokenjei

Az első futásban a Gemma 12B 48 válaszából 31-ben `<audio|>` vagy `<image|>` token volt, sokszor
szó közepén („a sz<audio|>elveszter”), és utána a szöveg szétesett. Az ok: a 12B
`generation_config.json`-ja ezt a két tokent `suppress_tokens` alatt felsorolja, vagyis a gyártó
szerint generáláskor soha nem választhatók. Az mlx-lm ezt a beállítást nem olvassa. A modell
egyébként ezekre a tokenekre tesz nagy valószínűséget: „…december 25-én, a sz” után 99,7%,
„…mélyebb és gyorsabb” után 95,6%. Elnyomás nélkül tehát a mintavétel szinte biztosan ezeket
választja. A másik négy versenyző nem sorol fel ilyen tokent.

A betöltési kódot a transformers `gemma4_unified` modelljével soronként összevetettem: a figyelem,
a normálás, a beágyazás és a kimeneti réteg megegyezik, a hiba tehát nem a betöltésben van.

A `generate.py` most beolvassa a `suppress_tokens` listát, és ezeket a tokeneket kizárja a
mintavételből. A lista a `run.json`-ba is bekerül. A 12B válaszait újragenerálta, a hibás futás a
`results/2026-12-25-gemma-12b-unsuppressed/` alatt maradt meg. Ugyanazzal a maggal az új válaszok
ott egyeznek a régiekkel, ahol a régi futás nem választott elnyomott tokent. A javítás után a 12B
még mindig sok kitalált szót ír, de ezek már a modell saját hibái.

Ez a korábbi mérések egy részét is érinti, lásd lent, a „Mit érint még” részben.

### A jelölés

Claude mind az öt modell 48–48 válaszát elolvasta, és bejelölt minden nyelvi és formai hibát,
amit talált, a ténybeli tévedéseket kivéve. Ez 1080 jelölés. Egyik sincs még elfogadva vagy
elvetve: a döntés a fejlesztőé, addig minden szám ideiglenes. Egyetlen jelölő dolgozott, ezért a
jelölés pontosságát most nem tudjuk mérni.

Egy kivétel van a szövegből induló jelölés alól. Az EuroLLM 495 formai jelölését (Markdown,
emoji, jel) az ellenőrző jelzéseiből vettem át, egyenként átnézve, mert kézzel ennyit nem lett volna
értelme felvenni. Egyet elvetettem: az „Apple TV+” pluszjele a név része. Emiatt a formai
típusokon a 100% az EuroLLM-nél körkörös. A megtalálási arányt ezért nyelvi és formai részre
bontva közöljük.

### Megtalálás: a formai hibák

A Markdown, az emoji és a jel 522 jelölésének mindegyikét megtalálta az ellenőrző. A két Qwen és
a Gemmák formai hibáit kézzel jelöltem, ott sem maradt ki egy sem. A formai szabályok tehát
megbízhatóak.

### Megtalálás: a nyelvi hibák

| Típus | Jelölt | Megtalált | Arány |
|---|---|---|---|
| kitalált szó (nonword) | 187 | 143 | 76% |
| idegen szó (foreign) | 20 | 17 | 85% |
| számtoldalék | 2 | 2 | 100% |
| vessző | 2 | 1 | 50% |
| tükörfordítás (calque) | 14 | 3 | 21% |
| helyesírás (egybe- és különírás) | 29 | 4 | 14% |
| nyelvtan (grammar) | 88 | 10 | 11% |
| névelő | 22 | 2 | 9% |
| rossz rag (case) | 30 | 2 | 7% |
| szóválasztás | 122 | 8 | 7% |
| egyeztetés | 25 | 0 | 0% |
| megszólítás | 17 | 0 | 0% |
| **összesen** | 558 | 192 | 34% |

| Modell | Nyelvi jelölés | Megtalált | Arány |
|---|---|---|---|
| Gemma 4 12B | 213 | 93 | 44% |
| Gemma 4 31B, 8 bit | 94 | 38 | 40% |
| EuroLLM 9B | 80 | 27 | 34% |
| Qwen3.5 4B | 92 | 20 | 22% |
| Qwen3.5 9B | 79 | 14 | 18% |

A 80%-os cél nyelvi hibákon nem teljesül. Az ellenőrző lényegében szóhiba- és formaszűrő: a
kitalált és az idegen szavakat jól fogja, a nyelvtani, vonzat- és szóválasztási hibákat alig. A
modellek közti különbség is ebből jön: a Gemmák hibáinak nagy része kitalált szó, a Qwenekéi
nyelvtan és szóválasztás.

A kimaradt kitalált szavaknak két fajtája van:

- **Létező alak, rossz helyen:** a „vészek”, a „téten”, az „Esten” és a „barnak” valódi szóalak,
  csak a mondatba nem illik. Ezt helyesírás-ellenőrzéssel nem lehet megfogni.
- **A Hunspell elfogadja, mert szabály szerint képezhető:** a „megfedeznek”, a „nagyodnak”, az
  „igényez”, a „csengőztetést” és a „játékkel” ilyen. A magyar Hunspell a toldalékolást és az
  összetételt szabályokból állítja elő, ezért sok nem létező alakot is jónak lát.

A megszólításnál mind a 17 jelölés kimaradt. A szabály csak a kérdő vagy felkiáltó mondat első
szavát nézi, a kimaradt magázások viszont kijelentő mondatban vannak, főleg receptekben és
utasításokban: „Főzzön”, „Pirítsa”, „Kerülje”.

### Téves jelzések

A nyelvi szabályok 241 hibát jeleztek, ebből 43-hoz nem tartozik jelölés. A pontosság tehát
nagyjából 82%. A 43 jelzés csoportjai:

| Csoport | Darab | Példa |
|---|---|---|
| Név, amelyet az angol szótár ismer | 15 | Steve (6), Jobs, Gates, Batman, Nolan, iOS, macOS, Sonos |
| Létező szó, amely a szótárból hiányzik | 9 | sünci (3), vizitra, vizionárius, perronon, húszszor, cseppeit, backend |
| Okos- kezdetű összetétel | 6 | okoskonyha, okosajtó, okosházába, okostévék, szuperokos |
| Angol idézet zárójelben | 6 | (To be or not to be), (All the world’s a stage) |
| Kisbetűs angol szó egy névben | 2 | Tower of London |
| Levágott válasz utolsó szava | 2 | „cip”, „klím” |
| Vitatható | 3 | „például hogy”, „tizenkettet” (2) |

A formai szabályok egyetlen téves jelzése az „Apple TV+” pluszjele volt. Figyelmeztetésből 61
maradt pár nélkül: 46 rövidítés (ezeket nem jelöltem), 9 chatbotsablon, és 6 toldalékolt idegen
név, ahol a toldalék helyes volt.

### Összevetés a várakozással

- **A Gemmák hibái valóban főleg kitalált szavak.** A 12B-é a legtöbb: 213 jelölés 2461 szóban, már
  az elnyomott tokenek kizárása után.
- **A Qwen 4B-nél nagy a különbség a jelölt és a megtalált hibák között**, ahogy vártuk. A Qwen
  9B-nél még nagyobb: 18%.
- **Az EuroLLM Markdownt és emojit írt**, és az ellenőrző mindet megfogta.
- **A számtoldalék-szabály** mindkét jelölt esetet megtalálta, köztük a „200-es”-t (helyesen
  „200-as”). Ennyi esetből a szabályról még nem lehet sokat mondani.
- **A leveleknél** a feladat címkéje bevált: a magázó levelekre nem jött téves megszólítás-jelzés.
- **A 80% nem teljesült**, ahogy előre sejtettük. A szó- és formahibákon közel jár vagy felette
  van, a nyelvtaniakon messze alatta.

### Amit javítani lehetne, de még nem tettem

Mindegyik ugyanezen a gyűjteményen lett kitalálva, ezért ha bevezetjük, egy új gyűjteményen kell
újramérni, különben a szabályt a mérőhalmazra szabjuk.

- **Nevek:** a mondat eleji nagybetűs szót is névként kezelni, ha a mondatban másutt is
  nagybetűvel áll, vagy ha egy másik nagybetűs szó követi. Ezzel 15 téves jelzés tűnne el.
- **Saját kiegészítő szótár** a hiányzó, létező szavakra és az okos- összetételekre.
- **Névelő számjegy előtt:** „az 5”, „az 1848-as”, „a 80-as”. A névelőt a szám kiejtése dönti el,
  a számnévírónk már tudja, hogyan hangzik egy szám. 22 jelölt névelőhibából több ilyen.
- **Magázás kijelentő mondatban:** a mondat eleji, harmadik személyű felszólító igét tegező
  feladatban hibának venni. A kockázat az olyan mondat, mint „A tészta pihenjen egy órát”.

A nyelvtani, vonzat- és szóválasztási hibákra szabály nem lesz elég. Ezekre a vak olvasás (1.7) és
a bit/karakter mérés (1.6) való. Az ellenőrző hibaaránya ezért a versenyben a szóhibák és a forma
mércéje legyen, ne a nyelvhelyesség egészéé.

### Ami még hiányzik

- **A fejlesztő döntése** az 1080 jelölésről. Utána a pontozó `--all` nélkül csak az elfogadott
  jelöléseket számolja.
- **A tiszta kontrollszövegek.** A téves jelzéseket most csak a hibás szövegekben mértük, a
  forrásuk még nyitott kérdés.

### Mit érint még

- **A betöltési próba (0.2) és a helyesírási alapmérés (1.1) 12B-s eredményeit.** Mindkettő
  elnyomás nélkül futott, ezért a 12B ottani szóhibái részben ebből jönnek. A betöltési próba
  RESULTS.md-jébe utólagos megjegyzés került.
- **Minden későbbi generálást.** Az `mlx_lm.server` sem olvassa a `suppress_tokens` listát. Az
  1.4-es mérőfuttatónak ezt a kérésben kell átadnia, például logit-torzítással, különben a 12B
  minden mérésben hátrányból indul.
