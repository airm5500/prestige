# Correction du mode d’un règlement — avis indépendant

**Je recommande une correction financière tracée, sans refaire la vente.** Elle doit pouvoir rectifier une erreur de saisie sans modifier les médicaments délivrés, le chiffre d’affaires ni la dette du client.

Aucun des principes communs proposés ne doit être abandonné. Il faut toutefois distinguer la caisse physique, le rapprochement des paiements et la comptabilité.

Relecture sur fichiers uniquement. Aucun code modifié, aucun build, aucun test, aucune consultation de base. Les défauts évoqués sont suspectés.

## 1. Constaté — Où Prestige enregistre le règlement

Le mode de paiement existe à plusieurs endroits. Changer un seul champ serait insuffisant.

| Opération | Écritures et preuves |
|---|---|
| Vente comptant | Règlement principal, transaction financière et détail par mode. `SalesServiceImpl.java:4622-4626,4654-4662` |
| Vente assurance | Même organisation pour la part encaissée du client. `SalesServiceImpl.java:4091-4096,4124-4130` |
| Paiement mixte | Deux lignes de règlement, avec leur montant respectif. `SalesServiceImpl.java:4297-4332` |
| Règlement de différé | Règlement, mouvement de caisse et transaction. Plusieurs parcours existent, notamment individuel et global. `ReglementServiceImpl.java:357-377,637-656,757-765,866-874` |
| Carnet dépôt | Mode également inscrit sur le règlement du carnet. `ReglementServiceImpl.java:524,548-551,611` |
| Facture individuelle | Dossier de règlement, règlement, mouvement de caisse, transaction de caisse et transaction financière. `reglementManager.java:1527,1919-1930,2034,2061,2104,2163,2690` |
| Factures groupées | Plusieurs dossiers et écritures associés au règlement. `reglementManager.java:2215,2385-2387,2446-2457,2534-2536,2606-2616` |

Les factures passent notamment par `ReglementFactureRessource.java:357,435`.

Deux notions coexistent.

- Le **mode de règlement** figure sur le règlement et le mouvement de caisse.
- Le **type de règlement** figure sur la transaction et les lignes de vente.

Preuves dans `TReglement.java:92`, `TMvtCaisse.java:86`, `TModeReglement.java:63`, `MvtTransaction.java:76`, `VenteReglement.java:49`.

Les paiements mobiles disposent aussi de leur propre enregistrement, avec opérateur, montant, référence et vente associée.

`PaiementsMobileService.java:56,151,251-252`.

### Qui relit ces informations ?

| Utilisation | Preuves |
|---|---|
| Clôture et billetage | `BilletageServiceImpl.java:79-81,547-578` |
| Liste et détail de caisse | `ListCaisseServiceImpl.java:125,333-351,474` |
| Balance | `BalanceServiceImpl.java:150-152,1862` |
| Tickets et ticket Z | `GenerateTicketServiceImpl.java:852,4077-4095,4195` |
| Tableau de bord et pilotage | `TableauBordServiceImpl.java:437-441`, `PilotageSql.java:102-108` |
| Export ERP | `ErpServiceImpl.java:146-158` |
| Traitement des montants marqués | `FlagService.java:140-171,252` |
| Consultations de factures | `reglementManager.java:750,1389` |

La répartition par mode dispose déjà d’une règle commune pour les ventes mixtes et les transactions sans détail.

`PartsParMode.java:49-81`.

**Défaut suspecté.** Une correction limitée au règlement principal pourrait laisser le ticket, la balance et le tiroir en désaccord.

### Existe-t-il déjà une modification ?

Je n’ai pas identifié de correction autonome et générale du mode d’un règlement terminé dans les parcours examinés.

Il existe une modification de vente terminée.

`VenteFinisCtr.js:157-197`, `SalesServiceImpl.java:6444-6478`.

Elle prépare une copie. Lors de sa clôture, l’ancienne vente est annulée.

| Élément | Effet constaté |
|---|---|
| Stock | Réintégration des produits, puis nouvelle sortie lors de la vente refaite. |
| Caissier | Copié initialement, puis réaffecté lors de la clôture. |
| Date | La copie conserve la date de vente initiale. |
| Numéro | Nouvelle référence temporaire, puis nouvelle référence définitive et nouveau numéro de ticket. |
| Paiements | Copie négative des anciens règlements, puis nouveaux règlements. |

Preuves dans `SalesServiceImpl.java:4053,4097-4113,4612,4627-4643,6375-6402,6997-7066` et `VenteReglementServiceImpl.java:67-77`.

L’annulation ordinaire intervient au jour courant. L’annulation datée peut produire un effet au jour de la vente et possède sa propre trace.

`SalesServiceImpl.java:518-571,1072-1076,1279`.

**Conclusion.** Ces mécanismes sont trop larges pour corriger une simple erreur de moyen de paiement.

## 2. Constaté — Ce que calcule la caisse

Le parcours distingue notamment les états suivants.

| État | Signification |
|---|---|
| `IS_ASSIGN` | Caisse attribuée |
| `IS_USING` | Caisse en service |
| `IS_PROGRESS` | Billetage enregistré, étape intermédiaire |
| `IS_CLOSED` | Caisse clôturée |
| `IS_WAITING_VALIDATION` | Coffre en attente de validation |

Les statuts du coffre et du résumé de caisse sont distincts.

`BilletageServiceImpl.java:174,213,244-283,422-444`, `CaisseServiceImpl.java:701-723,762-770,1087`.

À la clôture, Prestige additionne les espèces provenant des ventes et des autres mouvements de caisse.

- Les ventes sont sélectionnées selon le caissier et la période d’ouverture.
- Les autres mouvements sont sélectionnés selon l’utilisateur et leur date de création.
- Seul le type espèces alimente le solde du soir.

`BilletageServiceImpl.java:79-81,265-283,366-398,559-564`, `CommonUtils.java:70-71`.

Le fonds du matin existe séparément. La formule examinée ne l’ajoute pas explicitement.

L’écart correspond au billetage moins l’attendu. Un résultat négatif indique un manque.

`AnalyseEcartsCaisse.java:18-22,93-102`.

**Défaut suspecté.** La clôture utilise le montant encaissé, certaines consultations utilisent le montant attendu. Leur concordance doit être vérifiée, notamment avec la monnaie rendue.

`VenteReglementServiceImpl.java:49-60,85-95`, `ListCaisseServiceImpl.java:348-351`.

## 3. Supposé — Exemples chiffrés

Hypothèse d’un règlement de 10 000 F CFA. Les autres opérations sont exactes.

### Avant billetage

| Erreur enregistrée | Espèces attendues | Billetage réel | Écart avant | Attendu corrigé | Écart après |
|---|---:|---:|---:|---:|---:|
| Espèces au lieu de WAVE | 100 000 | 90 000 | −10 000 | 90 000 | 0 |
| WAVE au lieu d’espèces | 90 000 | 100 000 | +10 000 | 100 000 | 0 |
| WAVE au lieu d’un autre mobile | 100 000 | 100 000 | 0 | 100 000 | 0 |

### Après clôture

Hier, 100 000 F étaient attendus. Le billetage était de 90 000 F. Le manque inscrit reste de 10 000 F.

Aujourd’hui, la preuve WAVE est retrouvée.

**Je propose de conserver l’écart historique de −10 000 F**, puis d’afficher une justification de +10 000 F et un écart restant à expliquer de zéro.

Si le tiroir d’aujourd’hui contient les 80 000 F attendus, il doit toujours afficher 80 000 F.

Une sortie fictive de 10 000 F aujourd’hui créerait artificiellement un excédent de 10 000 F.

C’est le principal danger de cette évolution.

## 4. Proposé — Comparaison des solutions

| Solution | Avantage | Risque | Avis |
|---|---|---|---|
| Modifier sur place avec historique | Peu de changements dans les éditions | Plusieurs écritures à synchroniser. Anciennes éditions susceptibles de changer. | Possible avant billetage uniquement |
| Écriture inverse et nouvelle écriture | Origine conservée. Corrections successives vérifiables. | Toutes les lectures doivent intégrer les corrections. | **Recommandée** |
| Annuler et refaire | Réutilise les mécanismes existants | Stock, numéro, dette, date, assurance et fiscalité concernés inutilement. | À écarter |

Je recommande un **journal unique des corrections**, avec deux lignes financières liées.

Pour 10 000 F enregistrés en espèces au lieu de WAVE :

- Espèces −10 000 F.
- WAVE +10 000 F.
- Total financier inchangé.
- Aucune nouvelle recette commerciale.

Ces lignes ne doivent pas être assimilées automatiquement à des mouvements physiques du tiroir.

### Règles de fonctionnement

**Avant billetage**, si la caisse d’origine et la période restent ouvertes, recalculer ses montants attendus.

**Dès le billetage**, conserver les chiffres enregistrés. Ajouter une justification distincte, même si la validation finale reste en attente.

**Après clôture**, enregistrer la correction aujourd’hui, avec référence à l’origine. Présenter séparément les corrections concernant les journées antérieures.

Une caisse ouverte aujourd’hui ne donne aucun droit de modifier celle d’hier.

La trace comprend l’origine, les montants, les modes avant et après, l’auteur, le caissier initial, le poste, les dates, le motif sélectionné, le commentaire, la preuve et le valideur.

Une erreur de correction se rectifie par une nouvelle correction liée.

## 5. Proposé — Cas particuliers

| Cas | Règle recommandée |
|---|---|
| Espèces ↔ WAVE | Exiger la preuve du paiement réel et recalculer uniquement la caisse concernée. |
| Mobile ↔ mobile | Vérifier les deux relevés opérateurs. Aucun effet sur le tiroir. |
| Chèque ou carte | Conserver banque, numéro, référence et état de remise. Validation renforcée après remise. |
| Paiement mixte | Corriger la ligne concernée. Conserver le total et les autres lignes. |
| Monnaie rendue | Distinguer somme remise, somme conservée et monnaie rendue. |
| Ticket monnaie | Bloquer la correction simple si émission ou utilisation concernée. |
| Points | Préserver le compte de fidélité. Prévoir une procédure spécifique. |
| Différé | Corriger l’encaissement de la dette. Conserver son imputation et le reste dû. |
| Assurance | Corriger seulement la part client. Préserver la part organisme. |
| Vente annulée | Refuser toute nouvelle correction. |
| Annulation ultérieure | Contrepasser la répartition corrigée. |
| Modification ultérieure | Reprendre le dernier règlement valable sans compter deux fois la correction. |
| Autre caissier | Autorisation renforcée. Conserver le caissier d’origine. |
| Frais opérateur | Comptabiliser séparément la commission. |

Par exemple, un client règle 10 000 F par mobile et l’opérateur reverse 9 900 F. Le paiement reste de 10 000 F. Les 100 F constituent des frais.

Pour une vente de 8 000 F avec 10 000 F remis et 2 000 F rendus, il faut établir ce qui s’est réellement passé. Une correction automatique sur 10 000 F serait dangereuse.

Les tickets monnaie, les points et les ventes liées ont déjà des traitements particuliers.

`SalesServiceImpl.java:492-496,4130,4571-4579`, `TicketMonnaieService.java:505-526`.

### Un paiement mobile pour deux ventes liées

Prestige peut produire deux ventes à partir d’une seule saisie. La monnaie reste portée par la vente assurance.

`LigneComptant.java:272-275,313-316`, `MonnaieVenteLiee.java:10`, `VentesFinis.js:391`.

Pour un paiement WAVE de 15 000 F couvrant deux ventes de 9 000 F et 6 000 F, conserver une preuve unique et deux affectations.

La correction doit traiter l’ensemble simultanément. La même référence ne doit jamais justifier 30 000 F.

### FNE

**Défaut suspecté.** Le modèle examiné fixe le moyen de paiement à « check ».

`FneInvoice.java:14,122-123`.

Il faut vérifier les documents effectivement transmis. Une facture certifiée conserve sa version d’origine. Toute régularisation fiscale nécessite une règle validée séparément.

## 6. Proposé — Malversations et garde-fous

| Malversation réaliste | Protection, y compris contre le contournement |
|---|---|
| Détourner des espèces puis déclarer WAVE | Vérification du relevé marchand. Une capture d’écran seule ne suffit pas. |
| Réutiliser une transaction mobile | Contrôle d’unicité et du montant encore disponible, ventes liées comprises. |
| Transformer un manque de caisse en erreur de saisie | Conserver l’écart initial. Validation indépendante. |
| Fractionner une correction pour éviter un plafond | Cumuler par utilisateur, caisse, journée et règlement. |
| Corriger puis revenir au mode initial | Afficher toute la chaîne et signaler les corrections répétées. |
| Faire porter le manque à un autre caissier | Interdire le changement de propriétaire de la caisse. |
| Corriger pendant la clôture ou depuis deux postes | Verrouiller l’opération et revérifier son état avant validation. |
| Utiliser la modification de vente pour contourner le droit | Appliquer les mêmes contrôles aux changements de mode par ce parcours. |
| Modifier le billetage pour masquer la correction | Croiser les deux historiques et signaler leur combinaison. |
| Utiliser directement une ancienne interface | Vérifier les droits côté serveur sur chaque parcours. |

Le billetage possède déjà une correction avec historique et modification des quantités comptées.

`CorrectionBilletageService.java:97,154-207`.

Il faut surveiller particulièrement le cumul des deux droits.

## 7. Liens avec les autres chantiers

**Modification d’un BL.** Mutualiser les droits, motifs, traces et validations. Garder les règles de stock et de dette fournisseur propres au BL.

**Annulation d’un règlement de facture.** Mutualiser le journal et les verrouillages. Une correction conserve le montant payé et l’affectation aux factures. Une annulation peut rouvrir la créance.

**Comptabilité.** Transférer le montant entre les comptes financiers concernés. Préserver ventes, TVA, marges et créances. Pour une période clôturée, passer la régularisation dans la période ouverte, avec référence à l’écriture initiale. Empêcher le double export.

## 8. Décisions à demander au propriétaire

| Décision | Ma recommandation |
|---|---|
| Qui peut demander ? | Caissier pour sa propre caisse, responsable pour les autres. |
| Qui valide ? | Une autre personne habilitée pour toute correction touchant les espèces ou une caisse clôturée. |
| Quand figer la caisse ? | Dès l’enregistrement du billetage. |
| Quel recul autoriser ? | Sept jours initialement, au-delà sur autorisation exceptionnelle. |
| Autoriser les corrections partielles ? | Oui, avec conservation stricte du total. |
| Quelle preuve mobile accepter ? | Relevé marchand ou confirmation vérifiable de l’opérateur. |
| Comment présenter les anciennes journées ? | Chiffres originaux, corrections liées et situation justifiée en colonnes distinctes. |

Les sept jours constituent une proposition de gestion.

## 9. Lots et tests à prévoir

**Lot 1 — Fondations.** Journal, droits, verrouillage, motifs, preuve et consultation intégrée. API REST, aucune nouvelle JSP, confirmation dans le bouton.

`CLAUDE.md:15-16`.

**Lot 2 — Ventes.** Comptant, assurance, modes mixtes, monnaie et ventes liées. Vérifier les deux sens espèces/WAVE.

**Lot 3 — Clôtures.** Tester avant billetage, pendant validation, après clôture, changement de journée et autre caissier. Vérifier notamment que le tiroir du jour reste intact.

**Lot 4 — Autres règlements.** Différés individuels et globaux, carnets, factures individuelles et groupées.

**Lot 5 — Rapprochement et bilan.** Comparer relevés opérateurs, tickets, ticket Z, caisse, balance, tableaux de bord, factures et export comptable. Tester également les doubles clics, corrections simultanées, annulations ultérieures et refus de droits.

### Critères de réception

Une correction de mode doit laisser inchangés le stock, le chiffre d’affaires, la TVA, la marge, la dette et le total encaissé.

La somme des variations par mode doit toujours être nulle.

**Le pharmacien doit pouvoir expliquer chaque franc déplacé, retrouver sa preuve et comprendre l’écart initial de caisse, même plusieurs mois après.**