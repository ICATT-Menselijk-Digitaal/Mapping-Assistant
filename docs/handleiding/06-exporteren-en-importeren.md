# 6. Exporteren, importeren en delen

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Exporteren](#exporteren)
- [Importeren](#importeren)
- [Delen met collega's](#delen-met-collegas)
- [Wat gaat wel en niet mee?](#wat-gaat-wel-en-niet-mee)
- [Wat staat er in het bestand?](#wat-staat-er-in-het-bestand)

Het exportbestand heeft drie functies: het is je **back-up**, je kunt er werk mee **delen** en het is de invoer voor de **migratietool**.

## Exporteren

Klik rechtsonder op **Exporteer koppelingsset**. Je browser downloadt een bestand met de datum in de naam, bijvoorbeeld `koppelingsset-2026-12-29.json`.

- De knop werkt pas als er een bronschema én een doelschema met velden geladen zijn.
- Er valt niets in te stellen: MAP exporteert altijd de hele koppelingsset.
- Heb je een object in het doelschema deels gekoppeld, maar missen er nog verplichte velden? Dan toont MAP eerst welke velden dat zijn. Kies **Annuleren** om ze alsnog te koppelen, of **Toch exporteren** om door te gaan.
  - Een object waarin je niets hebt gekoppeld telt niet mee. Dat geldt ook voor een optioneel onderdeel, zoals een adres, met verplichte velden erin. Koppel je één veld van dat onderdeel, dan zijn de andere verplichte velden ervan ook nodig.
  - Velden die het doelsysteem zelf vult (`readOnly`) telt MAP niet mee.
- Ook koppelingen die nog niet klaar zijn gaan mee. MAP waarschuwt daar niet voor. [Controleer ze dus eerst](03-koppelingen-maken.md#koppelingen-bekijken-en-controleren).
- Elke export krijgt een **versienummer** dat steeds één hoger wordt. Je ziet het nummer in de melding na het exporteren. Het staat in het bestand, maar niet in de bestandsnaam.

> **Tip:** zet zelf een duidelijke naam en het versienummer in de bestandsnaam, bijvoorbeeld `koppelingsset-zaken-v7.json`.

## Importeren

1. Klik rechtsonder op **Importeer koppelingsset** en kies een `.json`-bestand dat uit MAP komt.
2. Staat er al werk in MAP? Dan vraagt MAP eerst om bevestiging.

> **Let op:** importeren **vervangt alles**: schema's, koppelingen en transformaties. Je kunt het niet ongedaan maken. Exporteer eerst je huidige werk als je dat wilt bewaren.

MAP controleert het bestand voordat er iets verandert. Klopt het bestand niet, dan krijg je een melding en blijft je huidige werk staan.

**Verweesde koppelingen.** Verwijst een koppeling naar een veld dat niet in het schema staat, dan gooit MAP die koppeling niet weg. Je ziet een oranje ⚠ in het overzicht en beslist zelf wat je ermee doet.

**Oudere bestanden.** Exportbestanden van eerdere versies van MAP kun je meestal gewoon importeren. Alleen bij bestanden waarin nog een webadres staat in plaats van het schema, vraagt MAP je om eerst zelf het juiste schema te laden.

## Delen met collega's

MAP heeft geen gedeelde werkruimte. Samenwerken doe je door het exportbestand door te geven:

1. Exporteer je koppelingsset.
2. Zet het bestand op een plek waar je collega bij kan, bijvoorbeeld een gedeelde map of Teams.
3. Je collega importeert het bestand en werkt verder.
4. Je collega exporteert opnieuw en geeft het nieuwe bestand terug.

Spreek daarbij het volgende af:

- **Werk om de beurt.** MAP kan twee bestanden niet samenvoegen. Werken twee mensen tegelijk verder met hetzelfde bestand, dan moet je één van de twee versies met de hand overnemen.
- **Spreek af welk bestand het laatste is.** Het versienummer helpt, maar is geen garantie: twee collega's die allebei versie 5 importeren, maken daarna allebei een versie 6.
- **Gebruik opmerkingen** om vragen en keuzes door te geven.

Iedereen gebruikt een eigen API-sleutel. Die wordt niet gedeeld.

## Wat gaat wel en niet mee?

| Gaat mee in het bestand | Gaat niet mee |
|---|---|
| Het volledige bronschema en alle doelschema's | Je API-sleutel |
| Alle koppelingen, ook die nog niet klaar zijn | Openstaande AI-suggesties |
| Transformatieregels en de uitleg van de AI | Het gekozen bereik voor AI |
| [Vinkjes bij zelf opgeloste problemen](04-transformaties.md#een-probleem-zelf-afvinken) | De score en toelichting van geaccepteerde AI-koppelingen |
| Standaardwaarden en alternatieve opslag | Wie iets heeft gemaakt of gewijzigd |
| Opmerkingen, met datum en tijd | |
| Aantallen voor AI-suggesties en de afgewezen voorstellen | |

Iedereen die het bestand krijgt, kan de volledige specificaties en al je opmerkingen lezen. Zet daarom geen persoonsgegevens in opmerkingen of standaardwaarden.

## Wat staat er in het bestand?

Dit deel is vooral voor technische lezers. Het bestand is een JSON-bestand met vijf onderdelen:

| Onderdeel | Inhoud |
|---|---|
| `metadata` | Versienummer en tijd van de export |
| `sourceSchema` | Het bronschema met de volledige OpenAPI-specificatie |
| `targetSchemas` | De lijst met doelschema's, elk met een eigen `id` |
| `fieldMappings` | De koppelingen met hun transformaties en opmerkingen. `manuallyResolved` noemt de problemen die de gebruiker zelf heeft afgevinkt |
| `statistics` | Aantallen over AI-suggesties |

<details>
<summary>Verkort voorbeeld</summary>

```json
{
  "metadata": { "exportVersion": 3, "exportedAt": "2026-12-29 14:18:12" },
  "sourceSchema": { "name": "Oud systeem", "openApiSpec": {} },
  "targetSchemas": [{ "id": "zaken-api", "name": "Zaken API", "openApiSpec": {} }],
  "fieldMappings": [
    {
      "sourceField": "Zaak.nummer",
      "targetSchemaId": "zaken-api",
      "targetField": "Zaak.identificatie",
      "transformations": [],
      "comment": "Afgestemd met het team",
      "commentedAt": "2026-12-29 11:02:45"
    },
    {
      "sourceField": null,
      "targetSchemaId": "zaken-api",
      "targetField": "Zaak.bronorganisatie",
      "transformations": [
        {
          "expression": "\"123456789\"",
          "label": "Standaardwaarde: 123456789",
          "source": "mismatch-solution",
          "resolvesMismatch": "missing-source"
        }
      ]
    },
    {
      "sourceField": "Zaak.oudKenmerk",
      "targetField": null,
      "transformations": [],
      "alternativeStorage": "PDF"
    }
  ],
  "statistics": {
    "ai": { "totalGenerated": 0, "accepted": 0, "rejected": 0, "rejectedPairs": [] }
  }
}
```

In een echt bestand bevat `openApiSpec` de hele specificatie.

- `sourceField` is `null` bij een standaardwaarde zonder bronveld.
- `targetField` is `null` bij alternatieve opslag.
- `targetSchemaId` zegt in welk doelschema het veld staat, omdat dezelfde veldnaam in meerdere schema's kan voorkomen.

</details>

Pas het bestand liever niet met de hand aan. Een kleine fout kan ervoor zorgen dat importeren niet meer lukt.

---

[← Vorige: AI-suggesties](05-ai-suggesties.md) | [Inhoudsopgave](README.md) | [Volgende: Lokale opslag en risico's →](07-lokale-opslag.md)
