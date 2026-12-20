# Reconfirmation des points de Codex : inversion des menus par paire (19/12)

Retour de Codex : `codex.log` (lecture seule, diff `1ab839a04..24c68d522`, comparaison avec `c2c29b2a4`).
Verdict de Codex : inversion validée ; des réserves sur l'identité historique, les titres annexes et la fiabilité des tests.

| Point de Codex | Avis Codex | Reconfirmation (code relu) | Test | Suite donnée |
|---|---|---|---|---|
| 1.1, 1.2 : sens de sansCoches sur les origines et les routes annexes | conforme | confirmé conforme | test des paires : demandes contrôlées, montants = base | aucune |
| 1.3 : titres historiques des origines | conforme | confirmé | test des paires : titres de grille d'origine exacts (point C) | aucune |
| 1.4 / 6.5 : l'aperçu imprimable du Z d'origine ajoute « Sans produits cochés » | confirmé, faible | **confirmé, introduit par la branche** (`ticketzrecap.js:270`) | nouveau contrôle « Z (sans) : aperçu imprimable » : **rouge avant** (119/120), vert après | **corrigé** : seule la copie ajoute « · Tout compris » |
| 2.3 : éditions annexes de la balance (ancien PDF, panier, analyse, modes de paiement) sans mention « tout compris » dans la copie | confirmé, moyenne | confirmé : bons montants, titres identiques dans les deux versions. Aucune régression sur l'origine | `test-editions-annexes-tout-compris-1912.js` : rouge avant (6 titres de la copie sans la mention), vert après (50/50, `test-annexes-50.log`) | **corrigé le 20/12** (réponse « Oui, ajouter ») : « (TOUT COMPRIS) » sur les titres de la copie seulement (panier PDF/Excel, analyse PDF/Excel, modes Excel, ancienne balance) ; l'origine garde ses titres |
| 2.4 : fenêtre « Évolution du CA » sans mention dans la copie | confirmé, faible | confirmé (titre fixe), montants corrects | même test (titre de la fenêtre, demande avec le bon sansCoches) | **corrigé le 20/12** : « Évolution du CA tout compris » sur la copie |
| 2.5 : titre du rapport d'activité copie | suspecté | faux positif : le titre affiché est celui du menu (« Rapport activité tout compris »), ouvert par son libellé dans le test | test des paires (ouverture par libellé) | aucune |
| 3.1 : écran introuvable = sans | conforme | confirmé | — | aucune |
| 3.2 : `getBalancesalecahs()` sans garde dans le PDF de balance | confirmé, faible | le bouton est dans l'écran ; sans écran, pas de clic possible. Aucune fuite en « tout compris » | aucun cas reproductible | aucune |
| 4.1, 4.2, 4.4 : migration | conforme | confirmé | relecture en base après déploiement : 5 copies, droit et statut repris | aucune |
| 4.3 : une base ayant déjà reçu l'ancienne V8.9.0 | suspecté, élevé | **confirmé, et plus grave** : V8.9.0 est aussi prise par la branche PRES-/rapports-caisses-serveur-7bd7da (« rapports caisses », déjà appliquée sur laborex_v1_db et providence). Les deux fichiers ensemble : Payara refuse de démarrer (« Found more than one migration with version 8.9.0 », vu sur domain11) | déploiement sur domain11 | **migration renommée V8.9.2** (accord de la session principale ; 8.9.1 laissée vide). Historique de capitale remis en ordre (8.9.0 « menus » retirée, la 8.9.2 a recréé les 5 menus). laborex_v1_db et providence non touchées |
| 5.1 A : PDF de servlet en 404 : le test acceptait `sansCoches=true` comme `false` | confirmé, élevé | confirmé | test durci : sens attendu exigé ; un passage avec des contrôles non vérifiés s'affiche « INCOMPLET », code de sortie 3 | **corrigé (test)** |
| 5.1 B : Z, `sansCoches` cherché en texte | confirmé, moyenne | confirmé | test durci : propriété décodée du JSON envoyé | **corrigé (test)** |
| 5.1 C : titres d'origine contrôlés seulement par absence | confirmé, moyenne | confirmé | test durci : titre d'origine exact = titre de la copie sans « tout compris » | **corrigé (test)** |
| 5.1 D : couverture (Excel, analyse, panier, évolution, ancien PDF) | confirmé, moyenne | confirmé ; ces chemins transmettent le paramètre (relu, point 1.2) | `test-editions-annexes-tout-compris-1912.js` | couvert le 20/12 (chaque édition annexe, les deux écrans ouverts ensemble) |
| 5.1 E / 6.6 : pas de contrôle fixe des 180 455 168 | confirmé / suspecté | confirmé | contrôle ajouté (capitale, novembre) : **vert**, brut 180 455 168, net 180 455 168 | **corrigé (test)** |
| 5.2 à 5.5 : tests remis sur les écrans d'origine | conforme | confirmé | 12/12, 28/29 (écart préexistant), 18/18, 15/15 | aucune |
| 6.1, 6.2 : tableau de bord d'origine, nombre de clients et C.A net différents d'avant le 18/12 | confirmé | **correction voulue, pas une régression** : défaut prouvé avant la branche (test hors CA 1812 : 9/12 sur l'ancien code ; novembre : C.A net -1 301 250, 158 ventes non comptées, hors CA retiré deux fois). Le tableau d'origine est désormais égal à la balance d'origine | test-hors-ca-rapprochement-1812 : 12/12 | à signaler : les chiffres du tableau de bord d'origine changent (corrigés) |
| 6.3 : TVA, HT et marge de la balance d'origine | confirmé | **correction voulue** (point A2 du premier tour, prouvée : 7 110 111 au lieu de 6 739 399). Le TTC ne change pas | cohérence unitaire (rouge avant) et test des paires | à signaler |
| 6.4 : remises des lignes hors CA déduites du net | suspecté | préexistant (A1, A4 et A5 du premier tour) ; aucune remise sur une ligne cochée sur capitale de juin à décembre | non prouvable | suite à donner si un cas apparaît |

Ligne « VENTES HORS CHIFFRE D'AFFAIRES » du Z : décision reçue (« un 2e ticket z qui les aura ») : elle reste absente du Z
d'origine ; le Z « tout compris » compte les produits cochés dans ses montants (test des paires, mois et deux jours).
