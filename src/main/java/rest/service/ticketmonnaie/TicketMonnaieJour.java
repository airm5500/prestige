package rest.service.ticketmonnaie;

import java.util.List;

import org.json.JSONObject;

/**
 * Retour du 03/12 : rapport du ticket monnaie dans la carte « Mouvements de caisse du jour » du tableau de bord. Regles
 * pures, sans base : le service lit les mouvements du jour par type et l'encours au debut du jour.
 * <ul>
 * <li>cree, utilise en vente, rembourse, annule : nombre et montant du jour ;</li>
 * <li>correction : nombre et montant signe (une correction peut ajouter ou retirer) ;</li>
 * <li>encours de fin = encours de debut + crees - utilises - rembourses - annules + corrections (un solde de ticket
 * n'est jamais negatif : contrainte de la base, pas de ce calcul).</li>
 * </ul>
 */
public final class TicketMonnaieJour {

    private TicketMonnaieJour() {
    }

    /**
     * @param encoursDebut
     *            somme des soldes au debut du jour (somme signee de tous les mouvements anterieurs)
     * @param parType
     *            lignes {type, nombre, somme des montants, somme signee (sens x montant)} du jour
     */
    public static JSONObject bilan(long encoursDebut, List<Object[]> parType) {
        long[][] v = new long[5][2];
        String[] types = { "CREATION", "UTILISATION", "REMBOURSEMENT", "ANNULATION", "CORRECTION" };
        long variation = 0;
        for (Object[] r : parType) {
            String type = String.valueOf(r[0]);
            long nombre = nombre(r[1]), montant = nombre(r[2]), signe = nombre(r[3]);
            variation += signe;
            for (int i = 0; i < types.length; i++) {
                if (types[i].equals(type)) {
                    v[i][0] += nombre;
                    v[i][1] += i == 4 ? signe : montant;
                }
            }
        }
        return new JSONObject().put("crees", ligne(v[0])).put("utilises", ligne(v[1])).put("rembourses", ligne(v[2]))
                .put("annules", ligne(v[3])).put("corrections", ligne(v[4])).put("encoursDebut", encoursDebut)
                .put("variation", variation).put("encoursFin", encoursDebut + variation);
    }

    private static JSONObject ligne(long[] x) {
        return new JSONObject().put("nombre", x[0]).put("montant", x[1]);
    }

    private static long nombre(Object o) {
        return o == null ? 0 : ((Number) o).longValue();
    }
}
