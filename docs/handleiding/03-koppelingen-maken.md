# 3. Koppelingen maken

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Een koppeling maken](#een-koppeling-maken)
- [Regels voor koppelingen](#regels-voor-koppelingen)
- [Doelveld zonder bronveld: standaardwaarde](#doelveld-zonder-bronveld-standaardwaarde)
- [Bronveld zonder doelveld: alternatieve opslag](#bronveld-zonder-doelveld-alternatieve-opslag)
- [Koppelingen bekijken en controleren](#koppelingen-bekijken-en-controleren)
- [Een opmerking toevoegen](#een-opmerking-toevoegen)
- [Een koppeling verwijderen](#een-koppeling-verwijderen)

## Een koppeling maken

1. Klik links op een **bronveld**. Het veld wordt blauw.
2. Klik in het doelpaneel op het **doelveld** dat erbij hoort.

Er verschijnt een lijn tussen de velden en de koppeling staat in het tabblad **Koppelingen**. Begin altijd met het bronveld.

Verkeerd veld gekozen? Klik nog een keer op het bronveld of klik buiten de schema's om opnieuw te beginnen.

Je kunt ook [AI-suggesties](05-ai-suggesties.md) gebruiken om koppelingen te maken.

## Regels voor koppelingen

- Een **bronveld** mag naar meerdere doelvelden gaan.
- Een **doelveld** heeft altijd maar één koppeling. Koppel je er een ander bronveld aan, dan vraagt MAP of je de bestaande koppeling wilt vervangen.
- Een bronveld gaat naar doelvelden óf naar [alternatieve opslag](#bronveld-zonder-doelveld-alternatieve-opslag), niet allebei.

## Doelveld zonder bronveld: standaardwaarde

Soms heeft een (verplicht) doelveld geen tegenhanger in de bron. Dan kun je een vaste waarde instellen:

1. **Dubbelklik** op het doelveld en klik op **Bevestigen**.
2. Klik bij **Gedetecteerde problemen** op **Oplossen**.
3. Vul de standaardwaarde in en sla op.

MAP controleert of de waarde bij het veld past:

| Soort veld | Wat vul je in? |
|---|---|
| Tekst | Tekst die niet langer is dan het maximum van het veld |
| Getal | Bijvoorbeeld `42` of `3.14` (met een punt) |
| Ja/nee | `true` of `false` |
| Datum | Bijvoorbeeld `2026-12-29` |
| Datum en tijd | Bijvoorbeeld `2026-12-29T09:30:00Z`. De `Z` staat voor UTC; met `+01:00` geef je Nederlandse wintertijd aan |

Bij een lijst of samengesteld veld is er geen knop **Oplossen**. Gebruik dan [AI](04-transformaties.md#stap-2-oplossen-met-ai) of schrijf zelf een [expressie](04-transformaties.md#stap-3-zelf-een-expressie-schrijven).

## Bronveld zonder doelveld: alternatieve opslag

Soms is er in het nieuwe systeem geen plek voor een bronveld, maar wil je de waarde wel bewaren, bijvoorbeeld in een PDF bij de zaak:

1. **Dubbelklik** op het bronveld en klik op **Bevestigen**.
2. Klik bij **Gedetecteerde problemen** op **Oplossen**.
3. Vul een naam in, bijvoorbeeld `PDF`, en sla op.

MAP stelt namen voor die je al eerder hebt gebruikt. Gebruik steeds dezelfde schrijfwijze: `PDF` en `pdf` zijn twee verschillende namen. MAP waarschuwt hiervoor.

Je kiest hier alleen de opslag. Een transformatie met AI of een eigen expressie is niet mogelijk, want er is geen doelveld.

MAP maakt zelf geen PDF. De naam komt in het exportbestand en de migratietool doet er iets mee.

Een standaardwaarde of alternatieve opslag heeft maar aan één kant een veld. In het scherm zie je daarom een **stip** in plaats van een lijn. Je ziet ook stippen als de velden van een gewone koppeling aan beide kanten in een dichtgeklapte groep zitten. Klap een groep open om de lijn te zien.

## Koppelingen bekijken en controleren

Het tabblad **Koppelingen** toont alles wat je hebt gemaakt. Klik op een regel (of op een lijn tussen de schema's) om de details te openen. MAP schuift dan meteen naar de juiste velden.

| Symbool | Betekenis |
|---|---|
| ✓ groen | In orde: de velden passen bij elkaar of alle problemen zijn opgelost |
| ! oranje | Er is nog een [transformatie](04-transformaties.md) of keuze nodig. Kan MAP het niet zelf oplossen, bijvoorbeeld bij een lijst naar een getal, gebruik dan AI of een eigen expressie |
| ⚠ oranje | Verweesde koppeling: een van de velden bestaat niet (meer) in het schema. Dit kan na een [import](06-exporteren-en-importeren.md#importeren) gebeuren |

Met de filters **Actie vereist** en **Met opmerking** en het zoekveld vind je snel wat je zoekt. Met meerdere doelschema's kun je ook op schema filteren.

> **Tip:** zet voordat je exporteert het filter op **Actie vereist**. Is de lijst leeg, dan zijn alle koppelingen die je hebt gemaakt in orde. Controleer daarna in het doelpaneel met **Niet gekoppeld** of er nog verplichte velden (`REQ`) ontbreken. Bij het [exporteren](06-exporteren-en-importeren.md#exporteren) waarschuwt MAP daar ook voor, maar alleen in objecten die je al deels hebt gekoppeld.

## Een opmerking toevoegen

Open een koppeling en klik op **Opmerking toevoegen**. Handig voor een vraag aan een collega of om uit te leggen waarom je iets zo hebt gedaan. Een opmerking is maximaal 1000 tekens en gaat mee in het exportbestand.

MAP houdt niet bij wie een opmerking heeft geschreven. Zet je naam erbij als dat belangrijk is.

## Een koppeling verwijderen

Klik in het tabblad **Koppelingen** op het kruisje (×) achter de regel en bevestig. De transformaties en opmerking van die koppeling verdwijnen ook. Je kunt dit niet ongedaan maken.

---

[← Vorige: Schema's laden](02-schemas-laden.md) | [Inhoudsopgave](README.md) | [Volgende: Transformaties →](04-transformaties.md)
