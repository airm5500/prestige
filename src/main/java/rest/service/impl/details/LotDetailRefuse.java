package rest.service.impl.details;

import java.util.List;
import javax.ejb.ApplicationException;

/**
 * Gestion des details, lot 2 : le lot n'a pas ete cree, la transaction est annulee. Porte le resultat de chaque ligne
 * pour dire ce qui a bloque (decision du 04/12, Q3). {@code ligneEnEchec} vaut -1 quand le lot est refuse au controle,
 * sinon le rang de la ligne dont l'ecriture a echoue.
 */
@ApplicationException(rollback = true)
public class LotDetailRefuse extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final transient List<LigneLotDetail> lignes;
    private final int ligneEnEchec;

    public LotDetailRefuse(String message, List<LigneLotDetail> lignes, int ligneEnEchec) {
        super(message);
        this.lignes = lignes;
        this.ligneEnEchec = ligneEnEchec;
    }

    public List<LigneLotDetail> getLignes() {
        return lignes;
    }

    public int getLigneEnEchec() {
        return ligneEnEchec;
    }
}
