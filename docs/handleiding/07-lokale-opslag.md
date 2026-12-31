# 7. Lokale opslag en risico's

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Waar staat je werk?](#waar-staat-je-werk)
- [Risico's en wat je eraan doet](#risicos-en-wat-je-eraan-doet)
- [Meldingen over opslag](#meldingen-over-opslag)
- [Alles wissen](#alles-wissen)

## Waar staat je werk?

MAP heeft geen server die je werk bewaart. Alles staat in **jouw browser, op jouw computer**. MAP gebruikt daarvoor IndexedDB: een kleine database die in elke moderne browser zit.

Elke wijziging wordt automatisch opgeslagen. Er is dus geen knop **Opslaan**. Sluit je de browser en open je MAP later opnieuw, dan ga je verder waar je was.

| Wat | Waar | Blijft bewaard na sluiten? |
|---|---|---|
| Schema's, koppelingen, transformaties en opmerkingen | Browserdatabase (IndexedDB) | Ja |
| Aantallen voor AI en het exportnummer | Browserdatabase (IndexedDB) | Ja |
| API-sleutel, bereik en breedte van het paneel | Instellingen van de browser (localStorage) | Ja |
| Openstaande AI-suggesties | Alleen in het geheugen | **Nee** |

Alleen als je AI gebruikt of een schema via een webadres laadt, maakt MAP verbinding met een andere dienst. Zie [Welke gegevens gaan naar de AI?](05-ai-suggesties.md#welke-gegevens-gaan-naar-de-ai).

## Risico's en wat je eraan doet

> **De belangrijkste regel:** exporteer aan het eind van elke werkdag en vóór elke grote wijziging. Bewaar het bestand op een plek waarvan een back-up wordt gemaakt. Het exportbestand is je enige echte back-up.

| Risico | Wat kun je doen? |
|---|---|
| **Browsergegevens gewist.** Wis je de sitegegevens, of doet je organisatie dat automatisch, dan is je werk weg | Exporteer regelmatig. Vraag je beheerder of browsergegevens automatisch worden gewist |
| **Andere computer, browser of ander profiel.** Je werk is daar niet zichtbaar | Neem je werk mee met een [export en import](06-exporteren-en-importeren.md) |
| **Ander webadres.** Krijgt MAP een nieuw adres, dan begint het daar leeg | Exporteer op het oude adres en importeer op het nieuwe |
| **Privévenster.** Na het sluiten is alles weg | Gebruik een gewoon venster |
| **Computer kapot of kwijt.** Er is geen kopie op een server en ICATT kan niets terughalen | Bewaar exportbestanden niet alleen op je eigen computer |
| **Gedeelde computer.** Wie hetzelfde account en browserprofiel gebruikt, kan je werk en je API-sleutel zien | Gebruik een eigen account. Verwijder na afloop je sleutel |
| **MAP in twee tabbladen.** Dit wordt niet ondersteund. Beide tabbladen gebruiken dezelfde opslag, maar zien elkaars wijzigingen niet. Het ene tabblad kan het werk van het andere overschrijven | Werk in één tabblad. Wil je meer ruimte, gebruik dan [Loskoppelen](08-meerdere-vensters.md) |
| **Per ongeluk iets verwijderd.** Er is geen knop om iets ongedaan te maken | Importeer je laatste export |

MAP vraagt de browser om de gegevens niet zomaar op te ruimen als de schijf vol raakt. De browser mag dat weigeren.

## Meldingen over opslag

| Melding | Wat doe je? |
|---|---|
| **Lokale opslag is niet beschikbaar** | Je werk wordt niet bewaard. Gebruik een gewoon venster of een andere browser. Heb je al iets gemaakt, exporteer dan voordat je afsluit |
| **Je opgeslagen gegevens konden niet worden geladen** | Herlaad de pagina. Wijzigingen worden nu niet bewaard, zodat je oude werk niet wordt overschreven. Importeer pas een back-up als herladen niet helpt, want dat vervangt je opgeslagen werk |
| **Lokale opslag raakt vol** | Exporteer je werk. Maak daarna ruimte op je computer of in je browser |
| **Lokale opslag is vol** | Exporteer **meteen**: nieuwe wijzigingen worden niet meer bewaard. Maak daarna ruimte |

> **Let op:** als je ruimte maakt door browsergegevens te wissen, wis dan niet de gegevens van MAP zelf. Exporteer altijd eerst.

## Alles wissen

Wil je helemaal opnieuw beginnen of een computer netjes achterlaten?

1. Exporteer je werk als je het nog nodig hebt.
2. Klik in het tabblad **AI Suggesties** op **Verwijder sleutel**.
3. Wis in de instellingen van je browser de sitegegevens van MAP.

---

[← Vorige: Exporteren, importeren en delen](06-exporteren-en-importeren.md) | [Inhoudsopgave](README.md) | [Volgende: Werken met meerdere vensters →](08-meerdere-vensters.md)
