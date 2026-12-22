# Corriger le mode d'un règlement

Rapport de réflexion, sujet 3 sur 4. 22/12/2026. Aucun code n'a été écrit.

Dans ce rapport : **constaté** = lu dans le code ou mesuré en base (preuves en annexe) ; **supposé** = probable, non vérifié ; **proposé** = mon avis. Un défaut de l'existant est dit **suspecté** tant qu'aucun test ne l'a prouvé.

## 1. L'essentiel

1. Aujourd'hui, on ne peut pas corriger seulement le mode d'un règlement. Il faut annuler et refaire la vente.
2. Ce détour change le numéro de la vente, fait sortir puis rentrer le stock, et peut changer le caissier. C'est trop pour une simple erreur de bouton.
3. Quand seul le nom du mode est faux, la correction ne doit toucher ni au stock, ni au total, ni au client.
4. **Je recommande deux règles, selon la caisse qui a encaissé.**
5. **Caisse encore ouverte** : le mode est corrigé sur la vente, et une fiche de correction garde l'avant et l'après. Le montant attendu du soir devient juste.
6. **Caisse déjà clôturée** : rien n'est modifié. Une correction datée du jour s'ajoute, liée à la vente. Elle explique l'écart d'origine sans toucher au tiroir du jour.
7. Le vrai danger est « espèces vers WAVE » : c'est le moyen le plus simple de cacher un vol d'espèces. Cette correction exige la référence du paiement mobile et l'accord d'un responsable.
8. Une référence peut être inventée. Seul le rapprochement avec le relevé de l'opérateur prouve que l'argent est arrivé.
9. On commence par les ventes au comptant et la part client des ventes assurance. Les règlements de différés puis de factures viennent ensuite.
10. Vous avez neuf décisions à prendre : partie 9.

## 2. Comment ça marche aujourd'hui

**Constaté dans le code**

- **Une vente écrit son mode à trois endroits** : la ligne de règlement, le mouvement de la vente et l'ancien enregistrement de règlement. Si on n'en corrige qu'un, les écrans se contredisent [A1].
- **Un règlement de différé ou de facture** écrit aussi à plusieurs endroits, mais pas les mêmes. Il n'a pas de ligne de règlement de vente [A2].
- **Une trentaine de lectures** utilisent ce mode : ticket, ticket Z, balance, gestion de caisse, clôture, tableaux de bord, listes et exports [A3].
- **À la clôture**, Prestige additionne les espèces du caissier et fige ce montant : c'est l'attendu. L'écart est le compté moins l'attendu. Négatif, il manque de l'argent [A4].
- **Après la clôture**, l'attendu figé ne bouge plus. La balance, elle, se recalcule à partir des ventes. Corriger une vente ancienne sur place les ferait donc diverger.
- **La référence du paiement mobile n'est pas enregistrée** pour une vente ordinaire [A7].
- **Le seul chemin actuel** est « Modifier la vente terminée » [A5]. La nouvelle vente est comptée chez celui qui la refait. L'annulation reste chez le caissier d'origine.
- **Suspecté** : le serveur ne semble pas vérifier le droit de modifier une vente terminée ; le droit sert à afficher le bouton [A5]. À prouver par un test, hors de ce sujet.

**Mesuré sur la copie de travail `laborex_v1_db`**

| Septembre 2026 | Règlements | Montant |
|---|---:|---:|
| Espèces | 16 058 | 89 433 978 F |
| WAVE | 4 972 | 27 928 443 F |
| Orange Money | 557 | 4 830 215 F |
| Carte | 42 | 1 354 200 F |
| MTN, Moov, Djamo, virement | 29 | 239 530 F |

Environ 5 % des ventes ont deux règlements. Du 1/07 au 19/10/2026, 560 caisses ont été fermées et **aucune n'a été validée**. Il faut donc déclencher la règle « après clôture » à la fermeture par le caissier, et non à la validation. Je n'ai pas pu mesurer combien d'erreurs de mode se produisent.

**Supposé, à confirmer** : les frais retenus par chaque opérateur (selon votre contrat), les comptes à utiliser (selon votre comptable) et la règle de la DGI pour un reçu déjà certifié.

## 3. Les cas réels

**Exemple de base.** Dans la journée : 150 000 F enregistrés en espèces, 40 000 F en WAVE. Une vente de 10 000 F, payée par WAVE, a été saisie en espèces. Le caissier compte 140 000 F.

| | Avant | Après correction |
|---|---:|---:|
| Espèces attendues | 150 000 | 140 000 |
| Compté | 140 000 | 140 000 |
| **Écart** | **−10 000** | **0** |
| WAVE | 40 000 | 50 000 |
| Total des ventes | 190 000 | 190 000 |

| Cas | Exemple | Ce qu'il faut faire (proposé) |
|---|---|---|
| WAVE saisi en espèces | Exemple ci-dessus | Correction avec référence et accord d'un responsable |
| Espèces saisies en WAVE | 10 000 F : il y a 10 000 F de trop au tiroir | L'attendu monte de 10 000 F ; l'écart revient à 0 |
| Un opérateur pour un autre | 5 000 F Orange au lieu de WAVE | Aucun effet sur le tiroir ; seuls les relevés mobiles changent |
| Chèque ou carte | 25 000 F carte saisis en chèque | Comme entre opérateurs, avec le numéro du reçu ; refus si le chèque est déjà remis en banque |
| Deux règlements | 12 000 F : 8 000 espèces + 4 000 WAVE, en réalité 5 000 + 7 000 | Déplacer 3 000 F ; le total reste 12 000 F |
| Monnaie rendue | Dû 8 500 F, le client envoie 10 000 F par WAVE et reçoit 1 500 F en billets | Ici, de l'argent est vraiment sorti. Corriger 8 500 F **et** enregistrer en même temps l'échange de 1 500 F (sortie espèces, entrée WAVE) ; sinon, refus |
| Un paiement mobile, deux ventes | 9 000 F WAVE pour 6 000 F (assurance) + 3 000 F (comptant liée) | Les deux ventes sont proposées ensemble ; leur total ne peut pas dépasser le montant payé |
| Ticket monnaie créé par la vente | Vente en espèces, 500 F gardés en ticket monnaie | Refus : il n'existe que pour une vente en espèces |
| Vente d'un collègue | Erreur vue par un autre caissier | Demande possible ; le responsable décide ; le caissier d'origine est averti |
| Caisse clôturée, écart déjà noté | Écart de −10 000 F hier | L'écart d'hier reste écrit ; « expliqué : 10 000, reste : 0 » s'ajoute |
| Frais de l'opérateur | 10 000 F payés, montant net versé plus faible | Garder 10 000 F ; les frais se traitent au rapprochement |
| Facture FNE déjà émise | Mode envoyé aujourd'hui : toujours « chèque » | Rien à changer aujourd'hui [A8] |

## 4. Les solutions comparées

| Solution | Avantages | Risques | Effort |
|---|---|---|---|
| **1. Modifier sur place, avec historique** | Tous les états deviennent justes sans être réécrits | Une fois la caisse clôturée, change le passé et contredit l'attendu figé | Moyen |
| **2. Écriture inverse + nouvelle écriture** | L'origine reste intacte ; bien pour la comptabilité | Caisse ouverte : lignes négatives sur le ticket et fausses « annulations » dans les listes [A10], sauf si tous les états lisent d'abord un journal des corrections. Datée du jour, elle peut fausser le tiroir du jour | Gros |
| **3. Annuler et refaire la vente** | Existe déjà | Nouveau numéro, stock remué, caissier changé, refus si la vente est facturée | Nul, mais mauvais outil |
| **4. Mélange 1 + 2 selon la caisse (recommandé)** | Attendu juste avant clôture, passé intact après | Deux règles à expliquer et à tester | Gros, découpé en lots |

La solution 3 reste utile quand il y a une autre erreur : produit, quantité, client ou prix.

## 5. La solution recommandée

### Les deux règles

**Règle A : la caisse qui a encaissé est encore ouverte.** C'est-à-dire : la vente est comptée par la caisse ouverte de son caissier, donc terminée après l'ouverture de cette caisse. Une vente du matin, dont la caisse est fermée, n'en fait pas partie, même si le caissier a rouvert une caisse l'après-midi. En cas de doute (vente redatée, par exemple), c'est la règle B. Prestige remplace le mode aux trois endroits, en une seule fois. Il crée une fiche de correction qui ne peut être ni modifiée ni supprimée. La vente affiche « Espèces, corrigé en WAVE ».

**Règle B : cette caisse est clôturée, ou le mois comptable est fermé.** La vente, l'attendu et l'écart d'origine ne changent pas. Une correction datée du jour s'ajoute : −10 000 F en espèces, +10 000 F en WAVE, total zéro. Elle n'entre dans **aucun tiroir ouvert** : l'argent ne bouge pas aujourd'hui.

> Pourquoi c'est important : le lendemain, l'attendu du jour est de 120 000 F et le tiroir contient 120 000 F. Si la correction d'hier entrait dans ce tiroir, l'attendu tomberait à 110 000 F et Prestige afficherait 10 000 F de trop.

**Un principe commun à préciser.** « La correction s'ajoute à l'origine » est respecté tel quel par la règle B. Avec la règle A, le mode affiché change, mais l'origine reste lisible dans la fiche. Je propose cette adaptation, car des lignes négatives rendraient le ticket et les listes de caisse illisibles.

### Et si l'opération change encore après la correction ?

| Ensuite, on veut… | Après la règle A | Après la règle B |
|---|---|---|
| Annuler la vente aujourd'hui | Annulée dans le mode corrigé | Annulée dans le mode **corrigé**, et non dans celui d'origine |
| Annuler à la date de la vente, ou « Modifier la vente terminée » | Comme aujourd'hui | Refusé : annuler à la date du jour, puis refaire |
| Rouvrir la caisse (annuler la clôture) | Comme aujourd'hui | La correction B reste attachée à la caisse. La vente ne peut plus passer en règle A : pas de double correction |

> Exemple : vente de 10 000 F en espèces, corrigée hier en WAVE (règle B), puis annulée. Espèces : +10 000 − 10 000 = 0. WAVE : +10 000 − 10 000 = 0. Avec le code actuel, l'annulation reprendrait le mode d'origine et laisserait −10 000 F en espèces et +10 000 F en WAVE. Il faut donc l'adapter. Si le client est remboursé en billets, l'échange est enregistré à part.

### Permis et refusé

| Situation | Réponse |
|---|---|
| Espèces, mobile, chèque, carte ou virement, entre eux | Permis |
| Vers ou depuis un différé, des points de fidélité ou un ticket monnaie | Refusé : ce n'est plus une erreur de mode |
| Vente annulée, en cours de modification, ou avec un traitement spécial de montant [A9] | Refusé, avec la raison |
| Paiement mobile confirmé par l'opérateur dans Prestige | Refusé, sauf vers l'opérateur qui a confirmé |
| Chèque déjà remis en banque ; vente avec retour ou avoir ; carnet et dépôt | Refusé dans les premiers lots |
| Montant, client, organisme ou facture faux | Refusé : autre outil |
| Plus de 7 jours, ou quatrième correction de la même opération | Refusé, sauf décision contraire (partie 9) |

### Les droits

- **Demander une correction** : un droit pour le caissier. **Valider une correction** : un droit pour le responsable. Aucun des deux ne vient avec le droit de vendre.
- Accord obligatoire si les espèces attendues baissent, si la caisse est clôturée, ou si la vente est celle d'un autre.
- Celui qui valide n'est ni le demandeur, ni le caissier de la vente. Dans une officine tenue par une seule personne, c'est permis, mais marqué « validé par la même personne ». Ces cas sont listés à part, pour un contrôle par le comptable.
- Sans accord nécessaire (par exemple Orange vers WAVE, sur sa propre caisse ouverte), la correction s'applique tout de suite.

### L'écran, pas à pas

1. Dans « Ventes terminées », ouvrir la vente et choisir « Corriger le mode ».
2. Un panneau s'ouvre **dans la page**. Il montre le numéro, l'heure, le montant et le mode actuel.
3. Choisir la ligne si la vente a deux règlements, puis le mode juste.
4. Choisir un motif : erreur de touche, client ayant changé d'avis, mauvais opérateur, autre. Un commentaire est demandé.
5. Saisir la référence si le mode juste est mobile, carte, chèque ou virement.
6. Lire l'effet en clair : « 10 000 F passent d'espèces à WAVE. Le total ne change pas. » Le caissier **ne voit pas** l'attendu.
7. Le bouton devient « Confirmer la correction ». Un second clic enregistre ou envoie la demande. Aucune fenêtre ne surgit.
8. Le responsable voit les demandes dans un nouvel écran « Corrections de mode ». Il accepte ou refuse, avec une raison.

Le caissier est averti de ses demandes en attente avant de clôturer, sans être bloqué. Ensuite, la demande passe sous la règle B. Tant que cette règle n'est pas livrée, la demande expire, avec la raison écrite.

### La trace

Chaque fiche garde : l'opération et son numéro, le montant, le mode avant et après, la référence, le motif et le commentaire, le demandeur, le valideur, les dates, le poste, la caisse d'origine et la règle appliquée. Une correction fausse se corrige par une autre fiche, jamais en effaçant la première.

### Où la correction se voit

| Endroit | Caisse ouverte (règle A) | Caisse clôturée (règle B) |
|---|---|---|
| Fiche et liste des ventes | Mode juste + « corrigé » | Mode d'origine + mode corrigé |
| Ticket réimprimé | Mode juste, « corrigé le… » | Mode d'origine et mention de la correction |
| Attendu et écart | Attendu juste à la clôture | Inchangés ; « expliqué » et « reste » ajoutés |
| Ticket Z, balance, listes de caisse | Mode juste | Jour d'origine inchangé + note ; correction au jour de saisie, sur une ligne à part |
| Tableaux de bord, rapport d'activité, exports | Mode juste | Même calcul que la balance |
| Liste « Corrections de mode » | Oui | Oui |

**Règle de calcul unique** : total d'un mode sur une période = règlements de la période + corrections **de la règle B** saisies dans la période. Celles de la règle A sont déjà dans les règlements : les ajouter les compterait deux fois. La somme des corrections, tous modes confondus, vaut toujours zéro. Les montants dû et encaissé ne changent jamais, arrondi compris. Seul « versé » devient égal au dû quand on quitte les espèces.

## 6. Malversations et garde-fous

| Ce qu'une personne peut faire | Garde-fou |
|---|---|
| Prendre 10 000 F d'espèces, puis passer la vente en WAVE : l'écart affiche 0 | Référence, accord d'un responsable, puis relevé WAVE : Prestige dit 50 000 F, WAVE dit 40 000 F |
| Inventer une référence | Format contrôlé ; preuve seulement au rapprochement ; état « référence non retrouvée » |
| Réutiliser une vraie référence | On saisit le montant du paiement ; blocage si les ventes liées à cette référence le dépassent |
| Passer par deux étapes : WAVE vers carte, puis carte vers espèces | Toute la suite des modes est affichée ; un paiement confirmé ne se corrige pas |
| Compter le tiroir, puis corriger juste ce qu'il faut pour tomber à zéro | L'attendu reste caché ; alerte si la correction arrive juste avant ou après la clôture, ou ramène l'écart pile à zéro |
| Corriger le billetage **et** le mode pour la même erreur | Les deux corrections affichées ensemble ; alerte au valideur |
| Corriger la vente d'un collègue pour lui créer un manquant | Accord obligatoire ; caissier d'origine averti |
| Découper en petites corrections | État par personne, avec nombre et total du mois ; trois corrections au plus par opération |
| Se valider soi-même, ou utiliser la session du responsable | Valideur différent ; poste et heure notés. Un mot de passe prêté reste un risque |
| Passer par « Annuler et refaire » pour éviter l'accord | Les changements de mode faits par ce chemin apparaissent dans le même état ; accord demandé dès que les espèces baissent, quel que soit le nouveau mode |
| Se tromper exprès dès la vente, sans rien corriger | Aucun garde-fou dans la correction : seul le relevé de l'opérateur le montre |

## 7. La contre-réflexion de Codex

Codex a d'abord réfléchi **sans voir mon avis** (`RETOUR_1.md`), puis il a attaqué ce rapport (`RETOUR_2.md`). J'ai relu chaque objection dans le code avant de décider.

**D'accord dès le premier tour, chacun de son côté** : ne pas refaire la vente ; figer dès la clôture par le caissier ; garder l'écart d'origine et l'expliquer à côté ; ne jamais toucher au tiroir du jour ; accord d'une autre personne quand les espèces sont en jeu ; délai de 7 jours.

| Objection de Codex | Décision | Ce qui a changé |
|---|---|---|
| 1. Ma règle de calcul comptait deux fois la règle A : 130 000 F au lieu de 140 000 F | **Retenue** : mon erreur | Seules les corrections B s'ajoutent |
| 2 et 3. Annuler une vente corrigée laisse de l'argent fictif | **Retenue**, confirmée dans le code | Tableau « Et si l'opération change encore » |
| 4. La caisse d'origine est mal identifiée | **Retenue en partie** : l'heure de la vente et celle de l'ouverture suffisent d'habitude | Règle A précisée ; règle B en cas de doute |
| 5. Une caisse clôturée peut être rouverte | **Retenue** | La correction B reste attachée, pas de double correction |
| 6. J'écarte trop vite la ligne inverse | **Écartée**, voir ci-dessous | Solution 2 mieux décrite |
| 7. Le règlement de facture suit un autre chemin | **Retenue** | Reste au dernier lot, avec sa propre étude |
| 8. Dû, encaissé, versé et arrondi diffèrent | **Retenue en partie** : ces différences existent déjà et la correction ne les crée pas | Montants dû et encaissé jamais modifiés |
| 9. La monnaie rendue est une vraie sortie d'argent | **Retenue** | Échange obligatoire en même temps |
| 10. Deux ventes liées corrigées à moitié | **Retenue** | Proposées ensemble |
| 11 et 12. Contournements par chèque ou par référence réutilisée | **Retenue** | Accord pour toute baisse d'espèces ; blocage au-delà du montant payé |
| 13. Chèque remis, avoir, retour, carnet | **Retenue** | Refusés dans les premiers lots |
| 14. Le premier lot dépendait du deuxième | **Retenue** | La demande expire ; état des corrections dès le lot 1 |
| 15. Références de lignes imprécises | **Retenue** | Annexe corrigée |

**Le désaccord qui reste.** Codex préfère un journal séparé dans tous les cas, sans jamais remplacer le mode. C'est plus pur. Mais il faut alors adapter toutes les lectures du mode avant la première utilisation. Une seule oubliée, et l'attendu ou un ticket est faux. Avec la règle A, elles sont justes tout de suite, et l'origine reste dans la fiche. Je garde donc la règle A. C'est le choix **c** de la décision 1.

## 8. Liens avec les autres sujets

- **Annuler un règlement de facture (sujet 2).** Si le montant, la facture et l'organisme sont justes et que seul le mode est faux : ici. Si le règlement n'aurait pas dû exister, ou si le montant, la facture ou l'organisme sont faux : sujet 2. Un règlement annulé ne se corrige plus. Un règlement corrigé puis annulé s'annule dans le mode **corrigé**.
- **Modifier un BL (sujet 1).** Pas de lien direct : un BL n'encaisse rien. Même forme de trace, de motifs et d'écran.
- **Comptabilité (sujet 4).** La correction donne une écriture du jour : débit WAVE 10 000 F, crédit caisse 10 000 F. Si le manquant avait déjà été passé en écart de caisse, c'est ce compte d'écart qu'il faut créditer. Le comptable doit confirmer ces comptes. Un mois fermé en comptabilité impose la règle B.
- **Commun aux quatre.** Une seule liste de motifs, une seule forme de trace, les mêmes mots pour les droits.

## 9. Les décisions à prendre

| N° | Question | Choix et conséquence | Ma recommandation |
|---|---|---|---|
| 1 | Quelle règle avant et après clôture ? | **a)** Les deux règles : passé intact. **b)** Toujours sur place : plus simple, mais le passé change. **c)** Toujours par un journal séparé (avis de Codex) : l'origine n'est jamais touchée, mais tous les états sont à adapter d'abord | **a** : l'attendu devient juste, et le passé reste intact |
| 2 | Qui valide « espèces vers mobile » ? | **a)** Un responsable, toujours. **b)** Seulement au-dessus d'un montant : plus rapide, mais on peut découper. **c)** Personne : la fraude devient facile | **a** : c'est la fraude la plus facile |
| 3 | Que faire si le responsable est absent ? | **a)** La demande attend et passe en règle B à la clôture. **b)** Le caissier applique, le responsable contrôle après | **a** : l'accord garde son sens |
| 4 | Un caissier peut-il corriger seul les autres cas, sur sa caisse ouverte ? | **a)** Oui, avec trace. **b)** Non : plus sûr, mais le responsable est souvent dérangé | **a** : aucun moyen d'y cacher des espèces prises |
| 5 | La référence mobile est-elle obligatoire ? | **a)** Obligatoire à la correction. **b)** Facultative : la preuve devient faible. **c)** Obligatoire aussi à chaque vente WAVE : meilleur contrôle, caisse plus lente | **a**, puis étudier **c** : sans référence, rien à rapprocher |
| 6 | Quel délai ? | **a)** 7 jours, réglable. **b)** Sans limite : souple, mais des écarts anciens peuvent être arrangés. **c)** Jour même : beaucoup d'erreurs vues trop tard | **a** : même délai que l'annulation datée |
| 7 | Quelles opérations d'abord ? | **a)** Ventes d'abord, puis différés, puis factures. **b)** Tout ensemble : plus long et plus risqué | **a** : c'est là que se trouvent presque tous les règlements |
| 8 | Demander aussi l'accord quand « Annuler et refaire » fait baisser les espèces ? | **a)** Oui : ferme le contournement. **b)** Non : visible seulement dans l'état | **a** : sinon l'accord se contourne |
| 9 | Construire le rapprochement avec le relevé de l'opérateur ? | **a)** Oui, juste après les ventes. **b)** Plus tard : le contrôle reste manuel | **a** : c'est la seule vraie preuve |

## 10. Les lots et les tests

| Lot | Contenu | Utilisable seul ? |
|---|---|---|
| 1 | Ventes comptant et part client assurance, un seul mode, caisse ouverte ; ventes liées ; droits, demande, accord, trace ; état du jour à comparer au relevé | Oui : une demande non traitée expire à la clôture |
| 2 | Caisse clôturée : correction du jour, écart expliqué, états, annulation et réouverture ensuite | Oui |
| 3 | Rapprochement avec le relevé de l'opérateur | Oui |
| 4 | Ventes à deux règlements | Oui |
| 5 | Règlements de différés, puis carnets et dépôts | Oui |
| 6 | Règlements de factures, après le sujet 2 | Oui |

- **Rapprochement** : la même correction est comparée sur la vente, le ticket, le ticket Z, la balance, la gestion de caisse, l'écart, les tableaux de bord, les exports et la base.
- **Cohérence** : milliers de cas tirés au hasard. Total avant = total après ; somme des corrections = 0 ; aucune part négative ; écart d'origine + expliqué = écart restant.
- **Bilan** : une correction laisse une seule fiche. Ni stock, ni numéro, ni client, ni date de vente ne changent. En règle B, l'attendu du jour et celui d'origine ne bougent pas. Vente corrigée puis annulée : zéro dans chaque mode.
- **Moments difficiles** : correction pendant la clôture, deux demandes ensemble, vente annulée pendant la demande, double clic, caisse rouverte, deux caisses le même jour, garde après minuit.
- **Droits** : chaque refus est vérifié sur le serveur, pas seulement par un bouton caché.
- **Écran** : parcours complet à 1280 × 600, 1366 × 768 et 1920 × 1080.
- Chaque test échoue d'abord sans la correction. Codex contre-vérifie avant toute fusion.

---

## Annexe : les preuves

Chemins sous `src/main/java/`. État du code au 22/12/2026.

**A1. Écriture du mode d'une vente**
- `rest/service/impl/VenteReglementServiceImpl.java:47-64` (un mode), `:82-99` (deux modes), `:67-79` (copie négative à l'annulation).
- `rest/service/impl/SalesServiceImpl.java:4282-4332` (deux règlements au plus : `:4290-4294`), `:3484-3505` (ancien enregistrement), `:3445-3482` (correspondance des identifiants).
- Piège : type et mode n'ont pas les mêmes numéros. Le type 10 est WAVE, mais le mode 10 est Orange et le mode 11 est WAVE.
- Carnets et dépôts : une copie de plus, `rest/service/impl/CarnetDepotServiceImpl.java:313, 792`.

**A2. Autres règlements**
- Différés : `rest/service/impl/ReglementServiceImpl.java:713-785` ; carnets : `:488-622`.
- Factures : `rest/ReglementFactureRessource.java:302-391` et `:435` (groupes), `bll/facture/reglementManager.java:1500-1945`, `:2008-2075`, `:2143-2163`, groupes `:2446-2457`, `:2606-2616`.

**A3. Lectures du mode**
- Ticket client : `rest/service/impl/GenerateTicketServiceImpl.java:2102-2165`, `:2571-2625`. Ticket Z : `:3612-3740`, `:3838-4140`.
- Balance : `rest/service/impl/BalanceServiceImpl.java:80-152`, `:1841-1862`.
- Caisse : `rest/service/impl/ListCaisseServiceImpl.java:74-150`, `:301-333` ; `rest/service/impl/CaisseServiceImpl.java:129-138`, `:1341-1438`, `:2485-2570` (mobile money).
- Tableaux de bord et rapports : `TableauBordServiceImpl.java:437-439`, `PilotageSql.java:102-107`, `StatCaisseRecetteServiceImpl.java:56-60`, `NotificationImpl.java:448`, `GardeServiceImpl.java:83`.
- Exports : `ErpServiceImpl.java:150-161`, `DonneesExploitationImpl.java:81-297`, `rest/report/excel/ListeCaisseExport.java`.
- Règle commune des ventes à deux modes : `rest/service/vente/PartsParMode.java:22-90`.

**A4. Clôture et écart**
- Calcul de l'attendu : `rest/service/impl/BilletageServiceImpl.java:78-81`. Clôture sous verrou, par le propriétaire seul : `:229-280`.
- Écart : `commonTasks/dto/ResumeCaisseDTO.java:235, 271` ; `rest/service/impl/caisse/AnalyseEcartsCaisse.java`.
- Correction du billetage, trois fois au plus : `rest/service/impl/caisse/CorrectionBilletageService.java`.

**A5. Modification d'une vente terminée**
- `rest/SalesRessource.java:1328-1333` et `rest/service/impl/SalesServiceImpl.java:6444-6492` : aucun contrôle de droit dans ces deux passages. Droit utilisé pour l'affichage : `rest/SalesStatsRessource.java:499`.
- Contre-passation : `SalesServiceImpl.java:6997-7100`. Caissier remplacé par celui qui termine : `:4100`, `:4630`. Refus : `:754-769`, `:895-918`.

**A6. Modèle à suivre** : l'annulation datée a déjà un droit, un motif, un délai réglable de 7 jours et une trace. `rest/MotifVenteRessource.java:130-185`, `SalesServiceImpl.java:447-625`, migration `V8.7.9`.

**A7. Référence mobile** : la table `paiement_mobile` (migration `V7.1.7`) garde une référence d'opérateur, mais elle est vide dans la base lue. Aucun champ de référence sur le règlement d'une vente (`dal/VenteReglement.java`).

**A8. FNE et ticket monnaie**
- `rest/service/fne/FneInvoice.java:14` : mode fixe « check ». Une branche non fusionnée (`PRES-/fne-b2c-ticket-ce9e88`) envoie le vrai mode. Après sa fusion, il faudra définir quoi faire d'un reçu déjà certifié et le vérifier auprès de la DGI.
- `rest/service/ticketmonnaie/TicketMonnaieService.java:78, 152, 234` : espèces seulement.

**A9. Montants marqués** : `rest/service/impl/FlagService.java:95-215` modifie des montants comptés en espèces sur certaines ventes. Corriger leur mode fausserait ce calcul. À signaler à la session comptabilité.

**A10. Points vérifiés après l'attaque de Codex**
- Une annulation recopie en négatif les règlements présents sur la vente : `SalesServiceImpl.java:1159, 4338-4340, 7032`, `VenteReglementServiceImpl.java:67-79`. Elle suit donc la règle A, mais ignorerait une correction B.
- L'annulation datée et la modification écrivent au jour de la vente : `SalesServiceImpl.java:1243-1276`, `:7091-7097`.
- Rouvrir une caisse efface le billetage et le résumé, puis la clôture recalcule tout : `CaisseServiceImpl.java:695-735`. Refusé si la caisse est validée.
- Lignes négatives : imprimées sur le ticket (`GenerateTicketServiceImpl.java:2117-2129`) et vues comme annulations (`ListCaisseServiceImpl.java:354-356`).
- La clôture lit l'encaissé, certaines listes lisent le dû : `ListCaisseServiceImpl.java:347-352`, `GardeServiceImpl.java:81-83`.
- Ventes liées créées ensemble : `SalesServiceImpl.java:4062-4081, 4141-4155`.
- Date de vente modifiable : `SalesServiceImpl.java:7904-7963`.
