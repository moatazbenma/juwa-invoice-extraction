# Lecture automatique des factures fournisseurs

Les comptables de GARNIER recopient à la main les factures de leurs fournisseurs. Ce projet lit les PDF, en extrait les données, vérifie les montants et affiche le résultat à côté de la facture d'origine.

**Règle principale : mieux vaut un champ vide qu'une valeur fausse.** Si les deux lectures ne donnent pas la même valeur, elle n'est pas affichée. La page indique « Non lu, à saisir » et explique pourquoi.

![Schéma du projet. Le script Node.js lit deux fois chaque PDF avec Gemini (ocr.ts), recopie les champs avec Gemini (extract.ts), valide la copie avec Zod, écarte les valeurs douteuses (trust.ts, qui appelle parse.ts), vérifie les montants (checks.ts), puis valide le résultat avec Zod. index.ts lance chaque étape et isole les factures en échec. Le dossier public/ reçoit results.json et une copie des PDF, que la page web React affiche côte à côte dans le navigateur.](docs/architecture.png)

## Installation

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent.

```bash
git clone https://github.com/moatazbenma/juwa-invoice-extraction.git
cd juwa-invoice-extraction
npm install
```

### Voir la page, sans clé API

Les résultats des quatre factures sont déjà dans le dépôt.

```bash
npm run dev
```

Ouvrir ensuite http://localhost:5173.

### Lire des factures, avec une clé API

1. Créer une clé gratuite dans [Google AI Studio](https://aistudio.google.com/apikey).
2. Copier `.env.example` vers un nouveau fichier `.env`, puis y écrire la clé : `GEMINI_API_KEY=...`
3. Lancer la lecture :

```bash
npm run pipeline                          # les factures du dossier invoices/
npm run pipeline -- "./un autre dossier"  # les factures d'un autre dossier
```

Chaque lancement **remplace** les résultats précédents dans `public/`. Pour voir les nouveaux résultats, recharger la page.

### Vérifier le code

```bash
npm test
npm run typecheck
npm run build
```

## Choix techniques

- **L'IA recopie, le code décide.** Gemini recopie le texte tel qu'il est imprimé. Le code convertit les montants et les dates, puis écrit les avertissements. Il est prévisible et couvert par des tests.
- **Quatre raisons de douter d'une valeur.** Elle manque dans une des deux lectures, son format ou son libellé ne convient pas, le texte est marqué illisible, ou les montants ne correspondent pas.
- **Document difficile à lire.** Si au moins deux valeurs diffèrent entre les deux lectures, un avertissement en haut de la facture demande de vérifier toutes les valeurs.
- **Lecture douteuse : champ vide. Facture incohérente : valeur gardée.** Si la facture elle-même contient un écart, la valeur imprimée reste affichée avec un avertissement. Le code ne corrige jamais une facture.
- **Trois contrôles.** Quantité × prix unitaire = total de la ligne, somme des lignes = total HT, total HT + TVA = total TTC. S'il manque un montant, le contrôle est « Non vérifié », jamais « Correspond ».
- **Une facture en échec n'arrête pas les autres.** Elle apparaît sur la page avec le statut « Échec ».
- **Pas de serveur ni de base de données.** Le script écrit un fichier JSON, la page le lit. La clé API n'arrive jamais dans le navigateur.

Outils : TypeScript, React, Vite, Zod et Vitest. Le détail des décisions est dans [DECISIONS.md](DECISIONS.md) (en anglais).

### Pourquoi Gemini et pas Mistral ?

Le premier plan utilisait Mistral, mais son offre gratuite ne comprend plus l'API. JUWA a accepté l'utilisation d'un autre modèle. Le projet utilise `gemini-3.5-flash-lite`, disponible gratuitement. Tout le code lié à l'IA est dans `ocr.ts` et `extract.ts`.

## Résultats des tests

- **Les quatre factures fournies :** les 100 valeurs attendues sont correctes. Seule la facture de Studio Botanica a des avertissements, et ses écarts sont réels.
- **Trois factures inventées, avec d'autres mises en page :** deux pages avec une TVA à 5,5 %, une remise sans numéro de facture, un scan penché avec un montant taché. Sur trois essais, toutes les valeurs affichées sont correctes et le montant taché reste vide. Après les deux premiers essais, trois libellés ont été ajoutés pour éviter de fausses alertes.
- **Un scan presque illisible, fait pour trouver la limite :** des valeurs fausses sont affichées, dont certaines sans avertissement à côté d'elles. En haut de la facture, la page affiche « Document difficile à lire : vérifiez toutes les valeurs. »

## Limites connues

- **Les deux lectures peuvent faire la même erreur**, car elles utilisent le même modèle. Si les calculs restent justes, la valeur fausse n'a pas d'avertissement à elle. Exemple vu sur un très mauvais scan : 6,45 lu 8,45 et 116,10 lu 152,10, or 18 × 8,45 = 152,10. C'est pourquoi le PDF est toujours affiché à côté des données.
- **Trop d'avertissements sur certaines factures.** Un libellé inconnu, comme « Pièce n° » ou « Lyon, le », demande une vérification même si la valeur est bonne.
- **Une remise crée un écart.** Le code ne lit pas les remises : il signale que la somme des lignes ne correspond pas au total HT.
- **Les dates sont lues dans l'ordre jour/mois/année.** Une facture étrangère qui commence par le mois serait mal lue.
- **Données et offre gratuite.** Google peut utiliser les contenus envoyés pour améliorer ses produits. De vraies factures demandent une offre payante.
- **Vitesse variable.** Les factures sont lues une par une. Selon la charge de Google, il faut environ 20 secondes à une minute par facture.

## Utilisation d'outils d'IA

J'ai utilisé Claude pour discuter les décisions et préparer le travail, puis Claude Code pour écrire le code et les tests. J'ai choisi les règles, validé chaque étape avant de l'enregistrer et demandé des essais sur de vrais fichiers. Les choix et leurs raisons sont dans [DECISIONS.md](DECISIONS.md).

## Temps passé

Environ 3 h 10 au total, relecture et décisions comprises.

| Partie | Temps |
|---|---|
| Comprendre le sujet et prendre les décisions | environ 1 h |
| Planifier et installer le projet | environ 30 min |
| Script de lecture des factures | environ 1 h 10 |
| Page web, tests et README | environ 25 min |
| Corrections après les essais sur de nouvelles factures | 5 min |

Le temps d'exécution de Claude Code, mesuré étape par étape, est dans [TIME.md](TIME.md).

## De 4 à 4 000 factures par mois

À 4 000 factures par mois, soit environ 200 par jour ouvré, je changerais quatre choses. D'abord, une offre payante, pour la confidentialité et les quotas. Ensuite, une file d'attente qui traite plusieurs factures en parallèle et reprend seulement celles qui ont échoué. Puis une base de données à la place du fichier JSON, pour garder l'historique, les corrections et le nom de la personne qui a validé. Enfin, une mesure régulière des erreurs sur un échantillon vérifié à la main : c'est elle qui dirait quelles règles améliorer. Le nombre de factures « À vérifier » deviendrait le chiffre principal, car c'est lui qui décide du temps gagné par les comptables.
