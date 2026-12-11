# Leana : AERIUS CP BT30, réserve à 15 sans aucun mouvement (11/12/2026)

Base `leana` (copie locale, domain2, port 9080). Lecture seule : rien n'a été modifié.

## Question

Fiche de l'article AERIUS CP BT30 (CIP 3565607) : rayon 14, réserve 15. D'où sortent les 15 ? Le suivi mouvement
article complet n'en dit rien du 01/06/2026 à aujourd'hui.

## Réponse

Les 15 viennent de la **clôture d'un inventaire de réserve**, le **22/11/2026 à 13 h 41 min 17 s** :
« Inventaire reserve-TOUS 22112026-062426762 ». Sur la ligne de l'article : stock de réserve avant 0, quantité
comptée 15. La réserve de l'article porte exactement cette date de modification et n'a plus bougé depuis.

Le suivi ne le montre pas parce que **la clôture d'un inventaire de réserve n'écrit aucun mouvement** : elle remplace
seulement la quantité de réserve.

## Les faits

| Date | Événement | Rayon | Réserve |
|---|---|---|---|
| 11/08 | Entrée en stock de 3 | 3 | – |
| 05/09, 11/09, 05/10 | 3 ventes | 0 | – |
| 16/10 | Entrée en stock de 20 | 20 | – |
| 21/10 au 07/11 | 4 ventes | 16 | – |
| 16/11 | Inventaire de rayon « TABLEAU A -D » : compté **1** pour 16 attendus ; inventaire **jamais clôturé** | 16 | – |
| 21/11 15 h 58 | Création du stock de réserve de l'article, à 0 | 16 | 0 |
| 22/11 13 h 41 | Clôture de l'inventaire de réserve : compté **15** | 16 | **15** |
| 29/11, 09/12 | 2 ventes | 14 | 15 |

- Entrées : 23. Ventes : 9. Il ne peut donc exister que **14 boîtes** en tout.
- La fiche en annonce 14 + 15 = **29**.
- Aucun mouvement de réserve (rangement, réassort, ajustement), aucune mise à jour rapide de réserve, aucune ligne
  d'inventaire dans l'historique pour cet article.

## Lecture

Le 16/11, le comptage du rayon trouvait 1 boîte ; le 22/11, celui de la réserve en trouvait 15 : 1 + 15 = 16, le stock
réel du moment. Les 15 boîtes étaient donc physiquement en réserve, mais le logiciel les portait toutes au rayon.

La clôture de l'inventaire de réserve a mis la réserve à 15 **sans rien retirer au rayon**, et l'inventaire du rayon
(compté 1) n'a jamais été clôturé. Les 15 boîtes sont depuis comptées deux fois. Ce point est une déduction des
chiffres : je n'ai pas de comptage physique d'aujourd'hui.

## Pourquoi rien dans le suivi (code)

- `CommandeServiceImpl` (clôture d'inventaire), branche « réserve » : une seule étape, `ClotureInventaireSql
  .STOCK_PAR_TYPE` avec le type 2, soit `UPDATE t_type_stock_famille SET int_NUMBER = <quantité comptée>`.
- La branche d'un inventaire normal écrit en plus l'historique (`HMvtProduit`, type INVENTAIRE), les mouvements et
  les instantanés. La branche réserve n'écrit ni `HMvtProduit` ni `t_mouvement_reserve`.
- Le suivi mouvement article complet lit `HMvtProduit` pour les mouvements généraux et `t_mouvement_reserve` pour les
  mouvements internes : un inventaire de réserve n'apparaît donc dans aucune des deux parties.

## Ampleur sur leana

| Inventaire de réserve clôturé | Lignes | Lignes modifiées | Unités ajoutées (net) |
|---|---|---|---|
| inventaire reserve 101825 | 306 | 223 | −883 |
| inventaire reserve 214839 | 302 | 45 | +427 |
| INVENTAIRE RESERVE 21102026232250 | 345 | 207 | +3 090 |
| Inventaire reserve-TOUS 21112026-133901804 | 349 | 174 | −131 |
| Inventaire reserve-TOUS 22112026-062426762 | 546 | 244 | +3 721 |
| Inventaire reserve-TOUS 22112026-135448135 | 626 | 40 | +82 |

Aucune de ces modifications n'a laissé de mouvement. Pour l'inventaire du 22/11 à 13 h 41 : 221 hausses et 23 baisses.
Parmi les hausses, 157 articles (1 686 unités) n'ont eu depuis ni inventaire ou ajustement du rayon (depuis le 16/11),
ni mouvement de réserve : ce sont les candidats au même double comptage que l'AERIUS. C'est un ordre de grandeur, pas
une liste vérifiée article par article.

Aujourd'hui, 470 articles ont une réserve non nulle : 6 161 unités au rayon, 11 771 en réserve.

## Suites possibles (rien n'est fait)

1. **Données de leana** : pour l'AERIUS, le rayon devrait être ramené à ce qui s'y trouve vraiment (le total réel
   attendu est 14). À décider par l'officine après comptage ; les 157 articles candidats sont à contrôler de la même
   façon.
2. **Code** : la clôture d'un inventaire de réserve devrait écrire un mouvement de réserve (type ajustement, avant /
   après) pour que le suivi complet le montre, et dire clairement à l'écran qu'elle ne touche pas au rayon.
