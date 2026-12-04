package rest.service.ticketmonnaie;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import javax.persistence.EntityManager;
import javax.persistence.Query;

/**
 * Lectures des tables historiques (ventes, clients) a partir des tables ticket monnaie.
 * <p>
 * Les tables ticket_monnaie* sont en utf8mb4, les tables historiques (t_preenregistrement, t_client) en utf8mb3 : une
 * jointure t.vente_origine_id = p.lg_PREENREGISTREMENT_ID ne peut pas utiliser la cle primaire de la vente et parcourt
 * toute la table (459 510 ventes sur la copie de travail). Sous FOR UPDATE, toutes les ventes parcourues etaient
 * verrouillees pendant l'operation. On lit donc ces tables par parametre lie : la valeur prend le jeu de caracteres de
 * la colonne, la cle est toujours utilisee, et rien n'est verrouille.
 */
final class TicketMonnaieLectures {

    static final String REF_VENTE = "SELECT lg_PREENREGISTREMENT_ID, str_REF FROM t_preenregistrement"
            + " WHERE lg_PREENREGISTREMENT_ID IN (%s)";
    static final String VENTE_ANNULEE = "SELECT lg_PREENREGISTREMENT_ID, b_IS_CANCEL FROM t_preenregistrement"
            + " WHERE lg_PREENREGISTREMENT_ID IN (%s)";
    static final String CODE_CLIENT = "SELECT lg_CLIENT_ID, str_CODE_INTERNE FROM t_client WHERE lg_CLIENT_ID IN (%s)";
    /** Plan du 04/12, point 3 : le client se montre par son nom et ses prenoms, plus par son code interne. */
    static final String NOM_CLIENT = "SELECT lg_CLIENT_ID, TRIM(CONCAT_WS(' ', str_FIRST_NAME, str_LAST_NAME))"
            + " FROM t_client WHERE lg_CLIENT_ID IN (%s)";

    private static final int PAQUET = 500;

    private TicketMonnaieLectures() {
    }

    /**
     * Valeur par cle (premiere colonne -> seconde colonne) pour les cles donnees, par paquets de 500. Les cles nulles
     * sont ignorees ; une cle absente de la table est absente de la table rendue.
     *
     * @param sql
     *            requete a deux colonnes, avec %s a la place de la liste IN (une des constantes de cette classe)
     */
    static Map<String, Object> parCle(EntityManager em, String sql, Collection<?> cles) {
        Map<String, Object> r = new HashMap<>();
        List<String> l = new ArrayList<>();
        for (Object c : new LinkedHashSet<>(cles)) {
            if (c != null) {
                l.add(c.toString());
            }
        }
        for (int debut = 0; debut < l.size(); debut += PAQUET) {
            List<String> paquet = l.subList(debut, Math.min(l.size(), debut + PAQUET));
            StringBuilder in = new StringBuilder();
            for (int i = 1; i <= paquet.size(); i++) {
                in.append(i == 1 ? "?" : ", ?").append(i);
            }
            Query q = em.createNativeQuery(String.format(sql, in));
            for (int i = 0; i < paquet.size(); i++) {
                q.setParameter(i + 1, paquet.get(i));
            }
            @SuppressWarnings("unchecked")
            List<Object[]> lignes = q.getResultList();
            for (Object[] x : lignes) {
                r.put(x[0].toString(), x[1]);
            }
        }
        return r;
    }

    /** Valeur pour une seule cle ; null si la cle est nulle ou absente. */
    static Object une(EntityManager em, String sql, Object cle) {
        return cle == null ? null : parCle(em, sql, java.util.Collections.singleton(cle)).get(cle.toString());
    }
}
