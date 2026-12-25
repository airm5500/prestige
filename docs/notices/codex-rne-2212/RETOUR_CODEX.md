# Contre-vérification du ticket RNE — 22/12

**Avis défavorable à la mise en production en l’état.** Les tests unitaires passent, mais la revue révèle plusieurs défauts susceptibles de produire des certifications fiscalement incorrectes.

## 1. Défauts identifiés

Les reproductions suivantes sont déduites du code. Elles n’ont pas été exécutées contre la plateforme FNE.

| Gravité | Défaut | Origine |
|---|---|---|
| 🔴 Critique | Montant incorrect des ventes assurance | Introduit |
| 🔴 Critique | Double certification possible | Introduit |
| 🔴 Critique | Avoir possible sur une vente non annulée | Introduit |
| 🔴 Critique | Certification possible après annulation | Introduit |
| 🟠 Majeure | Vente comptant liée non certifiée | Introduit |
| 🟠 Majeure | Envoi possible avec `KEY_RNE_TICKET = 0` | Introduit |
| 🟠 Majeure | Échec technique absent du suivi | Introduit |
| 🟠 Majeure | Désynchronisation transactionnelle avec la FNE | Introduit |

### 1. Montant incorrect des ventes assurance

**Fichiers** — `SalesServiceImpl.java:3597,3692,3743,3785,311` et `RneVenteService.java:109-110`.

La clôture assurance enregistre dans `montantNet` le montant total diminué de la remise. Le RNE reprend cette valeur sans déduire la participation du tiers payant.

Exemple reproductible :

| Élément | Montant |
|---|---:|
| Vente TTC | 10 000 F |
| Remise | 1 000 F |
| Part assurance | 7 000 F |
| Part client | 2 000 F |
| **Montant RNE calculé** | **9 000 F** |
| **Écart** | **+7 000 F** |

Une vente intégralement couverte risque également d’être certifiée alors qu’elle devrait être `SANS_OBJET`.

La méthode existante `SalesServiceImpl.java:4442-4448` distingue déjà la part due par le client.

### 2. Double certification possible

**Fichier** — `RneVenteService.java:99-104,121,312-329`.

Deux relances simultanées peuvent lire le même statut `NON_CERTIFIE`, puis envoyer chacune une demande à la FNE.

La clé primaire et le `ON DUPLICATE KEY UPDATE` empêchent deux lignes locales, mais les deux envois externes ont déjà eu lieu. La dernière réponse écrase la précédente.

Le même risque existe pour les avoirs.

### 3. Avoir possible sur une vente non annulée

**Fichiers** — `RneRessource.java:67-75` et `RneVenteService.java:169-190`.

L’API d’avoir accepte une vente au statut `CERTIFIE` sans vérifier son annulation effective.

Un utilisateur disposant du droit de suivi peut donc demander un avoir sur une vente toujours valide. La restriction du bouton dans l’écran ne protège pas l’API.

### 4. Certification après annulation

**Fichier** — `RneVenteService.java:90-119,169-173`.

Scénario reproductible :

1. Clôturer une vente hors ligne. Elle devient `NON_CERTIFIE`.
2. Annuler cette vente. Aucun avoir n’est produit.
3. Relancer la certification depuis le suivi.

Le service ne contrôle pas `BISCANCEL` avant l’envoi. La vente annulée peut donc être certifiée ultérieurement.

### 5. Vente comptant liée oubliée

**Fichiers** — `SalesServiceImpl.java:3738-3743,3801-3816` et `SalesRessource.java:638-642`.

Une clôture assurance peut générer une seconde vente comptant, clôturée dans la même transaction.

Le résultat contient `venteLiee`, mais le branchement RNE traite uniquement l’identifiant initial. La seconde vente échappe à la certification.

### 6. Paramètre désactivé insuffisamment respecté

**Fichiers** — `RneVenteService.java:169-190,343-354` et `GenerateTicketServiceImpl.java:247-265`.

Après certification d’une vente, remettre `KEY_RNE_TICKET` à zéro puis annuler cette vente peut encore déclencher un envoi d’avoir.

La réimpression peut également produire un reçu RNE historique. La méthode `avoirSiCertifiee()` ne vérifie jamais `actif()`.

Pour une installation qui n’a jamais activé le RNE, aucun envoi de clôture n’a été identifié.

### 7. Échec technique invisible dans le suivi

**Fichiers** — `RneVenteService.java:80-85,119-135` et `TaxeEnum.java:22-24`.

Une TVA différente de 0, 9 ou 18 provoque une exception. Une réponse HTTP favorable contenant un JSON invalide produit un problème similaire.

Le service retourne `NON_CERTIFIE`, mais n’enregistre aucune ligne dans `t_rne_vente` dans ces cas. La vente peut disparaître du suivi et ne pas recevoir son ticket non certifié.

### 8. Risque transactionnel

**Fichier** — `RneVenteService.java:75-85,121-129,319-329`.

`REQUIRES_NEW` isole la certification de la transaction de vente. Cependant, l’envoi externe précède l’enregistrement local.

Si la FNE accepte la facture puis que l’écriture SQL ou le commit échoue, la certification existe à distance sans preuve locale. Une nouvelle tentative risque de la dupliquer.

Une expiration du délai de lecture après acceptation distante présente le même risque.

## 2. Vérifications complémentaires

| Contrôle | Résultat |
|---|---|
| Répartition par plus forts restes | Conforme aux tests |
| Remise et reconstruction HT/TTC | Conforme aux tests unitaires |
| Arrondi à 5 F du montant fourni | Conforme |
| Part client assurance | **Incorrecte** |
| Reçu non certifié sans QR | Conforme aux tests |
| Journalisation explicite du jeton d’accès | Aucune détectée dans le nouveau service |
| Délais HTTP de 5 s et 10 s | Présents |
| Protection du suivi par privilège | Présente |
| Protection contre les envois concurrents | **Insuffisante** |

Les 8 000 ventes aléatoires du test de cohérence valident la répartition d’un montant fourni. Elles ne vérifient pas que le montant extrait du mouvement réel est correct.

## 3. Tests rejoués

### Tests unitaires — réussis

JDK 11.0.9.101, Maven hors ligne, avec adaptation du chemin du cache Maven et compilation séparée pour contourner les restrictions d’accès.

| Classe | Tests | Échecs | Erreurs |
|---|---:|---:|---:|
| `RneCalculCoherenceTest` | 2 | 0 | 0 |
| `RneRecuTest` | 5 | 0 | 0 |
| **Total** | **7** | **0** | **0** |

Maven a terminé avec le code de sortie `0`. Les deux rapports Surefire ont été régénérés.

### Test d’écran — bloqué par le bac à sable

La création du verrou obligatoire a été refusée.

```text
D:/projet/p3/verrou-tests-ecran-domain4
L'accès au chemin d'accès est refusé.
```

Je n’ai pas lancé le test sans verrou. Il reste donc à valider le parcours réel sous domain4.

## 4. Recommandation

Avant activation, corriger prioritairement les montants assurance, la protection contre les doubles envois, les contrôles d’annulation et la gestion des réponses incertaines. Ajouter ensuite des tests d’intégration couvrant ces scénarios ainsi que les ventes scindées.

**Intégrité du dépôt vérifiée.** `git status --short` est vide. Aucun fichier versionné modifié, aucun envoi réel à la FNE, aucune consultation du secret de production et aucune modification de domain4 ou de la base d’essai.
tokens used
36 825
# Contre-vérification du ticket RNE — 22/12

**Avis défavorable à la mise en production en l’état.** Les tests unitaires passent, mais la revue révèle plusieurs défauts susceptibles de produire des certifications fiscalement incorrectes.

## 1. Défauts identifiés

Les reproductions suivantes sont déduites du code. Elles n’ont pas été exécutées contre la plateforme FNE.

| Gravité | Défaut | Origine |
|---|---|---|
| 🔴 Critique | Montant incorrect des ventes assurance | Introduit |
| 🔴 Critique | Double certification possible | Introduit |
| 🔴 Critique | Avoir possible sur une vente non annulée | Introduit |
| 🔴 Critique | Certification possible après annulation | Introduit |
| 🟠 Majeure | Vente comptant liée non certifiée | Introduit |
| 🟠 Majeure | Envoi possible avec `KEY_RNE_TICKET = 0` | Introduit |
| 🟠 Majeure | Échec technique absent du suivi | Introduit |
| 🟠 Majeure | Désynchronisation transactionnelle avec la FNE | Introduit |

### 1. Montant incorrect des ventes assurance

**Fichiers** — `SalesServiceImpl.java:3597,3692,3743,3785,311` et `RneVenteService.java:109-110`.

La clôture assurance enregistre dans `montantNet` le montant total diminué de la remise. Le RNE reprend cette valeur sans déduire la participation du tiers payant.

Exemple reproductible :

| Élément | Montant |
|---|---:|
| Vente TTC | 10 000 F |
| Remise | 1 000 F |
| Part assurance | 7 000 F |
| Part client | 2 000 F |
| **Montant RNE calculé** | **9 000 F** |
| **Écart** | **+7 000 F** |

Une vente intégralement couverte risque également d’être certifiée alors qu’elle devrait être `SANS_OBJET`.

La méthode existante `SalesServiceImpl.java:4442-4448` distingue déjà la part due par le client.

### 2. Double certification possible

**Fichier** — `RneVenteService.java:99-104,121,312-329`.

Deux relances simultanées peuvent lire le même statut `NON_CERTIFIE`, puis envoyer chacune une demande à la FNE.

La clé primaire et le `ON DUPLICATE KEY UPDATE` empêchent deux lignes locales, mais les deux envois externes ont déjà eu lieu. La dernière réponse écrase la précédente.

Le même risque existe pour les avoirs.

### 3. Avoir possible sur une vente non annulée

**Fichiers** — `RneRessource.java:67-75` et `RneVenteService.java:169-190`.

L’API d’avoir accepte une vente au statut `CERTIFIE` sans vérifier son annulation effective.

Un utilisateur disposant du droit de suivi peut donc demander un avoir sur une vente toujours valide. La restriction du bouton dans l’écran ne protège pas l’API.

### 4. Certification après annulation

**Fichier** — `RneVenteService.java:90-119,169-173`.

Scénario reproductible :

1. Clôturer une vente hors ligne. Elle devient `NON_CERTIFIE`.
2. Annuler cette vente. Aucun avoir n’est produit.
3. Relancer la certification depuis le suivi.

Le service ne contrôle pas `BISCANCEL` avant l’envoi. La vente annulée peut donc être certifiée ultérieurement.

### 5. Vente comptant liée oubliée

**Fichiers** — `SalesServiceImpl.java:3738-3743,3801-3816` et `SalesRessource.java:638-642`.

Une clôture assurance peut générer une seconde vente comptant, clôturée dans la même transaction.

Le résultat contient `venteLiee`, mais le branchement RNE traite uniquement l’identifiant initial. La seconde vente échappe à la certification.

### 6. Paramètre désactivé insuffisamment respecté

**Fichiers** — `RneVenteService.java:169-190,343-354` et `GenerateTicketServiceImpl.java:247-265`.

Après certification d’une vente, remettre `KEY_RNE_TICKET` à zéro puis annuler cette vente peut encore déclencher un envoi d’avoir.

La réimpression peut également produire un reçu RNE historique. La méthode `avoirSiCertifiee()` ne vérifie jamais `actif()`.

Pour une installation qui n’a jamais activé le RNE, aucun envoi de clôture n’a été identifié.

### 7. Échec technique invisible dans le suivi

**Fichiers** — `RneVenteService.java:80-85,119-135` et `TaxeEnum.java:22-24`.

Une TVA différente de 0, 9 ou 18 provoque une exception. Une réponse HTTP favorable contenant un JSON invalide produit un problème similaire.

Le service retourne `NON_CERTIFIE`, mais n’enregistre aucune ligne dans `t_rne_vente` dans ces cas. La vente peut disparaître du suivi et ne pas recevoir son ticket non certifié.

### 8. Risque transactionnel

**Fichier** — `RneVenteService.java:75-85,121-129,319-329`.

`REQUIRES_NEW` isole la certification de la transaction de vente. Cependant, l’envoi externe précède l’enregistrement local.

Si la FNE accepte la facture puis que l’écriture SQL ou le commit échoue, la certification existe à distance sans preuve locale. Une nouvelle tentative risque de la dupliquer.

Une expiration du délai de lecture après acceptation distante présente le même risque.

## 2. Vérifications complémentaires

| Contrôle | Résultat |
|---|---|
| Répartition par plus forts restes | Conforme aux tests |
| Remise et reconstruction HT/TTC | Conforme aux tests unitaires |
| Arrondi à 5 F du montant fourni | Conforme |
| Part client assurance | **Incorrecte** |
| Reçu non certifié sans QR | Conforme aux tests |
| Journalisation explicite du jeton d’accès | Aucune détectée dans le nouveau service |
| Délais HTTP de 5 s et 10 s | Présents |
| Protection du suivi par privilège | Présente |
| Protection contre les envois concurrents | **Insuffisante** |

Les 8 000 ventes aléatoires du test de cohérence valident la répartition d’un montant fourni. Elles ne vérifient pas que le montant extrait du mouvement réel est correct.

## 3. Tests rejoués

### Tests unitaires — réussis

JDK 11.0.9.101, Maven hors ligne, avec adaptation du chemin du cache Maven et compilation séparée pour contourner les restrictions d’accès.

| Classe | Tests | Échecs | Erreurs |
|---|---:|---:|---:|
| `RneCalculCoherenceTest` | 2 | 0 | 0 |
| `RneRecuTest` | 5 | 0 | 0 |
| **Total** | **7** | **0** | **0** |

Maven a terminé avec le code de sortie `0`. Les deux rapports Surefire ont été régénérés.

### Test d’écran — bloqué par le bac à sable

La création du verrou obligatoire a été refusée.

```text
D:/projet/p3/verrou-tests-ecran-domain4
L'accès au chemin d'accès est refusé.
```

Je n’ai pas lancé le test sans verrou. Il reste donc à valider le parcours réel sous domain4.

## 4. Recommandation

Avant activation, corriger prioritairement les montants assurance, la protection contre les doubles envois, les contrôles d’annulation et la gestion des réponses incertaines. Ajouter ensuite des tests d’intégration couvrant ces scénarios ainsi que les ventes scindées.

**Intégrité du dépôt vérifiée.** `git status --short` est vide. Aucun fichier versionné modifié, aucun envoi réel à la FNE, aucune consultation du secret de production et aucune modification de domain4 ou de la base d’essai.
