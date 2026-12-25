# Contre-vérification : demande mobile 89 (explication des écarts de pointage d'un BL)

Lecture seule : ne modifie rien. Réponds en français. Changements : `git diff 2da87acef` et fichiers nouveaux
(`git status --short`), dans ce dossier.

## Règles voulues
- Au plus une explication par ligne de BL ; motifs `CONFUSION`, `ERREUR_VENTE`, `ERREUR_LIVRAISON`, `CASSE_PERIME`,
  `AUTRE` ; ligne confondue facultative, du même BL, seulement avec `CONFUSION` (ignorée sinon) ; commentaire de 200
  caractères au plus après nettoyage, refusé au-delà, jamais tronqué.
- **Modifiable et effaçable après l'entrée en stock (`is_Closed`) : décision de l'utilisateur**, pas de 409 `BL_CLOS`.
- Écrire et effacer : droit `P_BL_MODIFIER_POINTAGE` (403). Lire : session (401). BL ou ligne inconnus : 404 JSON.
- BL réservé par un autre couple utilisateur + appareil : 409 `BL_OCCUPE`, rien d'écrit (même règle que la demande 88).
- `X-Client-Ref` : même clé = même réponse. L'application efface sa copie locale dès qu'elle reçoit 200 : un échec ne
  doit jamais répondre 200.
- Capacité `explicationsEcartsV2` ; `explicationsEcarts` volontairement non annoncée (l'application 5.19.0 basculerait
  sans distinguer `BL_OCCUPE` de `BL_CLOS`).
- Commentaire jamais journalisé. Colonne « Motif », filtre et section PDF seulement si le BL porte une explication.

## À chercher
Régressions (quantité pointée de la demande 88 après extraction de `refusOccupe`, commentaire d'inventaire, édition de
contrôle, suppression d'un BL), concurrence et verrous, réponses 200 trompeuses, injection HTML, droits, données écrites
sans lecteur, migration rejouable, tests qui passeraient à tort.

Pour chaque point : gravité (bloquant, important, mineur), fichier et ligne, scénario concret, défaut introduit ou
préexistant. Termine par un avis global. Dis ce que tu n'as pas pu vérifier.
