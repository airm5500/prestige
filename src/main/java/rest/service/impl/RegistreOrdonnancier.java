package rest.service.impl;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import util.Constant;

/**
 * Plan du 29/11, point 14 : numero du registre de l'ordonnancier, saisi par le pharmacien.
 *
 * <p>
 * Une vente inscrite au registre (vente close rattachee a un medecin) recoit un numero d'ordre, unique : deux ventes ne
 * portent jamais le meme. L'ecran propose le suivant (plus grand numero + 1). Vider le champ retire le numero.
 * </p>
 * <p>
 * Lecteurs : la grille Registre (VenteDTO.numeroRegistre), l'edition PDF ordonnancier_registre et l'export Excel.
 * </p>
 */
@Stateless
public class RegistreOrdonnancier {

    /** Plus grand numero accepte : au-dela, une faute de frappe. */
    static final int NUMERO_MAX = 99999999;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Saisie lue : null = champ vide (numero retire) ; refus = IllegalArgumentException avec le motif a afficher. */
    static Integer lireNumero(String saisie) {
        String s = StringUtils.trimToEmpty(saisie);
        if (s.isEmpty()) {
            return null;
        }
        if (!s.matches("\\d{1,9}")) {
            throw new IllegalArgumentException("N° du registre : un nombre entier positif, sans lettre ni signe.");
        }
        int n = Integer.parseInt(s);
        if (n < 1 || n > NUMERO_MAX) {
            throw new IllegalArgumentException("N° du registre : entre 1 et " + NUMERO_MAX + ".");
        }
        return n;
    }

    /** Numero propose a la saisie : le plus grand du registre + 1, ou 1 pour le premier. */
    static int suivant(Number plusGrand) {
        return plusGrand == null ? 1 : plusGrand.intValue() + 1;
    }

    static String messageConflit(int numero, String reference) {
        return "N° " + numero + " déjà porté par la vente " + StringUtils.defaultIfBlank(reference, "supprimée") + ".";
    }

    public int numeroSuivant() {
        return suivant(
                (Number) em.createNativeQuery("SELECT MAX(int_NUMERO) FROM t_ordonnancier_registre").getSingleResult());
    }

    /**
     * Enregistre (ou retire, saisie vide) le numero du registre d'une vente.
     *
     * @return {success:true, numero, suivant} ou {success:false, msg}
     */
    public JSONObject enregistrer(String venteId, String saisie, String userId) {
        Integer numero;
        try {
            numero = lireNumero(saisie);
        } catch (IllegalArgumentException e) {
            return refus(e.getMessage());
        }
        List<?> vente = em.createNativeQuery(
                "SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = ?1 AND str_STATUT = ?2 "
                        + "AND medecin_id IS NOT NULL")
                .setParameter(1, StringUtils.defaultString(venteId)).setParameter(2, Constant.STATUT_IS_CLOSED)
                .getResultList();
        if (vente.isEmpty()) {
            return refus("Cette vente n'est pas inscrite au registre de l'ordonnancier.");
        }
        if (numero == null) {
            em.createNativeQuery("DELETE FROM t_ordonnancier_registre WHERE lg_PREENREGISTREMENT_ID = ?1")
                    .setParameter(1, venteId).executeUpdate();
            return new JSONObject().put("success", true).put("numero", JSONObject.NULL).put("suivant", numeroSuivant());
        }
        List<?> autre = em
                .createNativeQuery("SELECT COALESCE(p.str_REF, '') FROM t_ordonnancier_registre r "
                        + "LEFT JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = r.lg_PREENREGISTREMENT_ID "
                        + "WHERE r.int_NUMERO = ?1 AND r.lg_PREENREGISTREMENT_ID <> ?2")
                .setParameter(1, numero).setParameter(2, venteId).getResultList();
        if (!autre.isEmpty()) {
            return refus(messageConflit(numero, (String) autre.get(0)));
        }
        em.createNativeQuery("INSERT INTO t_ordonnancier_registre (lg_PREENREGISTREMENT_ID, int_NUMERO, lg_USER_ID, "
                + "dt_SAISIE) VALUES (?1, ?2, ?3, NOW()) ON DUPLICATE KEY UPDATE int_NUMERO = VALUES(int_NUMERO), "
                + "lg_USER_ID = VALUES(lg_USER_ID), dt_SAISIE = NOW()").setParameter(1, venteId).setParameter(2, numero)
                .setParameter(3, userId).executeUpdate();
        return new JSONObject().put("success", true).put("numero", numero).put("suivant", numeroSuivant());
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    /** Numeros du registre des ventes donnees (par paquets de 500), pour la grille, le PDF et l'export. */
    static Map<String, Integer> numeros(EntityManager em, Collection<String> ventes) {
        Map<String, Integer> m = new HashMap<>();
        List<String> ids = new ArrayList<>(ventes);
        for (int i = 0; i < ids.size(); i += 500) {
            List<String> paquet = ids.subList(i, Math.min(ids.size(), i + 500));
            for (Object o : em
                    .createNativeQuery("SELECT lg_PREENREGISTREMENT_ID, int_NUMERO FROM "
                            + "t_ordonnancier_registre WHERE lg_PREENREGISTREMENT_ID IN ?1")
                    .setParameter(1, paquet).getResultList()) {
                Object[] r = (Object[]) o;
                m.put((String) r[0], ((Number) r[1]).intValue());
            }
        }
        return m;
    }
}
