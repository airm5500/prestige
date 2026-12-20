# Plan du 20/12/2026 : rapport point par point, avant de commencer

Analyse en lecture seule : code de l'intégration à jour, copie de la base plaque, fichiers
`plaque17-18-19-20` (MariaDB, requêtes lentes, journal support, caisse1 à caisse3). Rien n'a été modifié.
Chaque point se termine par les questions à trancher.

---

## 1. Suggestion de réserve automatique : un « utilisateur système »

**Ce qui se passe aujourd'hui**
- Une suggestion automatique naît après une vente (pour regarnir le rayon) ou après l'entrée en stock d'un BL.
  Elle est enregistrée au nom de la personne de l'opération : la caissière de la vente, ou l'agent du BL.
- Le logiciel réutilise la suggestion automatique ouverte du même emplacement et du même sens, quel que soit
  l'utilisateur. Le nombre de caissières n'est donc **pas** la vraie cause des suggestions multiples.
- **La vraie cause** : dès qu'une suggestion est ouverte pour traitement, elle ne reçoit plus de produits (règle
  du 15/12, point 5). La vente suivante en crée donc une nouvelle, au nom de la caissière de cette vente. D'où
  l'impression d'« une suggestion par caissière ».
- Dans plaque, 5 suggestions automatiques sont encore ouvertes. On en crée de 2 à 12 par jour du 17 au 20/12.
  Celle qui crée une suggestion n'est jamais celle qui la traite.
- Un utilisateur système existe déjà (compte « 00 », rôle système, désactivé).

**Ce que la demande changerait**
- Le créateur des suggestions automatiques devient « Système ». L'emplacement reste celui de la vente ou du BL :
  le compte « 00 » est rattaché à l'emplacement 1, et une officine à plusieurs emplacements doit garder le bon.
- La colonne « Créée par », l'export Excel et la fenêtre de traitement afficheront « Système ».
- Le filtre « utilisateur » de la liste ne montrera plus, pour une caissière, les suggestions nées de ses ventes.

**Questions**
1. « Système » vaut-il aussi pour les suggestions d'un BL, ou garde-t-on l'agent de l'entrée en stock ?
   *Ma recommandation* : « Système » partout, et le BL reste visible sur chaque ligne.
2. Voulez-vous aussi **une seule suggestion automatique ouverte par emplacement et par sens**, même après une
   ouverture ? C'est ce qui supprimerait vraiment les doublons. Cela revient sur la règle du 15/12 : on peut
   continuer d'ajouter des produits à une suggestion ouverte mais pas en cours de saisie.
3. Les suggestions automatiques déjà ouvertes : on les laisse, ou on fusionne celles d'un même sens ?

---

## 2. Fusion de suggestions de réappro : statut et bouton (i)

**Ce qui se passe aujourd'hui**
- FUSIONNER accepte tous les statuts. Les lignes des suggestions cochées vont dans la première ; pour un même
  produit, les quantités s'additionnent. **Les autres suggestions sont supprimées**.
- La suggestion obtenue passe **toujours « MANUELLE »**, quels que soient les statuts d'origine. C'est le défaut
  que vous décrivez.
- **Risque actuel** : une suggestion commandée qui passe « MANUELLE » n'est plus vue comme commandée. On peut alors
  la commander une seconde fois (CSV ou PharmaML).
- Rien ne garde la trace des suggestions fusionnées, sauf pour les commandées (journal interne). Il n'y a pas
  encore de bouton (i) sur cette liste.
- « commandé.csv » correspond au statut commandé avec le mode CSV. Dans plaque : 310 en cours, 13 commandées CSV,
  aucune clôturée.
- **Défaut ancien suspecté** : rouvrir une suggestion clôturée la repasse « EN COURS ». C'est pour cela qu'il n'y
  en a aucune clôturée dans plaque.

**Ce que la demande changerait**
- Deux clôturées → « CLÔTURÉE » + (i) « suggestion R1 et R2 fusionné et clôturé ».
- Deux commandées → « CLÔTURÉE » + (i) « suggestion R1 et R2 commandé et fusionné ».
- Deux commandées CSV → « CLÔTURÉE » + (i) « suggestion R1 et R2 commandé.csv et fusionné ».
- La provenance (références, statut et mode d'origine, date, utilisateur) doit être enregistrée. Elle est relue
  par la liste pour la bulle (i), et un test la relit.

**Questions**
1. **Cas mélangés** : clôturée + commandée, CSV + PharmaML, ou une suggestion encore modifiable (manuelle, auto,
   en cours) + une clôturée ou commandée. *Ma recommandation* : « MANUELLE » dès qu'une des suggestions est encore
   modifiable, « CLÔTURÉE » sinon, et la bulle (i) dit toujours d'où vient chaque partie.
2. Une suggestion obtenue en fusionnant des commandées doit-elle être **verrouillée** ? *Ma recommandation* : oui,
   on ne peut plus la commander, pour éviter la commande en double.
3. Les suggestions fusionnées : on les supprime comme aujourd'hui, ou on les garde avec le statut « fusionnée dans
   R » ? *Ma recommandation* : on les garde, pour que la bulle (i) se vérifie.
4. Avec trois suggestions ou plus, faut-il le texte « suggestion 1, 2 et 3 … » ?
5. Je corrige aussi la réouverture d'une clôturée qui repasse « EN COURS » ? Il faudra d'abord un test qui le
   prouve.

---

## 3. Ventes ratées : motif « manque dans nos rayons »

**Ce qui se passe aujourd'hui** : les motifs sont dans une table, et les 9 actuels y sont, « Autre » en dernier.
Aucun écran ne permet de les gérer, et aucun motif n'a de comportement particulier. Dans plaque, aucune vente
ratée n'est encore saisie.

**Ce que la demande changerait** : une migration ajoute le motif, sans toucher au code. Il apparaît dans la saisie,
le registre (écran, PDF, Excel, CSV) et l'analyse (écran, PDF, Excel). Le test de rapprochement les compare tous
avec la base. Risque quasi nul.

**Questions**
1. Le libellé est-il exactement « Manque dans nos rayons » ?
2. Sa place dans la liste : juste avant « Autre » (*ma recommandation*) ou juste après « Rupture de stock » ?
3. Le sens : le produit est en stock, mais en réserve et pas au rayon ? Faut-il seulement l'enregistrer, ou
   déclencher aussi quelque chose, comme proposer le produit dans la suggestion de réserve ?

---

## 4. Base plaque : journaux, fichier support, vente sans mouvement, suggestions bloquées

### 4.a « Ventes terminées sans mouvement de caisse » : rien de nouveau
- La ligne vient de la veille de cohérence du Centre de support, qui regarde 90 jours en arrière. Elle signale
  **4 cas, 0 nouveau**.
- Ces 4 cas sont deux paires vente + annulation, du **29/09** (11 800 F) et du **11/10** (6 530 F), à l'espèce.
  Chaque paire s'équilibre à 0 en caisse.
- La cause est l'ancien défaut de clôture incomplète : la vente passait en « terminée » malgré une erreur au
  milieu. Il est corrigé depuis septembre, mais plaque n'a reçu cette correction qu'à la mise à jour du 08/12.
- **Aucun cas depuis le 08/12**, aucun du 17 au 20/12. Les journaux n'ont aucune erreur à la clôture d'une vente.
- Ces 4 lignes disparaîtront seules du contrôle vers le 28/12 et le 09/01.
- **Défaut suspecté, non prouvé** : l'annulation d'une vente qui n'avait jamais sorti de stock a écrit un
  mouvement de stock. Si elle a remis les boîtes en stock, 4 boîtes sont en trop (3 articles le 29/09, 1 le
  11/10). Le logiciel ne refuse pas encore l'annulation d'une vente sans mouvement de caisse.

**Questions** : 1. Est-ce bien cette ligne du journal du support que vous avez vue ? 2. Je vérifie le stock de ces
4 articles, et je masque ces deux paires du contrôle (ou je les marque « ancien cas, corrigé le 08/12 ») ?
3. Faut-il refuser à l'avenir l'annulation d'une vente sans mouvement de caisse ? Il faudra d'abord un test.

### 4.b Les deux suggestions impossibles à supprimer
- `SR-RAY-7V53Q` est en fait **SR-RAY-7VJ3Q**. L'autre est **SR-RES-261208-192600**. Toutes deux sont « EN COURS ».
- La suppression est refusée exprès : elles contiennent des lignes **déjà traitées** (73 lignes et 476 boîtes pour
  la première, 13 lignes et 206 boîtes pour la seconde). Supprimer cacherait des mouvements de stock bien réels.
- **Le vrai défaut** : il n'existe aucun moyen de **terminer** une suggestion traitée en partie.
  - Retirer les lignes restantes la laisse « EN COURS ».
  - Les lignes en échec (stock du rayon insuffisant, rien à envoyer) échouent à chaque nouvel essai.
  - La seule autre voie, l'annulation par mouvement inverse, déferait les 682 boîtes déjà déplacées.
- Le stock insuffisant d'origine n'est plus en cause.

**Proposition** : un bouton « Clôturer » sur une suggestion en cours qui a déjà des lignes traitées, avec la
confirmation dans le bouton. Les mouvements faits sont gardés, les lignes non traitées sont retirées avec un motif,
et la suggestion passe « traitée ». Retirer la dernière ligne restante la clôture aussi. Il faudra d'abord un test
qui échoue.

**Questions** : 1. Je clôture ces deux suggestions en gardant leurs mouvements (*ma recommandation*) ? 2. Quel
libellé : « Traitée » ou « Clôturée partiellement » ? 3. Faut-il proposer de relancer d'abord les lignes encore
proposées (8, 5 et 3 boîtes ; 2 boîtes) ?

### 4.c Journaux MariaDB, requêtes lentes, support et caisses (17 au 20/12)

| # | Constat | Logiciel ou environnement |
|---|---|---|
| 1 | **caisse2 n'a pas la bonne version** : elle affiche celle du 14/12, avec un Payara plus ancien, et garde l'ancien rythme de sonde de la base (3 toutes les 2 min). Elle produit 85 % des « Aborted connection » de MariaDB et tous les gros gels : **387 gels le 19/12 au soir** dans l'écran de vente, jusqu'à 4,4 s, qui augmentent avec le nombre de ventes faites dans le même onglet. | Installation : **à redéployer** |
| 2 | **Saut d'heure de 2 jours exactement sur SERVEUR** le 18/12 à 23:45, au moment d'une synchronisation de l'heure. Ensuite, plus aucune tâche planifiée ne tourne (garde, sonde, contrôles) jusqu'à l'arrêt du poste à 01:31. En journée, elles resteraient arrêtées jusqu'au redémarrage de Payara. | Défaut probable du logiciel : à reproduire |
| 3 | **caisse3 fragile** : 12 h d'arrêt brutal de Windows (17/12 16:52 → 18/12 05:00), moins de 1 Go de mémoire libre, coupures vers la base le 18/12 et le 20/12 que MariaDB ne voit pas, connexions à la base sans vérification ni délai. | Environnement (alimentation, mémoire, réseau) et réglage du pool |
| 4 | **MariaDB sain** : 4 arrêts, tous des extinctions de Windows la nuit ; aucun plantage, aucune alerte. Le journal pèse 144 Mo parce qu'il n'est jamais vidé ; 76 % viennent d'un avertissement arrêté le 18/12 par le réglage `skip-name-resolve`. Un seul interblocage, sans effet : deux postes vidaient en même temps la liste des postes. | Exploitation (vider le journal) ; interblocage bénin |
| 5 | **Requêtes lentes** : 86 % sont les sauvegardes (chaque heure, et à 13:00 par une autre machine). La table `stock_snapshot` pèse **328 Mo pour 7 682 lignes** et fait durer la sauvegarde de 13:00 jusqu'à 28 s. Les requêtes de l'application (de 2 à 3,8 s) tournent la nuit ou au démarrage, jamais pendant une vente. | Défaut probable du logiciel (taille de `stock_snapshot`) |
| 6 | **Journal support** : adresse du support vide (aucun incident envoyé) ; une erreur JavaScript dans « Ventes terminées » sur caisse2 le 20/12 à 14:19, sur l'ancienne version ; **33 nouvelles « suggestions sans détail »** ; certificat SSL de Payara expiré ; PharmaML non configuré. | Réglages à faire ; suggestions : à analyser |

**Questions**
1. Je prépare la marche à suivre pour redéployer caisse2 ?
2. J'essaie de reproduire le saut d'heure sur le poste local, pour prouver l'arrêt des tâches planifiées ?
3. J'analyse les 33 suggestions sans détail, avec le point 4.b ?
4. J'analyse la table `stock_snapshot`, pour la purger ou l'alléger ?

---

## 5. Étiquette personnalisée : le grossiste reste à l'impression

**Ce qui se passe aujourd'hui**
- Après l'entrée en stock, « imprimer les étiquettes » ouvre Étiquetage Pro sur l'onglet Impression Prestige.
- Dans Personnalisation, décocher le grossiste puis Valider enregistre un réglage **commun à toute la pharmacie**,
  pour ce type de code et cette taille d'étiquette.
- **Défaut, établi par le code** : l'impression du BL, du panier et d'une ligne de la gestion des étiquettes passe
  par une autre route. Celle-ci **ignore exprès la personnalisation pour les étiquettes à code-barres** (choix du
  11/10, « le code-barres classique garde son dessin »). Elle dessine toujours la ligne « grossiste - date ».
- Plaque utilise justement le code-barres (CODE128, 38 × 21,2). La même personnalisation est respectée dans
  l'impression interne d'Étiquetage Pro, mais pas dans celle d'après l'entrée en stock.
- Dans la copie de plaque, la personnalisation enregistrée le 19/12 garde encore le grossiste coché : soit le
  retrait n'a pas été validé, soit il a été fait plus tard.

**Deux corrections possibles**
- **A** : appliquer aussi la personnalisation enregistrée aux étiquettes à code-barres. Le réglage est mémorisé
  pour toutes les impressions suivantes. *Attention* : celle du 19/12 changerait du jour au lendemain l'aspect de
  toutes les étiquettes de plaque (positions, polices).
- **B** : une case « Imprimer le grossiste » dans Impression Prestige, valable pour cette impression seulement.
  Risque faible : par défaut, rien ne change.

**Questions**
1. Le retrait du grossiste doit-il être **mémorisé** (A) ou valoir **pour cette impression seulement** (B), ou les
   deux ? *Ma recommandation* : A, puisque l'écran annonce déjà que la personnalisation sert à toutes les
   impressions, et B en plus si vous voulez choisir au cas par cas.
2. Si A : on garde la personnalisation du 19/12 telle quelle, ou vous la revoyez avant ?
3. Avez-vous bien cliqué sur « Valider » dans Personnalisation après avoir décoché le grossiste ?

---

## Ordre proposé, une fois vos réponses reçues

1. **4.b** : le bouton « Clôturer » pour débloquer les deux suggestions. Elles gênent au quotidien.
2. **5** : l'étiquette.
3. **2** : la fusion, dont le risque de commande en double.
4. **1** : l'utilisateur système.
5. **3** : le motif.
6. **4.a et 4.c** : la reproduction du saut d'heure, les suggestions sans détail et `stock_snapshot`.

Chaque point aura son test qui échoue d'abord, ses tests de rapprochement, de cohérence et de bilan, puis la
relecture de Codex.
