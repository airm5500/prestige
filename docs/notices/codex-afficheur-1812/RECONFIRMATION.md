# Reconfirmation des points de Codex (afficheur, 18/12)

| Point Codex | Reconfirmation (code relu) | Test qui échouait | Correction |
|---|---|---|---|
| P1 Nouvelle panne tue en concurrence (succès signalé après l'échec d'une autre requête) | Confirmé, introduit : `port.write` puis `signalerSucces` hors verrou | `panneConcurrenteSignalee` : journal finissait sur INFO | `ecrire`, `envoyer`, `open`, `close` synchronisés ; succès signalé en fin de ligne, sous le même verrou |
| P1 Singleton et opérations série non synchronisés | Confirmé, préexistant ; rend la limite inopérante (deux instances = deux états) | couvert par le test précédent (lignes entrelacées) | `getInstance` synchronisé ; une ligne envoyée d'un bloc |
| P2 Nombre d'échecs tus +1 | Confirmé, introduit : `tus++` avant le test du rappel | `nombreExactDEchecsTus` : 6 au lieu de 5 | incrément seulement quand le rappel n'est pas écrit |
| P2 Port non configuré : panne fictive | Confirmé, préexistant (NullPointerException journalisée) | `aucunPortConfigure` : 1 ligne au lieu de 0 | `affichage` ne fait rien sans port configuré |
| P2 Donnée invalide prise pour une panne | Confirmé, introduit | `donneeNulleNestPasUnePanne` | préparation de la ligne séparée de l'envoi ; message distinct |
| P3 Afficheur instable : rafales GRAVE/INFO | Confirmé sous condition | `afficheurInstable` : 30 GRAVE au lieu de 1 | retour annoncé seulement quand une ligne complète passe |
| P3 Horloge système | Suspecté ; non prouvé par un test, risque faible | — | horloge monotone (`System.nanoTime`), sans effet sur l'affichage |
| P2 Tests trop faibles | Confirmé | 5 tests ajoutés ci-dessus, tous rouges avant la correction | — |
| Remplissage, appelants, exceptions remontées | Faux positifs (Codex) | — | — |

Tests : 10/10 verts après correction ; 5 rouges sur la première version, 4 rouges sur le code d'origine.
