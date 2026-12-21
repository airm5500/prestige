# Annulation d'un prélèvement « Menu personnel » : défaut prouvé (20/12)

Test : `src/test/e2e/balance/test-annulation-prelevement-2012.js`, joué par l'écran sur capitale (domain11), le 15/12, un jour passé sans prélèvement.
- Prélèvement : cible 1 458 065 F, 454 ventes touchées sur 1 093, dont 13 ventes avec des produits hors CA.
- Annulation : bouton « Annuler » de la grille ; la ligne `flag` est bien retirée.
- La base a été remise exactement à l'état du début (contrôle vert).

## Ce qui ne revient pas après l'annulation
| Colonne | Ventes sans hors CA | Ventes avec hors CA |
|---|---|---|
| `t_preenregistrement.int_ACCOUNT` | 0 écart | **13 / 13 faux** : mis au prix total |
| `t_preenregistrement.int_PRICE_OTHER` | 0 écart | **13 / 13 faux** |
| `mvttransaction.montantAcc` | **441 faux** : mis à 0 | **9 faux** : mis à 0 |
| flag, flag_id, flaged_amount | 0 écart | 0 écart |

Exemples :
- vente à 57 865 F : `int_ACCOUNT` passe de 43 365 F à 57 865 F, soit 14 500 F de hors CA comptés dans le CA ;
- vente à 6 500 F : `int_ACCOUNT` passe de 0 F à 6 500 F (vente entièrement hors CA) ;
- mouvement : `montantAcc` passe de 2 095 F à 0 F.

Cause, dans `FlagService.upadte` : `int_ACCOUNT = int_PRICE`, et `montantAcc = 0` sans condition.

## Effet
- `montantAcc = 0` : tout état qui lit `montantAcc` est faux pour chaque vente annulée, même sans hors CA. C'est le cas du montant hors CA de la caisse et de la balance « para ».
- Ventes avec hors CA : les produits hors CA sont comptés à tort dans le chiffre d'affaires.

## Options
1. **Recalculer à l'annulation (recommandé)** :
   - `int_ACCOUNT` et `int_PRICE_OTHER` = somme des `int_PRICE` des lignes `bool_ACCOUNT` de la vente ;
   - `montantAcc` = cette même valeur.

   Cette règle a été vérifiée sur clementine : 11 326 / 11 326 ventes comptant espèces positives sont conformes depuis le 01/11 (les 30 exceptions sont toutes des annulations négatives). La correction est petite, ne crée pas de nouvelle table et permet aussi de réparer les annulations passées.
2. Garder les valeurs d'origine au moment du prélèvement, dans des colonnes ou une table à part (migration Flyway), et les remettre telles quelles à l'annulation. C'est plus sûr pour les cas atypiques, mais plus lourd, et ne répare pas les annulations déjà faites.
3. Ne rien changer : les états restent faux après chaque annulation.

Pour les annulations déjà faites en base (plaque et leana ont de vrais prélèvements), un script de reprise basé sur l'option 1 peut être écrit séparément.

## Décision et correction (21/12)
Option 1 retenue. `FlagService.upadte` remet `int_ACCOUNT`, `int_PRICE_OTHER` et `montantAcc` à la somme des lignes `bool_ACCOUNT` de la vente (`montantCompteDansCa`).
- Règle vérifiée sur 28 258 ventes non prélevées de capitale depuis le 01/11 : 0 exception.
- Test de cohérence `FlagAnnulationCoherenceTest` : 5 000 cas tirés au hasard, graine 21122026, vert.
- Test d'écran rejoué sur capitale (domain9, WAR corrigé), le 15/12, 454 ventes touchées dont 13 hors CA : 11 / 11 (8 / 11 avant), aucun écart, base remise à l'identique.
- Le test s'arrête désormais sans rien toucher si aucun jour ne convient (cas de clementine, qui n'a aucune vente hors CA).

## Contre-vérification Codex et reconfirmation (21/12)

| Point de Codex | Reconfirmation | Suite |
|---|---|---|
| `int_PRICE_OTHER` suit `KEY_TAKE_INTO_ACCOUNT` à la clôture (`SalesServiceImpl` l. 4617-4634) | Juste. Paramètre à 0 sur plaque et leana. | `prixAutreApresAnnulation` : test d'abord en échec, puis vert |
| Vente sans aucune ligne de détail | Juste | On garde le prix total, comme avant |
| Écart famille / ligne `bool_ACCOUNT` | 0 cas sur 113 691 ventes de capitale depuis le 01/06 | Faux positif dans les faits |
| Ventes négatives, assurance, remises | Exclues par la sélection du prélèvement (`CaisseServiceImpl` l. 1760) | Hors périmètre |
| Test d'écran : flag annulé non identifié, clés non comparées, nettoyage par date, `JOUR_ANNUL` sur un jour déjà prélevé | Juste | Corrigé : identité du flag, mêmes clés, nettoyage par id, refus d'un jour déjà prélevé, arrêt si des mouvements sont prélevés hors du jour |
| Conserver les valeurs d'origine | Option 2, non retenue | — |

- Test d'écran rejoué sur capitale avec le WAR corrigé : **13 / 13**.
- Constat sur plaque : 63 ventes, du 04/11 au 04/12, ont gardé `montantAcc = 0` après une annulation, soit 884 485 F manquants. Une reprise séparée est à décider.
