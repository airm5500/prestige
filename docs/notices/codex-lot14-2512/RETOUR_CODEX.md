# Contre-vérification du lot 14

Branche `prepa-lot14`, comparaison `a32a8309f..HEAD`. Relecture statique effectuée en lecture seule, sans modification ni consultation de configuration serveur. Les tests n’ont pas été exécutés.

**Verdict : je déconseille l’activation du ticket FNE en production avant correction des risques de double certification et d’annulation concurrente.**

## 1. Anomalies relevées

### 1 — Double certification après une réponse perdue

- **Gravité élevée — Introduit — Certitude élevée sur le mécanisme, conséquence dépendante de la FNE.**
- `RneVenteService.java:146-161, 326-343, 400-412`

La FNE accepte une certification, mais la réponse se perd ou dépasse le délai de lecture. La vente est enregistrée localement comme `NON_CERTIFIE`.

Une relance réémet alors la demande. Le verrou SQL protège contre les envois concurrents locaux, mais ne résout pas l’incertitude concernant une opération déjà acceptée à distance.

Le même risque existe pour les avoirs.

### 2 — Vente annulée pendant sa certification

- **Gravité élevée — Introduit — Certitude élevée.**
- `RneVenteService.java:114-125, 232-241, 402-412`

Scénario possible :

1. La certification commence et crée sa ligne dans une transaction encore ouverte.
2. Un autre poste annule la vente.
3. `avoirSiCertifiee` ne voit pas encore cette ligne et retourne immédiatement.
4. La certification aboutit et valide sa transaction.

La vente peut rester annulée localement avec un ticket certifié sans avoir correspondant. Le contrôle initial d’annulation intervient avant le verrouillage.

### 3 — Une relance peut certifier une vente sans contrôler sa clôture

- **Gravité élevée — Introduit — Certitude élevée sur l’absence de contrôle.**
- `RneRessource.java:60-64`
- `RneVenteService.java:97-125, 181-187`

La relance accepte un identifiant de vente et appelle directement `certifier`. Elle n’exige ni une ligne RNE préexistante à relancer ni un statut de vente clôturée.

Une vente assurance encore en préparation, avec une part client positive et des produits enregistrés, peut donc atteindre le traitement de certification si les autres conditions sont satisfaites.

### 4 — Montant certifié différent du montant effectivement encaissé en différé

- **Gravité élevée — Introduit — Certitude élevée sur le calcul, règle métier à confirmer.**
- `RneVenteService.java:130-134, 181-193`

Pour une vente assurance dont la part client vaut 1 485 F et dont le client verse seulement 500 F, le montant retenu pour la certification est 1 485 F.

Le caractère différé intervient dans le choix du moyen de paiement, sans déduction du montant restant dû.

Il faut confirmer si le ticket doit attester la totalité facturée ou exclusivement l’encaissement. Le code applique actuellement la première interprétation.

### 5 — Reprise possible du lien d’un autre client par la principale

- **Gravité élevée — Préexistant — Certitude élevée.**
- `ClientServiceImpl.java:1153-1177, 1659-1667`

La nouvelle protection contre les liens appartenant à un autre client concerne les complémentaires.

Pour la principale inchangée, la méthode retrouve directement le lien par `cdto.getCompteTp()`, sans vérifier son appartenance au compte en cours de modification.

Un identifiant incohérent appartenant à un autre client peut donc modifier son taux, son matricule, son organisme et son statut.

### 6 — Réactivation de la mauvaise complémentaire en présence d’un identifiant obsolète

- **Gravité moyenne — Introduit — Certitude élevée.**
- `ClientServiceImpl.java:1193-1216`

Si la fiche transmet l’identifiant d’un ancien lien retiré vers A, mais demande l’organisme B, le code vérifie le compte client puis conserve l’organisme A du lien retrouvé.

Il peut ainsi réactiver A avec le taux et le matricule destinés à B. La vérification doit porter simultanément sur le compte et l’organisme.

### 7 — Réactivation d’un lien ayant déjà atteint son plafond

- **Gravité moyenne — Introduit pour la reprise — Certitude moyenne sur l’impact en vente.**
- `ClientServiceImpl.java:1067, 1209, 1217-1229, 1815-1822`

Un lien ayant consommé 12 345 F est repris avec un plafond d’encours de 10 000 F. Sa consommation est conservée, mais `b_CAN_BE_USE` est forcé à vrai.

Cet état contredit le contrôle effectué lors de l’actualisation des consommations. L’impact financier dépend des autres contrôles effectués au moment de la vente.

### 8 — Certification acceptée sans données suffisantes pour émettre l’avoir

- **Gravité moyenne — Introduit — Certitude élevée.**
- `RneVenteService.java:148-157, 259-270`

Une réponse contenant une référence et un QR code, mais dépourvue d’identifiant de facture ou de lignes exploitables, suffit pour enregistrer `CERTIFIE`.

En cas d’annulation ultérieure, l’avoir devient impossible à produire automatiquement. Une nouvelle tentative retrouve les mêmes données insuffisantes.

### 9 — Exception RNE susceptible de perturber la réponse de clôture

- **Gravité moyenne — Introduit — Certitude élevée sur le chemin d’exception.**
- `ComptesFneService.java:92-100`
- `RneVenteService.java:81-92, 232-258`
- `SalesRessource.java:544-546, 647-653`
- `VenteRessource.java:174-176, 219-225`

`pourTicket()` intercepte uniquement `FneExeception`. Une exception de persistance ou une erreur de transaction EJB peut encore remonter.

Les ressources REST appellent directement le service RNE après la clôture. Une vente déjà enregistrée peut donc être présentée au poste comme une opération en erreur, avec risque de nouvelle tentative par le caissier.

### 10 — Simulation susceptible de produire un ticket présenté comme réel

- **Gravité élevée — Introduit — Certitude élevée si la simulation est activée.**
- `RneVenteService.java:313-320, 350-365, 487`
- `RneRecu.java:106-109, 141-143`

La simulation est examinée avant la disponibilité du compte réel. Elle peut retourner une certification fictive alors que le mode sélectionné est Production.

La mention d’essai imprimée dépend du mode enregistré. Un ticket simulé en Production peut donc apparaître certifié sans mention de test.

Je n’ai pas vérifié si cette propriété est activée sur un serveur.

### 11 — Liste dépôt potentiellement incomplète

- **Gravité faible — Introduit — Certitude élevée.**
- `DepotListCtr.js:117-131, 141-145, 181-186`

La liste imprimée demande au maximum 10 000 lignes, sans contrôler le nombre total disponible.

Une vente dépassant cette limite produirait une liste et des totaux partiels. Une réponse HTTP réussie mais contenant un JSON inexploitable serait également présentée comme une vente sans produit.

## 2. Tests et portée réelle des corrections

### 12 — Arrondi inférieur laissant une dette positive

- **Gravité faible — Préexistant et explicitement conservé — Certitude certaine.**
- `SalesServiceImpl.java:3563-3565`
- `DetteDiffereArrondiTest.java:30-32`
- `test-dette-arrondi-differe-2012.js:97-100`

Une part de 1 136 F affichée à 1 135 F laisse toujours 1 F de dette lorsque le client verse le montant affiché.

Le test Java exige expressément ce résultat. Le test de bout en bout le présente uniquement à titre informatif. La correction couvre bien la dette négative, mais la règle du franc positif reste à trancher.

### 13 — Correction du message de clôture non démontrée

- **Gravité faible — Introduit — Certitude élevée.**
- `SalesServiceImpl.java:5017-5021, 5022-5069`

Le refus métier est déjà retourné avant la boucle de traitement des tiers payants. La boucle visible ne renseigne pas `json.success`.

Le nouveau contrôle `json.has("success")` semble donc inatteignable avec une erreur métier dans ce chemin. Un test constatant simplement que le bon déjà utilisé est refusé pourrait réussir également sur la version précédente.

### 14 — Couverture incomplète des consommations

- **Gravité moyenne — Introduit dans les tests — Certitude élevée.**
- `test-assurance-remise-apres-retrait-2512.js:35-47, 151, 192, 198-233`
- `TCompteClientTiersPayant.java:55-58`

Les tests contrôlent réellement `db_CONSOMMATION_MENSUELLE`, ce qui est pertinent. En revanche, la série aléatoire ne relève pas cette colonne et ne peut donc pas détecter sa perte pendant les changements successifs de principale.

Elle ne démontre pas non plus l’isolation entre deux clients lorsqu’un identifiant de lien erroné est transmis.

## 3. Vérifications sans anomalie relevée

- **Dette négative** — Le plancher à zéro corrige bien le cas 1 484 F dus et 1 485 F versés. Les paiements partiels ordinaires conservent leur résultat.
- **Tests de dette** — Les témoins et les 5 000 tirages vérifient effectivement le calcul. Le test de bout en bout contrôle également la dette en base, le mouvement, la gestion et le relevé.
- **Impression dépôt** — Les références, désignations, CIP, noms, dates et autres champs textuels sont échappés avant insertion HTML. Aucun passage direct de ces valeurs vers le HTML imprimé relevé.
- **Reprise normale d’une complémentaire** — La recherche utilise conjointement le compte et l’organisme lorsque l’identifiant du lien est absent.
- **Consommation cumulée** — La reprise normale conserve `db_CONSOMMATION_MENSUELLE`. Cette colonne est distincte de `dbl_QUOTA_CONSO_MENSUELLE`.
- **Complémentaire d’un autre client** — La nouvelle garde empêche sa modification dans la surcharge traitant la liste des complémentaires.
- **Priorités** — Le reclassement favorise le RO puis les liens précédemment actifs. Les liens retirés sont désormais exclus de cet avantage.
- **Carnet repris** — Le chemin de remplacement attribue bien un statut non RO au carnet.
- **Activation FNE** — Paramètre initial à zéro, sans écrasement de sa valeur existante.
- **Anciennes lignes RNE** — Un mode absent est interprété comme Production pour la protection contre une nouvelle certification et pour les avoirs.
- **Bascule Test/Production pendant l’envoi** — L’envoi utilise le compte sélectionné et conserve son mode dans la ligne enregistrée. Je n’ai pas trouvé de mélange direct entre le compte d’envoi et le mode enregistré lors d’un envoi réussi.
- **Avoir après changement de mode** — Le code empêche l’envoi direct d’un avoir Production vers le compte Test.
- **Double clic ordinaire** — Le verrouillage et la relecture `FOR UPDATE` protègent les certifications concurrentes dont la première a été enregistrée avec succès.
- **Secrets FNE** — Aucun ajout explicite de la clé aux journaux relevé. Les messages de refus sont masqués et la réponse enregistrée est débarrassée du champ `company`.
- **Reçu de test** — La mention sans valeur fiscale est présente en tête et en pied du reçu de mode Test.
- **Migration rejouée** — `V9.0.7` utilise `ADD COLUMN IF NOT EXISTS`. Les insertions de `V9.0.1` comportent des protections contre la réinsertion. Vérification statique uniquement.