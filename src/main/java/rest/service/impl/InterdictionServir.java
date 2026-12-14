package rest.service.impl;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import javax.persistence.EntityManager;

/**
 * Plan du 14/12, point 8 : « interdiction de servir » un tiers payant (t_tiers_payant.bool_INTERDICTION) ou un client
 * (t_client.bool_INTERDICTION, V8.6.4). Une vente qui porte un client interdit, ou un tiers payant interdit, est
 * refusee par le serveur : a la creation d'une vente assurance, a l'association d'un client et a la cloture (comptant,
 * assurance, depot). Lecture seule.
 */
public final class InterdictionServir {

    public static final String CODE = "INTERDICTION";

    private InterdictionServir() {
    }

    /**
     * Regle (fonction pure, test de coherence) : refus si le client est interdit ou si au moins un tiers payant l'est ;
     * le message nomme le client et chaque tiers payant interdit, une seule fois chacun. null = pas de refus.
     */
    public static String refus(boolean clientInterdit, String nomClient, Collection<String> tiersPayantsInterdits) {
        Set<String> tps = tiersPayantsInterdits == null ? new LinkedHashSet<>()
                : tiersPayantsInterdits.stream().filter(Objects::nonNull).map(String::trim).filter(s -> !s.isEmpty())
                        .collect(Collectors.toCollection(LinkedHashSet::new));
        if (!clientInterdit && tps.isEmpty()) {
            return null;
        }
        List<String> parties = new ArrayList<>();
        if (clientInterdit) {
            parties.add("le client " + (nomClient == null || nomClient.trim().isEmpty() ? "" : nomClient.trim() + " ")
                    + "est interdit de service");
        }
        if (tps.size() == 1) {
            parties.add("le tiers payant " + tps.iterator().next() + " est interdit de service");
        } else if (tps.size() > 1) {
            parties.add("les tiers payants " + String.join(", ", tps) + " sont interdits de service");
        }
        return "Interdiction de servir : " + String.join(" ; ", parties)
                + ". Levez l'interdiction sur la fiche pour continuer.";
    }

    /**
     * Controle d'une vente : client (celui donne, sinon celui de la vente), tiers payants donnes (comptes client tiers
     * payant ou identifiants de tiers payant) et tiers payants deja rattaches a la vente.
     */
    public static String verifier(EntityManager em, String venteId, String clientId, Collection<String> comptesTp,
            Collection<String> tiersPayantIds) {
        String client = clientId == null || clientId.trim().isEmpty() ? null : clientId.trim();
        if (client == null && venteId != null) {
            List<?> c = em
                    .createNativeQuery(
                            "SELECT lg_CLIENT_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = ?1")
                    .setParameter(1, venteId).getResultList();
            client = c.isEmpty() || c.get(0) == null ? null : String.valueOf(c.get(0));
        }
        boolean clientInterdit = false;
        String nomClient = null;
        if (client != null) {
            List<?> r = em
                    .createNativeQuery("SELECT CONCAT_WS(' ', str_FIRST_NAME, str_LAST_NAME) FROM t_client"
                            + " WHERE lg_CLIENT_ID = ?1 AND IFNULL(bool_INTERDICTION, 0) = 1")
                    .setParameter(1, client).getResultList();
            clientInterdit = !r.isEmpty();
            nomClient = clientInterdit && r.get(0) != null ? String.valueOf(r.get(0)) : null;
        }
        Set<String> tps = new LinkedHashSet<>();
        Set<String> comptes = nonVides(comptesTp);
        Set<String> ids = nonVides(tiersPayantIds);
        for (String compte : comptes) {
            tps.addAll(noms(em, "SELECT t.str_FULLNAME FROM t_compte_client_tiers_payant c JOIN t_tiers_payant t"
                    + " ON t.lg_TIERS_PAYANT_ID = c.lg_TIERS_PAYANT_ID WHERE c.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = ?1"
                    + " AND IFNULL(t.bool_INTERDICTION, 0) = 1", compte));
        }
        for (String id : ids) {
            tps.addAll(noms(em, "SELECT str_FULLNAME FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = ?1"
                    + " AND IFNULL(bool_INTERDICTION, 0) = 1", id));
        }
        if (venteId != null) {
            tps.addAll(noms(em, "SELECT t.str_FULLNAME FROM t_preenregistrement_compte_client_tiers_payent p"
                    + " JOIN t_compte_client_tiers_payant c ON c.lg_COMPTE_CLIENT_TIERS_PAYANT_ID ="
                    + " p.lg_COMPTE_CLIENT_TIERS_PAYANT_ID JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID ="
                    + " c.lg_TIERS_PAYANT_ID WHERE p.lg_PREENREGISTREMENT_ID = ?1 AND IFNULL(t.bool_INTERDICTION, 0) = 1",
                    venteId));
        }
        return refus(clientInterdit, nomClient, tps);
    }

    private static Set<String> nonVides(Collection<String> valeurs) {
        Set<String> s = new LinkedHashSet<>();
        if (valeurs != null) {
            for (String v : valeurs) {
                if (v != null && !v.trim().isEmpty()) {
                    s.add(v.trim());
                }
            }
        }
        return s;
    }

    private static List<String> noms(EntityManager em, String sql, String param) {
        List<?> r = em.createNativeQuery(sql).setParameter(1, param).getResultList();
        List<String> noms = new ArrayList<>();
        for (Object o : r) {
            noms.add(o == null ? "?" : String.valueOf(o));
        }
        return noms;
    }
}
