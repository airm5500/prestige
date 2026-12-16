# Contre-vérification Codex : compte rendu point par point (16/12/2026)

Codex a relu la branche en lecture seule (`CONSIGNES_CODEX.md`) et rendu un avis défavorable en l'état (`RETOUR_CODEX.md`).
Pour chaque point, j'ai relu le code à l'endroit cité. Seul un point prouvé par un test qui échoue est corrigé.

## Points reconfirmés, prouvés rouges puis corrigés

| Avis de Codex | Reconfirmation | Test (rouge avant) | Correction |
|---|---|---|---|
| L'écriture du journal retient la requête | introduit, grave : écriture synchrone dans le fil HTTP | `SlowRequestFilterJournalTest` : requête retenue 3035 ms | écriture confiée à un fil unique, file de 1000 lignes |
| Une valeur SQL peut sortir dans le rapport | introduit : `nature()` lisait les chaînes | `SondesContreVerificationTest` : « SELECT 'FROM DUPONT' » donnait « SELECT dupont » | chaînes et commentaires retirés avant la lecture |
| Un texte saisi reste dans la route ; route tronquée | introduit | route qui garde « dupont » ; `…/historique` perdu | route prise dans le modèle JAX-RS, sinon segments masqués |
| L'heure d'un gel prise pour son début | introduit : l'heure notée est la fin | gel classé sur une mauvaise origine | début = fin − durée |
| Une erreur du pool comptée comme coupure | introduit | `pool absent` donnait `coupure` | `base` vaut `ok`, `coupure` ou `erreur` |
| Les redéploiements comptés comme redémarrages ; deux mesures dans la même minute | introduit | comptes faux | exclus ; une seule par minute |
| Minutes difficiles perdues après 300 gels | introduit | fenêtres manquantes | calcul sur tous les gels |
| Une ligne MariaDB illisible fait perdre toute la lecture | introduit | exception | ligne écartée |
| `D:/…/gc.log` mal lu | introduit | chemin `…\D` | motif avec lettre de lecteur |
| Deux producteurs partagent le même fichier temporaire | introduit | fichier écrasé | temporaire propre, déplacement atomique |
| Seuil `1.9` tronqué en 1 | introduit | `NumberFormatException` | comparaison décimale |
| Liste fermée d'`asadmin` trop large | introduit | taille quelconque acceptée | taille fixe seulement |
| Script MariaDB : `::1`, casse des comptes, liste vide, `-Lire` qui affiche un secret, `skip-name-resolve` laissé après un refus | introduit | ancien script : 5 échecs de l'essai | 24 contrôles |
| Écran : réponse en retard qui remplace le jour, heures vides, anciennes données après un refus | introduit | test e2e | jetons de demande, `heureMinute`, grilles vidées |

## Trouvés par le test e2e sur domain8 (après la contre-vérification)

| Constat | Test (rouge) | Correction |
|---|---|---|
| `Ext.Date.diff` n'existe pas dans ExtJS 4 : erreur JavaScript, téléchargement impossible | `e2e-5.txt` | écart en jours calculé |
| En-têtes de la grille du haut coupés à 1280 × 600 | `e2e-6.txt` | libellés courts, détail en infobulle |
| Le test comparait un total incluant les appels du rapport lui-même | `e2e-6.txt` (règle du test, pas du code) | comparaison ligne à ligne hors appels du rapport |

Résultat final : `e2e-7.txt`, 37 vérifications sur 37 ; bilan de la base identique avant / après.

## Points non corrigés (non prouvés par un test, ou voulus)

- totaux MariaDB différents de la somme des postes : voulu (clients inconnus) ;
- appariement MariaDB tous clients : voulu, présenté comme « origine probable » ;
- franchissement de minuit (gels et requêtes à cheval) ;
- lecture limitée aux 256 derniers Mo du journal MariaDB, sans le signaler ;
- rapport incomplet gardé si MariaDB était indisponible au premier calcul ;
- purge des requêtes lentes liée à l'arrivée d'une nouvelle requête lente ;
- fil JDBC ou disque bloqué dans `GardeMachine` ;
- `-Annuler` qui remet d'autres réglages ; X-Poste nettoyé après la vérification d'adresse : préexistants ;
- liens symboliques, concurrence d'écriture dans le test : mineurs.
