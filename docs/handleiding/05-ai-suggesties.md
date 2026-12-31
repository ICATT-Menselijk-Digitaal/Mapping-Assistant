# 5. AI-suggesties

[← Inhoudsopgave](README.md)

**Op deze pagina**

- [Wat doet de AI?](#wat-doet-de-ai)
- [De OpenRouter API-sleutel instellen](#de-openrouter-api-sleutel-instellen)
- [Het bereik kiezen](#het-bereik-kiezen)
- [Suggesties maken en beoordelen](#suggesties-maken-en-beoordelen)
- [Testmodus: ook het doelbereik kiezen](#testmodus-ook-het-doelbereik-kiezen)
- [Welke gegevens gaan naar de AI?](#welke-gegevens-gaan-naar-de-ai)
- [Meekijken met de AI (debugmodus)](#meekijken-met-de-ai-debugmodus-voor-de-technische-lezers)

## Wat doet de AI?

AI helpt op twee plekken:

1. **Koppelingen voorstellen**: welk bronveld hoort bij welk doelveld? Dat staat in dit hoofdstuk.
2. **Transformaties voorstellen**: hoe maak je een waarde passend? Dat staat bij [Oplossen met AI](04-transformaties.md#stap-2-oplossen-met-ai).

AI start nooit vanzelf. Je klikt altijd zelf op een knop. AI kan fouten maken, dus controleer elk voorstel. Zonder AI werkt de rest van MAP gewoon.

## De OpenRouter API-sleutel instellen

MAP gebruikt AI via de dienst **OpenRouter**. Daarvoor heb je een persoonlijke API-sleutel nodig. Dat is een soort wachtwoord waarmee OpenRouter weet wie de kosten betaalt.

1. Maak een account op [openrouter.ai](https://openrouter.ai) en zorg voor tegoed.
2. Maak een sleutel aan op [openrouter.ai/keys](https://openrouter.ai/keys). Stel daar als het kan ook een bestedingslimiet in.
3. Open in MAP het tabblad **AI Suggesties** en klik op **Stel je API-sleutel in**.
4. Plak de sleutel (die begint met `sk-or-`) en klik op **Bevestigen**.

MAP controleert meteen of de sleutel geldig is. Onderaan het tabblad kun je de sleutel later wijzigen of verwijderen.

> **Let op:**
> - De sleutel wordt zonder versleuteling in jouw browser bewaard, totdat je hem verwijdert. Klik op een gedeelde computer na afloop op **Verwijder sleutel**.
> - Deel je sleutel met niemand. Wie hem heeft, kan op jouw kosten AI gebruiken.
> - De sleutel staat niet in het exportbestand.

Ontwikkelaars die MAP lokaal draaien kunnen de sleutel ook in een bestand zetten. Zie de [README van de frontend](../../frontend/README.md#environment-variables).

## Het bereik kiezen

Een schema kan honderden velden hebben. Met het **bereik** kies je welke bronvelden de AI bekijkt. Zo houd je de kosten laag en de voorstellen beter te beoordelen.

- Zet in het bronpaneel een vinkje achter de groepen die je wilt gebruiken, bijvoorbeeld alleen `Zaak`.
- Of klik op **Selecteer alles (bereik)** om alles te kiezen.

Je moet minstens één groep kiezen voordat je suggesties kunt maken. MAP laat bronvelden die al gekoppeld zijn vanzelf weg.

Aan de **doelkant** kijkt de AI altijd naar alle velden die nog niet gekoppeld zijn, in alle geladen doelschema's. Wil je dat beperken, gebruik dan de [testmodus](#testmodus-ook-het-doelbereik-kiezen).

Je keuze kan bewaard blijven als je de pagina opnieuw opent. Controleer de vinkjes dus elke keer voordat je suggesties maakt, om onnodige kosten te voorkomen.

> **Tip:** werk per onderwerp. Kies één groep, beoordeel de voorstellen en ga dan naar de volgende groep.

## Suggesties maken en beoordelen

1. Kies het bereik in het bronpaneel.
2. Open het tabblad **AI Suggesties** en klik op **Genereer suggesties**. Let op: dit kan een paar minuten duren. Hoe groter het bereik, hoe langer het duurt.
3. Klik op een voorstel om het als tijdelijke stippellijn tussen de velden te zien.
4. Open **Toelichting** om te lezen waarom de AI dit voorstelt.
5. Klik op **Accepteer** of **Afwijzen**.

Bij **Accepteer** wordt de koppeling gemaakt. Controleer daarna in het tabblad **Koppelingen** of er nog een [transformatie](04-transformaties.md) nodig is.

**Hoe zeker is de AI?**

| Score | Label | Waar vind je het voorstel? |
|---|---|---|
| 80% of hoger | Hoog | Direct in de lijst |
| 70 tot 80% | Middel | Direct in de lijst |
| 50 tot 70% | Middel | Onder **lage zekerheid**, dichtgeklapt |
| 30 tot 50% | Laag | Onder **lage zekerheid**, dichtgeklapt |
| Lager dan 30% | – | Wordt niet getoond |

De score is een inschatting van de AI zelf, geen garantie. Ook een voorstel met 95% kan fout zijn.

**Goed om te weten**

- Je krijgt per bronveld hoogstens twee voorstellen per doelschema.
- Voorstellen zonder duidelijke uitleg toont MAP niet. Dat geldt ook als onduidelijk is voor welk doelschema een voorstel is.
- Een afgewezen voorstel komt niet meer terug, ook niet na een export en import.
- Voorstellen worden **niet bewaard**. Herlaad je de pagina, dan zijn de openstaande voorstellen weg. Alleen met een [losgekoppeld venster](08-meerdere-vensters.md) blijven ze bewaard zolang het andere venster open is.
- Je kunt pas nieuwe suggesties maken als de voorstellen met hoge zekerheid zijn beoordeeld.
- Heeft het doelveld intussen al een koppeling, dan verdwijnt het voorstel bij **Accepteer** zonder dat er iets verandert.

Met het grafiekje rechtsboven in het tabblad zie je hoeveel voorstellen er zijn gemaakt, geaccepteerd en afgewezen.

## Testmodus: ook het doelbereik kiezen

In de testmodus kun je ook aan de **doelkant** kiezen welke velden naar de AI gaan. Dat is handig bij grote doelschema's of als je gericht wilt testen.

**Aanzetten:** zet `?targetScope=1` achter het adres van MAP en druk op Enter. Bijvoorbeeld:

```text
https://adres-van-map.nl/?targetScope=1
```

Er verschijnen nu ook vinkjes in het doelpaneel. Kies aan **beide** kanten minstens één groep.

**Uitzetten:** haal `?targetScope=1` weg uit het adres en druk op Enter.

Let hierop:

- Verander je het doelbereik, dan verdwijnen de openstaande voorstellen.
- Een [losgekoppeld venster](08-meerdere-vensters.md) neemt de testmodus over als die aanstond toen je het venster loskoppelde. Zet je de testmodus daarna aan of uit, plaats het paneel dan terug en koppel het opnieuw los.
- Het aan- of uitzetten herlaadt de pagina. Beoordeel daarom eerst je openstaande voorstellen.

## Welke gegevens gaan naar de AI?

MAP stuurt deze gegevens via OpenRouter naar een AI-model (nu Claude Sonnet van Anthropic):

- de naam, de beschrijving en het soort veld
- of het veld verplicht is en de maximale lengte
- de naam van het doelschema
- bij transformaties: ook de regels die al op de koppeling staan

MAP stuurt geen echte zaak- of persoonsgegevens, want die heeft MAP niet. Zet zelf ook geen persoonsgegevens in expressies of standaardwaarden: die kunnen wel worden meegestuurd. Je opmerkingen worden niet meegestuurd.

Wil je precies zien wat er wordt verstuurd? Gebruik dan de [debugmodus](#meekijken-met-de-ai-debugmodus-voor-de-technische-lezers).

Zijn de veldnamen of beschrijvingen van een systeem vertrouwelijk? Overleg dan eerst binnen je organisatie of je AI mag gebruiken.

## Meekijken met de AI (debugmodus, voor de technische lezers)

Wil je zien wat MAP precies naar de AI stuurt en wat de AI antwoordt? Zet dan de debugmodus aan. Dat is handig als je een vreemd voorstel wilt begrijpen of een probleem wilt melden.

**Aanzetten:** zet `?debug=1` achter het adres van MAP en druk op Enter. Bijvoorbeeld:

```text
https://adres-van-map.nl/?debug=1
```

Gebruik je ook de testmodus? Zet dan `&` tussen de twee: `?targetScope=1&debug=1`.

**Bekijken:** druk op F12 en open het tabblad **Console**. Vraag daarna de AI om suggesties. De berichten van MAP beginnen met `[AI]` of `[AI Suggestie]`.

**Uitzetten:** haal `?debug=1` weg uit het adres en druk op Enter. MAP schrijft dan niets meer naar de console.

Let hierop:

- Het aan- of uitzetten herlaadt de pagina. Beoordeel daarom eerst je openstaande voorstellen.
- Een [losgekoppeld venster](08-meerdere-vensters.md) neemt de debugmodus over als die aanstond toen je het venster loskoppelde.
- Je API-sleutel staat niet in de berichten. Veldnamen, beschrijvingen en je eigen instructies aan de AI wel. Let daarop als je de berichten met iemand deelt.

---

[← Vorige: Transformaties](04-transformaties.md) | [Inhoudsopgave](README.md) | [Volgende: Exporteren, importeren en delen →](06-exporteren-en-importeren.md)
