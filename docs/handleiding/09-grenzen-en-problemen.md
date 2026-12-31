# 9. Grenzen en problemen oplossen

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Grenzen](#grenzen)
- [Problemen oplossen](#problemen-oplossen)

MAP is nog in ontwikkeling. Dit hoofdstuk beschrijft wat er nu wel en niet kan.

## Grenzen

**Algemeen**

- MAP verplaatst geen gegevens en voert transformaties niet uit.
- Er zijn geen gebruikersaccounts, rechten of geschiedenis van wijzigingen.
- Er is geen knop om iets ongedaan te maken.
- Je werkt aan één koppelingsset tegelijk. Voor een andere set exporteer je de huidige en importeer je de andere.
- Tegelijk met meerdere mensen aan één set werken kan niet.
- MAP in twee tabbladen tegelijk gebruiken wordt niet ondersteund: het ene tabblad kan het werk van het andere overschrijven. Wil je een tweede venster, gebruik dan [Loskoppelen](08-meerdere-vensters.md).

**Schema's**

- Eén bronschema en een of meer doelschema's.
- Alleen OpenAPI versie 3 en Swagger 2.0, in één compleet bestand.
- Je ziet alleen velden uit GET (bron) en POST (doel). [Niet elke schrijfwijze wordt herkend](02-schemas-laden.md#wat-verwacht-map).
- Kan een veld meerdere vormen hebben, dan toont MAP alleen de eerste.
- Verwijst een onderdeel naar zichzelf, zoals een document met een vorige versie, dan stopt MAP na één niveau.
- Een schema vernieuwen met behoud van koppelingen kan niet.

**Koppelingen en transformaties**

- Een doelveld heeft maximaal één koppeling.
- Een opmerking is maximaal 1000 tekens.
- Elke koppeling heeft één transformatieregel.
- MAP zet tekst, getallen, ja/nee en datums automatisch om, maar [niet elke combinatie](04-transformaties.md#stap-1-automatisch-oplossen). Een getal naar een datum kan bijvoorbeeld alleen met AI of een eigen expressie.
- MAP laat het resultaat van een regel niet zien en controleert niet of de uitkomst klopt. **De enige manier om 100% garantie te krijgen dat een transformatieregel goed gaat, is het uitvoeren van een proefmigratie.**
- MAP waarschuwt pas bij het exporteren voor verplichte doelvelden zonder koppeling, en alleen in objecten die je al deels hebt gekoppeld.

**AI**

- Je hebt een internetverbinding, een eigen API-sleutel en tegoed bij OpenRouter nodig.
- Het AI-model staat vast en is niet te kiezen.
- Maximaal twee voorstellen per bronveld per doelschema.
- Bij een heel groot bereik kan het antwoord van de AI te lang worden. Je krijgt dan maar een deel van de voorstellen, zonder melding. Kies een kleiner bereik.

**Opslag**

- De beschikbare ruimte hangt af van je browser en je schijf. MAP waarschuwt vanaf 80%.
- Exportbestanden kunnen enkele MB's groot zijn, omdat de volledige schema's erin staan.

## Problemen oplossen

| Probleem | Oplossing |
|---|---|
| **Laden via een webadres lukt niet** | Download het bestand zelf en gebruik **Bestand kiezen** |
| **Schema geladen, maar geen velden** | Controleer of het bestand OpenAPI 3 of Swagger 2.0 is en of het aan de juiste kant staat. [Lees wat MAP verwacht](02-schemas-laden.md#wat-verwacht-map) |
| **Een veld ontbreekt** | Het veld komt waarschijnlijk niet voor in GET (bron) of POST (doel). Controleer ook of er nog een filter of zoekopdracht aanstaat |
| **Klikken op een doelveld doet niets** | Klik eerst op een bronveld |
| **Knop Genereer suggesties is grijs** | Zet een vinkje bij minstens één groep in het bronpaneel. Zijn alle velden daarin al gekoppeld, kies dan een andere groep |
| **Je API-sleutel is geweigerd** | Vul een nieuwe sleutel in. Controleer op openrouter.ai of de sleutel nog actief is |
| **AI-service niet beschikbaar** | Controleer je internetverbinding en je tegoed bij OpenRouter. Probeer het daarna opnieuw |
| **Er is geen knop Oplossen** | MAP kan dit probleem niet betrouwbaar zelf oplossen. Gebruik [AI](04-transformaties.md#stap-2-oplossen-met-ai) of [schrijf zelf een expressie](04-transformaties.md#stap-3-zelf-een-expressie-schrijven) |
| **MAP vraagt welke regel je wilt houden** | De koppeling komt uit een oudere versie en heeft meerdere regels. [Kies er één](04-transformaties.md#de-regel-bekijken-bewerken-en-verwijderen) |
| **De AI doet vreemde of geen voorstellen** | Kijk met de [debugmodus](05-ai-suggesties.md#meekijken-met-de-ai-debugmodus-voor-de-technische-lezers) wat MAP verstuurt en wat de AI antwoordt |
| **AI maakt geen regel bij een koppeling** | Lees de melding onder de knop. Probeer het opnieuw, omschrijf je wens preciezer of controleer je sleutel |
| **Opgeloste problemen staan na import weer open** | Het bestand komt uit een oudere versie van MAP, waarin [vinkjes](04-transformaties.md#een-probleem-zelf-afvinken) nog niet meegingen. Vink ze opnieuw af en exporteer opnieuw |
| **Exportknop is grijs** | Laad eerst een bronschema en een doelschema met velden |
| **Importeren lukt niet** | Controleer of het een `.json`-bestand uit MAP is en of het niet met de hand is aangepast |
| **Mijn werk is weg** | Controleer of je dezelfde computer, dezelfde browser, hetzelfde profiel en hetzelfde webadres gebruikt. Importeer anders je laatste export |

Kom je er niet uit? Neem contact op via de gegevens in de [README van het project](../../README.md#contact).

---

[← Vorige: Werken met meerdere vensters](08-meerdere-vensters.md) | [Inhoudsopgave](README.md) | [Volgende: Belangrijke keuzes →](10-belangrijke-keuzes.md)
