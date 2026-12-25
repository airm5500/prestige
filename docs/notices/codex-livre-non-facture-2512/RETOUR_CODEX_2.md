# Deuxième relecture — Livré non facturé

**Avis défavorable à la fusion en l’état.** Les corrections apportent des protections importantes, mais plusieurs scénarios restent susceptibles de fausser les achats, la valorisation du stock ou les avoirs fournisseurs.

Branche examinée `PRES-/livre-non-facture-2512`, commit `04fe99eef`, comparée à `origin/integration/recette-2026-10-29` et à la première relecture `30668dc96`.

Conformément aux consignes, cette relecture est exclusivement statique. Aucune écriture, aucun accès à une base, aucun test lancé. Les anomalies ci-dessous sont donc **suspectées par lecture du code**, au sens de `CLAUDE.md`.

## 1. État des 17 points précédents

| Réf. | Verdict | Constat et emplacement |
|---|---|---|
| C1 | 🟠 Partiel | Le cumul des boîtes déjà revalorisées corrige le scénario initial. Il reste limité à une seule déclaration, indépendamment des autres livraisons du même produit. `LivreNonFactureService.java:501-509`, `LivreNonFacture.java:87-88` |
| C2 | 🟠 Partiel | Le PMP antérieur est conservé et restauré lorsque le PMP courant correspond au PMP enregistré après facturation. Les annulations dans un autre ordre restent incorrectes. `LivreNonFactureService.java:551-563,590-605` |
| C3 | 🟠 Partiel | Contrôle ajouté à la saisie et à la validation du retour classique. L’annulation ultérieure d’une facture peut cependant rendre injustifié un retour déjà validé. `RetourFournisseurServiceImpl.java:252-262`, `RetourEtats.java:165-173`, `LivreNonFactureService.java:577-605` |
| C4 | 🟢 Corrigé | Le serveur exige le reste affiché lors de la demande. Une répétition immédiate de la même reprise est refusée. `LivreNonFactureService.java:742-756`, `LivreNonFacture.js:285-288` |
| E1 | 🟢 Corrigé | La ligne est recalculée d’après toutes les factures actives, conformément à la règle du prix unique. `LivreNonFactureService.java:533-544` |
| E2 | 🟢 Corrigé | Le PAT initial et le taux de marque sont mémorisés séparément. `LivreNonFactureService.java:511-518,565-568` |
| E3 | 🟢 Corrigé | La restauration du prix grossiste dépend désormais d’une modification effectivement effectuée. `LivreNonFactureService.java:521-524,569-570` |
| E4 | 🟢 Corrigé | La reprise exige également `P_VALIDER_RETOUR_FRS`. `LivreNonFactureRessource.java:32,102-108` |
| E5 | 🟠 Partiel | Verrouillage initial des déclarations, BL, détails, commandes et grossistes. Les cumuls et la recherche du numéro demeurent des lectures ordinaires. `LivreNonFactureService.java:433-436,717-746` |
| E6 | 🟢 Corrigé | Les quantités facturées sont considérées reçues en priorité et les UG sont exclues. `LivreNonFactureService.java:183-189`, `CommandeServiceImpl.java:416-420,585-588` |
| E7 | 🟢 Corrigé | L’annulation complète et la régularisation verrouillent désormais le BL. Le contrôle des opérations actives utilise une lecture verrouillée. `LivreNonFactureService.java:199-213,717-722` |
| E8 | ⚪ Non corrigé — écarté | Marges historiques calculées avec le PAF courant. Défaut préexistant. `PilotageSql.java:77,128` |
| E9 | 🟠 Partiel | Les régularisations sont intégrées aux achats par produit, mais leur mois reste celui de `dt_UPDATED`. `PilotageSql.java:149-150,219,227-239` |
| E10 | ⚪ Non corrigé — écarté | Ancienne JSP hors circuit selon votre précision. Le chemin REST tient compte des exclusions. `ws_transaction.jsp:95-99`, `OrderServiceImpl.java:1028-1049` |
| P1 | 🟠 Partiel | Les déclarations sont supprimées, mais sans contrôle du statut du BL ni des opérations associées. `OrderServiceImpl.java:2377-2394`, `LivreNonFactureService.java:217-218` |
| P2 | ⚪ Non corrigé — écarté | Ancienne clôture JSP hors circuit selon votre précision. `ws_transaction.jsp:129-135`, `CommandeServiceImpl.java:585-588` |
| P3 | ⚪ Non corrigé — écarté | La soustraction du retour complet peut toujours rendre le stock négatif. Défaut préexistant. `MvtProduitServiceImpl.java:2197-2207` |

**Bilan des 13 points retenus : 7 corrigés et 6 partiels.**

## 2. Nouveaux défauts et défauts résiduels graves

### 🔴 N1 — Le mois des achats reste incorrect

**Gravité critique — correction E9 incomplète.**

- `PilotageSql.java:149-150,195-202,219,227-239`
- `LivreNonFactureService.java:440-449`
- `PilotageService.java:559`

Scénario

- Livraison le 20 décembre.
- Facture datée du 31 décembre.
- Saisie de cette facture le 3 janvier.
- Montant HT de 100 000.

La pièce de régularisation reçoit bien le 31 décembre dans `dt_DATE_LIVRAISON`, tandis que `dt_UPDATED` reçoit le 3 janvier.

La nouvelle requête conserve :

```java
DATE_FORMAT(b.dt_UPDATED, '%Y-%m')
```

Les bornes de sélection utilisent également `dt_UPDATED`.

| Période | Attendu | Pilotage actuel |
|---|---:|---:|
| Décembre | 100 000 | 0 |
| Janvier | 0 | 100 000 |

Le problème concerne aussi les achats calculés sur les en-têtes.

**La décision explicite du pharmacien n’est donc pas respectée dans le pilotage.** Il faut corriger simultanément le regroupement et les bornes de sélection des régularisations.

### 🔴 N2 — Deux annulations successives peuvent laisser un PMP incorrect

**Gravité critique — défaut du nouveau mécanisme de restauration.**

- `LivreNonFactureService.java:505-509,551-563,590-605`
- `LivreNonFacture.java:97-102`

Scénario avec deux boîtes en stock, PMP initial de 100, deux factures successives portant chacune sur une boîte à 101.

Lecture des formules et des arrondis :

| Opération | PMP résultant |
|---|---:|
| Initial | 100 |
| Facture A | 101 |
| Facture B | 102 |
| Annulation A | 102 |
| Annulation B | 101 |
| Attendu après les deux annulations | **100** |

Lors de l’annulation A, le PMP courant diffère du PMP mémorisé après A. Le calcul inverse donne 101,5, arrondi à 102.

Lors de l’annulation B, la restauration directe remet 101.

Toutes les factures sont annulées, mais la valeur initiale n’est pas retrouvée.

Le même mécanisme peut également restaurer les prix de la fiche alors qu’une autre facture du produit reste active.

### 🔴 N3 — Annulation possible après un retour fournisseur avec avoir

**Gravité critique — interaction entre les nouvelles protections.**

- `LivreNonFactureService.java:237-249,577-605`
- `RetourFournisseurServiceImpl.java:252-262,537-557`
- `RetourEtats.java:165-173`

Scénario

1. Une boîte entièrement non facturée est reçue.
2. Elle est régularisée à 1 000.
3. Un retour fournisseur classique est validé pour cette boîte.
4. Un avoir de 1 000 peut être enregistré.
5. L’utilisateur annule la facture de régularisation.

L’annulation vérifie le règlement de la facture, mais ne recherche pas les retours ordinaires déjà engagés sur les lignes concernées.

La boîte redevient alors à régulariser malgré sa sortie du stock et l’existence éventuelle d’un avoir.

**Conséquence possible : avoir sans facture correspondante et quantité fictive restant à régulariser.**

Il faut vérifier les engagements des retours avant de réduire la quantité facturée par une annulation.

### 🔴 N4 — Suppression physique d’une facture de régularisation

**Gravité critique — protection P1 incomplète.**

- `CommandeRessource.java:751-755`
- `OrderServiceImpl.java:2377-2394`
- `LivreNonFactureService.java:193-195,217-218`
- `V9.0.8__livre_non_facture.sql:25-49`

Scénario

Une facture de régularisation est créée, puis son identifiant est transmis à l’API de suppression d’un BL.

La méthode :

- ne contrôle pas que le BL est ouvert ;
- ne vérifie pas `estRegularisation` ;
- supprime les déclarations par `bl_id` ;
- supprime le BL ;
- remet la commande associée en cours.

Or la régularisation est référencée par `bl_facture_id` dans les opérations.

Les opérations peuvent donc rester actives avec une facture supprimée, sans annulation de la correction de stock. La commande d’origine peut également être rouverte.

L’absence de clé étrangère dans la migration ne fournit aucune protection supplémentaire.

### 🔴 N5 — Revalorisation excessive lorsque plusieurs BL concernent le même produit

**Gravité critique — variante résiduelle de C1.**

- `LivreNonFactureService.java:496-509`
- `LivreNonFacture.java:87-88`

Scénario

- BL A, cinq boîtes à 100.
- BL B, cinq boîtes du même produit à 100.
- Neuf boîtes vendues.
- Une seule boîte restante.
- Régularisation A à 120.
- Régularisation B à 120.

Le cumul est limité par :

```sql
WHERE ligne_id = ?1 AND annule_le IS NULL
```

Chaque déclaration dispose donc de son propre compteur de boîtes revalorisées.

| Étape | PMP |
|---|---:|
| Initial | 100 |
| Facture A | 120 |
| Facture B | 140 |

La seule boîte disponible peut être revalorisée deux fois.

Le plafonnement ajouté corrige les factures partielles d’une même déclaration, mais ne garantit pas le plafonnement global du produit.

## 3. Défauts de gravité élevée

### 🟠 N6 — Retour complet à montant réduit, mais détails toujours valorisés intégralement

**Incohérence introduite par la correction du retour complet.**

- `MvtProduitServiceImpl.java:2195-2215,2248,2254-2261`
- `RetourFournisseurServiceImpl.java:537-557,566-570`

Scénario

- Dix boîtes reçues à 1 000.
- Quatre non facturées.
- Annulation complète du BL.

Le nouveau calcul de l’en-tête donne correctement 6 000.

Cependant, le détail du retour conserve :

- quantité retournée de 10 ;
- PAF de 1 000 ;
- valorisation potentielle de 10 000.

La finalisation du retour recalcule le montant à partir des réponses fournisseurs multipliées par ce PAF.

La protection `estReprise` ne couvre pas ce retour complet, puisque celui-ci n’est pas une reprise dédiée enregistrée dans la table des opérations.

**Un avoir de 10 000 reste donc possible pour un achat de 6 000**, si les dix boîtes sont renseignées comme acceptées.

Ce constat est distinct du stock négatif préexistant P3.

### 🟠 N7 — La migration modifiée ne met pas à niveau une base ayant déjà reçu sa première version

- `V9.0.8__livre_non_facture.sql:25-49`
- `LivreNonFactureService.java:501-502,591-595,771-781`

La première version de la migration contenait notamment `ligne_corrigee` et `fiche_corrigee`.

La nouvelle version les remplace par sept colonnes, dont :

- `valorisees` ;
- `pmp_avant` ;
- `pmp_apres` ;
- `fiche_paf` ;
- `fiche_pat` ;
- `fiche_marque` ;
- `grossiste_corrige`.

Le script utilise toujours `CREATE TABLE IF NOT EXISTS`.

Sur une base ayant déjà reçu la première version, rejouer ce script ne crée aucune de ces colonnes. Les nouvelles requêtes échoueront alors. Une validation Flyway des empreintes peut également refuser la migration modifiée.

**Risque conditionnel** à l’existence d’une base ayant reçu la première version. Une installation neuve ne présente pas ce problème particulier.

### 🟠 N8 — Les unités gratuites peuvent être incluses dans les achats du pilotage

- `CommandeServiceImpl.java:416-420`
- `ReceptionEcart.java:35-36,73-79`
- `OrderServiceImpl.java:338`
- `LivreNonFactureService.java:184-188`
- `PilotageSql.java:230-237`

Scénario

- Dix boîtes commandées à 100.
- Deux UG supplémentaires.
- Quatre boîtes non facturées.
- Douze boîtes reçues.

Le calcul des déclarations exclut correctement les UG et conserve quatre boîtes à régulariser.

Le pilotage calcule néanmoins :

```sql
d.int_PAF * (d.int_QTE_RECUE - IFNULL(n.quantite_entree, 0))
```

| Calcul | Montant |
|---|---:|
| Achat initial attendu | 600 |
| Achat initial du pilotage | 800 |
| Régularisation ultérieure à 100 | 400 |
| Total du pilotage | **1 200** |
| Total facturé réel | **1 000** |

La valorisation des UG existait déjà dans cette requête. La correction E9 la conserve et produit une incohérence avec le nouveau calcul des quantités à régulariser.

### 🟠 N9 — Interblocage possible entre factures de grossistes différents

- `LivreNonFactureService.java:453-458,474-477,709-729`

Les déclarations sont triées par identifiant et les grossistes sont verrouillés dans un ordre déterminé. Les fiches produits sont ensuite verrouillées au fil des lignes.

Scénario concurrent :

| Transaction A | Transaction B |
|---|---|
| Grossiste A | Grossiste B |
| Verrouille produit X | Verrouille produit Y |
| Attend produit Y | Attend produit X |

Les identifiants des déclarations ne garantissent aucun ordre commun des identifiants produits.

Un interblocage reste donc possible avec deux factures de grossistes différents contenant les mêmes produits dans un ordre inverse.

Le risque analogue existe pour les stocks des reprises, verrouillés progressivement dans `LivreNonFactureService.java:630-644`.

Il s’agit d’un risque transactionnel à reproduire. Je ne conclus pas à un blocage permanent.

### 🟠 N10 — Une réponse perdue peut encore permettre la clôture du BL

- `bonlivraison/action/add.js:485-500,684-693,732-740`

La correction désactive correctement le bouton lorsque la réponse d’une déclaration est perdue et positionne `saisieNonFactureAdmise` à `false`.

Mais `onAddProductClick` réactive directement le bouton d’entrée en stock, ligne 686.

Le gestionnaire de clôture vérifie uniquement `nonFactureEnvois`, compteur déjà décrémenté lors de la réponse perdue.

Scénario

1. Déclaration enregistrée sur le serveur.
2. Réponse réseau perdue.
3. Bouton désactivé.
4. Ouverture de l’ajout d’un lot.
5. Bouton réactivé.
6. Clôture possible sans relecture du montant.

La protection doit également être appliquée au moment de la clôture, indépendamment de l’état visuel du bouton.

## 4. Points d’écran restant à traiter

| Gravité | Constat | Emplacement |
|---|---|---|
| Élevée | Le passage à 100 lignes par page ne garantit toujours pas la conservation des sélections et prix modifiés entre plusieurs pages. | `LivreNonFacture.js:25,89-93,227-228,275-276` |
| Moyenne | Le verrou d’envoi est libéré avant la fin du rechargement. La désélection après succès réduit le risque, mais le cas de réponse perdue demeure. | `LivreNonFacture.js:321-340` |
| Moyenne | Après perte de réponse à une déclaration, la saisie reste volontairement désactivée jusqu’à réouverture du BL. Le message explique la procédure, mais les autres actions peuvent remettre le bouton de clôture en service. | `bonlivraison/action/add.js:493-499,686` |

La sérialisation des déclarations successives est en revanche correctement engagée par `bonlivraison/action/add.js:231,485-489`.

## 5. Points contrôlés sans nouvelle anomalie établie

- **Reprise dédiée et stock disponible** — contrôle cumulé par produit avant validation, verrouillage du stock et annulation transactionnelle en cas de refus. `LivreNonFactureService.java:628-645,689-693`.
- **Droit de sortie** — contrôle supplémentaire du privilège de validation des retours.
- **Facturation fractionnée au même prix** — recalcul de la ligne d’origine après chaque opération.
- **Entrée partielle** — priorité donnée aux boîtes déjà facturées.
- **Retour ordinaire sans déclaration** — le nouveau contrôle autorise le retour lorsque la quantité en attente est nulle. `LivreNonFactureService.java:237-245`.
- **Annulation complète sans déclaration** — le nouveau calcul du montant conserve la quantité reçue lorsque la déclaration est absente.

Je n’ai pas identifié de nouvelle preuve de stock négatif dans la reprise dédiée, ni de régression systématique d’un retour ordinaire sans livré non facturé sur une base correctement migrée.

La compatibilité effective des collations, les interblocages et le comportement réel des écrans restent à vérifier en environnement d’exécution.

## 6. Avis sur la fusion

**🔴 Fusion déconseillée en l’état.**

Les priorités avant fusion sont, dans cet ordre :

1. Respecter le mois de la facture dans toutes les requêtes d’achats concernées.
2. Garantir la réversibilité du PMP et éviter les doubles revalorisations entre BL.
3. Empêcher l’annulation d’une facture incompatible avec les retours déjà engagés.
4. Interdire la suppression physique des BL clôturés et des régularisations.
5. Rendre cohérents l’en-tête et les détails du retour complet.
6. Sécuriser la mise à niveau des bases ayant reçu la première migration.
7. Fermer le contournement de la protection après perte de réponse.

Les points E8, E10, P2 et P3 sont signalés conformément à votre demande et ne constituent pas, dans cet avis, des motifs autonomes de refus de fusion.

**Aucun fichier modifié, aucune base consultée, aucun test exécuté.**