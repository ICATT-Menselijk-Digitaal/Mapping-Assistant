# 4. Transformaties

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Wanneer is een transformatie nodig?](#wanneer-is-een-transformatie-nodig)
- [In welke volgorde los je problemen op?](#in-welke-volgorde-los-je-problemen-op)
- [Stap 1: automatisch oplossen](#stap-1-automatisch-oplossen)
- [Stap 2: oplossen met AI](#stap-2-oplossen-met-ai)
- [Stap 3: zelf een expressie schrijven](#stap-3-zelf-een-expressie-schrijven)
- [Een probleem zelf afvinken](#een-probleem-zelf-afvinken)
- [De regel bekijken, bewerken en verwijderen](#de-regel-bekijken-bewerken-en-verwijderen)

Een transformatie is een regel die een waarde aanpast, zodat die in het doelveld past. Je vindt ze door een koppeling te openen.

> **Goed om te weten:** MAP legt de regels alleen vast. De migratietool voert ze later uit. Je ziet in MAP dus geen voorbeeld van het resultaat. Test belangrijke regels daarom altijd met een proefmigratie.

## Wanneer is een transformatie nodig?

Zodra je twee velden koppelt, vergelijkt MAP hun eigenschappen. Verschillen staan onder **Gedetecteerde problemen**:

| Melding | Wat is er aan de hand? |
|---|---|
| **Maximale lengte overschreden** | De brontekst kan langer zijn dan in het doelveld past |
| **Bronveld is optioneel, doelveld is verplicht** | De bron kan leeg zijn, terwijl het doel altijd een waarde nodig heeft |
| **Type conversie vereist** | De velden zijn van een ander soort, bijvoorbeeld tekst en datum |
| **Eén veld heeft een tijd, het andere niet** | Het ene veld is alleen een datum, het andere een datum met tijd |
| **Doelveld accepteert alleen vaste waarden** | Het doelveld heeft een vaste lijst (`enum`) en de bron kan iets anders bevatten |
| **Standaardwaarde vereist** | Het doelveld heeft [geen bronveld](03-koppelingen-maken.md#doelveld-zonder-bronveld-standaardwaarde) |
| **Alternatieve opslag vereist** | Het bronveld heeft [geen doelveld](03-koppelingen-maken.md#bronveld-zonder-doelveld-alternatieve-opslag) |

Bij elk probleem staat **● Vereist** of **✓ Opgelost**. Een getal naar een gewoon tekstveld ziet MAP niet als probleem.

MAP kijkt alleen naar de eigenschappen in het schema. Staat er in een beschrijving bijvoorbeeld "alleen hoofdletters", dan herkent MAP dat niet als probleem. Bij datums gaat MAP ervan uit dat het systeem zich houdt aan de notatie die bij het schema hoort: `2026-12-29`, of `2026-12-29T09:30:00Z` met tijd.

## In welke volgorde los je problemen op?

Het detailscherm toont de mogelijkheden in de volgorde die wij aanraden:

1. **Gedetecteerde problemen**: MAP maakt de regel voor je. Begin altijd hier.
2. **Laat AI een regel maken**: voor problemen die MAP niet zelf kan oplossen, of als je iets bijzonders wilt.
3. **Schrijf zelf een expressie**: voor gevorderden.

Wat je ook kiest, het resultaat is altijd **één** transformatieregel: één JSONata-expressie die alle problemen van de koppeling oplost. Je vindt die onder **Transformatieregel**. Elke stap werkt verder op die ene regel.

## Stap 1: automatisch oplossen

Klik bij een probleem op **Oplossen**. MAP vraagt alleen wat nodig is en maakt de regel:

| Probleem | Wat vul je in? | Resultaat |
|---|---|---|
| Maximale lengte | Het maximale aantal tekens (is vaak al ingevuld) | Langere tekst wordt afgekapt en eindigt op `...`. De puntjes tellen mee in het maximum |
| Optioneel naar verplicht | Een standaardwaarde die past bij het doelveld | Is de bron leeg, dan wordt deze waarde gebruikt |
| Tekst naar getal | Of de getallen een punt of een komma gebruiken | De tekst wordt een getal. Tekst die geen getal is, geeft een fout tijdens de migratie |
| Tekst naar ja/nee | Welke teksten ja en nee betekenen, en wat elke andere tekst wordt | `ja` wordt bijvoorbeeld `true` |
| Tekst naar datum | Hoe de datum nu is geschreven | De datum in de juiste notatie. Tekst in een andere notatie wordt leeg |
| Datum naar datum en tijd | Niets | De tijd wordt 00:00 (UTC) |
| Datum en tijd naar datum | Niets | De tijd vervalt |
| Getal naar ja/nee | Niets | 0 wordt nee, elk ander getal wordt ja |
| Ja/nee naar getal | Niets | Ja wordt 1, nee wordt 0 |
| Datum of ja/nee naar tekst | Niets | De waarde wordt ongewijzigd als tekst overgenomen |

Heeft de koppeling al een regel, dan voegt MAP de oplossing daaraan toe. Heb je zo twee problemen opgelost, dan doet één regel beide.

**Voorbeeld.** Het bronveld `Zaak.afdeling` is optioneel. Het doelveld is verplicht en mag maximaal 9 tekens hebben. Je klikt twee keer op **Oplossen**: eerst voor de lengte, daarna voor de standaardwaarde `Onbekend`. De ene regel die je overhoudt, doet dit:

| Waarde in de bron | Resultaat |
|---|---|
| `Burgerzaken` | `Burger...` |
| `ICT` | `ICT` |
| Geen waarde | `Onbekend` |

Let op deze twee punten:

- **Een lege tekst (`""`) telt als een waarde.** De standaardwaarde wordt dan niet gebruikt. Kan je bron lege teksten bevatten, vraag de AI dan om die ook als leeg te behandelen.
- **Bij datum en tijd naar datum blijft de datum staan zoals die geschreven is.** Staat de tijd in UTC, dan kan het in Nederland al de volgende dag zijn: `2026-12-29T23:30:00Z` wordt `2026-12-29`, terwijl het hier al 30 december is.

Zie je geen knop **Oplossen**? Dan kan MAP het niet betrouwbaar zelf, bijvoorbeeld bij een getal naar een datum. Ga dan door met stap 2.

**Vaste waarden.** Accepteert het doelveld alleen `open` en `gesloten`, en is het bronveld een ja/nee-veld? Dan weet alleen jij wat ja betekent. MAP biedt daarom geen knop **Oplossen**. Vertel het de AI, bijvoorbeeld: *"Ja wordt gesloten, nee wordt open."* De toegestane waarden staan bovenaan het detailscherm. Controleer zelf of de regel alleen die waarden oplevert, want MAP controleert dat niet. Is het bronveld ook optioneel, dan verschijnt **Oplossen** voor de standaardwaarde pas als de vaste waarden zijn opgelost.

## Stap 2: oplossen met AI

Heb je een [API-sleutel ingesteld](05-ai-suggesties.md#de-openrouter-api-sleutel-instellen), dan kan AI een regel voor je schrijven:

1. Open **Laat AI een regel maken**.
2. Vertel in gewone taal wat er moet gebeuren, bijvoorbeeld: *"Als de datum leeg is, vul dan de datum van vandaag in. Gebruik anders de datum zelf."* Je mag dit leeg laten; de AI kijkt dan alleen naar de velden en de gevonden problemen. Heeft de koppeling geen bronveld, dan is een instructie verplicht: de AI weet anders niet welke waarde je wilt.
3. Klik op **Maak regel met AI** en wacht enkele seconden.
4. Lees het voorstel en de uitleg. Je kunt de expressie nog aanpassen, of je instructie wijzigen en op **Opnieuw maken** klikken.
5. Onder **Welke problemen lost dit op?** staat alles aangevinkt. Haal een vinkje weg als het niet klopt.
6. Klik op **Regel gebruiken** of **Weggooien**. Pas na **Regel gebruiken** hoort de regel bij de koppeling.

Heeft de koppeling al een regel, dan krijgt de AI die mee en heet de knop **Huidige regel vervangen**.

> **Let op:** je instructie gaat samen met de namen en beschrijvingen van de velden naar de AI-dienst. Zet er geen persoonsgegevens in.

Lukt het niet, dan zie je een melding met wat je kunt doen.

## Stap 3: zelf een expressie schrijven

Je kunt altijd zelf een regel schrijven in de taal **JSONata**:

1. Open **Schrijf zelf een expressie**. Heeft de koppeling al een regel, dan heet deze stap **Pas de expressie zelf aan** en staat die er al in.
2. Typ de expressie. Met **Bronveld invoegen** zet je de juiste verwijzing naar het bronveld erin.
3. Vink onder **Welke problemen lost dit op?** aan wat de expressie oplost.
4. Klik op **Opslaan**. Dat kan alleen als de expressie goed geschreven is; anders zie je direct wat er mis is.

Enkele voorbeelden:

| Doel | Expressie |
|---|---|
| Tekst in hoofdletters | `$uppercase(Zaak.status)` |
| Twee velden samenvoegen | `Persoon.voornaam & " " & Persoon.achternaam` |
| Vertalen van een waarde | `Zaak.status = "O" ? "open" : "gesloten"` |

Staat er in een veldnaam een streepje, spatie of ander bijzonder teken, zet die naam dan tussen backticks: ``Zaak.`zaak-type` ``. Meer uitleg vind je in de [documentatie van JSONata](https://docs.jsonata.org/) (Engels).

MAP controleert alleen of de expressie goed geschreven is. Of de veldnaam bestaat en of de uitkomst klopt, controleert MAP niet.

## Een probleem zelf afvinken

Is er geen regel nodig, bijvoorbeeld omdat je zeker weet dat een optioneel bronveld altijd gevuld is? Klik dan bij het probleem op **Markeer als opgelost**. Met **Markeer als onopgelost** maak je dat ongedaan.

> **Let op:** deze vinkjes staan **niet** in het exportbestand. Na een import staan de problemen weer op **Vereist**, ook als je je eigen bestand terugzet. De regels zelf blijven wel bewaard. Leg je keuze daarom vast in een [opmerking](03-koppelingen-maken.md#een-opmerking-toevoegen).

## De regel bekijken, bewerken en verwijderen

Onder **Transformatieregel** zie je welke problemen de regel oplost en waar die vandaan komt:

- **automatisch**: gemaakt via **Oplossen**
- **zelf geschreven**: je eigen expressie, of een regel die je hebt bewerkt
- **AI**: gemaakt door AI

**Bewerken** opent stap 3 met de huidige expressie. Verwijder je de regel, dan staan alle problemen die hij oploste weer open.

**Meerdere regels?** Koppelingen uit een eerdere versie van MAP, of uit een ouder exportbestand, kunnen nog meerdere regels hebben. MAP vraagt je dan welke je wilt houden. Tot die tijd staat de koppeling op **Actie vereist**.

---

[← Vorige: Koppelingen maken](03-koppelingen-maken.md) | [Inhoudsopgave](README.md) | [Volgende: AI-suggesties →](05-ai-suggesties.md)
