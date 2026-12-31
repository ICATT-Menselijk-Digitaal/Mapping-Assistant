# 1. Over MAP

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Wat doet MAP?](#wat-doet-map)
- [Wat doet MAP niet?](#wat-doet-map-niet)
- [Werken in zes stappen](#werken-in-zes-stappen)
- [Het scherm](#het-scherm)
- [Begrippen](#begrippen)

## Wat doet MAP?

Als een gemeente overstapt op een ander systeem (bijvoorbeeld van een legacy systeem naar de [Common Ground registers](https://commonground.nl/)), moeten gegevens mee. De velden in het oude systeem heten vaak anders dan in het nieuwe systeem, of hebben een andere vorm. Met Mapping Assistant (MAP) leg je per veld vast waar de gegevens naartoe gaan en wat er onderweg aan moet veranderen.

Een voorbeeld: het veld `omschrijving` in het oude systeem hoort bij `toelichting` in het nieuwe systeem, maar daar passen maar 80 tekens in. In MAP koppel kan je die twee velden koppelen en bijvoorbeeld vastleggen dat te lange omschrijvingen in het nieuwe systeem worden afgekapt. Dit afkappen noemen we een "transformatie". Er zijn allerlei verschillende transformaties mogelijk.

Naast dat je alles met de hand kunt doen, kun je ook AI om voorstellen vragen, die jij daarna beoordeelt. Dit kan voor zowel de koppelingen (mappings) zelf, als voor de transformaties voor de koppelingen. 

MAP wordt ontwikkeld door ICATT in opdracht van Dimpact als initiatief van het [Innovatiebudget Digitale Overheid](https://www.digitaleoverheid.nl/overzicht-van-alle-onderwerpen/innovatie/innovatiebudget/toekenning-innovatiebudget-2026/).

## Wat doet MAP niet?

MAP verplaatst zelf geen gegevens. Het resultaat is een exportbestand met alle afspraken. Een andere applicatie, bijvoorbeeld de [DataMigratieTool (DMT)](https://github.com/ICATT-Menselijk-Digitaal/Datamigratie), zou het bestand moeten uitlezen en de migratie uit moeten voeren. 

MAP kent dus alleen de namen en eigenschappen van velden, niet de inhoud. Je ziet in MAP geen data van echte zaken, personen of documenten, alleen de namen, beschrijvingen en andere metadata van de velden binnen het informatiemodel.

## Werken in zes stappen

1. [Laad het bronschema en een of meer doelschema's](02-schemas-laden.md).
2. [Koppel velden met de hand](03-koppelingen-maken.md) of [vraag AI-suggesties](05-ai-suggesties.md).
3. [Los verschillen tussen velden op met transformaties](04-transformaties.md).
4. [Controleer welke koppelingen nog actie vragen](03-koppelingen-maken.md#koppelingen-bekijken-en-controleren).
5. [Exporteer de koppelingsset](06-exporteren-en-importeren.md#exporteren). Doe dit ook tussendoor, als back-up.
6. Lever het exportbestand aan voor de migratietool, of [deel het met een collega](06-exporteren-en-importeren.md#delen-met-collegas).

## Het scherm

Het scherm heeft drie delen:

| Deel | Wat zie je er? |
|---|---|
| **Links: Bronschema** | De velden van het systeem waar de gegevens vandaan komen |
| **Midden: Doelschema** | De velden van het systeem waar de gegevens naartoe gaan |
| **Rechts: Koppelingspaneel** | De tabbladen **Koppelingen** en **AI Suggesties**, of de details van de koppeling die je hebt gekozen |

Lijnen tussen bron en doel laten zien welke velden gekoppeld zijn. Rechtsonder staan de knoppen **Importeer koppelingsset** en **Exporteer koppelingsset**.

Je kunt de rand tussen de schema's en het rechterpaneel verslepen om het paneel breder of smaller te maken. Je kunt het paneel ook [in een eigen venster openen](08-meerdere-vensters.md).

## Begrippen

| Begrip | Betekenis |
|---|---|
| **Bron** | Het systeem waar de gegevens vandaan komen |
| **Doel** | Het systeem waar de gegevens naartoe gaan |
| **Schema** | De lijst met velden van een systeem, met per veld de eigenschappen |
| **OpenAPI-specificatie** | Het bestand waarin een systeem zijn velden beschrijft. MAP leest hieruit het schema |
| **Koppeling** | De afspraak dat een bronveld bij een doelveld hoort |
| **Transformatie** | Een regel die een waarde aanpast, zodat die in het doelveld past |
| **Koppelingsset** | Alles bij elkaar: de schema's, koppelingen en transformaties. Dit is wat je exporteert |
| **Bereik** | De velden die je kiest om naar de AI te sturen |

---

[← Inhoudsopgave](README.md) | [Volgende: Schema's laden →](02-schemas-laden.md)
