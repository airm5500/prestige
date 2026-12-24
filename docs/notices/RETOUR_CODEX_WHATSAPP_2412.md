Relecture en lecture seule de la branche `PRES-/whatsapp-etat-file-2412`, comparée à `4f1cae480`, modifications non validées comprises.

**Avis global — corrections nécessaires avant mise en production.** J’ai relevé neuf points.

1. **Rapport perdu si le webhook précède l’INSERT — Critique, préexistant aggravé.**  
   `WhatsAppServiceImpl.java:533-551`, `WhatsAppRessource.java:295`, `file.js:208`  
   Le compagnon peut envoyer le rapport avant que la transaction Java ait validé le message. Les UPDATE ne trouvent aucune ligne, mais Prestige répond HTTP 200. Le compagnon considère le rapport comme traité. Sans accusé ultérieur, le message reste indéfiniment « En attente ».  
   **Correction recommandée** — conserver les rapports sans correspondance pour rapprochement ultérieur, en distinguant les doublons déjà traités.

2. **Perte possible de la session pendant une sauvegarde interrompue — Critique, introduit.**  
   `service-windows/mettre-a-jour-service.ps1:41,56,64-65`  
   Si la copie de `session-baileys` échoue à mi-parcours, par exemple faute d’espace disque, le répertoire de sauvegarde existe déjà. Le retour arrière supprime alors la session originale et la remplace par la copie incomplète.  
   **Correction recommandée** — valider explicitement la sauvegarde complète avant d’autoriser sa restauration. Ne jamais supprimer la session originale après un échec de sauvegarde.

3. **Messages annulés par STOP figés « En attente » — Élevée, préexistant aggravé.**  
   `outils/whatsapp-web/src/file.js:127-131`  
   `arreter()` passe les messages en file à `failed` et supprime leurs pièces jointes, sans transmettre de rapport à Prestige. Ils ne seront plus traités par `etape()`.  
   **Correction recommandée** — produire un rapport `failed` persistant pour chaque message annulé.

4. **Rapports perdus lors d’un redémarrage — Élevée, introduit dans le mécanisme de rejeu.**  
   `file.js:198-199,207-213`, `serveur.js:106-112`  
   Le statut final est sauvegardé avant l’appel HTTP. Le rapport rejoint `aRapporter` uniquement après le rejet de la promesse. Si le service s’arrête pendant cet appel, le message est déjà marqué `sent` sur disque et aucun rapport ne sera rejoué.  
   **Correction recommandée** — enregistrer le statut et le rapport ensemble avant l’appel HTTP, puis retirer le rapport après confirmation.

5. **Webhook absent considéré comme une réussite — Élevée, préexistant aggravé.**  
   `serveur.js:43-46`, `file.js:222-225`  
   Si `PRESTIGE_WEBHOOK` est absent ou vide, `rapporter()` retourne normalement. Les nouveaux rapports disparaissent et le rejeu peut même vider les rapports précédemment conservés.  
   **Correction recommandée** — refuser cette configuration au démarrage ou signaler une erreur permettant de conserver les rapports.

6. **Risque de double envoi pendant une mise à jour — Élevée, préexistant.**  
   `file.js:167-172,198`, `serveur.js:106-112`  
   Si WhatsApp accepte le message juste avant l’arrêt du processus, mais avant la sauvegarde de `sent`, celui-ci reste `queued` sur disque. Au redémarrage, il peut repartir une deuxième fois.  
   **Correction recommandée** — suspendre les nouveaux départs et attendre la fin de l’envoi en cours avant l’arrêt. Prévoir un état persistant pour les envois dont le résultat reste incertain.

7. **Abandon silencieux des anciens rapports — Moyenne, introduit.**  
   `file.js:22,209-210`  
   Au-delà de 1 000 rapports en attente, `slice(-MAX_A_RAPPORTER)` élimine les plus anciens. Une indisponibilité prolongée de Prestige peut donc laisser définitivement certains messages sans statut final.  
   **Correction recommandée** — regrouper les rapports par identifiant en conservant le statut le plus avancé et signaler toute saturation.

8. **Factures et avis enregistrés prématurément comme envoyés — Moyenne, préexistant maintenu.**  
   `FactureEnvoiRessource.java:293-302`, `AvisClientService.java:518-526`  
   Une facture mise en file conserve `STATUT_ENVOYEE` dans son historique, malgré le nouveau message affiché. Les avis convertissent explicitement `EN_ATTENTE` en `ENVOYE`. Si WhatsApp refuse ensuite l’envoi, ces historiques métier restent incohérents avec le journal WhatsApp.  
   **Correction recommandée** — distinguer la remise en file de l’envoi confirmé dans ces historiques.

9. **Sauvegarde incomplète avec un dossier de données personnalisé — Moyenne, introduit.**  
   `mettre-a-jour-service.ps1:16,41,64`, `serveur.js:34,53,65-66`  
   Le script recherche les données directement sous `$Dossier`, alors que le serveur utilise `config.DOSSIER`, avec `donnees` par défaut. Une installation utilisant un dossier différent ne bénéficie donc pas de la sauvegarde annoncée ni de la restauration de session après conversion.  
   **Correction recommandée** — lire `config.json` et résoudre le dossier effectif comme le serveur.

### Autres contrôles

10. **Mode API Meta et ancien compagnon.** Aucun défaut identifié dans la distinction des résultats. `WhatsAppEnvoi.java:41-61,111-112` conserve le comportement Meta et accepte toujours la réponse historique `{id, position}`.

11. **Lecteurs des statuts.** Les adaptations du journal, des discussions, des campagnes et des avoirs sont cohérentes dans les chemins examinés. Les réserves concernent les historiques métier du point 8.

12. **Baileys 7.2.4 et confidentialité.** La version installée est bien 7.2.4. Les appels examinés à `onWhatsApp`, `getLIDForPN` et le traitement de `messages.update` avec le statut d’erreur correspondent au code de la dépendance installée. Je n’ai pas relevé de nouvelle journalisation directe du numéro ou du texte dans les modifications examinées.

**Priorité de correction** — traiter les points 1 à 6 avant déploiement.

Relecture statique uniquement. Aucun fichier modifié, aucun envoi WhatsApp réel, aucun lancement du script Windows et aucun test d’intégration exécuté.