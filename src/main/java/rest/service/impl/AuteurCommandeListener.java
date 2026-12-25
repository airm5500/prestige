package rest.service.impl;

import dal.TOrder;
import dal.TUser;
import javax.persistence.PrePersist;

/**
 * Demande du 24/12 : une commande a toujours un auteur. Sans auteur, elle n'apparait dans aucune liste de commandes,
 * alors que ses produits passent pour « deja commandes » (deux cas de juillet 2025).
 * <p>
 * Point commun a toutes les creations (ecran, clonage, suggestion, import, PharmaML, anciennes pages) : l'auteur absent
 * est celui de la requete en cours. C'est le cas d'une connexion par en-tetes (KEY_ENTETES_X_USER_INFO), que les routes
 * cherchaient seulement dans la session. Sans utilisateur du tout, la creation est refusee : rien n'est ecrit.
 */
public class AuteurCommandeListener {

    static final String REFUS = "Commande refusée : aucun utilisateur connecté.";

    @PrePersist
    public void exigerAuteur(TOrder commande) {
        if (commande.getLgUSERID() == null) {
            commande.setLgUSERID(auteur(null, SessionHelperServiceImpl.utilisateurDeLaRequete()));
        }
        if (commande.getLgUSERID() == null) {
            throw new IllegalStateException(REFUS);
        }
    }

    /** L'utilisateur transmis, sinon le suivant ; null si aucun n'est connu. */
    static TUser auteur(TUser transmis, TUser aDefaut) {
        return transmis != null ? transmis : aDefaut;
    }
}
