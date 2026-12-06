package rest.service.exception;

import javax.ejb.ApplicationException;

/**
 * Refus d'un deconditionnement demande depuis la fiche article (quantite nulle ou negative, stock de boites
 * insuffisant). Marquee @ApplicationException pour traverser la frontiere EJB sans etre enveloppee : la ressource REST
 * renvoie le motif a l'ecran. Avant (validateur du 06/12, D3 et D5), le service sortait en silence ou acceptait 0, et
 * l'ecran annoncait « Le produit a ete detaille ».
 */
@ApplicationException(rollback = true)
public class DeconditionnementRefuseException extends RuntimeException {

    public DeconditionnementRefuseException(String message) {
        super(message);
    }

}
