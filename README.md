# Mapping Assistant

Mapping Assistant (MAP) helpt functioneel beheerders bij gemeenten om vast te leggen hoe gegevens van het ene systeem naar het andere gaan. Je koppelt velden uit een bronsysteem aan velden in een doelsysteem en geeft aan welke waarden onderweg moeten worden aangepast. AI kan voorstellen doen; de beheerder beoordeelt elk voorstel.

Het resultaat is een exportbestand voor een migratietool. MAP verplaatst zelf geen gegevens.

ICATT ontwikkelt MAP in opdracht van Dimpact.

> **Wil je met MAP werken?** Lees de [handleiding](docs/handleiding/README.md). Deze README is voor wie MAP wil installeren of eraan wil ontwikkelen.

**Status:** in ontwikkeling. Er is nog geen officiële release.

## Wat kan MAP?

- Een bronschema en een of meer doelschema's laden uit OpenAPI-specificaties
- Velden met de hand koppelen, of met AI-suggesties
- Verschillen tussen velden herkennen en oplossen met transformaties
- Koppelingssets exporteren en importeren

## Hoe werkt het technisch?

MAP is een webapplicatie (Vue 3 en TypeScript) die volledig in de browser draait. Er is geen backend en geen database.

- **Opslag:** al het werk staat in de browser van de gebruiker (IndexedDB). Een export is de enige back-up. Zie [Lokale opslag en risico's](docs/handleiding/07-lokale-opslag.md).
- **AI:** de browser stuurt informatie over de velden rechtstreeks naar [OpenRouter](https://openrouter.ai). Elke gebruiker voert in de app een eigen API-sleutel in. Zonder sleutel werkt de rest gewoon. Zie [Welke gegevens gaan naar de AI?](docs/handleiding/05-ai-suggesties.md#welke-gegevens-gaan-naar-de-ai)

Meer hierover staat in [TECH.md](docs/steering/TECH.md).

## Lokaal ontwikkelen

Je hebt [Node.js](https://nodejs.org) 26.7 of hoger nodig.

```bash
git clone https://github.com/ICATT-Menselijk-Digitaal/Mapping-Assistant.git
cd Mapping-Assistant/frontend
npm ci
npm run dev
```

Open daarna http://localhost:5173.

Je kunt de API-sleutel voor AI in de app invoeren, of instellen in een lokaal bestand. Zie [frontend/README.md](frontend/README.md#environment-variables).

### Controles

Voer deze uit in de map `frontend` voordat je een pull request opent. De CI controleert hetzelfde.

| Commando | Wat doet het? |
|---|---|
| `npm run test:unit -- --run` | Unittests |
| `npm run type-check` | Typecontrole |
| `npm run lint` | Codestijl controleren en waar mogelijk herstellen |
| `npm run format:ci` | Opmaak controleren (herstellen: `npx prettier --write src/`) |
| `npm run build` | Productieversie bouwen in `frontend/dist` |

## Installeren op een server

MAP bestaat uit statische bestanden in een nginx-container die luistert op poort 8080. Er zijn geen instellingen of geheimen nodig.

Bied MAP altijd aan via **HTTPS**. Zonder HTTPS blokkeert de browser functies die MAP nodig heeft (behalve op `localhost`).

> **Let op:** het werk van gebruikers hoort bij het webadres. Verandert het adres, dan begint MAP daar leeg. Laat gebruikers vooraf exporteren.

### Docker

```bash
docker run --rm -p 8080:8080 ghcr.io/icatt-menselijk-digitaal/mapping-assistant:main
```

Open daarna http://localhost:8080. De tag `main` volgt de laatste ontwikkelversie.

Zelf een image bouwen doe je vanuit de hoofdmap van de repository:

```bash
docker build -f frontend/Dockerfile -t mapping-assistant .
```

### Kubernetes (Helm)

De chart staat in [charts/mapping-assistant](charts/mapping-assistant). Zolang er geen release is, moet je zelf een image-tag opgeven:

```bash
helm upgrade --install mapping-assistant charts/mapping-assistant --set image.tag=main
```

Stel de ingress, TLS en resources in via een eigen values-bestand. Alle opties staan in [values.yaml](charts/mapping-assistant/values.yaml).

### Een release maken

Push een tag in de vorm `v1.2.3`. GitHub Actions publiceert dan de Docker-image en de Helm-chart met dat versienummer op GHCR.

## Documentatie

| Document | Inhoud |
|---|---|
| [Handleiding](docs/handleiding/README.md) | Werken met MAP, voor functioneel beheerders |
| [CHANGELOG.md](CHANGELOG.md) | Wijzigingen |
| [VISION.md](docs/steering/VISION.md) | Productvisie en doelgroep |
| [TECH.md](docs/steering/TECH.md) | Technische architectuur |
| [DESIGN.md](docs/steering/DESIGN.md) | Ontwerprichtlijnen |
| [QA.md](docs/steering/QA.md) | Teststrategie |
| [decision-record.md](docs/decision-record.md) | Genomen besluiten |
| [glossary.md](docs/glossary.md) | Begrippenlijst |

Epics, features, taken en bugs staan in het Engels in de [GitHub-issues](https://github.com/ICATT-Menselijk-Digitaal/Mapping-Assistant/issues).

## Licentie

Nog te bepalen.

## Contact

- **Dimpact:** Martin de Bijl, martin.debijl@dimpact.nl
- **ICATT:** office@icatt.nl
