# Ticket RNE — seconde contre-vérification du 22/12

Relecture de `37555d2fe..ea3fded4d` (682fbeb5c, 266483493, 164cfccaf, ea3fded4d). **8 tests unitaires réussis. Je recommande de corriger en priorité le montant du reçu en erreur et de tester la concurrence entre annulation et certification.** Les constats confirmés ci-dessous découlent du code. Les courses et incidents distants restent à reproduire.

## Corrections vérifiées

- Dans `src/main/java/rest/service/fne/RneVenteService.java` (ci-dessous RneVenteService), lignes 107–134, 156–163 et 358–370, le statut utilisé après attente vient bien du SELECT FOR UPDATE après INSERT IGNORE. Une seconde relance qui voit CERTIFIE ou AVOIR ne renvoie rien. La vente assurée utilise intCUSTPART et le comptant le net du mouvement, avant arrondi à 5 F.
- Les contrôles de BISCANCEL refusent la certification d’une vente déjà annulée et l’avoir sur une vente encore active (112–116, 207–218). Les deux clôtures traitent aussi venteLiee dans `src/main/java/rest/SalesRessource.java:641–645` et `src/main/java/rest/VenteRessource.java:221–225`.
- Le corps envoyé passe par payloadB2c (134, 176–184). RnePayloadTest vérifie isRne à false, l’absence de rne et les deux coordonnées vides. L’acceptation de chaînes vides par la DGI reste à valider. Le simulateur (308–324) ne contrôle pas ces champs.

## Défauts et risques restants

| Gravité et constat | Emplacement | Scénario et effet |
|---|---|---|
| Élevée, confirmé | RneVenteService:122–134, 358–364, 373–383, 432–433 et `RneRecu.java:79–82,124–129` | Première vente payante avec TVA inconnue ou réponse 2xx illisible. Le verrou crée une ligne à 0 sans moyen de paiement. traceErreur ne met à jour que le message, le compteur et la date. La vente est désormais visible, mais le suivi et le reçu non certifié indiquent 0 F et « - » malgré le paiement. Conserver montant et moyen déjà calculés. |
| Élevée, suspecté | RneVenteService:108–117, 134–142, 208–215 | Pendant le premier envoi, une annulation peut être validée. La lecture simple ligne() de l’avoir peut ne pas voir l’insertion non validée et sortir avant le verrou. La certification termine alors sans avoir. Tester avec une réponse suspendue et deux transactions, puis vérifier l’état distant et local. Sérialiser les deux opérations sur une ligne existante de la vente et relire son état sous verrou. |
| Moyenne, confirmé | RneVenteService:112–116, 215–218, 455–456 et `SuiviRne.js:134` | Vente hors ligne puis annulée. Aucun avoir ne s’applique, la relance refuse l’envoi mais conserve NON_CERTIFIE. La ligne reste dans « À traiter » avec Relancer actif tant que la période la couvre. Prévoir un statut final hors de cette liste après vérification de l’absence de certification distante. |
| Élevée, confirmé sous condition | RneVenteService:139–143, 223–231 | Une réponse contenant référence et token mais sans invoice.id ou sans articles est acceptée comme CERTIFIE. À l’annulation, l’avoir échoue à chaque tentative faute d’identifiants. Prévoir une récupération de la facture existante sans nouvelle signature. La fréquence de cette réponse est inconnue. |
| Élevée, comportement confirmé, règle à préciser (ancien point 6) | RneVenteService:65–78, 207–235, 417–428 et `GenerateTicketServiceImpl.java:247–266` | Après certification puis passage du paramètre à 0, une annulation peut toujours envoyer un avoir et une réimpression peut produire le reçu historique. Préciser si la désactivation doit couper tout envoi ou uniquement les nouvelles certifications. |
| Élevée, suspecté (ancien point 8) | RneVenteService:75–85, 134–149, 235–245, 283–301, 374–385 | Si la FNE accepte puis que la réponse se perd ou que le commit échoue, une relance peut doubler la signature ou l’avoir. Le verrou local ne résout pas cette incertitude. Une transaction marquée pour rollback perd aussi traceErreur. Prévoir un rapprochement avant renvoi. |

## Force des tests d’écran

Résultats communiqués par Claude Code sur domain4, scripts relus uniquement dans `src/test/e2e/rne/`. Aucun envoi réel ni manipulation du domaine.

- **test-rne-defauts-codex.js (8/8)** — Lignes 65–72, exiger aussi une part positive, CERTIFIE sur la principale et la réponse rneVenteLiee des deux routes. Lignes 78–85, Promise.all et essais = 2 ne prouvent ni le chevauchement ni un seul POST distant. Les réponses sont seulement journalisées. Bloquer le premier appel, compter les appels au simulateur et vérifier les deux réponses, dont une seule nouvelle signature. Lignes 85–95, vérifier le motif exact du refus, le drapeau d’annulation et la sortie de la liste. Lignes 98–101, contrôler le montant, le moyen, le reçu et le suivi réel. Un simple message non vide laisse passer le défaut à 0 F.
- **test-rne-ticket.js (20/20)** — Bons rapprochements du comptant, du QR et du reçu. Lignes 112–113 et 127–128, une référence inchangée et deux lignes SQL ne comptent pas les requêtes externes. Ajouter la désactivation après certification, puis l’annulation et la réimpression.
- **test-rne-suivi-ergonomie.js (17/17)** — Les contrôles de défilement et de ciblage des boutons sont utiles. Lignes 63–72, compter les fenêtres aussi avant Échap et intercepter les POST vers /avoir dès le premier clic. Le compteur essais reste inchangé même en cas d’avoir réussi (RneVenteService:406–410). Il ne démontre donc aucune absence d’envoi.

## Exécution locale

JDK AdoptOpenJDK 11.0.9.101, Maven 3.6.3 hors ligne. La commande `mvn -o -q test -Dtest='Rne*Test'` a échoué sur le dépôt par défaut C:\.m2, puis sur commons-csv avec le cache du compte. La compilation séparée des tests a signalé apiguardian. Les classes RNE ont été produites à 17 h 15 malgré ces erreurs. Exécution séparée réussie de `mvn -o -q surefire:test -Dtest='Rne*Test'` avec le cache du compte. Rapports renouvelés à 17 h 16, RneCalculCoherenceTest 2/2, RnePayloadTest 1/1, RneRecuTest 5/5, aucun test ignoré. Le cycle Maven complet reste en échec. Ces tests ne sollicitent ni JTA ni le verrou SQL.
