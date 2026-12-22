# Contre-avis sur la correction du mode de règlement

**Je déconseille de retenir la solution A/B en l’état.** Elle contient une erreur de calcul certaine. Elle laisse aussi plusieurs chemins capables de fausser la caisse.

Lecture des fichiers uniquement. Aucun code modifié, aucun lancement, aucun test, aucune consultation de base. Les scénarios ci-dessous sont des simulations sur papier.

## Objections bloquantes

### 1. La règle A compte deux fois la correction

Le rapport remplace les espèces par WAVE. Puis sa formule générale ajoute les corrections aux règlements.

| Mode | Avant | Résultat juste | Formule du rapport |
|---|---:|---:|---:|
| Espèces | 150 000 | 140 000 | 130 000 |
| WAVE | 40 000 | 50 000 | 60 000 |
| Total | 190 000 | 190 000 | 190 000 |

Le contrôle du total passe malgré l’erreur.

**Preuve** — `RAPPORT.md:87,141,192`.

**Correction** — Exclure les fiches A du calcul financier. Seules les écritures B s’ajoutent aux règlements déjà corrigés.

### 2. La règle B laisse un règlement fantôme après annulation

Hier, 10 000 F enregistrés en espèces. Aujourd’hui, correction B vers WAVE. Puis annulation de la vente.

Prestige copie négativement le règlement d’origine.

Résultat cumulé : **−10 000 F espèces, +10 000 F WAVE**, alors que la vente annulée devrait laisser zéro partout.

**Preuve** — `SalesServiceImpl.java:1140-1159,4339` ; `VenteReglementServiceImpl.java:67-78`.

**Correction** — Définir l’annulation du règlement corrigé et le mode réel du remboursement. Neutraliser les corrections devenues sans objet. Distinguer remboursement effectif et simple annulation administrative.

### 3. L’annulation datée et la modification détruisent la cohérence historique

Une vente corrigée de 10 000 F est ensuite annulée à sa date d’origine.

En A, la copie négative reprend normalement le mode corrigé. Mais une clôture intervenue depuis reste figée.

En B, la copie négative reprend l’ancien mode. La correction du lendemain subsiste.

La modification d’une vente terminée présente aussi ce risque. Sa contre-écriture reprend la date et le caissier d’origine.

**Preuve** — `SalesServiceImpl.java:521-525,1142-1159,1243-1277,7028-7032,7091-7097`.

**Correction** — Décrire séparément les six parcours A/B avec annulation simple, annulation datée et modification. Bloquer les parcours incompatibles tant que leur traitement reste indéfini.

### 4. La caisse d’origine n’est pas identifiée de façon fiable

Même caissier, caisse du matin fermée à 13 h, seconde caisse ouverte à 15 h. Vente de 8 000 F à 11 h.

La caisse actuellement ouverte ne prouve rien pour cette vente.

Le calcul utilise le caissier et `dt_UPDATED`, entre l’ouverture et l’heure du calcul. Une vente peut être redatée. Une garde peut franchir minuit.

**Preuve** — `BilletageServiceImpl.java:79-80,366-378` ; `SalesServiceImpl.java:7904-7963` ; `GardeServiceImpl.java:75-84`.

**Correction** — Conserver l’identifiant de la caisse lors de l’encaissement. Pour les anciennes ventes, refuser automatiquement A si le rattachement est incertain. Ne jamais déduire la caisse du seul jour civil.

### 5. Une caisse clôturée peut redevenir ouverte

Vente de 10 000 F corrigée en B. Le responsable annule ensuite la clôture.

Prestige remet la caisse en service, supprime le billetage et les lignes de résumé. Une nouvelle clôture recalcule les règlements.

L’erreur initiale peut donc réapparaître. Une nouvelle correction A peut aussi doubler B.

**Preuve** — `CaisseServiceImpl.java:706-733` ; `BilletageServiceImpl.java:265-268`.

**Correction** — Conserver les clôtures successives. Définir le devenir des corrections B avant toute réouverture.

### 6. Le rapport écarte trop vite la ligne inverse

Sur 10 000 F espèces, ajouter −10 000 espèces et +10 000 WAVE donne bien zéro espèces et 10 000 WAVE au billetage.

Mais plusieurs lecteurs réagissent différemment.

- Le ticket imprime les trois lignes.
- La liste de caisse traite la ligne négative comme une annulation.
- Le filtre espèces retrouve encore cette vente.
- La balance peut compter une vente dans chaque mode.
- Le calcul commun additionne les lignes dès qu’il en existe plusieurs.

**Preuve** — `GenerateTicketServiceImpl.java:2117-2129` ; `ListCaisseServiceImpl.java:299-302,333-357` ; `BalanceServiceImpl.java:150-152` ; `PartsParMode.java:49-65,85-88`.

**Correction** — Comparer réellement A avec un journal séparé de corrections et une répartition nette commune aux lecteurs. Les défauts d’affichage ne suffisent pas à condamner le principe de l’écriture inverse.

### 7. Le règlement de facture ne suit pas le même chemin

Une facture de 100 000 F réglée hier peut être enregistrée aujourd’hui. Quelle caisse doit recevoir la correction ?

Le billetage lit la date de création du mouvement et son utilisateur. Le règlement de facture conserve plusieurs dates et plusieurs écritures.

**Preuve** — `BilletageServiceImpl.java:81,388-396` ; `reglementManager.java:1919-1935,2061-2073,2156-2163`.

**Correction** — Rattacher la correction au mouvement effectivement compté. Traiter séparément les factures groupées. Vérifier aussi que le mouvement entre réellement dans le billetage.

## Objections importantes

### 8. Changer le mode ne suffit pas à corriger les montants

Supposons 8 500 F attendus et 8 495 F encaissés après arrondi.

Le billetage additionne le montant encaissé. La garde et une liste de caisse utilisent le montant attendu. Le ticket tient aussi compte du montant versé.

Une différence de 5 F peut subsister après correction.

**Preuve** — `VenteReglementServiceImpl.java:49-60` ; `ListCaisseServiceImpl.java:347-355` ; `GardeServiceImpl.java:81-83` ; `GenerateTicketServiceImpl.java:2143-2160`.

**Correction** — Définir séparément dû, encaissé, versé, rendu et arrondi. Interdire toute répartition négative hors annulation identifiée.

### 9. L’exemple de monnaie rendue cache une sortie réelle

Le client verse 10 000 F WAVE pour 8 500 F et reçoit 1 500 F en billets.

Corriger uniquement 8 500 F laisse un manque physique de 1 500 F et un surplus mobile identique.

**Preuve** — `RAPPORT.md:11,64,193`.

**Correction** — Exiger l’enregistrement simultané de l’échange. Sinon, refuser cette correction. Le principe « l’argent n’a pas bougé » ne couvre pas ce cas.

### 10. Les ventes liées permettent une correction incomplète

Une vente assurance de 6 000 F et sa vente comptant liée de 3 000 F sont payées par un seul WAVE de 9 000 F.

Corriger seulement la première laisse 3 000 F en espèces fictives.

**Preuve** — `SalesServiceImpl.java:4062-4080,4141-4155,4243,4261` ; `RAPPORT.md:65`.

**Correction** — Présenter les ventes liées ensemble. Contrôler la somme affectée à la référence mobile, y compris après annulation d’une seule vente.

### 11. Le contournement par modification reste ouvert

Le rapport exige un accord pour toute baisse des espèces. Mais il ne cite ensuite que le passage espèces vers mobile lors d’une modification.

Une fausse correction de 20 000 F vers chèque produit le même manque dissimulé.

Les passages examinés ne montrent pas de contrôle explicite du droit de modification côté serveur.

**Preuve** — `RAPPORT.md:109,155,177` ; `SalesRessource.java:1328-1333` ; `SalesServiceImpl.java:6444-6492` ; `SalesStatsRessource.java:499`.

**Correction** — Appliquer les mêmes contrôles à toutes les baisses d’espèces, y compris modification, annulation suivie d’une nouvelle vente et redatation. Vérifier les droits au moment de l’exécution.

### 12. Une vraie référence mobile peut couvrir plusieurs détournements

Un paiement réel de 10 000 F sert à justifier deux corrections de 10 000 F. Une simple alerte permet encore de poursuivre.

Autre risque : transformer un paiement mobile confirmé en carte, puis en espèces.

**Preuve** — `RAPPORT.md:65,102,111,149,154`.

**Correction** — Bloquer tout dépassement du montant confirmé. Conserver l’historique des modes successifs. Interdire les changements indirects d’un paiement confirmé. Prévoir un contrôle indépendant des autovalidations.

### 13. Les chèques, avoirs, retours, carnets et dépôts sont insuffisamment traités

Un chèque de 25 000 F déjà remis en banque ne peut pas devenir une carte par simple correction interne.

Un retour de 5 000 F exige de connaître le remboursement réel. Un avoir peut déjà avoir été consommé. Les carnets et dépôts possèdent des écritures supplémentaires.

**Preuve** — `RAPPORT.md:62,99-103,188,209` ; `CarnetDepotServiceImpl.java:313,792` ; `ReglementServiceImpl.java:524,548-551,611` ; `SalesServiceImpl.java:7098`.

**Correction** — Exclure explicitement ces cas du premier lot. Définir les conditions de correction après remise bancaire, utilisation d’un avoir ou remboursement.

### 14. Le premier lot annoncé autonome ne l’est pas

Une demande reste en attente à la fermeture. Elle doit passer en B. Or B appartient au deuxième lot. Le rapprochement arrive seulement au troisième.

Une petite officine devra gérer les demandes, les validations et les relevés manuellement.

**Preuve** — `RAPPORT.md:110,124,184-186`.

**Correction** — Prévoir dès le premier lot une issue claire aux demandes en attente et un état quotidien simple des corrections à rapprocher. Éviter les doubles saisies inutiles.

## Objection mineure

### 15. Certaines références donnent une fausse impression de précision

La limite de deux règlements est contrôlée aux lignes 4290-4294. La ligne 4282 commence seulement la méthode.

La ligne 2143 de `reglementManager.java` commence une déclaration. L’écriture du type se trouve ligne 2163.

Le parcours des factures groupées passe également par `ReglementFactureRessource.java:435-437`, hors de la plage annoncée.

**Preuve** — `RAPPORT.md:207,213`.

**Correction** — Rectifier ces références. Rétablir aussi la section 7 manquante.

## Points où je suis d’accord

- Conserver le numéro de vente, le stock et la dette du client.
- Protéger l’attendu et l’écart historiques.
- Exiger un contrôle renforcé lorsque les espèces diminuent.
- Rapprocher les paiements avec les relevés réels.
- Conserver une trace permanente de chaque correction.

## Désaccords de fond qui restent

Je privilégie **un journal unique de corrections**, avec une répartition corrigée calculée pour chaque usage.

Je refuse de considérer le remplacement du mode comme automatiquement fiable. Je refuse aussi de confondre la date comptable, la date d’encaissement et la caisse physique.

**La priorité est de garantir qu’une correction, suivie d’une annulation ou d’une réouverture, ne crée jamais d’argent fictif. Le rapport ne le garantit pas encore.**