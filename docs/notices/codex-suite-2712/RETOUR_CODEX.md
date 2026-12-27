Relecture effectuée en lecture seule sur la branche `PRES-/suite-plan-2712`, diff `0edc87e15..1fc101d29` sous `src`. Aucun fichier modifié.

**Bilan : 6 défauts importants et 2 mineurs.** Je recommande de corriger en priorité les règlements mobiles, les droits et les constats de livraison.

## Défauts importants

### 1. Une référence mobile trop courte peut bloquer la clôture automatique

**Important — nouveau**

- `PaiementsMobileService.java:455`
- `CodeTransactionMobile.java:48-50`
- `SalesServiceImpl.java:4529`

**Scénario.** Paramètre à 1. Un paiement borne est confirmé avec une référence fournisseur `A12`. La clôture automatique transmet cette référence.

**Résultat.** La référence est considérée comme fournie, mais sa normalisation retourne `null`. Le serveur refuse la clôture avec `CODE_MOBILE`, même en l'absence d'`essaiCloture`.

Le paiement est encaissé alors que la vente reste ouverte. Cela contredit directement la consigne sur la clôture automatique.

### 2. Deux règlements mobiles peuvent recevoir le même code de transaction

**Important — nouveau**

- `VenteCtr.js:4734`
- `VenteCtr.js:4787-4797`
- `VenteCtr.js:12536-12557`

**Scénario.** Une prévente de 10 000 F comporte un paiement borne de 6 000 F dont la référence finit par `AB12`. Les 4 000 F restants sont réglés avec un autre opérateur mobile.

**Résultat.** `codeMobileDejaRecu()` masque tous les champs de saisie. `poserCodesMobile()` affecte `AB12` aux deux règlements, sans vérifier leur opérateur.

La seconde transaction est enregistrée avec une référence étrangère. Le rapprochement avec le relevé de l'opérateur devient incorrect.

### 3. Le paramètre à zéro change quand même les données enregistrées

**Important — nouveau**

- `PaiementsMobileService.java:455`
- `VenteCtr.js:4794-4799`
- `CodeTransactionMobile.java:57-58`
- `VenteReglementServiceImpl.java:50,89`
- `DetailVente.js:440-441`

**Scénario.** Conserver le paramètre à sa valeur par défaut `0`, puis terminer une vente payée à la borne avec la référence `TX987654`.

**Résultat.** Le code `7654` est enregistré et peut apparaître dans le détail de vente. Le contrôle du paramètre intervient après la récupération de la référence dans le contrôleur. La méthode `aEnregistrer()` ne consulte pas ce paramètre.

La fonctionnalité reste donc partiellement active lorsqu'elle est désactivée.

### 4. Les destinataires du ticket Z peuvent être modifiés sans contrôle de privilège spécifique

**Important — nouveau sur les destinataires, contrôle insuffisant préexistant**

- `OfficineRessource.java:57-59,74,87,134-159`
- `NumerosTitulaireService.java:64-67`
- `GenerateTicketServiceImpl.java:5545-5567`

**Scénario.** Un utilisateur connecté dépourvu du droit de gestion de l'officine consulte ou modifie les informations de l'officine par la ressource REST.

**Résultat.** La ressource vérifie uniquement la présence d'un utilisateur en session. Aucun contrôle de privilège supplémentaire n'apparaît avant la lecture ou l'enregistrement des numéros du titulaire.

Un changement de destinataire peut ainsi détourner les prochains envois WhatsApp contenant les informations financières du ticket Z, sous réserve d'un éventuel filtrage global extérieur à cette ressource.

### 5. Une annulation peut écraser la décision d'un autre utilisateur

**Important — nouveau**

- `ConstatLivraisonService.java:157-165,179-184`
- `ConstatsLivraison.js:313-317`

**Scénario.** Deux utilisateurs ouvrent le constat `CL-00012`, version 1. Le premier corrige une quantité de 2 à 20 et enregistre la version 2. Le second annule depuis son écran resté en version 1.

**Résultat.** L'annulation réussit sur la version 2. La requête vérifie l'identifiant, l'emplacement et l'absence d'annulation, mais ignore la version consultée.

Le verrouillage optimiste protège les modifications entre elles, mais laisse passer une annulation fondée sur des informations périmées.

### 6. Une réponse tardive peut rattacher une nouvelle saisie au mauvais constat

**Important — nouveau**

- `ConstatsLivraison.js:133-135,179-182,201-205,285-295,323-344`

**Scénario.** Sur une connexion lente, enregistrer le constat A, cliquer immédiatement sur « Nouveau », puis commencer le constat B avant le retour du serveur.

**Résultat.** Le bouton « Nouveau » et les champs restent accessibles pendant l'envoi. Lorsque la réponse de A arrive, elle remplace `me.constat` par l'identifiant et la version de A. Les champs peuvent déjà contenir les données de B.

L'enregistrement suivant risque de remplacer les lignes de A par celles de B.

## Défauts mineurs

### 7. Les réimpressions d'un utilisateur disparu sont visibles dans tous les emplacements

**Mineur — nouveau, potentiellement important en exploitation multisite**

- `DuplicatasService.java:33,59-61,82-85`

**Scénario.** Un utilisateur de l'emplacement A réimprime plusieurs tickets. Son compte est ensuite supprimé. Un responsable de l'emplacement B consulte les réimpressions de la même période.

**Résultat.** La condition `OR u.lg_USER_ID IS NULL` conserve les traces sans utilisateur correspondant, quel que soit l'emplacement demandé. Aucune vérification complémentaire de l'emplacement de la vente ne les exclut.

Les comptes et les montants de B peuvent inclure des opérations de A.

### 8. La destruction de la bulle pendant un déplacement laisse des écouteurs actifs

**Mineur — nouveau**

- `acces-rapides.js:88-116,138-145`

**Scénario.** Commencer à déplacer la bulle, puis provoquer la destruction de l'écran de vente avant le relâchement de la souris.

**Résultat.** `retirer()` supprime les écouteurs de clic extérieur et de redimensionnement. Les écouteurs `mousemove` et `mouseup` restent installés jusqu'à la réception d'un `mouseup`. Un déplacement intermédiaire peut appeler `placer()` alors que `bulle` vaut `null`.

## Points restant à confirmer en exécution

La revue est statique. Je n'ai lancé ni compilation, ni tests applicatifs, ni requêtes MariaDB, ni génération JasperReports.

- **Réimpressions.** La migration initiale `V8.2.0__edition_ticket.sql:16` comporte un index sur `(document, document_id)`. La nouvelle recherche filtre également sur `created_at`. Le coût réel sur plusieurs années d'historique reste à mesurer.
- **Mobile money.** Les clôtures dépôt, les modifications de règlement et les parcours particuliers de l'application mobile nécessitent une validation fonctionnelle complémentaire avant de garantir une couverture exhaustive.
- **Accès rapides.** Les interactions réelles avec la douchette, le focus et les identifiants ExtJS de la fenêtre de mouvement de caisse restent à tester dans le navigateur.
- **PDF.** Le rendu, les débordements et les sauts de page des nouveaux états restent à vérifier avec JasperReports.

## Vérifications sans défaut relevé

- **Articles désactivés** — même prédicat de stock pour la liste et le comptage, filtrage par emplacement, export de toutes les pages, critères partagés entre PDF et Excel.
- **Notifications** — restriction des toasts de tâches au nouveau droit, maintien des messages entre collègues et actualisation de la pastille.
- **Réimpressions** — contrôle du privilège côté serveur, période bornée, regroupement par utilisateur et vente, montant comptabilisé une seule fois par vente et par utilisateur.
- **Ticket Z** — dédoublonnage des numéros normalisés, retour au numéro d'administration en l'absence de titulaire, poursuite des envois après un échec individuel, conservation du champ si un ancien écran ne le transmet pas.
- **Mobile money** — normalisation des quatre derniers caractères, contrôle des montants positifs, transmission dans les clôtures comptant et assurance ordinaires, conservation du code lors de la copie des règlements d'annulation.
- **Constats de livraison** — absence de mouvement de stock et d'écriture financière, contrôle du droit du menu en lecture et écriture, restriction à l'emplacement, validation des quantités et des motifs, protection contre les modifications concurrentes ordinaires, encodage HTML des principales colonnes.
- **Accès rapides** — droits calculés côté serveur, navigation passant par `onRedirectTo()` et sa protection `venteRetient()`, prévention de la perte de focus au début du déplacement de la bulle.
- **Nouveaux états PDF** — correspondance des champs déclarés dans `rp_facture_vente_2` et `rp_liste_avoirs_2` avec les accesseurs des DTO associés. Leur absence de branchement est conforme aux consignes.