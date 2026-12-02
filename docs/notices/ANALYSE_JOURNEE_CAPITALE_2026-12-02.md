# Capitale, journée du 02/12/2026 : analyse des journaux

Analyse faite le 02/12/2026 au soir, à partir de l'archive `capitale02122026.rar` :

- les `server.log` des 7 Payara (SERVEURHP et les caisses 2 à 6) ;
- `SERVEURHP.err` et `SERVEURHP-slow.log` (MariaDB) ;
- `journal_support_20261202_capitale.xls` ;
- les événements du support des postes.

Aucune base n'a été lue ni modifiée. Le texte des messages et les données des patients ne sont pas repris.

Statut :

- « constaté » : visible dans les journaux ;
- « confirmé » : prouvé par un test ou reproduit ;
- « probable » : cohérent avec les pièces, mais pas reproduit.

## 1. La version installée

- Prestige a été redéployé sur SERVEURHP le 02/12 à **04:47** (heure des journaux). Le serveur a ensuite été redémarré
  à 06:16, et MariaDB l'a été aussi.
- Le journal du support donne la version de ce build : **« 2026-12-02 04:12 UTC »**.
  - Ce n'est pas le paquet `b0ff65e4d`, dont le build date de 03:50 UTC.
  - C'est **probablement** un build d'integration fait après la fusion `b3e3fcfc5` (04:09 UTC). Son code est le même
    que celui de `b0ff65e4d` : cette fusion n'ajoutait qu'un test.
  - **À confirmer** : quel WAR a été installé ? L'empreinte SHA-256 du fichier suffit.
- Avant ce déploiement, le 01/12, la capitale tournait sur le build du 30/11 (01:34 UTC). Ce build n'avait pas
  `V7.6.51`, la correction des interblocages.

## 2. En bref

| Sujet | 01/12 | 02/12 | Statut |
|---|---|---|---|
| Interblocages MariaDB (`marquer_mois_vente`) | 28, jusqu'à 19:53 | **0** | constaté |
| Requêtes de plus de 2 s, entre 07 h et 21 h | 41 | **8** | constaté |
| Ajout de produit ou clôture de vente de plus de 5 s | plusieurs, dont un blocage de 2 min 22 s | **aucun** | constaté |
| Connexions coupées (MariaDB) | 226 | 72, dont 40 au redémarrage de 05 h | constaté |
| `json is undefined` (J30-4), pool (J30-2), NPE `getAccount` (J30-5) | présents | **absents** | constaté |
| Pointage des bons en mode groupe (J30-7), suppression d'une facture de groupe | — | aucune erreur | constaté |

La journée a bien eu de l'activité : il y a eu des ventes, des tickets et des clôtures sur tous les postes. L'absence
d'erreurs ne vient donc pas d'une journée vide.

**Conclusion** : la correction `V7.6.51` fait son effet. Les lenteurs à l'ajout de produit et à la clôture des 30/11 et
01/12 ne se reproduisent pas.

## 3. Points relevés, du plus important au moins important

### A. PDF de la suggestion réserve impossible à la caisse 5 : police absente (constaté)

- **7 échecs** :
  - le 01/12 à 09:03 et à 15:16 ;
  - le 02/12 à 08:04, 08:13, 08:19, 08:20 et 08:23.
- Le message est le même à chaque fois : `Font "Century Gothic" is not available to the JVM`.
- Le PDF ne sort pas, et l'utilisateur a réessayé cinq fois. Payara de la caisse 5 s'est ensuite arrêté puis relancé à
  08:22 : c'est **probablement** une tentative de l'utilisateur pour débloquer.
- **Cause** : les deux modèles de la réserve (`rp_suggestion_reserve_reserve_ligne.jrxml` et
  `rp_suggestion_reserve_compte_rendu_geo.jrxml`) mettent leur titre en « Century Gothic ».
  - Ce titre a été ajouté par le plan du 29/11 (commit `945baf5f3`).
  - Cette police est installée sur les autres postes, mais pas sur la caisse 5.
  - Sept autres modèles l'utilisent aussi (articles vendus, statistiques par famille). Aucun échec n'est visible pour eux
    dans ces journaux.
- **Correction proposée** :
  - mettre le titre dans une police livrée avec le WAR (le WAR contient déjà `jasperreports-fonts`) ;
  - tester sur un poste sans la police, puis recopier les modèles dans `D:\CONF\LABOREX\REPORTS`.
  - En attendant, installer la police sur la caisse 5 débloque l'impression.

### B. Ventes en attente de la veille : attente de verrou de 50 s dans le traitement de nuit (constaté ; cause probable)

**Ce qu'on voit**
- Le traitement de 00:10 retire les ventes en attente de la veille :
  - le 01/12, sur 6 ventes, **4** ont attendu un verrou pendant 50 s ;
  - le 02/12, sur 5 ventes, **3** ont attendu de même.
- Les ventes sont bien archivées puis supprimées. En revanche, pour ces 7 ventes, le geste « EXPIRER » **manque au
  journal des ventes en saisie** (le journal de preuve).

**Cause probable**
- Le retrait d'une vente supprime ses lignes, ce qui déclenche `marquer_mois_vente`.
- Sans `V7.6.51`, ce déclencheur parcourait toute la table des ventes et verrouillait chaque vente lue.
- La vente suivante attendait donc ce verrou, jusqu'à la limite de 50 s.
- Aux deux dates, `V7.6.51` n'était pas encore installée : elle l'a été à 04:47 le 02/12.

**Ce qui change à partir du 03/12**
- Avec la garde de nuit (`VENTE_FIN_GARDE` = 06:10), le passage de 00:10 ne retire plus les ventes de la veille :
  elles sont retirées au passage de **07:10**, pendant l'ouverture.
- Si l'attente de verrou revenait, `VenteSaisieService` resterait bloqué pendant ce temps : il traite une demande à la
  fois. La mise en attente et la reprise des ventes seraient alors ralenties, jusqu'à 50 s par vente retirée.
- C'est peu probable avec `V7.6.51`, mais ce n'est pas prouvé.

**À vérifier dans le journal du 03/12 vers 07:10**
- La ligne « Ventes en attente de la veille traitées : N » doit apparaître.
- Aucune ligne « expiration de la vente … » ne doit l'accompagner.

**Proposition**
- Un test qui reproduit le retrait de plusieurs ventes en attente, avec le déclencheur.
- Si le défaut est confirmé, une correction : retirer chaque vente dans sa propre transaction, après le geste
  « EXPIRER ».

### C. Modification d'un client assuré : erreur NPE à la caisse 4 (constaté ; cause suspectée)

- Le 02/12 à 17:16, l'enregistrement d'un client assuré a échoué **4 fois en 23 s** : `NullPointerException` dans
  `ClientServiceImpl.updateOrCreateClientAssurance` (ligne 1551).
- Le code lit le tiers payant principal actif du client sans vérifier qu'il existe. Le client concerné n'en avait
  probablement pas : son lien est désactivé ou absent.
- L'utilisateur n'a pas pu enregistrer la fiche, et il n'a reçu aucun message clair.
- Ce code date de 2020 : le défaut existait avant le 02/12.
- **Proposition** : un test qui reproduit le cas, puis un message clair au lieu de l'erreur, et une fiche
  enregistrable.

### D. Facturation des groupes lente (constaté)

- `POST groupe-tierspayant/facturation-groupe` : **9 requêtes de plus de 5 s** depuis le 01/12 09:03.
  - Le 02/12 à 09:21, une requête a été signalée bloquée : elle a pris **40 s** (caisse 2).
  - Pendant ce temps, aucune requête SQL ne dépasse 2 s : la lenteur vient donc d'un grand nombre de petites lectures
    (`GroupeTierspayantController.findItems`), et non d'une seule requête lourde.
- `POST groupe-tierspayant/transaction` : 3 requêtes de plus de 5 s.
- **Proposition** : mesurer sur une copie, par nombre de bons, puis regrouper ces lectures.

### E. SMS refusés par Orange : contrat expiré (constaté, hors du code)

- **9 refus** depuis le 01/12 à 15:02, code `POL0001`. Orange répond « Expired contract ».
- Ni les SMS à l'administrateur ni les notifications aux clients ne partent.
- **Action** : le titulaire du compte Orange doit renouveler le contrat. Rien n'est à changer dans Prestige.

### F. Ticket Z non imprimé sur SERVEURHP (constaté)

- Le 02/12 à 21:41 et à 21:42 : « le serveur Prestige du poste SERVEURHP ne voit pas d'imprimante par défaut ».
- Le ticket Z est enregistré, et il pourra être réimprimé.
- **Action** : choisir une imprimante par défaut sous le compte du service Payara de SERVEURHP, ou faire le Z depuis une
  caisse.

### G. Étiquettes : erreur JavaScript à la fermeture de la fenêtre (constaté, sans effet sur les données)

- Le 02/12 à 09:48 : `OGrid is undefined` dans `etiquette/action/addBis.js`. La fenêtre « Créer » a été fermée avant la
  fin du chargement de sa grille.
- C'est la même famille que J30-8 (fenêtre fermée avant la réponse), mais sur un autre écran. Le code est ancien.
- **Proposition** : tester l'existence de la grille dans le rappel du chargement.

### H. Petits points et bruit

- **Caisse 4, 08:42–08:43** : la base était injoignable pendant une minute pour le PDF des factures de groupe (écran
  JSP) : `Communications link failure`, `Connection timed out`. Le cas est isolé et ne s'est pas répété.
- **Connexion bloquée 30 à 60 s après plusieurs mots de passe faux**, depuis 3 postes : c'est la protection prévue.
- **Déconnexion lente** (plus de 5 s) : 3 fois depuis le 01/12. **Tableau de bord des bons** lent : 1 fois, à 21:20.
- **Bruit à ne pas traiter** :
  - certificat SSL de la console d'administration expiré : environ 60 avertissements par poste ;
  - fuites `ThreadLocal` au redéploiement ;
  - auto-diagnostic : adresse `SUPPORT_EMAIL` non réglée ;
  - le surveillant classe l'extinction normale des postes, vers 05:56–07:17, en « arrêt brutal ».
- **Contrôles de nuit de 04:15**, faits par l'ancienne version, sur des données anciennes :
  - 500 commandes sans ligne ;
  - 274 lots périmés non marqués ;
  - 10 dossiers de règlement sans détail ;
  - 1 vente terminée sans mouvement de caisse.

  Ces chiffres sont à suivre : ils ne viennent pas de la journée.

## 4. À décider

1. **Police de la caisse 5 (A)** : corriger les modèles (police livrée avec le WAR), installer « Century Gothic » sur la
   caisse 5 en attendant, ou les deux ?
2. **Ventes en attente (B)** : attendre le journal du 03/12 à 07:10, ou écrire dès maintenant le test de reproduction ?
   Si l'officine ne fait pas de garde de nuit, `VENTE_FIN_GARDE` = 00:00 remet le retrait à 00:10, hors ouverture.
   C'est un réglage de la base de production : la décision vous revient.
3. **Client assuré (C)** : écrire le test, puis corriger ?
4. **Facturation des groupes (D)** : mesurer, puis optimiser ?
5. **Orange (E)** et **imprimante de SERVEURHP (F)** : actions sur place, à transmettre à la pharmacie.
6. **Version installée** : quel WAR a été déployé à 04:47 (son empreinte) ?
