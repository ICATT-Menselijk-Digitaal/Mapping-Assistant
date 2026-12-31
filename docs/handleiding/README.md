# Handleiding Mapping Assistant (MAP)

Deze handleiding is bedoeld voor functioneel beheerders die met MAP werken. Je hebt geen programmeerkennis nodig, behalve als je zelf expressies voor transformaties wilt schrijven.

Nieuw met MAP? Lees dan eerst hoofdstuk 1 en volg daarna de hoofdstukken op volgorde. Onderaan elk hoofdstuk staan links naar het vorige en volgende hoofdstuk.

## Inhoudsopgave

### Beginnen

1. [Over MAP](01-over-map.md)
   - [Wat doet MAP?](01-over-map.md#wat-doet-map)
   - [Werken in zes stappen](01-over-map.md#werken-in-zes-stappen)
   - [Het scherm](01-over-map.md#het-scherm)
   - [Begrippen](01-over-map.md#begrippen)
2. [Schema's laden](02-schemas-laden.md)
   - [Wat verwacht MAP?](02-schemas-laden.md#wat-verwacht-map)
   - [Een schema laden](02-schemas-laden.md#een-schema-laden)
   - [Meerdere doelschema's](02-schemas-laden.md#meerdere-doelschemas)
   - [Welke velden je ziet: GET en POST](02-schemas-laden.md#welke-velden-je-ziet-get-en-post)
   - [Hoe de panelen zijn opgebouwd](02-schemas-laden.md#hoe-de-panelen-zijn-opgebouwd)
   - [Een schema verwijderen of vernieuwen](02-schemas-laden.md#een-schema-verwijderen-of-vernieuwen)

### Koppelen

3. [Koppelingen maken](03-koppelingen-maken.md)
   - [Een koppeling maken](03-koppelingen-maken.md#een-koppeling-maken)
   - [Doelveld zonder bronveld: standaardwaarde](03-koppelingen-maken.md#doelveld-zonder-bronveld-standaardwaarde)
   - [Bronveld zonder doelveld: alternatieve opslag](03-koppelingen-maken.md#bronveld-zonder-doelveld-alternatieve-opslag)
   - [Koppelingen bekijken en controleren](03-koppelingen-maken.md#koppelingen-bekijken-en-controleren)
4. [Transformaties](04-transformaties.md)
   - [Wanneer is een transformatie nodig?](04-transformaties.md#wanneer-is-een-transformatie-nodig)
   - [In welke volgorde los je problemen op?](04-transformaties.md#in-welke-volgorde-los-je-problemen-op)
   - [Automatisch oplossen](04-transformaties.md#stap-1-automatisch-oplossen)
   - [Oplossen met AI](04-transformaties.md#stap-2-oplossen-met-ai)
   - [Zelf een expressie schrijven](04-transformaties.md#stap-3-zelf-een-expressie-schrijven)
   - [Een probleem zelf afvinken](04-transformaties.md#een-probleem-zelf-afvinken)
   - [De regel bekijken, bewerken en verwijderen](04-transformaties.md#de-regel-bekijken-bewerken-en-verwijderen)
5. [AI-suggesties](05-ai-suggesties.md)
   - [De OpenRouter API-sleutel instellen](05-ai-suggesties.md#de-openrouter-api-sleutel-instellen)
   - [Het bereik kiezen](05-ai-suggesties.md#het-bereik-kiezen)
   - [Suggesties maken en beoordelen](05-ai-suggesties.md#suggesties-maken-en-beoordelen)
   - [Testmodus: ook het doelbereik kiezen](05-ai-suggesties.md#testmodus-ook-het-doelbereik-kiezen)
   - [Welke gegevens gaan naar de AI?](05-ai-suggesties.md#welke-gegevens-gaan-naar-de-ai)
   - [Meekijken met de AI (debugmodus)](05-ai-suggesties.md#meekijken-met-de-ai-debugmodus-voor-de-technische-lezers)

### Bewaren en delen

6. [Exporteren, importeren en delen](06-exporteren-en-importeren.md)
   - [Exporteren](06-exporteren-en-importeren.md#exporteren)
   - [Importeren](06-exporteren-en-importeren.md#importeren)
   - [Delen met collega's](06-exporteren-en-importeren.md#delen-met-collegas)
   - [Wat staat er in het bestand?](06-exporteren-en-importeren.md#wat-staat-er-in-het-bestand)
7. [Lokale opslag en risico's](07-lokale-opslag.md)
   - [Waar staat je werk?](07-lokale-opslag.md#waar-staat-je-werk)
   - [Risico's en wat je eraan doet](07-lokale-opslag.md#risicos-en-wat-je-eraan-doet)
   - [Meldingen over opslag](07-lokale-opslag.md#meldingen-over-opslag)

### Verder

8. [Werken met meerdere vensters](08-meerdere-vensters.md)
9. [Grenzen en problemen oplossen](09-grenzen-en-problemen.md)
   - [Grenzen](09-grenzen-en-problemen.md#grenzen)
   - [Problemen oplossen](09-grenzen-en-problemen.md#problemen-oplossen)
10. [Belangrijke keuzes](10-belangrijke-keuzes.md)

## Onthoud in elk geval dit

- Je werk staat **alleen in jouw browser**. Exporteer regelmatig: het exportbestand is je back-up.
- Importeren **vervangt** al je huidige werk. MAP voegt bestanden niet samen.
- AI doet alleen voorstellen voor koppelingen. Jij beslist en controleert.

---

[Terug naar de README van het project](../../README.md) | [Begin met hoofdstuk 1: Over MAP →](01-over-map.md)
