## Relecture du différentiel `lot12`

1. **`SalesServiceImpl.java:4002` — Critique — Introduit.** La clôture vérifie le type de caution sans verrouiller celle-ci. Une vente peut lire une caution déductible, puis un autre poste la rendre informative avant le débit à la ligne 8282. La vente consomme alors une caution devenue informative. Le verrou de `changerType` seul ne garantit pas l'exclusion mutuelle.

2. **`SalesServiceImpl.java:4009` — Élevée — Introduit sur un mécanisme préexistant.** Le refus de clôture retourne directement une erreur sans appeler `annulerClotureIncomplete()`. Or les champs persistants `strRAPPELPAR` et `dtRAPPELLE` ont déjà été effacés aux lignes 3905–3906. Une vente rappelée puis refusée peut donc perdre son verrou de rappel. La garantie « sans écriture » n'est pas respectée.

3. **`SalesServiceImpl.java:4016` — Élevée — Introduit.** Le changement inverse n'est pas contrôlé. Une vente calculée avec une caution informative conserve `caution_id = NULL`. Si la caution devient déductible avant la clôture, la vente passe dans le circuit ordinaire, augmente l'encours et ne consomme pas la caution. Aucun recalcul n'est exigé.

4. **`CautionTiersPayantServiceImpl.java:81` — Élevée — Introduit.** Le contrôle du type avant versement repose sur une lecture sans verrou. Un changement de type concurrent entre cette lecture et `createMvt` permet d'enregistrer un versement dont le type demandé ne correspond plus à celui de la caution.

5. **`CautionTiersPayantServiceImpl.java:280` — Élevée — Préexistant.** Deux ventes distinctes peuvent lire simultanément un solde de 10 000 F et chacune consommer 8 000 F. Le verrou de clôture porte sur chaque vente séparément. Sans verrou commun sur la caution ni champ `@Version`, les deux clôtures peuvent réussir avec une mise à jour perdue.

6. **`RecapTva.js:157` et `StatistiqueTvaRessource.java:166` — Moyenne — Introduit.** Le récapitulatif reste en mémoire après son premier chargement, tandis que l'impression recalcule toute l'année. Si une vente ou un bon est enregistré entre-temps, le PDF peut présenter des montants différents de ceux affichés, même après avoir quitté puis rouvert l'onglet.

7. **`test-caution-type-2412.js:226` — Moyenne — Introduit.** Le scénario G affirme qu'aucune écriture n'a eu lieu, mais contrôle uniquement le statut, le stock et la caution. Il laisse passer la perte du verrou de rappel décrite au point 2. Il ne couvre pas non plus le changement inverse ni les opérations concurrentes.

**Autres contrôles :** rien de supplémentaire identifié sur la migration des cautions existantes, le champ mobile absent, le filtrage liste/total/PDF ou les formules d'agrégation annuelle de TVA.

**Avis :** corriger en priorité les points 1 à 4 avant validation.

Relecture statique uniquement, conformément aux consignes. Aucun fichier modifié, aucune connexion à une base, aucun test exécuté.

---
# Reconfirmation (25/12)

| Point | Reconfirmé | Preuve (test-caution-type-2412.js, test-recap-tva-2412.js) | Suite |
|---|---|---|---|
| 1. Clôture sans verrou sur la caution | Oui, même cause que 5 | code relu ; couvert par J | verrou à la clôture |
| 2. Marque de rappel effacée par le refus | Oui | G échoue avant | annulation de la clôture |
| 3. Sens inverse non contrôlé | Non : la vente reste facturable et compte dans l'encours, comme une vente calculée avant la première caution | G « sens inverse » vert | aucune |
| 4. Versement sans verrou | Oui, antérieur : versement encaissé mais perdu | J échoue avant | verrou au versement et à l'ajustement |
| 5. Deux ventes simultanées | Oui, antérieur : une vente non prise sur la caution | J échoue avant | verrou à la clôture |
| 6. Écran différent du PDF | Oui | C « donnée changée » échoue avant | l'impression rend ses chiffres à l'écran ; bouton « Actualiser » |
| 7. Test G incomplet | Oui | contrôles ajoutés | G, J, K |

Trouvé en plus (K) : une annulation simultanée à une vente était perdue sur la caution ; même verrou. La suppression
prend aussi ce verrou, par cohérence, sans test de simultanéité propre.
