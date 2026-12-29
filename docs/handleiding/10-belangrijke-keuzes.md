# 10. Belangrijke keuzes

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Opslag en veiligheid](#opslag-en-veiligheid)
- [Schema's en koppelingen](#schemas-en-koppelingen)
- [AI](#ai)

Waarom werkt MAP zoals het werkt? Hier staan de keuzes waar je als gebruiker het meest van merkt. De volledige lijst met functionele keuzes staat in het [decision record](../decision-record.md). Technische keuzes staan in [TECH.md](../steering/TECH.md#architecture-decision-records).

## Opslag en veiligheid

| Keuze | Waarom? | Wat merk je ervan? |
|---|---|---|
| **MAP heeft (nog) geen server** | In deze eerste fase was dat niet nodig, zo kon MAP sneller worden gebouwd. Een server staat gepland voor een volgende fase | Je werk staat alleen in je browser en je deelt het met een exportbestand |
| **Iedereen gebruikt een eigen API-sleutel** | Zonder server kan een gedeelde sleutel niet geheim blijven | Je stelt zelf een sleutel in en betaalt je eigen gebruik |
| **Een geladen schema wordt volledig lokaal bewaard** | Een webadres kan veranderen of verdwijnen, waardoor koppelingen ongemerkt zouden breken | Een nieuwe versie van een schema laad je bewust zelf |
| **De export bevat de volledige schema's** | Het bestand is de back-up en de overdracht naar de migratietool en moet dus op zichzelf staan | Het bestand is groter, maar altijd compleet |
| **Importeren vraagt eerst om bevestiging** | Importeren vervangt alles en is niet terug te draaien | Je kunt nog annuleren en eerst exporteren |
| **Kan je opgeslagen werk niet worden geladen, dan slaat MAP niets op** | Anders zou een leeg scherm je bestaande werk overschrijven | Je ziet een rode melding |

## Schema's en koppelingen

| Keuze | Waarom? | Wat merk je ervan? |
|---|---|---|
| **Eén bron, meerdere doelen** | Je migreert vanuit één systeem, maar een zaaksysteem bestaat uit meerdere API's | Alleen het doelpaneel heeft de knop **+ Schema** |
| **Alle doelschema's staan in één paneel** | Met tabbladen zouden koppelingen naar andere schema's uit beeld verdwijnen | Elk schema heeft een eigen sectie en kleur |
| **Een schema verwijderen verwijdert ook de koppelingen** | Koppelingen naar een schema dat er niet meer is, kun je niet herstellen of exporteren | MAP noemt het aantal koppelingen en vraagt om bevestiging |
| **Verweesde koppelingen blijven staan** | Gegevens mogen niet ongemerkt verdwijnen | Je ziet een ⚠ en beslist zelf |
| **Een koppeling heeft één transformatieregel** | Bij meerdere regels is niet duidelijk welke geldt of in welke volgorde | Een nieuwe oplossing bouwt voort op de regel of vervangt die |
| **Er is geen vaste lijst voor alternatieve opslag** | In de praktijk is er bijna altijd maar één, zoals PDF | MAP stelt alleen namen voor die je al gebruikt |

## AI

| Keuze | Waarom? | Wat merk je ervan? |
|---|---|---|
| **AI werkt alleen als jij erom vraagt** | Dit voorkomt onnodig gebruik en houdt jou in de leiding | Je klikt altijd zelf op een knop |
| **Je kiest zelf het bereik** | Zo houd je grip op de kosten | Zonder gekozen bereik kun je geen suggesties maken |
| **Voorstellen zonder goede uitleg worden niet getoond** | Zonder uitleg kun je een voorstel niet beoordelen | Je krijgt soms minder voorstellen dan verwacht |
| **Bij twijfel over het doelschema toont MAP niets** | Een gok kan een koppeling in het verkeerde schema opleveren | Je krijgt soms minder voorstellen bij meerdere doelschema's |
| **De grens tussen hoge en lage zekerheid ligt op 70%** | Dit is een eerste inschatting; de praktijk moet uitwijzen of die klopt | Voorstellen onder 70% zijn dichtgeklapt |
| **Eén AI-regel lost alle problemen van een koppeling tegelijk op** | Dat is eenvoudiger, en de AI kan ook problemen vinden die MAP zelf niet ziet | Eén knop en één resultaat per koppeling |

---

[← Vorige: Grenzen en problemen oplossen](09-grenzen-en-problemen.md) | [Terug naar de inhoudsopgave](README.md)
