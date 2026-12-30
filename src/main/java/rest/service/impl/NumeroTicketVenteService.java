package rest.service.impl;

import dal.TPreenregistrement;
import java.util.List;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import util.TelephoneCi;

/**
 * Plan du 31/12, point 4 : numero auquel envoyer le ticket d'une vente. Celui note sur la vente d'abord, sinon celui de
 * la fiche du client (telephone, puis adresse : les anciennes fiches y portent le numero).
 */
@Stateless
public class NumeroTicketVenteService {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Numero propose et son origine : VENTE, CLIENT, ou vide. */
    public static final class Numero {
        public final String numero;
        public final String source;

        Numero(String numero, String source) {
            this.numero = numero;
            this.source = source;
        }
    }

    /** Regle pure (testee) : premier numero mobile valide, la vente avant la fiche du client. */
    static Numero choisir(String vente, String telephoneClient, String adresseClient) {
        String v = local(vente);
        if (v != null) {
            return new Numero(v, "VENTE");
        }
        for (String c : new String[] { telephoneClient, adresseClient }) {
            String n = local(c);
            if (n != null) {
                return new Numero(n, "CLIENT");
            }
        }
        return new Numero("", "");
    }

    /**
     * Regle pure (testee) : le numero envoye est note sur la vente si elle n'en porte pas d'utilisable et que ce n'est
     * pas celui de la fiche du client. Un numero deja valide sur la vente n'est jamais remplace par un envoi.
     */
    static boolean aNoter(Numero propose, String saisi) {
        String s = local(saisi);
        return s != null && !"VENTE".equals(propose.source) && !s.equals(propose.numero);
    }

    static String local(String saisie) {
        TelephoneCi.Resultat r = TelephoneCi.controler(saisie);
        return r.isValide() ? r.getLocal() : null;
    }

    public TPreenregistrement vente(String id) {
        return em.find(TPreenregistrement.class, id);
    }

    @SuppressWarnings("unchecked")
    public Numero proposer(String venteId) {
        List<Object[]> l = em.createNativeQuery(
                "SELECT p.str_PHONE_CUSTOME, c.str_TELEPHONE, c.str_ADRESSE FROM t_preenregistrement p"
                        + " LEFT JOIN t_client c ON c.lg_CLIENT_ID = p.lg_CLIENT_ID"
                        + " WHERE p.lg_PREENREGISTREMENT_ID = ?1")
                .setParameter(1, venteId).getResultList();
        return l.isEmpty() ? new Numero("", "")
                : choisir((String) l.get(0)[0], (String) l.get(0)[1], (String) l.get(0)[2]);
    }

    /**
     * Vrai si un client portant ce numero a demande l'arret des messages WhatsApp. Le service d'envoi ne le cherche que
     * dans l'adresse ; ici le numero propose peut venir du champ telephone.
     */
    @SuppressWarnings("unchecked")
    public boolean arretDemande(String numeroLocal) {
        List<String> l = em
                .createNativeQuery("SELECT str_TELEPHONE FROM t_client WHERE bool_CONSENT_WHATSAPP = 0"
                        + " AND REPLACE(REPLACE(REPLACE(str_TELEPHONE,' ',''),'.',''),'-','') LIKE ?1")
                .setParameter(1, "%" + numeroLocal.substring(2)).getResultList();
        return l.stream().anyMatch(t -> numeroLocal.equals(local(t)));
    }

    /** Note le numero sur la vente si la regle le demande ; rien d'autre de la vente ne change (ni sa date). */
    public boolean noter(String venteId, String saisi) {
        if (!aNoter(proposer(venteId), saisi)) {
            return false;
        }
        /* deux postes en meme temps : le second ne remplace pas le numero que le premier vient de noter */
        List<?> lu = em.createNativeQuery(
                "SELECT IFNULL(str_PHONE_CUSTOME, '') FROM t_preenregistrement" + " WHERE lg_PREENREGISTREMENT_ID = ?1")
                .setParameter(1, venteId).getResultList();
        if (lu.isEmpty() || local((String) lu.get(0)) != null) {
            return false;
        }
        int n = em
                .createNativeQuery(
                        "UPDATE t_preenregistrement SET str_PHONE_CUSTOME = ?1 WHERE lg_PREENREGISTREMENT_ID = ?2"
                                + " AND IFNULL(str_PHONE_CUSTOME, '') = ?3")
                .setParameter(1, StringUtils.left(local(saisi), 20)).setParameter(2, venteId).setParameter(3, lu.get(0))
                .executeUpdate();
        em.getEntityManagerFactory().getCache().evict(TPreenregistrement.class, venteId);
        return n == 1;
    }
}
