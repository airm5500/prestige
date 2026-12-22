# Seconde passe — Objections au rapport du 22/12/2026

Lecture seule du rapport et du code de Prestige. Aucun code écrit, aucun build, aucun test, aucune consultation de base. Les conséquences qui nécessitent une reproduction sont indiquées **suspecté**. Les mesures de la base rapportées en annexe ne sont pas vérifiées.

## 1. Bloquante — La vente des boîtes d'un BL n'est pas établie

**Passage visé** — Chapitres 3, 4 et 5, notamment « 6 boîtes vendues », la ventilation du prix d'achat et l'annulation autorisée si toutes les boîtes sont encore là.

**Preuve** — `CommandeRessource.java:710-724` fournit des mouvements sur une période. `PmpReception.java:31-41` mélange la valeur du stock antérieur et celle de la réception. Ces éléments ne démontrent aucune attribution des ventes à un BL précis.

Exemple avec 100 boîtes anciennes, 50 nouvellement reçues et 20 vendues. Rien dans les preuves du rapport ne permet d'affirmer que les 20 vendues proviennent des 50 reçues.

**Conséquence suspectée** — Une annulation peut retirer des boîtes provenant d'une autre livraison et masquer la disparition des premières.

**À changer** — Définir une méthode d'imputation explicite. Distinguer les ventes depuis la réception des ventes effectivement attribuables au BL. Sans attribution fiable, revoir les conditions d'annulation.

## 2. Bloquante — Un mois arrêté peut encore changer

**Passage visé** — Chapitres 4 et 5, « Les mois passés ne changent pas » et « Un mois arrêté ne change plus ».

**Preuve** — `PilotageSql.java:75-84,127-128` calcule le coût des ventes historiques avec `f.int_PAF`, le prix d'achat actuel de la fiche.

Pour 1 000 boîtes vendues en novembre, une correction en décembre de 1 200 à 1 020 F augmente mécaniquement la marge calculée de novembre de **180 000 F**.

Le rapport identifie lui-même ce défaut en A9, puis recommande une solution qui le conserve.

**À changer** — Historiser le coût retenu pour les ventes ou figer les résultats à la clôture. Interdire de présenter le rectificatif comme garantissant à lui seul l'immuabilité des mois passés.

## 3. Bloquante — Le trop-payé n'a pas de représentation dans le règlement actuel

**Passage visé** — Cas 7 et chapitre 5, « Reste à payer = net - déjà payé ».

**Preuve** — `achats/ReglementFournisseurRegles.java:69-81` ramène le restant à zéro lorsqu'il devient négatif. `achats/ReglementFournisseurServiceImpl.java:508-513,535-536` utilise le TTC et les montants du BL.

Avec 300 000 F réglés et un net corrigé de 260 000 F, la formule du rapport donne −40 000 F. La règle actuelle donne zéro.

Autre difficulté, un ancien BL marqué réglé sans montant enregistré est réputé payé à hauteur de son TTC. Modifier ce TTC peut donc changer le montant historiquement réputé payé.

**À changer** — Créer une créance fournisseur distincte, avec solde disponible, utilisation, remboursement et annulation. Conserver le montant historique effectivement réglé.

## 4. Bloquante — Le retour complet reste un moyen d'effacer le passé

**Passage visé** — Chapitres 1, 4 et 10, maintien de l'annulation suivie d'une ressaisie.

**Preuve** — `RetourFournisseurServiceImpl.java:464-476` marque le BL supprimé et crée son clone négatif. `RetourFournisseurServiceImpl.java:551-558` supprime le mouvement d'achat d'origine.

Le contrôle du disponible et du paiement proposé au lot 0 ne résout pas cette suppression.

**Scénario suspecté** — Un BL de novembre arrêté est annulé en décembre puis ressaisi avec une autre valeur. L'achat historique disparaît malgré la clôture.

**À changer** — Transformer également l'annulation complète en contre-écriture datée du jour. Conserver l'achat initial et interdire l'ancien chemin sur les périodes protégées.

## 5. Bloquante — Les anciens chemins de modification sont oubliés dans le lot 0

**Passage visé** — Chapitre 10, « Prouver puis fermer les portes P1 à P6 ».

**Preuve** — L'annexe A15 reconnaît elle-même d'autres chemins. `webservices/commandemanagement/bonlivraison/ws_transaction.jsp:78-145` contient notamment les branches `reglement`, `modifproductprice`, `update`, `delete`, `closureBonLivraison` et `disable`.

Le lot 0 ne les mentionne pas expressément.

**Contournement suspecté** — Une ancienne fonctionnalité encore accessible pourrait conserver les possibilités de modification que les nouveaux services refuseraient.

**À changer** — Recenser tous les chemins d'écriture, anciens et nouveaux, puis appliquer les mêmes règles métier à chacun. Vérifier aussi les chemins mobiles et les traitements groupés.

## 6. Bloquante — Deux corrections successives peuvent corriger deux fois la même erreur

**Passage visé** — Chapitre 5, « On peut en faire plusieurs » et « À gauche le BL d'origine, à droite la valeur juste ».

**Scénario suspecté** — BL initial de 50 boîtes. R1 ramène la quantité à 5, soit −45. Un second employé constate que la quantité juste était finalement 4. Si l'écran calcule encore depuis l'origine, R2 vaut −46. Le net devient −41 au lieu de 4.

Même problème lorsque deux demandes attendent simultanément une validation.

**À changer** — Calculer chaque différence depuis la dernière situation nette validée. Conserver l'origine pour consultation. Invalider toute demande dont la situation de référence a changé et empêcher la double application d'une demande.

## 7. Bloquante — La règle d'inventaire est trop générale

**Passage visé** — Cas 8, règle 5 du chapitre 5 et décision 6.

**Preuve logique** — L'exemple suppose que l'inventaire a effectivement corrigé les huit boîtes en trop. La règle générale exige seulement que le produit ait été inventorié.

**Scénario suspecté** — Une réception concerne le rayon. Seule la réserve est inventoriée ensuite. Le programme laisse les huit boîtes fictives au rayon et diminue la dette.

Autre cas, l'inventaire reprend la quantité théorique erronée sans écart, puis l'erreur est découverte.

**À changer** — Vérifier le périmètre, l'emplacement, la date effective du comptage et l'écart enregistré. Une correction exclusivement financière doit être justifiée par une réconciliation du stock physique.

## 8. Forte — Les manquants existants ne couvrent pas le cas proposé

**Passage visé** — Cas 12 et chapitre 5, « Le programme sait déjà le faire à la réception ».

**Preuve** — `ManquantsReceptionService.java:146-165` exige une réception clôturée selon le mode attendu, refuse l'absence de manquant et renvoie le retour existant lorsqu'il en trouve déjà un.

`CommandeServiceImpl.java:230-233,406-421` montre que le mode d'entrée au reçu détermine les manquants dès la réception.

Le cas 12 décrit au contraire 100 boîtes déjà entrées pour seulement 95 reçues.

**Conséquence suspectée** — Le service existant ne pourra pas traiter directement une découverte tardive, notamment après une première réclamation.

**À changer** — Prévoir les réclamations successives après clôture et distinguer la quantité facturée, reçue, entrée, réclamée et créditée.

## 9. Forte — Le prix moyen proposé ne respecte pas nécessairement le prix moyen de Prestige

**Passage visé** — Cas 2 et 3, chapitre 5 et test « part en stock + part vendue = écart total ».

**Preuve** — `PmpReception.java:31-41` tient compte du stock antérieur, de son prix moyen, des gratuités et d'un arrondi à l'unité.

Le calcul de 727 F est exact pour 100 boîtes à 800 F et 10 gratuites, **si le stock antérieur est nul**.

Avec 100 anciennes boîtes à 1 000 F, le nouveau prix moyen serait :

\[
(100\,000+80\,000)/210=857,14
\]

Soit **857 F**, après arrondi.

De plus, 110 × 727 = 79 970 F. Il reste 30 F d'arrondi à traiter dans l'exemple initial.

**À changer** — Définir la méthode de valorisation avec stock antérieur, réceptions intermédiaires, ventes, gratuités et écarts d'arrondi. Chiffrer les exemples avec leurs hypothèses complètes.

## 10. Forte — Les états de Prestige ne calculent déjà pas le même achat

**Passage visé** — Chapitres 5 et 10, rapprochement identique attendu entre tous les états.

**Preuve** — `PilotageSql.java:192-195` additionne les TTC des en-têtes. `PilotageSql.java:212-217` utilise, selon le regroupement, le prix d'achat multiplié par la quantité reçue. `EtatControlBonServiceImpl.java:1153-1156` utilise la quantité commandée.

Pour 100 commandées, 95 reçues et un prix de 1 000 F, deux calculs donnent déjà 100 000 et 95 000 F hors TVA.

**À changer** — Définir les indicateurs avant de demander leur rapprochement. Distinguer achat facturé, achat reçu, valeur de stock, HT et TTC. Spécifier comment chaque rectificatif intervient dans chacun.

## 11. Forte — P3 confond changement de commande et transfert de dette

**Passage visé** — Chapitre 2, « La dette passe chez un autre grossiste ».

**Preuve** — `OrderServiceImpl.java:1966-1986` modifie la commande et ses détails. La modification d'en-tête de `EtatControlBonServiceImpl.java:1016-1026` modifie également le grossiste du mouvement d'achat.

Ce sont deux traitements différents. Les lignes citées en A7 ne prouvent pas un transfert complet et cohérent de la dette.

**Conséquence suspectée** — Le BL peut apparaître chez B dans un état et son mouvement d'achat rester chez A dans un autre.

**À changer** — Reformuler P3 en risque de divergence des rattachements. Recenser les liens avec les commandes, achats, règlements, lots, retours et relevés avant d'autoriser un changement de grossiste.

## 12. Forte — La correction du prix oublie deux autres prix enregistrés

**Passage visé** — Chapitre 5, « Prix d'achat de la fiche corrigé seulement si ce BL est la dernière entrée du produit ».

**Preuve** — `CommandeServiceImpl.java:502-508` met à jour la date de dernière entrée, le PAF, le PAT et le PAF de la relation article-grossiste.

**Scénario suspecté** — Une livraison de A est corrigée après une livraison de B. Le prix général doit éventuellement rester celui de B, mais le dernier prix connu chez A peut rester erroné.

**À changer** — Définir séparément le dernier prix général, le PAT et le dernier prix par grossiste. Préciser le traitement d'une ligne supprimée ou d'une dernière réception annulée.

## 13. Forte — Le seuil de 25 000 F peut laisser passer des corrections importantes

**Passage visé** — Chapitre 5, validation selon « l'écart cumulé ».

**Scénario suspecté** — Un employé augmente une ligne de 120 000 F et en réduit une autre de 118 000 F, sans modifier les quantités. Le solde du document n'est que de 2 000 F. Les variations peuvent rester chacune sous 10 % sur des lignes suffisamment importantes.

Le rapport ne précise pas si le cumul porte sur les différences signées ou absolues.

**À changer** — Calculer le risque sur la somme des valeurs absolues des écarts par ligne, en séparant prix, quantité, TVA et gratuités. Définir aussi le traitement des demandes en attente.

## 14. Forte — Une augmentation gratuite peut être plus risquée qu'une baisse

**Passage visé** — Chapitres 5 et 6, petites hausses sans validation.

**Scénario suspecté** — Un employé ajoute 100 unités gratuites à 2 000 F de valeur unitaire. Dette supplémentaire nulle. Valeur physique concernée de 200 000 F. La règle financière seule ne déclenche aucune validation.

Cela peut également fausser le prix moyen, les suggestions de commande et les écarts d'inventaire.

**À changer** — Valoriser les gratuités à leur prix d'achat de référence pour mesurer le risque. Ajouter un plafonnement en quantité et en proportion de la réception initiale.

## 15. Forte — La double validation est contradictoire et ne prévient pas l'entente

**Passage visé** — Chapitre 5, chapitre 6 et décision 5.

**Preuve logique** — Le chapitre 5 interdit au demandeur et à la personne ayant entré le BL de valider. La décision 5 recommande l'auto-validation du titulaire. Le chapitre 6 présente deux personnes différentes comme protection contre leur entente.

Deux personnes complices satisfont précisément cette dernière condition.

**Scénario suspecté** — Dans une officine à deux personnes, l'employé demande et le titulaire ayant effectué l'entrée ne peut théoriquement pas valider.

**À changer** — Écrire une matrice unique des incompatibilités. Définir les exceptions du titulaire, les tracer séparément et soumettre les opérations sensibles à un contrôle ultérieur indépendant.

## 16. Forte — La règle de TVA autorise une TVA excessive

**Passage visé** — Chapitre 6, « TVA refusée au-delà du taux le plus élevé des produits du BL ».

**Preuve logique** — Pour 900 000 F de produits à taux nul et 100 000 F taxés à 18 %, la TVA attendue est 18 000 F. Appliquer le taux maximal à tout le HT autoriserait jusqu'à 180 000 F.

L'écart atteint **162 000 F**.

**À changer** — Calculer la TVA par base et par taux, puis traiter séparément les frais, remises et arrondis. Exiger une justification pour toute dérogation.

## 17. Forte — La numérotation proposée dépend d'une référence modifiable

**Passage visé** — Chapitre 5, rectificatifs `45872-R1`, `45872-R2` et numéro d'origine corrigeable.

**Preuve** — `OrderServiceImpl.java:2227-2228,2244-2248` et `RetourFournisseurServiceImpl.java:456-459` utilisent la référence du BL et le grossiste pour retrouver des lots.

**Scénario suspecté** — Après création de `45872-R1`, le numéro d'origine devient `45827`. Renommer R1 contredit son immuabilité. Le conserver rend le rapprochement ambigu, notamment si l'ancienne référence est réutilisée.

**À changer** — Relier les documents et les lots par identifiants internes immuables. Attribuer au rectificatif son propre numéro permanent et conserver les anciennes références fournisseur dans l'historique.

## 18. Moyenne — « Un mouvement par ligne » est déjà faux et devient dangereux

**Passage visé** — A3, chapitre 5 et test de bilan du chapitre 10.

**Preuve** — `CommandeServiceImpl.java:416-421` clôture une ligne sans lot en mode reçu et poursuit le traitement sans mouvement de stock ni modification du prix.

Le rapport exige ensuite un mouvement par ligne changée, y compris pour une TVA seule ou une correction financière après inventaire.

**Conséquence suspectée** — Des mouvements sans variation physique pollueront le suivi du stock, voire les calculs qui identifient une entrée par son type de mouvement.

**À changer** — Créer un mouvement physique uniquement lorsqu'une quantité physique varie. Séparer les événements de valorisation, de dette et de correction administrative.

## 19. Moyenne — Le poste du journal n'est pas une preuve certaine d'identité

**Passage visé** — A12 et chapitre 5, « Le poste et l'adresse sont déjà enregistrés pour toute ligne du journal ».

**Preuve** — `dal/TEventLog.java:98-109` complète les valeurs absentes avant persistance. `util/ContexteRequete.java:26,54-66` utilise notamment le nom déclaré par le navigateur et peut retourner une valeur nulle en l'absence de contexte.

La garantie « toute ligne » est excessive.

**À changer** — Distinguer le poste déclaré, l'adresse observée et l'identité authentifiée. Signaler les traces incomplètes. Ne pas attribuer à un nom de poste déclaré une valeur probante qu'il n'a pas.

## 20. Moyenne — Le parcours est trop lourd pour les corrections ordinaires et le découpage des lots est incohérent

**Passage visé** — Chapitre 5, écran en huit étapes, et chapitre 10, calendrier des lots.

**Preuve logique** — Pour inverser deux chiffres d'un numéro, le parcours prévoit potentiellement une qualification de l'incident, un second motif, un commentaire et une confirmation supplémentaire.

Par ailleurs, le lot 1 introduit des corrections diminuant la dette alors que le traitement des BL payés arrive au lot 2, la clôture au lot 3 et les alertes au lot 4.

**Conséquence suspectée** — Une première version déployée selon cet ordre autoriserait des corrections sensibles avant que leurs protections soient disponibles. La lourdeur inciterait également à conserver les ajustements habituels.

**À changer** — Prévoir un parcours court pour les corrections administratives. Fusionner qualification et motif. Livrer dès la première version les contrôles financiers, temporels et antifraude nécessaires aux opérations effectivement autorisées.

---

## Les trois changements indispensables

1. **Fermer tous les chemins concurrents de modification et d'annulation.** Centraliser les contrôles de droits, d'état et de clôture, y compris pour les anciennes JSP, les traitements groupés et les accès mobiles. Conserver les achats historiques.

2. **Définir le modèle financier et de valorisation avant de développer le rectificatif.** Séparer les quantités physiques, les quantités facturées, la valeur du stock, les règlements, les créances fournisseur et les coûts historiques des ventes. Résoudre les contradictions entre les états existants.

3. **Rendre chaque rectification indivisible et calculée depuis le dernier net validé.** Utiliser des identifiants immuables, contrôler les opérations simultanées, réexaminer le stock et les inventaires à la validation, mesurer les écarts en valeur absolue et rendre les protections indispensables disponibles dès la première livraison.