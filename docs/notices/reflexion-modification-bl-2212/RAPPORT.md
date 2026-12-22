# Modifier un bon de livraison sans ouvrir la porte aux malversations

Réflexion du 22/12/2026, sujet 1 sur 4. Aucun code n'a été écrit.

**Comment lire ce document.** « Constaté » : lu dans le code ou dans la base du poste, preuve en annexe (numéros A1, A2…). « Suspecté » : défaut lu dans le code, qu'aucun test n'a encore prouvé. « Proposé » : à décider par vous.

## 1. L'essentiel

1. Un BL **pas encore entré en stock** se corrige directement, avec une trace. C'est déjà presque le cas.
2. Un BL **entré en stock** ne se réécrit plus. On lui ajoute un **BL rectificatif**, daté du jour, qui porte seulement la différence : −45 boîtes, −45 000 F. Le BL d'origine reste lisible.
3. Trois informations restent corrigeables sur place, avec l'avant et l'après : le numéro, la date (dans le même mois) et le lot avec sa péremption.
4. Un BL tout entier faux s'annule et se ressaisit. Ce chemin existe, mais il efface l'achat d'origine : il doit devenir une opération du jour, comme le rectificatif.
5. Une boîte **disparue après réception** n'est jamais une erreur de BL. C'est un ajustement ou un inventaire. Le programme pose la question avant toute correction.
6. Petite correction sans risque : une seule personne suffit. Baisse de quantité, BL payé ou déjà pointé, gros écart : une deuxième personne valide. Rien ne bouge en attendant.
7. Le titulaire reçoit une alerte pour les cas sensibles et un rapport mensuel des rectifications.
8. **Avant tout cela, il faut fermer des portes ouvertes.** Le programme semble accepter aujourd'hui des opérations sur un BL déjà entré, sans vérifier le droit. La plus grave est la suppression complète du BL (suspecté).

**Ma recommandation :** fermer les portes tout de suite (lot 0), puis créer le BL rectificatif, avec validation selon le risque. Ne pas ouvrir le rectificatif avant ses protections.

## 2. Comment ça marche aujourd'hui

**Avant l'entrée en stock (constaté).** On peut changer les prix d'une ligne, saisir ou retirer des lots, ajouter des unités gratuites et supprimer le BL. Le changement de prix est tracé (A1). La suppression ne laisse aucune trace, et la commande redevient « en cours » (A2). Le numéro, la date et la TVA n'ont pas d'écran de correction avant l'entrée.

**À l'entrée en stock (constaté).** Le stock du rayon augmente, jamais celui de la réserve. Le prix moyen et le prix d'achat de la fiche sont recalculés. Un mouvement par produit entré et une ligne d'achat sont écrits (A3). L'achat est daté du **jour du BL**, pas du jour de la saisie. Sur la base du poste, 41 BL sur 1 075 saisis depuis septembre portent ainsi un autre mois que celui de leur saisie.

**Après l'entrée en stock (constaté).** Deux gestes existent dans « État de contrôle des achats » :

| Geste | Ce qu'il change | Ce qui protège | Ce qui manque |
|---|---|---|---|
| Crayon « Modifier les informations » | Numéro, date, grossiste, TVA. Le HT saisi doit égaler la somme des lignes | Date future refusée. Trace avant / après, auteur, poste (A4) | Pas de motif. Le droit cache le bouton, mais le serveur ne le revérifie pas. L'achat est redaté dans le passé, sans limite de mois |
| « Retour complet du BL » | Sort toutes les boîtes, crée un BL négatif, retire l'achat | Droit vérifié, motif de retour (A5) | BL payé non vérifié. Retours partiels déjà faits non déduits. Stock négatif possible |

Les quantités, les unités gratuites, les prix et les lignes n'ont **aucun** chemin prévu après l'entrée. Il reste l'ajustement de stock, qui corrige le stock mais pas la dette envers le grossiste.

**Les portes ouvertes (suspecté, à prouver par un test avant de corriger).**

| Porte | Ce qui semble possible | Risque |
|---|---|---|
| P1 | Supprimer un BL déjà entré, par la route de suppression : ni droit, ni état vérifiés (A2) | Le BL et ses lots disparaissent, les boîtes restent en stock, la commande redevient libre. Elle peut être entrée **une seconde fois** : stock doublé |
| P2 | Ajouter des unités gratuites ou retirer un lot après l'entrée (A6) | Les quantités du BL ne correspondent plus au stock. Une annulation ultérieure sort trop de boîtes |
| P3 | Modifier l'en-tête, ou changer le grossiste d'une commande déjà livrée, sans droit vérifié (A4, A7) | Par l'en-tête, la dette passe chez un autre grossiste. Par la commande, le BL est chez l'un et l'achat reste chez l'autre |
| P4 | Donner à un BL le numéro d'un autre BL du même grossiste (A4) | L'unicité est contrôlée à la création, pas à la modification. Les lots de deux BL se mélangent |
| P5 | Changer numéro ou grossiste sans mettre à jour les lots (A4, A5) | Une annulation ultérieure ne retrouve plus les lots : ils restent actifs |
| P6 | Un BL avec frais d'expédition ne peut plus être modifié (A4) | Le HT contient les frais, le contrôle ne compte que les lignes |
| P7 | Changer un prix, entrer ou supprimer un BL par les anciennes pages, encore présentes (A15) | Les nouvelles protections seraient contournées |

Ces portes ne s'ouvrent pas par les boutons habituels. Il faut un compte connecté et un peu de savoir-faire technique, ou un écran resté ouvert pendant qu'un collègue entre le BL.

**Trois faits utiles pour la suite (constaté).**

- Les états n'emploient pas la même date : le contrôle des achats suit la date du BL, le tableau de bord suit par défaut la date d'entrée (A8).
- Ils ne comptent pas tous la même chose : montant facturé pour les uns, quantité reçue × prix pour les autres (A18).
- La marge du Pilotage est calculée avec le prix d'achat **actuel** de la fiche. Tout changement de prix, avec ou sans rectificatif, déplace donc la marge des mois passés (A9).

## 3. Les cas réels

| N° | Cas | Exemple | Bonne réponse |
|---|---|---|---|
| 1 | Quantité mal tapée | 50 au lieu de 5, à 1 000 F. Stock avant 3, puis 53. 6 vendues, reste 47 | Rectificatif −45 boîtes et −45 000 F. Stock 2, comme au rayon (3 + 5 − 6) |
| 2 | Unités gratuites oubliées | 100 payées à 800 F, 10 gratuites non saisies. Stock vide avant, rien de vendu | +10 boîtes, dette inchangée (80 000 F). Prix moyen : 800 → 727 F |
| 3 | Prix d'achat faux | 50 boîtes à 1 200 F au lieu de 1 020 F. Stock vide avant, 20 vendues depuis | Dette −9 000 F : 5 400 F sur les 30 boîtes en stock, 3 600 F en gain du jour sur les 20 vendues |
| 4 | Numéro inversé | 45827 au lieu de 45872 | Correction sur place, unicité vérifiée, lots suivis |
| 5 | Date fausse | BL du 30/11 daté du 02/12, novembre arrêté | Date conservée, mention ajoutée. Dans le même mois : correction sur place |
| 6 | Mauvais grossiste | 250 000 F chez A au lieu de B | −250 000 F chez A, +250 000 F chez B, le stock ne bouge pas |
| 7 | BL déjà payé | Payé 300 000 F, 40 000 F de trop | « À récupérer chez le grossiste : 40 000 F ». Le règlement n'est pas touché, aucune espèce ne sort |
| 8 | Inventaire passé depuis | 20 saisies, 12 reçues, l'inventaire a déjà retiré 8. Prix 2 500 F | −20 000 F de dette seulement : les 8 boîtes ont déjà été retirées. Si l'inventaire n'en avait retiré aucune, il faudrait recompter |
| 9 | Produit livré, oublié | 6 boîtes à 3 000 F | Ligne ajoutée : +6 boîtes, +18 000 F |
| 10 | Mauvais produit | 10 boîtes du 500 mg saisies en 1 g | −10 sur l'un, +10 sur l'autre, différence de prix sur la dette |
| 11 | Lot ou péremption faux | 03/2027 au lieu de 03/2028 | Correction sur place. Date repoussée : validation, car on pourrait vendre un périmé |
| 12 | Facturé mais jamais livré | 100 facturées et saisies, 95 dans le carton, à 1 000 F | Stock −5. La dette reste à 100 000 F tant que le grossiste n'a pas donné son avoir de 5 000 F : c'est une réclamation |
| 13 | TVA fausse | 1 800 F au lieu de 18 000 F | Rectificatif de +16 200 F de TVA, sans effet sur le stock |

Le **prix de vente** ne se corrige pas par le BL après l'entrée : il se change dans la fiche article, qui garde déjà son historique.

## 4. Les solutions comparées

| | A. Modifier sur place, avec historique | B. BL rectificatif | C. Annuler et ressaisir |
|---|---|---|---|
| Principe | On change les chiffres du BL, une trace garde l'ancien | Le BL reste, un second document porte la différence | On sort tout, on ressaisit tout |
| Avantages | Simple, un seul document | Honnête et lisible. Les achats des mois passés ne changent pas. Prêt pour la comptabilité | Existe déjà. Bon quand tout est faux |
| Risques | Réécrit le passé. Mouvement de stock ≠ BL. PDF déjà imprimé ≠ écran | Tous les états doivent compter le rectificatif | 60 lignes ressaisies pour une erreur. Impossible si des boîtes sont vendues. Aujourd'hui, efface l'achat du mois passé |
| Fraude | Facile à noyer dans l'historique | Visible : un document, un auteur, un motif | Une ressaisie peut cacher une ligne changée |
| Effort | Moyen | Grand | Moyen, pour la rendre sûre |

**Choix proposé :** B pour tout ce qui touche au stock ou à l'argent ; A pour le numéro, la date du même mois et les lots ; C seulement si le BL entier est faux et si aucun de ses produits n'est sorti depuis l'entrée. Sinon, rectificatif.

## 5. La solution recommandée

### Règles

1. **Avant l'entrée** : correction directe, tracée. La suppression demande un motif et laisse une trace.
2. **Après l'entrée** : un rectificatif daté du jour, avec **son propre numéro**, qui ne change jamais (par exemple RB-2026-0012). Il est lié au BL même si le numéro du BL est corrigé ensuite.
3. **L'écart se calcule sur la situation du moment**, pas sur l'origine. BL 50, premier rectificatif −45 : il reste 5. Si la bonne valeur est 4, le second fait −1. Une seule demande à la fois par BL.
4. **Un rectificatif ne se modifie pas.** S'il est faux, on en fait un autre.
5. **Le stock ne devient jamais négatif**, et la quantité nette ne descend jamais sous les boîtes déjà retournées ou réclamées.
6. **On ne corrige pas deux fois.** Si un inventaire du même rayon a déjà retiré l'écart, on corrige l'argent seulement. S'il ne l'a pas retiré, ou pas en entier, on recompte d'abord.
7. **Boîtes vendues** : le programme ne sait pas de quelle livraison vient une boîte vendue. Convention proposée : les plus anciennes sortent d'abord.
8. **La réserve n'est jamais touchée d'office.** Si les boîtes à retirer y sont, l'écran demande de les redescendre d'abord.
9. **Aucun règlement n'est modifié** et aucune espèce ne sort. Un trop-payé devient une **somme à récupérer**, suivie jusqu'à l'avoir ou au remboursement. Le programme ne sait pas le faire aujourd'hui : il affiche zéro (A16).
10. **Un mois arrêté ne change plus.** Le rectificatif compte dans le mois du jour, l'annulation complète aussi. Il faut pour cela corriger le calcul de la marge (décision 10).

### États permis ou refusés

| État du BL | Rectificatif |
|---|---|
| Pas encore entré | Sans objet : correction directe |
| Entré, non payé, non pointé | Permis |
| Entré, payé en partie ou en tout | Permis, avec validation |
| Pointé sur le relevé du grossiste | Permis, avec validation. Le BL redevient « à repointer », l'ancien pointage reste écrit |
| Retour ou avoir en cours sur la même ligne | Refusé pour cette ligne : terminer ou annuler le retour d'abord |
| Inventaire en cours sur le produit | Refusé : clôturer l'inventaire d'abord |
| Annulé | Refusé |

### Droits et validation

- **Rectifier un BL** : droit nouveau, distinct de la création du BL et de l'entrée en stock.
- **Valider une rectification** : second droit, pour le titulaire ou l'adjoint. Le demandeur ne valide pas. La personne qui a entré le BL non plus. Seule exception : le titulaire (décision 5).
- **Sans validation** si tout est réuni : BL de moins de 48 h, ni payé ni pointé, aucune baisse de quantité, prix en hausse de 10 % au plus, écart cumulé de 25 000 F au plus.
- **Avec validation** dans tous les autres cas. La demande attend, le stock ne bouge pas. C'est le fonctionnement déjà connu des retours fournisseurs en attente (A14).

**Comment se compte l'écart.** On additionne les écarts de chaque ligne sans les compenser : +120 000 F et −118 000 F font 238 000 F, pas 2 000 F. Les boîtes gratuites comptent à leur prix d'achat habituel. Le cumul réunit les rectificatifs du BL **et** ceux de la même personne sur 30 jours, demandes en attente comprises.

### L'écran, pas à pas

1. Dans « État de contrôle des achats », cliquer l'icône **Rectifier** du BL. Une page s'ouvre à la place de la liste, sans fenêtre surgissante.
2. Répondre à **« Que s'est-il passé ? »**. La réponse est aussi le motif : *erreur de saisie* ; *facturé mais jamais livré* ; *prix ou montant différent sur la facture* ; *produit oublié ou échangé* ; *mauvais grossiste*. Les choix *renvoyé au grossiste* et *disparu ou cassé* mènent au retour et à l'ajustement.
3. Saisir seulement la valeur juste. À gauche, l'origine et la situation actuelle.
4. Lire le bandeau **Avant · Après · Écart** : stock, montant, reste à payer. Il signale ce qui gêne : « 6 boîtes sorties depuis », « inventorié le 12/12 ».
5. Écrire un commentaire et le numéro de la facture ou de l'avoir du grossiste, s'il existe.
6. Cliquer **Enregistrer**. Le bouton devient « Confirmer : −45 boîtes, −45 000 F ». Cliquer de nouveau. Si une validation est nécessaire, il dit « Demander la validation ».
7. Le valideur voit la même page et choisit **Valider** ou **Refuser**, avec un motif. Tout est revérifié à cet instant.

**Chemin court** pour un numéro ou une date : l'icône crayon actuelle. Corriger, choisir le motif, écrire une phrase, confirmer. Le crayon ne changera plus ni la TVA ni le grossiste : cela passe par le rectificatif.

### La trace

Une ligne par opération : quoi, avant, après, qui, quand, quel poste, motif, commentaire, BL d'origine, valideur, pièce du grossiste. Le journal enregistre déjà le poste et l'adresse quand le navigateur les donne (A12) : c'est un indice, pas une preuve d'identité. L'onglet « Modifications des BL » existe : il montrera aussi les rectificatifs.

### L'explication d'un écart de réception (décision déjà prise)

Vous avez décidé le 22/12 que la quantité pointée et l'explication d'un écart restent modifiables et effaçables après l'entrée en stock. **Ce choix tient** : ni l'une ni l'autre ne change le stock ou la dette.

Mais il ouvre un contournement. Aujourd'hui, une nouvelle quantité pointée remplace l'ancienne, qui est perdue ; seuls le dernier auteur et la dernière date restent (constaté, A17). Un employé peut donc passer le pointage de 50 à 45, puis demander un rectificatif de −5 qui semble justifié.

Proposition, sans revenir sur votre décision : garder chaque ancienne valeur, avec l'auteur, l'heure et le poste ; montrer dans le rectificatif le pointage **tel qu'il était à l'entrée en stock**, puis ses changements ; exiger la validation si le pointage a changé depuis l'entrée.

### Les effets

| Où | Effet |
|---|---|
| Stock du rayon et mouvements | Un mouvement « Rectification de BL » seulement si des boîtes entrent ou sortent, daté du jour, à l'emplacement de l'entrée |
| Prix moyen | Corrigé pour les boîtes encore en stock, avec le stock d'avant et les arrondis. La part des boîtes vendues est écrite à part, sans toucher aux ventes |
| Prix d'achat | Celui de la fiche : seulement si ce BL est la dernière entrée du produit. Celui du grossiste : si c'est sa dernière livraison (A19) |
| Lots | Le lot du BL suit la quantité. Une baisse ne dépasse pas ce qui reste dans le lot |
| Dette, règlements, relevé | Reste à payer = net − déjà payé |
| Retours et avoirs | « Facturé mais jamais livré » ouvre une réclamation « manquant », sans deuxième sortie de stock. Le programme le fait à la réception, une seule fois par BL (A11) : il faut l'étendre aux découvertes tardives |
| Commandes et suggestions | La commande ne se rouvre pas. La suggestion du produit est recalculée |
| BL joints | Le programme lie un BL à une commande et n'a pas de notion de BL joints. Chaque BL se rectifie seul |
| États d'achats | Le rectificatif compte à sa date, dans le montant facturé et dans le montant reçu. Une ligne « dont rectifications » l'explique |

## 6. Les malversations et leurs garde-fous

| Malversation | Ce qui l'empêche | Ce qui la rend visible |
|---|---|---|
| Baisser la quantité après avoir sorti des boîtes | Validation d'une autre personne pour toute baisse | Quantité pointée à l'entrée affichée à côté. Rapport par personne |
| Changer d'abord le pointage ou l'explication, puis baisser la quantité | Validation. Le pointage d'origine sert de référence | Historique du pointage et de l'explication |
| Passer par un ajustement pour éviter la rectification | Droit d'ajustement déjà distinct | Le rapport réunit rectifications, ajustements négatifs et retours, par produit et par personne |
| Ajouter de fausses unités gratuites pour couvrir un manque | Comptées à leur prix d'achat dans le seuil | Rapport des gratuités |
| Garder les unités gratuites | **Aucun contrôle informatique ne suffit** : il faut compter sans voir la quantité attendue, puis comparer à la facture | Rapport des gratuités par grossiste, avec les baisses inhabituelles |
| Gonfler le prix d'achat, avec partage | Validation si la hausse dépasse 10 % du dernier achat | Alerte au titulaire. Comparaison au relevé du grossiste |
| Gonfler la TVA (libre aujourd'hui) | TVA recalculée produit par produit, selon son taux. Tout écart au-delà des arrondis : validation | Trace et relevé |
| Antidater un BL | Mois arrêté intouchable. Date future déjà refusée | Écart entre date du BL et date de saisie (déjà calculé) |
| Changer de grossiste pour payer un complice | Validation toujours exigée. Refusé si le BL est payé | Deux écritures liées, une chez chacun |
| Créer un faux BL, puis le payer | Un BL non pointé sur le relevé est signalé au moment du règlement | BL jamais pointés après 45 jours |
| Entrer deux fois la même livraison | Numéro unique, aussi à la modification | Même grossiste, même date, même montant : signalé |
| Annuler un BL dont une partie a disparu | Annulation refusée si un produit est sorti depuis l'entrée, ou si le BL est payé | Liste des BL annulés (existe) |
| Repousser une péremption | Validation | Liste des péremptions corrigées |
| Découper en petites corrections | Seuil calculé sur le cumul | Nombre par personne et par mois |
| Entente entre demandeur et valideur | **Rien ne l'empêche** : la règle des deux personnes la rend seulement plus difficile | Tableau « qui demande, qui valide », lu par le titulaire |
| Utiliser le compte d'un collègue | Le valideur ressaisit son code personnel, comme dans le rapport sur l'annulation d'un règlement | Poste et heure dans la trace |

**Pourquoi cela reste léger.** Les petites corrections du jour passent seules. Un numéro se corrige en quelques gestes. Une demande en attente n'empêche ni de vendre ni de recevoir. Le titulaire règle les seuils.

## 7. La contre-réflexion de Codex

Codex a d'abord réfléchi seul, sans voir ma conclusion (`RETOUR_1.md`). Il arrive à la **même solution** : correction directe avant l'entrée, rectificatif après, annulation en dernier recours. Il a ensuite attaqué ce rapport avec 20 objections (`RETOUR_2.md`). Je les ai toutes relues, et vérifié dans le code celles qui s'appuient sur lui.

**Ce qui a changé grâce à lui**

- **La marge des mois passés bougeait encore** (objection 2). Remède ajouté : décision 10.
- **L'annulation complète effaçait l'achat** (4). Elle devient une opération du jour.
- **Deux rectificatifs pouvaient corriger deux fois** (6). L'écart part de la situation du moment, plus de l'origine.
- **Un inventaire passé ne prouve pas que l'erreur est corrigée** (7). On vérifie ce qu'il a retiré.
- **On ne sait pas de quel BL vient une boîte vendue** (1). Convention écrite, annulation plus stricte.
- **Le seuil se contournait** par des écarts qui se compensent ou des gratuités à 0 F (13, 14). Tout est additionné et valorisé.
- **TVA trop permissive** (16), **numéro du rectificatif** lié à celui du BL (17), **protections livrées trop tard** (20) : corrigés.

Les objections 3, 5, 8 à 12, 18 et 19 ont précisé le trop-payé, les anciennes pages, les manquants, les prix et les mots trop forts.

**Désaccords restants**

- **Validation.** Dans sa première réflexion, Codex la demande pour toute correction de quantité ou de prix. Je garde le seuil : sinon les équipes reviendront à l'ajustement. À vous de trancher (décision 3).
- **Titulaire seul.** Codex préfère laisser la demande attendre. J'accepte qu'il valide lui-même, avec une mention visible (décision 5).
- **Fenêtre de correction.** Codex en proposait une. Écartée : la règle de Prestige est la page en place.
- **Sept droits distincts.** Écartés : deux suffisent, plus simples à attribuer.

## 8. Les liens avec les trois autres sujets

- **Annulation d'un règlement.** Rectifier un BL n'annule jamais un règlement. Si le paiement est faux, on l'annule d'abord par son propre chemin. L'annulation d'un règlement fournisseur existe déjà et laisse les deux mouvements de caisse (A10). Il lui manque un motif. **Une différence à trancher** : le rapport sur ce sujet demande d'annuler le règlement avant de baisser un BL payé. Je préfère garder un paiement réellement fait et suivre la somme à récupérer (décision 8).
- **Mode de règlement.** Aucun lien direct : changer WAVE en espèces ne change ni le BL ni son reste à payer.
- **Comptabilité.** Le BL et chaque rectificatif donnent chacun leur écriture : achat, TVA, dette du grossiste. Le rectificatif porte la date du jour et renvoie au BL. La date « mois arrêté » doit être **la même** pour les quatre sujets. Aucune n'existe aujourd'hui dans le programme.
- **Principes communs.** Tous respectés, avec une précision : numéro, date du même mois et lot se corrigent sur place, l'ancienne valeur restant dans la trace.

## 9. Les décisions à prendre

**1. Fermer les portes ouvertes sans attendre le reste ?**
Oui : protection rapide, écrans presque inchangés. Non : les garde-fous seraient contournables. **Je recommande oui.**

**2. Comment corriger un BL entré ?**
a) Rectificatif. b) Sur place avec historique : plus rapide à faire, mais réécrit les mois passés. c) Annuler et ressaisir : rien à créer, mais impossible dès qu'une boîte est vendue. **Je recommande a.**

**3. Quelles corrections demandent une deuxième personne ?**
a) Selon le risque, comme au chapitre 5. b) Toutes : plus sûr, plus lourd. c) Aucune, alerte seulement : léger, mais on découvre après coup. **Je recommande a.**

**4. Quels seuils ?**
Proposés : 25 000 F, 48 heures, hausse de prix de 10 %. Plus bas : plus de validations. Plus haut : plus de risques. **Je recommande de commencer ainsi, réglable, et de revoir après un mois.**

**5. Le titulaire seul à l'officine peut-il valider sa propre demande ?**
Oui, avec la mention « validé par lui-même » : évite un blocage. Non : contrôle strict. **Je recommande oui, pour le titulaire seulement.**

**6. Produit inventorié depuis l'entrée ?**
a) On corrige l'argent seul si l'inventaire a déjà retiré l'écart, sinon on recompte. b) On refuse tout : simple, mais la dette reste fausse. **Je recommande a.**

**7. Qui arrête un mois ?**
a) Le titulaire, par un bouton. b) Automatique, le 10 du mois suivant. c) Pas d'arrêt : les chiffres passés peuvent bouger. **Je recommande a, commun aux quatre sujets.**

**8. BL déjà payé ?**
a) Rectificatif permis, avec somme à récupérer : le paiement réel reste écrit. b) Refusé tant que le règlement n'est pas annulé : plus simple à construire, mais on annule un paiement qui a bien eu lieu. **Je recommande a**, sauf pour un changement de grossiste : b.

**9. Garder l'historique du pointage et de l'explication d'un écart ?**
Ils restent modifiables, comme décidé. a) Avec historique : le pointage reste une preuve. b) Sans : plus simple, mais on peut arranger le pointage avant une rectification. **Je recommande a**, dès la réalisation de la demande 89.

**10. Calculer la marge avec le prix d'achat enregistré à la vente ?**
Aujourd'hui, elle suit le prix actuel de la fiche. Oui : les mois passés ne bougent plus, mais les marges affichées changeront une fois. Non : un mois arrêté bougera encore. **Je recommande oui.**

## 10. Les lots et les tests

| Lot | Contenu | Effort |
|---|---|---|
| 0 | Prouver puis fermer les portes P1 à P7, sur tous les chemins : écrans, mobile, entrée en lot, anciennes pages. Annulation complète datée du jour | Moyen |
| 1 | Le socle : droits, motifs, trace, validation, alerte, mois arrêté, marge. Correction du numéro, de la date et du lot | Moyen |
| 2 | Rectificatif de quantité, gratuités, lignes, prix et TVA. BL payés ou pointés encore refusés | Grand |
| 3 | BL payés ou pointés, somme à récupérer, mauvais grossiste, réclamation tardive | Moyen |
| 4 | Rapport mensuel du titulaire | Petit |

**Tests prévus.** Chacun échoue d'abord, puis passe :

- **Rapprochement** : montant facturé et montant reçu, chacun identique ligne par ligne dans l'état de contrôle, le PDF, l'export, le pointage, les règlements, le relevé, le tableau de bord, le suivi des mouvements et la base.
- **Cohérence**, sur des milliers de cas tirés au hasard : net = origine + rectificatifs ; stock jamais négatif ; part en stock + part vendue + arrondi = écart total ; reste à payer − somme à récupérer = net − payé.
- **Bilan** : un rectificatif laisse un document, un mouvement par produit dont la quantité change, une écriture d'achat si le montant change, et une trace. Un refus ne laisse rien d'autre que la demande refusée.
- **Écran complet** à 1280 × 600, 1366 × 768 et 1920 × 1080. Deux postes qui rectifient le même BL en même temps.

## Annexe : les preuves

Fichiers dans `src/main/java/rest/service/impl/`, sauf indication. « Constaté » : le code dit cela. « Suspecté » : la conséquence n'a pas été reproduite par un test.

| N° | Constat | Preuve |
|---|---|---|
| A1 | Prix d'une ligne modifiable avant l'entrée ; refusé après ; session exigée, pas de droit | `OrderServiceImpl.java:885` ; route `rest/CommandeRessource.java:693-706` |
| A2 | Suppression d'un BL : lignes, lots et BL effacés, commande rouverte ; ni session relue, ni droit, ni état, ni trace dans ces méthodes. Le filtre commun exige une session | `rest/CommandeRessource.java:685-691` ; `OrderServiceImpl.java:2224-2262` ; `filter/AuthenticationFilter` |
| A3 | Entrée en stock : droit `P_ENTREE_EN_STOCK`, stock du rayon, prix moyen, fiche, mouvement, achat daté du BL | `CommandeServiceImpl.java:237` et suivantes, `976` ; `PmpReception.java:31-41` ; `TransactionServiceImpl.java:280-309` |
| A4 | Modification de l'en-tête : session seule, caractères du numéro contrôlés mais pas le doublon, HT = somme des lignes, TVA libre, date de l'achat réécrite, trace avant / après | `rest/EtatControlBonResource.java:289-298` ; `EtatControlBonServiceImpl.java:975-1052`, `1153` ; droit à l'écran seul : `webapp/general/app/view/commandemanagement/etats/EtatControleManager.js:93-95` |
| A5 | Retour complet : stock moins quantité reçue sans contrôle du disponible, des retours partiels ni du règlement ; achat supprimé ; lots cherchés par numéro et grossiste | `RetourFournisseurServiceImpl.java:419-478`, `551-557` ; `MvtProduitServiceImpl.java:2169-2195` ; droit : `rest/RetourFournisseurRessource.java:551` |
| A6 | Unités gratuites et retrait de lot : aucun droit ni état contrôlés. Ajout de lot : droit contrôlé, état non | `rest/CommandeRessource.java:742-756`, `798-803` ; `OrderServiceImpl.java:2563`, `2643`, `3152` |
| A7 | Changement de grossiste de la commande : ni droit ni état | `rest/CommandeRessource.java:623-631` ; `OrderServiceImpl.java:1966-1990` |
| A8 | Dates des états : date du BL (contrôle des achats, balance) ; date d'entrée (Pilotage, tableau de bord par défaut) | `BalanceServiceImpl.java:447` ; `PilotageSql.java:92`, `149` ; `TableauBordServiceImpl.java:229` |
| A9 | Marge par mois : prix d'achat actuel de la fiche × quantités vendues. La ligne de vente garde pourtant le prix du jour | `PilotageSql.java:75-84` ; `SalesServiceImpl.java:2400` |
| A10 | Règlement fournisseur et son annulation, original conservé | `achats/ReglementFournisseurServiceImpl.java:365`, `610-667` |
| A11 | Retour des manquants sans sortie de stock, un seul par BL, et seulement pour un BL entré « au reçu » | `ManquantsReceptionService.java:32-35`, `139-165` |
| A12 | Trace : poste, adresse et application complétés s'ils sont connus ; le nom du poste est déclaré par le navigateur | `src/main/java/dal/TEventLog.java:98-109` ; `src/main/java/util/ContexteRequete.java:20-68` |
| A13 | Modèle d'écriture inverse avec motif de liste, commentaire et lien à l'origine | `annulation/AnnulationStockService.java` ; `annulation/RegleAnnulationStock.java` |
| A14 | Double validation déjà en service pour les retours | `RetourAttenteService.java` |
| A15 | Anciennes JSP de prix, de clôture et de suppression de BL encore présentes, sans droit. Non essayées | `webapp/webservices/commandemanagement/bonlivraison/ws_transaction.jsp:78-145` |
| A16 | Effets d'un BL rectificatif à traiter : le règlement ramène à zéro un reste ou un montant négatif ; des états comptent les BL ou cherchent la dernière entrée | `achats/ReglementFournisseurRegles.java:70` ; `achats/ReglementFournisseurServiceImpl.java:189`, `508`, `844` ; `PilotageSql.java:195`, `662` ; `PrevisionCommandeServiceImpl.java:1038` ; `ProduitExtraInfoServiceImpl.java:306` |
| A17 | Quantité pointée remplacée sans garder l'ancienne ; dernier auteur et dernière date seulement ; droit contrôlé, état du BL non. Même code sur la branche des demandes 87 et 88 | `OrderServiceImpl.java`, `addBonItemCheckedQuantity` ; `rest/CommandeRessource.java:823-834` ; décision : `docs/notices/TRANSMISSION_MOBILE_2026-12-22_demande89.md`, branche `PRES-/demandes-87-88-2212` |
| A18 | Achats calculés sur le montant du BL, ou sur prix × quantité reçue ; contrôle du HT sur la quantité commandée | `PilotageSql.java:195`, `216` ; `EtatControlBonServiceImpl.java:1153` |
| A19 | L'entrée met à jour le prix de la fiche, le tarif et le prix chez le grossiste | `CommandeServiceImpl.java:502-509` |

**Mesures sur la base du poste** (22/12/2026, lecture seule) : 17 356 BL entrés, 4 annulés, aucun numéro en double chez un même grossiste, aucune commande avec plusieurs BL entrés. Depuis le 01/09/2026 : 1 075 BL, dont 41 d'un autre mois que leur saisie et 26 entrés plus de 7 jours après leur date. Aucun montant réglé n'y est enregistré : les cas « BL payé » sont donc raisonnés, pas observés. Sur 274 lignes de vente depuis le 01/11/2026, 272 portent leur prix d'achat.

**Non fait** : aucun test, aucune construction, aucune écriture en base.
