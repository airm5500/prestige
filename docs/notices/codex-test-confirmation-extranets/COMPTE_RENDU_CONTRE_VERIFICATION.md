# Compte rendu : bouton « Effacer les identifiants » des Extranets (10/12)

## Diagnostic
Le bouton n'a pas de défaut. Il est grisé tant qu'aucun identifiant n'est enregistré
(`ExtranetsGrossistes.js:604-605`, `setDisabled(!c.enregistre)`) : il n'y a alors rien à effacer.
L'ancien test `ergonomie/test-confirmation-couleur-0911.js` cliquait sur ce bouton grisé et attendait le rouge.
On corrige donc le test, pas l'écran.

## Preuve (domain2, base capitale, extranets dirigés vers 127.0.0.1)
- Ancien test (version d'`origin/integration/recette-2026-10-29`) : 12/13. Échec sur « armé en rouge, texte blanc »
  (libellé et couleur inchangés : bouton grisé).
- Nouveau test : 16/16. Le bouton est grisé sans compte, puis actif avec le compte d'essai TEDIS (marque ZZAUDIT).
  Au premier clic, il s'arme en rouge avec le libellé « Confirmer l'effacement », puis revient à l'état normal
  sans second clic. Le compte reste enregistré.
- Bilan avant / après : badges, PIN, retours et comptes d'extranet identiques. La table `extranet_compte` est vide
  avant comme après.

## Points de Codex
| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Bouton grisé = voulu | Confirmé (code relu) | Test : contrôle « grisé sans compte, actif avec compte » |
| 2 | Écran ouvert avant le contrôle du domaine | Confirmé à la lecture | Contrôle déplacé avant l'ouverture ; « SAUTE » sans ouvrir l'écran si un compte réel existe sur un domaine non local |
| 3 | WARNING possible avec `v1:ZZAUDIT` | Confirmé, aucune connexion sortante | Rien à corriger (avertissement local seulement) |
| 4 | Clic possible sur un compte réel | Confirmé à la lecture | Clic seulement sur le compte d'essai créé par le test ; « SAUTE » si TEDIS existe déjà |
| 5 | « SAUTE » qui masque un bouton resté grisé | Confirmé | Attente de l'état chargé ; bouton grisé avec compte = échec ; libellé armé vérifié |
| 6 | Ordre du nettoyage | Confirmé | Le `finally` supprime d'abord le compte d'essai, puis le badge |

Limite préexistante, non corrigée ici : la garde lit `domain.xml`, alors que le serveur donne la priorité
aux variables d'environnement.

## Couverture
- Rapprochement : état du bouton à l'écran comparé à `extranet_compte` en base.
- Bilan : traces identiques avant et après, compte d'essai retiré.
- Cas variés : sans compte, avec compte, premier clic sans confirmation, retour à l'état normal.
- Cohérence : sans objet (aucun calcul).
