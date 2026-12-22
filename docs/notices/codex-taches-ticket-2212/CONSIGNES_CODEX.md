# Contre-verification (lecture seule) : survol des taches et taux du ticket assurance

Ne modifie rien, ne lance rien, ne lis aucune configuration hors du depot. Deux modifications, dans deux arbres :

A. D:/projet/p3/taches-2212, `git diff c7741a642..HEAD` : menu « Taches en attente », texte complet de chaque donnee au
   survol (data-qtip), decision prise sur un prix dans l'info-bulle de l'etat. Cherche : double encodage HTML (injection ou
   entites visibles), valeurs nulles, `Ext.Array.clean` qui retirerait une valeur utile, attribut `style` casse, colonnes
   oubliees, info-bulle genante pour les icones, `m` absent quand un renderer est appele hors de la grille (export, mesure).
B. D:/projet/p3/pec-2212, dernier commit : `CreditLigne.tauxSurBasesPropres` et son appel dans GenerateTicketServiceImpl. Quand
   les organismes d'une ligne ont des bases differentes, le taux imprime est le taux applique, ou celui que la part represente
   sur la base si elle est bornee au reste. Cherche : ticket modifie quand les parametres sont a 0 ou sans reference, ticket
   d'annulation (montants negatifs), quantite, plafonds, indices hors limites, autre impression (ticket combine, reedition,
   facture) qui montrerait un autre taux pour la meme ligne.
Pour chaque point : gravite, fichier:ligne, scenario precis, introduit ou preexistant. Verdict pour A et pour B. En francais.
