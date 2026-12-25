**Avis global — corrections nécessaires avant mise en production.** Cette seconde relecture relève neuf points, dont plusieurs risques résiduels de la première relecture.

1. **Lien facture-message posé sur la mauvaise ligne — Critique, introduit.**  
   `FactureEnvoiRessource.java:312,329-346`  
   Deux utilisateurs envoient simultanément la même facture à deux destinataires différents. Les deux traces sont enregistrées avant le premier appel à `lierMessage()`. Celui-ci sélectionne la dernière ligne sans identifiant, indépendamment du destinataire. Les deux identifiants peuvent être intervertis. Un refus WhatsApp sera alors attribué au mauvais destinataire dans le journal.  
   **Correction recommandée** — renseigner `str_MESSAGE_ID` directement dans l’INSERT de la trace ou utiliser son identifiant exact.

2. **Message envoyé malgré un STOP — Élevée, préexistant non corrigé.**  
   `outils/whatsapp-web/src/file.js:135-139,174-181`  
   Le client envoie STOP pendant la simulation de frappe. Le message, encore `queued`, passe à `failed` et un rapport d’échec est produit. À la fin de la frappe, `debutEnvoi()` le repasse à `sending` sans contrôler son statut, puis l’expédie. Prestige peut recevoir deux rapports contradictoires.  
   **Correction recommandée** — vérifier de nouveau le statut et la désinscription immédiatement avant chaque départ.

3. **Rapport perdu avec des versions différentes — Élevée, préexistant, correction partielle.**  
   `serveur.js:43-48`, `file.js:229-240`, `WhatsAppRessource.java:295-296`  
   Nouveau service avec ancien Prestige, le webhook répond `{}` même lorsque le message est inconnu. Le service supprime alors le rapport. Dans le sens inverse, l’ancien service ignore le tableau `inconnus` du nouveau Prestige. Dans les deux configurations, un rapport précédant l’enregistrement du message peut être définitivement perdu.  
   **Correction recommandée** — prévoir un rapprochement persistant côté Prestige ou une stratégie explicite de déploiement des deux versions.

4. **Réponse HTTP illisible considérée comme un acquittement — Élevée, introduit dans le nouveau protocole.**  
   `serveur.js:45-48`, `file.js:229-236`  
   Prestige ou un intermédiaire retourne HTTP 200 avec une page HTML, une réponse tronquée ou un JSON invalide. `r.json().catch(() => ({}))` transforme cette anomalie en réussite. Les rapports du lot sont supprimés sans confirmation de traitement.  
   **Correction recommandée** — conserver les rapports lorsque la réponse est illisible et distinguer explicitement la réponse historique `{}`.

5. **Écriture des clés échouée mais reconnexion poursuivie — Élevée, préexistant, correction incomplète.**  
   `connecteur-baileys.js:47-48,69,94-99`  
   Après le scan, `saveCreds()` échoue, par exemple faute d’espace disque. Le `catch` journalise l’erreur puis résout la promesse. La reconnexion 515 relit donc des clés anciennes ou incomplètes. Le téléphone peut refuser l’association et un nouveau QR apparaître.  
   **Correction recommandée** — conserver l’échec de sauvegarde et suspendre la reconnexion tant que les clés ne sont pas correctement enregistrées.

6. **Événement tardif d’une ancienne connexion — Élevée, préexistant aggravé.**  
   `connecteur-baileys.js:66-76,86-109`  
   Si une ancienne socket émet une fermeture tardive après le démarrage de sa remplaçante, son gestionnaire remet la variable globale `sock` à `null`. Une troisième connexion peut alors démarrer. Avec un code 401, le même gestionnaire peut également supprimer le dossier de session utilisé par la nouvelle connexion.  
   **Correction recommandée** — ignorer les événements des sockets remplacées, notamment avant toute suppression de session. Contrôler également l’identité de la socket après la génération asynchrone du QR.

7. **Boucle de reconnexion rapide encore possible — Moyenne, introduit.**  
   `connecteur-baileys.js:80,94-108`  
   Une succession de connexions brièvement ouvertes puis fermées avec le code 515 remet systématiquement `redemarrages` à zéro. La limite de trois reconnexions immédiates ne s’applique jamais. Le nouveau test couvre uniquement les fermetures consécutives sans ouverture intermédiaire.  
   **Correction recommandée** — réinitialiser le compteur après une durée minimale de connexion stable.

8. **Numéros et textes potentiellement exposés dans les journaux — Élevée, introduit.**  
   `connecteur-baileys.js:89-90`  
   La raison brute de fermeture est désormais journalisée. Le remplacement des suites d’au moins cinq chiffres laisse passer un numéro formaté comme `+225 07 01 02 03 04`, ainsi que tout texte libre contenu dans l’erreur. La limite de 80 caractères ne garantit aucune confidentialité.  
   **Correction recommandée** — journaliser le code et une raison normalisée issue d’une liste autorisée.

9. **Abandon silencieux des rapports au-delà du plafond — Moyenne, préexistant atténué.**  
   `file.js:21-22,220-224`  
   Le passage de 1 000 à 5 000 rapports augmente la marge, mais le 5 001ᵉ rapport supprime toujours le plus ancien sans avertissement. Une indisponibilité prolongée de Prestige peut laisser certaines factures définitivement « En attente ».  
   **Correction recommandée** — regrouper les rapports par identifiant, conserver le statut pertinent et signaler toute saturation.

### Autres contrôles

10. **Corrections satisfaisantes dans les chemins examinés.** Le marquage persistant `sending` réduit le risque de double envoi après interruption. La conservation des rapports avant l’appel HTTP, le traitement du webhook absent, la sauvegarde Windows conditionnée par `$lancee` et la prise en compte du dossier personnalisé répondent aux principaux constats précédents.

11. **Liste et journal des factures.** Les deux lecteurs utilisent la même fonction `statutActuel()`. Leur traitement des états `EN_ATTENTE` et `ECHEC` est cohérent lorsque le lien est correct. Les anciennes factures sans lien conservent leur statut historique.

12. **Tests complémentaires prioritaires.** Ajouter les scénarios d’envois concurrents d’une même facture, de STOP pendant la frappe, d’échec de sauvegarde des clés, de fermeture tardive d’une ancienne socket, d’alternance `open/515` et de webhook HTTP 200 invalide.

**Priorité de correction** — traiter d’abord les points 1 à 6 et 8.

Relecture statique en lecture seule, limitée à `git diff 16367a22a HEAD`, conformément aux consignes. Aucun fichier modifié, aucun test exécuté et aucun envoi WhatsApp réel. Les scénarios de concurrence restent à confirmer par des tests ciblés.