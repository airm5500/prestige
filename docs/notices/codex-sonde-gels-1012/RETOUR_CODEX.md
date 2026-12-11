# Retour de Codex sur la sonde des gels (10/12) et reconfirmation

Codex a relu la branche en lecture seule (`codex exec -s read-only`). Avis : défavorable à l'activation en l'état.
Chaque point a été relu à l'endroit cité. Seuls les points prouvés par un test qui échoue ont été corrigés.

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| Critique : un segment libre d'un chemin d'appel (`.../recherche/DUPONT`) passait au journal | **Confirmé, introduit.** Le filtre ne retirait que les paramètres et les nombres | `cheminRameneARessourceEtActionSansSegmentLibre` : échec sur l'ancien code (`/prestige/api/v1/client/recherche/DUPONT` gardé) | Serveur et caisse : on garde `api/v1` suivi de deux segments au plus (ressource, action), en minuscules ; sinon `:x` |
| Critique : un nom suivi d'un suffixe ExtJS pourrait passer comme champ ; une saisie comme écran | **Écarté (faux positif en pratique).** Champ et écran viennent des identifiants du DOM et des xtypes, écrits par le code, jamais de la frappe. Le serveur garde en plus la forme stricte (suffixe ExtJS obligatoire) | `coherenceSurMilleResumesTiresAuHasard` (« Espace », « KOUASSI », « Marie-Claire » injectés dans le champ : refusés) | — |
| Élevée : deux caisses sur un même Payara ont le même `poste` | **Confirmé, introduit.** `PosteLocal` désigne la machine du serveur | `adresseDuPosteGardeeEnFormeIpSeulement` (méthode absente avant) ; test d'écran : `adresse` présente | Ligne complétée par l'adresse de la caisse (`getRemoteAddr`, forme IP seulement) |
| Élevée : marqueur de plafond suivi d'une petite ligne, puis deuxième marqueur | **Confirmé, introduit.** | `apresLeMarqueurDePlafondPlusRienMemeUnePetiteLigne` : échec sur l'ancien code | Fichier qui finit par le marqueur : plus aucune ligne ce jour-là |
| Moyenne : la purge s'arrête sur un nom à date impossible | **Confirmé, introduit.** Le premier essai du test passait par chance de l'ordre des fichiers ; refait avec `2026-00-31` (trié en premier) : échec | `purgeNonInterrompueParUnNomADateImpossible` | Erreur d'un fichier : on passe au suivant |
| Élevée : appels en cours copiés sans borne dans un gel ; `send` qui lève laisse une entrée | **Confirmé, introduit** (relu ; aucun test d'écran ne provoque 1 000 appels en cours) | relecture | 20 appels en cours au plus ; entrée retirée si `send` lève |
| Moyenne : retour à 0 en session, drapeau public resté à `true`, appels encore suivis | **Confirmé, introduit, sans effet sur la caisse** | test d'écran C (pastille retirée, rien écrit) | Drapeau remis à `false`, plus aucun appel suivi une fois arrêtée |
| Élevée : résumé perdu si `sendBeacon` refuse ou si le POST échoue | **Confirmé, accepté.** Une mesure perdue ne gêne pas la caisse ; un renvoi ajouterait du travail à la fermeture | — | Aucune (noté dans le compte rendu) |
| Élevée : sérialisation et `localStorage` sur le fil principal | **Mesuré** : 5 000 touches sauvegardées en 6 ms, au plus toutes les 10 s | test de coût | Aucune |
| Moyenne : la pastille pourrait recouvrir un bouton | **Non reproduit** sur la vente aux trois tailles (comparaison avec et sans sonde) | test d'écran B | Aucune ; autres écrans non mesurés (suivi) |
| Tests : rapprochement sur la dernière ligne seulement, capture du beacon réduite à sa taille, recherche de littéraux | **En partie confirmé.** La somme des lignes = compteurs de la caisse couvre l'ensemble ; le beacon est prouvé par la ligne écrite (numéro de séquence) | — | Aucune |
| Tests : coût par médiane seulement ; nombre de mesures non vérifié ; envoi testé sans sonde active | **Confirmé** : l'envoi était appelé sur une page où le dernier tour avait éteint la sonde (test bloqué le 10/12 à 23 h 45) | test de coût | Une mesure par touche exigée ; envoi mesuré sur une page préparée à 1 |
| Tests : réécriture du fichier pendant un ajout concurrent | **Confirmé, propre au banc** (un seul domaine d'essai, aucun autre poste) | — | Aucune |

## Second retour : operations lentes (11/12)

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| Devis compte comme vente (memes routes) | **Confirme, introduit** | relecture (`DevisCtr.js`) | Operations comptees sur l'ecran `doventemanager` seulement |
| XMLHttpRequest reutilise : ancien ecouteur rappele | **Confirme, introduit** | relecture | Un seul ecouteur par objet, appel courant seulement, une seule fin |
| Ajout de kit absent | **Confirme** | relecture | `vente/kit/ajouter` compte comme ajout (retrait de kit : methode non etablie, non compte) |
| Ecran fait de chiffres (CIP) accepte | **Confirme, introduit** | `ecranFaitDeChiffresRefuse` : echec sur l'ancien filtre | Identifiant commencant par une lettre |
| Test D trop lache (n >= 2) | **Confirme** | partie D | Compte exact : 2 ajouts, 1 modification |
| Geste attribue a un clic sans rapport (1,5 s) ; ajout suivi d'un net compte a part ; ecran rafraichi par un second appel ; `serveurMs` inclut le reseau et le rappel d'ExtJS | **Confirmes, limites de la mesure** : la mesure va du geste a la fin de l'appel de l'action, puis l'image suivante | — | Ecrit dans le guide : `serveurMs` = serveur + reseau ; le net est une operation a part ; une seconde lecture (grille, compteur) n'est pas incluse |
| Cout ajoute a chaque appel | **Mesure** : test de cout 20/20, mediane 46 / 45 ms, cout propre nul | test de cout | Aucune |
