# Réponse au mobile : demande 90, terminal partagé (23/12/2026)

Réalisée côté serveur, pas encore installée en officine. La version du serveur qui l'applique vous sera donnée à la
livraison. Rien à changer dans l'application, aucune capacité nouvelle, aucune migration.

## Ce qui change

Le détenteur d'un BL est le terminal, plus le couple « utilisateur + appareil ».

| Cas, réservation vivante de Paul sur le terminal T | Réponse |
|---|---|
| Marie, `POST …/reservation`, même `appareil` T | 200 ; Marie devient l'auteur affiché, `depuis` repart de maintenant |
| Marie, quantité pointée ou explication d'écart depuis T | acceptée, à son nom |
| Quiconque depuis un terminal U, Paul compris | 409 `BL_OCCUPE`, message et champs inchangés |
| Marie sans `appareil` comparable | 409, comme avant |

- `appareil` se compare sans tenir compte des majuscules. Un `T-XXXXXX` et une empreinte ne se comparent pas : envoyez
  toujours le même identifiant pour la réservation et pour les écritures.
- Sans `appareil` dans le corps, une empreinte dans l'en-tête `X-Appareil` compte aussi.
- Le passage est gardé dans le journal des opérations de Prestige : nouvel utilisateur, précédent, numéro du BL.

## Après le passage à Marie

- **Libération tardive de Paul sur T** : 200, sans effet. Marie garde le BL.
- **Signal tardif de Paul sur T** : le serveur ne peut pas le distinguer d'une vraie réouverture, il rend donc le BL à
  Paul. Marie n'est jamais bloquée et le retrouve à son signal suivant. Mais si elle ferme le BL juste avant ce signal,
  il paraît tenu par Paul jusqu'à 120 s pour les autres terminaux. **Arrêtez donc les signaux au changement
  d'utilisateur.**
- **Quantités de Paul encore en attente sur T** : elles sont maintenant acceptées, au nom de la session qui les envoie.
  Le serveur garde la dernière reçue : une ancienne quantité envoyée après celle de Marie, sur la même ligne, la
  remplace. **Envoyez cette file avant que Marie commence, ou retirez-en les lignes qu'elle a recomptées.** Avant cette
  demande, un 409 les arrêtait.

## À nous confirmer

1. L'application arrête-t-elle les signaux de Paul quand Marie se connecte ?
2. Que devient sa file d'attente à ce moment-là ?
