# Contre-vérification des deux règles d’assurance

**Verdict défavorable à l’activation généralisée en l’état.** J’ai identifié deux risques financiers importants et une incohérence d’impression.

Analyse statique effectuée dans `D:\projet\p3\pec-2212`, conformément aux consignes. Aucun fichier modifié, aucun test, aucune application ni migration exécutés.

## 1. Anomalies identifiées

### 🔴 Élevée — Les ventes en attente peuvent changer de montant

**Fichier** `SalesNetComputingServiceImpl.java:286-298,346-351,375-381,424`

Les paramètres sont relus lors du calcul. Les bases et les taux enregistrés sont remplacés lors du recalcul.

Exemple pour une vente de 6 345 F.

| Part | Avant installation | Après recalcul |
|---|---:|---:|
| MUGEFCI 70 % | 2 800 F | 3 500 F |
| CMU 30 % | 1 200 F | 1 200 F |
| Client | 2 345 F | 1 645 F |

Une vente mise en attente avant installation peut donc présenter **700 F d’écart** lors de sa reprise si celle-ci déclenche le recalcul.

**Origine** — Introduit par l’activation.

### 🔴 Élevée — La prise en charge totale peut laisser un reste au client

**Fichier** `TiersPayantCalculationService.java:349-405`

L’organisme marqué à 100 % passe effectivement en premier. Toutefois, sa part reste limitée à son prix de référence lorsqu’il en possède un.

Exemple pour une ligne de 10 000 F.

| Organisme | Calcul | Part |
|---|---|---:|
| A marqué à 100 % | Référence de 6 000 F | 6 000 F |
| B à 20 % | Référence de 5 000 F | 1 000 F |
| Client | Solde | **3 000 F** |

La description de `V8.9.8__prise_en_charge_totale_active.sql:8` annonce pourtant que l’organisme paie toute la ligne.

**Origine** — Comportement rendu accessible par l’activation. Décision métier nécessaire sur la priorité entre prise en charge totale et prix de référence.

### 🟠 Moyenne — La somme des parts peut dépasser le prix

**Fichier** `TiersPayantCalculationService.java:63-90,412-418`

Chaque organisme est arrondi indépendamment avant addition.

Exemple pour une ligne de 1 005 F, sans référence.

- A à 50 % → 502,50 F → 503 F.
- B à 50 % → 502,50 F → 503 F.
- Total organismes → **1 006 F**.
- Client → 0 F.

Le client est protégé contre une valeur négative, mais le dépassement de 1 F subsiste.

**Origine** — Préexistant à 0.

### 🟠 Moyenne — Les taux imprimés peuvent contredire les montants

**Fichiers**

- `GenerateTicketServiceImpl.java:1112-1125,1146-1164`
- `CreditLigne.java:212-222`

Le ticket limite les taux affichés à un cumul de 100 %, alors que les organismes peuvent désormais utiliser des bases différentes.

Exemple pour une ligne de 10 000 F.

| Organisme | Base | Taux réel | Part | Taux affiché |
|---|---:|---:|---:|---:|
| A | 6 000 F | 100 % | 6 000 F | 100 % |
| B | 5 000 F | 20 % | 1 000 F | 0 % |

Le ticket peut ainsi présenter une part positive associée à un taux nul.

**Origine** — Mécanisme d’affichage préexistant, incohérence supplémentaire exposée par l’activation.

### 🟠 Moyenne — Le carnet utilise également la nouvelle règle

**Fichier** `SalesNetComputingServiceImpl.java:418-424`

Le paramètre de base par organisme est transmis sans restriction à la nature assurance.

Avec deux organismes et des références respectives de 5 000 F et 4 000 F, le calcul peut passer de 4 000 F à 4 700 F pour des taux de 70 % et 30 %.

**Origine** — Introduit par l’activation si cette configuration est accessible en carnet. Son accessibilité effective reste à confirmer.

## 2. Vérification des différents circuits

| Circuit | Conclusion |
|---|---|
| Ticket assurance | Bases individuelles lues correctement. Risque sur les taux affichés. |
| Ticket combiné | Utilise les montants enregistrés, notamment `GenerateTicketServiceImpl.java:1226-1239`. |
| Réédition d’une vente close | Aucun recalcul provoqué directement par les migrations. |
| Vente en attente | Risque de changement au prochain recalcul. |
| Prévente | Même risque si elle repasse par le moteur de calcul. |
| Bascule vers comptant | Base principale effacée dans `SalesServiceImpl.java:4248`. Nettoyage complet des taux et de la marque non démontré. |
| Annulation | Conservation de la marque lors de la copie dans `TPreenregistrementDetail.java:518`. Cohérence complète non établie. |
| Facture et relevé organisme | Aucun lecteur direct supplémentaire des nouvelles bases identifié. Égalité de bout en bout non démontrée. |
| Contrôle des bons, statistiques et mobile | Aucun lecteur direct supplémentaire identifié. Vérification indirecte incomplète. |
| Réparation des ventes | Recalcul possible via `MainteanceServiceImpl.java:169` et `SalesNetComputingServiceImpl.java:524-578`. |

## 3. Invariants financiers

| Exigence | Résultat |
|---|---|
| Client jamais négatif dans le moteur assurance | ✅ Protection explicite |
| Somme des parts ≤ prix de ligne | ❌ Arrondis indépendants |
| Quantité supérieure à 1 | ✅ Multiplication présente aux lignes 289 et 378 |
| Trois organismes | ✅ Bornage séquentiel avant arrondi |
| Plafonds | ⚠️ Appliqués après répartition |
| Remise | ⚠️ Cohérence globale à confirmer |
| Deux règles simultanées | ⚠️ La branche de prise en charge totale est prioritaire |
| Assurance sans référence et sans marque | ✅ Même calcul attendu pour une ligne standard |
| Assurance sans référence avec marque confirmée | ⚠️ Répartition volontairement modifiée |
| Carnet strictement inchangé | ❌ Absence de restriction explicite |

Concernant les plafonds, une assurance marquée à 100 % sur 10 000 F, plafonnée à 6 000 F, peut laisser 4 000 F au client même en présence d’un complémentaire. Le plafond intervient après la répartition initiale, sans redistribution automatique.

Référence — `TiersPayantCalculationService.java:67-72,102-129`.

## 4. Migrations

Les deux migrations utilisent la mention `actif par defaut` dans la description comme témoin du premier passage.

- `V8.9.8__prise_en_charge_totale_active.sql:6-11`
- `V8.9.9__prix_ref_base_par_tp_active.sql:6-11`

| Situation | Résultat attendu |
|---|---|
| Premier passage avec valeur 0 | Passage à 1 |
| Deuxième passage | Valeur conservée |
| Officine remettant à 0 après installation | 0 conservé tant que la description reste intacte |
| Description modifiée et témoin supprimé | Risque de réactivation |
| Paramètre absent | Aucun enregistrement créé |

**Gravité moyenne.** Les migrations sont rejouables sous condition de conservation de leur description. La préférence de l’officine ne bénéficie donc pas d’une garantie absolue.

## 5. Verdict final

Je recommande de traiter avant généralisation les quatre points suivants.

1. Garantir la conservation des montants des ventes en attente.
2. Clarifier le traitement d’une prise en charge totale possédant un prix de référence.
3. Corriger les taux imprimés lorsque les bases diffèrent.
4. Réserver explicitement la nouvelle règle aux ventes assurance.

L’anomalie d’arrondi mérite également une correction indépendante.

**La conformité complète aux cinq exigences demandées n’est pas établie.** Les circuits indirects de facturation, de statistiques, de contrôle des bons et du mobile restent notamment à certifier. Les scénarios chiffrés ci-dessus sont déduits du code et n’ont pas été exécutés, conformément aux consignes de lecture seule.