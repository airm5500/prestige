package util;

import dal.TParameters;
import javax.persistence.EntityManager;
import javax.persistence.FlushModeType;

/**
 * Compteur des numeros de commande (KEY_LAST_ORDER_COMMAND_NUMBER).
 * <p>
 * Demande du 09/12 : chaque creation de commande lisait le compteur sans verrou, l'augmentait et le reecrivait a la
 * validation ; deux postes qui creaient une commande au meme moment recevaient le meme numero (le second reecrivait sa
 * valeur perimee). Toute lecture du compteur pour numeroter passe desormais par ici : la ligne est verrouillee jusqu'a
 * la fin de la transaction en cours, et l'entite rendue porte la derniere valeur validee. Le second poste attend la
 * validation du premier, puis prend le numero suivant.
 * <p>
 * A appeler dans une transaction active (sinon le verrou tombe aussitot).
 */
public final class CompteurCommande {

    public static final String CLE = "KEY_LAST_ORDER_COMMAND_NUMBER";

    private CompteurCommande() {
    }

    /** Unite JTA (Hibernate) : lecture verrouillante, sans vider la session avant la requete. */
    public static TParameters verrouiller(EntityManager em) {
        Object valeur = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1 FOR UPDATE")
                .setParameter(1, CLE).setFlushMode(FlushModeType.COMMIT).getSingleResult();
        return aJour(em, valeur);
    }

    /**
     * Ancien code (unite DALPU, EclipseLink, transaction locale) : une lecture native n'y passe par la connexion de la
     * transaction qu'une fois celle-ci ouverte en base ; une ecriture neutre sur la ligne l'ouvre et pose le verrou.
     */
    public static TParameters verrouillerAncien(EntityManager em) {
        em.createNativeQuery("UPDATE t_parameters SET str_VALUE = str_VALUE WHERE str_KEY = ?1").setParameter(1, CLE)
                .executeUpdate();
        Object valeur = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1 FOR UPDATE")
                .setParameter(1, CLE).getSingleResult();
        return aJour(em, valeur);
    }

    private static TParameters aJour(EntityManager em, Object valeur) {
        TParameters compteur = em.find(TParameters.class, CLE);
        if (compteur != null && valeur != null) {
            compteur.setStrVALUE(valeur.toString());
        }
        return compteur;
    }
}
