# Retour de Codex : sonde des gels 2.0 (16/12)

## Avis de contre-vérification

Branche `PRES-/sonde-fiable-1612-3148c3`, diff `3bf3fbc3a..HEAD` examiné en lecture seule.

**Avis défavorable à la validation en l’état.** Les tests prescrits donnent les résultats attendus, mais plusieurs défauts subsistent, dont deux reproduits directement dans le simulateur Node.

## Points relevés

1. **Une coupure réseau peut désactiver la sonde locale.**  
   `SondeGelsRessource.java:59-64,83-85` · `SupportEventServiceImpl.java:1101-1108` · `sonde-gels.js:950-954`  
   **Préexistant — Gravité élevée.** Chaque réception vérifie le paramètre en base. Si cette lecture échoue, la ressource peut répondre `actif:false`, ce qui arrête définitivement la sonde pour le chargement courant. Le fichier local survit à la coupure, mais la collecte peut s’interrompre.  
   **Test probant** — Simuler une exception de lecture du paramètre après activation, puis rétablir la connexion et vérifier que la collecte reprend sans recharger la page.

2. **Une veille peut passer entièrement inaperçue.**  
   `sonde-gels.js:793-806`  
   **Introduit dans le classement 2.0 — Gravité élevée.** Le retour anticipé lorsque `ecart <= 1000` précède la vérification de l’horloge murale. Si `performance.now()` est suspendue pendant la veille, l’écart mural supérieur à 30 secondes est ignoré.  
   **Test probant rejoué** — Avancer uniquement `Date.now()` de 35 secondes, puis laisser passer un battement normal. Résultat obtenu — **0 veille au lieu de 1**.

3. **Le serveur dégrade les chemins UUID déjà nettoyés par la sonde.**  
   `sonde-gels.js:376-385` · `SondeGelsJournal.java:173-182`  
   **Introduit — Gravité élevée.** Le navigateur transforme l’UUID en `{id}`. Java reconnaît un UUID brut, mais ne reconnaît pas le marqueur `{id}` déjà produit. Il le remplace par `:x` et perd éventuellement l’action suivante.  
   **Test probant** — Faire passer `api/v1/vente-saisie/{id}/attente` dans `SondeGelsJournal.chemin()`. Le résultat attendu est le chemin inchangé. Le code actuel produit `api/v1/vente-saisie/:x`. Les tests Java utilisent principalement des UUID bruts et manquent cette double transformation.

4. **Des segments de chemin peuvent encore contenir un texte saisi.**  
   `sonde-gels.js:362-386` · `SondeGelsJournal.java:134-182`  
   **Préexistant, étendu à `causeChemin` — Gravité élevée.** La validation accepte tout segment correspondant à `[a-z][a-z0-9_-]{0,40}`. Un nom ou un identifiant patient en minuscules peut donc traverser les deux filtres. L’exposition effective dépend des routes utilisées.  
   **Test probant** — Injecter `/api/v1/recherche/dupont?nom=secret` dans les appels et dans un retour Ajax lent. Vérifier l’absence de `dupont` et `secret` dans le relevé et le journal. Le premier passe actuellement.

5. **Un épisode de touche bloquée disparaît à la fermeture.**  
   `sonde-gels.js:544-553,934-939,993-995`  
   **Introduit — Gravité élevée.** Une rafale bloquée n’est finalisée qu’après une autre touche ou plus d’une seconde sans répétition. Une fermeture immédiate conserve les répétitions, mais perd l’épisode.  
   **Test probant rejoué** — Produire 41 frappes identiques espacées de 25 ms, puis fermer immédiatement. Résultat obtenu — **26 répétitions, 0 épisode, cumul des épisodes à 0**.

6. **Les compteurs de répétitions ne représentent pas la même quantité.**  
   `sonde-gels.js:547,566-579` · `test-sonde-fiable-1612.js:264`  
   **Introduit — Gravité moyenne.** `bloquees[].repetitions` contient toute la rafale, tandis que `touches.bloquees` et `cumul.repetitionsBloquees` excluent les quinze premières frappes. Le test d’écran vérifie seulement que le premier compteur dépasse 15.  
   **Test probant** — Produire 41 frappes rapides suivies de Tab. Comparer les trois compteurs. Les valeurs obtenues seront respectivement 41, 26 et 26.

7. **Une touche maintenue légitimement peut être classée bloquée.**  
   `sonde-gels.js:563-579` · `test-sonde-gels-coherence-1612.js:161-170`  
   **Introduit — Gravité moyenne.** Le détecteur utilise uniquement le code et la cadence. Une répétition automatique rapide de Flèche bas ou Retour arrière satisfait les mêmes critères qu’un blocage. À l’inverse, une rafale initialement lente puis rapide peut ne jamais franchir le seuil, car la fenêtre reste ancrée sur le premier appui.  
   **Test probant** — Simuler une touche maintenue avec délai initial de 500 ms puis répétitions toutes les 30 ms, ainsi qu’une rafale lente suivie de 40 répétitions rapides sans interruption supérieure à 150 ms.

8. **La durée attribuée au réseau peut inclure le traitement JavaScript.**  
   `sonde-gels.js:467-469,492-505,528-531` · `SondeGelsJournal.java:387-390`  
   **Introduit — Gravité élevée.** La fin de l’appel est mesurée dans `loadend`. Un traitement ExtJS synchrone effectué avant cet événement augmente la durée observée, puis se retrouve dans `reseauMs`. Un gel Ajax peut ainsi être diagnostiqué comme une lenteur réseau.  
   **Test probant** — Réponse locale avec `Server-Timing: app;dur=20`, puis traitement synchrone de 1 600 ms dans `onComplete`. Vérifier que ces 1 600 ms ne sont pas attribuées au réseau.

9. **La détection d’une autre sonde est incomplète.**  
   `sonde-gels.js:81-87,655-669,679-687,702-704`  
   **Introduit — Gravité moyenne.** La détection globale ne contrôle que `window.sondeGels` et `Context.prototype.run.__sg`. Un marqueur `__sg` présent uniquement sur `onComplete`, `refresh` ou un écouteur est ignoré localement, sans refus global ni signal `autreSonde`.  
   **Test probant** — Marquer uniquement `Ext.data.Connection.prototype.onComplete.__sg`, avant puis après installation. Vérifier l’arrêt, l’absence d’enrobage supplémentaire et un unique signal.

10. **L’arrêt laisse une partie du coût de la sonde en place.**  
    `sonde-gels.js:436-440,625-646,961-967,979-986`  
    **Préexistant, aggravé par les nouvelles enveloppes — Gravité moyenne.** Après l’arrêt, les enveloppes restent installées. `XMLHttpRequest.open` continue l’analyse des chemins et de l’origine, les fonctions ExtJS continuent les lectures d’horloge et les compteurs périodiques restent programmés.  
    **Test probant** — Déclencher l’arrêt pour autre sonde, instrumenter `performance.now()`, `URL` et `relever()`, puis exécuter 10 000 appels et avancer l’horloge de 15 minutes.

11. **La protection contre un en-tête interorigine ne couvre pas la base HTML.**  
    `sonde-gels.js:388-394,436-440,454-461`  
    **Introduit — Gravité moyenne, conditionnelle.** La comparaison utilise `location.href`, alors que la résolution native des URL relatives peut dépendre de `document.baseURI`. Une balise `<base>` interorigine peut donc conduire à poser `X-Sonde-Id` sur une requête externe. Je n’ai pas établi que cette configuration existe dans les écrans actuels.  
    **Test probant** — Utiliser une page de test avec une base externe et un XHR relatif. Vérifier l’absence de `X-Sonde-Id`. Tester également un `setRequestHeader` qui lève une exception. Ce dernier cas est correctement protégé par le `try/catch` actuel.

12. **Une adresse IP saisie peut devenir le nom du poste.**  
    `SondeGelsJournal.java:453-459,477-489`  
    **Introduit dans la nouvelle résolution du poste — Gravité moyenne.** Le nettoyage autorise chiffres et points. `192.0.2.25` est accepté comme nom saisi. Une IPv6 saisie est déformée par suppression des deux-points, puis peut être acceptée comme pseudo-nom.  
    **Test probant** — Fournir successivement `192.0.2.25` et `fe80::2%2` dans `X-Poste`, puis dans `posteSaisi`, avec un `posteAuto` valide. Vérifier le repli sur une identité stable. Le test Java actuel fournit l’IPv6 dans `posteAuto` uniquement.

13. **Un relevé refusé peut être perdu sans diagnostic.**  
    `sonde-gels.js:146-160,945-958` · `SondeGelsRessource.java:43,88,126` · `ramasser-sonde-gels.py:121-124`  
    **Préexistant pour la perte, introduit pour la détection incomplète — Gravité élevée.** Les données sont remises à zéro avant confirmation. La réponse `ecrit:false` est ignorée, tout comme le retour négatif de `sendBeacon`. Le ramassage ne détecte que les trous entre deux séquences reçues. Une perte initiale ou finale peut rester invisible.  
    **Test probant** — Refuser les séquences 1 et 4, accepter 2 et 3, puis fermer. Vérifier le nombre de pertes signalées. Le ramassage indiquera 0. Tester aussi un corps dépassant 256 Kio.

14. **Le ramassage sous-compte lorsque les tableaux sont plafonnés.**  
    `sonde-gels.js:534,547,829,920-922` · `ramasser-sonde-gels.py:100-115`  
    **Introduit dans le ramassage — Gravité moyenne.** Les totaux sont calculés à partir des tableaux détaillés limités à 50 gels, 20 épisodes et 100 opérations lentes. Les cumuls disponibles ne servent pas à détecter les écarts.  
    **Test probant** — Construire en mémoire un relevé avec 25 épisodes cumulés et 20 détails, puis 120 opérations lentes dont 100 détaillées. Vérifier que le tableau signale la troncature ou restitue les totaux complets.

15. **Le dédoublonnage repose sur le texte intégral de la ligne.**  
    `ramasser-sonde-gels.py:69-95,121-124`  
    **Introduit — Gravité moyenne.** Deux copies identiques sont correctement éliminées. Deux écritures du même relevé avec une date différente ou un ordre de propriétés différent sont comptées deux fois, alors que les séquences sont dédoublonnées séparément.  
    **Test probant** — Fournir un dossier et un ZIP contenant le même `chargement.id`, la même séquence et les mêmes mesures, avec une date différente. Vérifier qu’un seul relevé contribue aux totaux.

16. **Le ramassage signale de faux dossiers sans fichier.**  
    `ramasser-sonde-gels.py:43-46,58-61`  
    **Introduit — Gravité faible.** Toutes les entrées de la racine sont ajoutées à `vus`, y compris les fichiers CSV et JSON.  
    **Test probant rejoué** — Le ramassage demandé signale effectivement **`r.csv` comme dossier sans fichier**.

17. **Le test de confidentialité locale peut passer à tort.**  
    `sonde-gels.js:207-213,338-345` · `test-sonde-fiable-1612.js:277`  
    **Introduit — Gravité moyenne.** La fonction et le test acceptent toute chaîne alphanumérique de 2 à 20 caractères commençant par une lettre. Un ancien relevé contenant `Dupont` ou `Secret123` serait conservé et le test resterait vert. Les caractères ordinaires isolés sont bien anonymisés.  
    **Test probant** — Précharger un ancien relevé avec `K`, `Enter`, `Dupont` et `Secret123`, puis contrôler le stockage et le téléchargement après migration. Exiger une liste explicite des touches de commande autorisées.

## Résultat des tests rejoués

| Test | Résultat | Code retour |
|---|---|---:|
| Cohérence Node — sonde 2.0 | **6 945 vérifications, 0 échec**, 7 053 écarts sur 240 journées | 0 |
| Cohérence Node — ancienne sonde | **6 220 vérifications, 3 385 échecs**, 7 198 écarts sur 240 journées | 1 |
| Ramassage du 15/12/2026 | **Exécution réussie**, anomalie sur `r.csv` | 0 |
| Complément Node — veille avec horloge monotone suspendue | **Défaut reproduit**, 0 veille au lieu de 1 | — |
| Complément Node — fermeture en pleine rafale | **Défaut reproduit**, 26 répétitions et 0 épisode | — |

Le ramassage a été exécuté avec l’interpréteur Python disponible dans le runtime Codex, `python` étant absent du `PATH`, sans `--csv` ni `--json`.

### Détail du ramassage

| Indicateur | Résultat |
|---|---:|
| Poste | RM |
| Relevés | 21 |
| Relevés perdus détectés | 0 |
| Touches | 1 072 |
| Touches supérieures à 1 s | 0 |
| Gels de travail / démarrage | 0 / 0 |
| Veilles / écarts cachés | 0 / 0 |
| Touches bloquées / opérations lentes | 0 / 0 |
| Version | avant 2.0 |
| Payara | RM/serveur |
| Dossiers signalés sans fichier | caisse2, r.csv |

Ce jeu d’essai contient uniquement des relevés antérieurs à la 2.0. Il ne valide donc pas les nouveaux compteurs sur des données réelles.

### Tests lus sans exécution

- `SondeGelsCoherence1612Test.java`
- `SondeGelsPoste1612Test.java`
- `test-sonde-fiable-1612.js`

Les résultats Java verts et écran 34/34 mentionnés dans les consignes restent ceux rapportés par Claude Code.

**Aucun fichier modifié, aucune écriture en base, aucun démarrage ni arrêt de Payara.**

---

# Traitement par Claude Code (16/12)

Chaque point a été relu à l'endroit cité. Seuls les défauts prouvés par un test qui échoue sur le code d'avant ont été
corrigés (commit `5891ecdec`). Tests : `support/test-sonde-gels-coherence-1612.js` (scénarios « codex N »),
`SondeGelsPoste1612Test`, `SondeGelsCoherence1612Test`, `outils/diagnostic/test_ramasser_sonde_gels.py`.

| # | Avis de Codex | Reconfirmation | Test (échoue avant, passe après) | Correction |
|---|---|---|---|---|
| 1 | coupure base : `actif:false` arrête la sonde | **confirmé**, préexistant : `getParameterValue` rend `null` sur erreur, la réception répondait `actif:false` | `parametreIllisibleNArretePasLaSonde` | seule une valeur lue autre que 1 arrête ; `null` (illisible) : le relevé est écrit dans le fichier local |
| 2 | veille manquée, horloge monotone suspendue | **confirmé**, introduit | codex 2 (0 veille avant, 1 après) | l'écart mural est lu avant le seuil du gel |
| 3 | `{id}` dégradé en `:x` par le serveur | **confirmé**, introduit | `cheminDejaNettoyeParLaSondeGardeSonIdEtSonAction` | `{id}` reconnu comme un UUID |
| 4 | segment en minuscules porteur d'un texte saisi | **non confirmé** : aucune route REST n'a de texte libre dans les deux segments gardés (relevé des `@Path` à paramètre) ; le cas `recherche/dupont` n'existe pas | — | aucune (règle : pas de correction sans défaut prouvé) |
| 5 | épisode de touche bloquée perdu à la fermeture | **confirmé**, introduit | codex 5 (0 épisode avant, 1 après) | rafale finie au relevé de fermeture |
| 6 | compteurs de répétitions différents (41 / 26 / 26) | **confirmé**, introduit | codex 6 ; `SondeGelsCoherence1612Test` ; e2e D | `repetitions` = frappes écartées (= `touches.bloquees` = `cumul.repetitionsBloquees`), nouveau champ `frappes` = toute la rafale, gardé par le serveur |
| 7 | touche maintenue exprès classée bloquée ; fenêtre ancrée sur le premier appui | **confirmé**, introduit | codex 7 (3 épisodes avant, 1 après) | flèches, effacement et pages jamais bloqués ; seconde glissante sur les 16 derniers appuis |
| 8 | `reseauMs` compte le traitement JS fait avant `loadend` | **confirmé**, introduit (`reseauMs` 1 880 ms pour 1,6 s de JS) | codex 8 | fin réseau prise à l'entrée d'`onComplete` d'ExtJS et à `readystatechange` (état 4) |
| 9 | autre sonde marquée seulement sur `onComplete`/`refresh` non vue | **confirmé**, introduit | codex 9 (avant et après installation) | détection sur les trois méthodes enrobées |
| 10 | coût de la sonde après l'arrêt | **confirmé**, préexistant aggravé (10 000 analyses d'adresse, 20 000 lectures d'horloge) | codex 10 | enveloppes et `open` passent directement à l'original une fois la sonde arrêtée |
| 11 | `<base>` d'une autre origine | **non confirmé** : aucune page de Prestige n'a de balise `<base>` | — | aucune |
| 12 | adresse IP saisie comme nom de poste | **confirmé**, introduit | `adresseSaisieCommeNomDePosteRefusee` | IPv4 et IPv6 saisies refusées, repli sur l'identifiant stable |
| 13 | relevé refusé perdu sans diagnostic ; pertes de début ou de fin invisibles | **en partie confirmé** : perte de début invisible (introduit) ; perte sur `ecrit:false` préexistante ; perte en fin de chargement indétectable par construction | `test_releve_perdu_au_debut_et_au_milieu` | début manquant compté en perte ; le cumul du relevé suivant restitue les totaux d'un relevé perdu ; renvoi des relevés refusés laissé hors de cette étape (préexistant, documenté) |
| 14 | ramassage sous-compté par les listes plafonnées | **confirmé**, introduit | `test_listes_plafonnees_totaux_du_cumul` | totaux = plus grand du détail et du cumul par chargement ; opérations lentes par les comptes par action ; gels du cumul seul en cause inconnue |
| 15 | dédoublonnage par texte de ligne | **confirmé**, introduit | `test_meme_releve_dans_le_dossier_et_le_zip_compte_une_fois` | identité = onglet, chargement, séquence |
| 16 | `r.csv` signalé comme dossier sans fichier | **confirmé**, introduit | `test_tableau_a_cote_n_est_pas_un_poste` | seuls les dossiers et .zip sont des postes |
| 17 | `classeTouche` garde « Dupont », le test passerait à tort | **confirmé**, introduit | relevé local préchargé avec `Dupont` et `Secret123` (test de cohérence) ; e2e F | liste fermée des touches de commande, tout le reste devient `caractere` ou `autre` ; tests resserrés sur la même liste |

## Tests rejoués après les corrections (16/12, domain8 sur la base providence, seul sous verrou)

| Test | Nouvelle sonde | Sonde d'avant |
|---|---|---|
| Java `SondeGels*Test` | 22 / 22 | `SondeGelsPoste1612Test` : 2 échecs (`{id}` → `:x`, adresse prise pour nom) |
| Cohérence JS (240 journées + scénarios codex 2 à 10) | 6 953 vérifications, 0 échec | 476 échecs, dont les 9 scénarios codex |
| Ramassage `test_ramasser_sonde_gels.py` | 5 / 5 | 4 échecs sur 5 |
| Écran réel `test-sonde-fiable-1612.js` | 34 / 34 | 12 / 26 puis arrêt ; G seul : échec (refus jamais signalé) |
| Écran réel `test-sonde-integree-1212.js` (adapté) | 35 / 35 | — |
