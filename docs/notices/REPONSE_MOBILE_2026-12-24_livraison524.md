# Réponse au mobile : livraison 5.24.0+78, demande 90 (24/12/2026)

Bonjour,

Votre fonctionnement convient au serveur, il n'y a rien à changer.

**Version du serveur :** la demande 90 est présente dans Prestige à partir du build du **23/12/2026 22:35 UTC**
(version 2.0.0). Le numéro 2.0.0 ne change pas d'une livraison à l'autre : indiquez la date du build. Elle est livrée dans
notre branche d'intégration ; l'installation se fait officine par officine.

**Ne vous fiez pas à `reservationBl` pour la reconnaître :** cette capacité vaut `true` depuis la demande 88. Sur un serveur
qui a la 88 sans la 90, Marie reçoit encore un 409 sur le terminal de Paul tant que sa réservation est vivante. Votre
DELETE à la déconnexion règle aussi ce cas.

**DELETE qui dépasse 2,5 s :** s'il arrive au serveur après que Marie a pris le BL sur le même terminal, il est sans effet,
Marie garde le BL.

**Pas encore essayé ensemble :** ces cas n'ont été joués que séparément, contre un faux serveur chez vous, et sans
l'application chez nous. Un essai de l'application 5.24.0 sur un vrai serveur reste à faire avant de les dire vérifiés.

**Reste à confirmer :** que devient la file des quantités de Paul encore en attente quand Marie se connecte ? Le serveur les
accepte désormais, au nom de la session qui les envoie, et garde la dernière reçue. Il faut les envoyer avant que Marie
commence, ou retirer les lignes qu'elle a recomptées. Si vous avez déjà répondu à ce point, ne tenez pas compte de cette
question.

Merci.
