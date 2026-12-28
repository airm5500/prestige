package rest.service.impl;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Plan du 29/11, point 4 : les nouvelles alertes du tableau de bord (retours fournisseurs, ventes annulees,
 * ajustements, modifications de prix, factures impayees). Calculs purs, sans base : regroupement des lignes lues et
 * regles des impayes, verifies par AlertesEvenementsCoherenceTest.
 *
 * <p>
 * Regles :
 * <ul>
 * <li>une liste groupee garde l'ordre de premiere apparition des groupes et des lignes ; chaque groupe porte le nombre
 * de ses lignes, la somme de ses quantites et de ses montants ; les totaux de la liste sont la somme des groupes ;</li>
 * <li>une facture est impayee quand rien n'en est regle (montant regle 0, reste &gt; 0) ; reglee en partie quand une
 * part est reglee et qu'il reste a payer ; soldee sinon. Une facture partielle n'est jamais comptee impayee ;</li>
 * <li>un organisme est retenu quand il a au moins « seuil » factures impayees ; l'alerte compte ses factures impayees,
 * leur reste, et, a part, les factures reglees en partie de tous les organismes (regle, reste).</li>
 * </ul>
 */
public final class AlertesEvenements {

    private AlertesEvenements() {
    }

    /** Les alertes que l'utilisateur peut cocher ou decocher (cle de preference, dans l'ordre de la carte). */
    public static final List<String> CLES = Collections.unmodifiableList(Arrays.asList("ruptures", "peremptions",
            "reserve", "rayon", "commande", "renouvellements", "avoirs", "negatifs", "nonvendus", "crees", "retours",
            "annulees", "ajustements", "prix", "impayes", "reimpressions", "tvabl"));

    /** Les alertes decochees, lues de « a,b,c » : seules les cles connues sont gardees. */
    public static Set<String> decochees(String liste) {
        Set<String> s = new LinkedHashSet<>();
        if (liste == null) {
            return s;
        }
        for (String x : liste.split(",")) {
            String c = x.trim();
            if (CLES.contains(c)) {
                s.add(c);
            }
        }
        return s;
    }

    /** Une ligne lue : la cle et l'en-tete de son groupe, puis la ligne elle-meme. */
    public static final class Ligne {
        final String cle;
        final JSONObject entete;
        final JSONObject ligne;
        final long quantite;
        final long montant;

        public Ligne(String cle, JSONObject entete, JSONObject ligne, long quantite, long montant) {
            this.cle = cle == null ? "" : cle;
            this.entete = entete;
            this.ligne = ligne;
            this.quantite = quantite;
            this.montant = montant;
        }
    }

    /** Les lignes regroupees par cle, dans l'ordre de lecture ; totaux par groupe et pour la liste. */
    public static JSONObject grouper(List<Ligne> lignes) {
        Map<String, JSONObject> groupes = new LinkedHashMap<>();
        long quantite = 0;
        long montant = 0;
        for (Ligne l : lignes) {
            JSONObject g = groupes.get(l.cle);
            if (g == null) {
                g = new JSONObject(l.entete.toString()).put("cle", l.cle).put("lignes", new JSONArray())
                        .put("nombreLignes", 0).put("quantite", 0L).put("montant", 0L);
                groupes.put(l.cle, g);
            }
            g.getJSONArray("lignes").put(l.ligne);
            g.put("nombreLignes", g.getInt("nombreLignes") + 1);
            g.put("quantite", g.getLong("quantite") + l.quantite);
            g.put("montant", g.getLong("montant") + l.montant);
            quantite += l.quantite;
            montant += l.montant;
        }
        return new JSONObject().put("groupes", new JSONArray(new ArrayList<>(groupes.values())))
                .put("nombreGroupes", groupes.size()).put("nombreLignes", lignes.size()).put("quantite", quantite)
                .put("montant", montant);
    }

    /** Etat d'une facture : IMPAYEE (rien de regle), PARTIELLE (une part reglee, reste du), SOLDEE. */
    public static String etat(long regle, long reste) {
        if (reste <= 0) {
            return "SOLDEE";
        }
        return regle <= 0 ? "IMPAYEE" : "PARTIELLE";
    }

    /** Une facture lue : organisme, code, date, montant, regle, reste. */
    public static final class Facture {
        final String organismeId;
        final String organisme;
        final String code;
        final String date;
        final long montant;
        final long regle;
        final long reste;

        public Facture(String organismeId, String organisme, String code, String date, long montant, long regle,
                long reste) {
            this.organismeId = organismeId == null ? "" : organismeId;
            this.organisme = organisme == null ? "" : organisme;
            this.code = code;
            this.date = date;
            this.montant = montant;
            this.regle = regle;
            this.reste = reste;
        }
    }

    /**
     * Les impayes : organismes ayant au moins {@code seuil} factures impayees (ordre : reste impaye decroissant, puis
     * nom), leurs factures impayees et reglees en partie ; le compte de l'alerte ; les reglements partiels de tous les
     * organismes.
     */
    public static JSONObject impayes(List<Facture> factures, int seuil) {
        int s = Math.max(1, seuil);
        Map<String, List<Facture>> parOrganisme = new LinkedHashMap<>();
        long partiellesNombre = 0;
        long partiellesRegle = 0;
        long partiellesReste = 0;
        for (Facture f : factures) {
            parOrganisme.computeIfAbsent(f.organismeId, k -> new ArrayList<>()).add(f);
            if ("PARTIELLE".equals(etat(f.regle, f.reste))) {
                partiellesNombre++;
                partiellesRegle += f.regle;
                partiellesReste += f.reste;
            }
        }
        List<JSONObject> retenus = new ArrayList<>();
        long facturesImpayees = 0;
        long montantImpaye = 0;
        for (List<Facture> l : parOrganisme.values()) {
            JSONArray impayees = new JSONArray();
            JSONArray partielles = new JSONArray();
            long reste = 0;
            long regleP = 0;
            long resteP = 0;
            for (Facture f : l) {
                String e = etat(f.regle, f.reste);
                JSONObject x = new JSONObject().put("code", f.code == null ? "" : f.code)
                        .put("date", f.date == null ? "" : f.date).put("montant", f.montant).put("regle", f.regle)
                        .put("reste", f.reste);
                if ("IMPAYEE".equals(e)) {
                    impayees.put(x);
                    reste += f.reste;
                } else if ("PARTIELLE".equals(e)) {
                    partielles.put(x);
                    regleP += f.regle;
                    resteP += f.reste;
                }
            }
            if (impayees.length() >= s) {
                retenus.add(new JSONObject().put("id", l.get(0).organismeId).put("organisme", l.get(0).organisme)
                        .put("impayees", impayees).put("nombreImpayees", impayees.length()).put("resteImpaye", reste)
                        .put("partielles", partielles).put("nombrePartielles", partielles.length())
                        .put("reglePartiel", regleP).put("restePartiel", resteP));
                facturesImpayees += impayees.length();
                montantImpaye += reste;
            }
        }
        retenus.sort((a, b) -> {
            int c = Long.compare(b.getLong("resteImpaye"), a.getLong("resteImpaye"));
            return c != 0 ? c : a.getString("organisme").compareToIgnoreCase(b.getString("organisme"));
        });
        return new JSONObject().put("seuil", s).put("organismes", retenus.size()).put("factures", facturesImpayees)
                .put("montant", montantImpaye).put("partielles", new JSONObject().put("factures", partiellesNombre)
                        .put("regle", partiellesRegle).put("reste", partiellesReste))
                .put("detail", new JSONArray(retenus));
    }
}
