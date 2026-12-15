# Validateur : modules « installation », « charge-postes » et « reveil-poste » — compte rendu (10/12/2026)

Branche `PRES-/validateur-installation-charge` (worktree `D:\projet\p3\validateur-installation-charge`), commits
`01c7ae8a9`, `c6168f14f`, `873b66c7b`, `025766f5a`, `c75e039a2`, poussés. Rien de fusionné.

## 1. Ce qui est ajouté

| Module | Tests | Rôle |
|---|---|---|
| `installation` (joué en premier) | `test-installation-regles.js` (unité, 46/46), `test-installation.js` critique et conseils | Lecture seule du domaine : fils HTTP, pool JDBC (taille, délais, validation), mémoire, Java du processus et magasins PKCS12, redémarrage en attente, migrations Flyway, URL jouée servie par ce domaine. Aucun mot de passe lu ni affiché ; `D:\CONF\LABOREX\CONF` jamais ouvert. |
| `charge-postes` | `test-charge-regles.js` (unité, 18/18), `test-charge-postes.js` | 15 postes (ventes, recherches de fiche, états du jour) + 3 états lourds ; plafonds de délai, erreurs du pool, interblocages et attentes de verrou au journal du serveur et dans `Innodb_deadlocks`. Joué seulement sur domain2, une copie `_perf` ou avec `CHARGE_AUTORISEE=1` ; ailleurs « NON JOUÉ » (orange). Verrou global. |
| `reveil-poste` (demande du 10/12) | `test-lenteur-reveil.js` | Un poste reste 2, 3 puis 10 min sans activité ; la première recherche de la Fiche article qui suit est comparée à la même recherche à chaud (au plus 3 s et au plus +1 s). Le temps est réparti : connexion (DNS/TCP, le poste rouvre-t-il sa connexion ?), attente du premier octet (serveur), réception, navigateur du poste. Session toujours valide exigée. Verrou global (≈ 17 min). |

## 2. Preuves rouge / vert

| Module | Rouge sur défaut | Vert sur bonne installation |
|---|---|---|
| installation | domain2 à 5 fils (réglage d'origine Payara) : 21/22, « Fils HTTP au moins 32 : max 5 » (passages 01:51 et 01:55) ; réglage posé mais redémarrage en attente : rouge | domain2 remis à 32/8 fils puis redémarré : 22/22 critique, 5/5 conseils (02:19) |
| charge-postes | 5 fils : rouge (essai figé, 199 interblocages au journal) ; garde : domain11 « NON JOUÉ » (code 2) ; URL vers un autre domaine : FAIL cible incohérente | **Non obtenu** : à 32 fils aussi, l'application produit des interblocages réels (§ 4). Le vert attend leur correction. |
| reveil-poste | 1er passage réel (05:25, pauses 2, 3, 10 min) rouge 7/11 **à tort** : le test refusait l'envoi des mesures du poste (`POST support/rum`, toutes les 60 s) et le comptait comme erreur ; corrigé | après correction, pause de 1,5 min : 5/5 ; délais du 1er passage ci-dessous |

Constat sur le domaine du validateur lui-même : domain11 donne 19/22 (pool sans validation, sans `connectTimeout`
ni `socketTimeout`). Non modifié sans accord.

## 3. Contre-vérification Codex

### 1er passage (`RETOUR_CODEX.md`, 16 points)

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | config lue sans `config-ref` (leurre `default-config`) | confirmé | règles : leurre `default-config` | config par `config-ref` |
| 2 | écouteur pris au hasard | confirmé | règles : 2 écouteurs | écouteur du port de l'URL |
| 3 | pool pris par nom, pas par ressource JNDI | confirmé | règles : JNDI vers un autre pool | pool de `jdbc/__laborex_pool` (persistence.xml) |
| 4 | commentaires XML lus comme réglages | confirmé | règles : réglage en commentaire | commentaires retirés |
| 5 | chemins de domaine avec espaces | confirmé | règles `instanceRoot` | 3 formes reconnues |
| 6 | profil caisse `-PoolSeulement` | remarque | — | plafond 30 s plus strict que le script : gardé |
| 7 | `Infinity` accepté comme délai ; toute classe de validation acceptée | 1re partie confirmée | règles | chiffres entiers seuls ; 2e partie gardée (remarque) |
| 8 | URL du pool (secret possible) extraite | confirmé | règles : propriété URL et paramètres | jamais extraite |
| 9 | redémarrage inconnu pris pour bon | confirmé | règles `lireRedemarrage` | inconnu = conseil, jamais vert |
| 10 | niveau RAR et compteur global d'interblocages | remarque | — | compteur relevé avant/après l'essai |
| 11 | magasin inconnu ou illisible pris pour JKS | confirmé | règles | exige Java 17 |
| 12 | rotation du journal pendant l'essai | confirmé | `test-charge-regles` | archives `server.log_*` lues |
| 13 | libellé du code 2 | remarque | — | — |
| 14 | appel direct sans verrou | remarque | — | lancement par le validateur documenté |
| 15 | REPRISE ignore le domaine ; Flyway contrôlé avant le module | préexistant | — | non touché |
| 16 | cas de défaut non exacts | confirmé | ensembles exacts | — |

### 2e passage (`RETOUR_CODEX_2.md`, test de réveil et états lourds)

| Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| Tab avant Entrée : la recherche peut ne pas partir, 0 ms et vert | **non reproduit** : l'ancien code, rejoué (domain2, 2 pauses), envoie une requête `produit-search/fiche` à chaque recherche | contrôle ajouté « la recherche est bien partie au serveur », vert | garde-fou seulement |
| fin mesurée = dernier événement réseau, masque `vp-attente-liste` | suspecté ; écarts mesurés de 2 à 17 ms entre réponse et repos | — | non corrigé (non prouvé) |
| phase absente (-1) comptée 0 ms ; « serveur » inclut le trajet | exact, sans effet sur le poste local | — | à préciser à l'affichage si un écart apparaît |
| une seule référence à chaud | suspecté (166 / 220 ms à chaud, 295 / 409 ms après 3 s) | — | plafond +1 s laisse la marge ; à revoir sur mesures réelles |
| filtre de lecture seule trop large | exact mais la fiche ne fait que des GET ; 0 écriture | — | non corrigé |
| attente d'un état lourd bornée depuis le clic, pas depuis la fin du palier | **confirmé** par lecture (clic à 359 s : +420 s) ; essais des 10/12 tués à 1 261 s sans synthèse | — | `LOURD_FIN` : attente bornée à fin du palier + 60 s ; `LOURD_MAX` et `LOURD_FIN` ≤ 0 refusés |
| autres usages de `charge-officine.js` | défaut inchangé (40 min) sans variable | — | aucune |
| minuteurs ExtJS, onglet en arrière-plan, keep-alive | piste de mesure | — | le test répartit déjà connexion / serveur / navigateur |

## 4. Défaut de l'application trouvé par l'essai de charge (suspecté, confié à une session)

Interblocages MariaDB (erreur 1213) à la clôture des ventes : 91 à 32 fils, 199 à 5 fils, pile
`MvtProduitServiceImpl.verrouiller` (`flush()` puis `refresh(PESSIMISTIC_WRITE)`) ← `verrouillerArticles`. Le rapport du
29/10 n'en comptait aucun. Confié à la session `interblocages-vente` (branche `interblocages-verrouiller-articles`).

**Décision de l'utilisateur (10/12) : « oui arrête, on garde le code actuel ».** Aucun interblocage suggestion/vente
n'apparaît dans les journaux réels (capitale : ceux de `marquer_mois_vente` des 30/11 et 01/12, corrigés par V7.6.51,
puis un seul le 04/12 sur le signal d'une vente en saisie ; providence : un seul le 03/12 sur `t_rum` ; appaul : aucun
du 25/08 au 07/12). Le défaut reste **suspecté**, vu seulement à l'essai de 15 postes : ne pas le corriger sans constat
dans un journal de pharmacie. La correction (branche `PRES-/interblocages-verrouiller-articles-984bba`, dernier commit
7d8335fd8) et la migration V8.4.8 sont abandonnées, rien n'est fusionné ; la branche est conservée. La session a nettoyé
par identifiant sa génération d'essai dans `laborex_audit` (30 suggestions, 2 862 lignes) et remis domain8 sur
l'intégration e0a4ef2b9. `laborex_audit` garde l'entrée Flyway 8.4.8. L'essai prévu sur `plaque` n'a pas été joué.

## 5. Résultat du réveil sur le poste local (domain2, 10/12 05:25)

| Recherche « PARA » (Fiche article) | Total | Connexion | Serveur (1er octet) | Navigateur |
|---|---|---|---|---|
| à chaud (référence) | 146 ms | 0 | 112 ms | 2 ms |
| après 2 min sans activité | 148 ms | 0 | 108 ms | 3 ms |
| après 3 min | 148 ms | 0 | 110 ms | 2 ms |
| après 10 min | 155 ms | 0 | 112 ms | 3 ms |

Passage complet rejoué après la correction (10/12, 08:49 à 09:05) : **11/11 vert**. À chaud 219 ms ; après 2 min
176 ms ; après 3 min 222 ms ; après 10 min 194 ms ; connexion jamais rouverte (0 ms), serveur 110 à 134 ms.

Session toujours valide (identifiants conservés, aucun retour à la connexion, aucun 401/403). **La lenteur au réveil
n'est pas reproduite** par un navigateur piloté sur le poste du serveur : ni le serveur, ni le pool, ni la session ne
ralentissent après 10 min. La cause est donc à chercher côté poste réel : mise en veille de la carte réseau ou de
Windows, onglet en arrière-plan ralenti par le navigateur, connexion rouverte à travers le réseau de l'officine,
antivirus ou proxy. Une mesure sur un poste de comptoir est nécessaire : le même test, lancé depuis ce poste vers le
serveur de l'officine, dira quelle part (connexion, serveur, navigateur) porte l'écart. Une partie du test de domain8
(session des interblocages) a tourné pendant la pause de 10 min ; sans effet visible sur les délais.

## 6. Reste à jouer (verrou global, après la campagne de la session principale)

- `charge-postes` : **preuve du vert non obtenue**. Le module est prouvé rouge (5 fils, et interblocages à 32 fils),
  mais aucun vert sur une installation correcte, puisque l'application elle-même produit des interblocages sous 15
  postes et que leur correction est abandonnée. Pour l'obtenir sans toucher au code : soit accepter un plafond
  d'interblocages non nul dans les règles du module (décision de l'utilisateur), soit le jouer avec moins de postes.
  **Décision de l'utilisateur (10/12) : laisser ainsi.** Le module reste tel quel, sans plafond d'interblocages ; son
  vert reste non prouvé.
- `reveil-poste` : à lancer depuis un poste de comptoir réel vers le serveur de l'officine.

## 8. Test des carnets dépôt : nettoyage corrigé (demande du 15/12)

`src/test/e2e/carnet-depot/test-facturation-carnet-depot.js` supprimait ses données avec `LIKE 'E2ECD%'`. Ce
filtre ignore la casse, donc il visait aussi de vrais UUID commençant par `e2ecd` : 2 ventes et 5 lignes sur appaul,
1 vente sur leana (relevé en lecture seule). Le test supprime maintenant ses 17 identifiants exacts
(`nettoyage-carnet-depot.js`). Le contrôle `test-nettoyage-carnet-depot.js` est en lecture seule ; ses options
`--ancien` et `--mutant` rejouent l'ancienne condition et une condition sans `BINARY`.

| Point (Codex 3, `RETOUR_CODEX_3.md`) | Reconfirmation | Test qui échoue avant | Correction |
|---|---|---|---|
| Liste des 17 identifiants et ordre des clés étrangères | conformes | — | aucune |
| `BINARY col IN (…)` : 7 parcours complets (≈ 1,5 M lignes par nettoyage) | introduit par mon 1er commit | contrôle « suppression par index » : 16/23, `acces=ALL` | `col IN (…) AND BINARY col IN (…)` : `range` sur la clé, 23/23 |
| Contrôle normal tautologique (condition comparée à elle-même) | réel : vert même sans `BINARY` (`--mutant` 10/10) | `--mutant` : 21/23 | cas synthétiques (casse, espace final, suffixe, UUID) et identifiants retenus, comparés en hexadécimal à une liste écrite à la main |
| Données laissées si l'échec survient avant le `try` | défaut préexistant | adresse injoignable : 5 factures, 2 tiers payants et 2 ventes restés dans leana | semis, navigateur et connexion dans le `try` ; nettoyage indépendant de la fermeture du navigateur ; échec forcé : 0 reste |
| Bilan par préfixe : faux rouge si une autre donnée `E2ECD-…` existe | accepté : ce cas signale un oubli | — | aucune |
| Autres tests à `LIKE` insensible à la casse : `retours/test-rh-pointage.js:30` (`marque LIKE 'E2E%'`), journaux `E2EA06`, `E2ED59…`, `E2EEAE…`, plages de numéros WhatsApp | suspectés, aucun ne vise une clé UUID | — | non modifiés (hors sujet) |

Résultats :
- `test-nettoyage-carnet-depot.js` : 23/23 sur appaul, leana et laborex_v1_db ;
- condition sans `BINARY` : 21/23 ;
- ancienne condition : de 16/23 à 18/23 selon la base ;
- test complet sur domain2/leana : 34/34, bilan « aucune donnée du test ne reste » ;
- la vente réelle en `e2ecd` de leana est conservée.

## 7. Traces laissées

- capitale : compte d'essai `e2e` (et `e2e-sa`) créé par `compte-essai.sql`, migrations Flyway appliquées ; ventes des
  postes d'essai (marquées comptes `e2e-cNN`) ;
- domain2 : WAR de l'intégration déployé, fils HTTP 32 max / 8 min, pool réglé par `1-configurer-payara.ps1`.
