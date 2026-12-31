package rest.service.facture;

import dal.TFacture;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.persistence.EntityManager;
import javax.persistence.Query;

/**
 * Demande du 31/12 : qui a genere une facture, et quand (survol de la liste des factures).
 *
 * <p>
 * L'auteur est enregistre sur la facture a sa creation (t_facture.genere_par). Une facture plus ancienne dont le
 * journal n'a garde aucune trace le dit clairement, au lieu de laisser croire a un oubli de l'affichage.
 */
public final class AuteurFacture {

    /** Droit « Autorisation génération de facture » : bouton de creation et routes de generation. */
    public static final String PRIVILEGE = "P_GENERATION_FACTURE";
    public static final String LIBELLE_DROIT = "Autorisation génération de facture";

    private AuteurFacture() {
    }

    /** Nom complet des auteurs des factures affichees, par identifiant d'utilisateur, en une seule requete. */
    @SuppressWarnings("unchecked")
    public static Map<String, String> noms(EntityManager em, Collection<TFacture> factures) {
        Set<String> ids = new LinkedHashSet<>();
        for (TFacture f : factures) {
            if (f.getGenerePar() != null && !f.getGenerePar().trim().isEmpty()) {
                ids.add(f.getGenerePar());
            }
        }
        Map<String, String> noms = new HashMap<>();
        if (ids.isEmpty()) {
            return noms;
        }
        List<String> liste = new ArrayList<>(ids);
        StringBuilder marques = new StringBuilder();
        for (int i = 1; i <= liste.size(); i++) {
            marques.append(i == 1 ? "" : ",").append('?').append(i);
        }
        Query q = em.createNativeQuery("SELECT u.lg_USER_ID, u.str_FIRST_NAME, u.str_LAST_NAME, u.str_LOGIN"
                + " FROM t_user u WHERE u.lg_USER_ID IN (" + marques + ")");
        for (int i = 0; i < liste.size(); i++) {
            q.setParameter(i + 1, liste.get(i));
        }
        for (Object[] l : (List<Object[]>) q.getResultList()) {
            noms.put((String) l[0], nom((String) l[1], (String) l[2], (String) l[3]));
        }
        return noms;
    }

    /** Prénom et nom ; à défaut, l'identifiant de connexion. */
    static String nom(String prenom, String nom, String login) {
        String complet = ((prenom == null ? "" : prenom.trim()) + " " + (nom == null ? "" : nom.trim())).trim();
        return !complet.isEmpty() ? complet : login == null ? "" : login.trim();
    }

    /** Phrase du survol : « Générée par X le 31/12/2026 à 11:15:54 ». */
    public static String phrase(String nom, Date creation) {
        boolean connu = nom != null && !nom.trim().isEmpty();
        String quand = creation == null ? "" : " le " + new SimpleDateFormat("dd/MM/yyyy").format(creation) + " à "
                + new SimpleDateFormat("HH:mm:ss").format(creation);
        if (connu) {
            return "Générée par " + nom.trim() + quand;
        }
        return "Générée" + quand + " (utilisateur non enregistré à l'époque)";
    }
}
