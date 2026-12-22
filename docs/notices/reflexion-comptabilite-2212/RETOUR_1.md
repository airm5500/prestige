# Intégrer la comptabilité à Prestige

## 1. Ma recommandation

**Je construirais des journaux comptables auxiliaires dans Prestige, avec export vers le logiciel du cabinet comptable.**

Prestige connaît le détail des opérations de la pharmacie. Le cabinet maîtrise les obligations comptables et fiscales. Il faut organiser leur complémentarité.

La priorité est de pouvoir expliquer chaque franc CFA, depuis l'opération d'origine jusqu'à son écriture comptable.

Le principal obstacle actuel est la possibilité de modifier les opérations passées.

Cette réflexion repose sur une lecture statique du dépôt. Aucun fichier modifié. Aucun test, build, serveur ou accès à une base. Je n'ai pas consulté de documentation extérieure. Les règles fiscales ivoiriennes et les subdivisions comptables proposées restent donc à valider avec l'expert-comptable.

## 2. Les besoins des trois acteurs

| Acteur | Besoins prioritaires |
|---|---|
| Titulaire | Connaître son bénéfice réel, sa trésorerie, ses dettes, ses créances, ses pertes et la valeur de son stock. Détecter les anomalies. |
| Caissier principal | Justifier chaque clôture. Comparer les encaissements attendus et constatés. Expliquer les écarts. Contrôler les versements et corrections. |
| Comptable externe | Recevoir des écritures équilibrées, exhaustives, documentées et importables. Retrouver les pièces. Lettrer les tiers. Contrôler la TVA et les stocks. |

Le titulaire doit notamment distinguer quatre grandeurs.

- Le chiffre d'affaires.
- Les encaissements.
- La marge commerciale.
- La trésorerie disponible.

Une vente assurance augmente le chiffre d'affaires immédiatement. Son règlement peut arriver trois mois plus tard.

Un règlement fournisseur diminue la trésorerie. Il ne constitue pas un nouvel achat.

## 3. Ce que Prestige possède déjà

**Constaté dans le code.** Les références Java sont relatives à `src/main/java`. Les services cités sans chemin complet sont dans `rest/service/impl/`.

### Les données exploitables

| Source | Preuve et intérêt |
|---|---|
| `dal/MvtTransaction.java:46-112` | Identifiant, brut, net, crédit, règlement, reste, remise, TVA, utilisateur, magasin, référence et vente associée. |
| `dal/VenteReglement.java:35-71` | Ventilation par mode, montant attendu, versé, date et lien avec la vente. |
| `VenteReglementServiceImpl.java:49-60,69-77` | Distinction entre montant payé et attendu. Création de montants négatifs pour les annulations. |
| `dal/TBonLivraison.java:51-94` | Référence, date, HT, TVA, TTC, commande, montant payé et restant. |
| `dal/TFacture.java:60-136` | Facturation des tiers payants, remises, TVA, références FNE et avoirs. |
| `dal/TMvtCaisse.java:49-89` | Compte, pièce, commentaire, dates, utilisateur, mode et nature du mouvement. |
| `PrixReferenceServiceImpl.java:67-71` | Produit, tiers payant, valeur et taux de référence. |
| `BilletageServiceImpl.java:265-284` | Résumé des règlements, solde du soir et utilisateur. |

Ces données constituent une bonne matière première. Leur présence ne garantit toutefois ni leur exactitude en production ni leur immutabilité.

### Les mécanismes qui modifient le passé

**Ventes et annulations.**

- `SalesServiceImpl.java:240-260,289-311` rattache les mouvements à `dtUPDATED`. Les restes inférieurs à cinq francs sont ramenés à zéro dans ces traitements.
- `SalesServiceImpl.java:399-406` produit des mouvements inversés. C'est une base intéressante.
- `SalesServiceImpl.java:1243-1271` réécrit les dates de l'annulation, des mouvements, recettes, stocks et règlements pour les rattacher à la vente initiale.

La migration `V8.7.9__annulation_datee.sql:1-35` prévoit un droit, un recul paramétrable de sept jours par défaut et une trace motivée. C'est utile pour l'audit. Cela ne protège pas une période comptable close.

**Ponctions et balances.**

- `FlagService.java:159-185` modifie notamment `montantAcc`, les indicateurs et les montants marqués des règlements.
- `BalanceServiceImpl.java:333-339` retranche un montant du TTC présenté.

Je sanctuariserais le chiffre d'affaires intégral. Toute exclusion doit recevoir une justification économique et comptable. Une ponction physique de caisse doit être un mouvement distinct.

**TVA.**

- `SalesServiceImpl.java:2434-2439` tronque le HT calculé.
- `TvaDataServiceImpl.java:289-296` retire notamment les montants UG puis arrondit le HT au supérieur.

**Défaut suspecté** de rapprochement entre TVA des tickets et TVA des états. Les bases et arrondis diffèrent. Il faut déterminer les situations concernées.

**Achats et règlements.**

- `EtatControlBonServiceImpl.java:1016-1050` modifie directement le BL, son grossiste, ses montants, son mouvement et ses dates. Les différences sont journalisées.
- `RetourFournisseurServiceImpl.java:462-475` marque le BL original supprimé et crée un clone négatif.
- `PointageBLService.java:388-416` permet le dépointage et la modification des références.
- `achats/ReglementFournisseurServiceImpl.java:511-518,575-584` actualise les soldes et conserve une trace de certaines annulations.
- `bll/facture/reglementManager.java:325-326,360-361` modifie les montants payés et restants des dossiers.
- `CaisseServiceImpl.java:724-730,894-895` contient des suppressions de billetage et une modification de date de mouvement.

Ces mécanismes demandent une séparation entre état opérationnel courant et historique comptable.

### Les migrations intéressantes

Sous `src/main/resources/db/migration/` :

- `V7.6.48__journal_mois_ventes_modifies.sql:1-24` reconnaît plusieurs chemins de modification des ventes clôturées. Son journal invalide les calculs mensuels. Il ne conserve pas le détail comptable avant/après.
- `V7.6.49__journal_saisie_point_controle.sql:1-15` fournit un précédent intéressant de contrôle par empreinte et vérification incrémentale.
- `V8.8.4__frais_expedition_grossiste.sql:1-12` intègre les frais d'expédition au HT du BL. Attention au double comptage.

### Ce qui manque

Je n'ai pas identifié, dans les chemins examinés, de dispositif comptable complet garantissant ensemble :

- des écritures débit/crédit équilibrées et intangibles ;
- une clôture mensuelle opposable à tous les traitements ;
- un plan comptable paramétrable et historisé ;
- le lettrage complet des tiers ;
- le rapprochement bancaire et des opérateurs mobiles ;
- la conservation systématique des bases fiscales et coûts historiques ;
- la traçabilité d'un export déjà accepté par le cabinet.

`enumeration/NumeComptable.java:12-15` contient notamment 108, 418, 467, 520, 521, 580 et 707 avec des subdivisions longues.

**Je ne reprendrais pas cette énumération comme plan SYSCOHADA.** Les affectations proposées pour les ventes, différés ou mouvements de caisse nécessitent une révision.

## 4. Les écritures que je proposerais

### Hypothèses comptables

Montants en FCFA. Exemples indépendants, sauf indication contraire.

Je retiens provisoirement l'inventaire intermittent. Les exemples sont hors TVA lorsqu'elle n'est pas explicitement mentionnée.

Comptes généraux SYSCOHADA que je retiendrais comme base de discussion :

| Compte | Utilisation |
|---|---|
| 31 | Marchandises |
| 401 | Fournisseurs |
| 408 | Fournisseurs, factures non parvenues |
| 411 | Clients |
| 443 | TVA facturée |
| 445 | TVA récupérable |
| 521 | Banque locale |
| 57 | Caisse |
| 601 | Achats de marchandises |
| 6031 | Variation des stocks de marchandises |
| 701 | Ventes de marchandises |

Les comptes mobiles, écarts, pertes, commissions et subdivisions auxiliaires sont volontairement laissés sans numéro. Leur affectation exacte doit être confirmée.

### Ventes et encaissements

| Opération | Débit | Crédit |
|---|---|---|
| Vente espèces | Caisse 10 000 | 701 : 10 000 |
| Vente Mobile Money | Opérateur 10 000 | 701 : 10 000 |
| Vente carte | Carte à encaisser 10 000 | 701 : 10 000 |
| Vente mixte | Caisse 4 000 + opérateur 6 000 | 701 : 10 000 |
| Assurance | Caisse 2 000 + 411 organisme A 6 000 + 411 organisme B 2 000 | 701 : 10 000 |
| Différé partiel | Caisse 3 000 + 411 client 7 000 | 701 : 10 000 |
| Paiement du différé | Caisse 7 000 | 411 client 7 000 |
| Règlement organisme | 521 : 8 000 | 411 organisme 8 000 |

Chaque organisme possède son auxiliaire. La facturation périodique regroupe les créances existantes. Elle ne doit jamais créer une seconde vente.

**Prix de référence.** Produit vendu 10 000. Base assurance 8 000. Couverture 80 %.

- Débit caisse 3 600.
- Débit organisme 6 400.
- Crédit ventes 10 000.

Les 2 000 dépassant la référence restent ici à la charge du patient. Cette hypothèse dépend du contrat.

**Remise immédiate.** Prix public 10 000, remise 500. Débit caisse 9 500, crédit ventes 9 500. Conserver le brut et la remise pour le contrôle.

**Organisme qui verse moins.** Créance 8 000, versement 7 700. Débit banque 7 700, crédit organisme 7 700. Maintenir 300 ouverts.

Si le rejet devient définitif, débiter le compte approprié de 300 et créditer l'organisme de 300. Distinguer remise contractuelle, retenue, erreur, impayé et somme récupérable auprès du patient.

### Achats et fournisseurs

| Opération | Débit | Crédit |
|---|---|---|
| BL avec facture, sans TVA | 601 : 100 000 | 401 : 100 000 |
| Réception sans facture à rattacher | 601 : 100 000 | 408 : 100 000 |
| Facture reçue ensuite, même montant | 408 : 100 000 | 401 : 100 000 |
| Avoir fournisseur confirmé | 401 : 5 000 | 601 : 5 000 |
| Paiement fournisseur | 401 : 95 000 | 521 : 95 000 |

Le BL constate une réception. La facture justifie la dette définitive. Il faut éviter de comptabiliser deux achats.

**Unités gratuites.** Achat de 100 unités à 1 000, plus 10 gratuites. Débit achats 100 000, crédit fournisseur 100 000. Entrée physique de 110 unités. Coût moyen du lot voisin de 909,09.

Je répartirais le coût sur les unités reçues lorsque les gratuités sont commerciales et homogènes. Leur revente génère normalement du chiffre d'affaires. Leur traitement fiscal doit être validé.

**Retour fournisseur.** Distinguer sortie physique, retour accepté et avoir reçu. Pour 5 000 acceptés avant réception de l'avoir, débiter une créance d'avoir à recevoir et créditer les achats de 5 000. À réception, débiter 401 et créditer cette créance de 5 000. Aucun doublon.

### Trésorerie et caisse

| Opération | Débit | Crédit |
|---|---|---|
| Opérateur reverse 9 850 sur 10 000 | Banque 9 850 + commissions 150 | Opérateur 10 000 |
| Alimentation depuis le coffre | Caisse comptoir 50 000 | Coffre 50 000 |
| Versement bancaire confirmé | Banque 200 000 | Caisse 200 000 |
| Dépense justifiée | Charge concernée 3 000 | Caisse 3 000 |
| Manquant constaté | Écart à justifier 500 | Caisse 500 |
| Excédent constaté | Caisse 500 | Écart à justifier 500 |

Un transfert en attente de confirmation passe par un compte de transit.

Le fonds reporté de la veille ne génère aucune nouvelle recette. Un écart ne devient une charge définitive qu'après investigation.

### Stock, pertes et TVA

**Variation de stock.** Stock initial 2 000 000. Stock final 2 300 000.

- Débit 6031 et crédit 31 pour 2 000 000.
- Débit 31 et crédit 6031 pour 2 300 000.

Variation nette créditrice de 300 000.

**Péremption de 20 000 au coût d'achat.** En inventaire intermittent, la sortie réduit le stock final. Elle affecte déjà la variation. Pour isoler cette perte, une reclassification possible serait débit pertes 20 000, crédit 6031 pour 20 000. À confirmer avec le cabinet.

En inventaire permanent, débit pertes 20 000, crédit stock 20 000. Ne jamais cumuler les deux traitements.

**TVA.** Exemple purement arithmétique avec un taux supposé de 18 %.

| Opération | Débit | Crédit |
|---|---|---|
| Vente taxable | Caisse 11 800 | 701 : 10 000 + 443 : 1 800 |
| Achat avec TVA intégralement déductible | 601 : 10 000 + 445 : 1 800 | 401 : 11 800 |
| Vente exonérée | Caisse 10 000 | 701 : 10 000 |

Il faut distinguer médicaments, parapharmacie, exonérations et TVA non récupérable. Celle-ci peut entrer dans le coût d'achat.

### Annulations et corrections

Vente espèces de 10 000 annulée avec remboursement effectif. Débit 701 de 10 000, crédit caisse de 10 000. Inverser également la TVA applicable.

Erreur espèces au lieu de Mobile Money. Débit opérateur 10 000, crédit caisse 10 000. Aucun changement de chiffre d'affaires.

Une annulation sans remboursement immédiat crée une dette envers le client. Le remboursement constitue ensuite une opération distincte.

## 5. Trois voies possibles

| Solution | Avantages | Limites |
|---|---|---|
| Export direct des données de gestion | Rapide, peu coûteux | Retraitements répétés. Historique instable. Contrôles difficiles. |
| **Journaux auxiliaires avec export** | Traçabilité, rapprochement, autonomie, intégration au cabinet | Nécessite des règles comptables et une clôture sérieuse. |
| Comptabilité générale complète | Maîtrise de toute la chaîne | Immobilisations, paie, fiscalité, provisions, états financiers et maintenance réglementaire. |

Je retiens la deuxième voie.

Je commencerais avec quatre journaux auxiliaires. Ventes, achats, trésorerie et opérations diverses.

### Première étape petite et utile

**Produire une journée comptable des ventes et encaissements.**

Pour une seule pharmacie, avec :

1. Ventes brutes, remises, net et TVA.
2. Ventilation espèces, cartes, mobiles, différés et organismes.
3. Annulations et corrections du jour.
4. Comparaison avec le billetage.
5. Écritures équilibrées exportables en CSV.
6. Accès aux pièces expliquant chaque total.

Faire comparer ce résultat au travail du cabinet pendant un mois avant toute importation définitive.

## 6. Garantir l'intégrité

Je séparerais trois niveaux.

- L'opération métier.
- L'événement comptable immuable.
- Les écritures générées et leurs exports.

**Unicité.** Chaque événement reçoit un identifiant unique. Une même opération et sa version ne peuvent produire deux fois la même écriture. Un nouvel export conserve les identifiants initiaux.

**Performance.** Enregistrer un événement minimal dans la transaction de vente. Générer les écritures en arrière-plan. Prévoir reprise automatique, surveillance des erreurs et compteur des événements en attente. Aucun appel au cabinet pendant l'encaissement.

**Contrôle quotidien.** Vérifier les égalités suivantes.

- Ventes nettes TTC = règlements affectés aux ventes + nouvelles créances.
- Caisse théorique = ouverture + entrées − sorties.
- Créances finales = ouverture + nouvelles créances − règlements − avoirs.
- Total des débits = total des crédits.

Traiter séparément rendus de monnaie, arrondis et anciens différés encaissés.

**Clôture mensuelle.** Vérifier les rapprochements, anomalies, événements en attente, stocks et TVA. Figer ensuite les écritures, totaux, paramètres et références des exports. Conserver l'accusé de réception du cabinet.

**Historique.** Choisir une date de bascule. Reprendre les soldes validés, les créances dossier par dossier, les dettes par BL, les disponibilités et le stock inventorié. Conserver l'ancien historique consultable. Ne pas fabriquer rétrospectivement une certitude comptable inexistante.

## 7. Les principes communs à conserver ou préciser

Je conserve les cinq principes proposés. J'apporterais trois précisions.

- **Trace unique** signifie un événement de référence partagé par tous les modules. Plusieurs écritures et conséquences peuvent en découler.
- **Date du jour** signifie date réelle de correction dans une période ouverte. Conserver séparément la date économique d'origine. Les ajustements de fin d'exercice relèvent du cabinet.
- **Correction visible partout** signifie que les consultations montrent l'original, la correction et le résultat courant. Un état clôturé reste reproductible à l'identique.

J'ajouterais une séparation des fonctions. Pour les opérations sensibles, le demandeur ne peut pas être son propre valideur.

## 8. Fraudes et erreurs réalistes

| Risque | Garde-fou |
|---|---|
| Vente espèces annulée après encaissement | Validation indépendante et preuve du remboursement. |
| Espèces transformées fictivement en mobile | Référence opérateur unique et rapprochement du relevé. |
| Ponction diminuant le CA déclaré | Journal exhaustif indépendant des filtres de gestion. |
| Faux BL ou facture en double | Contrôle fournisseur, référence, montant et réception. |
| Modification d'un BL déjà payé | Comparaison des versions et contrôle du trop-payé. |
| Avoir fournisseur détourné ou oublié | Suivi des retours ouverts jusqu'à imputation. |
| Rejet assurance soldé artificiellement | Motif documenté et validation de l'abandon. |
| Gratuités revendues hors caisse | Rapprochement des quantités reçues, vendues et restantes. |
| Péremption fictive | Lot, coût, quantité, procès-verbal et double validation. |
| Suppression de billetage pour masquer un manque | Conservation de chaque version signée. |
| Double import comptable | Identifiants stables et accusé d'importation. |

## 9. Ce que les trois autres chantiers doivent enregistrer dès maintenant

Même si la comptabilité arrive beaucoup plus tard.

### Modification d'un BL

Conserver avant et après pour :

- fournisseur, commande, référence et dates ;
- lignes, produits, lots, quantités et gratuités ;
- coûts, remises, frais, HT, TVA et TTC ;
- réglé, restant, avoirs, pointage et statut ;
- impacts sur le stock et les règlements existants.

Un BL payé 100 000 puis corrigé à 95 000 fait apparaître un trop-payé de 5 000. Celui-ci doit rester identifiable.

### Annulation d'un règlement de facture

Conserver le règlement original et toutes ses affectations. Identifier chaque facture et dossier, les montants imputés, les soldes avant/après, le mode, la caisse et la référence bancaire.

Distinguer annulation administrative, rejet bancaire et remboursement réel.

Une erreur d'affectation ne doit pas créer une sortie de trésorerie fictive.

### Correction d'un mode de règlement

Conserver chaque ventilation initiale et corrigée. Inclure montant, opérateur, référence, caisse, session, billetage, rapprochement et commissions éventuelles.

Interdire toute modification implicite du total de la vente.

Pour les trois chantiers, imposer le même socle de trace. Identifiant, origine, version, auteur, heure réelle, poste, motif, droit exercé, valideur, pièce justificative et conséquences financières.

## 10. Questions à soumettre à l'expert-comptable

1. Quel plan SYSCOHADA détaillé utilise le cabinet ?
2. Quels comptes retenir pour les organismes, différés et opérateurs mobiles ?
3. Quels produits sont exonérés ou taxables ? Selon quelles dates d'effet ?
4. Quel droit à déduction de TVA et quel prorata éventuel ?
5. Comment traiter les gratuités et les frais d'approche ?
6. Quelle méthode de valorisation retenir pour les stocks ?
7. Quel fait générateur retenir pour les achats et ventes assurance ?
8. Comment traiter rejets, retenues et remises conventionnelles ?
9. Comment justifier fiscalement les pertes et destructions ?
10. Quelles exigences FNE appliquer aux corrections et avoirs ?
11. Quel format d'import, quelle granularité et quelles pièces conserver ?
12. Qui valide les clôtures et les ajustements de fin d'exercice ?

**Ma priorité absolue serait de sécuriser les événements métier dès maintenant.** Les comptes et les formats d'export pourront évoluer. Une opération passée dont les valeurs initiales ont disparu sera beaucoup plus difficile à reconstituer.