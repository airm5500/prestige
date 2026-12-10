# Contre-vérification Codex : balance caisse, paramètres, export de suggestion (10/12/2026)

Codex a relu la branche `PRES-/balance-caisse-1012` en lecture seule (`codex exec -s read-only`). Son retour est dans
`RETOUR_CODEX.md`. Chaque point est reconfirmé ci-dessous : code relu à l'endroit cité, défaut préexistant ou
introduit, gravité réelle. Seul un point prouvé par un test qui échoue est corrigé.

| # | Avis Codex | Reconfirmation | Test | Correction |
|---|------------|----------------|------|------------|
| 1 | Confirmé, élevé : le bornage `max(0, min(tp, net))` fausse les annulations | **Confirmé, introduit par la branche.** Une annulation contrepasse le net et la part des organismes (en base, 420 mouvements VO sur 400 jours ont `montantCredit > montantNet` : ce sont des contrepassations, net −10 000 / crédit −7 000). Agrégat négatif → CRÉDIT 0 et toute la contrepassation dans la part client ; « Part tiers payant » restait signée. | `BalanceCreditCaisseCoherenceTest.annulationContrepasseLaPartDesOrganismes` : **rouge** sur le bornage (attendu −7 000, obtenu 0), vert après. Tirage au hasard étendu aux jours d'annulations (> 100 cas contrepassés sur 5 000). e2e sur un jour réel d'annulations (2026-09-16, 14 ventes à crédit annulées) : CRÉDIT = base = « Part tiers payant ». | `VentilationBalance.partTiersPayant` : part signée des mouvements, sans bornage. |
| 2 | Suspecté, moyen : `montantCredit` et le net reconstruit peuvent diverger | **Suspecté, préexistant (données).** Avec le point 1 corrigé, CRÉDIT affiche la part enregistrée, égale à « Part tiers payant » : rien n'est plus masqué. Le dépôt extension est déjà exclu par le filtre de la balance (`lg_TYPE_VENTE_ID <> '5'`). Sur deux jours réels, la part des mouvements = la somme des parts enregistrées par organisme à l'arrondi près (3 F sur 167 ventes). | e2e `test-balance-credit-tp-total-caisse-1012.js` (recoupement mouvements / parts des tiers payants). | Aucune : aucun test ne montre d'écart. |
| 3 | Remarque : le contrat de `P_KPI_CREDIT` change | **Voulu** par la demande (« Crédit » = part des organismes). Le tableau de bord a son propre calcul, inchangé. | e2e : la cellule CRÉDIT du bandeau du PDF = part des organismes ≠ net VO. | — |
| 4 | Remarque : « Total caisse » conforme | **Conforme.** Le libellé long était coupé à la ligne dans le PDF (constaté avant le retour de Codex) : libellés raccourcis. | e2e : TOTAL CAISSE du PDF = écran = base ; gras vérifié à l'écran. | Libellés « TOTAL CAISSE », « Part client des ventes à crédit ». |
| 5 | Remarque : migration rejouable | **Conforme.** Des doublons antérieurs éventuels seraient préexistants. | Rejeu double sur une copie ; appliquée au déploiement sur laborex_v1_db : une ligne par clé. | — |
| 6 | Remarque : nom de fichier sûr, latence à mesurer | **Conforme** ; latence mesurée (voir le compte rendu de la branche). | `NomFichierSuggestionTest` (5 000 noms au hasard). | — |
| 7 | Confirmé, moyen : lacunes des tests de balance | **Confirmé** pour l'annulation (point 1) et le bandeau du PDF (le montant était cherché dans tout le document). L'oracle SQL du total caisse ne retire ni les montants marqués ni les UG : sur les deux jours testés, il donne exactement la réponse du serveur. | Bandeau : contrôle de la cellule CRÉDIT ; jour d'annulations ajouté. | Tests seulement. |
| 8 | Confirmé, moyen : faux positifs possibles dans le test du point 4 | **Confirmé** (délai du recalcul converti en `null`, filtre sans parcours). | `CAS_1012=99` échoue désormais (« Au moins un parcours joué » 0/11) ; la réponse du recalcul est exigée, avec deux organismes et la même part que le serveur. | Tests seulement. |

## Contre-vérification n° 2 (compte dici, différé client, détail des tiers payants)

Consignes `CONSIGNES_CODEX_2.md`, retour `RETOUR_CODEX_2.md` (lecture seule).

| # | Avis Codex | Reconfirmation | Test | Correction |
|---|------------|----------------|------|------------|
| 1 | Confirmé, élevé : la connexion des téléphones ignore `b_CHANGE_PASSWORD` | **Confirmé, introduit par dici** (chemin préexistant). `MobileServiceImpl.connexion` émettait un jeton et enregistrait l'appareil avec le mot de passe provisoire, ce qui contournait le changement obligatoire. | e2e dici « Téléphone : mot de passe provisoire refusé » : **rouge** (`success:true`, jeton émis), puis vert, 21/21. | Refus tant que le drapeau est posé : ni jeton, ni appareil enregistré. Message : changer d'abord sur un poste. |
| 2 | Confirmé, élevé : V8.4.9 peut donner le rôle à un compte qui occupe l'identifiant réservé | **Confirmé, introduit.** | `outils/essais/essai-migration-v849-dici.sh` sur une base jetable : l'identifiant réservé, porté par un compte « autre », recevait **1** rôle Super Administrateur avant la correction, **0** après. Deux passages sur une base normale : 1 compte dici, 1 rôle, drapeau 1. | Rôle attribué seulement si l'identifiant réservé est bien le compte `dici`. `validateOnMigrate(false)` : les bases déjà migrées ne sont pas bloquées. |
| 3 | Suspecté, moyen : deux changements simultanés du mot de passe | **Suspecté, non prouvé.** Les deux écritures porteraient le même compte vers un nouveau mot de passe choisi par son titulaire, et la dernière gagnerait. Aucune élévation de droits possible. | Aucun test ne montre de défaut. | Aucune. |
| 4 | Moyen si le libellé désigne le solde encore dû | **Voulu.** La demande porte sur le montant laissé en différé par les clients sur les ventes à crédit de la période : c'est la valeur de la ligne. Les règlements ultérieurs restent sur « Règl. différés ». La ligne n'entre dans aucun total : pas de double compte. | e2e différé 12/12 : écran = réponse = PDF = base. | Aucune. |
| 5 | Confirmé, moyen : le détail des TP reste affiché après le retrait d'un TP | **Confirmé, introduit.** | e2e `[P5D]` : **rouge** (la part du TP retiré restait affichée), puis vert. Après un nouveau calcul du net : une seule ligne, égale à PART ASSURANCE. | Détail masqué au retrait d'un TP (`removetierspayant`) et au changement des TP du client (`updateClientAssurance`). Il revient à la touche Entrée. |
| 6 | Faible : un compte absent des blocs serait affiché « Tiers payant » | **Suspecté, non reproductible par l'écran.** La réponse du net porte les TP de la vente, et les blocs sont reconstruits à chaque changement. | Aucun test ne montre de défaut. | Aucune : la somme affichée reste égale à PART ASSURANCE. |
| 7 | Suspecté : une réponse de net tardive appliquée à une autre vente | **Préexistant** : l'ordre des réponses vaut déjà pour PART ASSURANCE et le net. Le détail suit exactement le même chemin. | Aucun test ne montre de défaut propre au détail. | Aucune. |

## Mesures de délai (10/12, domain9, laborex_v1_db, sous le verrou global)

Ancien WAR = intégration 31e2bd284, nouveau WAR = branche. Domaine redémarré avant chaque série. Script
`outils/mesures/mesure-balance-1012.js` : 8 jours passés distincts, puis 10 exports CSV et 10 connexions. Médiane en ms
(maximum entre parenthèses). Le validateur faisait des tests d'écran sur domain11 en même temps : les séries sont
alternées (avant, après, avant, après) pour comparer à charge égale.

| Série | Balance | Balance (cache) | PDF | PDF (cache) | Export CSV | Connexion |
|---|---|---|---|---|---|---|
| Avant 1 (à froid) | 350 (492) | 109 (121) | 42 (1 655) | 41 (72) | 7 (26) | 37 (47) |
| Après 1 | 132 (152) | 103 (111) | 47 (1 629) | 41 (74) | 7 (28) | 42 (49) |
| Avant 2 | 119 (160) | 104 (147) | 52 (1 938) | 46 (78) | 7 (29) | 39 (45) |
| Après 2 | 113 (140) | 107 (125) | 39 (1 959) | 41 (74) | 6 (24) | 41 (49) |

Aucune lenteur nouvelle. Les écarts restent dans la variation d'une série à l'autre. Pour la connexion, la lecture
du drapeau du mot de passe provisoire coûte au plus 2 à 3 ms. Le maximum du PDF correspond à la première génération
(compilation du modèle), identique avant et après. Les délais de l'écran de vente sont mesurés par les tests :
- détail des TP : clic « AFFICHER NET A PAYER » → PART ASSURANCE posée en 215 à 660 ms, sans requête ajoutée ;
- trace du point 4 : message affiché en 62 ms avant, 72 ms après, sans attendre la trace.

## Contre-vérification n° 3 (trace de diagnostic du point 4)

Consignes `CONSIGNES_CODEX_3.md`, retour `RETOUR_CODEX_3.md`.

| # | Avis Codex | Reconfirmation | Test | Correction |
|---|------------|----------------|------|------------|
| 1 | Élevé : un identifiant sans espace (matricule, nom) passait au journal | **Confirmé, introduit.** | `identifiantsNominatifsSansEspaceRefuses` : **rouge** (le matricule était journalisé), puis vert. | Seuls les ids automatiques ExtJS sont acceptés (`form-1161`, `panel-12`…). |
| 2 | Moyen : le plafond de 20 peut être dépassé par des appels simultanés | **Confirmé.** | `plafondTenuSousAppelsSimultanes` (200 appels, 30 essais) : **rouge** (35 traces), puis vert. | Compteur synchronisé. |
| 3 | Moyen : un retrait fait depuis Devis (même route) écrase le dernier événement de la vente | **Confirmé, introduit.** | e2e : le retrait est simulé pendant que l'écran de vente est masqué : **rouge** (« retrait » journalisé), puis vert, 11/11. | L'écouteur ne compte que lorsque l'écran de vente est affiché. |
| 4 | Moyen : exception ou délai avant le message ; 401 | **Aucun défaut nouveau.** La trace est dans un `try/catch`. Le message s'affiche en 72-73 ms, contre 62 ms avant. Une session expirée affecte déjà toute requête. | e2e : délai, message inchangé, aucun net envoyé. | Aucune. |
| 5 | Faible : écouteur inscrit deux fois si `init` est rappelé | **Non prouvé.** ExtJS n'appelle `init` qu'une fois par contrôleur. | Aucun test ne montre de défaut. | Aucune. |

Non-régression après correction : détail des TP 43/43, deux tiers payants 12/12, dici 21/21.
