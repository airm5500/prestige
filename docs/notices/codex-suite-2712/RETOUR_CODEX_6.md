## Relecture 6 — trois anomalies relevées

| Gravité | Statut | Fichier et ligne | Scénario concret |
|---|---|---|---|
| Moyenne | Prouvé | `VenteDTO.java:1316-1324` et `EditionsService.java:419` | Un client assuré sans téléphone, avec une adresse postale renseignée, voit cette adresse imprimée après « Tél. ». Le numéro enregistré sur la vente est alors ignoré. |
| Moyenne | Suspecté | `rp_liste_avoirs_2.jrxml:43` | Un nom et prénom longs, suivis du téléphone, peuvent dépasser les 519 points disponibles. Le champ de hauteur fixe 14 ne s’étire pas. Le numéro risque d’être coupé. |
| Faible | Prouvé par lecture du code | `VenteDTO.java:1315` et `EditionsService.java:417` | Une fiche client dont le prénom ou le nom est nul produit la chaîne littérale « null » sur la nouvelle ligne client du rapport. `normalizeSpace` ne la supprime pas. |

## Autres vérifications

Aucun autre défaut introduit identifié concernant la lecture du code mobile avant les 50 ms, sa transmission au détail de vente ou les autres appelants de `buildAvoirs` et `listeVentesReport`.

Aucun secret ajouté ni nouvelle journalisation de données nominatives détectés.

Les bordereaux, DCI, `choisirTva` et `ConstatsLivraison.ouvrir` ne sont pas modifiés dans le diff demandé.

**Lecture seule respectée.** Analyse statique de `f78405112..HEAD`, sans modification, exécution des tests ni rendu JasperReports.