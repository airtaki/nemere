# LoRA-próbatanítás: memória és sebesség

A 0. fázis 4. lépése. Kérdés: elfér-e mind az öt versenyző LoRA-tanítása a gépen, mennyi memória kell
hozzá, és hány tokent dolgoz fel másodpercenként 1024 és 2048 tokenes sorokkal.

## Mit csinál a mérés

A `bench.py` egy modellt és egy beállítást mér, egy folyamatban, hogy a csúcsmemória csak ehhez a
beállításhoz tartozzon. A LoRA minden rétegben minden lineáris vetítésre kerül (az mlx-lm
alapértelmezése, ha nincs kulcslista), 16-os ranggal. Az optimalizáló AdamW. Egy beállítás 25 lépés;
az első 5 bemelegítés, a sebességet a maradék 20-ból számoljuk.

**Az adat véletlen token.** A memória és a sebesség nem függ attól, mit jelentenek a tokenek, csak a
számuktól. Így a mérés pontosan a kívánt hosszú sorokkal fut, és nem kell hozzá tanítóadat, amelynek
az eredetét rögzíteni kellene. Hogy a tanítás valóban tanul, azt egy rögzített köteg ismételgetése
mutatja: a veszteségnek a 25 lépés alatt csökkennie kell. Valódi adaton a 0.4 lépés tanít először.

A beállítások modellenként, a várt memória szerint növekvő sorrendben:

| Sorhossz | Köteg | Gradiens-ellenőrzőpont |
|---|---|---|
| 1024 | 1 | be |
| 2048 | 1 | be |
| 1024 | 4 | be |
| 1024 | 1 | ki |
| 2048 | 1 | ki |

Ha egy beállítás csúcsmemóriája 48 GB fölé megy, vagy elfogy a memória, az adott modell nagyobb
beállításai kimaradnak, hogy a gép ne kezdjen lapozni. Az ellenőrzőpont nélküli beállítások akkor is
kimaradnak, ha a 2048 tokenes, ellenőrzőpontos futás már 40 GB fölött volt. A Metal ajánlott munkakészlete ezen a gépen
55,7 GB.

## Amit várunk, a futás előtt

- **Mind az öt elfér** gradiens-ellenőrzőponttal, 2048 tokenig. A csúcs nagyjából a súlyok mérete
  plusz néhány GB: a 4B kb. 12 GB, a 9B-k kb. 22–24 GB, a 12B kb. 30 GB, a 31B kb. 40–45 GB.
- **Ellenőrzőpont nélkül** a 31B 2048 tokenen nem fér el, 1024-en éppen hogy. A kisebbek elférnek,
  és 20–30%-kal gyorsabbak.
- **Sebesség** ellenőrzőponttal, 2048 tokenen: a 31B kb. 200–300 token/s (a PLAN.md becslése), a
  12B kb. 600, a 9B-k kb. 800, a 4B kb. 1500–2000 token/s.
- **A Qwen3.5** lineáris figyelmű rétegei (gated delta) lassabbak lehetnek a tanításban, mint a
  méretük alapján várnánk, mert ezekre kevésbé optimalizált a kód.
- A rögzített köteg vesztesége minden modellen csökken.

## Eredmény

Futások, 2026. december 24–25., mlx 0.33.0, mlx-lm 0.32.2, mlx-lm-lora 5.10.2. A 31B a saját 8 bites
konverziónkon fut, a többi bf16-ban. A tanítható paraméterek a 4B-n 32 millió, a többin arányosan
több.

### A Qwen3.5 és a lineáris figyelem

Az első próbán a Qwen3.5 4B 1024 tokenen csak **88 token/s**-ot ért el (a rögzített futás:
`2026-12-25-001154-qwen3.5-4b-unpatched`, 85,5 token/s, 18,4 GB). Az ok: tanítás közben az mlx-lm a
Qwen3.5 lineáris figyelmű (gated delta) rétegeit egy Python-ciklusban, tokenenként számolja, mert a
gyors Metal-kernelnek nincs visszafelé ága (`use_kernel=not self.training` a `qwen3_5.py`-ban). Az
mlx-lm-ben ez ismert hiba, két nyitott javítás van rá (ml-explore/mlx-lm#1870 és #2021).

Az MLX 0.33-ban viszont már van gyors, visszafelé is számoló `mx.fast.gated_delta_update`, és az
mlx-lm-lora tanítói (SFT, DPO és a többi) ezt a `recurrent_patch` modullal be is kapcsolják. A mérés
a Qweneken ugyanezt teszi; ezzel a 4B **1164 token/s**, tizenháromszor gyorsabb, és 18,4 helyett 11,3
GB-ot használ.

**Ugyanazt számolja-e?** A `check_recurrent.py` egy rögzített, 256 tokenes kötegen összeveti a
veszteséget és mind a 496 LoRA-gradienst a két úton (`2026-12-25-001127-recurrent-check`):

| Modell | Veszteség (gyors / lassú) | Koszinusz, legrosszabb | Koszinusz, medián |
|---|---|---|---|
| Qwen3.5 4B | 14,4348 / 14,4319 | 0,9965 | 0,9998 |
| Qwen3.5 9B | 14,2017 / 14,2000 | 0,9955 | 0,9998 |

A legnagyobb eltérés mindkettőn az `in_proj_a` vetítésen van, amely a kapu lecsengését adja, és
exponenciálison át hat. Az eltérés akkora, amekkorát a bf16 kerekítése két különböző számítási
sorrendnél ad; tanításra alkalmasnak tartjuk. A gradiensek a `~/data/nemere/work/lora-bench/`
alatt vannak, a repóban csak az összevetés szövege.

### Memória és sebesség

| Modell | 1024, ckpt | 2048, ckpt | 1024 × 4, ckpt | 1024, nincs ckpt | 2048, nincs ckpt |
|---|---|---|---|---|---|
| Qwen3.5 4B | 11,3 GB, 1164 | 13,3 GB, 1183 | 17,0 GB, 1203 | 21,5 GB, 1527 | 33,2 GB, 1536 |
| Qwen3.5 9B | 21,5 GB, 776 | 24,0 GB, 782 | 28,9 GB, 809 | 33,9 GB, 1034 | 48,9 GB, 1017 |
| EuroLLM 9B | 21,1 GB, 755 | 22,7 GB, 746 | 25,7 GB, 789 | 33,1 GB, 1010 | 46,1 GB, 969 |
| Gemma 4 12B | 29,4 GB, 460 | 33,8 GB, 419 | 42,8 GB, 476 | 53,4 GB, 629 | kimaradt |
| Gemma 4 31B, 8 bit | 38,7 GB, 190 | 43,1 GB, 170 | 51,9 GB, 190 | kimaradt | kimaradt |

Csúcsmemória és token/s; ckpt = gradiens-ellenőrzőpont. A 12B 2048 tokenes, ellenőrzőpont nélküli
beállítása azért maradt ki, mert az 1024 tokenes már 53,4 GB volt. A 31B két ellenőrzőpont nélküli
beállítása azért, mert a 4-es köteg 51,9 GB-ig ment.

- **Mind az öt elfér** ellenőrzőponttal, 2048 tokenig, ahogy vártuk. A memória a várt sávban van, a
  12B valamivel fölötte (33,8 GB a várt kb. 30 helyett).
- **A sebesség a vártnál kisebb a nagyokon:** a 31B 170–190 token/s (várt 200–300), a 12B 420–480
  (várt kb. 600), a 4B 1160–1200 (várt 1500–2000). A 9B-k a várt kb. 800 körül vannak.
- **Az ellenőrzőpont nélkül** 30–35%-kal gyorsabb (várt 20–30%), de a memória a két-háromszorosára
  nő. A köteg növelése alig gyorsít: a gép egy sorral is ki van használva.
- **A Qwen3.5 a gyors úton** a méretének megfelelően gyors: a 9B az EuroLLM-mel egy szinten van. A
  „lassabbak lehetnek” várakozás a sima mlx-lm-re sokszorosan igaz volt, a javított útra nem.

### Tanul-e?

A rögzített köteg vesztesége minden futásban csökkent, de sok a kiugrás, és a modellek
különbözőképpen viselkednek. Az EuroLLM 25 lépés alatt szinte megtanulja a köteget (12,7-ről
0,04-re). A Gemmák kb. 12,5-nél állnak meg; ez a 262 ezres szókincs egyenletes eloszlásának
vesztesége, vagyis megtanulják, hogy a tokenek véletlenek. A Qwenek a kettő között vannak. A
kiugrások arra utalnak, hogy az 1e-4-es tanulási ráta 20-as LoRA-skálával ezeken a modelleken
túl nagy; a valódi tanításnál modellenként hangoljuk.

### Ami ebből következik

- **Egységes beállítás a versenyhez:** gradiens-ellenőrzőpont mindenhol, 2048 tokenes sorok, 1-es
  köteg. Így mind az öt ugyanazon a kódúton tanul, és a 31B is 43 GB-tal elfér. A kis modelleken az
  ellenőrzőpont nélküli út gyorsabb, de a 31B-n nem fér el, és a beállítás csak a sebességet
  változtatja, az eredményt nem.
- **Idő:** kétmillió token (nagyjából kétezer közepes párbeszéd) egy epochja a 31B-n kb. 3,3 óra, a
  12B-n 1,3 óra, a 9B-ken kb. 45 perc, a 4B-n kb. 30 perc. Ötvenmillió token továbbtanítás a 31B-n
  kb. 3,4 nap, a 12B-n kb. 1,4 nap, a 9B-ken kb. 18 óra, a 4B-n kb. 12 óra.
- **A Qwenek csak az mlx-lm-lora tanítóival tanítsunk**, vagy saját kódban ugyanezzel a javítással,
  különben tizenháromszor lassabbak.
