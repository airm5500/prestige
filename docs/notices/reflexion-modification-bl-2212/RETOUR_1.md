# Modification d’un bon de livraison fournisseur dans Prestige

**Analyse métier et technique — 22 décembre 2026**  
**Première réflexion indépendante — Document de décision**

## 1. Objet et recommandation générale

Une officine doit pouvoir corriger un bon de livraison (BL) mal saisi, y compris après son entrée en stock. Une erreur de numéro, une boîte comptée deux fois, un prix d’achat incorrect ou une TVA mal reportée ne justifient pas nécessairement l’annulation de toute la livraison.

En revanche, une fois les produits entrés en stock, le BL constitue la justification de plusieurs opérations. Il explique notamment l’origine des marchandises, leur valorisation, les sommes dues au fournisseur et, indirectement, les marges réalisées.

**Je recommande de distinguer trois niveaux de modification.**

| Situation | Solution recommandée |
|---|---|
| BL avant entrée en stock | Modification directe, contrôlée et historisée. |
| BL entré en stock, erreur documentaire sans incidence financière ou physique | Correction simplifiée avec conservation de l’original et historique. |
| BL entré en stock, correction touchant les quantités, les prix d’achat ou la dette fournisseur | BL rectificatif lié au BL initial, enregistré à la date du jour. |

L’annulation complète suivie d’une ressaisie resterait réservée aux erreurs portant sur l’ensemble de la livraison, sous conditions strictes.

Le principe essentiel est qu’un opérateur puisse réparer une erreur sans pouvoir faire disparaître la preuve de ce qui a été initialement enregistré.

### Convention de lecture

- **Constaté** — comportement identifié dans les sources, avec références.
- **Suspecté** — risque déduit du code, sans reproduction du défaut.
- **Proposé** — règle métier ou évolution recommandée.

Cette étude repose exclusivement sur une lecture statique des sources et des deux notices indiquées. Aucun code n’a été modifié, aucun test ni compilation n’a été exécuté et aucune base de données n’a été consultée. Les références désignent les fichiers du projet et leurs numéros de ligne dans la version examinée.

---

## 2. L’existant dans Prestige

### 2.1. Avant l’entrée en stock

#### La pré-saisie

**Constaté.** Prestige dispose d’une pré-saisie distincte du véritable BL. Elle permet d’enregistrer le grossiste, la commande éventuelle, le numéro, la séquence, la date, le HT et la TVA. Le TTC est calculé.

Une pré-saisie reste modifiable tant qu’elle est « À saisir ». Sa suppression demande un motif et conserve l’enregistrement. Une pré-saisie traitée ou supprimée devient consultable en lecture seule.

Le droit `P_SM_PRESAISIE_BL` est vérifié côté serveur. Le service contrôle également les changements d’état intervenus entre l’ouverture et l’enregistrement.

**Preuves :** `NOTICE_PRESAISIE_BL.md:16-45,47-68` ; `PresaisieBlRessource.java:32-42,85-105` ; `PresaisieBlService.java:254-298,345-346`.

C’est un précédent utile pour la future correction des BL, notamment pour le maintien de l’historique et le refus des modifications concurrentes.

#### La création du BL et la commande

**Constaté.** La création depuis « Commande en cours » passe par `api/v1/commande/creerbl`. Elle exige le droit `P_BL_MOBILE_SCANNER` côté serveur. La création contrôle notamment les dates futures, les caractères du numéro et les doublons chez le grossiste.

Les opérations d’ajout, de retrait et de changement de grossiste existent également sur la commande.

**Preuves :** `CommandeRessource.java:307-317,388-437,624-631` ; `OrderServiceImpl.java:109-175,1235-1272,1966-1994`.

Il faut distinguer la modification d’une commande de celle d’un BL déjà constitué. Les opérations disponibles sur la commande ne prouvent pas qu’une ligne de BL peut être librement ajoutée ou retirée après sa création.

#### La modification des articles du BL

**Constaté.** L’écran du détail d’un BL propose « Modifier Article ». L’appel actuel passe par `PUT api/v1/commande/bon/item/{id}/prix`.

Le service permet de modifier les éléments suivants :

- prix de vente ;
- prix de référence ou TIPS ;
- prix d’achat facturé (PAF) ;
- prix d’achat tarif ;
- zone géographique.

Il refuse explicitement la modification lorsque le BL ou sa ligne est déjà clôturé.

La modification recalcule le HT et le TTC du BL selon l’écart de PAF multiplié par la quantité commandée. Elle modifie aussi la fiche produit, son taux de marque et, lorsqu’elle existe, la fiche produit du grossiste.

Une modification de prix est journalisée et un changement du prix de vente produit également un mouvement de prix.

**Preuves :** `bonlivraison/action/add.js:250` ; `bonlivraison/action/editprice.js:318-337` ; `CommandeRessource.java:693-706` ; `OrderServiceImpl.java:885-953`.

**Point important.** Cette opération dépasse déjà le cadre du BL. Modifier le prix d’un article avant l’entrée en stock peut modifier les conditions commerciales applicables à l’officine.

La ressource vérifie la présence d’un utilisateur connecté. Je n’y ai pas identifié de contrôle explicite d’un droit dédié à la modification des prix du BL.

#### Les quantités, les lots et les unités gratuites

**Constaté.** Le modèle distingue la quantité commandée, la quantité reçue, les unités gratuites, les manquants et les quantités retournées.

Les opérations de réception disposent de plusieurs chemins.

| Opération | API sous `api/v1/commande` | Contrôle identifié côté serveur |
|---|---|---|
| Ajouter un lot | `add-lot` | `P_BL_MOBILE_SCANNER` |
| Retirer des lots | `remove-lots` | Aucun droit dédié visible dans cette méthode de ressource |
| Ajouter des unités gratuites | `add-free-qty` | Refus d’une quantité négative dans le service |
| Modifier le contrôle de livraison | `item/checked-quantities` | `P_BL_MODIFIER_CONTROLE_LIVRAISON` |
| Modifier le pointage d’une ligne | `bon/items/checked-quantities` | `P_BL_MODIFIER_POINTAGE` |
| Supprimer un lot de réception mobile | `bon/lots/{lotId}` | `P_BL_MOBILE_CORRIGER` |

Le pointage d’une ligne conserve notamment l’identité du contrôleur et la date du contrôle.

**Preuves :** `TBonLivraisonDetail.java:61-91` ; `CommandeRessource.java:743-756,799-834,988-997` ; `OrderServiceImpl.java:2563-2579,2643-2661,3152-3166,3192-3202` ; `bonlivraison/action/add.js:423`.

**Suspecté.** Les contrôles de droit et de statut ne paraissent pas uniformes entre les différentes routes de réception. Il faut notamment vérifier si les anciennes opérations de retrait de lots et d’ajout d’unités gratuites peuvent encore atteindre un BL clôturé.

#### La suppression avant entrée

**Constaté.** Le gestionnaire des BL appelle `DELETE api/v1/commande/bon/{id}`.

Le service supprime les détails et les lots associés, remet la commande et ses lignes en cours, puis supprime le BL. Les lots sont recherchés par numéro de BL et grossiste.

**Preuves :** `BonLivraisonManager.js:435` ; `CommandeRessource.java:685-690` ; `OrderServiceImpl.java:2224-2252`.

**Suspecté — priorité élevée.** Dans ces méthodes, je n’ai identifié ni refus explicite d’un BL clôturé, ni droit dédié, ni historique complet de la suppression. Il faut vérifier également les éventuelles protections transversales et contraintes de données.

La conception future devrait remplacer cette suppression physique par un abandon motivé et traçable.

### 2.2. Ce que fait réellement l’entrée en stock

**Constaté.** L’entrée en stock passe notamment par `api/v1/commande/validerbl/{id}` et `CommandeServiceImpl.cloturerBonLivraison`.

Le service vérifie `P_ENTREE_EN_STOCK` et refuse un BL déjà clôturé. Une entrée groupée exige également le droit propre à cette fonction et traite chaque BL dans sa transaction.

La clôture intervient sur plusieurs ensembles de données.

| Domaine | Traitement identifié |
|---|---|
| Réception | Détermination des quantités reçues, manquantes et gratuites. |
| Stock | Augmentation du stock disponible au rayon de l’emplacement. |
| Valorisation | Calcul du prix moyen pondéré (PMP). |
| Historique | Écriture d’un mouvement d’entrée de produit. |
| Lots | Enregistrement ou traitement des lots, péremptions et gratuités. |
| Commande | Clôture de la commande et de ses lignes. |
| Réapprovisionnement | Réévaluation des suggestions automatiques. |
| Réserve | Évaluation des suggestions de mise en réserve. |

**Preuves :** `CommandeRessource.java:107-130,637-656` ; `CommandeServiceImpl.java:271-287,364-418,448-499,574,668-715,964-1000,1058-1129` ; `EntreeStockBlLotService.java:24-25,80-85`.

La formule actuelle du PMP tient compte des unités gratuites. La valeur de l’entrée correspond aux unités payantes multipliées par le prix d’achat, tandis que toutes les unités reçues participent à la quantité totale.

**Preuve :** `PmpReception.java:31-40`.

Une correction après cette étape doit donc traiter les conséquences de la réception, au-delà des valeurs affichées sur le BL.

### 2.3. Après l’entrée en stock, une modification existe déjà

Il s’agit du constat principal de cette analyse.

**Constaté.** Dans « État de contrôle des achats », une icône permet de modifier les informations d’un BL. L’écran interroge `api/v1/common/is-authorized` avec le privilège `P_BTN_UPDATEBL`. L’icône est masquée lorsque ce droit manque.

Le formulaire appelle `POST api/v1/etat-control-bon/edit`.

**Preuves :** `EtatControleManager.js:91-100,481-493` ; `cmde_passees/action/edit.js:12,114` ; `EtatControlBonResource.java:289-297`.

Le traitement actuel autorise les modifications suivantes.

| Champ | Comportement constaté |
|---|---|
| Numéro du BL | Modification possible, mise en majuscules, contrôle des caractères si changement. |
| Date de livraison | Modification possible, refus d’une date future. |
| Grossiste | Modification du grossiste porté par la commande. |
| Montant HT | Modification conditionnée à l’égalité avec la somme des lignes. |
| TVA | Montant modifiable. |
| TTC | Recalculé par addition du HT et de la TVA. |
| Montant déjà réglé | Conservé. |
| Reste à payer et statut | Recalculés. |

La somme de contrôle du HT est calculée à partir du **PAF multiplié par la quantité commandée** de chaque ligne.

Le service modifie aussi le mouvement financier correspondant, notamment sa référence, son grossiste, ses montants, sa date de mouvement et sa date de création.

**Preuves :** `EtatControlBonServiceImpl.java:975-1052,1153-1156` ; `achats/ModificationBl.java:175-191`.

#### Les traces existantes

Une trace `MODIFICATION_BL` rassemble les différences avant/après de l’en-tête et du reste à payer. Elle est rattachée à l’identifiant du BL et à l’utilisateur. L’écran « Modifications des BL » permet sa consultation.

**Preuves :** `EtatControlBonServiceImpl.java:992-997,1044-1050,1063-1095` ; `EtatControlBonResource.java:65-71` ; `ControleAchats.js:170`.

Cette base est intéressante. Elle ne constitue toutefois pas encore une piste d’audit complète couvrant les corrections de stock, leurs justificatifs, leur motif obligatoire et leur validation indépendante.

#### Les risques à vérifier en priorité

**Suspecté.**

1. **Droit de modification insuffisamment protégé.** Le bouton vérifie `P_BTN_UPDATEBL`, mais la ressource d’édition vérifie seulement la session dans la méthode examinée. Je n’ai pas identifié le contrôle de ce privilège dans le service appelé.
2. **Modification d’une période passée.** La date du mouvement financier est réécrite avec la date de livraison corrigée. Aucun contrôle de période comptable clôturée n’apparaît dans cette méthode.
3. **Incohérence des lots.** Un changement de référence ou de grossiste peut rompre les recherches qui utilisent l’ancien couple numéro–grossiste.
4. **Modification indirecte d’autres opérations.** Le grossiste est modifié sur la commande. Les autres pièces qui la référencent doivent être recensées.
5. **Doublon après modification.** Le contrôle de caractères apparaît dans l’édition. Je n’y ai pas retrouvé un contrôle d’unicité équivalent à celui de la création.
6. **Trop-payé peu visible.** Le reste à payer est ramené au minimum à zéro. Une diminution du TTC sous le montant déjà réglé doit produire une créance explicite ou un crédit fournisseur.
7. **Écart entre facture et livraison.** Le contrôle HT repose sur la quantité commandée. Le résultat doit être confronté aux cas de réception partielle, de manquants et de gratuités.

Ces points justifient des tests ciblés avant de conclure à des défauts avérés.

### 2.4. Les anciennes JSP restent à prendre en compte

**Constaté.** Plusieurs chemins historiques existent encore dans les sources.

| Fichier | Opérations identifiées |
|---|---|
| `bonlivraison/ws_transaction.jsp:78-107` | Règlement et modification de prix par `modifproductprice`. |
| `bonlivraison/ws_transaction.jsp:108-128` | Modes `update` et `delete` sans traitement métier apparent dans les branches examinées. |
| `bonlivraison/ws_transaction.jsp:129-145` | Clôture et suppression par les anciennes méthodes métier. |
| `lots/ws_transaction.jsp:44` | Mise à jour d’un lot. |
| `order/ws_transaction.jsp:271-274` | Transformation historique d’une commande en BL. |
| `bonlivraison/ws_quinzaine_transaction.jsp:40-61` | Gestion des quinzaines, distincte de la correction individuelle du BL. |

L’ancienne méthode `changePrice` modifie directement les prix d’une ligne et recalcule les montants du bon. Le nouveau formulaire de modification des prix documente le remplacement de l’ancien appel JSP.

**Preuves :** `bonLivraisonManagement.java:1375-1408` ; `bonlivraison/action/editprice.js:318-337`.

**Suspecté.** Certaines anciennes routes pourraient appliquer des contrôles différents des nouvelles API. Leur présence dans le dépôt ne prouve pas qu’elles fonctionnent encore dans l’environnement déployé.

**Proposé.** Recenser ces accès, désactiver ceux qui sont devenus inutiles et faire passer tous les chemins conservés par les mêmes règles métier et les mêmes droits serveur.

### 2.5. Retours, avoirs, pointage et règlements

**Constaté.** Prestige dispose déjà d’un retour complet du BL, protégé côté serveur par le droit de validation des retours fournisseur.

Cette opération crée une contre-passation aux montants négatifs, traite les sorties de stock, renseigne les quantités retournées, supprime le mouvement financier correspondant et met les lots concernés hors service.

**Preuves :** `RetourFournisseurRessource.java:61-65,551-568` ; `RetourFournisseurServiceImpl.java:419-444,462-477,553` ; `MvtProduitServiceImpl.java:2169-2199` ; `ANALYSE_ANNULATION_BL.md:46-74`.

Le traitement des manquants de réception prévoit également des retours sans sortie physique supplémentaire de stock.

**Preuve :** `ManquantsReceptionService.java:41-52,142,232`.

Le pointage distingue les BL en cours et entrés en stock. Il rapproche les pièces avec le relevé du grossiste, gère les références d’avoirs et les numéros de séquence.

**Preuves :** `PointageBLService.java:20-27` ; `PointageBLRessource.java:38-61,331-352`.

Les règlements fournisseurs peuvent être répartis sur plusieurs BL. Une sortie de caisse est possible pour certains paiements en espèces. Il existe un mécanisme d’annulation journalisé, ainsi qu’une date de départ pour la prise en compte des anciens BL.

**Preuves :** `achats/ReglementFournisseurServiceImpl.java:37-57,610-667,841` ; `EtatControlBonResource.java:372-393` ; `EtatControlBonServiceImpl.java:863-883`.

Il faut enfin distinguer les avoirs fournisseurs des avoirs dus aux clients, dont certains traitements consultent les produits reçus sur un BL.

**Preuve :** `AvoirsBonLivraisonService.java:36-81,94-138`.

---

## 3. Règles de modification proposées, champ par champ

Les règles suivantes constituent une **proposition fonctionnelle**. Elles ne décrivent pas les capacités actuelles de Prestige.

| Champ | Avant entrée en stock | Après entrée en stock | Conséquences et contrôles |
|---|---|---|---|
| Numéro | Oui | Oui, correction simplifiée | Vérifier l’unicité chez le grossiste, conserver l’ancien numéro, maintenir les liens avec les lots, les relevés et les pièces associées. |
| Date de livraison | Oui | Oui, comme donnée documentaire | Conserver la date réelle d’entrée et la date d’enregistrement. Aucun déplacement rétroactif d’une écriture clôturée. |
| Grossiste | Oui, avec contrôle de la commande | Exceptionnellement, avec validation | Transférer la dette et les rattachements après rapprochement des retours, avoirs et règlements. |
| Quantité commandée | Sur la commande, avec historique | Original conservé | Distinguer commande initiale, quantité facturée et quantité réellement reçue. |
| Quantité reçue | Oui, par la réception | Oui, par rectificatif | Mouvement de stock différentiel, contrôle de l’emplacement, du lot et du PMP. |
| Unités gratuites | Oui | Oui, par rectificatif | Modifier la quantité physique ou la qualification payante/gratuite selon le cas. Recalculer la valorisation. |
| Prix d’achat facturé | Oui | Oui, par rectificatif financier | Corriger le montant d’achat, la dette, la valorisation du stock restant et le coût des produits déjà sortis. |
| Prix d’achat tarif | Oui | Oui, avec distinction du tarif courant | Empêcher qu’un ancien BL écrase automatiquement un tarif plus récent. |
| Prix de vente | Oui, avec droit approprié | Par une modification tarifaire distincte | Conserver les ventes passées. Tracer le changement et proposer les nouvelles étiquettes. |
| TVA | Oui | Oui, par rectificatif financier | Justificatif obligatoire, recalcul des bases et du TTC, respect des périodes clôturées. |
| Numéro de lot | Oui | Oui, sous contrôle | Conserver la correspondance ancien/nouveau et l’historique des sorties et retours. |
| Péremption | Oui | Oui, avec justificatif | Réexaminer les alertes, produits périmés, quarantaines et quantités disponibles. |
| Ajout d’une ligne | Oui, avec rapprochement de commande | Oui, par ligne positive rectificative | Justifier la présence physique et l’origine de la marchandise. |
| Retrait d’une ligne | Oui, avec historique | Oui, par ligne négative rectificative | Vérifier les sorties, les retours et les stocks disponibles. Conserver la ligne initiale. |
| Remise | Oui | Oui, par rectificatif financier | Répartir la remise entre les lignes concernées et recalculer les bases de valorisation et de TVA. |
| Montant de facture | Oui, avec contrôle | Oui, sur justificatif et rapprochement | Interdire un montant global arbitraire déconnecté des lignes, taxes, remises et frais identifiés. |

### 3.1. Le numéro et le grossiste

Le numéro du BL doit rester une référence commerciale modifiable sous contrôle. L’identifiant interne doit rester immuable.

Une erreur fréquente consiste à saisir `12345` au lieu de `12354`. Cette correction ne doit demander qu’un motif court, une vérification du doublon et une confirmation si elle ne change aucun montant ni aucune quantité.

En revanche, passer un BL de LABOREX à un autre grossiste modifie l’identité du créancier. Cette opération demande une validation indépendante et la vérification des règlements, retours, avoirs et relevés concernés.

Si la commande est partagée avec d’autres pièces, il faut corriger le rattachement concerné sans réattribuer automatiquement tout son historique.

### 3.2. Les quantités et le stock physique

La correction doit partir de trois informations distinctes :

- ce que le fournisseur a facturé ;
- ce que l’officine a réellement reçu ;
- ce que Prestige a enregistré.

Par exemple, si le fournisseur a facturé 100 boîtes, en a livré 95 et que Prestige en a enregistré 100, cinq boîtes doivent être retirées du stock théorique. La créance de cinq boîtes sur le fournisseur doit être suivie séparément.

Si le fournisseur a bien livré 100 boîtes mais que cinq ont disparu ensuite, il s’agit d’un écart de stock à justifier. La correction du BL ne doit pas servir à effacer cette disparition.

Cette distinction est fondamentale pour prévenir les malversations.

### 3.3. Les prix et le montant de facture

Une correction du prix d’achat ne doit jamais entraîner automatiquement une correction du prix de vente.

Trois décisions doivent rester distinctes :

1. Rectifier le coût de cette livraison.
2. Mettre à jour, si nécessaire, le tarif courant du fournisseur.
3. Décider d’un nouveau prix de vente applicable aux ventes futures.

Le montant de facture doit rester explicable. Je recommande de conserver séparément le montant figurant sur le document fournisseur et celui calculé par Prestige, avec un écart identifié jusqu’au rapprochement.

Une remise globale doit être ventilée selon une règle stable, par exemple au prorata des montants éligibles, avec traitement déterministe des arrondis en francs CFA.

---

## 4. Conséquences techniques et métier d’un rectificatif

### 4.1. Stock rayon et réserve

**Constaté.** Le traitement examiné travaille sur le stock du rayon et déclenche notamment des suggestions de réserve. La clôture d’inventaire possède des traitements propres au rayon et à la réserve.

**Preuves :** `CommandeServiceImpl.java:364,668-685,964-983,1274-1289`.

**Proposé.** Avant toute correction quantitative, Prestige doit afficher les quantités actuelles par emplacement, rayon, réserve et lot lorsque cette information existe.

Une diminution de dix boîtes ne doit pas être appliquée aveuglément au rayon si les marchandises ont été transférées en réserve.

L’opérateur doit pouvoir identifier l’emplacement réel de la correction. Si cela nécessite un transfert interne, celui-ci doit apparaître séparément dans les mouvements.

Aucun stock négatif ne doit être créé par la procédure ordinaire de correction.

### 4.2. Prix moyen pondéré et valorisation

Le calcul du PMP est l’un des points les plus sensibles.

**Exemple proposé, hors TVA**

Avant livraison, l’officine possède 20 boîtes valorisées à 1 000 F CFA chacune. Elle reçoit 80 boîtes payantes à 1 250 F CFA et 10 boîtes gratuites.

| Élément | Montant |
|---|---:|
| Valeur du stock initial | 20 000 F |
| Valeur de la réception | 100 000 F |
| Quantité totale | 110 |
| Valeur totale | 120 000 F |
| PMP arrondi | 1 091 F |

On découvre ensuite que le prix facturé était de 1 200 F.

La diminution de la valeur d’achat est de 80 × 50, soit **4 000 F**. Si aucune sortie n’a eu lieu, la nouvelle valeur est de 116 000 F et le PMP corrigé de 1 055 F.

Si 55 boîtes ont déjà été vendues et qu’aucun autre mouvement n’est intervenu, environ 2 000 F concernent le stock restant et 2 000 F le coût des produits vendus, avant traitement des arrondis.

Appliquer les 4 000 F intégralement aux 55 boîtes restantes fausserait leur valorisation.

**Proposé.**

- Sans mouvement intermédiaire, recalculer directement la réception corrigée.
- Avec mouvements intermédiaires, reconstituer le calcul du PMP dans une simulation chronologique.
- Comparer cette simulation à la valorisation enregistrée.
- Comptabiliser aujourd’hui l’écart applicable au stock restant et celui concernant les sorties passées.
- Conserver les mouvements historiques et les résultats des périodes clôturées.

Si les données historiques ne permettent pas un calcul fiable, le dossier doit être orienté vers une régularisation de valorisation validée par le responsable.

### 4.3. Produits déjà vendus et marges

Une correction de BL ne doit jamais modifier un ticket de vente, le prix payé par un client ou une facture de vente déjà établie.

Pour les périodes ouvertes, Prestige peut présenter une marge recalculée à titre de gestion, en indiquant la correction dont elle provient.

Pour les périodes closes, les états historiques restent identiques. L’écart de coût est visible à la date de correction dans une rubrique dédiée.

Il devient ainsi possible d’expliquer une variation de marge sans réécrire les chiffres précédemment arrêtés.

### 4.4. Lots et péremptions

Une correction de numéro de lot ou de date de péremption peut avoir une incidence sanitaire importante, même lorsqu’elle ne modifie aucun montant.

Prestige doit conserver :

- le lot initial et le lot corrigé ;
- les quantités concernées ;
- les emplacements actuels ;
- les sorties et retours concernés, dans la limite de la traçabilité disponible ;
- le justificatif et l’identité du valideur.

Une modification qui rend commercialisable un lot précédemment considéré comme périmé exige un contrôle renforcé.

Lorsque des produits ont déjà été délivrés et que la correction révèle un risque, le système doit signaler la nécessité d’une analyse par le pharmacien.

### 4.5. Retours fournisseur et avoirs

La quantité réellement reçue doit limiter les retours physiques possibles. Les retours validés et les retours déjà engagés doivent être pris en compte.

Il faut distinguer quatre situations :

| Situation | Traitement proposé |
|---|---|
| Marchandise jamais reçue | Correction de réception et suivi du manquant, sans deuxième sortie physique. |
| Marchandise réellement renvoyée | Retour fournisseur classique. |
| Erreur de prix sans retour physique | Rectificatif financier ou avoir fournisseur. |
| Avoir déjà reçu ou imputé | Rapprochement obligatoire avant nouvelle correction. |

Un rectificatif ne doit ni créer une seconde réclamation pour la même erreur ni permettre un deuxième remboursement.

Les avoirs clients liés aux articles attendus doivent également être réévalués si la disponibilité réelle diminue.

### 4.6. Suggestions, commandes et BL joints

La correction doit réévaluer les suggestions automatiques d’achat et de réserve pour les produits concernés.

Une commande déjà transmise au grossiste doit rester historiquement intacte. Prestige doit signaler une éventuelle commande devenue excessive ou insuffisante, puis laisser l’utilisateur décider de son traitement.

**Hypothèse à confirmer.** Je n’ai pas identifié avec certitude, dans les sources examinées, le mécanisme métier exact désigné par « BL joints ». Je retiens ici aussi bien les bons regroupés ou rattachés entre eux que les documents justificatifs associés à une réception.

**Proposé.** Afficher toutes les pièces liées avant validation. Une correction doit être imputée au BL et aux lignes réellement concernés. Les totaux des regroupements doivent être recalculés, les documents originaux conservés et les autres BL préservés.

Pour un traitement groupé, chaque BL doit conserver son identité, son résultat et ses traces propres.

### 4.7. Inventaire intervenu entre-temps

Un inventaire peut avoir déjà absorbé l’erreur de réception.

**Exemple.** Prestige a enregistré 100 boîtes au lieu de 95. Un inventaire ultérieur constate 95 boîtes et corrige le stock de cinq unités. Si l’on applique ensuite mécaniquement une correction de cinq unités au BL, le stock tombe à 90.

La même erreur aurait été corrigée deux fois.

**Proposé.** Toute correction quantitative doit rechercher les inventaires intervenus depuis la réception sur les produits et emplacements concernés.

En présence d’un inventaire clôturé, bloquer le traitement automatique. Présenter l’écart d’inventaire, les mouvements intermédiaires et le stock actuel. Autoriser, après validation, une correction documentaire ou financière sans mouvement physique supplémentaire lorsque l’écart a déjà été absorbé.

---

## 5. Prévention des malversations

L’objectif est de rendre les manipulations frauduleuses identifiables sans ralentir chaque correction ordinaire.

| Malversation réaliste | Garde-fou proposé |
|---|---|
| Retirer cinq boîtes du BL après les avoir emportées | Justificatif de livraison, contrôle de l’emplacement, historique des sorties et validation indépendante de la diminution. |
| Ajouter une livraison fictive pour masquer un excédent ou une entrée irrégulière | Référence fournisseur vérifiée, document obligatoire, rapprochement avec commande et relevé. |
| Transformer des unités payantes en unités gratuites pour diminuer artificiellement le coût | Présentation simultanée des quantités payantes, gratuites, du montant facturé et du PMP. |
| Augmenter le prix d’achat pour dissimuler une différence de règlement | Pièce fournisseur, contrôle des montants déjà réglés et validation indépendante. |
| Modifier temporairement le prix de vente au profit d’un proche | Droit tarifaire distinct, historique horodaté et rapprochement avec les ventes réalisées pendant la période. |
| Modifier le numéro pour ressaisir la même facture | Unicité normalisée, conservation des anciennes références et alerte sur les montants et dates voisins. |
| Changer le grossiste pour déplacer une dette | Contrôle croisé des commandes, paiements, avoirs et relevés, avec validation du responsable. |
| Antidater un BL pour améliorer les résultats d’un mois | Date serveur obligatoire pour la correction et interdiction de réécrire une période clôturée. |
| Modifier une péremption pour revendre des produits périmés | Justificatif, contrôle du pharmacien, historique du lot et maintien du blocage jusqu’à validation. |
| Corriger une quantité déjà régularisée par inventaire | Recherche automatique des inventaires intermédiaires et rapprochement obligatoire. |
| Cumuler un retour, un avoir et une correction pour la même erreur | Lien entre les opérations et contrôle du solde encore rectifiable. |
| Fractionner une correction importante en plusieurs petites corrections | Calcul des écarts cumulés par BL, article, opérateur et période. |
| Utiliser un ancien écran ou une ancienne JSP pour éviter une validation | Contrôles centralisés côté serveur sur tous les chemins d’écriture. |
| Faire valider une correction par son propre compte | Interdiction d’auto-validation pour les opérations sensibles. |
| Modifier deux fois le même BL depuis deux postes | Contrôle de version, verrouillage pendant la validation et protection contre les doubles enregistrements. |

### Un contrôle proportionné

Je recommande trois niveaux.

**Niveau 1 — Correction courante.** Numéro mal saisi ou renseignement documentaire sans effet financier, physique ou comptable. Droit dédié, motif court et confirmation immédiate.

**Niveau 2 — Correction sensible.** Quantité, unité gratuite, prix d’achat, TVA, remise, lot déjà utilisé ou montant fournisseur. Justificatif et validation par une personne habilitée distincte.

**Niveau 3 — Régularisation exceptionnelle.** Grossiste erroné avec règlement, inventaire intermédiaire, période clôturée, avoir déjà imputé ou incohérence de valorisation. Analyse du responsable et intervention comptable lorsque nécessaire.

Les seuils financiers éventuels doivent être paramétrables par officine. Ils s’apprécient sur le cumul des corrections, afin d’empêcher le fractionnement.

Dans une petite officine sans second valideur disponible, les demandes sensibles peuvent rester en attente jusqu’au passage du pharmacien. Une restriction de vente ou une mise en quarantaine urgente doit rester possible immédiatement.

---

## 6. Comparaison des trois solutions

| Critère | Modification sur place avec historique | BL rectificatif différentiel | Annulation et ressaisie |
|---|---|---|---|
| Simplicité pour une faute de frappe | Excellente | Bonne si l’écran est adapté | Faible |
| Conservation de la pièce initiale | Dépend de l’historique | Excellente | Variable selon l’annulation |
| Correction d’une seule ligne | Simple | Naturelle | Disproportionnée |
| Produits déjà vendus | Recalcul délicat | Traitement différentiel possible | Risque élevé |
| Inventaire intermédiaire | Risque de double correction | Contrôle ciblé | Risque élevé |
| Règlement déjà effectué | Risque d’écrasement des soldes | Ajustement explicite | Rapprochement complexe |
| Périodes clôturées | Difficile à protéger | Compatible avec une écriture du jour | Risque de déplacer les résultats |
| Prévention des malversations | Moyenne à bonne | Forte | Moyenne |
| Coût de réalisation | Modéré en apparence | Plus important au départ | Faible en apparence |

### Recommandation

**Retenir une solution hybride centrée sur le BL rectificatif.**

La modification directe reste adaptée avant l’entrée en stock. Après l’entrée, les corrections documentaires peuvent conserver une interface simple, avec une version originale immuable.

Les corrections ayant une conséquence réelle doivent produire une pièce distincte, numérotée et liée au BL initial. Cette pièce contient uniquement les différences nécessaires.

Exemple de présentation :

| Pièce | Quantité | Montant HT |
|---|---:|---:|
| BL 45872 initial | 100 | 100 000 F |
| Rectificatif R001 | −5 | −5 000 F |
| **Situation corrigée** | **95** | **95 000 F** |

L’utilisateur voit immédiatement la situation actuelle et peut retrouver l’origine de chaque différence.

Le retour complet existant peut fournir certaines briques techniques. Sa réutilisation telle quelle pour une correction courante serait risquée, notamment parce qu’il traite l’ensemble de la livraison et supprime le mouvement financier correspondant.

---

## 7. États autorisés, refus et droits

### 7.1. Matrice de décision proposée

| État ou situation | Décision |
|---|---|
| Pré-saisie « À saisir » | Modification autorisée. |
| Pré-saisie traitée ou supprimée | Lecture seule. |
| BL constitué, réception ouverte | Modification autorisée selon les droits. |
| BL en cours de clôture | Refus temporaire. |
| BL entré en stock | Correction documentaire ou rectificatif. |
| BL déjà rectifié | Nouveau rectificatif sur la situation nette actuelle. |
| BL annulé ou intégralement retourné | Refus de correction ordinaire. |
| Rectificatif annulé | Lecture seule, conservation de sa contre-passation. |
| Correction déjà en attente sur les mêmes lignes | Refus concurrent ou reprise de la demande existante. |
| Retour fournisseur ou avoir en cours | Suspension des corrections incompatibles. |
| BL partiellement ou totalement réglé | Correction financière conditionnée au rapprochement. |
| Inventaire en cours sur les produits | Suspension des corrections quantitatives concernées. |
| Inventaire clôturé depuis l’entrée | Analyse obligatoire avant correction quantitative. |
| Période clôturée | Refus de toute réécriture passée, rectificatif du jour possible. |
| Stock disponible insuffisant | Refus de la diminution automatique. |
| BL ou mouvement financier incohérent | Dossier de régularisation exceptionnelle. |

### 7.2. Droits proposés

Les noms ci-dessous sont indicatifs et doivent être distingués des privilèges existants.

| Droit proposé | Pouvoir accordé |
|---|---|
| `P_BL_MODIFIER_AVANT_STOCK` | Corriger un BL en réception. |
| `P_BL_CORRIGER_ENTETE` | Corriger les informations documentaires après entrée. |
| `P_BL_DEMANDER_RECTIFICATION` | Préparer une correction sensible. |
| `P_BL_VALIDER_RECTIFICATION` | Valider une correction sensible préparée par un autre opérateur. |
| `P_BL_RECTIFICATION_EXCEPTIONNELLE` | Traiter les dossiers avec inventaire, paiement ou clôture. |
| `P_BL_CONSULTER_HISTORIQUE` | Consulter les corrections et leurs justificatifs. |
| `P_BL_ANNULER_RECTIFICATION` | Produire la contre-passation d’un rectificatif erroné. |

Les droits existants relatifs aux tarifs, aux retours, à l’entrée en stock et aux règlements restent applicables lorsque la correction sollicite ces opérations.

Un droit de modification du BL ne doit pas donner implicitement le droit d’annuler une sortie de caisse ou de changer un prix de vente.

Toutes les autorisations doivent être vérifiées côté serveur, avec contrôle de l’officine et de l’emplacement concernés.

---

## 8. Écran et piste d’audit

### 8.1. Parcours utilisateur recommandé

Conserver l’entrée « État de contrôle des achats » et ajouter une action **Corriger le BL**, également accessible depuis le détail du bon.

La fenêtre doit présenter quatre parties.

**1. Identification du bon**

Numéro, grossiste, date, opérateur d’origine, date réelle d’entrée, commande, état de règlement et pièces liées.

**2. Valeurs à corriger**

| Champ | Valeur actuelle | Nouvelle valeur | Écart |
|---|---:|---:|---:|
| Quantité reçue | 100 | 95 | −5 |
| PAF | 1 000 F | 1 000 F | 0 F |
| Montant HT | 100 000 F | 95 000 F | −5 000 F |

**3. Conséquences calculées avant validation**

- Stock rayon et réserve avant/après.
- Lots et péremptions concernés.
- Nouveau PMP et variation de valorisation.
- Montant fournisseur avant/après.
- Montant déjà réglé et nouveau solde.
- Retours, avoirs, commandes et inventaires concernés.
- Période comptable de prise en compte.

**4. Justification et décision**

Motif normalisé, commentaire complémentaire, pièce justificative, niveau de validation requis et bouton adapté à la situation.

Les motifs doivent être simples à sélectionner, par exemple erreur de saisie, erreur de comptage, manquant fournisseur, gratuité oubliée, erreur de tarif, erreur de TVA, lot incorrect ou autre motif précisé.

Une correction sans impact sensible doit pouvoir être terminée rapidement.

### 8.2. Trace unique

Chaque opération doit disposer d’un identifiant unique partagé par l’ensemble de ses conséquences.

La trace comporte au minimum :

- identifiant du BL original et du rectificatif ;
- opération d’origine et correction précédente éventuelle ;
- champs et lignes modifiés, avant et après ;
- quantités et montants différentiels ;
- auteur, date et heure serveur, poste et emplacement ;
- motif et justificatif ;
- valideur et date de validation ;
- mouvements de stock et de valorisation concernés ;
- règlements, retours, avoirs et écritures comptables associés ;
- état final ou motif de refus.

Une correction validée ne se supprime jamais. Son annulation produit une opération inverse liée.

### 8.3. Visibilité dans les états

Le principe commun doit être appliqué intégralement : **la correction se voit partout où l’opération se voit.**

Cela concerne notamment le détail du BL, l’état de contrôle des achats, les impressions, les exports Excel, les mouvements de produit, les fiches de stock, les lots, les relevés fournisseurs, les règlements, les statistiques d’achats, les marges et la comptabilité.

L’état de contrôle des achats doit proposer trois lectures :

- original ;
- corrections ;
- situation nette.

Les statistiques par période doivent distinguer la date du document fournisseur de la date effective de comptabilisation de la correction. Une impression historique clôturée doit rester reproductible.

---

## 9. Liens avec les règlements et la comptabilité

### 9.1. BL déjà réglé

**Exemple 1 — Diminution du montant**

Un BL de 100 000 F a été intégralement réglé. Une correction justifiée ramène sa valeur à 95 000 F.

| Élément | Après correction |
|---|---:|
| Montant corrigé | 95 000 F |
| Montant réellement payé | 100 000 F |
| Reste à payer | 0 F |
| Crédit à récupérer ou à imputer | 5 000 F |

Les 5 000 F doivent être identifiés et suivis jusqu’au remboursement, à l’avoir ou à l’imputation sur une prochaine facture.

**Exemple 2 — Augmentation du montant**

Un BL de 100 000 F, déjà réglé à hauteur de 80 000 F, est corrigé à 110 000 F. Le nouveau reste à payer est de 30 000 F. Le paiement de 80 000 F reste inchangé.

**Exemple 3 — Changement de grossiste**

Un paiement de 200 000 F a été réparti sur trois BL. L’un d’eux est rattaché au mauvais fournisseur.

La correction doit isoler la part concernée, vérifier le bénéficiaire réel du paiement et organiser le rapprochement nécessaire. L’annulation automatique des 200 000 F serait injustifiée si les deux autres affectations sont correctes.

### 9.2. Annulation d’un règlement

La correction d’un BL et l’annulation d’un règlement répondent à deux événements différents.

Une facture incorrecte peut avoir été réellement payée. Son paiement doit rester enregistré.

Une annulation de règlement est justifiée lorsque le règlement lui-même est erroné, enregistré deux fois, non réalisé ou effectivement annulé.

Elle doit produire sa propre trace et, si nécessaire, sa propre contre-écriture de caisse ou de banque. Le lien avec la correction du BL doit être visible dans les deux sens.

### 9.3. Correction du mode de règlement

Si un paiement par virement a été enregistré en espèces, le montant du BL et le paiement effectif restent les mêmes.

Le traitement doit corriger l’affectation entre caisse, banque ou autre moyen de paiement, avec les écritures inverses nécessaires.

La correction du mode de règlement ne doit produire aucun mouvement de marchandise ni changer la valorisation des achats.

### 9.4. Comptabilité

**Proposé, sous validation du responsable comptable.**

Chaque rectificatif financier doit fournir les éléments nécessaires à une écriture équilibrée, datée du jour. Les comptes exacts et les règles fiscales devront être validés selon le paramétrage comptable de l’officine.

| Correction | Incidences à transmettre |
|---|---|
| Diminution d’achat | Diminution de la dette fournisseur ou constatation d’un crédit, correction de la valeur d’achat. |
| Augmentation d’achat | Augmentation de la dette et de la valeur d’achat. |
| TVA erronée | Ajustement des bases et de la TVA concernée. |
| Marchandise déjà vendue | Régularisation du coût des sorties concernées. |
| Marchandise encore disponible | Ajustement de la valorisation du stock restant. |
| Changement de fournisseur | Transfert justifié entre comptes fournisseurs. |
| Paiement excédentaire | Crédit fournisseur ou créance à rapprocher. |

Une écriture déjà exportée ou intégrée à une période clôturée ne doit jamais être remplacée silencieusement. Le rectificatif conserve la référence de l’écriture initiale et possède son propre statut d’export.

---

## 10. Tests indispensables avant mise en production

Les tests suivants sont **proposés et non exécutés dans le cadre de cette analyse**.

| N° | Scénario | Résultat attendu |
|---|---|---|
| 1 | Modifier une pré-saisie traitée | Refus, historique conservé. |
| 2 | Modifier un BL avant entrée | Valeurs cohérentes, aucun mouvement physique prématuré. |
| 3 | Appeler directement l’API d’édition sans droit | Refus serveur, même si l’utilisateur est connecté. |
| 4 | Utiliser les anciennes JSP sur un BL clôturé | Impossible de contourner les droits et les règles de clôture. |
| 5 | Supprimer directement un BL entré en stock | Refus sans suppression de détail, de lot ou de mouvement. |
| 6 | Corriger un numéro vers un doublon normalisé | Refus, y compris depuis deux postes simultanés. |
| 7 | Corriger un numéro avec lots existants | Lots, mouvements et relevés toujours accessibles. |
| 8 | Réduire une quantité sans sortie intermédiaire | Seul l’écart est retiré, avec mouvement et nouvelle valorisation. |
| 9 | Réduire une quantité après ventes | Refus si stock insuffisant, traitement distinct du coût déjà sorti. |
| 10 | Corriger un article transféré en réserve | Aucun stock négatif au rayon, bon emplacement corrigé. |
| 11 | Requalifier des unités payantes en gratuites | Quantité physique inchangée, dette et PMP correctement ajustés. |
| 12 | Corriger le PAF après plusieurs réceptions | Reconstitution du PMP et contrôle des arrondis. |
| 13 | Corriger après inventaire ayant déjà absorbé l’écart | Aucune double diminution du stock. |
| 14 | Corriger après retour partiel et avoir | Aucun double retour ni double crédit. |
| 15 | Modifier une péremption rendant le produit vendable | Validation renforcée obligatoire. |
| 16 | Diminuer un BL totalement réglé | Crédit fournisseur explicite, paiement initial conservé. |
| 17 | Changer de grossiste avec règlement réparti | Conservation des affectations étrangères à la correction. |
| 18 | Corriger un BL d’un mois clôturé | Écriture du jour et états historiques inchangés. |
| 19 | Rectifier deux fois simultanément la même ligne | Une seule validation cohérente, seconde demande actualisée. |
| 20 | Réenvoyer une demande après coupure réseau | Aucun doublon de stock, de dette ou de trace. |
| 21 | Provoquer une erreur au milieu de la validation | Annulation complète de la transaction métier. |
| 22 | Annuler un rectificatif | Contre-passation liée, historique initial intact. |
| 23 | Vérifier les suggestions, commandes et BL liés | Recalcul ciblé, aucune modification injustifiée d’une autre pièce. |
| 24 | Comparer écran, PDF, Excel, stock et comptabilité | Même situation nette et mêmes références de correction. |
| 25 | Fractionner une correction importante | Détection du cumul et application du niveau de validation requis. |

Les essais doivent également couvrir les quantités nulles, les montants négatifs injustifiés, les gratuités supérieures aux quantités reçues, les dates futures, les changements d’utilisateur, les droits révoqués en cours de saisie et les anciennes références contenant des caractères désormais interdits.

---

## 11. Ordre de réalisation recommandé

### Étape 1 — Sécuriser l’existant

Priorité immédiate aux droits côté serveur, aux contrôles de statut, aux anciennes JSP, à la suppression physique, aux doublons après modification et à la protection des périodes clôturées.

Examiner également les conséquences actuelles du changement de grossiste et du changement de référence sur les lots et les paiements.

### Étape 2 — Livrer la correction documentaire

Permettre la correction sécurisée du numéro et de la date documentaire, avec motif, conservation de l’original, historique unique et visibilité dans tous les états.

Cette étape apporte rapidement une amélioration utile aux officines.

### Étape 3 — Livrer les rectificatifs financiers

Traiter le PAF, les remises, la TVA, les montants facturés, les règlements partiels ou complets et les crédits fournisseurs.

Prévoir dès cette étape la reconstitution de la valorisation et les liens comptables.

### Étape 4 — Livrer les rectificatifs physiques

Traiter les quantités, gratuités, ajouts et retraits de lignes, lots, réserve, inventaires, retours et avoirs.

Les situations complexes doivent rester bloquées tant que leur traitement complet n’est pas disponible.

### Étape 5 — Renforcer le contrôle de gestion

Ajouter un tableau de bord des corrections par utilisateur, grossiste, produit, motif et montant, avec repérage des annulations fréquentes, corrections répétées, diminutions de stock et modifications intervenues après règlement ou inventaire.

---

## Conclusion

Prestige possède déjà une partie importante des mécanismes nécessaires : pré-saisie contrôlée, modification de prix avant clôture, modification d’en-tête après clôture, journal des changements, gestion des retours, pointage fournisseur et règlements cumulés.

La priorité est de rendre ces mécanismes cohérents entre eux et de sécuriser les chemins d’écriture existants.

**La décision que je recommande est d’autoriser la correction d’un BL après son entrée en stock, tout en rendant immuables la réception initiale et ses justificatifs historiques.**

L’erreur documentaire doit rester facile à corriger. Une modification de quantité, de coût ou de dette doit produire une opération différentielle explicite. Une opération déjà réglée, inventoriée ou comptabilisée doit faire l’objet d’un rapprochement préalable.

La question déterminante pour chaque correction est simple : **qu’est-ce qui a réellement changé dans l’officine, et quelle pièce permet de le justifier ?**

C’est cette distinction qui permettra de corriger les erreurs légitimes sans transformer la modification des BL en moyen de dissimuler des disparitions de marchandises, des écarts de règlement ou des manipulations de résultat.