package rest.service.impl;

import java.util.ArrayList;
import java.util.List;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import util.Constant;
import util.TelephoneCi;
import util.TelephonesOfficine;

/**
 * Suite du plan du 27/12, point 10 : numeros du titulaire de l'officine (« Informations Officine »), destinataires du
 * ticket Z par WhatsApp. Distincts des numeros de la pharmacie, imprimes sur les tickets.
 */
@Stateless
public class NumerosTitulaireService {

    /** Taille de la colonne str_PHONES_TITULAIRE. */
    static final int TAILLE_MAX = 200;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Motif du refus d'une saisie, null si elle est bonne ; une saisie vide est acceptee (aucun numero). */
    public static String controler(String saisie) {
        List<String> numeros = TelephonesOfficine.numeros(saisie);
        for (String n : numeros) {
            TelephoneCi.Resultat r = TelephoneCi.controler(n);
            if (!r.isValide()) {
                return "Numéro du titulaire « " + n + " » : " + r.getMotif() + ".";
            }
        }
        return String.join(";", numeros).length() > TAILLE_MAX ? "Trop de numéros pour le titulaire." : null;
    }

    /**
     * Destinataires du ticket Z : les numeros du titulaire, sans repeter un meme numero ecrit de deux facons ; aucun
     * numero regle : celui d'administration, comme avant.
     */
    public static List<String> destinataires(String titulaire, String administration) {
        List<String> l = new ArrayList<>(), vus = new ArrayList<>();
        for (String n : TelephonesOfficine.numeros(titulaire)) {
            String cle = StringUtils.defaultIfBlank(TelephoneCi.controler(n).getInternational(), n);
            if (!vus.contains(cle)) {
                vus.add(cle);
                l.add(n);
            }
        }
        if (l.isEmpty() && StringUtils.isNotBlank(administration)) {
            l.add(administration.trim());
        }
        return l;
    }

    public String lire() {
        List<?> l = em.createNativeQuery("SELECT str_PHONES_TITULAIRE FROM t_officine WHERE lg_OFFICINE_ID = ?1")
                .setParameter(1, Constant.OFFICINE).getResultList();
        return l.isEmpty() || l.get(0) == null ? "" : String.valueOf(l.get(0));
    }

    /** Saisie deja controlee. */
    public void enregistrer(String saisie) {
        em.createNativeQuery("UPDATE t_officine SET str_PHONES_TITULAIRE = ?1 WHERE lg_OFFICINE_ID = ?2")
                .setParameter(1, String.join(";", TelephonesOfficine.numeros(saisie)))
                .setParameter(2, Constant.OFFICINE).executeUpdate();
    }
}
