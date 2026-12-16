# Sonde des gels et des opérations lentes : mise en route et conduite à tenir

## 1. Mise en route dans une officine

1. Après la mise à jour (migration V8.5.1), le paramètre `SONDE_GELS_ACTIF` existe et vaut **0** : la sonde ne fait
   rien.
2. Pour l'activer : passer `SONDE_GELS_ACTIF` à **1** dans les paramètres. Ni redémarrage ni redéploiement : chaque
   poste l'applique au prochain chargement de Prestige (F5 ou nouvelle connexion).
3. Vérifier sur une caisse : une petite pastille bleue apparaît en bas à gauche (« gels 0 · lentes 0 »).
4. Pour l'arrêter : remettre à **0**. Les caisses s'arrêtent à leur envoi suivant (une minute au plus).

Coût mesuré : rien de sensible à la frappe (+0,01 ms par touche), mêmes mises en page. On peut la laisser active en
permanence.

## 2. Où lire les mesures

- Chaque poste qui a son Payara : `<domaine Payara>/logs/sonde-gels-AAAA-MM-JJ.log` (par exemple
  `D:\payara5\payara5\glassfish\domains\domain1\logs\`). Une ligne par onglet et par minute d'activité (un
  onglet sans frappe ni clic depuis 10 min : une ligne toutes les 10 min au plus). Le fichier est plafonné à 20 Mo par
  jour et gardé 30 jours. Réunir les fichiers de tous les postes : `SONDE_GELS_RAMASSAGE.md` (dossier par poste,
  script `outils/diagnostic/ramasser-sonde-gels.py`).
- Chaque ligne contient : `date`, `poste`, `adresse` (IP de la caisse), `utilisateur`, `navigateur`, `ecran` et :
  - `touches` : nombre de touches par tranche de délai (`moins100`, `de100a300`, `de300a1000`, `plus1000`, `pireMs`) ;
  - `lentes` : touches de plus de 300 ms (heure, délai, champ, écran) ;
  - `gels` : page bloquée plus de 1 s (heure, durée, écran, appels au serveur juste avant ou en cours) ;
  - `operations` : par action de la vente, nombre, nombre de lentes, pire durée ;
  - `operationsLentes` : chaque opération au-delà du seuil (heure, action, `totalMs`, `serveurMs`, `navigateurMs`,
    statut ; depuis la 2.0, `id` de l'appel, `dureeServeurMs` dans Payara et `reseauMs`).
- Sonde 2.0 (16/12) : `version`, `poste` obligatoire et stable avec `posteSource`, `serveur` et `domaine` du Payara
  qui reçoit, `chargement.id` (un par chargement de page, `sequence` 1, 2, 3… dedans), `cumul` depuis le chargement,
  `ecartes` (`caches` : page cachée ; `veilles` : écart de plus de 30 s, jamais un gel), `veilles`, `bloquees`
  (touche bloquée, sans la touche : `repetitions` = frappes écartées des délais, `frappes` = toute la rafale ; flèches,
  effacement et pages maintenus exprès ne sont jamais des touches bloquées) et `touches.bloquees` (répétitions écartées des délais), et pour chaque gel sa
  `cause` (retour Ajax, grille, mise en page, contrôleur, hors ExtJS) et `causeChemin`. `autreSonde` : un ancien
  script Tampermonkey est sur le poste ; la sonde intégrée ne mesure pas, retirer le script.
- Mesure d'une operation : du geste (Entree, Suppr ou clic dans les 1,5 s) a la fin de l'appel de l'action, puis
  l'image suivante. `serveurMs` = serveur et reseau ; `navigateurMs` = le reste. L'ajout et le calcul du net qui le suit
  sont deux operations ; un rechargement de grille fait par un second appel n'est pas inclus. Ecran de vente seulement.
- Actions suivies et seuils : `ajout`, `suppression`, `modification` (quantité ou prix), `net`, `attente` : 1 s ;
  `validation` (clôture) : 2 s.
- Sur la caisse : la pastille compte gels, touches lentes et opérations lentes ; le bouton ⤓ télécharge le relevé des
  5 000 dernières touches de ce poste (délai, champ, écran ; depuis la 2.0, plus le caractère tapé : « caractere », ou
  le nom d'une touche de commande comme Enter ou F2). Il reste sur le poste.
- Aucune donnée de patient ni de vente (produit, quantité, montant, client) n'est écrite au serveur.

## 3. Que faire quand ça arrive

Toujours commencer par noter : **caisse (adresse), heure, action ou écran**, et regarder si c'est **une caisse** ou
**toutes**, **une heure** ou **toute la journée**.

### a. Opération lente, part `serveurMs` grande (le serveur ou la base répond lentement)
1. Même heure sur plusieurs caisses ? Oui : charge du serveur ou de la base. Regarder dans le même créneau
   `server.log` du domaine (pool de connexions, interblocages, « MonitorInvocationsTask delayed »), la mémoire de
   Payara et la sauvegarde MariaDB (une sauvegarde pendant l'ouverture fige les ventes).
2. Une seule action toujours lente (par exemple `validation` à 3 s partout) : défaut de l'application ; comparer avec
   les mesures RUM de la même heure (`v1/support/rum`) et ouvrir un point avec la ligne du journal.
3. Une seule caisse : réseau de cette caisse (câble, Wi-Fi, commutateur) ; tester un `ping` continu vers le serveur
   pendant l'ouverture.

### b. Opération lente, part `navigateurMs` grande, ou gels sans appel au serveur en cours
Le navigateur de la caisse est en cause.
1. Une seule caisse : mémoire du poste (Gestionnaire des tâches), onglets ou extensions de Firefox, Prestige ouvert
   depuis plusieurs jours (fermer et rouvrir Firefox chaque matin), antivirus qui analyse le navigateur.
2. Toutes les caisses, même écran : défaut d'affichage de l'application (comme le volet du ticket monnaie du 10/12) ;
   faire un profil Firefox (F12 > Performances) pendant la manœuvre lente et ouvrir un point.
3. `noeudsDom` très élevé dans les gels (plusieurs dizaines de milliers) : l'écran a accumulé des éléments ; recharger
   la page règle le cas sur le moment, à signaler.

### c. Touches lentes (`lentes`, tranche `plus1000`) sans opération lente
Regarder le `champ` et l'`ecran` : un même champ partout désigne l'écran (défaut à corriger) ; une seule caisse
désigne le poste (point b.1).

### d. Rien dans le fichier alors qu'une caisse se plaint
1. La pastille est-elle affichée sur la caisse ? Non : paramètre à 0, ou page pas rechargée depuis l'activation.
2. Pastille affichée mais rien au serveur : le fichier du jour a peut-être atteint son plafond (dernière ligne
   `{"plafond":...}`) ; télécharger alors le relevé par le bouton ⤓ de la caisse.

## 4. Configuration utile

| Réglage | Où | Valeur conseillée |
|---|---|---|
| `SONDE_GELS_ACTIF` | paramètres Prestige | 1 pendant le suivi des gels, sinon 0 |
| Seuils (1 s, 2 s validation ; touche lente 300 ms ; gel 1 s) | dans `sonde-gels.js` | à ne changer qu'avec une nouvelle version |
| Taille et durée du journal | `SondeGelsJournal` (20 Mo par jour, 30 jours) | idem |
| Sauvegarde MariaDB | planificateur du serveur | hors des heures d'ouverture |
| Firefox des caisses | poste | à jour, sans extension inutile, fermé et rouvert chaque matin |
