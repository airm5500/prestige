# Contre-analyse du rapport comptabilité

**Verdict.** Je déconseille d'engager la voie B telle qu'elle est décrite. Le rapport sous-estime la difficulté principale. Prestige doit d'abord garantir la fidélité des événements qu'il transmet au comptable.

J'ai relu les références du code en annexe B. Aucun fichier modifié. Aucun test, build, serveur ou accès aux bases. Les chiffres issus de la base restent invérifiables.

## 1. Erreurs comptables

### O1 — Bloquante — A24, utilisation du ticket monnaie

**Pourquoi.** Le rapport confond remboursement et utilisation. Créditer 571 lors d'une utilisation en règlement invente une sortie d'espèces.

**Preuve.** `TicketMonnaieService.java:49-70` distingue explicitement les deux opérations. `SalesServiceImpl.java:577-586` prévoit même le recrédit.

**Correction.** Pour une vente de 1 000 payée avec 200 de ticket, débiter 4712 de 200 et 571 de 800. Créditer 701 de 1 000, hors TVA éventuelle. Réserver le crédit 571 au remboursement réel.

### O2 — Bloquante — A8 et A22, rejet et perte

**Pourquoi.** Un rejet définitif de l'organisme ne prouve pas une créance irrécouvrable. Le client peut rester débiteur. Une erreur de facturation peut aussi imposer un avoir.

A22 annule automatiquement la perte avec le règlement. Ces décisions peuvent être indépendantes.

**Preuve.** `reglementManager.java:1905-1916` actualise le payé, le restant et le statut. Ces champs ne démontrent aucune irrécouvrabilité.

**Correction.** Séparer encaissement, rejet, transfert de créance, avoir et perte approuvée. Chaque événement possède sa pièce et sa propre annulation.

### O3 — Bloquante — A21 et A16, correction après billetage

**Pourquoi.** Une vente mobile de 10 000 enregistrée en espèces produit un manquant apparent de 10 000. A16 diminue la caisse de 10 000. A21 la diminue encore de 10 000.

La caisse comptable devient fausse malgré deux écritures équilibrées.

**Preuve.** `AnalyseEcartsCaisse.java:18-21`. Le calcul repose sur le billetage et l'attendu.

**Correction.** Relier chaque correction aux écarts déjà comptabilisés. Reprendre l'écart correspondant avant de constater un éventuel écart résiduel.

### O4 — Importante — A9, A11 et A23, achats

**Pourquoi.** Le passage de 4081 à 4011 reste absent. Même oubli pour la régularisation de 4455. Le retour taxable et l'avoir différent du montant attendu restent sans traitement.

**Preuve.** `PointageBLService.java:181,415` lit des montants de remplacement et met à jour la référence. Cela ne démontre aucune liquidation comptable.

**Correction.** Décrire réception, facture attendue, réception de facture, différence, retour, avoir et imputation. Prévoir plusieurs BL par facture.

### O5 — Importante — A10, A17 et A18, valorisation

**Pourquoi.** Onze boîtes à 909 valent 9 999. Un franc disparaît dès l'exemple. La variation globale masque également les erreurs de coût, les dépréciations et les pertes exceptionnelles.

**Preuve.** `V6.9.2__valorisation_bascule_lecture_et_purge.sql:34` fixe une politique de conservation. Elle ne certifie aucune valorisation.

**Correction.** Conserver le coût avec précision suffisante. Réconcilier quantités, valeur totale, inventaire physique et dépréciations.

### O6 — Importante — A19, TVA

**Pourquoi.** Le cas traité suppose une TVA due. Il manque le crédit de TVA, son report, les régularisations et la TVA non récupérable.

**Preuve.** A9 porte immédiatement les 9 000 en TVA récupérable. A19 renvoie ensuite le prorata au cabinet.

**Correction.** Distinguer TVA facturée, potentiellement déductible, effectivement déductible et régularisée. Confier la liquidation au cabinet dans la voie B.

## 2. Droit comptable et fiscalité

### O7 — Bloquante — §3, §6, §9 et D4, dates contradictoires

**Pourquoi.** Le rapport impose successivement le premier jour ouvert, le jour courant et éventuellement le jour ancien. Ces dates divergent.

L'article 16 définit aussi la date de valeur comptable selon l'origine de la pièce.

**Preuve.** [AUDCIF, article 16](https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/article/16) et [article 22](https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/article/22).

**Correction.** Distinguer date économique, date de pièce, saisie, effet métier et imputation comptable. Définir une règle unique par situation.

### O8 — Bloquante — §1 et §3, correction systématiquement négative

**Pourquoi.** L'article 20 distingue les erreurs de l'exercice courant des erreurs significatives d'exercices antérieurs. Ces dernières peuvent imposer un ajustement du report à nouveau et une information en annexe.

**Preuve.** [AUDCIF, article 20](https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/article/20).

**Correction.** Interdire la correction automatique interexercices. Soumettre le traitement au cabinet. Distinguer également erreur, retour commercial et remboursement.

### O9 — Importante — §3 et §6, clôture et réouverture

**Pourquoi.** L'article 22 distingue validation mensuelle et clôture informatique au moins trimestrielle. La clôture mensuelle proposée reste possible. La réouverture avant remise au cabinet contredit toutefois l'irréversibilité si elle permet de modifier le validé.

**Preuve.** [AUDCIF, article 22](https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/article/22).

**Correction.** Séparer brouillon, validation, clôture et transmission. La remise au cabinet ne détermine pas l'irréversibilité.

### O10 — Importante — D3 et annexe C, récapitulatif journalier

**Pourquoi.** Le texte recherché existe. L'article 16 autorise une pièce récapitulative pour des opérations de même nature, au même lieu et durant la même journée.

**Preuve.** [AUDCIF, article 16](https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/article/16).

**Correction.** Définir les regroupements admissibles. Un total par caisse mélange potentiellement plusieurs natures. Préserver la ventilation fiscale et les comptes auxiliaires.

### O11 — Importante — §3, fiscalité arrêtée en 2025

**Pourquoi.** La doctrine fiscale 2026 précise le traitement des paiements mobiles. Leur qualification électronique influence directement la déductibilité au-delà de 250 000 F. Les justificatifs comptent.

**Preuve.** DGI ivoirienne, [BODGI 2026, page 126](https://www.dgi.gouv.ci/assets/documents/EBOOK/BODGI_2026/files/basic-html/page126.html) et [page 127](https://www.dgi.gouv.ci/assets/documents/EBOOK/BODGI_2026/files/basic-html/page127.html).

**Correction.** Actualiser les règles fiscales. Archiver les justificatifs mobiles. Vérifier séparément les dispenses FNE. Le communiqué accessible confirme l'exigence électronique pour les entreprises concernées [DGI, 18 décembre 2025](https://www.fne.dgi.gouv.ci/uploads/communiques/pdf_69444094471dc_FIN_DE_L_USAGE_DE_LA_FACT_NOR_PHYSIQUE.pdf).

## 3. Constats techniques contestables

### O12 — Bloquante — §2, « Les ventes d'origine restent intactes »

**Pourquoi.** C'est faux. La ponction modifie directement trois entités. Le prix principal peut subsister, mais les données sources changent.

**Preuve.** `FlagService.java:169-183` modifie la vente, `MvtTransaction` et `VenteReglement`. `TvaDataServiceImpl.java:100-103` soustrait le montant au compartiment de taux zéro.

**Correction.** Identifier les champs altérés. Reconstituer les montants indépendamment. Inventorier les opérations historiques concernées avant toute reprise.

### O13 — Bloquante — §2, encaissements « fiables »

**Pourquoi.** Le chemin étudié conserve le premier et le dernier règlement lorsqu'il en reçoit plusieurs. Une troisième composante intermédiaire pourrait disparaître. Son admissibilité en amont reste à vérifier.

**Preuve.** `SalesServiceImpl.java:4297-4300,4326-4331`. `VenteReglementServiceImpl.java:93-94` distingue aussi montant tendu et encaissé.

**Correction.** Vérifier les limites réelles. Contrôler chaque ventilation, la monnaie rendue, les arrondis et les anciennes ventes incomplètes.

### O14 — Bloquante — §6, préparation nocturne

**Pourquoi.** Deux modifications suivies d'une suppression avant la nuit peuvent rendre les états intermédiaires irrécupérables.

**Preuve.** `V7.6.48__journal_mois_ventes_modifies.sql:5-23` conserve principalement un mois et une date. Les treize chemins sont mentionnés en commentaire. Cette migration ne fournit aucune version complète.

**Correction.** Capturer les événements dans la transaction métier. Préparer les écritures ensuite. Revoir la promesse de ne rien ajouter à la validation.

### O15 — Importante — §2, preuves insuffisantes ou imprécises

**Pourquoi et preuves.**

- `SalesServiceImpl.java:391-399` reçoit une date. Seul `:1008` impose ici le jour courant. Les sept jours sont configurables (`:435-462`).
- `ReglementFournisseurServiceImpl.java:57-68` donne une date par défaut. La création effective apparaît `:448-459`, l'annulation `:656`.
- `EtatControlBonServiceImpl.java:1044-1050` journalise des différences. Il ne conserve pas deux versions intégrales.
- `PilotageCharges.java:18` définit une collection. L'enregistrement apparaît `:82`.
- `RetourFournisseurServiceImpl.java:465` marque le BL supprimé. L'inverse apparaît `:475-498`. La suppression du mouvement est confirmée `:553-558`.

**Correction.** Distinguer défaut configurable, comportement observé et garantie générale. Retirer les affirmations de fiabilité sans rapprochement.

### O16 — Importante — §2, état TVA incomplet

**Pourquoi.** Le rapport retient surtout les annulations. La requête exclut également un type de vente et les ventes présentes dans `vente_exclu`. Elle utilise la date de modification.

**Preuve.** `TvaDataServiceImpl.java:374-375`. Le calcul initial avant remise est étayé par `SalesServiceImpl.java:2387-2395,2434-2438`.

**Correction.** Documenter toutes les exclusions. Vérifier le calcul final après remise. Ne pas conclure définitivement aux 180 F d'erreur.

## 4. Architecture et garde-fous

### O17 — Bloquante — §6, égalités quotidiennes fausses

**Pourquoi.** Le compte 571 contient aussi dépenses, versements, remboursements et écarts. Son mouvement ne représente donc pas les seuls encaissements. Son solde dépend de l'ouverture.

**Preuve.** A14, A15, A16 et A24 contredisent directement le tableau de contrôle.

**Correction.** Rapprocher par nature, session et mode. Calculer ouverture + entrées − sorties = solde théorique. Comparer ensuite au comptage.

### O18 — Bloquante — §6, §9 et §11, cardinalité incohérente

**Pourquoi.** Une opération produit successivement une écriture unique, deux écritures de correction ou plusieurs écritures à des dates différentes. A3, A7 et A15 le montrent.

**Preuve.** L'unicité proposée ne distingue pas explicitement les étapes comptables.

**Correction.** Identifier séparément événement, version, rôle de l'écriture et lignes. Prévoir l'import répété du même fichier chez le cabinet.

### O19 — Importante — §7, empreintes et seuils

**Pourquoi.** Un administrateur capable de réécrire la base peut recalculer une chaîne locale. Une fraude fractionnée contourne le seuil commun. Deux versements inversés peuvent solder 585.

**Preuve.** `ControleChaine.java:194-227` organise la vérification. `V7.6.49__journal_saisie_point_controle.sql:1-10` décrit un point de contrôle local.

**Correction.** Ancrage externe périodique, contrôle des cumuls, séparation des intervenants et rapprochement individuel des versements.

## 5. Manques des sujets 1 à 3

### O20 — Bloquante — Sujet 1, modification du BL

Le rapport oublie le trop-payé, le changement de fournisseur après règlement et les conséquences sur les produits déjà vendus.

**Preuve.** `EtatControlBonServiceImpl.java:1016-1043` modifie fournisseur, montants, restant et dates.

**Correction.** Conserver les affectations par règlement. Isoler toute avance fournisseur. Recalculer les conséquences sur le coût et les marges.

### O21 — Bloquante — Sujet 2, annulation du règlement

La fiche proposée ignore les quotas consommés, les factures partielles et les règlements ultérieurs dépendants.

**Preuve.** `reglementManager.java:1871-1887,1905-1916` touche plusieurs objets et quotas.

**Correction.** Inventorier chaque effet initial. Restaurer les affectations sans écraser les opérations postérieures. Traiter séparément le mouvement bancaire réel.

### O22 — Bloquante — Sujet 3, correction du mode

Le total constant ne suffit pas. Un changement peut toucher un ticket monnaie, un écart validé ou un reversement déjà rapproché.

**Preuve.** `SalesServiceImpl.java:492-496,552-554,577-586`. `CaisseServiceImpl.java:721-732` supprime effectivement le billetage lors d'une annulation de clôture.

**Correction.** Conserver session, comptage, ventilation, référence externe et dépendances. Corriger sans réouvrir l'ancienne caisse.

## 6. Ampleur et première étape

### O23 — Importante — Lot 1 et promesse de suppression de la ressaisie

Le brouillon annoncé nécessite déjà les règles fiscales, les créances, les remboursements, les écarts et les corrections. Son acceptation ne garantit aucun import exploitable.

**Preuve.** Le §5 reconnaît l'absence de format cabinet. Le lot 1 promet pourtant la fin de la ressaisie. Le lot 2 exige des contrôles fournisseurs prévus au lot 4.

**Correction.** Commencer par une journée de rapprochement, puis un mois. Fournir les anomalies et les pièces sources. Reporter la production comptable officielle.

## Ce qui est solide

- Les 22 exemples chiffrés sont arithmétiquement équilibrés.
- La créance organisme à la vente évite une double comptabilisation.
- Les neuf codes existent dans `NumeComptable.java:13-15`.
- Les champs comptables manquent effectivement dans les quatre entités citées.
- La suppression du mouvement de BL et du billetage est confirmée.
- Les frais d'expédition sont compris dans le HT selon `V8.8.4`.
- `LogServiceImpl.java:93-95` enregistre poste et adresse.

Les statistiques des 608 organismes restent non vérifiées. Certaines sources fiscales et le plan comptable cités étaient inaccessibles. Je ne certifie donc pas chaque numéro de compte.

## Mes désaccords avec la recommandation

Je recommande **une voie A renforcée**, puis une décision sur B après rapprochement réel avec le cabinet.

Un export versionné, archivé et accompagné des corrections peut détecter les changements. Le rapport écarte cette possibilité trop vite.

Je refuse également le lancement simultané des journaux, de la clôture, du scellement et de la trésorerie sans preuve du besoin du cabinet.

## Les trois changements les plus importants

1. **Fiabiliser les événements métier.** Conserver leurs versions et leurs dépendances dès les sujets 1 à 3.
2. **Construire un rapprochement indépendant.** Prouver l'exhaustivité des ventes, règlements, créances et espèces.
3. **Réduire le premier lot.** Faire accepter un export réel par le cabinet avant de construire un registre comptable irréversible.