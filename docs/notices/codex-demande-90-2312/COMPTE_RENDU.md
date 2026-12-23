# Compte rendu : demande mobile 90, terminal partagé (23/12/2026)

Branche `PRES-/demande-90-2312`, partie de l'intégration `1410420ca`, non fusionnée. Aucune migration. Essais sur
domain8, base `providence`.

## Preuves, puis résultats

| Test | Ancien code | Code livré |
|---|---|---|
| `mobile/test-demande90-terminal-partage-2312.js` | 4 réussis, 18 échecs | 22 / 22, trois fois |
| Demandes 88, 89, 81, 85 | | 41 / 41, 50 / 50, 36 / 36, 35 / 35 |
| Tests unitaires complets | | 3 776 joués, 0 échec, 15 ignorés |

Dans le test de la 88, la course de six terminaux réutilisait deux appareils pour des utilisateurs différents : ce sont
maintenant six appareils distincts, puisque la règle a changé. Les autres contrôles de ce test sont inchangés.

## Où la donnée apparaît, et le test qui compare

Détenteur : réponse de la réservation = `GET presence` = 409 reçu par un autre terminal = base. Passage : base = liste
de l'écran « Fichier journal », filtrée sur le type « Reprise du pointage d'un BL » (route de l'écran, sans clic).

## Règles et tests de cohérence

`ReservationBlCoherenceTest` : 200 000 pas au hasard (un seul détenteur, jamais refusé sur son terminal, un seul signal
par terminal), 20 000 écritures, appareil vide jamais « le même terminal ».

## Traces et cas couverts

Une trace par passage, aucune pour une prolongation, un refus ou une écriture ; base identique avant et après ; ni nom ni
empreinte dans le journal du serveur. Cas : terminal partagé et terminaux différents, corps et en-tête, majuscules,
`T-XXXXXX`, appareil absent, ancienne application, libération et signal tardifs, 20 tours simultanés.

## Points de Codex

| Avis de Codex | Reconfirmation | Suite |
|---|---|---|
| Test : compte existant modifié, sessions non retirées (important) | Vrai | Troisième compte jetable, sessions retirées et comptées |
| Description du journal trop longue (important, conditionnel) | Écarté : 2 000 caractères dans les douze bases du poste | Rien |
| Test : « depuis », nombre de traces, refus injustifié (mineurs) | Vrai | Contrôles durcis |
| Test : nom du troisième compte non recherché au journal (mineur) | Vrai | Ajouté, sans nouvelle relecture |

Seconde relecture : avis favorable.

## Limites

- Un signal tardif du précédent utilisateur reprend la réservation : il ne se distingue pas d'une réouverture.
- Une ancienne quantité en attente sur le terminal peut remplacer une plus récente. Les deux points sont signalés au
  mobile.
- Nouveau type de journal, enregistré par son rang : un serveur ramené à une version antérieure ne saurait pas le lire.
