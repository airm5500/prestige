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
| Déconnexion de plus de 5 s (point C bis) | au moins 1 (8,3 s) | **encore 1**, à 11:10 | constaté, cause non établie |
| `json is undefined` (J30-4), pool (J30-2), NPE `getAccount` (J30-5) | présents | **absents** | constaté |
| Pointage des bons en mode groupe (J30-7), suppression d'une facture de groupe | — | aucune erreur | constaté |

La journée a bien eu de l'activité : il y a eu des ventes, des tickets et des clôtures sur tous les postes. L'absence
d'erreurs ne vient donc pas d'une journée vide.

**Conclusion** : la correction `V7.6.51` fait son effet. Les lenteurs à l'ajout de produit et à la clôture des 30/11 et
01/12 ne se reproduisent pas.

La déconnexion, elle, reste lente par moments : voir le point C bis.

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
- **Correction proposée** : livrer les polices dans le WAR, pour ne plus dépendre de ce qui est installé à l'officine.
  - La police « Century Gothic » elle-même ne peut pas être livrée : elle est sous licence commerciale (Monotype,
    fournie avec Microsoft Office).
  - Le WAR contient déjà les polices libres DejaVu (`jasperreports-fonts`). Une extension de polices déclarée dans le
    WAR fait passer les familles « Century Gothic » et « Times New Roman » par DejaVu Sans et DejaVu Serif.
  - Les jrxml ne changent pas, y compris ceux déjà copiés dans `D:\CONF\LABOREX\REPORTS`. Le PDF sort sur tous les
    postes, avec les polices intégrées au fichier.
  - Le prix à payer : les 9 titres concernés passent de « Century Gothic » à DejaVu Sans, même là où « Century
    Gothic » est installée. L'aspect est donc un peu différent, mais identique sur tous les postes.
  - Aucun téléchargement n'est nécessaire. Les autres polices des modèles, « SansSerif » et « Monospaced », sont
    fournies par Java.
  - Test : vérifier que la famille est trouvée dans le WAR (c'est ce qui échoue aujourd'hui), puis produire le PDF de la
    réserve et contrôler les polices intégrées.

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

### C. Modification d'un client assuré : erreur NPE à la caisse 4 (confirmé ; corrigé sur la branche PRES-/client-sans-principal-0212)

**Où cela se passe**
- Écran de vente (vente assurance, ou vente en dépôt), fenêtre « Modifier infos client », bouton d'enregistrement.
- L'écran envoie `POST client/add/assurance`. Le serveur, dans `ClientServiceImpl.updateOrCreateClientAssurance`
  (ligne 1551), prend la branche « client existant », c'est-à-dire une modification.
- Le 02/12 à 17:16, cet enregistrement a échoué **4 fois en 23 s**, avec une `NullPointerException`. La fiche n'a pas
  été enregistrée, et l'écran n'a montré qu'une erreur.

**Ce que fait le code**
- Avant de modifier, il cherche le lien du client avec son tiers payant **principal** : statut actif, priorité 1.
- Il lit l'organisme de ce lien sans vérifier qu'il a été trouvé. Si le client n'a aucun lien actif de priorité 1,
  c'est la NPE. La même lecture existe pour les clients carnet.

**Ce que montre la base de la capitale du 02/12 (lecture seule, sans colonne nominative)**
- Le client a deux liens. L'ancienne assurance principale est **supprimée en gardant sa priorité 1** (et son RO) ;
  sa date de modification est restée celle de sa création (13/01). L'autre assurance est active, en **priorité 2**,
  depuis une modification de la fiche faite pendant une vente le 20/11 à 12:51:28.
- Il n'a donc aucun lien actif en priorité 1 : la fiche ne pouvait plus être modifiée.
- **Ce n'est pas une régression du 02/12** : la lecture qui plante date de 2020, la recherche du lien principal n'a pas
  changé depuis 2024 ; les versions du 16/11 et du 24/11 auraient planté de la même façon sur ce client.
- **48 clients actifs** sont dans cet état à la capitale. Leur ancienne principale a été supprimée entre octobre 2024
  et septembre 2026, le plus souvent sans changement de date (anciens chemins). Le plantage n'arrive que si l'on
  modifie la fiche d'un de ces clients depuis la vente.
- Le chemin exact qui a supprimé le lien de ce client ne se lit pas dans la base (date non mise à jour) ; le journal du
  20/11 permettrait de le dire.

**Correction (décision du 02/12 : correction complète, sans réparation automatique, script hors Flyway)**
- La fiche (assurance et carnet) reprend, faute de lien actif en priorité 1, le lien qui en tient lieu : le RO actif
  hors carnet, sinon la plus petite priorité, puis le plus ancien. L'assurance choisie dans la fenêtre devient la
  principale, en priorité 1. Sans aucun lien actif : message clair, rien n'est enregistré.
- Script à lancer à la main, après accord : `outils/officine/reprendre-principal-clients-assures.sql` (aperçu, reprise,
  contrôle, retour arrière ; même règle que l'écran ; n'affiche aucun nom).
- Tests : `PrincipalDeRepliCoherenceTest` (20 000 comptes tirés au hasard) ; `test-client-sans-principal-0212.js`
  (vrai chemin de l'écran, 4 cas dont un carnet et un témoin ; 11 échecs sur l'ancien code) ;
  `test-reprise-principal-clients-assures-0212.js` (400 clients, choix du script = choix de l'écran, bilan, relance,
  retour arrière).

### C bis. Connexion et déconnexion lentes (constaté ; régression signalée par l'officine)

Ce point manquait à la première version de ce rapport. Pourtant, le journal du support le signale, et l'officine dit
que la lenteur n'existait pas avec les versions du 16/11 et du 24/11.

**Ce que disent les pièces**
- **Déconnexion de plus de 5 s** : 3 fois, du 01/12 à 17:33 au 02/12 à 11:10. Une a donc eu lieu après la mise à jour
  de 04:47.
  - Seule celle du 01/12 a son détail : 8,3 s, en une seule tentative, réponse HTTP 200. Le temps a donc été passé à
    attendre la réponse, et non en nouvelles tentatives.
- **Connexion de plus de 5 s** : une fois, le 02/12 à 06:21, juste après le redémarrage du serveur. Elle ne compte pas.
- **Les connexions et déconnexions entre 1 et 5 s ne sont relevées nulle part.** Le seuil est de 5 s, et la surveillance
  des déconnexions n'existe que depuis le 29/11. Ces journaux ne permettent donc pas de comparer avec le 16/11 ou le
  24/11.

**Ce qui a changé depuis le 24/11**
- **Côté serveur**, la déconnexion n'a presque pas changé. Elle écrit un indicateur, ferme le journal de pointage,
  cherche le nom du poste par le réseau, puis écrit l'afficheur client. Depuis le 20/11, l'écriture est même plus
  légère.
- **Le changement est l'arrivée des ventes en saisie** (cahier du 24/11, installées le 30/11).
  - Chaque écran de vente envoie un battement régulier au serveur.
  - Le 30/11 et le 01/12, ces battements restaient bloqués jusqu'à 50 s par les verrous du déclencheur (avant
    `V7.6.51`).
  - Or un navigateur n'ouvre que 6 connexions à la fois vers un même serveur. La demande de déconnexion attendait donc
    son tour (analyse et test du 01/12, `test-deconnexion-requetes-bloquees-0112.js`).
- **Deux corrections sont dans la version installée** :
  - `V7.6.51` supprime ces verrous ;
  - l'écran abandonne les requêtes en cours avant de se déconnecter (commit `096fad2c7`).
- **Il reste pourtant une déconnexion de plus de 5 s, le 02/12 à 11:10.** Les journaux ne montrent à cette heure ni
  attente de verrou ni requête SQL lente : **sa cause n'est pas établie.**

**Proposition**
- Un test de délai de la connexion et de la déconnexion, par le vrai chemin de l'écran : écran de vente ouvert, puis
  déconnexion ; ensuite, connexion jusqu'au premier écran prêt.
- Le lancer sur le paquet du 21/11 (`2f609bc4a`, le plus proche du 24/11) et sur le paquet actuel, un après l'autre et
  sur la même base, pour chiffrer la régression étape par étape.
- Ajouter côté serveur la durée de chaque étape de la déconnexion (indicateur, pointage, nom du poste, afficheur), sans
  aucune donnée personnelle.

### D. Facturation des groupes lente (constaté)

- `POST groupe-tierspayant/facturation-groupe` : **9 requêtes de plus de 5 s** depuis le 01/12 09:03.
  - Le 02/12 à 09:21, une requête a été signalée bloquée : elle a pris **40 s** (caisse 2).
  - Pendant ce temps, aucune requête SQL ne dépasse 2 s : la lenteur vient donc d'un grand nombre de petites lectures
    (`GroupeTierspayantController.findItems`), et non d'une seule requête lourde.
- `POST groupe-tierspayant/transaction` : 3 requêtes de plus de 5 s.
- **Proposition** : mesurer sur une copie, par nombre de bons, puis regrouper ces lectures.

### E. SMS refusés par Orange : contrat expiré (mis de côté le 02/12)

- **9 refus** depuis le 01/12 à 15:02, code `POL0001`. Orange répond « Expired contract ».
- Ce point n'est pas traité : vous l'avez mis de côté le 02/12.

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
- **Tableau de bord des bons** lent : 1 fois, à 21:20.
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

1. **Polices (A)** : les livrer dans le WAR par l'extension de polices DejaVu. Les 9 titres prennent alors partout
   l'aspect DejaVu Sans.
1 bis. **Connexion et déconnexion (C bis)** : mesurer par un test l'écart entre le paquet du 21/11 et le paquet
   actuel, puis corriger l'étape qui ralentit.
2. **Ventes en attente (B)** : attendre le journal du 03/12 à 07:10, ou écrire dès maintenant le test de reproduction ?
   Si l'officine ne fait pas de garde de nuit, `VENTE_FIN_GARDE` = 00:00 remet le retrait à 00:10, hors ouverture.
   C'est un réglage de la base de production : la décision vous revient.
3. **Client assuré (C)** : écrire le test, puis corriger ?
4. **Facturation des groupes (D)** : mesurer, puis optimiser ?
5. **Imprimante de SERVEURHP (F)** : action sur place, à transmettre à la pharmacie. Orange (E) est mis de côté.
6. **Version installée** : quel WAR a été déployé à 04:47 (son empreinte) ?
