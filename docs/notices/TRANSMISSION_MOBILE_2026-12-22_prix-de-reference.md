# Transmission au mobile : prix et taux de référence en vente assurance

**Date** : 22/12/2026
**Destinataire** : session mobile (application qui fait les ventes assurance, `prestige_vente_app`).
**Statut** : demande du pharmacien. Les routes du § 3 existent et servent déjà au web. Celles du § 7 sont
livrées depuis le 22/12 au soir dans la version commune du serveur.

---

## 1. Le but, en trois lignes

Sur le web, la caissière peut corriger, pour **une ligne** et **une assurance**, le prix de référence et le taux de
prise en charge. Le téléphone doit permettre la même chose, avec les **mêmes règles** et les **mêmes montants**, sans
charger l'écran de vente et **sans rien changer** aux ventes qui n'en ont pas besoin.

**Règle d'or : le téléphone ne calcule aucune part.** Il envoie la saisie et affiche les montants rendus par le serveur.

## 2. Les mots

| Mot | Sens |
|---|---|
| Prix de référence | base de remboursement de l'assurance pour ce produit, à la place du prix de vente |
| Taux | part de cette base que l'assurance paie |
| Valeur par défaut | aucune référence : prix de vente de la ligne et taux du client. Affichée, **jamais envoyée** tant qu'on ne la change pas |
| Passe en premier | l'assurance paie 100 % de sa base avant les autres, **sur cette ligne et pour cette vente seulement** |

La saisie est gardée **sur la vente**. Elle ne va sur la **fiche article** qu'à la **clôture** : elle vaudra alors pour
les ventes suivantes. Le « passe en premier », lui, ne va jamais sur la fiche.

---

## 3. Ce que le serveur offre déjà (rien à développer côté serveur)

Session habituelle (cookie), mêmes en-têtes que les autres routes.

### 3.1 Savoir si la fonction est active

`GET v1/app-params/value/{clé}` → la valeur est dans `data` (texte, `"1"` = actif) :

| Clé | À 1 |
|---|---|
| `KEY_PRIX_REF_CAISSE` | la saisie existe. **À 0 : ne rien afficher du tout** |
| `KEY_PRISE_EN_CHARGE_TOTALE` | un taux mis à 100 % demande une confirmation (§ 5) |
| `KEY_PRIX_REF_BASE_PAR_TP` | chaque assurance est calculée sur sa propre base. N'influe que sur les montants rendus : ne pas s'en servir pour calculer |

À relire à chaque ouverture de l'écran de vente, sans cache durable : le pharmacien peut changer un réglage.
Lecture impossible = considérer la fonction comme inactive.

### 3.2 Lire les références

Deux moyens, au choix :

- **sans appel de plus** : chaque ligne de `GET v1/vente/deatails?venteId=…` porte `referencesTp` quand la fonction est
  active **et** que la vente est en assurance (type 2) ;
- `GET v1/prix-reference/vente/{venteId}` : `{success, data:[…], total}`, toutes les lignes ; **403** si la fonction est
  inactive.

Un élément, **par ligne et par assurance** :

| Champ | Sens |
|---|---|
| `detailId` | la ligne (`lgPREENREGISTREMENTDETAILID`) |
| `tpId` | l'assurance : **c'est lui qu'on renvoie** dans `tiersPayantId` |
| `compteTpId` | le compte du client chez cette assurance (= `compteTp` des tiers payants de la vente) |
| `libelle` | nom à afficher |
| `valeur`, `taux` | prix de référence et taux à afficher |
| `defaut` | `true` : aucune référence, valeurs par défaut |
| `premier` | `true` : cette assurance passe en premier, `taux` vaut 100 |
| `type`, `prixReferenceId` | informatifs |

### 3.3 Enregistrer une saisie

`PUT v1/prix-reference/vente/{venteId}/ligne/{detailId}`

```json
{ "tiersPayantId": "<tpId>", "valeur": 800, "taux": 80,
  "remiseId": "<remise de la vente ou null>",
  "tierspayants": [ { "compteTp": "<compteTpId>", "numBon": "…", "taux": 80 } ] }
```

- `valeur` et `taux` partent **toujours ensemble**, même si un seul a changé.
- `tierspayants` : **toutes** les assurances de la vente, la même liste que pour `POST v1/vente/net/assurance`. C'est le
  taux **de la vente**, pas celui de la ligne.
- **200** : `{success:true, reference:{…}, net:{…}}`. `net` a la même forme que la réponse de `net/assurance` : l'afficher
  tel quel, sans second appel.
- **200 avec `msgNet`** au lieu de `net` : la saisie est enregistrée, mais le net n'a pas pu être calculé. Afficher le
  message, puis redemander le net par le chemin habituel.
- **400** : refus, motif dans `msg`. **403** : fonction inactive. **401** : session absente.

### 3.4 Faire passer une assurance en premier (100 %)

`PUT v1/prix-reference/vente/{venteId}/ligne/{detailId}/premier`, même corps ; seul `tiersPayantId` compte pour la
ligne. Réponse `{success:true, net:{…}}`. **400** si une autre assurance passe déjà en premier.

Pour **revenir en arrière** : enregistrer un taux autre que 100 par la route du § 3.3.

---

## 4. Les règles à respecter

1. Vente **assurance** seulement : rien au comptant, ni en carnet, ni en dépôt.
2. Prix de référence : entier, de **5 au prix de vente de la ligne**. Taux : entier, de **5 à 100**. Vérifier sur le
   téléphone, le serveur revérifie.
3. Valeur inchangée : **ne rien envoyer**. Sinon une valeur par défaut deviendrait une vraie référence, puis irait sur
   la fiche article.
4. Un total de taux supérieur à 100 % **n'est pas une erreur** : avec des prix de référence différents, deux fois 80 %
   peut être normal. Ne jamais additionner les taux.
5. Le serveur limite chaque part à ce qui reste de la ligne. **Ne pas refuser** un taux au-dessus du reste : on garde
   la saisie et on prévient (décision du pharmacien du 22/12, § 7).
6. Une ligne sortie de l'assurance (payée au comptant) ne propose pas la saisie.
7. Aucun droit particulier : comme sur le web, qui saisit une vente assurance peut saisir une référence. Les droits de
   clôture ne changent pas.
8. Une **prévente** en assurance peut porter ces saisies : elles restent attachées à la vente jusqu'à sa clôture.
9. Ces routes ne vérifient pas si la vente est tenue par un autre poste : n'écrire que sur la vente **ouverte sur ce
   téléphone**.

### Exemples (ligne à 1 000, A = assurance principale à 80 %, sans prix de référence)

| Saisie pour B | A | B | Client |
|---|---|---|---|
| 20 % | 800 | 200 | 0 |
| 80 % | 800 | 200 (limitée au reste) | 0 |
| 100 % confirmé (« passe en premier ») | 0 | 1 000 | 0 |

---

## 5. L'écran : discret, et invisible quand il ne sert pas

**Ne pas recopier les colonnes du web** : deux colonnes par assurance ne tiennent pas sur un téléphone.

### 5.1 Dans la liste des produits

| Situation | Affichage |
|---|---|
| Fonction inactive, comptant, carnet, dépôt | l'écran d'aujourd'hui, **au pixel près** |
| Assurance, ligne aux valeurs par défaut | **rien de plus** sur la ligne |
| Ligne avec au moins une référence | une petite ligne sous le produit, par exemple « CNAM 80 % sur 800 » |
| Une assurance passe en premier | la même petite ligne : « CNAM passe en premier » |

L'entrée se fait par les **actions qui existent déjà** sur une ligne (celles de la quantité ou de la suppression) :
ajouter une action « Prise en charge ». Pas de nouveau bouton permanent, pas de nouvel onglet, pas de nouveau menu.

### 5.2 Le panneau « Prise en charge »

Il monte du bas de l'écran, pour **une** ligne :

```
DOLIPRANE 1000 · prix de vente 1 000 · qté 2
------------------------------------------------
CNAM       Prix de référence [ 1 000 ]  Taux [ 80 ] %
MUGEFCI    Prix de référence [ 1 000 ]  Taux [ 20 ] %
------------------------------------------------
(message : refus, avertissement ou confirmation)
[ Fermer ]                          [ Enregistrer ]
```

- Clavier numérique ; toucher un champ sélectionne sa valeur ; champs d'au moins 44 px de haut.
- Valeurs par défaut en gris, vraies références en couleur, comme sur le web.
- « Enregistrer » reste inactif tant que rien n'a changé. Il n'envoie **que les assurances modifiées**, l'une après
  l'autre, jamais en même temps. Au premier refus : arrêter, afficher `msg` et garder la saisie à l'écran.
- Pendant l'envoi : bouton inactif, pas de double envoi.
- Après succès : fermer le panneau, relire les lignes, afficher le net rendu, et revenir au même endroit de la liste.
- Le clavier ouvert ne doit cacher ni le champ, ni le message, ni « Enregistrer ».

### 5.3 Taux mis à 100 %

Seulement si `KEY_PRISE_EN_CHARGE_TOTALE` vaut 1 et si l'assurance ne passe pas déjà en premier. **Pas de fenêtre** : le
bouton « Enregistrer » devient « Confirmer : CNAM passe en premier », avec « Annuler » à côté. Rien n'est envoyé avant
la confirmation. Un double appui rapide ne doit pas confirmer.

Si le prix de référence a changé aussi : enregistrer d'abord le prix (§ 3.3, avec le taux **d'avant**), puis appeler
`premier`. Ne jamais envoyer 100 par la route du § 3.3 dans ce cas : il irait sur la fiche article.

Si `KEY_PRISE_EN_CHARGE_TOTALE` vaut 0, 100 est un taux comme un autre : route du § 3.3, sans question.

---

## 6. Ne rien casser

1. **Serveur ancien ou fonction absente** : `referencesTp` absent, 403 ou 404 → aucun affichage, aucun message d'erreur,
   la vente continue.
2. **Lecture tolérante** : un champ inconnu est ignoré, un champ absent n'est pas une erreur.
3. **Hors ligne** : l'action est désactivée (« Connexion nécessaire »). **Ne pas mettre ces saisies en file d'attente** :
   le montant dû en dépend.
4. **Pas de réponse (délai dépassé)** : ne pas supposer l'échec. Relire les lignes, comparer, puis laisser l'utilisateur
   recommencer. Renvoyer la même saisie est sans danger.
5. **Net périmé** : après une saisie, l'ancien net ne doit plus pouvoir servir à encaisser. Bloquer « Terminer la
   vente » jusqu'au nouveau net.
6. **Quantité, assurance ajoutée ou retirée, passage au comptant** : relire les lignes et le net par le chemin actuel.
   Ne pas conserver de copie locale des références. Au passage au comptant, le serveur efface saisies et « premier ».
7. **Clôture** : aucun champ à ajouter, le serveur reporte seul les saisies sur la fiche.
8. **Ticket** : aucun changement, il est produit par le serveur.
9. **Journaux** : ni nom de patient, ni numéro de bon.
10. **Rapidité** : aucun appel de plus à l'ouverture d'une vente au comptant ; en assurance, utiliser `referencesTp`,
    déjà présent dans les lignes.

---

## 7. Parts de chaque assurance sur la ligne : livré le 22/12 au soir

Décision du pharmacien du 22/12 : quand le taux saisi dépasse ce que les autres assurances laissent, **on garde le taux
et on prévient**. C'est maintenant dans la version commune du serveur (`integration`, commit `3032e0de8`). La forme
annoncée n'a pas changé. Une officine non mise à jour ne l'a pas encore.

- **La réponse du § 3.3 porte `parts`** : `[{ "tiersPayantId", "demande", "part", "plafonne" }]`, montants de la ligne.
  Si `demande` > `part` pour l'assurance saisie :
  « 80 % demandé, soit 800, mais il ne reste que 200 à payer sur cette ligne. »
  Si `plafonne` est vrai, ajouter « avant son plafond » : un plafond réduira encore la part sur la vente.
- **`POST v1/prix-reference/vente/{venteId}/ligne/{detailId}/parts`** : lecture seule, corps du § 3.3. Rend
  `{success:true, avant:[…], parts:[…]}`, même forme. `avant` : ce que chacune paie aujourd'hui. `parts` : ce qu'elle
  paierait si `tiersPayantId` passait en premier à 100 %. La confirmation du § 5.3 peut dire « MUGEFCI ne paiera plus
  rien (800 avant) ».
  - **403** : prise en charge totale inactive (`KEY_PRISE_EN_CHARGE_TOTALE` = 0). **400** : `tiersPayantId` absent.

**`parts` absent ou vide, ou route en 404** : garder l'affichage simple, sans erreur. La saisie est déjà enregistrée. Ne
pas calculer ces montants sur le téléphone pour remplacer le serveur.

---

## 8. Tests demandés

Écrire d'abord le test qui échoue, puis le code. Serveur d'essai uniquement, jamais une base de production.

**Non-régression (en premier)**

- vente comptant, carnet, et assurance avec `KEY_PRIX_REF_CAISSE` à 0 : écran et appels réseau identiques à avant ;
- serveur sans ces routes ni ces champs : la vente assurance va jusqu'au ticket.

**Rapprochement** : pour la même vente, net et part de chaque assurance identiques sur le téléphone, sur l'écran web, en
base et sur le ticket.

**Cas à couvrir**

| Cas | Attendu |
|---|---|
| Une, puis deux assurances ; quantité 1, puis 3 | montants du serveur affichés |
| Prix 4, prix > prix de vente, taux 4 ou 101, champ vide | refus sur le téléphone, rien d'envoyé |
| « Enregistrer » sans changement | rien d'envoyé, la fiche article reste intacte |
| B à 80 % quand A a déjà 80 % | saisie gardée, B limitée au reste |
| Deux prix de référence à 60 % du prix, taux 80 et 80 | accepté, aucun avertissement |
| 100 % : annuler, puis confirmer | rien d'envoyé, puis « passe en premier » |
| 100 % sur une 2ᵉ assurance de la même ligne | refus du serveur affiché |
| Retour de 100 à 30 | le « passe en premier » disparaît |
| Coupure pendant l'envoi | relecture, pas de double envoi, encaissement bloqué sans net à jour |
| Vente abandonnée | la fiche article ne change pas |
| Vente clôturée | la fiche reçoit prix et taux saisis, jamais le 100 % de « passe en premier » |
| Prévente faite sur le téléphone, encaissée sur le web | saisies présentes, mêmes montants |

**Ergonomie** : petit écran, grande police, une main, clavier ouvert, nom d'assurance long.

---

## 9. Ce qu'on attend en retour

1. La liste des écrans modifiés, avec une capture avant / après d'une vente **sans** référence : elles doivent être
   identiques.
2. Le résultat des tests du § 8.
3. Toute route ou tout champ qui ne répond pas comme écrit ici : **le signaler plutôt que le contourner** dans
   l'application.

## 10. Hors de cette demande

La gestion des références sur la fiche article, l'historique des prix de référence et les réglages restent sur le web.
Aucune règle de calcul ne change.
