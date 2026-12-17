## Contre-vérification — deuxième tour

Branche `PRES-/gels-serveur-sanwi-1612`, HEAD `27b4a3283` confirmé. Travail effectué en lecture seule, sans consultation des journaux de production.

1. **À corriger — `ESSAI_GELS_SERVEUR_SANWI_2026-12-16.md:217-224` — Conclusion trop affirmative sur les 19 s.**  
   Le rapport affirme que les blocages ne viennent « ni d'une charge ni de Prestige » et attribue leur durée à la résolution inverse MariaDB. La concordance temporelle des trois incidents constitue un indice sérieux, mais ne démontre pas à elle seule cette causalité. Le remède est correctement présenté comme non appliqué, lignes 225-229.  
   **Formulation proposée** — « Les observations désignent la résolution inverse effectuée par MariaDB comme hypothèse principale des blocages de 19 s. Cette attribution reste à confirmer par une mesure directe ou un essai contrôlé. »

2. **À corriger — `ESSAI_GELS_SERVEUR_SANWI_2026-12-16.md:178-179` — Chiffres Firefox inexacts.**  
   La valeur de 95 % correspond uniquement au témoin du passage 1. Avec le comptable, elle descend à 87 %. La plage annoncée de 42 à 56 % ailleurs oublie les **68 % du témoin du passage 5**.  
   **Preuve** — Moyennes Firefox de l'analyse, en pourcentage d'un cœur.

   | Passage | Témoin | Comptable |
   |---|---:|---:|
   | p1 ancien | 95 | 87 |
   | p2 Sanwi | 53 | 50 |
   | p3 Sanwi | 56 | 52 |
   | p4 ancien | 56 | 55 |
   | p5 ancien | 68 | 54 |
   | p6 Sanwi | 42 | 46 |

3. **À corriger — `ESSAI_GELS_SERVEUR_SANWI_2026-12-16.md:37-41` — Portée des chiffres du comptable.**  
   La plage de 198 184 à 198 187 ventes ne couvre pas la série 4. Les six JSON donnent **198 193 à 198 196** lors de la première consultation annuelle, et jusqu'à **198 245** en cours de passage. Préciser que ces chiffres du § 2 concernent les séries antérieures ou actualiser la plage.

4. **Remarque — `ESSAI_GELS_SERVEUR_SANWI_2026-12-16.md:167-172` — Tableau de la série 4 intégralement conforme.**  
   Toutes les cellules numériques concordent avec l'analyse rejouée.

   | Version / phase | Passages | Min | Ventes | Gels | Arrêts ≥ 250 ms/h | Frappes > 1 s | D9 frappe / ajout / net (ms) |
   |---|---:|---:|---:|---:|---:|---:|---|
   | Ancienne témoin | 3 | 12,0 | 57 | 0 | 45,0 | 0 | 22 / 382 / 147 |
   | Ancienne comptable | 3 | 30,1 | 140 | 0 | 85,7 | 0 | 22 / 382 / 150 |
   | Sanwi témoin | 3 | 12,0 | 60 | 0 | 0,0 | 0 | 5 / 377 / 139 |
   | Sanwi comptable | 3 | 30,2 | 150 | 0 | 0,0 | 0 | 5 / 381 / 138 |

   Les douze résultats individuels de gels sont également nuls. L'arrondi à 86 arrêts par heure du § 2, ligne 26, est correct.

5. **Remarque — `ESSAI_GELS_SERVEUR_SANWI_2026-12-16.md:160-177,180` — Autres chiffres de la série 4 confirmés.**  
   L'analyse et les fichiers de mesure de la série 4 confirment les éléments suivants.

   | Affirmation | Preuve |
   |---|---|
   | 15:06 à 17:36 | Journal, lignes 7 et 37 |
   | Ordre ancienne / Sanwi / Sanwi / ancienne / ancienne / Sanwi | Six passages conformes |
   | Poste sous 15 % au départ | 13, 9, 8, 6, 11 et 7 % |
   | 10 contrôles réussis sur 10 | Six fois 10 PASS, 0 FAIL, bilan des paramètres compris |
   | Ajout D9 ancienne | 361 à 606 ms |
   | Ajout D9 Sanwi | 362 à 389 ms |
   | 7 balances annuelles par passage | 42 au total |
   | Médianes des balances ancienne | 14,279 à 14,419 s |
   | Médianes des balances Sanwi | 13,864 à 13,981 s |
   | Recherches réserve | 71 ou 72, soit 213 ou 216 appels |
   | Antivirus au passage 4 | 225 %, soit 2,25 cœurs |

   Les quatre minutes de témoin correspondent bien aux cinq minutes prévues moins la première minute écartée.

6. **À corriger — `lancer-passages.sh:104-112,120-125` et `analyse-gels-serveur.js:83-95` — Reprise corrigée, mais protection encore incomplète.**  
   Le lanceur exige désormais un code retour nul, au moins un PASS et aucun FAIL avant de créer `.fini`. Un JSON sans marqueur est mis de côté à la reprise. **La correction de reprise est cohérente.**  
   Deux insuffisances subsistent :
   - L'analyse accepte encore tout JSON nommé `pN-*.json`, même sans `.fini`. Un passage brutalement interrompu peut donc être comptabilisé si l'analyse précède la reprise.
   - La boucle principale ignore le code retour du passage et annonce systématiquement « tous les passages faits », même après un échec.

   Les six passages de la série 4 possèdent bien leur marqueur `.fini`.

7. **À corriger — `test-lanceur.sh:9-13` — Échec de création du répertoire temporaire non contrôlé.**  
   Le rejeu demandé produit cinq échecs après `mktemp: Permission denied`. La variable `T` reste vide et le script tente ensuite des écritures à la racine. Ajouter `T="$(mktemp -d)" || exit 1`.  
   **Preuve** — Les deux scripts passent `bash -n`, mais le test fonctionnel demeure non validé dans cet environnement en lecture seule.

8. **Remarque — `garde-essai.js:8-18` et `test-garde-essai.js:27-45` — Garde validée sur les cas prévus.**  
   **Preuve** — Rejeu Node réussi, **7 PASS, 0 FAIL, OK**. Les scénarios d'envoi actif, d'impression directe et de paramètre d'impression absent arrêtent bien l'essai avant toute vente. La garde ne vérifie toutefois pas explicitement la présence des sept paramètres d'envoi.

9. **À corriger — `essai-gels-serveur-1612.js:108` — Mot de passe d'essai en clair.**  
   Aucun nom de personne ni adresse réseau distante identifié dans les fichiers propres à la branche examinés. Les URL relevées utilisent `localhost`. En revanche, le mot de passe du compte d'essai reste inscrit en clair, comme déjà signalé dans `RETOUR_CODEX.md:365`. Il préexiste à l'intervalle demandé. La condition absolue « aucun secret » ne peut donc pas être certifiée sur l'ensemble de la branche.

10. **Remarque — `analyse-gels-serveur.js:140` — Rejeu de l'analyse.**  
    La commande demandée a produit tous les tableaux exploités ci-dessus, puis échoué avec `EPERM` lors de l'écriture finale de `synthese.json`, interdite par le mode lecture seule. Les résultats affichés ont pu être intégralement confrontés au rapport.

**Verdict — Les résultats centraux de la série 4 sont confirmés.** Les corrections prioritaires concernent la prudence du diagnostic MariaDB, l'exclusion des passages interrompus dès l'analyse et les deux imprécisions chiffrées du rapport. Le test fonctionnel Bash reste à confirmer dans un environnement autorisant les fichiers temporaires.
---

## Reconfirmation par Claude Code (17/12)

| Point | Avis de Codex | Reconfirmation | Test | Suite donnée |
|---|---|---|---|---|
| 1 | Conclusion des 19 s trop affirmative | Exact : concordance horaire, pas de mesure directe | — (texte) | Rapport : « hypothèse principale, à confirmer par une mesure directe ou par l'essai du remède » |
| 2 | Chiffres Firefox inexacts | Exact (95 / 87 au passage 1 ; 68 au témoin du passage 5) | Analyse rejouée | Rapport corrigé |
| 3 | Plage des ventes du comptable hors série 4 | Exact (198 193 à 198 196 au départ, jusqu'à 198 245) | Lecture des 6 json | Rapport corrigé |
| 4, 5, 8, 10 | Chiffres de la série 4 et garde confirmés | Rien à faire | — | — |
| 6 | Analyse compte un json sans `.fini` ; la série s'annonce finie après un passage incomplet | Confirmé à la lecture (`analyse-gels-serveur.js`, boucle de `lancer-passages.sh`) | `test-lanceur.sh` : 3 nouveaux cas, **3 FAIL** sur l'ancien code, 8/8 PASS après | Analyse : ne retient que les passages marqués finis (dossiers sans marqueur lus comme avant) ; série : « serie inachevee » et code 1 |
| 7 | `mktemp` non contrôlé dans `test-lanceur.sh` | Échec propre à l'environnement en lecture seule de Codex ; garde utile et sans risque | Test vert ici | Arrêt si le dossier temporaire n'est pas créé |
| 9 | Mot de passe du compte d'essai en clair | Déjà reconfirmé au premier tour : convention existante du compte d'essai local (`commun-gels.js`), pas un secret de production | — | Inchangé |

Séries 1 à 4 réanalysées après la correction : mêmes tableaux, aucun passage écarté.
