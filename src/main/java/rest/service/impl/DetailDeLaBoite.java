package rest.service.impl;

import dal.TFamille;
import dal.TFamilleGrossiste;
import java.util.ArrayList;
import java.util.List;
import javax.persistence.EntityManager;

/**
 * Demande du 28/12 : quand une boite change de code CIP, son produit au detail suit (code de la boite + « D »), sur sa
 * fiche et chez ses grossistes. Un detail qui porte un autre code n'est pas touche.
 */
public final class DetailDeLaBoite {

    /** Longueur de t_famille.int_CIP et de t_famille_grossiste.str_CODE_ARTICLE. */
    private static final int LONGUEUR = 20;

    private DetailDeLaBoite() {
    }

    /** Nouveau code d'un detail, ou null s'il ne doit pas changer. */
    static String nouveauCode(String actuel, String ancienDeLaBoite, String nouveauDeLaBoite) {
        if (actuel == null || ancienDeLaBoite == null || ancienDeLaBoite.isBlank() || nouveauDeLaBoite == null
                || nouveauDeLaBoite.isBlank() || ancienDeLaBoite.equals(nouveauDeLaBoite)
                || !actuel.equals(ancienDeLaBoite + "D") || nouveauDeLaBoite.length() >= LONGUEUR) {
            return null;
        }
        return nouveauDeLaBoite + "D";
    }

    /**
     * Fait suivre les details de la boite, sauf si le code voulu est deja celui d'un autre produit.
     *
     * @return les fiches et lignes grossiste modifiees, a enregistrer par l'appelant s'il gere lui-meme sa transaction
     */
    public static List<java.io.Serializable> suivreCip(EntityManager em, String boiteId, String ancien,
            String nouveau) {
        List<java.io.Serializable> faits = new ArrayList<>();
        for (TFamille detail : em
                .createQuery("SELECT f FROM TFamille f WHERE f.lgFAMILLEPARENTID = ?1 AND f.lgFAMILLEID <> ?1"
                        + " ORDER BY f.lgFAMILLEID", TFamille.class)
                .setParameter(1, boiteId).getResultList()) {
            String code = nouveauCode(detail.getIntCIP(), ancien, nouveau);
            if (code == null || em
                    .createQuery("SELECT COUNT(f) FROM TFamille f WHERE f.intCIP = ?1 AND f.lgFAMILLEID <> ?2",
                            Long.class)
                    .setParameter(1, code).setParameter(2, detail.getLgFAMILLEID()).getSingleResult() > 0 || em
                            .createQuery(
                                    "SELECT COUNT(g) FROM TFamilleGrossiste g WHERE g.strCODEARTICLE = ?1"
                                            + " AND g.strSTATUT = 'enable' AND g.lgFAMILLEID.lgFAMILLEID <> ?2",
                                    Long.class)
                            .setParameter(1, code).setParameter(2, detail.getLgFAMILLEID()).getSingleResult() > 0) {
                continue;
            }
            List<TFamilleGrossiste> lignes = em
                    .createQuery("SELECT g FROM TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = ?1",
                            TFamilleGrossiste.class)
                    .setParameter(1, detail.getLgFAMILLEID()).getResultList();
            for (TFamilleGrossiste g : lignes) {
                boolean dejaLa = lignes.stream().anyMatch(x -> x != g && code.equals(x.getStrCODEARTICLE())
                        && x.getLgGROSSISTEID().equals(g.getLgGROSSISTEID()));
                if (!dejaLa && nouveauCode(g.getStrCODEARTICLE(), ancien, nouveau) != null) {
                    g.setStrCODEARTICLE(code);
                    faits.add(g);
                }
            }
            detail.setIntCIP(code);
            faits.add(detail);
        }
        return faits;
    }
}
