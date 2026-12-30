# 2. Schema's laden

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Wat verwacht MAP?](#wat-verwacht-map)
- [Een schema laden](#een-schema-laden)
- [Meerdere doelschema's](#meerdere-doelschemas)
- [Welke velden je ziet: GET en POST](#welke-velden-je-ziet-get-en-post)
- [Hoe de panelen zijn opgebouwd](#hoe-de-panelen-zijn-opgebouwd)
- [Zoeken en filteren](#zoeken-en-filteren)
- [Een schema verwijderen of vernieuwen](#een-schema-verwijderen-of-vernieuwen)

## Wat verwacht MAP?

MAP leest een **OpenAPI-specificatie**. Dat is een bestand waarin een leverancier beschrijft welke gegevens een systeem kan geven en ontvangen. Vraag de leverancier hierom als je het niet hebt.

Het bestand moet hieraan voldoen:

- Het is een `.yaml`-, `.yml`- of `.json`-bestand.
- Het gebruikt **OpenAPI versie 3** of het oudere **Swagger 2.0**.
- Het is één compleet bestand. Verwijzingen naar andere bestanden worden niet gevolgd.
- De bron beschrijft hoe je gegevens **ophaalt** (GET). Het doel beschrijft hoe je gegevens **aanmaakt** (POST).

<details>
<summary>Voorbeeld van een minimaal bronbestand (voor technische lezers)</summary>

```yaml
openapi: 3.0.0
info:
  title: Voorbeeld bronsysteem
  version: "1.0"
paths:
  /zaken/{id}:
    get:
      responses:
        "200":
          description: Een zaak
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Zaak"
components:
  schemas:
    Zaak:
      type: object
      required: [nummer]
      properties:
        nummer:
          type: string
          maxLength: 40
          description: Het unieke nummer van de zaak
        startdatum:
          type: string
          format: date
```

Voor een doelschema staat de verwijzing onder `post` → `requestBody` → `content` → `schema`.

Goed om te weten:

- In Swagger 2.0 staat het schema direct onder het antwoord (`responses` → `200` → `schema`). Bij POST staat het bij de `parameters`, met `in: body`. Losse formuliervelden (`in: formData`) toont MAP niet.
- Is een antwoord een lijst, dan toont MAP de velden van één item. Dat geldt ook voor een lijst in pagina's met de velden `count`, `results` en `nextPage` of `previousPage`.
- Zijn velden direct in de GET- of POST-actie uitgeschreven, dan krijgt de groep de naam van die actie, bijvoorbeeld `GET /zaken (200)`.
- POST-acties waarvan het adres eindigt op `/_zoek` slaat MAP over. Die zijn bedoeld om te zoeken, niet om gegevens aan te maken.

</details>

## Een schema laden

Zolang een kant leeg is, zie je daar twee mogelijkheden:

- **Bestand kiezen**: kies een bestand op je computer.
- **Een webadres invullen** en op **Laden** klikken.

In de adresvelden staat al een voorbeeldadres. Vervang dit door het adres van jouw systeem.

Laden via een webadres werkt alleen als dat adres openbaar is en de andere server dit toestaat. Lukt het niet? Download het bestand dan zelf en gebruik **Bestand kiezen**.

MAP bewaart na het laden een volledige kopie in je browser. Het webadres wordt daarna niet meer gebruikt. Verandert de specificatie later bij de leverancier, dan merk je daar in MAP dus niets van tenzij je oude schema verwijderd en het nieuwe schema inlaadt. Let op: je bent al je gemaakte mappings dan kwijt.


## Meerdere doelschema's

Een zaaksysteem bestaat vaak uit meerdere onderdelen, bijvoorbeeld Zaken, Catalogi en Documenten, elk met een eigen specificatie. Aan de doelkant kun je ze daarom naast elkaar laden:

1. Laad het eerste doelschema.
2. Klik bovenaan het doelpaneel op **+ Schema**.
3. Kies het volgende bestand of vul het webadres in.

Goed om te weten:

- Alle doelschema's staan in hetzelfde paneel. Elk schema heeft een eigen kop, kleur en teller.
- De lijnen krijgen de kleur van het doelschema waar ze naartoe gaan.
- Bij twee of meer schema's kun je filteren op schema, in het doelpaneel én in het tabblad **Koppelingen**.
- Precies dezelfde specificatie kun je niet twee keer laden.
- Hebben twee verschillende specificaties dezelfde naam, dan krijgt de tweede een nummer, zoals `Zaken API (2)`.

Aan de **bronkant** kan er altijd maar één schema geladen zijn.

## Welke velden je ziet: GET en POST

Een specificatie bevat vaak veel meer dan je nodig hebt. MAP maakt daarom zelf een selectie:

| Kant | MAP toont | Waarom? |
|---|---|---|
| **Bron** | Velden die je kunt **ophalen** (antwoorden op GET) | Uit de bron worden gegevens gelezen |
| **Doel** | Velden die je kunt **aanmaken** (verzoeken met POST) | In het doel worden gegevens geschreven |

Dit filter staat altijd aan en is niet aan te passen. Velden die alleen bij wijzigen (PUT of PATCH) voorkomen, zie je niet.

Vind je geen velden, dan zie je een melding dat er geen GET- of POST-operaties zijn gevonden. Controleer dan of je het juiste bestand aan de juiste kant hebt geladen en of het voldoet aan [wat MAP verwacht](#wat-verwacht-map).

## Hoe de panelen zijn opgebouwd

MAP bouwt de panelen automatisch op uit de specificatie:

1. **Kop van het schema**: de naam uit de specificatie.
2. **Groepen**: elk onderdeel uit de specificatie, zoals `Zaak` of `Document`. Bestaat de specificatie uit maar één onderdeel, dan zie je geen groepen.
3. **Velden**: de gegevens in die groep.
4. **Onderliggende velden**: sommige velden bevatten zelf weer velden, zoals een adres met straat en huisnummer.

Groepen zijn in het begin dichtgeklapt. Klik op een groep of veld met een pijltje om het te openen. Een veld dat andere velden bevat, kun je niet koppelen; de velden erin wel.

Naast een veld kunnen deze aanduidingen staan:

| Aanduiding | Betekenis |
|---|---|
| `str` | Tekst |
| `num` | Getal |
| `bool` | Ja of nee (`true` of `false`) |
| `date` | Datum zonder tijd |
| `datetime` | Datum met tijd |
| `obj` | Een veld met andere velden erin |
| `arr` | Een lijst |
| `enum` | Alleen vaste waarden toegestaan. Klik op het informatie-icoon om ze te zien |
| `?` | Het soort veld is niet herkend |
| `REQ` | Verplicht veld |
| `max 80` | Maximaal aantal tekens |

Klik op het informatie-icoon naast een veld voor de beschrijving. Is het icoon lichtgrijs, dan heeft de leverancier geen (nuttige) beschrijving meegegeven.

Bovenaan staat hoeveel velden gekoppeld zijn. Velden die alleen andere velden bevatten tellen mee in het totaal, dus je komt vaak niet op 100%, ook als je klaar bent.

## Zoeken en filteren

Boven elk paneel kun je zoeken op veldnaam en filteren op **Alle**, **Gekoppeld** en **Niet gekoppeld**. Handig om te zien wat je nog moet doen.

## Een schema verwijderen of vernieuwen

Klik op het kruisje (×) in de kop van een schema. MAP vraagt eerst om bevestiging en zegt hoeveel koppelingen er verdwijnen.

- **Doelschema verwijderen**: alle koppelingen naar dat schema verdwijnen ook.
- **Bronschema verwijderen**: alle koppelingen met een bronveld verdwijnen. Alleen standaardwaarden op doelvelden blijven staan.

> **Let op:** verwijderen kun je niet ongedaan maken. Exporteer eerst je koppelingsset.

Dit geldt ook als je een nieuwere versie van een schema wilt gebruiken. Verwijder je het oude schema, dan ben je de koppelingen kwijt. MAP heeft geen knop om een schema te vernieuwen met behoud van koppelingen.

---

[← Vorige: Over MAP](01-over-map.md) | [Inhoudsopgave](README.md) | [Volgende: Koppelingen maken →](03-koppelingen-maken.md)
